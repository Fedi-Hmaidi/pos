from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.database import get_db
from app.models import CashMovement, CashSession, User
from app.schemas import CashCloseInput, CashMovementInput, CashSessionInput
from app.security import get_current_user, require_owned_cash_session
from app.services import cash_session_data


router = APIRouter(prefix="/api/cash-sessions", tags=["cash"])


@router.get("")
def list_sessions(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = (
        select(CashSession)
        .options(selectinload(CashSession.movements))
        .order_by(CashSession.opened_at.desc())
    )
    if current_user.role == "employee":
        query = query.where(CashSession.user_id == current_user.id)
    sessions = db.scalars(query).all()
    return [cash_session_data(session, db) for session in sessions]


@router.post("", status_code=201)
def open_session(
    payload: CashSessionInput,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    current = db.scalar(
        select(CashSession).where(
            CashSession.user_id == current_user.id,
            CashSession.closed_at.is_(None),
        )
    )
    if current:
        raise HTTPException(status_code=409, detail="Cet employé a déjà une caisse ouverte.")
    session = CashSession(
        user_id=current_user.id,
        employee_name=current_user.full_name,
        opening_amount=payload.opening_amount,
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return cash_session_data(session, db)


@router.post("/{session_id}/close")
def close_session(
    session_id: int,
    payload: CashCloseInput,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    session = db.scalar(
        select(CashSession)
        .options(selectinload(CashSession.movements))
        .where(CashSession.id == session_id)
    )
    if not session or session.closed_at:
        raise HTTPException(status_code=404, detail="Session de caisse ouverte introuvable.")
    require_owned_cash_session(current_user, session)
    session.closing_amount = payload.closing_amount
    session.closed_at = datetime.now()
    db.commit()
    return cash_session_data(session, db)


@router.post("/{session_id}/movements", status_code=201)
def add_movement(
    session_id: int,
    payload: CashMovementInput,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    session = db.get(CashSession, session_id)
    if not session or session.closed_at:
        raise HTTPException(status_code=404, detail="Session de caisse ouverte introuvable.")
    require_owned_cash_session(current_user, session)
    movement = CashMovement(session_id=session_id, **payload.model_dump())
    db.add(movement)
    db.commit()
    db.refresh(movement)
    return {
        "id": movement.id,
        "session_id": movement.session_id,
        "movement_type": movement.movement_type,
        "amount": movement.amount,
        "reason": movement.reason,
        "created_at": movement.created_at,
    }
