import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { closeTestDatabase } from '../lib/database';
import { upsertRegistry } from '../lib/store';
import { normalizeCeidg } from '../lib/registries';
import { requestAnalysis } from '../lib/ai-analysis';
import { collectSiteFacts, performSiteReport, readSiteReport, requestSiteReport, siteReportStatus } from '../lib/site-report';

const gemini = (value: object) => Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(value) }] } }] });
const html = '<html lang="pl"><head><title>Hydraulik Kowalski</title><meta name="viewport" content="width=device-width"><meta name="description" content="Hydraulik w Radomiu"></head><body><h1>Usługi hydrauliczne</h1><a href="tel:+48500100200">Zadzwoń</a><img src="a.jpg"><p>NIP 1234563218 © 2019 Kowalski</p></body></html>';
const site = { summary: 'Strona działa, ale nie zachęca do kontaktu.', score: 140, strengths: ['Klikalny telefon'], pitch: 'Pokażę, ile klientów ucieka.', issues: [{ title: 'Brak formularza', detail: 'Klient nie zostawi zapytania.', priority: 'pilne' }], recommendations: [{ service: 'Modernizacja strony', why: 'Formularz i SEO lokalne' }] };
const potential = { ...site, score: 62, traffic: { keywords: [{ phrase: 'hydraulik radom', monthly: '200–400' }], visitsLow: 300, visitsHigh: 120, leadsLow: 5, leadsHigh: 900, assumptions: ['Miasto ok. 200 tys. mieszkańców'] } };

test('Site facts are measured by the CRM, not invented by the AI', async () => {
  const fetcher = (async (url: string) => {
    if (url.includes('pagespeedonline')) return Response.json({ lighthouseResult: { categories: { performance: { score: 0.41 }, seo: { score: 0.9 }, accessibility: { score: 0.8 }, 'best-practices': { score: 1 } }, audits: { 'largest-contentful-paint': { displayValue: '4,2 s' } } } });
    if (url.endsWith('/robots.txt')) return new Response('User-agent: *');
    if (url.endsWith('/sitemap.xml')) return new Response('', { status: 404 });
    return new Response(html, { headers: { 'content-type': 'text/html' } });
  }) as typeof fetch;
  const result = await collectSiteFacts('kowalski.example', '1234563218', fetcher);
  assert.ok(result);
  const f = result.facts;
  assert.equal(f.title, 'Hydraulik Kowalski'); assert.equal(f.description, 'Hydraulik w Radomiu'); assert.deepEqual(f.h1, ['Usługi hydrauliczne']);
  assert.equal(f.tel, true); assert.equal(f.mail, false); assert.equal(f.forms, 0); assert.equal(f.imagesNoAlt, 1); assert.equal(f.viewport, true);
  assert.equal(f.robots, true); assert.equal(f.sitemap, false); assert.equal(f.mentionsNip, true); assert.equal(f.year, 2019); assert.equal(f.https, true);
  assert.deepEqual(f.speed, { performance: 41, seo: 90, accessibility: 80, bestPractices: 100, lcp: '4,2 s', cls: '' });
  assert.equal(await collectSiteFacts('http://192.168.0.1', '', fetcher), null);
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
  Object.assign(process.env, { CRM_AI_ENABLED: 'true', GEMINI_API_KEY: 'test-key', CRM_GEMINI_FREE_TIER_CONFIRMED: 'true', GEMINI_RETRY_DELAY_MS: '0' });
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
    assert.equal(done?.report?.facts?.title, 'Hydraulik Kowalski'); assert.equal(done?.report?.facts?.speed, undefined);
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
