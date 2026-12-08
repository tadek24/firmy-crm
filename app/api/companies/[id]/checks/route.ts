import { requireUser } from '@/lib/auth';
import { checkLocalMutation, errorResponse } from '@/lib/http';
import { quickChecks, runQuickChecks } from '@/lib/sales-tools';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ id: string }> };
export async function GET(_request: Request, context: Context) {
  try { await requireUser(); return Response.json({ checks: await quickChecks((await context.params).id) }); }
  catch (error) { return errorResponse(error); }
}
export async function POST(request: Request, context: Context) {
  try { await requireUser(); checkLocalMutation(request); return Response.json({ checks: await runQuickChecks((await context.params).id) }); }
  catch (error) { return errorResponse(error); }
}
