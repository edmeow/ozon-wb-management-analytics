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

const ISO_DATE_PREFIX_RE = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/;

export function formatDate(iso: string | null): string {
  if (iso === null) return '—';
  const match = ISO_DATE_PREFIX_RE.exec(iso);
  if (match) {
    return `${match[3]}.${match[2]}.${match[1]}`;
  }
  return dayjs(iso).format('DD.MM.YYYY');
}
