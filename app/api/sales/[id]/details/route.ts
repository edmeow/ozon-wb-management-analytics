import { z } from 'zod';
import { getSaleDetails } from '@/lib/accounting';
import { getDb } from '@/lib/db';
import { handleRouteError, jsonResponse, queryToObject } from '@/lib/http';
import { NotFoundError, saleIdParamSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const emptyQuerySchema = z.object({}).strict();

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const query = queryToObject(new URL(request.url).searchParams);
    emptyQuerySchema.parse(query);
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
