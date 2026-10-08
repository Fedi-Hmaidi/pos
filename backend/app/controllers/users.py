from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import AuthSession, User
from app.schemas import EmployeeInput, EmployeePatch
from app.security import hash_password, require_superadmin, user_data


router = APIRouter(
    prefix="/api/users",
    tags=["users"],
    dependencies=[Depends(require_superadmin)],
)


@router.get("")
def list_employees(db: Session = Depends(get_db)):
    employees = db.scalars(
        select(User).where(User.role == "employee").order_by(User.full_name)
    ).all()
    return [user_data(user) for user in employees]


@router.post("", status_code=201)
def create_employee(payload: EmployeeInput, db: Session = Depends(get_db)):
    employee = User(
        email=str(payload.email).lower(),
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        role="employee",
        must_change_password=True,
    )
    db.add(employee)
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status_code=409, detail="Cette adresse email est déjà utilisée.") from error
    db.refresh(employee)
    return user_data(employee)


@router.patch("/{user_id}")
def update_employee(user_id: int, payload: EmployeePatch, db: Session = Depends(get_db)):
    employee = db.scalar(
        select(User).where(User.id == user_id, User.role == "employee")
    )
    if not employee:
        raise HTTPException(status_code=404, detail="Employé introuvable.")
    employee.active = payload.active
    if not payload.active:
        db.execute(delete(AuthSession).where(AuthSession.user_id == employee.id))
    db.commit()
    db.refresh(employee)
    return user_data(employee)
