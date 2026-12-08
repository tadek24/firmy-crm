import { Check, ExternalLink, Gauge, Globe2, Monitor, Smartphone, Sparkles, X } from 'lucide-react';
import type { Company } from '@/lib/types';
import type { PsiRun, SiteFacts, SiteReport } from '@/lib/site-report';

// One report layout for the CRM preview and for the A4 print / PDF page.
const level = (score: number) => score >= 90 ? 'ok' : score >= 50 ? 'mid' : 'bad';
const salesLevel = (score: number) => score >= 70 ? 'ok' : score >= 40 ? 'mid' : 'bad';
const priorityClass = { wysoki: 'bad', 'średni': 'mid', niski: 'ok' } as const;
const range = (low: number, high: number) => low === high ? low.toLocaleString('pl-PL') : `${low.toLocaleString('pl-PL')}–${high.toLocaleString('pl-PL')}`;
const path = (url: string) => { try { const u = new URL(url); return u.pathname === '/' ? u.hostname : decodeURI(u.pathname); } catch { return url; } };

function factList(f: SiteFacts): [string, boolean][] {
  return [
    ['Bezpieczne połączenie (HTTPS)', f.https], ['Wersja na telefon', f.viewport], ['Tytuł strony', Boolean(f.title)], ['Opis dla Google (meta)', Boolean(f.description)],
    ['Nagłówek H1', f.h1.length > 0], ['Klikalny telefon', f.tel], ['Klikalny e-mail', f.mail], ['Formularz kontaktowy', f.forms > 0],
    ['Dane strukturalne (Google)', f.structuredData], ['Mapa strony (sitemap)', f.sitemap], ['Linki do social media', f.social.length > 0],
    ['Opisy zdjęć (alt)', f.images === 0 || f.imagesNoAlt / f.images < 0.3], ['Aktualna stopka', !f.year || f.year >= new Date().getFullYear() - 1],
  ];
}
function Ring({ value, size = 'md', tone }: { value: number; size?: 'sm' | 'md' | 'lg'; tone?: string }) {
  return <div className={`rd-ring rd-ring-${size} ${tone || level(value)}`} style={{ ['--value' as string]: value }}><strong>{value}</strong></div>;
}
function PsiBlock({ run }: { run: PsiRun }) {
  const Icon = run.strategy === 'mobile' ? Smartphone : Monitor;
  return <div className="rd-psi">
    <h4><Icon size={15}/> {run.strategy === 'mobile' ? 'Telefon' : 'Komputer'}</h4>
    <div className="rd-psi-scores">{([['Wydajność', run.scores.performance], ['Dostępność', run.scores.accessibility], ['Dobre praktyki', run.scores.bestPractices], ['SEO', run.scores.seo]] as [string, number][]).map(([label, value]) =>
      <div key={label}><Ring value={value} size="sm"/><span>{label}</span></div>)}</div>
    <table className="rd-table rd-metrics"><tbody>{run.metrics.map(m => <tr key={m.label}><td>{m.label}</td><td className={m.score === null ? '' : level(Math.round(m.score * 100))}>{m.value}</td></tr>)}</tbody></table>
    {run.field && <p className="rd-field"><strong>Dane prawdziwych użytkowników (Chrome):</strong> {run.field.metrics.map(m => `${m.label} ${m.value}${m.category ? ` (${m.category})` : ''}`).join(' · ')}</p>}
  </div>;
}

export function ReportDocument({ company, report, compact = false }: { company: Pick<Company, 'name' | 'city' | 'website' | 'pkdName'>; report: SiteReport; compact?: boolean }) {
  const f = report.facts, t = report.traffic, crawl = f?.crawl;
  const psi = f?.psi || [];
  const mobile = psi.find(r => r.strategy === 'mobile');
  const opportunities = [...new Map(psi.flatMap(r => r.opportunities).map(o => [o.title, o])).values()].slice(0, 6);
  const failed = [...new Map(psi.flatMap(r => r.failed).map(a => [a.title, a])).values()].slice(0, 10);
  const problemPages = crawl?.pages.filter(p => p.status === 0 || p.status >= 400 || !p.title || !p.description || p.words < 150 || p.h1 === 0) || [];
  return <article className={`rd ${compact ? 'rd-compact' : ''}`}>
    <header className="rd-cover">
      <div>
        <span className="rd-kicker">{report.kind === 'strona' ? 'Audyt strony internetowej' : 'Raport potencjału w internecie'}</span>
        <h1>{company.name}</h1>
        <p>{report.kind === 'strona' && f ? f.url : [company.city, company.pkdName].filter(Boolean).join(' · ')}</p>
      </div>
      <div className="rd-date">{new Date(report.checkedAt).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' })}</div>
    </header>

    <section className="rd-section rd-summary">
      <Ring value={report.score} size="lg" tone={salesLevel(report.score)}/>
      <div><h2>{report.kind === 'strona' ? 'Ocena strony jako narzędzia sprzedaży' : 'Potencjał własnej strony'}</h2><p>{report.summary}</p></div>
    </section>

    {report.kind === 'strona' && f && <>
      <section className="rd-section">
        <h3><Gauge size={17}/> Google PageSpeed Insights</h3>
        {psi.length ? <div className="rd-psi-grid">{psi.map(run => <PsiBlock key={run.strategy} run={run}/>)}</div>
          : <p className="rd-note">{f.psiError || 'Pomiar Google PageSpeed nie był dostępny.'}</p>}
        {mobile?.screenshot && <figure className="rd-shot">
          {/* eslint-disable-next-line @next/next/no-img-element -- inline data URI from PageSpeed */}
          <img src={mobile.screenshot} alt="Strona na telefonie (zrzut z Google PageSpeed)"/><figcaption>Tak strona wygląda na telefonie</figcaption></figure>}
        {opportunities.length > 0 && <><h4>Co najbardziej spowalnia stronę</h4><table className="rd-table"><tbody>{opportunities.map(o => <tr key={o.title}><td>{o.title}</td><td className="rd-num">{o.saving}</td></tr>)}</tbody></table></>}
        {failed.length > 0 && <><h4>Nieudane testy Google</h4><ul className="rd-list rd-fails">{failed.map(a => <li key={a.title}><X size={13}/> <span>{a.title}</span> <em>{a.category}</em></li>)}</ul></>}
        <p className="rd-note">Pełny, interaktywny raport: <a href={`https://pagespeed.web.dev/analysis?url=${encodeURIComponent(f.url)}`} target="_blank" rel="noreferrer">pagespeed.web.dev <ExternalLink size={11}/></a></p>
      </section>

      <section className="rd-section">
        <h3><Check size={17}/> Podstawy strony głównej</h3>
        <ul className="rd-checks">{factList(f).map(([label, ok]) => <li key={label} className={ok ? 'ok' : 'bad'}>{ok ? <Check size={13}/> : <X size={13}/>}{label}</li>)}</ul>
      </section>

      {crawl && <section className="rd-section">
        <h3><Globe2 size={17}/> Sprawdzone podstrony ({crawl.pages.length}{crawl.found > crawl.pages.length ? ` z ${crawl.found}` : ''})</h3>
        {crawl.jsRendered && <p className="rd-note">Treść strony ładuje się dopiero przez JavaScript — wyszukiwarki i proste roboty widzą niewiele tekstu.</p>}
        <div className="rd-stats">{([['Błędy (404/500)', crawl.broken], ['Bez tytułu', crawl.missingTitle], ['Bez opisu Google', crawl.missingDescription], ['Powielone tytuły', crawl.duplicateTitles], ['Mało treści', crawl.thin], ['Bez nagłówka H1', crawl.noH1], ['Wolne (> 2,5 s)', crawl.slow]] as [string, number][]).map(([label, value]) =>
          <div key={label} className={value ? 'bad' : 'ok'}><strong>{value}</strong><span>{label}</span></div>)}</div>
        {(compact ? problemPages.slice(0, 8) : crawl.pages).length > 0 && <table className="rd-table rd-pages">
          <thead><tr><th>Podstrona</th><th>Status</th><th>Tytuł</th><th>Opis</th><th className="rd-num">Słowa</th></tr></thead>
          <tbody>{(compact ? problemPages.slice(0, 8) : crawl.pages).map(p => <tr key={p.url}>
            <td className="rd-url">{path(p.url)}</td><td className={p.status === 0 || p.status >= 400 ? 'bad' : ''}>{p.status || 'brak'}</td>
            <td className={p.title ? '' : 'bad'}>{p.title || 'brak'}</td><td className={p.description ? 'ok' : 'bad'}>{p.description ? 'tak' : 'brak'}</td><td className={`rd-num ${p.words < 150 ? 'bad' : ''}`}>{p.words}</td>
          </tr>)}</tbody></table>}
      </section>}
    </>}

    {t && <section className="rd-section">
      <h3>Ilu klientów może przyciągnąć strona</h3>
      <div className="rd-traffic">
        <div><strong>{range(t.visitsLow, t.visitsHigh)}</strong><span>wizyt na stronie miesięcznie</span></div>
        <div><strong>{range(t.leadsLow, t.leadsHigh)}</strong><span>zapytań od klientów miesięcznie</span></div>
      </div>
      {t.keywords.length > 0 && <table className="rd-table"><thead><tr><th>Czego szukają klienci w Google</th><th className="rd-num">Wyszukiwań / mies.</th></tr></thead>
        <tbody>{t.keywords.map(k => <tr key={k.phrase}><td>{k.phrase}</td><td className="rd-num">{k.monthly}</td></tr>)}</tbody></table>}
      <p className="rd-note">{t.source === 'google-ads' ? 'Liczby wyszukiwań: Google Ads (Planer słów kluczowych).' : 'Szacunek orientacyjny AI, nie dane z Google.'}{t.assumptions.length ? ` Założenia: ${t.assumptions.join(' ')}` : ''}</p>
    </section>}

    {report.strengths.length > 0 && <section className="rd-section"><h3>{report.kind === 'strona' ? 'Mocne strony' : 'Argumenty za stroną'}</h3><ul className="rd-list">{report.strengths.map(s => <li key={s}><Check size={13}/> <span>{s}</span></li>)}</ul></section>}
    {report.issues.length > 0 && <section className="rd-section"><h3>{report.kind === 'strona' ? 'Co warto poprawić' : 'Ryzyka'}</h3>
      {report.issues.map(i => <div key={i.title} className="rd-issue"><span className={`rd-pill ${priorityClass[i.priority]}`}>{i.priority}</span><div><strong>{i.title}</strong><p>{i.detail}</p></div></div>)}</section>}
    {report.recommendations.length > 0 && <section className="rd-section"><h3>Proponowane rozwiązania</h3><div className="rd-recs">
      {report.recommendations.map(r => <div key={r.service}><strong>{r.service}</strong><p>{r.why}</p></div>)}</div></section>}
    {compact && report.pitch && <p className="rd-pitch"><Sparkles size={14}/> {report.pitch}</p>}
    <footer className="rd-footer">Raport przygotowano {new Date(report.checkedAt).toLocaleString('pl-PL')}{compact ? ` · ${report.model}${report.seconds ? ` · ${report.seconds} s` : ''}` : ''}. Pomiary techniczne: Google PageSpeed Insights i analiza podstron; wnioski i szacunki opracowane z pomocą AI.</footer>
  </article>;
}
