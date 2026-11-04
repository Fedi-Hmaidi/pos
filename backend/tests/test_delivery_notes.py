import unittest

from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.database import Base
from app.models import CashSession, Customer, DeliveryNote, Product, ProductUnit, User
from app.schemas import DeliveryNoteInput, SaleInput, SaleLineInput
from app.services import create_delivery_note, create_sale, delivery_note_data


class DeliveryNoteTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine)
        self.employee = User(
            email="employee@example.test",
            full_name="Caissier test",
            password_hash="test",
            role="employee",
        )
        self.other_employee = User(
            email="other@example.test",
            full_name="Autre caissier",
            password_hash="test",
            role="employee",
        )
        self.product = Product(
            name="Farine",
            sku="FARINE-001",
            category="Épicerie",
            stock=20,
            base_unit="sac",
            purchase_price=10,
            selling_price=15,
        )
        self.product.units = [
            ProductUnit(name="sac", conversion_factor=1, selling_price=15)
        ]
        self.customer = Customer(name="Client test")
        self.db.add_all([self.employee, self.other_employee, self.product, self.customer])
        self.db.commit()

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def create_sale(self, payment_method="Espèces", employee=None):
        employee = employee or self.employee
        cash_session = CashSession(
            user_id=employee.id,
            employee_name=employee.full_name,
            opening_amount=100,
        )
        self.db.add(cash_session)
        self.db.commit()
        return create_sale(
            self.db,
            SaleInput(
                customer_id=self.customer.id if payment_method == "Crédit" else None,
                cash_session_id=cash_session.id,
                payment_method=payment_method,
                lines=[
                    SaleLineInput(
                        product_id=self.product.id,
                        unit_id=self.product.units[0].id,
                        quantity=2,
                    )
                ],
            ),
            employee,
        )

    def test_paid_sale_creates_printable_snapshot_with_receipt_reference(self):
        sale = self.create_sale()
        note = create_delivery_note(
            self.db,
            DeliveryNoteInput(
                sale_id=sale.id,
                client_name="Société Exemple",
                matricule_fiscal="1234567/A",
            ),
            self.employee,
        )

        data = delivery_note_data(note)
        self.assertEqual(data["receipt_number"], f"REC-{sale.id:06d}")
        self.assertEqual(data["client_name"], "Société Exemple")
        self.assertEqual(data["matricule_fiscal"], "1234567/A")
        self.assertEqual(data["total_amount"], 30)
        self.assertEqual(data["lines"][0]["product_name"], "Farine")
        self.assertEqual(data["lines"][0]["quantity"], 2)

        self.product.name = "Farine renommée"
        self.db.commit()
        self.db.refresh(note)
        self.assertEqual(delivery_note_data(note)["lines"][0]["product_name"], "Farine")

    def test_credit_sale_cannot_have_a_delivery_note(self):
        sale = self.create_sale(payment_method="Crédit")

        with self.assertRaises(HTTPException) as error:
            create_delivery_note(
                self.db,
                DeliveryNoteInput(
                    sale_id=sale.id,
                    client_name="Client test",
                    matricule_fiscal="1234567/A",
                ),
                self.employee,
            )

        self.assertEqual(error.exception.status_code, 409)
        self.db.rollback()
        self.assertEqual(self.db.query(DeliveryNote).count(), 0)

    def test_employee_cannot_create_note_for_another_employees_sale(self):
        sale = self.create_sale(employee=self.other_employee)

        with self.assertRaises(HTTPException) as error:
            create_delivery_note(
                self.db,
                DeliveryNoteInput(
                    sale_id=sale.id,
                    client_name="Client test",
                    matricule_fiscal="1234567/A",
                ),
                self.employee,
            )

        self.assertEqual(error.exception.status_code, 404)

    def test_only_one_delivery_note_can_be_created_per_sale(self):
        sale = self.create_sale()
        payload = DeliveryNoteInput(
            sale_id=sale.id,
            client_name="Client test",
            matricule_fiscal="1234567/A",
        )
        create_delivery_note(self.db, payload, self.employee)

        with self.assertRaises(HTTPException) as error:
            create_delivery_note(self.db, payload, self.employee)

        self.assertEqual(error.exception.status_code, 409)
        self.assertEqual(self.db.query(DeliveryNote).count(), 1)


if __name__ == "__main__":
    unittest.main()
