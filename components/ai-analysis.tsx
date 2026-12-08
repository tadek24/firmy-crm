"use client";
import { useEffect, useState } from 'react';
import { Sparkles, ShieldCheck, TrendingUp } from 'lucide-react';
import type { AiTask } from '@/lib/ai-analysis';
import { startVisiblePolling } from '@/lib/visible-polling';

type Status = { task: AiTask | null; configured: boolean; provider: 'gemini'; dailyLimit: number; used: number };
const checkClass = { 'zgodne': 'ok', 'rozbieżne': 'warn', 'nie sprawdzono': 'none' } as const;
const levelClass = { 'wysoki': 'ok', 'średni': 'mid', 'niski': 'warn', 'brak danych': 'none' } as const;

export function AiAnalysis({ companyId, launchToken = 0 }: { companyId: string; launchToken?: number }) {
  const [data, setData] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [refreshConfirmed, setRefreshConfirmed] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const response = await fetch(`/api/companies/${encodeURIComponent(companyId)}/analysis`, { cache: 'no-store' });
        const status = await response.json();
        if (!response.ok) throw new Error(status.error || 'Nie można odczytać analizy AI.');
        if (!cancelled) { setData(status); setError(''); }
        return status.task?.state === 'queued' || status.task?.state === 'running' ? 5000 : null;
      } catch (error) { if (!cancelled) setError((error as Error).message); return null; }
    }
    const stop = startVisiblePolling(load);
    return () => { cancelled = true; stop(); };
  }, [companyId, launchToken, refreshVersion]);
  async function run(force: boolean) {
    setBusy(true); setError(''); setRefreshConfirmed(false);
    try {
      const response = await fetch(`/api/companies/${encodeURIComponent(companyId)}/analysis`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ force }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Nie udało się uruchomić analizy.');
      setData(current => current ? { ...current, task:result.task, used:current.used + (result.created ? 1 : 0) } : current);
      setRefreshVersion(value => value + 1);
    } catch (error) { setError((error as Error).message); } finally { setBusy(false); }
  }
  const task = data?.task;
  const pending = task?.state === 'queued' || task?.state === 'running';
  const report = task?.state === 'completed' ? task.report : null;
  const limitReached = Boolean(data && data.used >= data.dailyLimit);
  return <section className="ai-analysis">
    <div className="ai-header"><Sparkles size={18}/><div><span className="eyebrow">AGENT AI · GEMINI (DARMOWY PLAN)</span><h3>Weryfikacja i potencjał firmy</h3></div></div>
    <p className="muted small">Agent porównuje dane z rejestru ze stroną firmy, ocenia dopasowanie do naszej oferty i podpowiada pytania do rozmowy. Ocena to dopasowanie, nie zamiar zakupu.</p>
    {error && <p className="feedback error" role="alert">{error}</p>}
    {!data && !error && <p className="muted">Wczytywanie stanu agenta…</p>}
    {data && !data.configured && <p className="feedback">Agent czeka na konfigurację: <code>GEMINI_API_KEY</code> z darmowego projektu Google AI Studio i <code>CRM_GEMINI_FREE_TIER_CONFIRMED=true</code> w Vercel, potem Redeploy. Instrukcja: <a href="/ai-settings">Ustawienia AI</a>.</p>}
    {data?.configured && <p className="muted small">Zespół: {data.used} / {data.dailyLimit} analiz dzisiaj (UTC). <a href="https://aistudio.google.com/" target="_blank" rel="noreferrer">Limity w Google AI Studio ↗</a></p>}
    {pending && <p className="ai-pending" role="status"><span className="spinner" aria-hidden/> {task?.state === 'queued' ? 'Analiza czeka na uruchomienie' : 'Agent sprawdza stronę i rejestr'}… Możesz zamknąć kartę — praca trwa w chmurze.</p>}
    {task?.state === 'failed' && <div className="feedback error ai-task-error"><strong>Ostatnia próba się nie powiodła</strong><p>{task.error}</p></div>}
    {data && !report && <button className="primary" disabled={busy || pending || !data.configured || limitReached} onClick={() => void run(false)}><Sparkles size={15}/>{busy ? 'Uruchamianie…' : task?.state === 'failed' ? 'Spróbuj ponownie' : 'Zweryfikuj firmę z AI'}</button>}
    {report && <>
      {report.potential && <div className={`ai-score ${levelClass[report.potential.level]}`}>
        <div className="ai-score-value"><strong>{report.potential.score}</strong><span>/100</span></div>
        <div><span className="ai-score-label"><TrendingUp size={14}/> Potencjał: {report.potential.level}</span>
          <ul>{report.potential.reasons.map((reason,i) => <li key={i}>{reason}</li>)}</ul>
          <p><strong>Następny krok: </strong>{report.potential.nextStep}</p></div>
      </div>}
      <p className="ai-summary">{report.summary}</p>
      {report.verification && (() => {
        const nothingChecked = report.verification.checks.every(check => check.result === 'nie sprawdzono');
        const noSite = !report.website.url;
        if (nothingChecked) return <>
          <h4><ShieldCheck size={15}/> Weryfikacja danych — <span className="pill mid">{noSite ? 'brak strony WWW' : 'strona niedostępna'}</span></h4>
          <div className="verify-empty">
            <strong>{noSite ? 'Nie było z czym porównać danych' : 'Nie udało się odczytać strony firmy'}</strong>
            <p>{noSite ? 'Agent porównuje dane z rejestru (nazwa, NIP, miasto, branża) z treścią strony internetowej firmy. Ta firma nie podała strony WWW, więc tego kroku nie dało się wykonać.' : 'Strona jest podana w rejestrze, ale nie odpowiedziała lub nie zawiera danych firmy, więc nie dało się porównać z nią danych z rejestru.'}</p>
            <p>Dane z rejestru CEIDG/KRS są oficjalne — możesz z nich korzystać bez obaw.</p>
            {noSite && <p className="verify-tip">To dobra okazja sprzedażowa: firma bez strony to klient na wizytówkę WWW.</p>}
          </div>
        </>;
        return <>
          <h4><ShieldCheck size={15}/> Weryfikacja danych — <span className={`pill ${report.verification.status === 'zgodne' ? 'ok' : report.verification.status === 'rozbieżności' ? 'warn' : 'none'}`}>{report.verification.status}</span></h4>
          <ul className="check-list">{report.verification.checks.map((check,i) => <li key={i}><span className={`pill ${checkClass[check.result]}`}>{check.result}</span><div><strong>{check.item}</strong><p>{check.note}</p></div></li>)}</ul>
        </>;
      })()}
      <p className="muted small">Sprawdzono: {new Date(report.checkedAt).toLocaleString('pl-PL')} · {report.model}{report.provider === 'openai' ? ' · raport archiwalny (wcześniejszy dostawca)' : ''}</p>
      {report.offers && report.offers.length > 0 && <><h4>Priorytety oferty (raport archiwalny)</h4>{report.offers.map((offer,i) => <div className="ai-finding" key={i}><strong>{i+1}. {offer.service}</strong><span className="status-label">Priorytet: {offer.priority}</span><p>{offer.reason}</p><p><strong>Zapytaj: </strong>{offer.question}</p></div>)}</>}
      <h4>Strona internetowa — {report.website.identity}</h4><p>{report.website.evidence}</p>
      {report.website.url && <a href={report.website.url} target="_blank" rel="noreferrer">Sprawdzona strona ↗</a>}
      {report.website.findings.length > 0 && <ul>{report.website.findings.map((item,i) => <li key={i}>{item.statement}</li>)}</ul>}
      <h4>Co możemy zaproponować</h4>
      {report.website.improvements.length ? report.website.improvements.map((item,i) => <div className="ai-finding" key={i}><strong>{item.action}</strong><span className="status-label">{item.basis === 'fakt' ? 'Ustalenie ze strony' : 'Hipoteza do rozmowy'}</span><p>{item.benefit}</p></div>) : <p className="muted">Brak wystarczających danych o stronie.</p>}
      {report.marketplaces.length > 0 && <><h4>Marketplace</h4>
      {report.marketplaces.map((item,i) => <div className="ai-finding" key={i}><strong>{item.channel} / {item.country}</strong><span className="status-label">Potencjał: {item.potential}</span><p>{item.reason}</p><p><strong>Nasza oferta: </strong>{item.offer}</p>{item.requirements.length > 0 && <ul>{item.requirements.map((value,j) => <li key={j}>{value}</li>)}</ul>}</div>)}</>}
      {report.questions.length > 0 && <><h4>Pytania do pierwszej rozmowy</h4><ul>{report.questions.map((value,i) => <li key={i}>{value}</li>)}</ul></>}
      <details><summary>Ograniczenia oceny</summary><ul>{report.limitations.map((value,i) => <li key={i}>{value}</li>)}</ul></details>
      {report.sources.length > 0 && <details><summary>Źródła ({report.sources.length})</summary><ul>{report.sources.map(source => <li key={source.url}><a href={source.url} target="_blank" rel="noreferrer">{source.title}</a></li>)}</ul></details>}
      {!refreshConfirmed ? <button disabled={busy || !data?.configured} onClick={() => setRefreshConfirmed(true)}>Odśwież analizę…</button> : <div className="feedback"><p>Odświeżenie zastąpi zapisany raport i zużyje jedno uruchomienie z darmowego limitu.</p><div className="bulk-actions"><button className="primary" disabled={busy || !data?.configured || limitReached} onClick={() => void run(true)}>Odśwież</button><button onClick={() => setRefreshConfirmed(false)}>Anuluj</button></div></div>}
    </>}
  </section>;
}
