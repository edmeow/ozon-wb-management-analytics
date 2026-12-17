import dayjs from 'dayjs';

const numberFormatter = new Intl.NumberFormat('ru-RU', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const SPACE_RE = /[\u00A0\u202F]/g;

export function formatRub(kop: number): string {
  const value = numberFormatter.format(kop / 100).replace(SPACE_RE, ' ');
  return `${value} ₽`;
}

export function formatPercent(pct: number | null): string {
  if (pct === null) return '—';
  return `${numberFormatter.format(pct).replace(SPACE_RE, ' ')}%`;
}

export function formatDate(iso: string | null): string {
  if (iso === null) return '—';
  return dayjs(iso).format('DD.MM.YYYY');
}
