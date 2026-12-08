import { requireUser } from '@/lib/auth';
import { errorResponse } from '@/lib/http';
import { salesBoard } from '@/lib/sales-tools';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  try { const user = await requireUser(); return Response.json(await salesBoard(user, new URL(request.url).searchParams.get('mine') !== '0'), { headers: { 'Cache-Control': 'no-store' } }); }
  catch (error) { return errorResponse(error); }
}
