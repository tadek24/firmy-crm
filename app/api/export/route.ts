import { requireUser } from '@/lib/auth';
import { errorResponse } from '@/lib/http';
import { RegistryError } from '@/lib/registries';
import { exportCsv } from '@/lib/sales-tools';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// Contact data is personal data for sole traders, so only administrators can export the base.
export async function GET() {
  try {
    const user = await requireUser();
    if (user.role !== 'admin') throw new RegistryError('Eksport bazy jest dostępny tylko dla administratora.', 403);
    return new Response(await exportCsv(), { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="firmy-crm-${new Date().toISOString().slice(0, 10)}.csv"`, 'Cache-Control': 'no-store' } });
  } catch (error) { return errorResponse(error); }
}
