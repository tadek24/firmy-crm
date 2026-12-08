import { query } from './database';
import { getCompany, setup, statuses } from './store';
import { publicUrl } from './ai-analysis';
import { RegistryError } from './registries';
import type { CurrentUser } from './team';

// Free sales helpers: VAT white list + website check, follow-up reminders and pipeline counts.
let ready: Promise<void> | undefined;
export function setupSalesTools() {
  if (!ready) ready = (async () => {
    await setup();
    for (const sql of [
      'CREATE TABLE IF NOT EXISTS company_checks (companyId TEXT PRIMARY KEY, data TEXT NOT NULL, checkedAt TEXT NOT NULL)',
      'CREATE TABLE IF NOT EXISTS vat_requests (createdAt TEXT NOT NULL)',
      'CREATE TABLE IF NOT EXISTS followups (companyId TEXT PRIMARY KEY, dueAt TEXT NOT NULL, action TEXT NOT NULL, person TEXT NOT NULL, updatedAt TEXT NOT NULL)',
      'CREATE INDEX IF NOT EXISTS followups_due ON followups(dueAt)',
    ]) await query(sql);
  })().catch(error => { ready = undefined; throw error; });
  return ready;
}

export type VatResult = { state: 'czynny' | 'zwolniony' | 'niezarejestrowany' | 'brak w wykazie' | 'błąd'; name?: string; address?: string; accounts?: number; registeredAt?: string; note?: string };
export type WebsiteResult = { state: 'działa' | 'błąd' | 'brak strony'; url?: string; status?: number; https?: boolean; responseMs?: number; mobile?: boolean; title?: string; mentionsNip?: boolean; note?: string };
export type QuickChecks = { vat?: VatResult; website: WebsiteResult; checkedAt: string };
const VAT_DAILY_LIMIT = 90; // Ministry of Finance allows 100 "search" requests per day.
const today = () => new Date().toISOString().slice(0, 10);

export async function vatLookup(nip: string, fetcher: typeof fetch = fetch): Promise<VatResult> {
  if (!/^\d{10}$/.test(nip)) return { state: 'błąd', note: 'Brak poprawnego NIP w rejestrze.' };
  const used = Number((await query('SELECT count(*) AS n FROM vat_requests WHERE createdAt>=?', [today()])).rows[0].n);
  if (used >= VAT_DAILY_LIMIT) return { state: 'błąd', note: 'Wykorzystano dzienny limit zapytań do białej listy VAT. Spróbuj jutro.' };
  await query('INSERT INTO vat_requests VALUES (?)', [new Date().toISOString()]);
  try {
    const response = await fetcher(`https://wykazpodatnikowvat.mf.gov.pl/api/search/nip/${nip}?date=${today()}`, { signal: AbortSignal.timeout(15000), cache: 'no-store' });
    if (!response.ok) return { state: 'błąd', note: `Biała lista VAT odpowiedziała błędem (HTTP ${response.status}).` };
    const subject = (await response.json())?.result?.subject;
    if (!subject) return { state: 'brak w wykazie', note: 'Firma nie figuruje w wykazie podatników VAT (może nie być VAT-owcem).' };
    const vat = String(subject.statusVat || '').toLowerCase();
    return { state: vat === 'czynny' ? 'czynny' : vat === 'zwolniony' ? 'zwolniony' : 'niezarejestrowany', name: String(subject.name || ''), address: String(subject.workingAddress || subject.residenceAddress || ''), accounts: Array.isArray(subject.accountNumbers) ? subject.accountNumbers.length : 0, registeredAt: subject.registrationLegalDate || undefined };
  } catch { return { state: 'błąd', note: 'Nie udało się połączyć z białą listą VAT.' }; }
}

export async function websiteCheck(website: string | undefined, nip: string, fetcher: typeof fetch = fetch): Promise<WebsiteResult> {
  let url = publicUrl(website ? (/^https?:\/\//i.test(website) ? website : `https://${website}`) : '');
  if (!url) return { state: 'brak strony', note: 'Rejestr nie podaje adresu strony WWW.' };
  const started = Date.now();
  try {
    let response: Response | undefined;
    for (let hop = 0; hop < 4; hop++) {
      response = await fetcher(url, { redirect: 'manual', signal: AbortSignal.timeout(12000), headers: { 'User-Agent': 'FirmyCRM-check/1.0' }, cache: 'no-store' });
      const next = response.status >= 300 && response.status < 400 ? response.headers.get('location') : null;
      if (!next) break;
      url = publicUrl(new URL(next, url).href);
      if (!url) return { state: 'błąd', note: 'Strona przekierowuje na niedozwolony adres.' };
    }
    if (!response) throw new Error('no response');
    const responseMs = Date.now() - started;
    const html = response.ok && (response.headers.get('content-type') || '').includes('html') ? (await response.text()).slice(0, 400000) : '';
    const title = html.match(/<title[^>]*>([^<]{0,200})/i)?.[1]?.trim();
    const digits = html.replace(/[^0-9]/g, '');
    return { state: response.ok ? 'działa' : 'błąd', url, status: response.status, https: url.startsWith('https:'), responseMs,
      mobile: /<meta[^>]+name=["']viewport["']/i.test(html), title, mentionsNip: nip ? digits.includes(nip) : false,
      note: response.ok ? undefined : `Strona zwraca błąd HTTP ${response.status}.` };
  } catch { return { state: 'błąd', url, note: 'Strona nie odpowiada (wyłączona, wygasła domena lub zły adres).' }; }
}

// websiteOnly: free automatic check when a company card is opened (does not use the VAT white list limit).
export async function runQuickChecks(companyId: string, websiteOnly = false): Promise<QuickChecks> {
  await setupSalesTools();
  const company = await getCompany(companyId);
  if (!company) throw new RegistryError('Firma nie istnieje.', 404);
  const previous = await quickChecks(companyId);
  if (previous && Date.now() - Date.parse(previous.checkedAt) < 60000) throw new RegistryError('Sprawdzenie wykonano przed chwilą. Odczekaj minutę.', 429);
  const [vat, website] = await Promise.all([websiteOnly ? Promise.resolve(previous?.vat) : vatLookup(company.nip), websiteCheck(company.website, company.nip)]);
  const result: QuickChecks = { vat, website, checkedAt: new Date().toISOString() };
  await query('INSERT INTO company_checks VALUES (?,?,?) ON CONFLICT(companyId) DO UPDATE SET data=excluded.data,checkedAt=excluded.checkedAt', [companyId, JSON.stringify(result), result.checkedAt]);
  return result;
}
export async function quickChecks(companyId: string): Promise<QuickChecks | null> {
  await setupSalesTools();
  const row = (await query('SELECT data FROM company_checks WHERE companyId=?', [companyId])).rows[0];
  return row ? JSON.parse(String(row.data)) : null;
}

export type FollowUp = { companyId: string; dueAt: string; action: string; person: string; updatedAt: string };
async function assertCanEdit(companyId: string, actor: CurrentUser) {
  const company = await getCompany(companyId);
  if (!company) throw new RegistryError('Firma nie istnieje.', 404);
  if (actor.role !== 'admin' && company.assignee && company.assignee !== actor.person) throw new RegistryError('Tę firmę prowadzi inna osoba.', 403);
}
export async function getFollowUp(companyId: string): Promise<FollowUp | null> {
  await setupSalesTools();
  return ((await query('SELECT * FROM followups WHERE companyId=?', [companyId])).rows[0] as FollowUp | undefined) || null;
}
export async function setFollowUp(companyId: string, input: unknown, actor: CurrentUser) {
  const data = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  if (typeof data.dueAt !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data.dueAt) || Number.isNaN(Date.parse(data.dueAt))) throw new RegistryError('Podaj poprawną datę kontaktu.', 400);
  const action = typeof data.action === 'string' ? data.action.trim().slice(0, 300) : '';
  await setupSalesTools(); await assertCanEdit(companyId, actor);
  const row: FollowUp = { companyId, dueAt: data.dueAt, action: action || 'Kontakt z firmą', person: actor.person || actor.name, updatedAt: new Date().toISOString() };
  await query('INSERT INTO followups VALUES (?,?,?,?,?) ON CONFLICT(companyId) DO UPDATE SET dueAt=excluded.dueAt,action=excluded.action,person=excluded.person,updatedAt=excluded.updatedAt', [row.companyId, row.dueAt, row.action, row.person, row.updatedAt]);
  return row;
}
export async function clearFollowUp(companyId: string, actor: CurrentUser) {
  await setupSalesTools(); await assertCanEdit(companyId, actor);
  await query('DELETE FROM followups WHERE companyId=?', [companyId]);
}

// Agenda for the next 7 days (and everything overdue) plus the sales funnel.
export async function salesBoard(actor: CurrentUser, mine: boolean) {
  await setupSalesTools();
  const horizon = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const person = actor.person || actor.name;
  const agenda = (await query(`SELECT f.companyId,f.dueAt,f.action,f.person,(c.registry::jsonb #>> '{name}') AS name,(c.registry::jsonb #>> '{city}') AS city,(c.crm::jsonb #>> '{status}') AS status,(c.crm::jsonb #>> '{assignee}') AS assignee FROM followups f JOIN companies c ON c.id=f.companyId WHERE f.dueAt<=?${mine ? " AND (f.person=? OR (c.crm::jsonb #>> '{assignee}')=?)" : ''} ORDER BY f.dueAt,name LIMIT 60`, mine ? [horizon, person, person] : [horizon])).rows;
  const counts = new Map((await query("SELECT (crm::jsonb #>> '{status}') AS status,count(*) AS n FROM companies GROUP BY 1")).rows.map(row => [String(row.status), Number(row.n)]));
  const funnel = statuses.map(status => ({ status, count: counts.get(status) || 0 }));
  return { today: today(), agenda, funnel };
}

const csvCell = (value: unknown) => { const text = String(value ?? '').replace(/\r?\n/g, ' '); return /[";,]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text; };
export async function exportCsv() {
  await setupSalesTools();
  const rows = (await query("SELECT c.registry,c.crm,f.dueAt,f.action FROM companies c LEFT JOIN followups f ON f.companyId=c.id ORDER BY c.rowid DESC LIMIT 50000")).rows;
  const header = ['Nazwa', 'NIP', 'REGON', 'KRS', 'Miasto', 'Województwo', 'PKD', 'Opis PKD', 'Data rozpoczęcia', 'WWW', 'E-mail', 'Telefon', 'Status', 'Osoba', 'Oznaczenia', 'Ocena dopasowania', 'Następny kontakt', 'Zadanie', 'Notatka'];
  const lines = rows.map(row => {
    const r = JSON.parse(String(row.registry)), c = JSON.parse(String(row.crm));
    return [r.name, r.nip, r.regon, r.krs, r.city, r.voivodeship, r.pkdMain, r.pkdName, r.startedAt, r.website, r.email, r.phone, c.status, c.assignee, (c.tags || []).join(', '), r.analysis?.fitScore, row.dueAt, row.action, c.note].map(csvCell).join(';');
  });
  return String.fromCharCode(0xfeff) + [header.join(';'), ...lines].join('\r\n');
}
