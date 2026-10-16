import unittest

from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.database import Base
from app.models import CashSession, Customer, Product, ProductUnit, Supplier
from app.schemas import PurchaseInput, PurchaseLineInput, SaleInput, SaleLineInput
from app.services import create_purchase, create_sale


class InventoryServiceTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine)
        self.product = Product(
            name="Produit test",
            sku="TEST-001",
            category="Test",
            stock=24,
            base_unit="pièce",
            purchase_price=2,
            selling_price=2,
        )
        self.product.units = [
            ProductUnit(name="Carton", conversion_factor=12, selling_price=42),
            ProductUnit(name="Pièce", conversion_factor=1, selling_price=4),
        ]
        self.customer = Customer(name="Client test", credit_limit=500)
        self.supplier = Supplier(name="Fournisseur test")
        self.session = CashSession(employee_name="Caissier test", opening_amount=100)
        self.db.add_all([self.product, self.customer, self.supplier, self.session])
        self.db.commit()

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def test_sale_converts_bulk_unit_and_records_customer_credit(self):
        carton = next(unit for unit in self.product.units if unit.name == "Carton")
        payload = SaleInput(
            customer_id=self.customer.id,
            cash_session_id=self.session.id,
            employee_name=self.session.employee_name,
            payment_method="Crédit",
            lines=[
                SaleLineInput(
                    product_id=self.product.id,
                    unit_id=carton.id,
                    quantity=1,
                )
            ],
        )

        sale = create_sale(self.db, payload)

        self.db.refresh(self.product)
        self.db.refresh(self.customer)
        self.assertEqual(sale.total, 42)
        self.assertEqual(self.product.stock, 12)
        self.assertEqual(self.customer.balance_due, 42)

    def test_sale_rejects_quantity_above_available_stock(self):
        carton = next(unit for unit in self.product.units if unit.name == "Carton")
        payload = SaleInput(
            cash_session_id=self.session.id,
            employee_name=self.session.employee_name,
            lines=[
                SaleLineInput(
                    product_id=self.product.id,
                    unit_id=carton.id,
                    quantity=3,
                )
            ],
        )

        with self.assertRaises(HTTPException) as error:
            create_sale(self.db, payload)

        self.assertEqual(error.exception.status_code, 409)
        self.db.rollback()
        self.db.refresh(self.product)
        self.assertEqual(self.product.stock, 24)

    def test_purchase_replenishes_stock_and_updates_weighted_cost(self):
        payload = PurchaseInput(
            supplier_id=self.supplier.id,
            lines=[
                PurchaseLineInput(
                    product_id=self.product.id,
                    quantity=12,
                    unit_cost=4,
                )
            ],
        )

        purchase = create_purchase(self.db, payload)

        self.db.refresh(self.product)
        self.assertEqual(purchase.total, 48)
        self.assertEqual(self.product.stock, 36)
        self.assertEqual(self.product.purchase_price, 8 / 3)


if __name__ == "__main__":
    unittest.main()
