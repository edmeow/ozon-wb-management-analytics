import { getMarketplacesReport } from '@/lib/accounting';
import { getDb } from '@/lib/db';
import { handleRouteError, jsonResponse, queryToObject } from '@/lib/http';
import { periodQuerySchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request) {
  try {
    const query = periodQuerySchema.parse(
      queryToObject(new URL(request.url).searchParams),
    );
    return jsonResponse(getMarketplacesReport(getDb(), query.from, query.to));
  } catch (error) {
    return handleRouteError(error);
  }
}
