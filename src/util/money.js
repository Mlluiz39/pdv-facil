'use strict';

const { AppError } = require('./errors');

/**
 * Valores monetários circulam sempre como inteiros em centavos.
 * Isso evita erro de arredondamento em somas de venda e fechamento de caixa.
 */

/**
 * Converte texto digitado pelo operador em centavos.
 * Aceita "12,50", "12.50", "1.234,56", "R$ 12,50", "1234", 12.5.
 * @param {string|number|null|undefined} value
 * @param {string} [field] rótulo do campo para mensagens de erro
 * @returns {number} inteiro de centavos
 */
function parseMoney(value, field = 'valor') {
  if (value === null || value === undefined || value === '') return 0;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new AppError('VALOR_INVALIDO', `O ${field} informado é inválido.`);
    return Math.round(value * 100);
  }

  let text = String(value).trim();
  if (!text) return 0;
  text = text.replace(/r\$/gi, '').replace(/\s/g, '');
  let negative = false;
  if (text.startsWith('-')) {
    negative = true;
    text = text.slice(1);
  }
  text = text.replace(/[^0-9.,]/g, '');
  if (!text) throw new AppError('VALOR_INVALIDO', `O ${field} informado é inválido.`);

  const lastComma = text.lastIndexOf(',');
  const lastDot = text.lastIndexOf('.');
  if (lastComma > -1 && lastDot > -1) {
    // O separador que aparece por último é o decimal.
    text = lastComma > lastDot ? text.replace(/\./g, '').replace(',', '.') : text.replace(/,/g, '');
  } else if (lastComma > -1) {
    const parts = text.split(',');
    const decimals = parts[parts.length - 1];
    text = parts.length === 2 && decimals.length <= 2 ? `${parts[0]}.${decimals}` : text.replace(/,/g, '');
  } else if (lastDot > -1) {
    const parts = text.split('.');
    const decimals = parts[parts.length - 1];
    const isThousands = parts.length > 2 || (decimals.length === 3 && parts[0].length > 0 && !/^0+$/.test(parts[0]));
    if (isThousands) text = text.replace(/\./g, '');
  }

  const numeric = Number(text);
  if (!Number.isFinite(numeric)) throw new AppError('VALOR_INVALIDO', `O ${field} informado é inválido.`);
  const cents = Math.round(numeric * 100);
  return negative ? -cents : cents;
}

/**
 * Formata centavos como moeda brasileira.
 * @param {number} cents
 * @returns {string} ex.: "R$ 1.234,56"
 */
function formatMoney(cents) {
  const value = Number.isFinite(cents) ? Math.round(cents) : 0;
  const negative = value < 0;
  const absolute = Math.abs(value);
  const reais = String(Math.floor(absolute / 100));
  const decimals = String(absolute % 100).padStart(2, '0');
  const grouped = reais.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${negative ? '-' : ''}R$ ${grouped},${decimals}`;
}

/** Formata centavos para campos de formulário (sem símbolo), ex.: "12,50". */
function formatMoneyInput(cents) {
  const value = Number.isFinite(cents) ? Math.round(cents) : 0;
  const negative = value < 0;
  const absolute = Math.abs(value);
  return `${negative ? '-' : ''}${Math.floor(absolute / 100)},${String(absolute % 100).padStart(2, '0')}`;
}

/** Converte centavos em número decimal (uso em cálculos de relatório). */
function centsToNumber(cents) {
  return (Number.isFinite(cents) ? Math.round(cents) : 0) / 100;
}

/**
 * Converte quantidade digitada ("1,5", "1.5", "0.750") em número.
 * @param {string|number} value
 * @param {string} [field]
 * @returns {number}
 */
function parseQuantity(value, field = 'quantidade') {
  if (value === null || value === undefined || value === '') return 0;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new AppError('QUANTIDADE_INVALIDA', `A ${field} informada é inválida.`);
    return value;
  }
  const text = String(value).trim().replace(/\s/g, '').replace(',', '.');
  const numeric = Number(text);
  if (!Number.isFinite(numeric)) throw new AppError('QUANTIDADE_INVALIDA', `A ${field} informada é inválida.`);
  return numeric;
}

/** Formata quantidade removendo zeros à direita (1.5 → "1,5", 2.000 → "2"). */
function formatQuantity(quantity, unit = '') {
  const value = Number(quantity) || 0;
  const isInteger = Math.abs(value - Math.round(value)) < 1e-9;
  const text = isInteger
    ? String(Math.round(value))
    : value.toFixed(3).replace(/0+$/, '').replace(/\.$/, '').replace('.', ',');
  return unit ? `${text} ${unit}`.trim() : text;
}

/**
 * Total de uma linha: preço × quantidade − desconto do item, em centavos.
 * Quantidades fracionadas (peso) arredondam apenas o resultado final.
 */
function lineTotal(unitPriceCents, quantity, discountCents = 0) {
  const gross = Math.round(unitPriceCents * (Number(quantity) || 0));
  return gross - Math.round(discountCents || 0);
}

module.exports = {
  parseMoney,
  formatMoney,
  formatMoneyInput,
  centsToNumber,
  parseQuantity,
  formatQuantity,
  lineTotal,
};
