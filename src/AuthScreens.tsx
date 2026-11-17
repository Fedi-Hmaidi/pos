import { useState } from 'react'
import type { FormEvent } from 'react'
import { Check, KeyRound, LogIn, UserPlus } from 'lucide-react'
import type { AuthUser, Employee } from './types'

export function LoginScreen({
  setupRequired,
  error: initialError,
  onLogin,
}: {
  setupRequired: boolean
  error?: string
  onLogin: (email: string, password: string) => Promise<void>
}) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await onLogin(email, password)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Connexion impossible.')
    } finally {
      setBusy(false)
    }
  }

  return <main className="auth-page">
    <section className="auth-card">
      <div className="auth-brand"><i>MP</i><span>marché<strong>pro</strong></span></div>
      <p className="eyebrow">ESPACE PROFESSIONNEL</p>
      <h1>Connexion</h1>
      <p className="auth-intro">Connectez-vous pour accéder à votre espace de travail.</p>
      {setupRequired && <div className="setup-notice"><strong>Première configuration</strong><span>Créez le compte administrateur depuis le dossier du projet :</span><code>docker compose exec api python -m app.create_admin --email admin@example.com --name "Administrateur"</code></div>}
      {(error || initialError) && <div className="auth-error" role="alert">{error || initialError}</div>}
      <form onSubmit={submit} className="auth-form">
        <label>Email professionnel<input autoComplete="username" type="email" required maxLength={160} value={email} onChange={event => setEmail(event.target.value)} placeholder="nom@entreprise.tn" /></label>
        <label>Mot de passe<input autoComplete="current-password" type="password" required maxLength={128} value={password} onChange={event => setPassword(event.target.value)} placeholder="Votre mot de passe" /></label>
        <button className="button primary auth-submit" disabled={busy || setupRequired}><LogIn size={15} />{busy ? 'Connexion…' : 'Se connecter'}</button>
      </form>
      <p className="auth-footnote">Les accès sont gérés par votre administrateur.</p>
    </section>
  </main>
}

export function ChangePasswordScreen({
  user,
  onChange,
  onLogout,
}: {
  user: AuthUser
  onChange: (currentPassword: string, newPassword: string) => Promise<void>
  onLogout: () => void
}) {
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (newPassword !== confirmation) {
      setError('Les nouveaux mots de passe ne correspondent pas.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await onChange(currentPassword, newPassword)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Modification impossible.')
    } finally {
      setBusy(false)
    }
  }

  return <main className="auth-page">
    <section className="auth-card">
      <div className="auth-brand"><i><KeyRound size={17} /></i><span>marché<strong>pro</strong></span></div>
      <p className="eyebrow">SÉCURISATION DU COMPTE</p>
      <h1>Changez votre mot de passe</h1>
      <p className="auth-intro">Bonjour {user.full_name}, définissez un mot de passe personnel pour continuer.</p>
      {error && <div className="auth-error" role="alert">{error}</div>}
      <form onSubmit={submit} className="auth-form">
        <label>Mot de passe temporaire<input autoComplete="current-password" type="password" required maxLength={128} value={currentPassword} onChange={event => setCurrentPassword(event.target.value)} /></label>
        <label>Nouveau mot de passe<input autoComplete="new-password" type="password" required minLength={12} maxLength={128} value={newPassword} onChange={event => setNewPassword(event.target.value)} /><small>12 caractères minimum. N’utilisez pas le mot de passe temporaire.</small></label>
        <label>Confirmer le nouveau mot de passe<input autoComplete="new-password" type="password" required minLength={12} maxLength={128} value={confirmation} onChange={event => setConfirmation(event.target.value)} /></label>
        <button className="button primary auth-submit" disabled={busy}><Check size={15} />{busy ? 'Enregistrement…' : 'Enregistrer et continuer'}</button>
      </form>
      <button className="auth-logout" onClick={onLogout}>Se déconnecter</button>
    </section>
  </main>
}

export function TeamPage({
  employees,
  onCreate,
  onToggle,
}: {
  employees: Employee[]
  onCreate: (fullName: string, email: string, password: string) => Promise<void>
  onToggle: (employee: Employee) => Promise<void>
}) {
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await onCreate(fullName, email, password)
      setFullName('')
      setEmail('')
      setPassword('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Création impossible.')
    } finally {
      setBusy(false)
    }
  }

  const toggle = async (employee: Employee) => {
    setError('')
    try {
      await onToggle(employee)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Modification impossible.')
    }
  }

  return <div className="page-content">
    <div className="page-heading"><div><p className="eyebrow">ADMINISTRATION</p><h1>Équipe</h1><p className="subheading">Créez les accès des employés et gérez leur activation.</p></div></div>
    {error && <div className="global-error" role="alert">{error}</div>}
    <div className="team-layout">
      <section className="panel team-form-panel">
        <div className="panel-heading"><div><h2>Ajouter un employé</h2><p>Un accès personnel pour la caisse et les ventes.</p></div><UserPlus size={18} /></div>
        <form className="team-form" onSubmit={submit}>
          <label className="form-field">Nom complet<input required maxLength={120} value={fullName} onChange={event => setFullName(event.target.value)} /></label>
          <label className="form-field">Email professionnel<input required type="email" maxLength={160} autoComplete="off" value={email} onChange={event => setEmail(event.target.value)} /></label>
          <label className="form-field">Mot de passe temporaire<input required type="password" minLength={12} maxLength={128} autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} /><small>12 caractères minimum. Communiquez-le à l’employé de façon sûre.</small></label>
          <button className="button primary" disabled={busy}><Check size={14} />{busy ? 'Création…' : 'Créer le compte employé'}</button>
        </form>
      </section>
      <section className="panel team-list-panel">
        <div className="panel-heading"><div><h2>Comptes employés</h2><p>{employees.length} compte(s)</p></div></div>
        <div className="table-scroll"><table><thead><tr><th>NOM</th><th>EMAIL</th><th>ÉTAT</th><th>ACTION</th></tr></thead><tbody>
          {employees.map(employee => <tr key={employee.id}><td className="link-cell">{employee.full_name}</td><td>{employee.email}</td><td><span className={`status ${employee.active ? 'paid' : 'pending'}`}>{employee.active ? 'Actif' : 'Désactivé'}</span></td><td><button className="button outline table-action" onClick={() => void toggle(employee)}>{employee.active ? 'Désactiver' : 'Réactiver'}</button></td></tr>)}
        </tbody></table>{!employees.length && <div className="empty-state">Aucun employé. Créez un accès avec le formulaire.</div>}</div>
      </section>
    </div>
  </div>
}
