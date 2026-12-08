import { start } from 'workflow/api';
import { requireUser } from '@/lib/auth';
import { checkLocalMutation, errorResponse } from '@/lib/http';
import { RegistryError } from '@/lib/registries';
import { aiConfigured } from '@/lib/ai-analysis';
import { requestSiteReport, siteReportDispatchFailed, siteReportStatus } from '@/lib/site-report';
import { siteReportInCloud } from '@/workflows/site-report';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ id: string }> };
export async function GET(_request: Request, context: Context) {
  try {
    await requireUser();
    return Response.json({ task: await siteReportStatus((await context.params).id), configured: aiConfigured() }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return errorResponse(error); }
}
export async function POST(request: Request, context: Context) {
  try {
    await requireUser(); checkLocalMutation(request);
    let body; try { body = await request.json(); } catch { throw new RegistryError('Nieprawidłowy JSON.', 400); }
    if (!body || typeof body.force !== 'boolean') throw new RegistryError('Nieprawidłowe żądanie raportu.', 400);
    if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'production') throw new RegistryError('Raporty AI są dostępne wyłącznie w wersji produkcyjnej.', 403);
    const id = (await context.params).id;
    const result = await requestSiteReport(id, body.force);
    if (result.created) {
      try { await start(siteReportInCloud, [id, result.task.taskId]); }
      catch { await siteReportDispatchFailed(id, result.task.taskId); throw new RegistryError('Nie udało się uruchomić raportu w chmurze. Sprawdź Workflow w Vercel.', 503); }
    }
    return Response.json(result, { status: result.created ? 202 : 200 });
  } catch (error) { return errorResponse(error); }
}
