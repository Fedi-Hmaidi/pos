from sqlalchemy import text

from sqlalchemy import select

from app.database import Base, SessionLocal, engine
from app.models import Product, ProductUnit


def upgrade_legacy_columns() -> None:
    statements = [
        "ALTER TABLE products ADD COLUMN IF NOT EXISTS min_selling_price DOUBLE PRECISION NOT NULL DEFAULT 0",
        "ALTER TABLE products ADD COLUMN IF NOT EXISTS barcode VARCHAR(40)",
        "ALTER TABLE products ADD COLUMN IF NOT EXISTS brand VARCHAR(80)",
        "ALTER TABLE products ADD COLUMN IF NOT EXISTS description TEXT",
        "ALTER TABLE products ADD COLUMN IF NOT EXISTS image_url TEXT",
        "ALTER TABLE customers ADD COLUMN IF NOT EXISTS credit_limit DOUBLE PRECISION NOT NULL DEFAULT 0",
        "ALTER TABLE customers ADD COLUMN IF NOT EXISTS email VARCHAR(160)",
        "ALTER TABLE customers ADD COLUMN IF NOT EXISTS address TEXT",
        "ALTER TABLE customers ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT TRUE",
        "ALTER TABLE sales ADD COLUMN IF NOT EXISTS cash_session_id INTEGER REFERENCES cash_sessions(id)",
        "ALTER TABLE cash_sessions ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id)",
        "ALTER TABLE sales ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id)",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE",
        "CREATE UNIQUE INDEX IF NOT EXISTS ix_products_barcode_unique ON products (barcode) WHERE barcode IS NOT NULL",
    ]
    with engine.begin() as connection:
        for statement in statements:
            connection.execute(text(statement))

    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        products = db.scalars(select(Product)).all()
        for product in products:
            if not product.units:
                db.add(
                    ProductUnit(
                        product_id=product.id,
                        name=product.base_unit,
                        conversion_factor=1,
                        selling_price=product.selling_price,
                    )
                )
        db.commit()
