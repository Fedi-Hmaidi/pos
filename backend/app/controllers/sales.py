from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.database import get_db
from app.models import Sale, SaleLine, User
from app.schemas import SaleInput
from app.security import get_current_user
from app.services import create_sale, receipt_number, sale_data


router = APIRouter(prefix="/api/sales", tags=["sales"])


@router.get("")
def list_sales(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = (
        select(Sale)
        .options(selectinload(Sale.customer), selectinload(Sale.lines).selectinload(SaleLine.product))
        .order_by(Sale.created_at.desc())
        .limit(250)
    )
    if current_user.role == "employee":
        query = query.where(Sale.user_id == current_user.id)
    sales = db.scalars(query).all()
    return [sale_data(sale) for sale in sales]


@router.get("/{sale_id}/receipt")
def get_receipt(
    sale_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    sale = db.scalar(
        select(Sale)
        .options(selectinload(Sale.customer), selectinload(Sale.lines).selectinload(SaleLine.product))
        .where(Sale.id == sale_id)
    )
    if not sale or (current_user.role == "employee" and sale.user_id != current_user.id):
        raise HTTPException(status_code=404, detail="Reçu introuvable.")
    data = sale_data(sale)
    data["receipt_number"] = receipt_number(sale.id)
    return data


@router.post("", status_code=201)
def post_sale(
    payload: SaleInput,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return sale_data(create_sale(db, payload, current_user))
