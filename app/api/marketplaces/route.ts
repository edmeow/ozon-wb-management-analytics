import { getMarketplacesReport } from '@/lib/accounting';
import { getDb } from '@/lib/db';
import { handleRouteError, jsonResponse } from '@/lib/http';
import { periodQuerySchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request) {
  try {
    const query = periodQuerySchema.parse(
      Object.fromEntries(new URL(request.url).searchParams),
    );
    return jsonResponse(getMarketplacesReport(getDb(), query.from, query.to));
  } catch (error) {
    return handleRouteError(error);
  }
}
