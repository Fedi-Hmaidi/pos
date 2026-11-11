import hashlib
import json
import os
import re
import uuid
import warnings
from datetime import date, datetime
from io import BytesIO
from pathlib import Path

from fastapi import HTTPException
from PIL import Image, ImageOps, UnidentifiedImageError
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session, selectinload

from app.models import Supplier, SupplierInvoice, SupplierInvoiceAuditLog, User


MAX_INVOICE_BYTES = 10 * 1024 * 1024
ALLOWED_IMAGE_TYPES = {
    "JPEG": ("image/jpeg", ".jpg"),
    "PNG": ("image/png", ".png"),
}


def invoice_storage_dir() -> Path:
    return Path(os.getenv("INVOICE_STORAGE_DIR", "/app/data/invoices"))


def validate_invoice_image(filename: str, content: bytes) -> tuple[str, str]:
    extension = Path(filename.replace("\\", "/")).suffix.lower()
    if extension not in {".jpg", ".jpeg", ".png"}:
        raise HTTPException(status_code=415, detail="Formats acceptés : JPG, JPEG ou PNG.")
    if not content:
        raise HTTPException(status_code=422, detail="Le fichier image est vide.")

    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(BytesIO(content)) as image:
                image_format = image.format
                width, height = image.size
                if width <= 0 or height <= 0 or width * height > 40_000_000:
                    raise HTTPException(
                        status_code=413,
                        detail="La résolution de l’image dépasse la limite autorisée.",
                    )
                image.verify()
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError, Image.DecompressionBombWarning) as error:
        raise HTTPException(status_code=422, detail="Le fichier envoyé n’est pas une image valide.") from error

    if image_format not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(status_code=415, detail="Formats acceptés : JPG, JPEG ou PNG.")
    if (image_format == "JPEG" and extension not in {".jpg", ".jpeg"}) or (
        image_format == "PNG" and extension != ".png"
    ):
        raise HTTPException(status_code=422, detail="L’extension ne correspond pas au format de l’image.")
    content_type, stored_extension = ALLOWED_IMAGE_TYPES[image_format]
    return content_type, stored_extension


def _safe_original_filename(filename: str, extension: str) -> str:
    basename = filename.replace("\\", "/").rsplit("/", 1)[-1]
    basename = "".join(character for character in basename if character.isprintable()).strip()
    return (basename or f"facture{extension}")[:255]


def supplier_invoice_data(invoice: SupplierInvoice, include_audit: bool = False) -> dict:
    data = {
        "id": invoice.id,
        "supplier_id": invoice.supplier_id,
        "supplier_name": invoice.supplier.name,
        "uploaded_by_user_id": invoice.uploaded_by_user_id,
        "uploaded_by_name": invoice.uploaded_by.full_name,
        "original_filename": invoice.original_filename,
        "content_type": invoice.content_type,
        "file_size": invoice.file_size,
        "invoice_reference": invoice.invoice_reference,
        "invoice_date": invoice.invoice_date.isoformat() if invoice.invoice_date else None,
        "uploaded_at": invoice.created_at.isoformat(),
        "image_url": f"/api/supplier-invoices/{invoice.id}/image",
    }
    if include_audit:
        data["audit_log"] = [
            {
                "id": entry.id,
                "action": entry.action,
                "details": json.loads(entry.details),
                "user_name": entry.user.full_name,
                "created_at": entry.created_at.isoformat(),
            }
            for entry in invoice.audit_log
        ]
    return data


def create_supplier_invoice(
    db: Session,
    *,
    supplier_id: int,
    uploaded_by: User,
    filename: str,
    content: bytes,
    invoice_reference: str | None,
    invoice_date: date | None,
) -> SupplierInvoice:
    if len(content) > MAX_INVOICE_BYTES:
        raise HTTPException(status_code=413, detail="La taille maximale d’une facture est de 10 Mo.")
    supplier = db.get(Supplier, supplier_id)
    if not supplier or not supplier.active:
        raise HTTPException(status_code=404, detail="Fournisseur introuvable ou inactif.")

    content_type, extension = validate_invoice_image(filename, content)
    digest = hashlib.sha256(content).hexdigest()
    if db.scalar(select(SupplierInvoice.id).where(SupplierInvoice.sha256 == digest)):
        raise HTTPException(status_code=409, detail="Cette image de facture a déjà été importée.")

    storage_dir = invoice_storage_dir()
    storage_dir.mkdir(parents=True, exist_ok=True)
    storage_key = f"{uuid.uuid4().hex}{extension}"
    storage_path = storage_dir / storage_key
    storage_path.write_bytes(content)

    invoice = SupplierInvoice(
        supplier_id=supplier.id,
        uploaded_by_user_id=uploaded_by.id,
        original_filename=_safe_original_filename(filename, extension),
        storage_key=storage_key,
        content_type=content_type,
        file_size=len(content),
        sha256=digest,
        invoice_reference=(invoice_reference or "").strip() or None,
        invoice_date=invoice_date,
    )
    db.add(invoice)
    try:
        db.flush()
        db.add(
            SupplierInvoiceAuditLog(
                invoice_id=invoice.id,
                user_id=uploaded_by.id,
                action="uploaded",
                details=json.dumps({"supplier_id": supplier.id, "sha256": digest}),
            )
        )
        db.commit()
    except IntegrityError as error:
        db.rollback()
        storage_path.unlink(missing_ok=True)
        raise HTTPException(status_code=409, detail="Cette image de facture a déjà été importée.") from error
    except SQLAlchemyError:
        db.rollback()
        storage_path.unlink(missing_ok=True)
        raise

    return db.scalar(
        select(SupplierInvoice)
        .options(selectinload(SupplierInvoice.supplier), selectinload(SupplierInvoice.uploaded_by))
        .where(SupplierInvoice.id == invoice.id)
    )


def update_supplier_invoice(
    db: Session,
    invoice: SupplierInvoice,
    updates: dict,
    user: User,
) -> SupplierInvoice:
    changes = {}
    if "supplier_id" in updates:
        supplier = db.get(Supplier, updates["supplier_id"])
        if not supplier or not supplier.active:
            raise HTTPException(status_code=404, detail="Fournisseur introuvable ou inactif.")
        if supplier.id != invoice.supplier_id:
            changes["supplier_id"] = {"from": invoice.supplier_id, "to": supplier.id}
            invoice.supplier_id = supplier.id
    for field in ("invoice_reference", "invoice_date"):
        if field in updates and updates[field] != getattr(invoice, field):
            previous = getattr(invoice, field)
            changes[field] = {
                "from": previous.isoformat() if isinstance(previous, date) else previous,
                "to": updates[field].isoformat() if isinstance(updates[field], date) else updates[field],
            }
            setattr(invoice, field, updates[field])

    if changes:
        db.add(
            SupplierInvoiceAuditLog(
                invoice_id=invoice.id,
                user_id=user.id,
                action="metadata_updated",
                details=json.dumps(changes, ensure_ascii=False),
            )
        )
        db.commit()
    return db.scalar(
        select(SupplierInvoice)
        .options(
            selectinload(SupplierInvoice.supplier),
            selectinload(SupplierInvoice.uploaded_by),
            selectinload(SupplierInvoice.audit_log).selectinload(SupplierInvoiceAuditLog.user),
        )
        .where(SupplierInvoice.id == invoice.id)
    )


def invoice_file_path(invoice: SupplierInvoice) -> Path:
    if not re.fullmatch(r"[a-f0-9]{32}\.(jpg|png)", invoice.storage_key):
        raise HTTPException(status_code=500, detail="Chemin de facture invalide.")
    path = invoice_storage_dir() / invoice.storage_key
    if not path.is_file():
        raise HTTPException(status_code=500, detail="Le fichier original de la facture est introuvable.")
    return path


def _pdf_invoice_image(invoice: SupplierInvoice) -> BytesIO:
    with Image.open(invoice_file_path(invoice)) as source:
        image = ImageOps.exif_transpose(source)
        image.thumbnail((1800, 2400), Image.Resampling.LANCZOS)
        if image.mode in {"RGBA", "LA"} or "transparency" in image.info:
            rgba = image.convert("RGBA")
            background = Image.new("RGB", rgba.size, "white")
            background.paste(rgba, mask=rgba.getchannel("A"))
            image = background
        elif image.mode != "RGB":
            image = image.convert("RGB")
        output = BytesIO()
        image.save(output, format="JPEG", quality=88, optimize=True)
        output.seek(0)
        return output


def _pdf_text(value: str, limit: int = 120) -> str:
    return "".join(character if character.isprintable() else " " for character in value).strip()[:limit]


def monthly_invoice_pdf(
    invoices: list[SupplierInvoice],
    *,
    year: int,
    month: int,
    business_name: str,
) -> bytes:
    output = BytesIO()
    document = canvas.Canvas(output, pagesize=A4, pageCompression=1)
    page_width, page_height = A4
    month_label = date(year, month, 1).strftime("%m/%Y")
    safe_business_name = _pdf_text(business_name) or "Grossiste"

    for invoice in invoices:
        document.setTitle(f"Factures fournisseurs {month_label}")
        document.setAuthor(safe_business_name)
        document.setFont("Helvetica-Bold", 17)
        document.drawString(42, page_height - 45, safe_business_name)
        document.setFont("Helvetica-Bold", 13)
        document.drawString(42, page_height - 68, f"Factures fournisseurs — {month_label}")
        document.setStrokeColorRGB(0.82, 0.84, 0.88)
        document.line(42, page_height - 82, page_width - 42, page_height - 82)

        document.setFont("Helvetica-Bold", 10)
        document.drawString(42, page_height - 104, f"Fournisseur : {_pdf_text(invoice.supplier.name, 90)}")
        document.setFont("Helvetica", 9)
        document.drawString(
            42,
            page_height - 121,
            f"Date facture : {invoice.invoice_date.isoformat() if invoice.invoice_date else 'Non renseignée'}",
        )
        document.drawString(
            42,
            page_height - 137,
            f"Référence : {_pdf_text(invoice.invoice_reference or 'Non renseignée')}",
        )
        document.drawString(
            42,
            page_height - 153,
            f"Importée le : {invoice.created_at.strftime('%d/%m/%Y %H:%M')} — {_pdf_text(invoice.uploaded_by.full_name)}",
        )

        image = ImageReader(_pdf_invoice_image(invoice))
        image_width, image_height = image.getSize()
        max_width = page_width - 84
        max_height = page_height - 205
        scale = min(max_width / image_width, max_height / image_height)
        rendered_width = image_width * scale
        rendered_height = image_height * scale
        document.drawImage(
            image,
            (page_width - rendered_width) / 2,
            28,
            width=rendered_width,
            height=rendered_height,
            preserveAspectRatio=True,
            mask="auto",
        )
        document.showPage()

    document.save()
    return output.getvalue()
