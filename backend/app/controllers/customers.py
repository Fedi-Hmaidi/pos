from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Customer
from app.schemas import CustomerInput, CustomerPatch
from app.security import require_superadmin
from app.services import customer_data


router = APIRouter(prefix="/api/customers", tags=["customers"])


@router.get("")
def list_customers(search: str = "", db: Session = Depends(get_db)):
    query = select(Customer).where(Customer.active.is_(True)).order_by(Customer.name)
    if search:
        query = query.where(Customer.name.ilike(f"%{search}%"))
    return [customer_data(customer) for customer in db.scalars(query).all()]


@router.post("", status_code=201, dependencies=[Depends(require_superadmin)])
def create_customer(payload: CustomerInput, db: Session = Depends(get_db)):
    customer = Customer(**payload.model_dump())
    db.add(customer)
    db.commit()
    db.refresh(customer)
    return customer_data(customer)


@router.patch("/{customer_id}", dependencies=[Depends(require_superadmin)])
def update_customer(customer_id: int, payload: CustomerPatch, db: Session = Depends(get_db)):
    customer = db.get(Customer, customer_id)
    if not customer:
        raise HTTPException(status_code=404, detail="Client introuvable.")
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(customer, key, value)
    db.commit()
    db.refresh(customer)
    return customer_data(customer)
