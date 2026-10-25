from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Supplier
from app.schemas import SupplierInput, SupplierPatch
from app.security import require_superadmin
from app.services import supplier_data


router = APIRouter(
    prefix="/api/suppliers",
    tags=["suppliers"],
)


@router.get("")
def list_suppliers(search: str = "", db: Session = Depends(get_db)):
    query = select(Supplier).where(Supplier.active.is_(True)).order_by(Supplier.name)
    if search:
        query = query.where(Supplier.name.ilike(f"%{search}%"))
    return [supplier_data(supplier) for supplier in db.scalars(query).all()]


@router.post("", status_code=201, dependencies=[Depends(require_superadmin)])
def create_supplier(payload: SupplierInput, db: Session = Depends(get_db)):
    supplier = Supplier(**payload.model_dump())
    db.add(supplier)
    db.commit()
    db.refresh(supplier)
    return supplier_data(supplier)


@router.patch("/{supplier_id}", dependencies=[Depends(require_superadmin)])
def update_supplier(supplier_id: int, payload: SupplierPatch, db: Session = Depends(get_db)):
    supplier = db.get(Supplier, supplier_id)
    if not supplier:
        raise HTTPException(status_code=404, detail="Fournisseur introuvable.")
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(supplier, key, value)
    db.commit()
    db.refresh(supplier)
    return supplier_data(supplier)
