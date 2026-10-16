from datetime import date, datetime, time, timedelta

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.models import (
    CashMovement,
    CashSession,
    Customer,
    DeliveryNote,
    DeliveryNoteLine,
    Product,
    ProductUnit,
    Purchase,
    PurchaseLine,
    Sale,
    SaleLine,
    Supplier,
    User,
)
from app.schemas import DeliveryNoteInput


def receipt_number(sale_id: int) -> str:
    return f"REC-{sale_id:06d}"


def product_data(product: Product) -> dict:
    return {
        "id": product.id,
        "name": product.name,
        "sku": product.sku,
        "barcode": product.barcode,
        "brand": product.brand,
        "category": product.category,
        "description": product.description,
        "image_url": product.image_url,
        "stock": product.stock,
        "base_unit": product.base_unit,
        "purchase_price": product.purchase_price,
        "selling_price": product.selling_price,
        "min_selling_price": product.min_selling_price,
        "minimum_stock": product.minimum_stock,
        "expiration_date": product.expiration_date,
        "active": product.active,
        "units": [
            {
                "id": unit.id,
                "name": unit.name,
                "conversion_factor": unit.conversion_factor,
                "selling_price": unit.selling_price,
            }
            for unit in product.units
        ],
    }


def customer_data(customer: Customer) -> dict:
    return {
        "id": customer.id,
        "name": customer.name,
        "phone": customer.phone,
        "customer_type": customer.customer_type,
        "balance_due": customer.balance_due,
        "credit_limit": customer.credit_limit,
        "email": customer.email,
        "address": customer.address,
        "active": customer.active,
    }


def supplier_data(supplier: Supplier) -> dict:
    return {
        "id": supplier.id,
        "name": supplier.name,
        "phone": supplier.phone,
        "email": supplier.email,
        "address": supplier.address,
        "active": supplier.active,
    }


def sale_data(sale: Sale) -> dict:
    paid = sale.total if sale.payment_method in ("Espèces", "Carte") else 0.0
    return {
        "id": sale.id,
        "receipt_number": receipt_number(sale.id),
        "customer_id": sale.customer_id,
        "cash_session_id": sale.cash_session_id,
        "customer_name": sale.customer.name if sale.customer else "Client comptoir",
        "employee_name": sale.employee_name,
        "payment_method": sale.payment_method,
        "total": sale.total,
        "amount_paid": paid,
        "amount_due": sale.total - paid,
        "created_at": sale.created_at,
        "lines": [
            {
                "product_id": line.product_id,
                "product_name": line.product.name,
                "quantity": line.quantity,
                "unit_name": line.unit_name,
                "conversion_factor": line.conversion_factor,
                "unit_price": line.unit_price,
                "line_total": line.quantity * line.unit_price,
            }
            for line in sale.lines
        ],
    }


def delivery_note_data(note: DeliveryNote) -> dict:
    return {
        "id": note.id,
        "document_number": note.document_number,
        "sale_id": note.sale_id,
        "receipt_number": receipt_number(note.sale_id),
        "client_name": note.client_name,
        "matricule_fiscal": note.matricule_fiscal,
        "total_amount": note.total_amount,
        "payment_method": note.sale.payment_method,
        "sale_date": note.sale.created_at,
        "created_at": note.created_at,
        "lines": [
            {
                "product_name": line.product_name,
                "quantity": line.quantity,
                "unit_name": line.unit_name,
                "unit_price": line.unit_price,
                "line_total": line.line_total,
            }
            for line in note.lines
        ],
    }


def purchase_data(purchase: Purchase) -> dict:
    return {
        "id": purchase.id,
        "reference": purchase.reference,
        "supplier_id": purchase.supplier_id,
        "supplier_name": purchase.supplier.name,
        "total": purchase.total,
        "status": purchase.status,
        "created_at": purchase.created_at,
        "lines": [
            {
                "product_id": line.product_id,
                "product_name": line.product.name,
                "quantity": line.quantity,
                "unit_cost": line.unit_cost,
            }
            for line in purchase.lines
        ],
    }


def cash_session_data(session: CashSession, db: Session) -> dict:
    sales_total = db.scalar(
        select(func.coalesce(func.sum(Sale.total), 0)).where(
            Sale.cash_session_id == session.id,
        )
    )
    return {
        "id": session.id,
        "user_id": session.user_id,
        "employee_name": session.employee_name,
        "opening_amount": session.opening_amount,
        "closing_amount": session.closing_amount,
        "opened_at": session.opened_at,
        "closed_at": session.closed_at,
        "sales_total": float(sales_total or 0),
        "movements": [
            {
                "id": movement.id,
                "movement_type": movement.movement_type,
                "amount": movement.amount,
                "reason": movement.reason,
                "created_at": movement.created_at,
            }
            for movement in session.movements
        ],
    }


def create_sale(db: Session, payload, user: User | None = None) -> Sale:
    cash_session = db.get(CashSession, payload.cash_session_id)
    if not cash_session or cash_session.closed_at:
        raise HTTPException(status_code=409, detail="Ouvrez une session de caisse pour cet employé.")
    if user and cash_session.user_id != user.id:
        raise HTTPException(status_code=404, detail="Session de caisse introuvable.")
    if not user and cash_session.employee_name != payload.employee_name:
        raise HTTPException(status_code=409, detail="Ouvrez une session de caisse pour cet employé.")
    customer = db.get(Customer, payload.customer_id) if payload.customer_id else None
    if payload.customer_id and (not customer or not customer.active):
        raise HTTPException(status_code=404, detail="Client introuvable.")

    sale = Sale(
        customer_id=payload.customer_id,
        cash_session_id=cash_session.id,
        user_id=user.id if user else None,
        employee_name=user.full_name if user else payload.employee_name,
        payment_method=payload.payment_method,
        total=0,
    )
    total = 0.0
    for line in payload.lines:
        product = db.scalar(
            select(Product).where(Product.id == line.product_id).with_for_update()
        )
        unit = db.get(ProductUnit, line.unit_id)
        if not product or not product.active or not unit or unit.product_id != product.id:
            raise HTTPException(status_code=404, detail="Produit ou unité introuvable.")
        stock_used = line.quantity * unit.conversion_factor
        if stock_used > product.stock:
            raise HTTPException(status_code=409, detail=f"Stock insuffisant pour {product.name}.")
        product.stock -= stock_used
        total += line.quantity * unit.selling_price
        sale.lines.append(
            SaleLine(
                product_id=product.id,
                quantity=line.quantity,
                unit_name=unit.name,
                conversion_factor=unit.conversion_factor,
                unit_price=unit.selling_price,
            )
        )

    if payload.payment_method == "Crédit":
        if not customer:
            raise HTTPException(status_code=422, detail="Un client est obligatoire pour une vente à crédit.")
        if customer.credit_limit and customer.balance_due + total > customer.credit_limit:
            raise HTTPException(status_code=409, detail="Le plafond de crédit de ce client serait dépassé.")
        customer.balance_due += total
    sale.total = total
    db.add(sale)
    db.commit()
    db.refresh(sale)
    return db.scalar(
        select(Sale)
        .options(selectinload(Sale.customer), selectinload(Sale.lines).selectinload(SaleLine.product))
        .where(Sale.id == sale.id)
    )


def create_delivery_note(
    db: Session,
    payload: DeliveryNoteInput,
    user: User,
) -> DeliveryNote:
    sale = db.scalar(
        select(Sale)
        .options(selectinload(Sale.lines).selectinload(SaleLine.product))
        .where(Sale.id == payload.sale_id)
        .with_for_update()
    )
    if not sale or (user.role == "employee" and sale.user_id != user.id):
        raise HTTPException(status_code=404, detail="Reçu introuvable.")
    if sale.payment_method not in ("Espèces", "Carte"):
        raise HTTPException(status_code=409, detail="Un bon de livraison exige un reçu payé.")
    if db.scalar(select(DeliveryNote.id).where(DeliveryNote.sale_id == sale.id)):
        raise HTTPException(status_code=409, detail="Un bon de livraison existe déjà pour ce reçu.")

    note = DeliveryNote(
        document_number=f"BL-{sale.created_at:%Y%m%d}-{sale.id:06d}",
        sale_id=sale.id,
        created_by_user_id=user.id,
        client_name=payload.client_name,
        matricule_fiscal=payload.matricule_fiscal,
        total_amount=sale.total,
        lines=[
            DeliveryNoteLine(
                product_name=line.product.name,
                quantity=line.quantity,
                unit_name=line.unit_name,
                unit_price=line.unit_price,
                line_total=line.quantity * line.unit_price,
            )
            for line in sale.lines
        ],
    )
    db.add(note)
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status_code=409, detail="Un bon de livraison existe déjà pour ce reçu.") from error
    return db.scalar(
        select(DeliveryNote)
        .options(selectinload(DeliveryNote.sale), selectinload(DeliveryNote.lines))
        .where(DeliveryNote.id == note.id)
    )


def create_purchase(db: Session, payload) -> Purchase:
    supplier = db.get(Supplier, payload.supplier_id)
    if not supplier or not supplier.active:
        raise HTTPException(status_code=404, detail="Fournisseur introuvable.")
    purchase = Purchase(
        supplier_id=supplier.id,
        reference=f"ACH-{datetime.now():%Y%m%d%H%M%S%f}",
        total=0,
    )
    total = 0.0
    for line in payload.lines:
        product = db.scalar(
            select(Product).where(Product.id == line.product_id).with_for_update()
        )
        if not product or not product.active:
            raise HTTPException(status_code=404, detail=f"Produit {line.product_id} introuvable.")
        previous_stock = product.stock
        product.stock += line.quantity
        if product.stock:
            product.purchase_price = (
                previous_stock * product.purchase_price + line.quantity * line.unit_cost
            ) / product.stock
        total += line.quantity * line.unit_cost
        purchase.lines.append(
            PurchaseLine(
                product_id=product.id,
                quantity=line.quantity,
                unit_cost=line.unit_cost,
            )
        )
    purchase.total = total
    db.add(purchase)
    db.commit()
    db.refresh(purchase)
    return db.scalar(
        select(Purchase)
        .options(
            selectinload(Purchase.supplier),
            selectinload(Purchase.lines).selectinload(PurchaseLine.product),
        )
        .where(Purchase.id == purchase.id)
    )


def dashboard_data(db: Session) -> dict:
    today = date.today()
    start_today = datetime.combine(today, time.min)
    start_week = datetime.combine(today - timedelta(days=6), time.min)
    sales_today = db.scalars(
        select(Sale)
        .options(selectinload(Sale.lines).selectinload(SaleLine.product))
        .where(Sale.created_at >= start_today)
        .order_by(Sale.created_at.desc())
    ).all()
    all_products = db.scalars(select(Product)).all()
    recent_sales = db.scalars(
        select(Sale)
        .options(selectinload(Sale.customer), selectinload(Sale.lines).selectinload(SaleLine.product))
        .order_by(Sale.created_at.desc())
        .limit(8)
    ).all()
    week_sales = db.scalars(
        select(Sale).where(Sale.created_at >= start_week)
    ).all()
    daily_totals = {start_week.date() + timedelta(days=i): 0.0 for i in range(7)}
    for sale in week_sales:
        if sale.created_at.date() in daily_totals:
            daily_totals[sale.created_at.date()] += sale.total
    employee_totals: dict[str, float] = {}
    payment_totals: dict[str, float] = {}
    category_totals: dict[str, float] = {}
    for sale in sales_today:
        employee_totals[sale.employee_name] = employee_totals.get(sale.employee_name, 0) + sale.total
        payment_totals[sale.payment_method] = payment_totals.get(sale.payment_method, 0) + sale.total
        for line in sale.lines:
            category = line.product.category
            category_totals[category] = category_totals.get(category, 0) + line.quantity * line.unit_price
    revenue = sum(sale.total for sale in sales_today)
    profit = sum(
        max(0, (line.unit_price - line.product.purchase_price * line.conversion_factor) * line.quantity)
        for sale in sales_today
        for line in sale.lines
    )
    low_stock = [product_data(p) for p in all_products if p.active and p.stock <= p.minimum_stock]
    return {
        "revenue_today": revenue,
        "profit_today": profit,
        "sales_count_today": len(sales_today),
        "product_count": sum(1 for p in all_products if p.active),
        "customer_count": db.scalar(select(func.count(Customer.id)).where(Customer.active.is_(True))) or 0,
        "outstanding_debt": db.scalar(select(func.coalesce(func.sum(Customer.balance_due), 0))) or 0,
        "inventory_value": sum(p.stock * p.purchase_price for p in all_products if p.active),
        "active_cash_sessions": db.scalar(
            select(func.count(CashSession.id)).where(CashSession.closed_at.is_(None))
        ) or 0,
        "sales_over_time": [
            {"date": key.isoformat(), "total": value} for key, value in daily_totals.items()
        ],
        "sales_by_employee": [
            {"name": key, "total": value} for key, value in employee_totals.items()
        ],
        "sales_by_category": [
            {"name": key, "total": value} for key, value in category_totals.items()
        ],
        "payment_methods": [
            {"name": key, "total": value} for key, value in payment_totals.items()
        ],
        "recent_sales": [sale_data(sale) for sale in recent_sales],
        "low_stock": low_stock,
    }
