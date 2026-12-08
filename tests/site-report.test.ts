import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { closeTestDatabase } from '../lib/database';
import { upsertRegistry } from '../lib/store';
import { normalizeCeidg } from '../lib/registries';
import { requestAnalysis } from '../lib/ai-analysis';
import { applyVolumes, collectSiteFacts, performSiteReport, readSiteReport, reportBodies, requestSiteReport, siteReportStatus } from '../lib/site-report';
import { keywordVolumes } from '../lib/google-ads';

const gemini = (value: object) => Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(value) }] } }] });
const html = '<html lang="pl"><head><title>Hydraulik Kowalski</title><meta name="viewport" content="width=device-width"><meta name="description" content="Hydraulik w Radomiu"></head><body><h1>Usługi hydrauliczne</h1><a href="tel:+48500100200">Zadzwoń</a><img src="a.jpg"><p>NIP 1234563218 © 2019 Kowalski</p></body></html>';
const site = { summary: 'Strona działa, ale nie zachęca do kontaktu.', score: 140, strengths: ['Klikalny telefon'], pitch: 'Pokażę, ile klientów ucieka.', issues: [{ title: 'Brak formularza', detail: 'Klient nie zostawi zapytania.', priority: 'pilne' }], recommendations: [{ service: 'Modernizacja strony', why: 'Formularz i SEO lokalne' }] };
const potential = { ...site, score: 62, traffic: { keywords: [{ phrase: 'hydraulik radom', monthly: '200–400' }], visitsLow: 300, visitsHigh: 120, leadsLow: 5, leadsHigh: 900, assumptions: ['Miasto ok. 200 tys. mieszkańców'] } };

const lighthouse = { lighthouseResult: { categories: { performance: { score: 0.41 }, seo: { score: 0.9, auditRefs: [{ id: 'meta-description', weight: 1 }] }, accessibility: { score: 0.8, auditRefs: [] }, 'best-practices': { score: 1, auditRefs: [] } },
  audits: { 'largest-contentful-paint': { displayValue: '4,2 s', score: 0.3 }, 'cumulative-layout-shift': { displayValue: '0,01', score: 1 }, 'meta-description': { title: 'Brak opisu meta', score: 0, scoreDisplayMode: 'binary' },
    'render-blocking-resources': { title: 'Usuń zasoby blokujące renderowanie', score: 0.2, displayValue: 'Potencjalne oszczędności: 1,2 s', details: { type: 'opportunity', overallSavingsMs: 1200 } },
    'final-screenshot': { details: { data: 'data:image/jpeg;base64,AAAA' } }, viewport: { score: 1 } } },
  loadingExperience: { overall_category: 'SLOW', metrics: { LARGEST_CONTENTFUL_PAINT_MS: { percentile: 4100, category: 'SLOW' } } } };
const subpage = (title: string, words: number) => `<html><head><title>${title}</title></head><body><h1>${title}</h1><p>${'słowo '.repeat(words)}</p></body></html>`;

test('Site facts: crawler checks sub-pages and PageSpeed runs for phone and desktop', async () => {
  const strategies: string[] = [];
  const fetcher = (async (url: string) => {
    if (url.includes('pagespeedonline')) { strategies.push(new URL(url).searchParams.get('strategy') || ''); return Response.json(lighthouse); }
    if (url.endsWith('/robots.txt')) return new Response('User-agent: *');
    if (url.endsWith('/sitemap.xml')) return new Response('<urlset><url><loc>https://kowalski.example/oferta</loc></url><url><loc>https://kowalski.example/kontakt</loc></url><url><loc>https://kowalski.example/stara</loc></url></urlset>');
    if (url.endsWith('/oferta')) return new Response(subpage('Oferta', 300), { headers: { 'content-type': 'text/html' } });
    if (url.endsWith('/kontakt')) return new Response(subpage('Oferta', 20), { headers: { 'content-type': 'text/html' } });
    if (url.endsWith('/stara')) return new Response('nie ma', { status: 404, headers: { 'content-type': 'text/html' } });
    return new Response(html.replace('</body>', '<a href="/oferta">Oferta</a><a href="https://facebook.com/x">FB</a><a href="/cennik.pdf">PDF</a></body>'), { headers: { 'content-type': 'text/html' } });
  }) as typeof fetch;
  const result = await collectSiteFacts('kowalski.example', '1234563218', fetcher);
  assert.ok(result);
  const f = result.facts;
  assert.equal(f.title, 'Hydraulik Kowalski'); assert.equal(f.description, 'Hydraulik w Radomiu'); assert.deepEqual(f.h1, ['Usługi hydrauliczne']);
  assert.equal(f.tel, true); assert.equal(f.mail, false); assert.equal(f.forms, 0); assert.equal(f.imagesNoAlt, 1); assert.equal(f.viewport, true);
  assert.equal(f.robots, true); assert.equal(f.sitemap, true); assert.equal(f.mentionsNip, true); assert.equal(f.year, 2019); assert.equal(f.https, true);
  assert.deepEqual(strategies.sort(), ['DESKTOP', 'MOBILE']);
  assert.equal(f.psi?.length, 2); assert.equal(f.speed?.performance, 41); assert.equal(f.speed?.lcp, '4,2 s');
  const mobile = f.psi?.find(r => r.strategy === 'mobile');
  assert.equal(mobile?.opportunities[0].title, 'Usuń zasoby blokujące renderowanie'); assert.deepEqual(mobile?.failed, [{ category: 'SEO', title: 'Brak opisu meta' }]);
  assert.equal(mobile?.field?.category, 'słaby'); assert.ok(mobile?.screenshot); assert.equal(f.psi?.find(r => r.strategy === 'desktop')?.screenshot, undefined);
  const crawl = f.crawl!;
  assert.equal(crawl.pages.length, 4); assert.equal(crawl.broken, 1); assert.equal(crawl.duplicateTitles, 2); assert.ok(crawl.thin >= 1);
  assert.ok(!crawl.pages.some(p => p.url.includes('facebook') || p.url.endsWith('.pdf')));
  assert.ok(result.text.includes('PODSTRONY') && result.text.includes('/oferta'));
  const ai = JSON.parse(String((reportBodies({ name: 'X', nip: '1', city: 'Radom', pkdMain: '', pkdName: '', source: 'CEIDG', website: 'kowalski.example' } as never, result)[0] as { contents: { parts: { text: string }[] }[] }).contents[0].parts[0].text));
  assert.equal(ai.facts.psi[0].screenshot, undefined);
  assert.equal(await collectSiteFacts('http://192.168.0.1', '', fetcher), null);
});

test('PageSpeed without an API key reports a clear reason instead of failing the report', async () => {
  process.env.CRM_PSI_RETRY_MS = '0';
  const fetcher = (async (url: string) => url.includes('pagespeedonline') ? new Response('', { status: 429 }) : url.endsWith('.xml') || url.endsWith('.txt') ? new Response('', { status: 404 }) : new Response(html, { headers: { 'content-type': 'text/html' } })) as typeof fetch;
  const result = await collectSiteFacts('kowalski.example', '', fetcher);
  assert.equal(result?.facts.psi?.length, 0); assert.match(result?.facts.psiError || '', /PAGESPEED_API_KEY/);
});

test('Google Ads volumes replace AI guesses when configured', async () => {
  const keys = { GOOGLE_ADS_DEVELOPER_TOKEN: 'd', GOOGLE_ADS_CLIENT_ID: 'c', GOOGLE_ADS_CLIENT_SECRET: 's', GOOGLE_ADS_REFRESH_TOKEN: 'r', GOOGLE_ADS_CUSTOMER_ID: '123-456-7890' };
  Object.assign(process.env, keys);
  try {
    let body = '';
    const fetcher = (async (url: string, options?: RequestInit) => {
      if (url.includes('oauth2')) return Response.json({ access_token: 'tok' });
      body = String(options?.body); assert.ok(url.includes('/customers/1234567890:generateKeywordIdeas'));
      return Response.json({ results: [{ text: 'hydraulik radom', keywordIdeaMetrics: { avgMonthlySearches: '880', competition: 'MEDIUM' } }, { text: 'pogotowie hydrauliczne radom', keywordIdeaMetrics: { avgMonthlySearches: '320' } }] });
    }) as typeof fetch;
    const volumes = await keywordVolumes(['Hydraulik Radom', 'hydraulik radom'], fetcher);
    assert.deepEqual(JSON.parse(body).keywordSeed.keywords, ['hydraulik radom']);
    const traffic = applyVolumes({ keywords: [{ phrase: 'hydraulik radom', monthly: '50–100' }, { phrase: 'udrażnianie rur radom', monthly: '10' }], visitsLow: 1, visitsHigh: 2, leadsLow: 0, leadsHigh: 0, assumptions: [] }, volumes);
    assert.equal(traffic.source, 'google-ads'); assert.equal(traffic.keywords[0].phrase, 'hydraulik radom'); assert.equal(traffic.keywords[0].monthly, '880');
    assert.ok(traffic.keywords.some(k => k.phrase === 'pogotowie hydrauliczne radom')); assert.equal(traffic.keywords.at(-1)?.monthly, '< 10');
    assert.equal(traffic.visitsHigh, Math.round(1200 * 0.25)); assert.ok(traffic.leadsHigh <= traffic.visitsHigh);
  } finally { for (const key of Object.keys(keys)) delete process.env[key]; }
});

test('AI report values are clamped and traffic stays a consistent estimate', () => {
  const report = readSiteReport(JSON.parse(JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(potential) }] } }] })), 'potencjał');
  assert.equal(report.issues[0].priority, 'średni');
  assert.deepEqual([report.traffic?.visitsLow, report.traffic?.visitsHigh], [120, 300]);
  assert.ok((report.traffic?.leadsHigh || 0) <= (report.traffic?.visitsHigh || 0));
  assert.equal(readSiteReport({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(site) }] } }] }, 'strona').score, 100);
  assert.throws(() => readSiteReport({ candidates: [{ finishReason: 'MAX_TOKENS' }] }, 'strona'));
});

test('Generate report: website audit with a site, traffic potential without one, shared AI limit', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'crm-report-'));
  process.env.CRM_TEST_DB_PATH = path.join(directory, 'test.sqlite');
  Object.assign(process.env, { CRM_AI_ENABLED: 'true', GEMINI_API_KEY: 'test-key', CRM_GEMINI_FREE_TIER_CONFIRMED: 'true', GEMINI_RETRY_DELAY_MS: '0', CRM_PSI_RETRY_MS: '0' });
  const originalFetch = globalThis.fetch, originalNow = Date.now; const prompts: string[] = [];
  try {
    const [withSite, noSite] = await upsertRegistry([normalizeCeidg({ id: 'r1', nazwa: 'Kowalski', status: 'AKTYWNY', www: 'kowalski.example' }), normalizeCeidg({ id: 'r2', nazwa: 'Nowak', status: 'AKTYWNY' })], 'CEIDG');
    globalThis.fetch = (async (url: string, options?: RequestInit) => {
      if (url.includes('generativelanguage')) { const body = String(options?.body); prompts.push(body); return gemini(body.includes('NIE ma strony') ? potential : site); }
      if (url.includes('pagespeedonline')) return new Response('', { status: 429 });
      return new Response(html, { headers: { 'content-type': 'text/html' } });
    }) as typeof fetch;
    const first = await requestSiteReport(withSite.id);
    assert.equal(first.created, true);
    await assert.rejects(requestAnalysis(withSite.id), /12 sekund/); // one shared limit for all AI features
    await performSiteReport(withSite.id, first.task.taskId);
    const done = await siteReportStatus(withSite.id);
    assert.equal(done?.state, 'completed', done?.error); assert.equal(done?.report?.kind, 'strona');
    assert.equal(done?.report?.facts?.title, 'Hydraulik Kowalski'); assert.equal(done?.report?.facts?.speed, undefined); assert.ok(done?.report?.facts?.psiError);
    assert.ok(JSON.parse(prompts[0]).generationConfig.thinkingConfig); assert.equal(done?.stage, undefined);
    assert.ok(prompts[0].includes('Hydraulik Kowalski') && !prompts[0].includes('NIE ma strony'));
    assert.equal((await requestSiteReport(withSite.id)).created, false);

    Date.now = () => originalNow() + 60000;
    const second = await requestSiteReport(noSite.id);
    await performSiteReport(noSite.id, second.task.taskId);
    const estimate = await siteReportStatus(noSite.id);
    assert.equal(estimate?.report?.kind, 'potencjał'); assert.equal(estimate?.report?.facts, undefined);
    assert.equal(estimate?.report?.traffic?.keywords[0].phrase, 'hydraulik radom');
    assert.ok(!prompts[1].includes('"phone"') && !prompts[1].includes('"email"'));
  } finally {
    globalThis.fetch = originalFetch; Date.now = originalNow; await closeTestDatabase(); delete process.env.CRM_TEST_DB_PATH;
    rmSync(directory, { recursive: true, force: true });
  }
});
