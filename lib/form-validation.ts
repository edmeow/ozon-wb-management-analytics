export const MAX_FORM_QUANTITY = 1_000_000;
export const MAX_FORM_RUB = 10_000_000;

const QUANTITY_ERROR = 'Количество должно быть целым числом от 1 до 1 000 000';
const PRECISION_ERROR = 'Введите число не более чем с двумя знаками после запятой';
const MAX_KOP = BigInt(MAX_FORM_RUB) * 100n;

function toRawString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return typeof value === 'string' ? value : String(value);
}

export function quantityError(value: unknown): string | null {
  const raw = toRawString(value);
  if (raw === null) return null;
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  if (!/^\d+$/.test(trimmed)) return QUANTITY_ERROR;
  const parsed = Number(trimmed);
  if (
    !Number.isSafeInteger(parsed) ||
    parsed < 1 ||
    parsed > MAX_FORM_QUANTITY
  ) {
    return QUANTITY_ERROR;
  }
  return null;
}

interface MoneyParseResult {
  kop?: number;
  error?: string;
}

function parseMoney(rawTrimmed: string, priceField: boolean): MoneyParseResult {
  if (rawTrimmed.startsWith('-')) {
    return {
      error: priceField
        ? 'Цена не может быть отрицательной'
        : 'Сумма не может быть отрицательной',
    };
  }
  const match = /^(\d+)(?:[.,](\d+))?$/.exec(rawTrimmed);
  if (!match) return { error: 'Введите корректное число' };

  const intPart = match[1];
  const fracPart = match[2] ?? '';
  const maxMessage = priceField
    ? 'Цена не может быть больше 10 000 000 ₽'
    : 'Сумма не может быть больше 10 000 000 ₽';

  const intValue = BigInt(intPart);
  if (intValue > BigInt(MAX_FORM_RUB)) return { error: maxMessage };
  if (intValue === BigInt(MAX_FORM_RUB) && /[1-9]/.test(fracPart)) {
    return { error: maxMessage };
  }
  if (fracPart.length > 2) return { error: PRECISION_ERROR };

  const kop = intValue * 100n + BigInt((fracPart + '00').slice(0, 2));
  if (kop > MAX_KOP) return { error: maxMessage };
  const kopNumber = Number(kop);
  if (!Number.isSafeInteger(kopNumber)) return { error: 'Введите корректное число' };
  return { kop: kopNumber };
}

export function moneyError(value: unknown, priceField: boolean): string | null {
  const raw = toRawString(value);
  if (raw === null) return null;
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  return parseMoney(trimmed, priceField).error ?? null;
}

export function quantityToNumber(value: unknown): number {
  const raw = toRawString(value);
  const trimmed = raw === null ? '' : raw.trim();
  const error = quantityError(trimmed);
  if (trimmed === '' || error) throw new Error(error ?? QUANTITY_ERROR);
  return Number(trimmed);
}

export function moneyToKop(value: unknown, priceField: boolean): number {
  const raw = toRawString(value);
  const trimmed = raw === null ? '' : raw.trim();
  if (trimmed === '') return 0;
  const result = parseMoney(trimmed, priceField);
  if (result.error || result.kop === undefined) {
    throw new Error(result.error ?? 'Введите корректное число');
  }
  return result.kop;
}

type Validator = (_rule: unknown, value: unknown) => Promise<void>;

export const quantityValidator: Validator = async (_rule, value) => {
  const error = quantityError(value);
  if (error) throw new Error(error);
};

// Empty values are handled by the separate `required` rule for required fields
// and are allowed (treated as 0) for optional expense fields.
export function moneyValidator(priceField: boolean): Validator {
  return async (_rule, value) => {
    const error = moneyError(value, priceField);
    if (error) throw new Error(error);
  };
}
