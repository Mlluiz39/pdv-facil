'use strict';

const { now } = require('../util/datetime');

/**
 * Registra uma ação relevante para auditoria (quem fez, quando, sobre o quê).
 * @param {import('../db').Database} db
 * @param {{entity: string, entityId?: number|null, action: string, details?: object, userId?: number|null}} entry
 */
function audit(db, { entity, entityId = null, action, details, userId = null }) {
  db.run(
    'INSERT INTO audit_log (entity, entity_id, action, details, user_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    entity,
    entityId === undefined ? null : entityId,
    action,
    details ? JSON.stringify(details) : null,
    userId === undefined ? null : userId,
    now(),
  );
}

/**
 * Lê o histórico de auditoria de um registro.
 * @param {import('../db').Database} db
 * @param {string} entity
 * @param {number} entityId
 */
function historyFor(db, entity, entityId) {
  return db
    .all(
      `SELECT a.*, u.name AS user_name
         FROM audit_log a
         LEFT JOIN users u ON u.id = a.user_id
        WHERE a.entity = ? AND a.entity_id = ?
        ORDER BY a.id DESC
        LIMIT 100`,
      entity,
      entityId,
    )
    .map((row) => ({ ...row, details: safeParse(row.details) }));
}

function safeParse(text) {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
}

module.exports = { audit, historyFor };
