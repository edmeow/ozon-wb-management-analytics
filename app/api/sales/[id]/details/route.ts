import { getSaleDetails } from '@/lib/accounting';
import { getDb } from '@/lib/db';
import { handleRouteError, jsonResponse } from '@/lib/http';
import { NotFoundError, saleIdParamSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const saleId = saleIdParamSchema.parse(id);
    const details = getSaleDetails(getDb(), saleId);
    if (details === null) {
      throw new NotFoundError();
    }
    return jsonResponse(details);
  } catch (error) {
    return handleRouteError(error);
  }
}
