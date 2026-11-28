import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Download, Eye, FileImage, FileUp, Save, X } from 'lucide-react'
import { api } from './api'
import type { AuthUser, Supplier, SupplierInvoice } from './types'

const when = (value: string) => new Date(value).toLocaleString('fr-TN', { dateStyle: 'medium', timeStyle: 'short' })
const dateOnly = (value: string | null) => value ? new Date(`${value}T12:00:00`).toLocaleDateString('fr-TN') : 'Non renseignée'
const sizeLabel = (bytes: number) => bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} Mo` : `${Math.max(1, Math.round(bytes / 1024))} Ko`

const months = Array.from({ length: 12 }, (_, index) => ({
  value: String(index + 1),
  label: new Intl.DateTimeFormat('fr-TN', { month: 'long' }).format(new Date(2026, index, 1)),
}))

export default function SupplierInvoicesPage({ suppliers, user }: { suppliers: Supplier[]; user: AuthUser }) {
  const now = new Date()
  const [invoices, setInvoices] = useState<SupplierInvoice[]>([])
  const [selected, setSelected] = useState<SupplierInvoice | null>(null)
  const [supplierFilter, setSupplierFilter] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [month, setMonth] = useState(String(now.getMonth() + 1))
  const [year, setYear] = useState(String(now.getFullYear()))
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const isAdmin = user.role === 'superadmin'

  const loadInvoices = useCallback(async () => {
    setLoading(true)
    const params = new URLSearchParams()
    if (supplierFilter) params.set('supplier_id', supplierFilter)
    if (dateFrom) params.set('uploaded_from', dateFrom)
    if (dateTo) params.set('uploaded_to', dateTo)
    try {
      const search = params.toString()
      const query = search ? `?${search}` : ''
      setInvoices(await api.get<SupplierInvoice[]>(`/supplier-invoices${query}`))
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Impossible de charger les factures.')
    } finally {
      setLoading(false)
    }
  }, [dateFrom, dateTo, supplierFilter])

  useEffect(() => { void loadInvoices() }, [loadInvoices])

  const uploadInvoice = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(form)
    if (!formData.get('file')) {
      setError('Sélectionnez une image de facture.')
      return
    }
    setSaving(true)
    setError('')
    try {
      await api.postForm<SupplierInvoice>('/supplier-invoices', formData)
      form.reset()
      await loadInvoices()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Import de facture impossible.')
    } finally {
      setSaving(false)
    }
  }

  const openInvoice = async (invoice: SupplierInvoice) => {
    try {
      setSelected(await api.get<SupplierInvoice>(`/supplier-invoices/${invoice.id}`))
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Facture introuvable.')
    }
  }

  const saveMetadata = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!selected) return
    const form = new FormData(event.currentTarget)
    setSaving(true)
    setError('')
    try {
      const updated = await api.patch<SupplierInvoice>(`/supplier-invoices/${selected.id}`, {
        supplier_id: Number(form.get('supplier_id')),
        invoice_reference: String(form.get('invoice_reference') || '').trim() || null,
        invoice_date: String(form.get('invoice_date') || '') || null,
      })
      setSelected(updated)
      await loadInvoices()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Modification impossible.')
    } finally {
      setSaving(false)
    }
  }

  const downloadMonthlyExport = async () => {
    const monthNumber = Number(month)
    const yearNumber = Number(year)
    if (!Number.isInteger(yearNumber) || yearNumber < 2000 || yearNumber > 2100) {
      setError('Saisissez une année comprise entre 2000 et 2100.')
      return
    }
    setError('')
    try {
      const pdf = await api.getBlob(`/supplier-invoices/export.pdf?year=${yearNumber}&month=${monthNumber}`)
      const url = URL.createObjectURL(pdf)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `factures-fournisseurs-${yearNumber}-${String(monthNumber).padStart(2, '0')}.pdf`
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Export PDF impossible.')
    }
  }

  const canEdit = (invoice: SupplierInvoice) => isAdmin || invoice.uploaded_by_user_id === user.id

  return <div className="page-content">
    <div className="page-heading"><div><p className="eyebrow">ACHATS & COMPTABILITÉ</p><h1>Factures fournisseurs</h1><p className="subheading">Factures de Mon entreprise · originaux conservés à l’identique.</p></div></div>
    {error && <div className="invoice-error" role="alert">{error}<button onClick={() => setError('')} aria-label="Fermer"><X size={15} /></button></div>}

    <div className="invoice-workspace">
      <section className="panel invoice-upload-panel">
        <div className="panel-heading"><div><h2>Importer une facture</h2><p>Formats JPG, JPEG ou PNG · 10 Mo maximum</p></div><FileUp size={18} /></div>
        <form className="invoice-upload-form" onSubmit={event => void uploadInvoice(event)}>
          <label className="form-field">Fournisseur<select name="supplier_id" required defaultValue=""><option value="" disabled>Choisir un fournisseur</option>{suppliers.map(supplier => <option value={supplier.id} key={supplier.id}>{supplier.name}</option>)}</select></label>
          <div className="invoice-form-row"><label className="form-field">Date de facture (facultatif)<input type="date" name="invoice_date" /></label><label className="form-field">Référence facture (facultatif)<input type="text" name="invoice_reference" maxLength={120} placeholder="Ex. FAC-2026-001" /></label></div>
          <label className="invoice-file-field"><FileImage size={20} /><span><strong>Choisir l’image originale</strong><small>JPG ou PNG, jusqu’à 10 Mo</small></span><input name="file" type="file" accept=".jpg,.jpeg,.png,image/jpeg,image/png" required /></label>
          <button className="button primary" type="submit" disabled={saving || suppliers.length === 0}><FileUp size={15} />{saving ? 'Import en cours…' : 'Importer la facture'}</button>
          {!suppliers.length && <p className="invoice-help">Créez d’abord un fournisseur dans la rubrique Fournisseurs.</p>}
        </form>
      </section>

      {isAdmin && <section className="panel invoice-export-panel">
        <div className="panel-heading"><div><h2>Export comptable mensuel</h2><p>PDF consolidé avec une page par original importé</p></div><Download size={18} /></div>
        <div className="invoice-export-controls"><label className="form-field">Mois<select value={month} onChange={event => setMonth(event.target.value)}>{months.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label><label className="form-field">Année<input type="number" min="2000" max="2100" value={year} onChange={event => setYear(event.target.value)} /></label><button className="button primary" onClick={() => void downloadMonthlyExport()}><Download size={15} />Télécharger le PDF</button></div>
      </section>}
    </div>

    <section className="panel list-panel invoice-list-panel">
      <div className="list-toolbar invoice-filters">
        <strong>Factures importées</strong>
        <label className="form-field">Fournisseur<select value={supplierFilter} onChange={event => setSupplierFilter(event.target.value)}><option value="">Tous les fournisseurs</option>{suppliers.map(supplier => <option value={supplier.id} key={supplier.id}>{supplier.name}</option>)}</select></label>
        <label className="form-field">Importées depuis<input type="date" value={dateFrom} onChange={event => setDateFrom(event.target.value)} /></label>
        <label className="form-field">jusqu’au<input type="date" value={dateTo} onChange={event => setDateTo(event.target.value)} /></label>
      </div>
      <div className="table-scroll"><table><thead><tr><th>FOURNISSEUR</th><th>RÉFÉRENCE</th><th>DATE FACTURE</th><th>DATE D’IMPORT</th><th>FICHIER</th><th>IMPORTÉE PAR</th><th>ACTION</th></tr></thead><tbody>
        {invoices.map(invoice => <tr key={invoice.id}><td className="link-cell">{invoice.supplier_name}</td><td>{invoice.invoice_reference || '—'}</td><td>{dateOnly(invoice.invoice_date)}</td><td>{when(invoice.uploaded_at)}</td><td>{invoice.original_filename} <small className="invoice-file-size">{sizeLabel(invoice.file_size)}</small></td><td>{invoice.uploaded_by_name}</td><td><button className="button outline table-action" onClick={() => void openInvoice(invoice)}><Eye size={13} />Détails</button></td></tr>)}
      </tbody></table>
      {loading && <div className="empty-state">Chargement des factures…</div>}
      {!loading && invoices.length === 0 && <div className="empty-state">Aucune facture pour ces filtres.</div>}
      </div>
    </section>

    {selected && <div className="document-backdrop invoice-detail-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setSelected(null) }}>
      <section className="invoice-detail-modal" role="dialog" aria-modal="true" aria-labelledby="invoice-detail-title">
        <div className="document-actions"><strong id="invoice-detail-title">Facture fournisseur · {selected.supplier_name}</strong><button className="icon-btn" onClick={() => setSelected(null)} aria-label="Fermer"><X size={17} /></button></div>
        <div className="invoice-detail-content">
          <img className="invoice-original-image" src={selected.image_url} alt={`Facture originale ${selected.original_filename}`} />
          <div className="invoice-detail-meta"><p><b>Fichier original :</b> {selected.original_filename} ({sizeLabel(selected.file_size)})</p><p><b>Importée le :</b> {when(selected.uploaded_at)} par {selected.uploaded_by_name}</p><a className="button outline" href={selected.image_url} download={selected.original_filename}><Download size={13} />Télécharger l’original</a></div>
          {canEdit(selected) && <form className="invoice-edit-form" onSubmit={event => void saveMetadata(event)}>
            <label className="form-field">Fournisseur<select name="supplier_id" defaultValue={selected.supplier_id}>{suppliers.map(supplier => <option value={supplier.id} key={supplier.id}>{supplier.name}</option>)}</select></label>
            <label className="form-field">Date de facture<input type="date" name="invoice_date" defaultValue={selected.invoice_date ?? ''} /></label>
            <label className="form-field">Référence<input name="invoice_reference" maxLength={120} defaultValue={selected.invoice_reference ?? ''} /></label>
            <button className="button outline" type="submit" disabled={saving}><Save size={14} />{saving ? 'Enregistrement…' : 'Enregistrer les informations'}</button>
          </form>}
          <section className="invoice-audit"><h3>Historique</h3>{selected.audit_log?.map(entry => <p key={entry.id}><span>{when(entry.created_at)} · {entry.user_name}</span><b>{entry.action === 'uploaded' ? 'Facture importée' : 'Informations modifiées'}</b>{entry.action === 'metadata_updated' && <small>{JSON.stringify(entry.details)}</small>}</p>)}</section>
        </div>
      </section>
    </div>}
  </div>
}
