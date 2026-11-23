import { useCallback, useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import {
  ArrowDownRight, ArrowRight, BarChart3, Boxes, CalendarDays, Check,
  ChevronDown, ChevronRight, CircleDollarSign, Clock3, CreditCard, Download,
  Ellipsis, FileText, Filter, LayoutDashboard, Minus, Package, Plus, Search,
  LogOut, Settings, ShoppingBag, ShoppingCart, SlidersHorizontal, Sparkles, Store,
  TrendingUp, Users, Wallet, X,
} from 'lucide-react'
import { api } from './api'
import { ChangePasswordScreen, LoginScreen, TeamPage } from './AuthScreens'
import { DeliveryNoteForm, DeliveryNoteModal, ReceiptModal } from './Documents'
import SupplierInvoicesPage from './SupplierInvoices'
import type {
  AuthStatus, AuthUser, CashSession, Customer, DashboardData, DeliveryNote,
  Employee, Product, Purchase, Sale, Supplier, Unit,
} from './types'

type Page = 'Vue générale' | 'Point de vente' | 'Commandes' | 'Produits & stock' | 'Clients' | 'Fournisseurs' | 'Achats' | 'Factures fournisseurs' | 'Caisse' | 'Rapports' | 'Équipe'
type CartLine = { product_id: number; unit_id: number; quantity: number }
type DialogState = { kind: 'product' | 'customer' | 'supplier' | 'purchase' | 'session' | 'movement' | 'close'; product?: Product; customer?: Customer; supplier?: Supplier; sessionId?: number }

const money = (amount: number) => `${Number(amount || 0).toLocaleString('fr-TN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} TND`
const when = (value: string) => new Date(value).toLocaleString('fr-TN', { dateStyle: 'medium', timeStyle: 'short' })
const productEmoji = (category: string) => ({
  Épicerie: '🌾', Conserves: '🥫', Boissons: '🥤', Frais: '🥛', Surgelés: '❄️',
}[category] ?? '📦')
const productTone = (category: string) => ({
  Épicerie: 'wheat', Conserves: 'tomato', Boissons: 'blue', Frais: 'cream', Surgelés: 'blue',
}[category] ?? 'olive')

const navigation: { label: Page; icon: typeof LayoutDashboard; section?: string }[] = [
  { label: 'Vue générale', icon: LayoutDashboard, section: 'ESPACE DE TRAVAIL' },
  { label: 'Point de vente', icon: ShoppingCart },
  { label: 'Commandes', icon: FileText, section: 'GESTION' },
  { label: 'Factures fournisseurs', icon: FileText },
  { label: 'Produits & stock', icon: Boxes },
  { label: 'Clients', icon: Users },
  { label: 'Fournisseurs', icon: Store },
  { label: 'Achats', icon: Package },
  { label: 'Caisse', icon: Wallet, section: 'FINANCES' },
  { label: 'Rapports', icon: BarChart3 },
  { label: 'Équipe', icon: Users, section: 'ADMINISTRATION' },
]

function Sidebar({ page, setPage, lowStockCount, user, onLogout }: {
  page: Page; setPage: (page: Page) => void; lowStockCount: number
  user: AuthUser; onLogout: () => void
}) {
  const visibleNavigation = navigation.filter(({ label }) =>
    user.role === 'superadmin' || ['Point de vente', 'Commandes', 'Factures fournisseurs', 'Caisse'].includes(label),
  )
  return <aside className="sidebar">
    <div className="brand"><div className="brand-mark"><Store size={19} /></div><div><strong>marché<span>pro</span></strong><small>GROSSISTE ALIMENTAIRE</small></div></div>
    <div className="workspace-switch"><span className="workspace-icon">MP</span><span className="workspace-copy"><strong>Mon entreprise</strong><small>Gestion commerciale</small></span><ChevronDown size={14} /></div>
    <nav>{visibleNavigation.map(({ label, icon: Icon, section }) => <div key={label}>{section && <p className="nav-section">{section}</p>}<button aria-label={label} className={`nav-link ${page === label ? 'active' : ''}`} onClick={() => setPage(label)}><Icon size={17} /><span>{label}</span>{label === 'Produits & stock' && lowStockCount > 0 && <i className="nav-count">{lowStockCount}</i>}</button></div>)}</nav>
    <div className="sidebar-bottom"><div className="support"><Sparkles size={16} /><strong>Application de gestion</strong><small>Vos données sont enregistrées dans la base.</small></div>{user.role === 'superadmin' && <button className="nav-link"><Settings size={17} /><span>Paramètres</span></button>}<div className="profile"><i>{user.full_name.slice(0, 2).toUpperCase()}</i><span><strong>{user.full_name}</strong><small>{user.role === 'superadmin' ? 'Superadministrateur' : 'Employé'}</small></span><button className="logout-button" onClick={onLogout} aria-label="Se déconnecter" title="Se déconnecter"><LogOut size={15} /></button></div></div>
  </aside>
}

function Header({ page, apiConnected }: { page: Page; apiConnected: boolean }) {
  return <header className="topbar"><div className="breadcrumb"><span>MarchéPro</span><ChevronRight size={13} /><strong>{page}</strong></div><div className="topbar-right"><div className={`api-status ${apiConnected ? 'connected' : ''}`}><i />{apiConnected ? 'PostgreSQL connecté' : 'Connexion API'}</div><div className="date-chip"><CalendarDays size={15} />{new Date().toLocaleDateString('fr-TN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</div></div></header>
}

function Stat({ title, value, note, icon: Icon, color }: { title: string; value: string; note: string; icon: typeof Wallet; color: string }) {
  return <article className="stat"><div className="stat-top"><span>{title}</span><i className={`stat-icon ${color}`}><Icon size={17} /></i></div><strong className="stat-value">{value}</strong><div className="stat-note">{note}</div></article>
}

function Chart({ rows }: { rows: DashboardData['sales_over_time'] }) {
  const max = Math.max(...rows.map(row => row.total), 1)
  return <div className="chart-area"><div className="y-labels"><span>{money(max).replace(' TND', '')}</span><span>{money(max * .75).replace(' TND', '')}</span><span>{money(max * .5).replace(' TND', '')}</span><span>{money(max * .25).replace(' TND', '')}</span><span>0</span></div><div className="chart-content"><div className="chart-grid">{rows.map(row => <i key={row.date} />).slice(0, 5)}</div><div className="bars">{rows.map((row, index) => <i className={index === rows.length - 1 ? 'highlight' : ''} style={{ height: `${Math.max(3, row.total / max * 100)}%` }} title={`${row.date}: ${money(row.total)}`} key={row.date} />)}</div><div className="x-labels">{rows.map(row => <span key={row.date}>{new Date(`${row.date}T12:00:00`).toLocaleDateString('fr-TN', { day: 'numeric', month: 'short' })}</span>)}</div></div></div>
}

function Dashboard({ data, setPage }: { data: DashboardData; setPage: (page: Page) => void }) {
  const paymentTotal = data.payment_methods.reduce((sum, item) => sum + item.total, 0)
  let piePosition = 0
  const pieParts = data.payment_methods.map(item => {
    const start = piePosition
    piePosition += paymentTotal ? item.total / paymentTotal * 100 : 0
    return `${['#5b52e8', '#39b999', '#aaa5f8', '#f0a15c'][data.payment_methods.indexOf(item) % 4]} ${start}% ${piePosition}%`
  })
  return <div className="page-content"><div className="page-heading"><div><p className="eyebrow">{new Date().toLocaleDateString('fr-TN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase()}</p><h1>Vue générale</h1><p className="subheading">Résumé calculé à partir de vos ventes, stocks et clients.</p></div><button className="button outline" onClick={() => setPage('Rapports')}><Download size={15} />Voir les rapports</button></div>
    <div className="stats-grid"><Stat title="Chiffre d’affaires du jour" value={money(data.revenue_today)} note={`${data.sales_count_today} vente(s) enregistrée(s)`} icon={CircleDollarSign} color="purple" /><Stat title="Bénéfice estimé du jour" value={money(data.profit_today)} note="Basé sur les prix d’achat enregistrés" icon={TrendingUp} color="green" /><Stat title="Produits actifs" value={String(data.product_count)} note="Références disponibles à la vente" icon={ShoppingBag} color="blue" /><Stat title="Créances clients" value={money(data.outstanding_debt)} note={`${data.customer_count} compte(s) client`} icon={Wallet} color="orange" /></div>
    <div className="stats-grid compact"><Stat title="Valeur du stock" value={money(data.inventory_value)} note="Évaluée au coût d’achat" icon={Boxes} color="blue" /><Stat title="Caisses ouvertes" value={String(data.active_cash_sessions)} note="Sessions de caisse actives" icon={Clock3} color="green" /></div>
    <div className="dashboard-grid"><section className="panel sales-panel"><div className="panel-heading"><div><h2>Ventes récentes</h2><p>Chiffre d’affaires quotidien des 7 derniers jours</p></div></div><div className="chart-legend"><span><i className="dot indigo-dot" />Ventes confirmées</span><strong>{money(data.sales_over_time.reduce((sum, row) => sum + row.total, 0))}</strong></div><Chart rows={data.sales_over_time} /></section>
      <section className="panel payment-panel"><div className="panel-heading"><div><h2>Modes de paiement</h2><p>Répartition des ventes enregistrées</p></div></div>{paymentTotal ? <div className="donut-wrap"><div className="donut" style={{ background: `conic-gradient(${pieParts.join(', ')})` }}><div><strong>{money(paymentTotal).replace(' TND', '')}</strong><small>TND</small></div></div></div> : <div className="empty-state">Aucun paiement enregistré.</div>}<div className="payment-legend">{data.payment_methods.map((item, index) => <span key={item.name}><label><i className={`dot ${['indigo-dot', 'teal-dot', 'lilac-dot'][index % 3]}`} />{item.name}</label><b>{paymentTotal ? Math.round(item.total / paymentTotal * 100) : 0} %</b></span>)}</div></section></div>
    <div className="dashboard-grid lower-grid"><section className="panel data-panel"><div className="panel-heading"><div><h2>Dernières commandes</h2><p>Ventes enregistrées dans la base de données</p></div><button className="text-button" onClick={() => setPage('Commandes')}>Tout voir <ArrowRight size={13} /></button></div><SalesTable sales={data.recent_sales} /></section><section className="panel stock-panel"><div className="panel-heading"><div><h2>Alertes de stock</h2><p>Produits sous le seuil minimum</p></div><span className="alert-count">{data.low_stock.length} alerte(s)</span></div>{data.low_stock.length ? <div className="stock-list">{data.low_stock.map(product => <div className="stock-row" key={product.id}><i className={`stock-emoji ${productTone(product.category)}`}>{productEmoji(product.category)}</i><span><strong>{product.name}</strong><small>{product.sku} · {product.category}</small></span><b>{product.stock} {product.base_unit}</b></div>)}</div> : <div className="empty-state">Aucun produit sous le seuil minimum.</div>}<button className="text-button" onClick={() => setPage('Produits & stock')}>Gérer l’inventaire <ArrowRight size={13} /></button></section></div>
    <div className="dashboard-grid"><section className="panel data-panel"><div className="panel-heading"><div><h2>Ventes par employé</h2><p>Données des ventes du jour</p></div></div><Distribution rows={data.sales_by_employee} /></section><section className="panel data-panel"><div className="panel-heading"><div><h2>Ventes par catégorie</h2><p>Données des ventes du jour</p></div></div><Distribution rows={data.sales_by_category} /></section></div>
  </div>
}

function Distribution({ rows }: { rows: { name: string; total: number }[] }) {
  const maximum = Math.max(...rows.map(row => row.total), 1)
  return rows.length
    ? <div className="distribution">{rows.map(row => <div className="distribution-row" key={row.name}><span>{row.name}</span><div><i style={{ width: `${row.total / maximum * 100}%` }} /></div><b>{money(row.total)}</b></div>)}</div>
    : <div className="empty-state">Pas encore de données.</div>
}

function SalesTable({ sales }: { sales: Sale[] }) {
  return <div className="table-scroll"><table><thead><tr><th>REÇU ID</th><th>CLIENT</th><th>DATE</th><th>VENDEUR</th><th>MONTANT</th><th>PAIEMENT</th></tr></thead><tbody>{sales.map(sale => <tr key={sale.id}><td className="link-cell">{sale.receipt_number}</td><td>{sale.customer_name}</td><td>{when(sale.created_at)}</td><td>{sale.employee_name}</td><td className="amount-cell">{money(sale.total)}</td><td><span className={`status ${sale.payment_method === 'Crédit' ? 'credit' : 'paid'}`}>{sale.payment_method}</span></td></tr>)}</tbody></table>{!sales.length && <div className="empty-state">Aucune vente enregistrée.</div>}</div>
}

function POS({ products, customers, sessions, userId, cart, setCart, onCheckout, goToCash }: {
  products: Product[]; customers: Customer[]; sessions: CashSession[]; userId: number; cart: CartLine[]
  setCart: (cart: CartLine[]) => void; onCheckout: (customerId: number | null, paymentMethod: string, lines: CartLine[]) => Promise<void>; goToCash: () => void
}) {
  const [category, setCategory] = useState('Tout')
  const [search, setSearch] = useState('')
  const [customerId, setCustomerId] = useState<number | ''>('')
  const [payment, setPayment] = useState('Espèces')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const categories = ['Tout', ...new Set(products.map(product => product.category))]
  const filtered = products.filter(product => product.active && (category === 'Tout' || product.category === category) && `${product.name} ${product.sku} ${product.barcode ?? ''}`.toLowerCase().includes(search.toLowerCase()))
  const activeSession = sessions.find(session => session.user_id === userId && !session.closed_at)
  const total = cart.reduce((sum, line) => {
    const product = products.find(item => item.id === line.product_id)
    const unit = product?.units.find(item => item.id === line.unit_id)
    return sum + (unit?.selling_price ?? 0) * line.quantity
  }, 0)
  const addProduct = (product: Product) => {
    const unit = product.units[0]
    if (!unit) return
    setCart([...cart.filter(line => line.product_id !== product.id), {
      product_id: product.id,
      unit_id: unit.id,
      quantity: (cart.find(line => line.product_id === product.id)?.quantity ?? 0) + 1,
    }])
  }
  const changeQuantity = (productId: number, delta: number) => setCart(cart.map(line => line.product_id === productId ? { ...line, quantity: line.quantity + delta } : line).filter(line => line.quantity > 0))
  const changeUnit = (productId: number, unitId: number) => setCart(cart.map(line => line.product_id === productId ? { ...line, unit_id: unitId } : line))
  const checkout = async () => {
    if (!activeSession) { setError('Ouvrez une session de caisse avant d’encaisser.'); return }
    setSaving(true)
    setError('')
    try {
      await onCheckout(customerId === '' ? null : customerId, payment, cart)
      setCart([])
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'La vente n’a pas pu être enregistrée.')
    } finally {
      setSaving(false)
    }
  }
  return <div className="pos-page"><section className="page-content pos-content"><div className="page-heading pos-heading"><div><p className="eyebrow">VENTE AU COMPTOIR</p><h1>Point de vente</h1><p className="subheading">Produits et tarifs chargés depuis votre catalogue.</p></div><button className={`session-pill ${activeSession ? '' : 'session-closed'}`} onClick={goToCash}><i />{activeSession ? `Caisse ouverte · ${activeSession.employee_name}` : 'Ouvrir une caisse'}</button></div>
    <section className="panel catalog"><div className="pos-search-row"><label className="pos-search"><Search size={17} /><input autoFocus placeholder="Rechercher un produit, SKU ou code-barres..." value={search} onChange={event => setSearch(event.target.value)} /><kbd>F2</kbd></label><button className="icon-btn filter-btn" aria-label="Filtres"><SlidersHorizontal size={17} /></button></div><div className="category-tabs">{categories.map(item => <button key={item} className={category === item ? 'selected' : ''} onClick={() => setCategory(item)}>{item}</button>)}</div><div className="product-grid">{filtered.map(product => <button className="product-tile" key={product.id} onClick={() => addProduct(product)} disabled={!product.units.length || product.stock <= 0}><span className={`product-visual ${productTone(product.category)}`}><i>{productEmoji(product.category)}</i><b>+ Ajouter</b></span><strong>{product.name}</strong><small>{product.units[0] ? `${product.units[0].name} × ${product.units[0].conversion_factor}` : product.base_unit} · Stock {product.stock} {product.base_unit}</small><span className="product-price">{product.units[0] ? money(product.units[0].selling_price) : 'Prix non défini'} <small>/ {product.units[0]?.name.toLowerCase()}</small></span></button>)}</div>{!filtered.length && <div className="empty-state">Aucun produit disponible. Ajoutez vos références dans Produits & stock.</div>}</section>
  </section><aside className="cart-panel"><div className="cart-header"><div><h2>Commande en cours</h2><p>{activeSession ? `Caisse de ${activeSession.employee_name}` : 'Aucune caisse ouverte'}</p></div><button className="icon-btn" onClick={() => setCart([])} aria-label="Vider la commande"><X size={17} /></button></div><label className="field-label">CLIENT</label><div className="customer-select"><Users size={15} /><select value={customerId} onChange={event => setCustomerId(event.target.value ? Number(event.target.value) : '')}><option value="">Client comptoir</option>{customers.map(customer => <option value={customer.id} key={customer.id}>{customer.name} · dû {money(customer.balance_due)}</option>)}</select><ChevronDown size={13} /></div>
    <div className="cart-items">{cart.length ? cart.map(line => {
      const product = products.find(item => item.id === line.product_id)
      const unit = product?.units.find(item => item.id === line.unit_id)
      if (!product || !unit) return null
      return <div className="cart-line" key={product.id}><i className={`cart-emoji ${productTone(product.category)}`}>{productEmoji(product.category)}</i><div className="cart-line-main"><strong>{product.name}</strong><small>{money(unit.selling_price)} / {unit.name}</small><div className="quantity-control"><button aria-label="Retirer une unité" onClick={() => changeQuantity(product.id, -1)}><Minus size={11} /></button><span>{line.quantity}</span><button aria-label="Ajouter une unité" onClick={() => changeQuantity(product.id, 1)}><Plus size={11} /></button><select aria-label={`Unité de ${product.name}`} value={unit.id} onChange={event => changeUnit(product.id, Number(event.target.value))}>{product.units.map(option => <option value={option.id} key={option.id}>{option.name}</option>)}</select></div></div><b className="line-total">{money(unit.selling_price * line.quantity)}</b></div>
    }) : <div className="cart-empty"><ShoppingCart size={23} /><strong>Votre panier est vide</strong><span>Ajoutez des produits pour commencer</span></div>}</div>
    <div className="cart-bottom"><div className="totals"><span>Articles <b>{cart.reduce((sum, line) => sum + line.quantity, 0)}</b></span><strong>Total à payer <b>{money(total)}</b></strong></div><label className="field-label">MODE DE PAIEMENT</label><div className="payment-options">{['Espèces', 'Carte', 'Crédit'].map((method, index) => <button className={payment === method ? 'chosen' : ''} key={method} onClick={() => setPayment(method)}>{index === 0 ? <Wallet size={14} /> : index === 1 ? <CreditCard size={14} /> : <Clock3 size={14} />}{method}</button>)}</div>{error && <p className="checkout-error" role="alert">{error}</p>}<button disabled={!cart.length || saving} className="checkout" onClick={() => void checkout()}>{saving ? 'Enregistrement…' : <>Encaisser <b>{money(total)}</b><ArrowRight size={15} /></>}</button></div>
  </aside></div>
}

function ProductsPage({ products, onAdd, onEdit, onArchive }: { products: Product[]; onAdd: () => void; onEdit: (product: Product) => void; onArchive: (product: Product) => void }) {
  const [search, setSearch] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  const list = products.filter(product => product.active !== showArchived && `${product.name} ${product.sku} ${product.category}`.toLowerCase().includes(search.toLowerCase()))
  const stockValue = products.reduce((sum, product) => sum + product.stock * product.purchase_price, 0)
  return <div className="page-content"><div className="page-heading"><div><p className="eyebrow">CATALOGUE & INVENTAIRE</p><h1>Produits & stock</h1><p className="subheading">Références lues et enregistrées dans PostgreSQL.</p></div><button className="button primary" onClick={onAdd}><Plus size={15} />Nouveau produit</button></div><div className="stats-grid compact"><Stat title="Références actives" value={String(products.filter(product => product.active).length)} note="Catalogue en base" icon={Package} color="purple" /><Stat title="Valeur du stock" value={money(stockValue)} note="Au coût d’achat" icon={Boxes} color="blue" /><Stat title="Stock faible" value={String(products.filter(product => product.active && product.stock <= product.minimum_stock).length)} note="Sous le seuil défini" icon={ArrowDownRight} color="orange" /><Stat title="Expire bientôt" value={String(products.filter(product => product.expiration_date && new Date(product.expiration_date).getTime() < Date.now() + 30 * 86400000).length)} note="Échéance dans les 30 jours" icon={Clock3} color="red" /></div><section className="panel list-panel"><div className="list-toolbar"><label className="table-search"><Search size={15} /><input placeholder="Rechercher un produit, SKU..." value={search} onChange={event => setSearch(event.target.value)} /></label><button className="button outline" onClick={() => setShowArchived(!showArchived)}><Filter size={14} />{showArchived ? 'Voir actifs' : 'Voir archivés'}</button></div><div className="table-scroll"><table><thead><tr><th>PRODUIT</th><th>SKU / CODE</th><th>CATÉGORIE</th><th>PRIX DE VENTE</th><th>UNITÉS</th><th>STOCK</th><th>STATUT</th><th>ACTIONS</th></tr></thead><tbody>{list.map(product => <tr key={product.id}><td><span className="product-name"><i className={`table-emoji ${productTone(product.category)}`}>{productEmoji(product.category)}</i><strong>{product.name}</strong></span></td><td>{product.sku}{product.barcode && <small className="table-subline">{product.barcode}</small>}</td><td>{product.category}</td><td className="amount-cell">{money(product.units[0]?.selling_price ?? product.selling_price)}</td><td>{product.units.map(unit => `${unit.name} × ${unit.conversion_factor}`).join(' · ') || product.base_unit}</td><td><span className={product.stock <= product.minimum_stock ? 'stock-low' : 'stock-ok'}>{product.stock} {product.base_unit}</span></td><td><span className={`status ${product.active ? 'paid' : 'pending'}`}>{product.active ? 'Actif' : 'Archivé'}</span></td><td><button className="button outline table-action" onClick={() => onEdit(product)}>Modifier</button>{product.active && <button className="icon-btn" title="Archiver" onClick={() => onArchive(product)}><Ellipsis size={17} /></button>}</td></tr>)}</tbody></table>{!list.length && <div className="empty-state">Aucun produit {showArchived ? 'archivé' : 'trouvé'}. Créez votre premier produit.</div>}</div></section></div>
}

function CustomersPage({ customers, onAdd, onEdit }: { customers: Customer[]; onAdd: () => void; onEdit: (customer: Customer) => void }) {
  return <DataPage title="Clients" intro="Comptes et soldes récupérés depuis votre base." action="Nouveau client" onAdd={onAdd}><div className="table-scroll"><table><thead><tr><th>CLIENT</th><th>TÉLÉPHONE</th><th>TYPE DE TARIF</th><th>EMAIL</th><th>PLAFOND</th><th>SOLDE DÛ</th><th>ACTIONS</th></tr></thead><tbody>{customers.map(customer => <tr key={customer.id}><td className="link-cell">{customer.name}</td><td>{customer.phone || '—'}</td><td>{customer.customer_type}</td><td>{customer.email || '—'}</td><td>{customer.credit_limit ? money(customer.credit_limit) : 'Sans plafond'}</td><td className="amount-cell">{money(customer.balance_due)}</td><td><button className="button outline table-action" onClick={() => onEdit(customer)}>Modifier</button></td></tr>)}</tbody></table>{!customers.length && <div className="empty-state">Aucun client enregistré.</div>}</div></DataPage>
}

function SuppliersPage({ suppliers, onAdd, onEdit }: { suppliers: Supplier[]; onAdd: () => void; onEdit: (supplier: Supplier) => void }) {
  return <DataPage title="Fournisseurs" intro="Coordonnées et partenaires enregistrés dans la base." action="Nouveau fournisseur" onAdd={onAdd}><div className="table-scroll"><table><thead><tr><th>FOURNISSEUR</th><th>TÉLÉPHONE</th><th>EMAIL</th><th>ADRESSE</th><th>STATUT</th><th>ACTIONS</th></tr></thead><tbody>{suppliers.map(supplier => <tr key={supplier.id}><td className="link-cell">{supplier.name}</td><td>{supplier.phone || '—'}</td><td>{supplier.email || '—'}</td><td>{supplier.address || '—'}</td><td><span className={`status ${supplier.active ? 'paid' : 'pending'}`}>{supplier.active ? 'Actif' : 'Archivé'}</span></td><td><button className="button outline table-action" onClick={() => onEdit(supplier)}>Modifier</button></td></tr>)}</tbody></table>{!suppliers.length && <div className="empty-state">Aucun fournisseur enregistré.</div>}</div></DataPage>
}

function OrdersPage({ sales, deliveryNotes, onReceipt, onCreateDelivery, onOpenDelivery }: {
  sales: Sale[]
  deliveryNotes: DeliveryNote[]
  onReceipt: (saleId: number) => void
  onCreateDelivery: (sale: Sale) => void
  onOpenDelivery: (note: DeliveryNote) => void
}) {
  return <DataPage title="Commandes & reçus" intro="Reçus de vente et bons de livraison pour les ventes payées."><div className="table-scroll"><table><thead><tr><th>REÇU ID</th><th>CLIENT</th><th>DATE</th><th>VENDEUR</th><th>MONTANT</th><th>PAIEMENT</th><th>DOCUMENTS</th></tr></thead><tbody>
    {sales.map(sale => {
      const deliveryNote = deliveryNotes.find(note => note.sale_id === sale.id)
      const paid = sale.payment_method === 'Espèces' || sale.payment_method === 'Carte'
      return <tr key={sale.id}><td className="link-cell">{sale.receipt_number}</td><td>{sale.customer_name}</td><td>{when(sale.created_at)}</td><td>{sale.employee_name}</td><td className="amount-cell">{money(sale.total)}</td><td><span className={`status ${paid ? 'paid' : 'credit'}`}>{sale.payment_method}</span></td><td className="document-actions-cell"><button className="button outline table-action" onClick={() => onReceipt(sale.id)}>Voir reçu</button>{paid && (deliveryNote ? <button className="button outline table-action" onClick={() => onOpenDelivery(deliveryNote)}>Voir bon</button> : <button className="button outline table-action" onClick={() => onCreateDelivery(sale)}>Créer bon</button>)}</td></tr>
    })}
  </tbody></table>{!sales.length && <div className="empty-state">Aucune vente enregistrée.</div>}</div></DataPage>
}

function PurchasesPage({ purchases, onAdd, canCreate }: { purchases: Purchase[]; onAdd: () => void; canCreate: boolean }) {
  return <DataPage title="Achats fournisseurs" intro="Réceptions d’achat et mouvements de stock enregistrés." action={canCreate ? 'Nouvel achat' : undefined} onAdd={canCreate ? onAdd : undefined}><div className="table-scroll"><table><thead><tr><th>RÉFÉRENCE</th><th>FOURNISSEUR</th><th>DATE</th><th>ARTICLES</th><th>MONTANT</th><th>STATUT</th></tr></thead><tbody>{purchases.map(purchase => <tr key={purchase.id}><td className="link-cell">{purchase.reference}</td><td>{purchase.supplier_name}</td><td>{when(purchase.created_at)}</td><td>{purchase.lines.length}</td><td className="amount-cell">{money(purchase.total)}</td><td><span className="status paid">{purchase.status}</span></td></tr>)}</tbody></table>{!purchases.length && <div className="empty-state">{canCreate ? 'Aucun achat enregistré.' : 'Ajoutez un produit et un fournisseur avant de saisir un achat.'}</div>}</div></DataPage>
}

function CashPage({ sessions, onOpen, onClose, onMovement }: { sessions: CashSession[]; onOpen: () => void; onClose: (session: CashSession) => void; onMovement: (session: CashSession) => void }) {
  return <DataPage title="Suivi de caisse" intro="Ouvertures, clôtures et mouvements persistés par employé." action="Ouvrir une caisse" onAdd={onOpen}><div className="table-scroll"><table><thead><tr><th>EMPLOYÉ</th><th>OUVERTURE</th><th>FOND INITIAL</th><th>VENTES</th><th>CLÔTURE</th><th>ÉTAT / ACTION</th></tr></thead><tbody>{sessions.map(session => <tr key={session.id}><td className="link-cell">{session.employee_name}</td><td>{when(session.opened_at)}</td><td>{money(session.opening_amount)}</td><td className="amount-cell">{money(session.sales_total)}</td><td>{session.closed_at ? when(session.closed_at) : '—'}</td><td>{session.closed_at ? <span className="status pending">Clôturée</span> : <span className="cash-actions"><span className="status paid">Ouverte</span><button className="button outline table-action" onClick={() => onMovement(session)}>Mouvement</button><button className="button outline table-action" onClick={() => onClose(session)}>Clôturer</button></span>}</td></tr>)}</tbody></table>{!sessions.length && <div className="empty-state">Aucune session de caisse. Ouvrez une session pour commencer à encaisser.</div>}</div></DataPage>
}

function ReportsPage({ data }: { data: DashboardData }) {
  return <div className="page-content"><div className="page-heading"><div><p className="eyebrow">FINANCES</p><h1>Rapports & analyses</h1><p className="subheading">Indicateurs calculés sur vos données enregistrées.</p></div></div><div className="stats-grid"><Stat title="Chiffre d’affaires du jour" value={money(data.revenue_today)} note={`${data.sales_count_today} vente(s)`} icon={CircleDollarSign} color="purple" /><Stat title="Bénéfice estimé" value={money(data.profit_today)} note="Aujourd’hui" icon={TrendingUp} color="green" /><Stat title="Valeur du stock" value={money(data.inventory_value)} note="Au coût d’achat actuel" icon={Boxes} color="blue" /><Stat title="Créances clients" value={money(data.outstanding_debt)} note="Solde cumulé des comptes" icon={Wallet} color="orange" /></div><div className="dashboard-grid"><section className="panel data-panel"><div className="panel-heading"><div><h2>Par employé</h2><p>Ventes du jour</p></div></div><Distribution rows={data.sales_by_employee} /></section><section className="panel data-panel"><div className="panel-heading"><div><h2>Par catégorie</h2><p>Ventes du jour</p></div></div><Distribution rows={data.sales_by_category} /></section></div></div>
}

function DataPage({ title, intro, action, onAdd, children }: { title: string; intro: string; action?: string; onAdd?: () => void; children: ReactNode }) {
  return <div className="page-content"><div className="page-heading"><div><p className="eyebrow">GESTION COMMERCIALE</p><h1>{title}</h1><p className="subheading">{intro}</p></div>{action && onAdd && <button className="button primary" onClick={onAdd}><Plus size={15} />{action}</button>}</div><section className="panel list-panel">{children}</section></div>
}

function Dialog({ state, products, suppliers, onClose, onSave }: {
  state: DialogState; products: Product[]; suppliers: Supplier[]
  onClose: () => void; onSave: (form: FormData, state: DialogState) => Promise<void>
}) {
  const title = {
    product: state.product ? 'Modifier le produit' : 'Nouveau produit',
    customer: state.customer ? 'Modifier le client' : 'Nouveau client',
    supplier: state.supplier ? 'Modifier le fournisseur' : 'Nouveau fournisseur',
    purchase: 'Nouvel achat fournisseur',
    session: 'Ouvrir une caisse',
    movement: 'Mouvement de caisse',
    close: 'Clôturer la caisse',
  }[state.kind]
  const product = state.product
  const unit = product?.units[0]
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void onSave(new FormData(event.currentTarget), state)
  }
  const input = (name: string, label: string, options: { type?: string; defaultValue?: string | number; required?: boolean; min?: string; step?: string; placeholder?: string } = {}) => <label className="form-field">{label}<input name={name} type={options.type ?? 'text'} defaultValue={options.defaultValue} required={options.required} min={options.min} step={options.step} placeholder={options.placeholder} /></label>
  return <div className="dialog-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}><section className="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title"><div className="dialog-heading"><div><h2 id="dialog-title">{title}</h2><p>Les changements sont enregistrés dans PostgreSQL.</p></div><button className="icon-btn" onClick={onClose} aria-label="Fermer"><X size={18} /></button></div><form onSubmit={submit}><div className="dialog-fields">
    {state.kind === 'product' && <>
      {input('name', 'Nom du produit', { defaultValue: product?.name, required: true })}
      {input('sku', 'SKU', { defaultValue: product?.sku, required: true })}
      {input('barcode', 'Code-barres', { defaultValue: product?.barcode ?? '' })}
      {input('brand', 'Marque', { defaultValue: product?.brand ?? '' })}
      {input('category', 'Catégorie', { defaultValue: product?.category, required: true })}
      {input('base_unit', 'Unité de stock', { defaultValue: product?.base_unit ?? 'pièce', required: true })}
      {input('stock', 'Stock initial (unité de base)', { type: 'number', defaultValue: product?.stock ?? 0, min: '0', step: '0.01', required: true })}
      {input('purchase_price', 'Prix d’achat / unité de base', { type: 'number', defaultValue: product?.purchase_price ?? 0, min: '0', step: '0.001', required: true })}
      {input('minimum_stock', 'Seuil de stock bas', { type: 'number', defaultValue: product?.minimum_stock ?? 0, min: '0', step: '0.01', required: true })}
      {input('unit_name', 'Unité de vente', { defaultValue: unit?.name ?? 'carton', required: true })}
      {input('unit_factor', 'Conversion vers unité de stock', { type: 'number', defaultValue: unit?.conversion_factor ?? 12, min: '0.0001', step: '0.0001', required: true })}
      {input('unit_price', 'Prix de vente de cette unité', { type: 'number', defaultValue: unit?.selling_price ?? 0, min: '0', step: '0.001', required: true })}
      {input('min_selling_price', 'Prix minimum autorisé', { type: 'number', defaultValue: product?.min_selling_price ?? 0, min: '0', step: '0.001' })}
      {input('expiration_date', 'Date d’expiration', { type: 'date', defaultValue: product?.expiration_date?.slice(0, 10) ?? '' })}
    </>}
    {state.kind === 'customer' && <>{input('name', 'Nom du client', { defaultValue: state.customer?.name, required: true })}{input('phone', 'Téléphone', { defaultValue: state.customer?.phone ?? '' })}{input('email', 'Email', { type: 'email', defaultValue: state.customer?.email ?? '' })}<label className="form-field">Type de client<select name="customer_type" defaultValue={state.customer?.customer_type ?? 'Détaillant'}><option>Détaillant</option><option>Revendeur</option><option>Grossiste</option></select></label>{input('credit_limit', 'Plafond de crédit (0 = sans plafond)', { type: 'number', min: '0', step: '0.01', defaultValue: state.customer?.credit_limit ?? 0 })}{input('address', 'Adresse', { defaultValue: state.customer?.address ?? '' })}</>}
    {state.kind === 'supplier' && <>{input('name', 'Nom du fournisseur', { defaultValue: state.supplier?.name, required: true })}{input('phone', 'Téléphone', { defaultValue: state.supplier?.phone ?? '' })}{input('email', 'Email', { type: 'email', defaultValue: state.supplier?.email ?? '' })}{input('address', 'Adresse', { defaultValue: state.supplier?.address ?? '' })}</>}
    {state.kind === 'purchase' && <><label className="form-field">Fournisseur<select name="supplier_id" required>{suppliers.map(supplier => <option value={supplier.id} key={supplier.id}>{supplier.name}</option>)}</select></label><label className="form-field">Produit<select name="product_id" required>{products.filter(item => item.active).map(item => <option value={item.id} key={item.id}>{item.name} ({item.base_unit})</option>)}</select></label>{input('quantity', 'Quantité reçue (unité de stock)', { type: 'number', min: '0.01', step: '0.01', required: true })}{input('unit_cost', 'Coût d’achat / unité', { type: 'number', min: '0', step: '0.001', required: true })}</>}
    {state.kind === 'session' && input('opening_amount', 'Fond de caisse initial (TND)', { type: 'number', min: '0', step: '0.01', required: true })}
    {state.kind === 'movement' && <><label className="form-field">Type de mouvement<select name="movement_type"><option>Entrée</option><option>Sortie</option></select></label>{input('amount', 'Montant (TND)', { type: 'number', min: '0.01', step: '0.01', required: true })}{input('reason', 'Motif', { required: true })}</>}
    {state.kind === 'close' && <>{input('closing_amount', 'Montant compté à la clôture (TND)', { type: 'number', min: '0', step: '0.01', required: true })}</>}
  </div><div className="dialog-actions"><button type="button" className="button outline" onClick={onClose}>Annuler</button><button className="button primary" type="submit"><Check size={15} />Enregistrer</button></div></form></section></div>
}

export default function App() {
  const [page, setPage] = useState<Page>('Vue générale')
  const [user, setUser] = useState<AuthUser | null>(null)
  const [employees, setEmployees] = useState<Employee[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [sales, setSales] = useState<Sale[]>([])
  const [deliveryNotes, setDeliveryNotes] = useState<DeliveryNote[]>([])
  const [purchases, setPurchases] = useState<Purchase[]>([])
  const [sessions, setSessions] = useState<CashSession[]>([])
  const [dashboard, setDashboard] = useState<DashboardData | null>(null)
  const [cart, setCart] = useState<CartLine[]>([])
  const [dialog, setDialog] = useState<DialogState | null>(null)
  const [receipt, setReceipt] = useState<Sale | null>(null)
  const [deliverySale, setDeliverySale] = useState<Sale | null>(null)
  const [deliveryNote, setDeliveryNote] = useState<DeliveryNote | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [setupRequired, setSetupRequired] = useState(false)
  const [authError, setAuthError] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const expireSession = () => {
      setUser(null)
      setDashboard(null)
      setDialog(null)
      setCart([])
      setSales([])
      setDeliveryNotes([])
      setReceipt(null)
      setDeliverySale(null)
      setDeliveryNote(null)
      setPage('Point de vente')
      setLoading(false)
    }
    window.addEventListener('marchpro:unauthorized', expireSession)
    return () => window.removeEventListener('marchpro:unauthorized', expireSession)
  }, [])

  useEffect(() => {
    let active = true
    api.get<AuthUser>('/auth/me')
      .then(authenticatedUser => {
        if (!active) return
        setUser(authenticatedUser)
        setPage(authenticatedUser.role === 'superadmin' ? 'Vue générale' : 'Point de vente')
      })
      .catch(async reason => {
        if (!active) return
        if (reason instanceof Error && 'status' in reason && reason.status === 401) {
          try {
            const status = await api.get<AuthStatus>('/auth/status')
            if (active) setSetupRequired(status.setup_required)
          } catch (statusError) {
            if (active) setAuthError(statusError instanceof Error ? statusError.message : 'API indisponible.')
          }
        } else {
          setAuthError(reason instanceof Error ? reason.message : 'API indisponible.')
        }
      })
      .finally(() => { if (active) setAuthLoading(false) })
    return () => { active = false }
  }, [])

  const refresh = useCallback(async () => {
    if (!user || user.must_change_password) return
    const [nextProducts, nextCustomers, nextSales, nextSessions, nextDeliveryNotes, nextSuppliers] = await Promise.all([
      api.get<Product[]>('/products'),
      api.get<Customer[]>('/customers'),
      api.get<Sale[]>('/sales'),
      api.get<CashSession[]>('/cash-sessions'),
      api.get<DeliveryNote[]>('/delivery-notes'),
      api.get<Supplier[]>('/suppliers'),
    ])
    setProducts(nextProducts)
    setCustomers(nextCustomers)
    setSales(nextSales)
    setSessions(nextSessions)
    setDeliveryNotes(nextDeliveryNotes)
    setSuppliers(nextSuppliers)
    if (user.role === 'superadmin') {
      const [nextPurchases, nextDashboard, nextEmployees] = await Promise.all([
        api.get<Purchase[]>('/purchases'),
        api.get<DashboardData>('/dashboard'),
        api.get<Employee[]>('/users'),
      ])
      setPurchases(nextPurchases)
      setDashboard(nextDashboard)
      setEmployees(nextEmployees)
    } else {
      setPurchases([])
      setDashboard(null)
      setEmployees([])
    }
  }, [user])

  useEffect(() => {
    if (!user || user.must_change_password) return
    setLoading(true)
    refresh()
      .catch(reason => setError(reason instanceof Error ? reason.message : 'Impossible de charger les données.'))
      .finally(() => setLoading(false))
  }, [refresh, user])

  const login = async (email: string, password: string) => {
    const authenticatedUser = await api.post<AuthUser>('/auth/login', { email, password })
    setAuthError('')
    setSetupRequired(false)
    setUser(authenticatedUser)
    setPage(authenticatedUser.role === 'superadmin' ? 'Vue générale' : 'Point de vente')
    setLoading(true)
  }

  const changePassword = async (currentPassword: string, newPassword: string) => {
    const updatedUser = await api.post<AuthUser>('/auth/change-password', {
      current_password: currentPassword,
      new_password: newPassword,
    })
    setUser(updatedUser)
    setLoading(true)
  }

  const logout = async () => {
    try {
      await api.post<void>('/auth/logout', {})
      setUser(null)
      setDashboard(null)
      setProducts([])
      setCustomers([])
      setSuppliers([])
      setSales([])
      setPurchases([])
      setSessions([])
      setDeliveryNotes([])
      setEmployees([])
      setCart([])
      setReceipt(null)
      setDeliverySale(null)
      setDeliveryNote(null)
      setPage('Point de vente')
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Déconnexion impossible.')
    }
  }

  const saveDialog = async (form: FormData, state: DialogState) => {
    const value = (name: string) => String(form.get(name) ?? '').trim()
    const number = (name: string) => Number(form.get(name) ?? 0)
    try {
      if (state.kind === 'product') {
        const baseUnit = value('base_unit')
        const unitName = value('unit_name')
        const factor = number('unit_factor')
        const price = number('unit_price')
        const units: Omit<Unit, 'id'>[] = [{ name: unitName, conversion_factor: factor, selling_price: price }]
        if (unitName.toLocaleLowerCase() !== baseUnit.toLocaleLowerCase() || factor !== 1) {
          units.push({ name: baseUnit, conversion_factor: 1, selling_price: factor ? price / factor : price })
        }
        const payload = {
          name: value('name'), sku: value('sku'), barcode: value('barcode') || null,
          brand: value('brand') || null, category: value('category'), base_unit: baseUnit,
          stock: number('stock'), purchase_price: number('purchase_price'),
          selling_price: factor ? price / factor : price,
          min_selling_price: number('min_selling_price'), minimum_stock: number('minimum_stock'),
          expiration_date: value('expiration_date') || null, units,
        }
        if (state.product) await api.patch(`/products/${state.product.id}`, payload)
        else await api.post('/products', payload)
      } else if (state.kind === 'customer') {
        const payload = { name: value('name'), phone: value('phone') || null, email: value('email') || null, customer_type: value('customer_type'), credit_limit: number('credit_limit'), address: value('address') || null }
        if (state.customer) await api.patch(`/customers/${state.customer.id}`, payload)
        else await api.post('/customers', payload)
      } else if (state.kind === 'supplier') {
        const payload = { name: value('name'), phone: value('phone') || null, email: value('email') || null, address: value('address') || null }
        if (state.supplier) await api.patch(`/suppliers/${state.supplier.id}`, payload)
        else await api.post('/suppliers', payload)
      } else if (state.kind === 'purchase') {
        await api.post('/purchases', { supplier_id: number('supplier_id'), lines: [{ product_id: number('product_id'), quantity: number('quantity'), unit_cost: number('unit_cost') }] })
      } else if (state.kind === 'session') {
        await api.post('/cash-sessions', { opening_amount: number('opening_amount') })
      } else if (state.kind === 'movement' && state.sessionId) {
        await api.post(`/cash-sessions/${state.sessionId}/movements`, { movement_type: value('movement_type'), amount: number('amount'), reason: value('reason') })
      } else if (state.kind === 'close' && state.sessionId) {
        await api.post(`/cash-sessions/${state.sessionId}/close`, { closing_amount: number('closing_amount') })
      }
      await refresh()
      setError('')
      setDialog(null)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Enregistrement impossible.')
    }
  }

  const checkout = async (customerId: number | null, paymentMethod: string, lines: CartLine[]) => {
    if (!user) throw new Error('Authentification requise.')
    const session = sessions.find(item => item.user_id === user.id && !item.closed_at)
    if (!session) throw new Error('Ouvrez une session de caisse avant d’encaisser.')
    await api.post('/sales', {
      customer_id: customerId,
      cash_session_id: session.id,
      payment_method: paymentMethod,
      lines: lines.map(line => ({ product_id: line.product_id, unit_id: line.unit_id, quantity: line.quantity })),
    })
    await refresh()
  }

  const createEmployee = async (fullName: string, email: string, password: string) => {
    await api.post('/users', { full_name: fullName, email, password })
    await refresh()
  }

  const toggleEmployee = async (employee: Employee) => {
    await api.patch(`/users/${employee.id}`, { active: !employee.active })
    await refresh()
  }

  const openReceipt = async (saleId: number) => {
    try {
      setReceipt(await api.get<Sale>(`/sales/${saleId}/receipt`))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Reçu introuvable.')
    }
  }

  const openDeliveryNote = async (note: DeliveryNote) => {
    try {
      setDeliveryNote(await api.get<DeliveryNote>(`/delivery-notes/${note.id}`))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Bon de livraison introuvable.')
    }
  }

  const createDeliveryNote = async (clientName: string, matriculeFiscal: string) => {
    if (!deliverySale) throw new Error('Sélectionnez un reçu payé.')
    const note = await api.post<DeliveryNote>('/delivery-notes', {
      sale_id: deliverySale.id,
      client_name: clientName,
      matricule_fiscal: matriculeFiscal,
    })
    setDeliverySale(null)
    setDeliveryNote(note)
    refresh().catch(reason => setError(reason instanceof Error ? reason.message : 'Actualisation impossible.'))
    return note
  }

  const archiveProduct = async (product: Product) => {
    if (!window.confirm(`Archiver « ${product.name} » ?`)) return
    try { await api.delete(`/products/${product.id}`); await refresh() }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Archivage impossible.') }
  }

  let currentPage: ReactNode = null
  if (user?.role === 'employee') {
    if (page === 'Factures fournisseurs') currentPage = <SupplierInvoicesPage suppliers={suppliers} user={user} />
    else if (page === 'Point de vente') currentPage = <POS products={products} customers={customers} sessions={sessions} userId={user.id} cart={cart} setCart={setCart} onCheckout={checkout} goToCash={() => setPage('Caisse')} />
    else if (page === 'Commandes') currentPage = <OrdersPage sales={sales} deliveryNotes={deliveryNotes} onReceipt={saleId => void openReceipt(saleId)} onCreateDelivery={sale => setDeliverySale(sale)} onOpenDelivery={note => void openDeliveryNote(note)} />
    else currentPage = <CashPage sessions={sessions} onOpen={() => setDialog({ kind: 'session' })} onClose={session => setDialog({ kind: 'close', sessionId: session.id })} onMovement={session => setDialog({ kind: 'movement', sessionId: session.id })} />
  } else if (user) {
    if (page === 'Factures fournisseurs') currentPage = <SupplierInvoicesPage suppliers={suppliers} user={user} />
    else if (page === 'Vue générale') currentPage = dashboard ? <Dashboard data={dashboard} setPage={setPage} /> : null
    else if (page === 'Point de vente') currentPage = <POS products={products} customers={customers} sessions={sessions} userId={user.id} cart={cart} setCart={setCart} onCheckout={checkout} goToCash={() => setPage('Caisse')} />
    else if (page === 'Produits & stock') currentPage = <ProductsPage products={products} onAdd={() => setDialog({ kind: 'product' })} onEdit={product => setDialog({ kind: 'product', product })} onArchive={product => void archiveProduct(product)} />
    else if (page === 'Clients') currentPage = <CustomersPage customers={customers} onAdd={() => setDialog({ kind: 'customer' })} onEdit={customer => setDialog({ kind: 'customer', customer })} />
    else if (page === 'Fournisseurs') currentPage = <SuppliersPage suppliers={suppliers} onAdd={() => setDialog({ kind: 'supplier' })} onEdit={supplier => setDialog({ kind: 'supplier', supplier })} />
    else if (page === 'Commandes') currentPage = <OrdersPage sales={sales} deliveryNotes={deliveryNotes} onReceipt={saleId => void openReceipt(saleId)} onCreateDelivery={sale => setDeliverySale(sale)} onOpenDelivery={note => void openDeliveryNote(note)} />
    else if (page === 'Achats') currentPage = <PurchasesPage purchases={purchases} onAdd={() => setDialog({ kind: 'purchase' })} canCreate={products.some(product => product.active) && suppliers.length > 0} />
    else if (page === 'Caisse') currentPage = <CashPage sessions={sessions} onOpen={() => setDialog({ kind: 'session' })} onClose={session => setDialog({ kind: 'close', sessionId: session.id })} onMovement={session => setDialog({ kind: 'movement', sessionId: session.id })} />
    else if (page === 'Équipe') currentPage = <TeamPage employees={employees} onCreate={createEmployee} onToggle={toggleEmployee} />
    else currentPage = dashboard ? <ReportsPage data={dashboard} /> : null
  }

  if (authLoading) return <div className="loading-state"><span className="spinner" />Vérification de la session…</div>
  if (!user) return <LoginScreen setupRequired={setupRequired} error={authError} onLogin={login} />
  if (user.must_change_password) return <ChangePasswordScreen user={user} onChange={changePassword} onLogout={() => void logout()} />

  return <div className="app-shell">
    <Sidebar page={page} setPage={setPage} lowStockCount={dashboard?.low_stock.length ?? 0} user={user} onLogout={() => void logout()} />
    <main className="main-area">
      <Header page={page} apiConnected={!loading} />
      {error && <div className="global-error" role="alert"><span>{error}</span><button onClick={() => setError('')} aria-label="Fermer le message"><X size={16} /></button></div>}
      {loading ? <div className="loading-state"><span className="spinner" />Chargement des données depuis le serveur…</div> : currentPage}
      {dialog && <Dialog state={dialog} products={products} suppliers={suppliers} onClose={() => setDialog(null)} onSave={saveDialog} />}
      {receipt && <ReceiptModal sale={receipt} onClose={() => setReceipt(null)} />}
      {deliverySale && <DeliveryNoteForm sale={deliverySale} onClose={() => setDeliverySale(null)} onCreate={createDeliveryNote} />}
      {deliveryNote && <DeliveryNoteModal note={deliveryNote} onClose={() => setDeliveryNote(null)} />}
    </main>
  </div>
}
