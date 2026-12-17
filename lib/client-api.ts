interface ApiErrorBody {
  error?: {
    code?: string;
    message?: string;
    details?: unknown;
  };
}

const GENERIC_MESSAGE = 'Не удалось выполнить запрос';

export class ClientApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ClientApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      cache: 'no-store',
      ...init,
    });
  } catch {
    throw new ClientApiError(0, 'NETWORK_ERROR', GENERIC_MESSAGE);
  }

  if (!response.ok) {
    let body: ApiErrorBody | null = null;
    try {
      body = (await response.json()) as ApiErrorBody;
    } catch {
      body = null;
    }

    const error = body?.error;
    if (error && typeof error.message === 'string' && error.message.length > 0) {
      throw new ClientApiError(
        response.status,
        typeof error.code === 'string' ? error.code : 'UNKNOWN_ERROR',
        error.message,
        error.details,
      );
    }

    throw new ClientApiError(response.status, 'UNKNOWN_ERROR', GENERIC_MESSAGE);
  }

  try {
    return (await response.json()) as T;
  } catch {
    throw new ClientApiError(response.status, 'INVALID_RESPONSE', GENERIC_MESSAGE);
  }
}
