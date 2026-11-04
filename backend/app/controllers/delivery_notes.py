from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.database import get_db
from app.models import DeliveryNote, Sale, User
from app.schemas import DeliveryNoteInput
from app.security import get_current_user
from app.services import create_delivery_note, delivery_note_data


router = APIRouter(prefix="/api/delivery-notes", tags=["delivery notes"])


@router.get("")
def list_delivery_notes(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = (
        select(DeliveryNote)
        .join(DeliveryNote.sale)
        .options(selectinload(DeliveryNote.sale), selectinload(DeliveryNote.lines))
        .order_by(DeliveryNote.created_at.desc())
        .limit(250)
    )
    if current_user.role == "employee":
        query = query.where(Sale.user_id == current_user.id)
    notes = db.scalars(query).all()
    return [delivery_note_data(note) for note in notes]


@router.get("/{note_id}")
def get_delivery_note(
    note_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    note = db.scalar(
        select(DeliveryNote)
        .options(selectinload(DeliveryNote.sale), selectinload(DeliveryNote.lines))
        .where(DeliveryNote.id == note_id)
    )
    if not note or (
        current_user.role == "employee" and note.sale.user_id != current_user.id
    ):
        raise HTTPException(status_code=404, detail="Bon de livraison introuvable.")
    return delivery_note_data(note)


@router.post("", status_code=201)
def post_delivery_note(
    payload: DeliveryNoteInput,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return delivery_note_data(create_delivery_note(db, payload, current_user))
