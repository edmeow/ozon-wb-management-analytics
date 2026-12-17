import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import {
  InsufficientStockError,
  NotFoundError,
  ProductNotFoundError,
  ValidationError,
} from './validation';

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
};

const DEFAULT_VALIDATION_MESSAGE = 'Некорректные параметры запроса';

export function jsonResponse<T>(data: T, status = 200): NextResponse {
  return NextResponse.json(data, { status, headers: JSON_HEADERS });
}

export function errorResponse(
  status: number,
  code: string,
  message: string,
  details?: unknown,
): NextResponse {
  const error: { code: string; message: string; details?: unknown } = {
    code,
    message,
  };
  if (details !== undefined) {
    error.details = details;
  }
  return jsonResponse({ error }, status);
}

export function queryToObject(
  searchParams: URLSearchParams,
): Record<string, string> {
  const query: Record<string, string> = {};
  for (const [key, value] of searchParams.entries()) {
    if (Object.prototype.hasOwnProperty.call(query, key)) {
      throw new ValidationError([
        { path: key, message: 'Параметр не должен повторяться' },
      ]);
    }
    query[key] = value;
  }
  return query;
}

export async function parseJsonBody<T>(
  request: Request,
  schema: { parse(data: unknown): T },
): Promise<T> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new ValidationError([
      { path: 'body', message: 'Ожидается корректный JSON' },
    ]);
  }
  return schema.parse(body);
}

export function handleRouteError(error: unknown): NextResponse {
  if (error instanceof ValidationError) {
    return errorResponse(400, 'VALIDATION_ERROR', error.message, error.details);
  }
  if (error instanceof ZodError) {
    return errorResponse(
      400,
      'VALIDATION_ERROR',
      DEFAULT_VALIDATION_MESSAGE,
      error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    );
  }
  if (error instanceof ProductNotFoundError) {
    return errorResponse(422, 'PRODUCT_NOT_FOUND', error.message, {
      product_id: error.productId,
    });
  }
  if (error instanceof InsufficientStockError) {
    return errorResponse(422, 'INSUFFICIENT_STOCK', error.message, {
      product_id: error.productId,
      date: error.date,
      required: error.required,
      available: error.available,
    });
  }
  if (error instanceof NotFoundError) {
    return errorResponse(404, 'NOT_FOUND', error.message);
  }
  return errorResponse(500, 'INTERNAL_ERROR', 'Внутренняя ошибка сервера');
}
