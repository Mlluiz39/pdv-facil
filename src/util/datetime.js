'use strict';

/**
 * Datas são persistidas como texto local "YYYY-MM-DD HH:MM:SS".
 *
 * O PDV roda em uma única máquina e o operador raciocina em horário local
 * (turno do dia, fechamento do caixa). Guardar texto local ordena
 * lexicograficamente igual à ordem cronológica e faz filtros por dia
 * funcionarem sem conversão de fuso.
 */

const pad = (value) => String(value).padStart(2, '0');

/** @returns {string} data local no formato YYYY-MM-DD */
function today(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** @returns {string} data e hora local no formato YYYY-MM-DD HH:MM:SS */
function now(date = new Date()) {
  return `${today(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/** @returns {string} apenas a hora local HH:MM:SS */
function nowTime(date = new Date()) {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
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

const WEEKDAYS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];

/** Converte "YYYY-MM-DD" (ou Date) em Date local à meia-noite. */
function parseDateInput(input) {
  if (input instanceof Date) return new Date(input.getFullYear(), input.getMonth(), input.getDate());
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(input || '').trim());
  if (!match) return null;
  const [, y, m, d] = match;
  return new Date(Number(y), Number(m) - 1, Number(d));
}

/** Soma dias a uma data YYYY-MM-DD preservando horário local. */
function addDays(dateInput, days) {
  const base = parseDateInput(dateInput) || parseDateInput(today());
  base.setDate(base.getDate() + Number(days || 0));
  return today(base);
}

/** Primeiro dia do mês corrente (YYYY-MM-01). */
function startOfMonth(dateInput = today()) {
  return `${String(dateInput).slice(0, 7)}-01`;
}

/** Último dia do mês (YYYY-MM-DD). */
function endOfMonth(dateInput = today()) {
  const base = parseDateInput(dateInput) || new Date();
  return today(new Date(base.getFullYear(), base.getMonth() + 1, 0));
}

/** "2026-11-26" → "26/11/2026" */
function formatDate(isoDate) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(isoDate || ''));
  if (!match) return '—';
  const [, y, m, d] = match;
  return `${d}/${m}/${y}`;
}

/** "2026-11-26 14:32:10" → "26/11 14:32" (ou com ano completo) */
function formatDateTime(isoDateTime, { withYear = false, withSeconds = false } = {}) {
  const text = String(isoDateTime || '');
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(text);
  if (!match) return '—';
  const [, y, m, d, hh, mm, ss] = match;
  const datePart = withYear ? `${d}/${m}/${y}` : `${d}/${m}`;
  const timePart = withSeconds ? `${hh}:${mm}:${ss}` : `${hh}:${mm}`;
  return `${datePart} ${timePart}`;
}

/** "2026-11-26 14:32:10" → "14:32" */
function formatTime(isoDateTime) {
  const match = /[ T](\d{2}):(\d{2})/.exec(String(isoDateTime || ''));
  return match ? `${match[1]}:${match[2]}` : '—';
}

/** "2026-11-26" → "26 de novembro" */
function formatDayMonth(isoDate) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(isoDate || ''));
  if (!match) return '—';
  return `${Number(match[3])} de ${MONTHS[Number(match[2]) - 1]}`;
}

/** "2026-11-26" → "quinta-feira" */
function weekdayName(isoDate) {
  const parsed = parseDateInput(isoDate);
  return parsed ? WEEKDAYS[parsed.getDay()] : '—';
}

/**
 * Normaliza um período informado pela interface.
 * Datas em branco assumem hoje; `to` é inclusivo.
 * @param {{from?: string, to?: string}} period
 * @returns {{from: string, to: string, fromDateTime: string, toDateTime: string}}
 */
function normalizePeriod(period = {}) {
  const from = parseDateInput(period.from) ? String(period.from) : today();
  const to = parseDateInput(period.to) ? String(period.to) : from;
  const [start, end] = from <= to ? [from, to] : [to, from];
  return {
    from: start,
    to: end,
    fromDateTime: `${start} 00:00:00`,
    toDateTime: `${end} 23:59:59`,
  };
}

/** Diferença em minutos entre dois instantes textuais. */
function minutesBetween(startIso, endIso = now()) {
  const toDate = (text) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(String(text || ''));
    if (!match) return null;
    return new Date(+match[1], +match[2] - 1, +match[3], +match[4], +match[5], +(match[6] || 0));
  };
  const a = toDate(startIso);
  const b = toDate(endIso);
  if (!a || !b) return 0;
  return Math.max(0, Math.round((b - a) / 60000));
}

/** Duração legível: "2h 15min". */
function formatDuration(minutes) {
  const total = Math.max(0, Math.round(Number(minutes) || 0));
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  if (!hours) return `${mins}min`;
  return mins ? `${hours}h ${mins}min` : `${hours}h`;
}

module.exports = {
  today,
  now,
  nowTime,
  addDays,
  startOfMonth,
  endOfMonth,
  parseDateInput,
  formatDate,
  formatDateTime,
  formatTime,
  formatDayMonth,
  weekdayName,
  normalizePeriod,
  minutesBetween,
  formatDuration,
  MONTHS,
  WEEKDAYS,
};
