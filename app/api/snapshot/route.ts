import { getDashboardSnapshot } from '@/lib/accounting';
import { getDb } from '@/lib/db';
import { handleRouteError, jsonResponse, queryToObject } from '@/lib/http';
import { snapshotQuerySchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request) {
  try {
    const query = snapshotQuerySchema.parse(
      queryToObject(new URL(request.url).searchParams),
    );
    return jsonResponse(
      getDashboardSnapshot(getDb(), query.from, query.to, query.date),
    );
  } catch (error) {
    return handleRouteError(error);
  }
}
