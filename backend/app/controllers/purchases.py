from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.database import get_db
from app.models import Purchase, PurchaseLine
from app.schemas import PurchaseInput
from app.security import require_superadmin
from app.services import create_purchase, purchase_data


router = APIRouter(
    prefix="/api/purchases",
    tags=["purchases"],
    dependencies=[Depends(require_superadmin)],
)


@router.get("")
def list_purchases(db: Session = Depends(get_db)):
    purchases = db.scalars(
        select(Purchase)
        .options(
            selectinload(Purchase.supplier),
            selectinload(Purchase.lines).selectinload(PurchaseLine.product),
        )
        .order_by(Purchase.created_at.desc())
        .limit(250)
    ).all()
    return [purchase_data(purchase) for purchase in purchases]


@router.post("", status_code=201)
def post_purchase(payload: PurchaseInput, db: Session = Depends(get_db)):
    return purchase_data(create_purchase(db, payload))
