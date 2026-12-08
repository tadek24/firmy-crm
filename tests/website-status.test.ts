import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { closeTestDatabase } from '../lib/database';
import { companyPage, upsertRegistry } from '../lib/store';
import { normalizeCeidg } from '../lib/registries';
import { getFollowUp, runQuickChecks, salesBoard, setFollowUp } from '../lib/sales-tools';
import type { CurrentUser } from '../lib/team';

test('Company list shows website status and filters companies without a website', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'crm-web-'));
  process.env.CRM_TEST_DB_PATH = path.join(directory, 'test.sqlite');
  const originalFetch = globalThis.fetch; const called: string[] = [];
  try {
    const [withSite, noSite] = await upsertRegistry([normalizeCeidg({ id: 'w1', nazwa: 'Firma ze stroną', status: 'AKTYWNY', www: 'firma.example' }), normalizeCeidg({ id: 'w2', nazwa: 'Firma bez strony', status: 'AKTYWNY' })], 'CEIDG');
    let page = await companyPage('', 'Wszystkie', 'Wszystkie', 0, 'all');
    assert.equal(page.companies.find(c => c.id === withSite.id)?.webState, undefined);

    // Website-only check never touches the VAT white list limit.
    globalThis.fetch = (async (url: string) => { called.push(String(url)); return new Response('<html><title>Firma</title></html>', { headers: { 'content-type': 'text/html' } }); }) as typeof fetch;
    const checks = await runQuickChecks(withSite.id, true);
    assert.equal(checks.website.state, 'działa', JSON.stringify(checks)); assert.equal(checks.vat, undefined);
    assert.ok(called.every(url => !url.includes('mf.gov.pl')));

    page = await companyPage('', 'Wszystkie', 'Wszystkie', 0, 'all');
    assert.equal(page.companies.find(c => c.id === withSite.id)?.webState, 'działa');
    const without = await companyPage('', 'Wszystkie', 'Wszystkie', 0, 'nowebsite');
    assert.deepEqual(without.companies.map(c => c.id), [noSite.id]);
    assert.deepEqual((await companyPage('', 'Wszystkie', 'Wszystkie', 0, 'all', 'all', '', '', 'fit', '', 'yes')).companies.map(c => c.id), [withSite.id]);
    assert.deepEqual((await companyPage('', 'Wszystkie', 'Wszystkie', 0, 'all', 'all', '', '', 'fit', '', 'no')).companies.map(c => c.id), [noSite.id]);

    // Postgres lowercases column names; reminder dates must come back under their camelCase names.
    const admin: CurrentUser = { id: 'a', login: 'admin', name: 'Admin', role: 'admin', active: true, personId: '', revision: '1', person: 'Basia' };
    const day = new Date().toISOString().slice(0, 10);
    await setFollowUp(noSite.id, { dueAt: day, action: 'Zaproponować stronę' }, admin);
    assert.equal((await getFollowUp(noSite.id))?.dueAt, day);
    assert.equal((await salesBoard(admin, false)).agenda[0].dueAt, day);
  } finally {
    globalThis.fetch = originalFetch; await closeTestDatabase(); delete process.env.CRM_TEST_DB_PATH;
    rmSync(directory, { recursive: true, force: true });
  }
});
