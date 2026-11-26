'use strict';

const { now } = require('../util/datetime');
const { audit } = require('./audit');

/**
 * Configurações da loja e do PDV (chave/valor em texto).
 * Chaves conhecidas estão em DEFAULT_SETTINGS (src/db/index.js).
 */

/** @returns {Record<string, string>} */
function getAll(db) {
  const rows = db.all('SELECT key, value FROM settings');
  return Object.fromEntries(rows.map((row) => [row.key, row.value]));
}

/** @returns {string|undefined} */
function get(db, key) {
  const row = db.get('SELECT value FROM settings WHERE key = ?', key);
  return row ? row.value : undefined;
}

function getBool(db, key, fallback = false) {
  const value = get(db, key);
  if (value === undefined) return fallback;
  return value === '1' || value === 'true';
}

function getNumber(db, key, fallback = 0) {
  const value = Number(get(db, key));
  return Number.isFinite(value) ? value : fallback;
}

/**
 * Atualiza um conjunto de configurações.
 * @param {import('../db').Database} db
 * @param {Record<string, string|number|boolean>} patch
 * @param {{id: number}} user
 */
function update(db, patch, user) {
  const allowed = [
    'store_name',
    'store_document',
    'store_address',
    'store_phone',
    'store_slogan',
    'receipt_footer',
    'low_stock_alert',
    'allow_negative_stock',
    'cash_required_for_sale',
    'operator_can_discount',
    'max_discount_percent',
    'auto_print_receipt',
  ];
  const timestamp = now();
  const changed = {};

  db.transaction(() => {
    for (const [key, rawValue] of Object.entries(patch || {})) {
      if (!allowed.includes(key)) continue;
      const value = typeof rawValue === 'boolean' ? (rawValue ? '1' : '0') : String(rawValue ?? '').trim();
      db.run(
        `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        key,
        value,
        timestamp,
      );
      changed[key] = value;
    }
    if (Object.keys(changed).length) {
      audit(db, { entity: 'settings', action: 'update', details: changed, userId: user?.id ?? null });
    }
  });

  return getAll(db);
}

module.exports = { getAll, get, getBool, getNumber, update };
