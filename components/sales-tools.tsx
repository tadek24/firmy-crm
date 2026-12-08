"use client";
import { useEffect, useState } from 'react';
import { BadgeCheck, CalendarClock, Check, Globe, RefreshCw } from 'lucide-react';
import type { FollowUp, QuickChecks as Checks } from '@/lib/sales-tools';

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: 'no-store', ...init, headers: init?.body ? { 'Content-Type': 'application/json' } : undefined });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Nie udało się wykonać operacji.');
  return data;
}
const vatClass = { 'czynny': 'ok', 'zwolniony': 'mid', 'niezarejestrowany': 'warn', 'brak w wykazie': 'none', 'błąd': 'warn' } as const;
const webClass = { 'działa': 'ok', 'błąd': 'warn', 'brak strony': 'mid' } as const;

// Free registry and website check: VAT white list (Ministry of Finance) + a direct request to the company site.
export function QuickChecks({ companyId }: { companyId: string }) {
  const [checks, setChecks] = useState<Checks | null>(null);
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const base = `/api/companies/${encodeURIComponent(companyId)}/checks`;
  useEffect(() => {
    let off = false;
    const load = () => call<{ checks: Checks | null }>(base).then(d => { if (!off) setChecks(d.checks); }).catch(e => { if (!off) setError(e.message); });
    void load(); window.addEventListener('crm:checks', load);
    return () => { off = true; window.removeEventListener('crm:checks', load); };
  }, [base]);
  async function run() { setBusy(true); setError(''); try { setChecks((await call<{ checks: Checks }>(base, { method: 'POST', body: '{}' })).checks); window.dispatchEvent(new Event('crm:checks')); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }
  const v = checks?.vat, w = checks?.website;
  return <section className="sales-card">
    <div className="sales-card-head"><BadgeCheck size={17}/><div><span className="eyebrow">SZYBKA WERYFIKACJA · BEZPŁATNA</span><h3>Biała lista VAT i strona WWW</h3></div></div>
    <p className="muted small">Sprawdza status VAT w wykazie Ministerstwa Finansów i czy strona firmy działa. Bez AI i bez kosztów.</p>
    {error && <p className="feedback error" role="alert">{error}</p>}
    {checks && <ul className="check-list">
      {v && <li><span className={`pill ${vatClass[v.state]}`}>VAT: {v.state}</span><div>{v.name && <strong>{v.name}</strong>}<p>{v.note || [v.address, v.accounts !== undefined ? `rachunków w wykazie: ${v.accounts}` : '', v.registeredAt ? `rejestracja VAT: ${v.registeredAt}` : ''].filter(Boolean).join(' · ')}</p></div></li>}
      {w && <li><span className={`pill ${webClass[w.state]}`}><Globe size={11}/> WWW: {w.state}</span><div>{w.url && <a href={w.url} target="_blank" rel="noreferrer">{w.title || w.url}</a>}<p>{w.note || [w.https ? 'HTTPS ✓' : 'brak HTTPS', w.mobile ? 'wersja mobilna ✓' : 'brak wersji mobilnej', w.responseMs !== undefined ? `odpowiedź ${(w.responseMs / 1000).toFixed(1)} s` : '', w.mentionsNip ? 'NIP na stronie ✓' : 'brak NIP na stronie'].filter(Boolean).join(' · ')}</p>
        {w.state === 'działa' && (!w.https || !w.mobile || (w.responseMs || 0) > 3000) && <p className="sales-hint">Argument do rozmowy: {[!w.https && 'strona bez szyfrowania (przeglądarki ostrzegają klientów)', !w.mobile && 'strona nie jest dostosowana do telefonów', (w.responseMs || 0) > 3000 && 'strona wolno się ładuje'].filter(Boolean).join('; ')}.</p>}
        {w.state !== 'działa' && <p className="sales-hint">Argument do rozmowy: {w.state === 'brak strony' ? 'firma nie ma strony w rejestrze — zaproponuj stronę z formularzem.' : 'strona firmy nie działa — klienci jej nie znajdą.'}</p>}</div></li>}
    </ul>}
    <button disabled={busy} onClick={() => void run()}><RefreshCw size={14} className={busy ? 'spin' : ''}/>{busy ? 'Sprawdzanie…' : checks ? 'Sprawdź ponownie' : 'Sprawdź VAT i stronę'}</button>
    {checks && <p className="muted small">Sprawdzono: {new Date(checks.checkedAt).toLocaleString('pl-PL')}</p>}
  </section>;
}

const plusDays = (days: number) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
export function FollowUpCard({ companyId, onChanged }: { companyId: string; onChanged?: () => void }) {
  const [current, setCurrent] = useState<FollowUp | null>(null);
  const [dueAt, setDueAt] = useState(plusDays(1)); const [action, setAction] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const base = `/api/companies/${encodeURIComponent(companyId)}/followup`;
  useEffect(() => { let off = false; call<{ followUp: FollowUp | null }>(base).then(d => { if (!off && d.followUp) { setCurrent(d.followUp); setDueAt(d.followUp.dueAt); setAction(d.followUp.action); } }).catch(e => { if (!off) setError(e.message); }); return () => { off = true; }; }, [base]);
  async function save(method: 'PUT' | 'DELETE') {
    setBusy(true); setError('');
    try { const d = await call<{ followUp: FollowUp | null }>(base, { method, body: JSON.stringify(method === 'PUT' ? { dueAt, action } : {}) }); setCurrent(d.followUp); if (!d.followUp) { setAction(''); setDueAt(plusDays(1)); } window.dispatchEvent(new Event('crm:followups')); onChanged?.(); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  const overdue = current && current.dueAt < new Date().toISOString().slice(0, 10);
  return <section className="sales-card">
    <div className="sales-card-head"><CalendarClock size={17}/><div><span className="eyebrow">PRZYPOMNIENIE</span><h3>Następny kontakt</h3></div></div>
    {current && <p className={`sales-due ${overdue ? 'overdue' : ''}`}><strong>{new Date(current.dueAt + 'T12:00:00').toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' })}</strong> — {current.action} <span className="muted small">({current.person})</span></p>}
    {error && <p className="feedback error" role="alert">{error}</p>}
    <div className="sales-quick">{[['Jutro', 1], ['Za 3 dni', 3], ['Za tydzień', 7], ['Za miesiąc', 30]].map(([label, days]) => <button type="button" key={label} className={dueAt === plusDays(Number(days)) ? 'active' : ''} onClick={() => setDueAt(plusDays(Number(days)))}>{label}</button>)}</div>
    <div className="sales-form"><input type="date" aria-label="Data kontaktu" value={dueAt} min={plusDays(-365)} onChange={e => setDueAt(e.target.value)}/><input aria-label="Co zrobić" maxLength={300} value={action} placeholder="Np. zadzwonić z ofertą strony" onChange={e => setAction(e.target.value)}/></div>
    <div className="bulk-actions"><button className="primary" disabled={busy || !dueAt} onClick={() => void save('PUT')}>{current ? 'Zmień przypomnienie' : 'Ustaw przypomnienie'}</button>{current && <button disabled={busy} onClick={() => void save('DELETE')}><Check size={14}/> Zrobione</button>}</div>
  </section>;
}
