import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { closeTestDatabase } from '../lib/database';
import { upsertRegistry, updateCrm } from '../lib/store';
import { normalizeCeidg } from '../lib/registries';
import { clearFollowUp, exportCsv, getFollowUp, salesBoard, setFollowUp, setupSalesTools, vatLookup, websiteCheck } from '../lib/sales-tools';
import type { CurrentUser } from '../lib/team';

const admin: CurrentUser = { id: 'a', login: 'admin', name: 'Admin', role: 'admin', active: true, personId: '', revision: '1', person: 'Basia' };
const member: CurrentUser = { ...admin, id: 'm', role: 'member', name: 'Kasia', person: 'Kasia' };

test('Sales tools: VAT white list, website check, follow-ups, funnel and CSV export', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'crm-sales-'));
  process.env.CRM_TEST_DB_PATH = path.join(directory, 'test.sqlite');
  try {
    await setupSalesTools();
    // VAT white list: new Ministry of Finance address, parsed status, missing subject and invalid NIP.
    let called = '';
    const vat = await vatLookup('1234567890', (async (url: string) => { called = url; return Response.json({ result: { subject: { name: 'TEST SP. Z O.O.', statusVat: 'Czynny', workingAddress: 'Warszawa', accountNumbers: ['1', '2'] } } }); }) as typeof fetch);
    assert.match(called, /^https:\/\/wykazpodatnikowvat\.mf\.gov\.pl\/api\/search\/nip\/1234567890\?date=\d{4}-\d{2}-\d{2}$/);
    assert.equal(vat.state, 'czynny'); assert.equal(vat.accounts, 2);
    assert.equal((await vatLookup('1234567890', (async () => Response.json({ result: { subject: null } })) as typeof fetch)).state, 'brak w wykazie');
    assert.equal((await vatLookup('12', fetch)).state, 'błąd');

    // Website: follows a redirect, detects HTTPS, mobile viewport and NIP; blocks private addresses.
    const site = await websiteCheck('firma.example', '1234567890', (async (url: string) => url === 'https://firma.example/'
      ? new Response(null, { status: 301, headers: { location: 'https://www.firma.example/' } })
      : new Response('<html><head><title>Firma</title><meta name="viewport" content="width=device-width"></head><body>NIP 123-456-78-90</body></html>', { headers: { 'content-type': 'text/html' } })) as typeof fetch);
    assert.equal(site.state, 'działa'); assert.equal(site.url, 'https://www.firma.example/'); assert.equal(site.mobile, true); assert.equal(site.mentionsNip, true); assert.equal(site.title, 'Firma');
    assert.equal((await websiteCheck('http://127.0.0.1/', '', fetch)).state, 'brak strony');
    assert.equal((await websiteCheck('', '', fetch)).state, 'brak strony');
    assert.equal((await websiteCheck('down.example', '', (async () => { throw new TypeError('fetch failed'); }) as typeof fetch)).state, 'błąd');

    // Follow-ups and agenda.
    const [one, two] = await upsertRegistry([normalizeCeidg({ id: 's1', nazwa: 'Pierwsza firma', status: 'AKTYWNY', telefon: '111222333' }), normalizeCeidg({ id: 's2', nazwa: 'Druga firma', status: 'AKTYWNY' })], 'CEIDG');
    await updateCrm(two.id, { assignee: 'Basia', status: 'Zainteresowany', crmRevision: two.crmRevision || '0' });
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    await setFollowUp(one.id, { dueAt: yesterday, action: 'Zadzwonić' }, admin);
    await assert.rejects(setFollowUp(two.id, { dueAt: yesterday }, member), /inna osoba/);
    await assert.rejects(setFollowUp(one.id, { dueAt: 'jutro' }, admin), /datę/);
    assert.equal((await getFollowUp(one.id))?.action, 'Zadzwonić');
    const board = await salesBoard(admin, true);
    assert.equal(board.agenda.length, 1); assert.equal(board.agenda[0].name, 'Pierwsza firma');
    assert.equal(board.funnel.find(f => f.status === 'Zainteresowany')?.count, 1);
    assert.equal((await salesBoard(member, true)).agenda.length, 0);

    const csv = await exportCsv();
    assert.ok(csv.startsWith(String.fromCharCode(0xfeff) + 'Nazwa;NIP')); assert.match(csv, /Pierwsza firma;.*Zadzwonić/);
    await clearFollowUp(one.id, admin); assert.equal(await getFollowUp(one.id), null);
  } finally {
    await closeTestDatabase(); delete process.env.CRM_TEST_DB_PATH;
    rmSync(directory, { recursive: true, force: true });
  }
});
