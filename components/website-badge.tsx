"use client";
import { useEffect, useState } from 'react';
import { ArrowUpRight, Globe, Lightbulb, Loader2, ShieldCheck, Smartphone, Timer, TriangleAlert } from 'lucide-react';
import type { Company } from '@/lib/types';
import type { QuickChecks, WebsiteResult } from '@/lib/sales-tools';

type WebState = WebsiteResult['state'] | undefined;
export const domainOf = (website?: string) => {
  if (!website) return '';
  try { return new URL(/^https?:\/\//i.test(website) ? website : `https://${website}`).hostname.replace(/^www\./, ''); }
  catch { return website.replace(/^https?:\/\//i, '').replace(/^www\./, '').split('/')[0]; }
};
const hrefOf = (website: string) => /^https?:\/\//i.test(website) ? website : `https://${website}`;

// Compact pill for the company list: no site / site works / site down / site not checked yet.
export function WebsiteBadge({ website, state }: { website?: string; state?: WebState }) {
  if (!website?.trim()) return <span className="web-badge none" title="Rejestr nie podaje strony WWW — dobra okazja, żeby zaproponować stronę"><span className="web-dot"/>Brak strony WWW</span>;
  const kind = state === 'działa' ? 'ok' : state === 'błąd' ? 'down' : 'has';
  const label = kind === 'ok' ? 'Strona działa' : kind === 'down' ? 'Strona nie działa' : 'Ma stronę';
  return <a className={`web-badge ${kind}`} href={hrefOf(website)} target="_blank" rel="noreferrer" title={`${label}: ${website}`}>
    <span className="web-dot"/><span className="web-badge-label">{label}</span><span className="web-badge-domain">{domainOf(website)}</span><ArrowUpRight size={12}/>
  </a>;
}

// Large card at the top of the company details. Checks the site automatically (free, no AI) the first time the card is opened.
export function WebsiteStatus({ company }: { company: Company }) {
  const [site, setSite] = useState<WebsiteResult | null>(null);
  const [loading, setLoading] = useState(Boolean(company.website));
  const base = `/api/companies/${encodeURIComponent(company.id)}/checks`;
  useEffect(() => {
    if (!company.website) return;
    let off = false;
    const read = async () => {
      const current = await fetch(base, { cache: 'no-store' }).then(r => r.ok ? r.json() : { checks: null }) as { checks: QuickChecks | null };
      if (current.checks?.website) return current.checks.website;
      const response = await fetch(base, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ only: 'website' }) });
      if (!response.ok) return null;
      window.dispatchEvent(new Event('crm:checks'));
      return ((await response.json()) as { checks: QuickChecks }).checks.website;
    };
    const load = () => read().then(result => { if (!off) setSite(result); }).catch(() => undefined).finally(() => { if (!off) setLoading(false); });
    void load();
    const refresh = () => void load();
    window.addEventListener('crm:checks', refresh);
    return () => { off = true; window.removeEventListener('crm:checks', refresh); };
  }, [base, company.website]);

  if (!company.website?.trim()) return <section className="web-hero none">
    <div className="web-hero-icon"><Globe size={22}/></div>
    <div className="web-hero-body">
      <span className="web-hero-kicker">STRONA INTERNETOWA</span>
      <strong>Firma nie ma strony WWW</strong>
      <p>Rejestr nie podaje adresu strony. Klienci szukający tej firmy w Google nie znajdą jej oferty.</p>
      <p className="web-hero-tip"><Lightbulb size={14}/> Zaproponuj wizytówkę WWW z formularzem kontaktowym i wizytówką Google.</p>
    </div>
  </section>;

  const kind = loading ? 'checking' : site?.state === 'działa' ? 'ok' : site?.state === 'błąd' ? 'down' : 'has';
  const title = kind === 'checking' ? 'Sprawdzam stronę…' : kind === 'ok' ? 'Strona działa' : kind === 'down' ? 'Strona nie działa' : 'Firma ma stronę WWW';
  const weak = site?.state === 'działa' ? [!site.https && 'brak HTTPS', !site.mobile && 'brak wersji na telefon', (site.responseMs || 0) > 3000 && 'wolne ładowanie'].filter(Boolean) as string[] : [];
  return <section className={`web-hero ${kind}`}>
    <div className="web-hero-icon">{kind === 'checking' ? <Loader2 size={22} className="spin"/> : kind === 'down' ? <TriangleAlert size={22}/> : <Globe size={22}/>}</div>
    <div className="web-hero-body">
      <span className="web-hero-kicker">STRONA INTERNETOWA</span>
      <strong>{title}</strong>
      <a className="web-hero-link" href={hrefOf(site?.url || company.website)} target="_blank" rel="noreferrer">{site?.title ? `${site.title} · ` : ''}{domainOf(site?.url || company.website)} <ArrowUpRight size={13}/></a>
      {site?.state === 'działa' && <div className="web-hero-facts">
        <span className={site.https ? 'good' : 'bad'}><ShieldCheck size={13}/>{site.https ? 'HTTPS' : 'Bez HTTPS'}</span>
        <span className={site.mobile ? 'good' : 'bad'}><Smartphone size={13}/>{site.mobile ? 'Wersja mobilna' : 'Brak wersji mobilnej'}</span>
        {site.responseMs !== undefined && <span className={site.responseMs > 3000 ? 'bad' : 'good'}><Timer size={13}/>{(site.responseMs / 1000).toFixed(1)} s</span>}
      </div>}
      {kind === 'down' && <p>{site?.note || 'Strona nie odpowiada.'}</p>}
      {kind === 'down' && <p className="web-hero-tip"><Lightbulb size={14}/> Strona firmy nie działa — klienci trafiają w próżnię. Zaproponuj odnowienie lub nową stronę.</p>}
      {weak.length > 0 && <p className="web-hero-tip"><Lightbulb size={14}/> Do poprawy: {weak.join(', ')}.</p>}
    </div>
  </section>;
}
