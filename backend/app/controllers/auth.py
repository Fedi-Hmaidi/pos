from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import AuthSession, User
from app.schemas import ChangePasswordInput, LoginInput
from app.security import (
    COOKIE_NAME,
    create_session,
    get_current_user,
    hash_password,
    token_digest,
    user_data,
    verify_password,
)


router = APIRouter(prefix="/api/auth", tags=["authentication"])


@router.get("/status")
def auth_status(db: Session = Depends(get_db)):
    return {"setup_required": (db.scalar(select(func.count(User.id))) or 0) == 0}


@router.post("/login")
def login(payload: LoginInput, response: Response, db: Session = Depends(get_db)):
    email = str(payload.email).lower()
    user = db.scalar(select(User).where(func.lower(User.email) == email))
    if not user or not user.active or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Email ou mot de passe incorrect.")
    create_session(db, user, response)
    return user_data(user)


@router.get("/me")
def current_user(user: User = Depends(get_current_user)):
    return user_data(user)


@router.post("/change-password")
def change_password(
    payload: ChangePasswordInput,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(status_code=400, detail="Mot de passe actuel incorrect.")
    if verify_password(payload.new_password, user.password_hash):
        raise HTTPException(status_code=422, detail="Choisissez un nouveau mot de passe différent.")

    token = request.cookies.get(COOKIE_NAME)
    if not token:
        raise HTTPException(status_code=401, detail="Authentification requise.")
    user.password_hash = hash_password(payload.new_password)
    user.must_change_password = False
    db.execute(
        delete(AuthSession).where(
            AuthSession.user_id == user.id,
            AuthSession.token_hash != token_digest(token),
        )
    )
    db.commit()
    db.refresh(user)
    return user_data(user)


@router.post("/logout", status_code=204)
def logout(request: Request, response: Response, db: Session = Depends(get_db)):
    token = request.cookies.get(COOKIE_NAME)
    if token:
        auth_session = db.scalar(
            select(AuthSession).where(AuthSession.token_hash == token_digest(token))
        )
        if auth_session:
            db.delete(auth_session)
            db.commit()
    response.delete_cookie(COOKIE_NAME, path="/", httponly=True, samesite="lax")
