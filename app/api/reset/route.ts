import { getDb, resetDb } from '@/lib/db';
import { errorResponse, jsonResponse } from '@/lib/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(_request: Request) {
  try {
    return jsonResponse({ status: 'ok', ...resetDb(getDb()) });
  } catch {
    return errorResponse(500, 'INTERNAL_ERROR', 'Внутренняя ошибка сервера');
  }
}
