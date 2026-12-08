import { requireUser } from '@/lib/auth';
import { errorResponse } from '@/lib/http';
import { RegistryError } from '@/lib/registries';
import { getCompany } from '@/lib/store';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  try {
    await requireUser();
    const company = await getCompany((new URL(request.url).searchParams.get('id') || '').slice(0, 80));
    if (!company) throw new RegistryError('Firma nie istnieje.', 404);
    return Response.json({ company });
  } catch (error) { return errorResponse(error); }
}
