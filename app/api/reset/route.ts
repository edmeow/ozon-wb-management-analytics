import { getDb, resetDb } from '@/lib/db';
import { handleRouteError, jsonResponse } from '@/lib/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(_request: Request) {
  try {
    return jsonResponse({ status: 'ok', ...resetDb(getDb()) });
  } catch (error) {
    return handleRouteError(error);
  }
}
