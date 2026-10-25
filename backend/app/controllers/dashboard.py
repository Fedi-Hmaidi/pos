from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database import get_db
from app.security import require_superadmin
from app.services import dashboard_data


router = APIRouter(
    prefix="/api/dashboard",
    tags=["dashboard"],
    dependencies=[Depends(require_superadmin)],
)


@router.get("")
def get_dashboard(db: Session = Depends(get_db)):
    return dashboard_data(db)
