from contextlib import asynccontextmanager
import os
from urllib.parse import urlsplit

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.controllers import (
    auth,
    cash,
    customers,
    dashboard,
    delivery_notes,
    products,
    purchases,
    sales,
    supplier_invoices,
    suppliers,
    users,
)
from app.database import engine
from app.migrations import upgrade_legacy_columns
from app.models import Base
from app.security import get_current_user, require_password_changed


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(engine)
    upgrade_legacy_columns()
    yield


app = FastAPI(title="MarchéPro API", version="2.0.0", lifespan=lifespan)
allowed_origins = [
    origin.strip()
    for origin in os.getenv(
        "APP_ORIGINS",
        "http://localhost:3001,http://localhost:5173,http://localhost:8000",
    ).split(",")
    if origin.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def validate_mutation_origin(request: Request, call_next):
    if request.method in {"POST", "PUT", "PATCH", "DELETE"}:
        origin = request.headers.get("origin")
        referer = request.headers.get("referer")
        request_origin = origin or (
            f"{urlsplit(referer).scheme}://{urlsplit(referer).netloc}" if referer else None
        )
        if request_origin and request_origin.rstrip("/") not in allowed_origins:
            return JSONResponse(status_code=403, content={"detail": "Origine de requête non autorisée."})
    return await call_next(request)


app.include_router(auth.router)

for router in (
    users.router,
    dashboard.router,
    products.router,
    customers.router,
    suppliers.router,
    sales.router,
    delivery_notes.router,
    supplier_invoices.router,
    purchases.router,
    cash.router,
):
    app.include_router(
        router,
        dependencies=[Depends(get_current_user), Depends(require_password_changed)],
    )


@app.get("/api")
def index():
    return {"name": "MarchéPro", "docs": "/docs"}


@app.get("/api/health")
def health():
    with engine.connect() as connection:
        connection.execute(text("SELECT 1"))
    return {"status": "ok", "database": "connected"}
