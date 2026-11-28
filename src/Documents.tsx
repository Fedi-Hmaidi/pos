import { useState } from 'react'
import type { FormEvent } from 'react'
import { Printer, X } from 'lucide-react'
import type { DeliveryNote, Sale } from './types'

const money = (amount: number) => `${Number(amount || 0).toLocaleString('fr-TN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} TND`
const when = (value: string) => new Date(value).toLocaleString('fr-TN', { dateStyle: 'medium', timeStyle: 'short' })

function DocumentActions({ title, onClose }: { title: string; onClose: () => void }) {
  return <div className="document-actions">
    <strong>{title}</strong>
    <div><button className="button primary" onClick={() => window.print()}><Printer size={15} />Imprimer</button><button className="icon-btn" onClick={onClose} aria-label="Fermer"><X size={17} /></button></div>
  </div>
}

function DocumentLines({ lines }: { lines: { product_name: string; quantity: number; unit_name: string; unit_price: number; line_total: number }[] }) {
  return <table className="document-lines"><thead><tr><th>DÉSIGNATION</th><th>QTÉ</th><th>UNITÉ</th><th>PRIX UNIT. (TND)</th><th>TOTAL (TND)</th></tr></thead><tbody>
    {lines.map((line, index) => <tr key={`${line.product_name}-${index}`}><td>{line.product_name}</td><td>{line.quantity}</td><td>{line.unit_name}</td><td>{money(line.unit_price)}</td><td>{money(line.line_total)}</td></tr>)}
  </tbody></table>
}

export function ReceiptModal({ sale, onClose }: { sale: Sale; onClose: () => void }) {
  return <div className="document-backdrop"><section className="document-modal" role="dialog" aria-modal="true" aria-label="Reçu de vente">
    <DocumentActions title="Reçu de vente" onClose={onClose} />
    <article className="print-document">
      <header className="document-header"><div><h1>MarchéPro</h1><p>Grossiste en produits alimentaires</p></div><div className="document-title"><h2>REÇU DE VENTE</h2><strong>{sale.receipt_number}</strong></div></header>
      <div className="document-meta"><span><b>Date :</b> {when(sale.created_at)}</span><span><b>Vendeur :</b> {sale.employee_name}</span><span><b>Mode de paiement :</b> {sale.payment_method}</span></div>
      <div className="document-client"><b>Client :</b> {sale.customer_name}</div>
      <DocumentLines lines={sale.lines} />
      <div className="document-totals"><span>Total de la vente <b>{money(sale.total)}</b></span><span>Montant payé <b>{money(sale.amount_paid)}</b></span>{sale.amount_due > 0 && <span>Reste à payer <b>{money(sale.amount_due)}</b></span>}</div>
      <footer className="document-footer">Merci pour votre confiance.</footer>
    </article>
  </section></div>
}

export function DeliveryNoteForm({
  sale,
  onClose,
  onCreate,
}: {
  sale: Sale
  onClose: () => void
  onCreate: (clientName: string, matriculeFiscal: string) => Promise<DeliveryNote>
}) {
  const [clientName, setClientName] = useState(sale.customer_name === 'Client comptoir' ? '' : sale.customer_name)
  const [matriculeFiscal, setMatriculeFiscal] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      await onCreate(clientName.trim(), matriculeFiscal.trim())
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Création du bon impossible.')
    } finally {
      setSaving(false)
    }
  }

  return <div className="document-backdrop"><section className="document-form" role="dialog" aria-modal="true" aria-labelledby="delivery-form-title">
    <div className="dialog-heading"><div><h2 id="delivery-form-title">Nouveau bon de livraison</h2><p>Créé à partir d’un reçu déjà payé.</p></div><button className="icon-btn" onClick={onClose} aria-label="Fermer"><X size={18} /></button></div>
    <form onSubmit={submit}>
      <div className="document-receipt-summary"><span>Reçu lié</span><strong>{sale.receipt_number}</strong><span>Montant payé</span><strong>{money(sale.amount_paid)}</strong></div>
      <label className="form-field">Nom du client<input required maxLength={160} value={clientName} onChange={event => setClientName(event.target.value)} placeholder="Nom légal du client" /></label>
      <label className="form-field">Matricule fiscal<input required maxLength={40} value={matriculeFiscal} onChange={event => setMatriculeFiscal(event.target.value)} placeholder="Identifiant fiscal du client" /></label>
      {error && <p className="checkout-error" role="alert">{error}</p>}
      <div className="dialog-actions"><button type="button" className="button outline" onClick={onClose}>Annuler</button><button className="button primary" type="submit" disabled={saving}>{saving ? 'Création…' : 'Créer le bon de livraison'}</button></div>
    </form>
  </section></div>
}

export function DeliveryNoteModal({ note, onClose }: { note: DeliveryNote; onClose: () => void }) {
  return <div className="document-backdrop"><section className="document-modal" role="dialog" aria-modal="true" aria-label="Bon de livraison">
    <DocumentActions title="Bon de livraison" onClose={onClose} />
    <article className="print-document">
      <header className="document-header"><div><h1>MarchéPro</h1><p>Grossiste en produits alimentaires</p></div><div className="document-title"><h2>BON DE LIVRAISON</h2><strong>{note.document_number}</strong></div></header>
      <div className="document-meta"><span><b>Date :</b> {when(note.created_at)}</span><span><b>Reçu ID :</b> {note.receipt_number}</span><span><b>Paiement :</b> {note.payment_method}</span></div>
      <div className="document-client"><span><b>Client :</b> {note.client_name}</span><span><b>Matricule fiscal :</b> {note.matricule_fiscal}</span></div>
      <DocumentLines lines={note.lines} />
      <div className="document-totals"><span>Montant payé <b>{money(note.total_amount)}</b></span></div>
      <div className="document-signatures"><span>Signature du client</span><span>Cachet / signature</span></div>
      <footer className="document-footer">Bon établi à partir du reçu {note.receipt_number}.</footer>
    </article>
  </section></div>
}
