export const MAX_FORM_QUANTITY = 1_000_000;
export const MAX_FORM_RUB = 10_000_000;

export function parseFormNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const normalized = value.trim().replace(',', '.');
    if (normalized === '') return null;
    return Number(normalized);
  }
  return Number.NaN;
}

type Validator = (_rule: unknown, value: unknown) => Promise<void>;

export const quantityValidator: Validator = async (_rule, value) => {
  const parsed = parseFormNumber(value);
  if (parsed === null) return;
  if (
    !Number.isFinite(parsed) ||
    !Number.isInteger(parsed) ||
    parsed < 1 ||
    parsed > MAX_FORM_QUANTITY
  ) {
    throw new Error('Количество должно быть целым числом от 1 до 1 000 000');
  }
};

// Empty values are handled by the separate `required` rule for required fields
// and are allowed (treated as 0) for optional expense fields.
export function moneyValidator(priceField: boolean): Validator {
  return async (_rule, value) => {
    const parsed = parseFormNumber(value);
    if (parsed === null) return;
    if (!Number.isFinite(parsed)) {
      throw new Error('Введите корректное число');
    }
    if (parsed < 0) {
      throw new Error(
        priceField ? 'Цена не может быть отрицательной' : 'Сумма не может быть отрицательной',
      );
    }
    if (parsed > MAX_FORM_RUB) {
      throw new Error(
        priceField
          ? 'Цена не может быть больше 10 000 000 ₽'
          : 'Сумма не может быть больше 10 000 000 ₽',
      );
    }
  };
}
