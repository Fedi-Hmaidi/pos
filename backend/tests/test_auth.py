import unittest
from http.cookies import SimpleCookie

from fastapi import HTTPException, Response
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from starlette.requests import Request

from app.database import Base
from app.models import AuthSession, CashSession, Product, ProductUnit, User
from app.schemas import SaleInput, SaleLineInput
from app.security import (
    COOKIE_NAME,
    can_access_cash_session,
    create_session,
    get_current_user,
    hash_password,
    require_password_changed,
    require_superadmin,
    verify_password,
)
from app.services import create_sale


class AuthenticationTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine)
        self.admin = User(
            email="admin@example.test",
            full_name="Administrateur",
            password_hash=hash_password("a-long-test-password"),
            role="superadmin",
        )
        self.employee = User(
            email="employee@example.test",
            full_name="Employé",
            password_hash=hash_password("a-long-test-password"),
            role="employee",
        )
        self.db.add_all([self.admin, self.employee])
        self.db.commit()

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def request_with_cookie(self, token: str) -> Request:
        return Request({
            "type": "http",
            "headers": [(b"cookie", f"{COOKIE_NAME}={token}".encode())],
        })

    def test_session_cookie_is_http_only_and_resolves_to_active_user(self):
        response = Response()
        create_session(self.db, self.employee, response)
        cookie = SimpleCookie()
        cookie.load(response.headers["set-cookie"])
        token = cookie[COOKIE_NAME].value

        self.assertIn("httponly", response.headers["set-cookie"].lower())
        self.assertEqual(get_current_user(self.request_with_cookie(token), self.db).id, self.employee.id)
        session = self.db.scalar(select(AuthSession))
        self.assertNotEqual(session.token_hash, token)

    def test_password_hash_verifies_without_storing_the_plaintext(self):
        self.assertTrue(verify_password("a-long-test-password", self.employee.password_hash))
        self.assertFalse(verify_password("incorrect-password", self.employee.password_hash))
        self.assertNotIn("a-long-test-password", self.employee.password_hash)

    def test_temporary_password_blocks_business_access_until_changed(self):
        self.employee.must_change_password = True
        with self.assertRaises(HTTPException) as error:
            require_password_changed(self.employee)
        self.assertEqual(error.exception.status_code, 403)

    def test_expired_session_is_rejected(self):
        response = Response()
        create_session(self.db, self.employee, response)
        cookie = SimpleCookie()
        cookie.load(response.headers["set-cookie"])
        auth_session = self.db.scalar(select(AuthSession))
        auth_session.expires_at = auth_session.created_at
        self.db.commit()

        with self.assertRaises(HTTPException) as error:
            get_current_user(self.request_with_cookie(cookie[COOKIE_NAME].value), self.db)

        self.assertEqual(error.exception.status_code, 401)

    def test_employee_cannot_use_superadmin_permission_or_another_cash_session(self):
        with self.assertRaises(HTTPException) as error:
            require_superadmin(self.employee)
        self.assertEqual(error.exception.status_code, 403)

        cash_session = CashSession(
            user_id=self.admin.id,
            employee_name=self.admin.full_name,
            opening_amount=0,
        )
        self.db.add(cash_session)
        self.db.commit()
        self.assertFalse(can_access_cash_session(self.employee, cash_session))
        self.assertTrue(can_access_cash_session(self.admin, cash_session))

    def test_sale_uses_authenticated_identity_and_rejects_another_users_session(self):
        product = Product(
            name="Produit test",
            sku="AUTH-TEST-001",
            category="Test",
            stock=5,
            base_unit="pièce",
            purchase_price=1,
        )
        product.units = [ProductUnit(name="pièce", conversion_factor=1, selling_price=2)]
        own_session = CashSession(
            user_id=self.employee.id,
            employee_name=self.employee.full_name,
            opening_amount=0,
        )
        other_session = CashSession(
            user_id=self.admin.id,
            employee_name=self.admin.full_name,
            opening_amount=0,
        )
        self.db.add_all([product, own_session, other_session])
        self.db.commit()
        unit = product.units[0]
        payload = SaleInput(
            cash_session_id=other_session.id,
            employee_name=self.employee.full_name,
            lines=[SaleLineInput(product_id=product.id, unit_id=unit.id, quantity=1)],
        )

        with self.assertRaises(HTTPException) as error:
            create_sale(self.db, payload, self.employee)
        self.assertEqual(error.exception.status_code, 404)
        self.db.rollback()

        payload.cash_session_id = own_session.id
        payload.employee_name = "Nom falsifié"
        sale = create_sale(self.db, payload, self.employee)

        self.assertEqual(sale.user_id, self.employee.id)
        self.assertEqual(sale.employee_name, self.employee.full_name)


if __name__ == "__main__":
    unittest.main()
