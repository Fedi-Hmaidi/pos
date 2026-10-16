from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.database import get_db
from app.models import Product, ProductUnit, User
from app.schemas import ProductInput, ProductPatch
from app.security import get_current_user, require_superadmin
from app.services import product_data


router = APIRouter(prefix="/api/products", tags=["products"])


@router.get("")
def list_products(
    search: str = "",
    category: str | None = None,
    active: bool | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = select(Product).options(selectinload(Product.units)).order_by(Product.name)
    if current_user.role == "employee":
        active = True
    if active is not None:
        query = query.where(Product.active.is_(active))
    if category:
        query = query.where(Product.category == category)
    if search:
        term = f"%{search}%"
        query = query.where(Product.name.ilike(term) | Product.sku.ilike(term) | Product.barcode.ilike(term))
    return [product_data(product) for product in db.scalars(query).all()]


@router.get("/categories")
def list_categories(db: Session = Depends(get_db)):
    return db.scalars(
        select(Product.category).where(Product.active.is_(True)).distinct().order_by(Product.category)
    ).all()


@router.post("", status_code=201, dependencies=[Depends(require_superadmin)])
def create_product(payload: ProductInput, db: Session = Depends(get_db)):
    product = Product(**payload.model_dump(exclude={"units"}))
    product.units = [ProductUnit(**unit.model_dump()) for unit in payload.units]
    db.add(product)
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status_code=409, detail="SKU ou code-barres déjà utilisé.") from error
    db.refresh(product)
    return product_data(product)


@router.patch("/{product_id}", dependencies=[Depends(require_superadmin)])
def update_product(product_id: int, payload: ProductPatch, db: Session = Depends(get_db)):
    product = db.scalar(
        select(Product).options(selectinload(Product.units)).where(Product.id == product_id)
    )
    if not product:
        raise HTTPException(status_code=404, detail="Produit introuvable.")
    values = payload.model_dump(exclude_unset=True, exclude={"units"})
    for key, value in values.items():
        setattr(product, key, value)
    if payload.units is not None:
        product.units.clear()
        db.flush()
        product.units.extend(ProductUnit(**unit.model_dump()) for unit in payload.units)
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status_code=409, detail="SKU ou code-barres déjà utilisé.") from error
    db.refresh(product)
    return product_data(product)


@router.delete("/{product_id}", status_code=204, dependencies=[Depends(require_superadmin)])
def archive_product(product_id: int, db: Session = Depends(get_db)):
    product = db.get(Product, product_id)
    if not product:
        raise HTTPException(status_code=404, detail="Produit introuvable.")
    product.active = False
    db.commit()
