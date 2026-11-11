import asyncio
import os
import tempfile
import unittest
from datetime import date
from io import BytesIO
from pathlib import Path

from fastapi import HTTPException
from PIL import Image
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.database import Base
from app.invoice_services import (
    create_supplier_invoice,
    invoice_file_path,
    monthly_invoice_pdf,
    supplier_invoice_data,
    update_supplier_invoice,
    validate_invoice_image,
)
from app.controllers.supplier_invoices import upload_supplier_invoice
from app.models import Supplier, SupplierInvoiceAuditLog, User


class SupplierInvoiceTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.previous_storage_dir = os.environ.get("INVOICE_STORAGE_DIR")
        os.environ["INVOICE_STORAGE_DIR"] = self.temp_dir.name

        self.engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine)
        self.user = User(
            email="employee@example.test",
            full_name="Employé test",
            password_hash="test",
            role="employee",
        )
        self.supplier = Supplier(name="Moulin d'Or")
        self.db.add_all([self.user, self.supplier])
        self.db.commit()
        self.png = self.make_png()

    def tearDown(self):
        self.db.close()
        self.engine.dispose()
        self.temp_dir.cleanup()
        if self.previous_storage_dir is None:
            os.environ.pop("INVOICE_STORAGE_DIR", None)
        else:
            os.environ["INVOICE_STORAGE_DIR"] = self.previous_storage_dir

    @staticmethod
    def make_png():
        buffer = BytesIO()
        Image.new("RGB", (40, 60), "white").save(buffer, format="PNG")
        return buffer.getvalue()

    def upload(self, content=None, filename="facture.png"):
        return create_supplier_invoice(
            self.db,
            supplier_id=self.supplier.id,
            uploaded_by=self.user,
            filename=filename,
            content=content or self.png,
            invoice_reference="FAC-001",
            invoice_date=date(2026, 12, 1),
        )

    def test_upload_keeps_original_image_and_records_upload_audit(self):
        invoice = self.upload()

        self.assertEqual(invoice.content_type, "image/png")
        self.assertEqual(invoice_file_path(invoice).read_bytes(), self.png)
        data = supplier_invoice_data(invoice)
        self.assertEqual(data["supplier_name"], "Moulin d'Or")
        self.assertEqual(data["uploaded_by_name"], "Employé test")
        self.assertEqual(data["invoice_reference"], "FAC-001")
        self.assertEqual(self.db.query(SupplierInvoiceAuditLog).count(), 1)

    def test_multipart_upload_accepts_blank_optional_invoice_fields(self):
        from fastapi import UploadFile

        invoice = asyncio.run(
            upload_supplier_invoice(
                supplier_id=self.supplier.id,
                invoice_reference="",
                invoice_date="",
                file=UploadFile(filename="facture.png", file=BytesIO(self.png)),
                db=self.db,
                current_user=self.user,
            )
        )

        self.assertIsNone(invoice["invoice_reference"])
        self.assertIsNone(invoice["invoice_date"])

    def test_upload_rejects_files_over_the_size_limit(self):
        with self.assertRaises(HTTPException) as error:
            self.upload(content=b"x" * (10 * 1024 * 1024 + 1))

        self.assertEqual(error.exception.status_code, 413)

    def test_duplicate_image_and_misleading_extension_are_rejected(self):
        self.upload()
        with self.assertRaises(HTTPException) as duplicate_error:
            self.upload()
        self.assertEqual(duplicate_error.exception.status_code, 409)

        with self.assertRaises(HTTPException) as extension_error:
            validate_invoice_image("facture.jpg", self.png)
        self.assertEqual(extension_error.exception.status_code, 422)

    def test_metadata_updates_are_audited_and_original_is_unchanged(self):
        invoice = self.upload()
        original = invoice_file_path(invoice).read_bytes()

        updated = update_supplier_invoice(
            self.db,
            invoice,
            {"invoice_reference": "FAC-002", "invoice_date": date(2026, 12, 2)},
            self.user,
        )

        data = supplier_invoice_data(updated, include_audit=True)
        self.assertEqual(data["invoice_reference"], "FAC-002")
        self.assertEqual(data["invoice_date"], "2026-12-02")
        self.assertEqual(data["audit_log"][-1]["action"], "metadata_updated")
        self.assertEqual(invoice_file_path(updated).read_bytes(), original)

    def test_monthly_accounting_pdf_contains_original_invoice_image(self):
        invoice = self.upload()
        pdf = monthly_invoice_pdf(
            [invoice],
            year=2026,
            month=12,
            business_name="Grossiste test",
        )

        self.assertTrue(pdf.startswith(b"%PDF-"))
        self.assertIn(b"Grossiste test", pdf)
        self.assertTrue(Path(self.temp_dir.name, invoice.storage_key).is_file())


if __name__ == "__main__":
    unittest.main()
