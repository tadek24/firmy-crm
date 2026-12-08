"use client";
import { useEffect, useState } from 'react';
import { Check, FileText, Loader2, Printer, RefreshCw, Sparkles, X } from 'lucide-react';
import type { Company } from '@/lib/types';
import type { SiteFacts, SiteReport, SiteReportTask } from '@/lib/site-report';

const level = (score: number) => score >= 70 ? 'ok' : score >= 40 ? 'mid' : 'bad';
const priorityClass = { wysoki: 'warn', 'średni': 'mid', niski: 'ok' } as const;
const range = (low: number, high: number) => low === high ? low.toLocaleString('pl-PL') : `${low.toLocaleString('pl-PL')}–${high.toLocaleString('pl-PL')}`;

function factList(f: SiteFacts): [string, boolean][] {
  return [
    ['Bezpieczne połączenie (HTTPS)', f.https], ['Wersja na telefon', f.viewport], ['Tytuł strony', Boolean(f.title)], ['Opis dla Google (meta)', Boolean(f.description)],
    ['Nagłówek H1', f.h1.length > 0], ['Klikalny telefon', f.tel], ['Klikalny e-mail', f.mail], ['Formularz kontaktowy', f.forms > 0],
    ['Dane strukturalne (Google)', f.structuredData], ['Mapa strony (sitemap)', f.sitemap], ['Linki do social media', f.social.length > 0],
    ['Opisy zdjęć (alt)', f.images === 0 || f.imagesNoAlt / f.images < 0.3], ['Aktualna stopka', !f.year || f.year >= new Date().getFullYear() - 1],
  ];
}

function Report({ report }: { report: SiteReport }) {
  const f = report.facts, t = report.traffic;
  return <div className="report-body">
    <div className="report-head">
      <div className={`report-score ${level(report.score)}`}><strong>{report.score}</strong><span>/100</span></div>
      <div><span className="eyebrow">{report.kind === 'strona' ? 'OCENA STRONY JAKO NARZĘDZIA SPRZEDAŻY' : 'POTENCJAŁ WŁASNEJ STRONY'}</span><p>{report.summary}</p></div>
    </div>
    {f?.speed && <div className="report-speed">{([['Wydajność', f.speed.performance], ['SEO', f.speed.seo], ['Dostępność', f.speed.accessibility], ['Dobre praktyki', f.speed.bestPractices]] as [string, number][]).map(([label, value]) =>
      <div key={label} className={level(value)}><strong>{value}</strong><span>{label}</span></div>)}
      <small>Pomiar Google PageSpeed (telefon){f.speed.lcp ? ` · główna treść ładuje się w ${f.speed.lcp}` : ''}</small></div>}
    {f && <ul className="report-facts">{factList(f).map(([label, ok]) => <li key={label} className={ok ? 'ok' : 'bad'}>{ok ? <Check size={13}/> : <X size={13}/>}{label}</li>)}</ul>}
    {t && <>
      <div className="report-traffic">
        <div><strong>{range(t.visitsLow, t.visitsHigh)}</strong><span>wizyt na stronie / mies.</span></div>
        <div><strong>{range(t.leadsLow, t.leadsHigh)}</strong><span>zapytań od klientów / mies.</span></div>
      </div>
      {t.keywords.length > 0 && <table className="report-keywords"><thead><tr><th>Czego szukają klienci</th><th>Wyszukiwań / mies.</th></tr></thead>
        <tbody>{t.keywords.map(k => <tr key={k.phrase}><td>{k.phrase}</td><td>{k.monthly}</td></tr>)}</tbody></table>}
      <p className="report-note">Szacunek orientacyjny AI, nie dane z Google{t.assumptions.length ? ` — założenia: ${t.assumptions.join('; ')}` : ''}. Dokładne liczby wyszukiwań pokaże bezpłatny Planer słów kluczowych Google Ads.</p>
    </>}
    {report.strengths.length > 0 && <><h4>{report.kind === 'strona' ? 'Mocne strony' : 'Argumenty za stroną'}</h4><ul>{report.strengths.map(s => <li key={s}>{s}</li>)}</ul></>}
    {report.issues.length > 0 && <><h4>{report.kind === 'strona' ? 'Do poprawy' : 'Ryzyka'}</h4>
      {report.issues.map(i => <div key={i.title} className="report-issue"><span className={`pill ${priorityClass[i.priority]}`}>{i.priority}</span><div><strong>{i.title}</strong><p>{i.detail}</p></div></div>)}</>}
    {report.recommendations.length > 0 && <><h4>Co możemy zaproponować</h4>{report.recommendations.map(r => <div key={r.service} className="ai-finding"><strong>{r.service}</strong><p>{r.why}</p></div>)}</>}
    {report.pitch && <p className="report-pitch"><Sparkles size={14}/> {report.pitch}</p>}
    <p className="muted small">Przygotowano: {new Date(report.checkedAt).toLocaleString('pl-PL')} · {report.model}</p>
  </div>;
}

export function SiteReportCard({ company }: { company: Company }) {
  const [task, setTask] = useState<SiteReportTask | null>(null);
  const [configured, setConfigured] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const url = `/api/companies/${encodeURIComponent(company.id)}/site-report`;
  const pending = task?.state === 'queued' || task?.state === 'running';
  useEffect(() => {
    let off = false; let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      try {
        const data = await fetch(url, { cache: 'no-store' }).then(r => r.json());
        if (off) return;
        setTask(data.task); setConfigured(Boolean(data.configured));
        if (data.task?.state === 'queued' || data.task?.state === 'running') timer = setTimeout(load, 4000);
      } catch { /* keep the last state */ }
    };
    void load();
    return () => { off = true; if (timer) clearTimeout(timer); };
  }, [url, version]);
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
  return <section className="site-report">
    <div className="site-report-head no-print">
      <FileText size={18}/>
      <div><strong>{hasSite ? 'Raport strony internetowej' : 'Raport potencjalnego ruchu'}</strong>
        <span className="muted small">{hasSite ? 'Szybkość, SEO, kontakt i treść strony — gotowe do pokazania klientowi.' : 'Ile klientów mogłaby zdobyć firma dzięki własnej stronie.'}</span></div>
      {report && <button type="button" onClick={() => window.print()}><Printer size={14}/> Drukuj / PDF</button>}
    </div>
    {report && <div className="print-only report-print-title"><h2>{company.name}</h2><p>{hasSite ? company.website : `${company.city || ''} · ${company.pkdName || ''}`}</p></div>}
    {error && <p className="feedback error" role="alert">{error}</p>}
    {!configured && <p className="muted small no-print">Raport wymaga skonfigurowanego agenta AI (Ustawienia AI).</p>}
    {pending && <p className="ai-pending no-print" role="status"><Loader2 size={15} className="spin"/> {hasSite ? 'Mierzę stronę (Google PageSpeed) i przygotowuję raport' : 'Szacuję potencjał i przygotowuję raport'}… to potrwa do minuty.</p>}
    {task?.state === 'failed' && <p className="feedback error">{task.error}</p>}
    {report && <Report report={report}/>}
    {!pending && configured && <div className="no-print">
      {report
        ? <button type="button" disabled={busy} onClick={() => void run(true)}><RefreshCw size={14}/> {busy ? 'Uruchamianie…' : 'Wygeneruj ponownie'}</button>
        : <button type="button" className="primary" disabled={busy} onClick={() => void run(false)}><Sparkles size={15}/> {busy ? 'Uruchamianie…' : 'Generuj raport'}</button>}
      <span className="muted small"> Zużywa jedno uruchomienie z dziennego limitu AI.</span>
    </div>}
  </section>;
}
