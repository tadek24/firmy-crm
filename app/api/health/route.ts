import { DatabaseError, query } from '@/lib/database';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// Public health check. Also called once a day by Vercel Cron (vercel.json) so that the free
// Supabase project keeps some database activity and is not paused after 7 idle days.
// It reports only states and fixed messages — never connection strings, keys or row data.
export async function GET() {
  const config = {
    database: Boolean(process.env.SUPABASE_DATABASE_URL?.trim()),
    login: Boolean(process.env.CRM_PASSWORD && process.env.CRM_PASSWORD.length >= 12 && process.env.CRM_SESSION_SECRET && process.env.CRM_SESSION_SECRET.length >= 32),
    ceidg: Boolean(process.env.CEIDG_API_TOKEN?.trim()),
    aiAgent: Boolean(process.env.GEMINI_API_KEY?.trim()) && process.env.CRM_GEMINI_FREE_TIER_CONFIRMED === 'true' && process.env.CRM_AI_ENABLED !== 'false',
  };
  let database: { ok: boolean; message?: string };
  try { await query('SELECT 1 AS ok'); database = { ok: true }; }
  catch (error) { database = { ok: false, message: error instanceof DatabaseError ? error.message : 'Nieznany błąd połączenia z bazą.' }; }
  const ok = database.ok && config.login;
  return Response.json({ ok, database, config, checkedAt: new Date().toISOString() }, { status: ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } });
}
