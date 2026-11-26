/**
 * Formatação de valores na interface.
 * Espelha as funções do processo principal (src/util/money.js e datetime.js)
 * para que a tela não dependa de dados pré-formatados.
 */

/** Centavos → "R$ 1.234,56" */
export function money(cents) {
  const value = Number.isFinite(Number(cents)) ? Math.round(Number(cents)) : 0;
  const negative = value < 0;
  const absolute = Math.abs(value);
  const reais = String(Math.floor(absolute / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const decimals = String(absolute % 100).padStart(2, '0');
  return `${negative ? '-' : ''}R$ ${reais},${decimals}`;
}

/** Centavos → "1.234,56" (sem símbolo, para campos) */
export function moneyInput(cents) {
  const value = Number.isFinite(Number(cents)) ? Math.round(Number(cents)) : 0;
  const negative = value < 0;
  const absolute = Math.abs(value);
  return `${negative ? '-' : ''}${Math.floor(absolute / 100)},${String(absolute % 100).padStart(2, '0')}`;
}

/** Texto digitado → centavos */
export function parseMoneyInput(text) {
  if (text === null || text === undefined || text === '') return 0;
  let value = String(text).trim().replace(/r\$/gi, '').replace(/\s/g, '');
  if (!value) return 0;
  let negative = false;
  if (value.startsWith('-')) {
    negative = true;
    value = value.slice(1);
  }
  value = value.replace(/[^0-9.,]/g, '');
  if (!value) return 0;
  const lastComma = value.lastIndexOf(',');
  const lastDot = value.lastIndexOf('.');
  if (lastComma > -1 && lastDot > -1) {
    value = lastComma > lastDot ? value.replace(/\./g, '').replace(',', '.') : value.replace(/,/g, '');
  } else if (lastComma > -1) {
    const parts = value.split(',');
    const decimals = parts[parts.length - 1];
    value = parts.length === 2 && decimals.length <= 2 ? `${parts[0]}.${decimals}` : value.replace(/,/g, '');
  } else if (lastDot > -1) {
    const parts = value.split('.');
    const decimals = parts[parts.length - 1];
    const isThousands = parts.length > 2 || (decimals.length === 3 && !/^0+$/.test(parts[0]));
    if (isThousands) value = value.replace(/\./g, '');
  }
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  const cents = Math.round(numeric * 100);
  return negative ? -cents : cents;
}

/** Número → quantidade legível ("1,5 kg") */
export function quantity(value, unit = '') {
  const number = Number(value) || 0;
  const isInteger = Math.abs(number - Math.round(number)) < 1e-9;
  const text = isInteger
    ? String(Math.round(number))
    : number.toFixed(3).replace(/0+$/, '').replace(/\.$/, '').replace('.', ',');
  return unit ? `${text} ${unit}` : text;
}

/** "2026-11-26" → "26/11/2026" */
export function date(isoDate) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(isoDate || ''));
  return match ? `${match[3]}/${match[2]}/${match[1]}` : '—';
}

/** "2026-11-26" → "26/11" */
export function dateShort(isoDate) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(isoDate || ''));
  return match ? `${match[3]}/${match[2]}` : '—';
}

/** "2026-11-26 14:32:10" → "26/11 14:32" (com ano opcional) */
export function dateTime(value, { withYear = false, withSeconds = false } = {}) {
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(String(value || ''));
  if (!match) return '—';
  const [, y, m, d, hh, mm, ss] = match;
  const day = withYear ? `${d}/${m}/${y}` : `${d}/${m}`;
  const time = withSeconds ? `${hh}:${mm}:${ss}` : `${hh}:${mm}`;
  return `${day} ${time}`;
}

/** "2026-11-26 14:32:10" → "14:32" */
export function time(value) {
  const match = /[ T](\d{2}):(\d{2})/.exec(String(value || ''));
  return match ? `${match[1]}:${match[2]}` : '—';
}

const MONTHS = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

const WEEKDAYS_LONG = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];

/** "2026-11-26" → "26 de novembro" */
export function dayMonth(isoDate) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(isoDate || ''));
  return match ? `${Number(match[3])} de ${MONTHS[Number(match[2]) - 1]}` : '—';
}

/** "2026-11-26" → data completa por extenso */
export function fullDate(isoDate) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(isoDate || ''));
  if (!match) return '—';
  const parsed = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return `${WEEKDAYS_LONG[parsed.getDay()]}, ${Number(match[3])} de ${MONTHS[Number(match[2]) - 1]} de ${match[1]}`;
}

/** "2026-11-26" → "qui" */
export function weekday(isoDate) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(isoDate || ''));
  if (!match) return '';
  const parsed = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return WEEKDAYS[parsed.getDay()];
}

/** Data local de hoje no formato YYYY-MM-DD */
export function today() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Soma dias a uma data YYYY-MM-DD */
export function addDays(isoDate, days) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(isoDate || today()));
  if (!match) return today();
  const base = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  base.setDate(base.getDate() + Number(days || 0));
  const pad = (value) => String(value).padStart(2, '0');
  return `${base.getFullYear()}-${pad(base.getMonth() + 1)}-${pad(base.getDate())}`;
}

/** Primeiro dia do mês */
export function startOfMonth(isoDate = today()) {
  return `${String(isoDate).slice(0, 7)}-01`;
}

/** Último dia do mês */
export function endOfMonth(isoDate = today()) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(isoDate || today()));
  if (!match) return today();
  const last = new Date(Number(match[1]), Number(match[2]), 0);
  const pad = (value) => String(value).padStart(2, '0');
  return `${last.getFullYear()}-${pad(last.getMonth() + 1)}-${pad(last.getDate())}`;
}

/** Iniciais para avatar. */
export function initials(name) {
  return String(name || '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}

/** "há 2 min" a partir de um timestamp local. */
export function relative(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(String(value || ''));
  if (!match) return '—';
  const then = new Date(+match[1], +match[2] - 1, +match[3], +match[4], +match[5], +(match[6] || 0));
  const diff = Math.max(0, Math.round((Date.now() - then.getTime()) / 60000));
  if (diff < 1) return 'agora';
  if (diff < 60) return `há ${diff} min`;
  const hours = Math.round(diff / 60);
  if (hours < 24) return `há ${hours}h`;
  const days = Math.round(hours / 24);
  return `há ${days}d`;
}

/** Percentual legível. */
export function percent(value, digits = 1) {
  const number = Number(value) || 0;
  return `${number.toFixed(digits).replace('.', ',')}%`;
}
