import { createReceipt, getReceipts } from '@/lib/accounting';
import { getDb } from '@/lib/db';
import {
  handleRouteError,
  jsonResponse,
  parseJsonBody,
  queryToObject,
} from '@/lib/http';
import {
  createReceiptSchema,
  emptyQuerySchema,
  periodQuerySchema,
} from '@/lib/validation';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request) {
  try {
    const query = periodQuerySchema.parse(
      queryToObject(new URL(request.url).searchParams),
    );
    return jsonResponse(getReceipts(getDb(), query.from, query.to));
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  try {
    emptyQuerySchema.parse(queryToObject(new URL(request.url).searchParams));
    const input = await parseJsonBody(request, createReceiptSchema);
    return jsonResponse(createReceipt(getDb(), input), 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
