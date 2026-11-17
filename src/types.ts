export type AuthUser = {
  id: number
  email: string
  full_name: string
  role: 'superadmin' | 'employee'
  active: boolean
  must_change_password: boolean
}
export type Employee = AuthUser
export type AuthStatus = { setup_required: boolean }
export type Unit = { id: number; name: string; conversion_factor: number; selling_price: number }
export type Product = {
  id: number; name: string; sku: string; barcode: string | null; brand: string | null
  category: string; description: string | null; image_url: string | null; stock: number
  base_unit: string; purchase_price: number; selling_price: number; min_selling_price: number
  minimum_stock: number; expiration_date: string | null; active: boolean; units: Unit[]
}
export type Customer = {
  id: number; name: string; phone: string | null; customer_type: string; balance_due: number
  credit_limit: number; email: string | null; address: string | null; active: boolean
}
export type Supplier = {
  id: number; name: string; phone: string | null; email: string | null
  address: string | null; active: boolean
}
export type SupplierInvoiceAuditEntry = {
  id: number; action: string; details: Record<string, unknown>; user_name: string; created_at: string
}
export type SupplierInvoice = {
  id: number; supplier_id: number; supplier_name: string; uploaded_by_user_id: number
  uploaded_by_name: string; original_filename: string; content_type: string; file_size: number
  invoice_reference: string | null; invoice_date: string | null; uploaded_at: string; image_url: string
  audit_log?: SupplierInvoiceAuditEntry[]
}
export type SaleLine = {
  product_id: number; product_name: string; quantity: number; unit_name: string
  conversion_factor: number; unit_price: number; line_total: number
}
export type Sale = {
  id: number; receipt_number: string; customer_id: number | null; customer_name: string; employee_name: string
  payment_method: string; total: number; amount_paid: number; amount_due: number
  created_at: string; lines: SaleLine[]
}
export type DeliveryNoteLine = {
  product_name: string; quantity: number; unit_name: string; unit_price: number; line_total: number
}
export type DeliveryNote = {
  id: number; document_number: string; sale_id: number; receipt_number: string
  client_name: string; matricule_fiscal: string; total_amount: number
  payment_method: string; sale_date: string; created_at: string; lines: DeliveryNoteLine[]
}
export type Purchase = {
  id: number; reference: string; supplier_id: number; supplier_name: string; total: number
  status: string; created_at: string; lines: { product_id: number; product_name: string; quantity: number; unit_cost: number }[]
}
export type CashMovement = { id: number; movement_type: string; amount: number; reason: string; created_at: string }
export type CashSession = {
  id: number; user_id: number | null; employee_name: string; opening_amount: number; closing_amount: number | null
  opened_at: string; closed_at: string | null; sales_total: number; movements: CashMovement[]
}
export type DashboardData = {
  revenue_today: number; profit_today: number; sales_count_today: number; product_count: number
  customer_count: number; outstanding_debt: number; inventory_value: number; active_cash_sessions: number
  sales_over_time: { date: string; total: number }[]
  sales_by_employee: { name: string; total: number }[]
  sales_by_category: { name: string; total: number }[]
  payment_methods: { name: string; total: number }[]
  recent_sales: Sale[]; low_stock: Product[]
}
