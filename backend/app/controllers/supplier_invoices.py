from datetime import date, datetime, time, timedelta
import os

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse, Response
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.database import get_db
from app.invoice_services import (
    create_supplier_invoice,
    invoice_file_path,
    monthly_invoice_pdf,
    supplier_invoice_data,
    update_supplier_invoice,
)
from app.models import SupplierInvoice, SupplierInvoiceAuditLog, User
from app.schemas import SupplierInvoicePatch
from app.security import get_current_user, require_superadmin


router = APIRouter(prefix="/api/supplier-invoices", tags=["supplier invoices"])


def _invoice_query():
    return select(SupplierInvoice).options(
        selectinload(SupplierInvoice.supplier),
        selectinload(SupplierInvoice.uploaded_by),
    )


def _get_invoice(db: Session, invoice_id: int, include_audit: bool = False):
    query = _invoice_query().where(SupplierInvoice.id == invoice_id)
    if include_audit:
        query = query.options(
            selectinload(SupplierInvoice.audit_log).selectinload(SupplierInvoiceAuditLog.user)
        )
    invoice = db.scalar(query)
    if not invoice:
        raise HTTPException(status_code=404, detail="Facture fournisseur introuvable.")
    return invoice


@router.get("")
def list_supplier_invoices(
    supplier_id: int | None = Query(default=None, gt=0),
    uploaded_from: date | None = None,
    uploaded_to: date | None = None,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    if uploaded_from and uploaded_to and uploaded_from > uploaded_to:
        raise HTTPException(status_code=422, detail="La date de début doit précéder la date de fin.")
    query = _invoice_query().order_by(SupplierInvoice.created_at.desc())
    if supplier_id:
        query = query.where(SupplierInvoice.supplier_id == supplier_id)
    if uploaded_from:
        query = query.where(
            SupplierInvoice.created_at >= datetime.combine(uploaded_from, time.min)
        )
    if uploaded_to:
        query = query.where(
            SupplierInvoice.created_at < datetime.combine(uploaded_to + timedelta(days=1), time.min)
        )
    return [
        supplier_invoice_data(invoice)
        for invoice in db.scalars(query).all()
    ]


@router.post("", status_code=201)
async def upload_supplier_invoice(
    supplier_id: int = Form(gt=0),
    invoice_reference: str | None = Form(default=None, max_length=120),
    invoice_date: str = Form(default=""),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not file.filename:
        raise HTTPException(status_code=422, detail="Sélectionnez un fichier image.")
    content = await file.read(10 * 1024 * 1024 + 1)
    if len(content) > 10 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="La taille maximale d’une facture est de 10 Mo.")
    parsed_invoice_date = None
    if invoice_date.strip():
        try:
            parsed_invoice_date = date.fromisoformat(invoice_date)
        except ValueError as error:
            raise HTTPException(status_code=422, detail="La date de facture est invalide.") from error
    invoice = create_supplier_invoice(
        db,
        supplier_id=supplier_id,
        uploaded_by=current_user,
        filename=file.filename,
        content=content,
        invoice_reference=invoice_reference,
        invoice_date=parsed_invoice_date,
    )
    return supplier_invoice_data(invoice)


@router.get("/export.pdf", dependencies=[Depends(require_superadmin)])
def export_monthly_supplier_invoices(
    year: int = Query(ge=2000, le=2100),
    month: int = Query(ge=1, le=12),
    db: Session = Depends(get_db),
):
    start = datetime(year, month, 1)
    end = datetime(year + (month == 12), 1 if month == 12 else month + 1, 1)
    invoices = db.scalars(
        _invoice_query()
        .where(SupplierInvoice.created_at >= start, SupplierInvoice.created_at < end)
        .order_by(SupplierInvoice.supplier_id, SupplierInvoice.created_at)
    ).all()
    if not invoices:
        raise HTTPException(status_code=404, detail="Aucune facture importée pour ce mois.")
    pdf = monthly_invoice_pdf(
        invoices,
        year=year,
        month=month,
        business_name=os.getenv("BUSINESS_NAME", "MarchéPro — Grossiste alimentaire"),
    )
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="factures-fournisseurs-{year}-{month:02d}.pdf"',
            "Cache-Control": "private, no-store",
        },
    )


@router.get("/{invoice_id}/image")
def get_supplier_invoice_image(
    invoice_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    invoice = _get_invoice(db, invoice_id)
    return FileResponse(
        invoice_file_path(invoice),
        media_type=invoice.content_type,
        filename=invoice.storage_key,
        content_disposition_type="inline",
        headers={"X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store"},
    )


@router.get("/{invoice_id}")
def get_supplier_invoice(
    invoice_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    return supplier_invoice_data(_get_invoice(db, invoice_id, include_audit=True), include_audit=True)


@router.patch("/{invoice_id}")
def patch_supplier_invoice(
    invoice_id: int,
    payload: SupplierInvoicePatch,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    invoice = _get_invoice(db, invoice_id)
    if current_user.role != "superadmin" and invoice.uploaded_by_user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Facture fournisseur introuvable.")
    updated = update_supplier_invoice(
        db,
        invoice,
        payload.model_dump(exclude_unset=True),
        current_user,
    )
    return supplier_invoice_data(updated, include_audit=True)
