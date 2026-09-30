from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class LoginInput(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class EmployeeInput(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=1, max_length=120)
    password: str = Field(min_length=12, max_length=128)

    @field_validator("full_name")
    @classmethod
    def full_name_must_not_be_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Le nom est obligatoire.")
        return value


class EmployeePatch(BaseModel):
    active: bool


class ChangePasswordInput(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=12, max_length=128)


class UnitInput(BaseModel):
    name: str = Field(min_length=1, max_length=30)
    conversion_factor: float = Field(gt=0)
    selling_price: float = Field(ge=0)


class ProductInput(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    sku: str = Field(min_length=1, max_length=40)
    category: str = Field(min_length=1, max_length=80)
    stock: float = Field(ge=0, default=0)
    base_unit: str = Field(default="unité", max_length=30)
    purchase_price: float = Field(ge=0, default=0)
    selling_price: float = Field(ge=0, default=0)
    min_selling_price: float = Field(ge=0, default=0)
    minimum_stock: float = Field(ge=0, default=0)
    expiration_date: datetime | None = None
    barcode: str | None = Field(default=None, max_length=40)
    brand: str | None = Field(default=None, max_length=80)
    description: str | None = None
    image_url: str | None = None
    units: list[UnitInput] = Field(min_length=1)


class ProductPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    sku: str | None = Field(default=None, min_length=1, max_length=40)
    category: str | None = Field(default=None, min_length=1, max_length=80)
    stock: float | None = Field(default=None, ge=0)
    base_unit: str | None = Field(default=None, max_length=30)
    purchase_price: float | None = Field(default=None, ge=0)
    selling_price: float | None = Field(default=None, ge=0)
    min_selling_price: float | None = Field(default=None, ge=0)
    minimum_stock: float | None = Field(default=None, ge=0)
    expiration_date: datetime | None = None
    barcode: str | None = None
    brand: str | None = None
    description: str | None = None
    image_url: str | None = None
    active: bool | None = None
    units: list[UnitInput] | None = None


class CustomerInput(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    phone: str | None = None
    customer_type: str = Field(default="Détaillant", max_length=40)
    credit_limit: float = Field(default=0, ge=0)
    email: str | None = None
    address: str | None = None


class CustomerPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    phone: str | None = None
    customer_type: str | None = Field(default=None, max_length=40)
    credit_limit: float | None = Field(default=None, ge=0)
    email: str | None = None
    address: str | None = None


class SupplierInput(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    phone: str | None = None
    email: str | None = None
    address: str | None = None


class SupplierPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    phone: str | None = None
    email: str | None = None
    address: str | None = None
    active: bool | None = None


class SupplierInvoicePatch(BaseModel):
    supplier_id: int | None = Field(default=None, gt=0)
    invoice_reference: str | None = Field(default=None, max_length=120)
    invoice_date: date | None = None

    @field_validator("invoice_reference")
    @classmethod
    def reference_must_not_be_blank(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        return value or None


class SaleLineInput(BaseModel):
    product_id: int
    unit_id: int
    quantity: float = Field(gt=0)


class SaleInput(BaseModel):
    customer_id: int | None = None
    cash_session_id: int
    employee_name: str = Field(default="Employé", max_length=120)
    payment_method: str = Field(default="Espèces", pattern="^(Espèces|Carte|Crédit)$")
    lines: list[SaleLineInput] = Field(min_length=1)


class DeliveryNoteInput(BaseModel):
    sale_id: int
    client_name: str = Field(min_length=1, max_length=160)
    matricule_fiscal: str = Field(min_length=1, max_length=40)

    @field_validator("client_name", "matricule_fiscal")
    @classmethod
    def values_must_not_be_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Ce champ est obligatoire.")
        return value


class PurchaseLineInput(BaseModel):
    product_id: int
    quantity: float = Field(gt=0)
    unit_cost: float = Field(ge=0)


class PurchaseInput(BaseModel):
    supplier_id: int
    lines: list[PurchaseLineInput] = Field(min_length=1)


class CashSessionInput(BaseModel):
    opening_amount: float = Field(ge=0)


class CashCloseInput(BaseModel):
    closing_amount: float = Field(ge=0)


class CashMovementInput(BaseModel):
    movement_type: str = Field(pattern="^(Entrée|Sortie)$")
    amount: float = Field(gt=0)
    reason: str = Field(min_length=1, max_length=200)
