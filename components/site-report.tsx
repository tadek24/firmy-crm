"use client";
import { useEffect, useState } from 'react';
import { FileText, Loader2, Printer, RefreshCw, Sparkles } from 'lucide-react';
import type { Company } from '@/lib/types';
import type { SiteReportTask } from '@/lib/site-report';
import { ReportDocument } from './report-document';

export function SiteReportCard({ company }: { company: Company }) {
  const [task, setTask] = useState<SiteReportTask | null>(null);
  const [configured, setConfigured] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const url = `/api/companies/${encodeURIComponent(company.id)}/site-report`;
  const pending = task?.state === 'queued' || task?.state === 'running';
  useEffect(() => {
    let off = false; let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      try {
        const data = await fetch(url, { cache: 'no-store' }).then(r => r.json());
        if (off) return;
        setTask(data.task); setConfigured(Boolean(data.configured));
        if (data.task?.state === 'queued' || data.task?.state === 'running') timer = setTimeout(load, 3000);
      } catch { /* keep the last state */ }
    };
    void load();
    return () => { off = true; if (timer) clearTimeout(timer); };
  }, [url, version]);
  useEffect(() => { if (!pending) return; const tick = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(tick); }, [pending]);
  async function run(force: boolean) {
    setBusy(true); setError('');
    try {
      const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ force }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Nie udało się uruchomić raportu.');
      setTask(data.task); setVersion(v => v + 1);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  const hasSite = Boolean(company.website?.trim());
  const report = task?.state === 'completed' ? task.report : undefined;
  const elapsed = task?.startedAt ? Math.max(0, Math.round((now - Date.parse(task.startedAt)) / 1000)) : 0;
  return <section className="site-report">
    <div className="site-report-head">
      <FileText size={18}/>
      <div><strong>{hasSite ? 'Raport strony internetowej' : 'Raport potencjalnego ruchu'}</strong>
        <span className="muted small">{hasSite ? 'Strona główna i podstrony, Google PageSpeed (telefon i komputer), SEO i kontakt.' : 'Ile klientów mogłaby zdobyć firma dzięki własnej stronie.'}</span></div>
      {report && <a className="button-link" href={`/raport/${encodeURIComponent(company.id)}`} target="_blank" rel="noreferrer"><Printer size={14}/> Raport / PDF</a>}
    </div>
    {error && <p className="feedback error" role="alert">{error}</p>}
    {!configured && <p className="muted small">Raport wymaga skonfigurowanego agenta AI (Ustawienia AI).</p>}
    {pending && <p className="ai-pending" role="status"><Loader2 size={15} className="spin"/> {task?.stage || 'Przygotowuję raport'}… {elapsed > 0 ? `${elapsed} s` : ''} <span className="muted small">(zwykle 40–90 s)</span></p>}
    {task?.state === 'failed' && <p className="feedback error">{task.error}</p>}
    {report && <details className="site-report-preview"><summary>Podgląd raportu · ocena {report.score}/100</summary><ReportDocument company={company} report={report} compact/></details>}
    {!pending && configured && <div className="site-report-actions">
      {report
        ? <button type="button" disabled={busy} onClick={() => void run(true)}><RefreshCw size={14}/> {busy ? 'Uruchamianie…' : 'Wygeneruj ponownie'}</button>
        : <button type="button" className="primary" disabled={busy} onClick={() => void run(false)}><Sparkles size={15}/> {busy ? 'Uruchamianie…' : 'Generuj raport'}</button>}
      <span className="muted small">Zużywa jedno uruchomienie z dziennego limitu AI.</span>
    </div>}
  </section>;
}
