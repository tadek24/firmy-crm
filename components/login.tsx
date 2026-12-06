"use client";
import { useState, type FormEvent } from 'react';
export function Login() {
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ login: login || 'admin', password }) });
      if (!response.ok) { const data = await response.json(); throw new Error(data.error || 'Nie udało się zalogować.'); }
      setPassword(''); window.location.reload();
    } catch (error) { setError((error as Error).message); setBusy(false); }
  }
  return <main className="auth-shell"><section className="auth-card">
    <div className="auth-brand"><span className="brand-mark">F</span> Firmy <span>CRM</span></div>
    <h1>Zaloguj się</h1>
    <p className="muted">Kartoteka firm z CEIDG i KRS — kontakty, notatki i analizy w jednym miejscu.</p>
    <form onSubmit={submit}>
      <label>Login<input autoComplete="username" maxLength={80} value={login} onChange={event => setLogin(event.target.value)} placeholder="admin lub login od administratora"/></label>
      <label>Hasło<input type="password" autoComplete="current-password" required maxLength={200} value={password} onChange={event => setPassword(event.target.value)}/></label>
      {error && <p className="feedback error" role="alert">{error}</p>}
      <button className="primary" disabled={busy}>{busy ? 'Logowanie…' : 'Zaloguj się'}</button>
    </form>
    <p className="muted small auth-foot">Administrator loguje się jako <code>admin</code> hasłem z ustawień Vercel. Problem z logowaniem? Sprawdź <a href="/api/health">stan usługi</a>.</p>
  </section></main>;
}
