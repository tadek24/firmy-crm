import { requireUser } from '@/lib/auth';
import { checkLocalMutation, errorResponse } from '@/lib/http';
import { RegistryError } from '@/lib/registries';
import { clearFollowUp, getFollowUp, setFollowUp } from '@/lib/sales-tools';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ id: string }> };
export async function GET(_request: Request, context: Context) {
  try { await requireUser(); return Response.json({ followUp: await getFollowUp((await context.params).id) }); }
  catch (error) { return errorResponse(error); }
}
export async function PUT(request: Request, context: Context) {
  try {
    const actor = await requireUser(); checkLocalMutation(request);
    let body: unknown; try { body = await request.json(); } catch { throw new RegistryError('Nieprawidłowy JSON.', 400); }
    return Response.json({ followUp: await setFollowUp((await context.params).id, body, actor) });
  } catch (error) { return errorResponse(error); }
}
export async function DELETE(request: Request, context: Context) {
  try { const actor = await requireUser(); checkLocalMutation(request); await clearFollowUp((await context.params).id, actor); return Response.json({ followUp: null }); }
  catch (error) { return errorResponse(error); }
}
