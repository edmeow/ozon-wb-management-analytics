import { getStock } from '@/lib/accounting';
import { getDb } from '@/lib/db';
import { handleRouteError, jsonResponse, queryToObject } from '@/lib/http';
import { dateQuerySchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request) {
  try {
    const query = dateQuerySchema.parse(
      queryToObject(new URL(request.url).searchParams),
    );
    return jsonResponse(getStock(getDb(), query.date));
  } catch (error) {
    return handleRouteError(error);
  }
}
