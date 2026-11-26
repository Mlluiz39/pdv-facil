'use strict';

const { assert } = require('../util/errors');
const { now, formatDate } = require('../util/datetime');
const { formatMoney } = require('../util/money');
const { audit } = require('./audit');

/**
 * Cadastro de clientes e indicadores de compra.
 */

function mapCustomer(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    document: row.document || '',
    phone: row.phone || '',
    email: row.email || '',
    address: row.address || '',
    notes: row.notes || '',
    active: Boolean(row.active),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    purchases: Number(row.purchases || 0),
    totalSpentCents: Math.round(Number(row.total_spent || 0)),
    totalSpent: formatMoney(Math.round(Number(row.total_spent || 0))),
    lastPurchaseAt: row.last_purchase || null,
    lastPurchaseLabel: row.last_purchase ? formatDate(String(row.last_purchase).slice(0, 10)) : '—',
    initials: initials(row.name),
  };
}

function initials(name) {
  return String(name || '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}

const CUSTOMER_SELECT = `
  SELECT c.*,
         (SELECT COUNT(*) FROM sales s WHERE s.customer_id = c.id AND s.status = 'concluida') AS purchases,
         (SELECT COALESCE(SUM(s.total), 0) FROM sales s WHERE s.customer_id = c.id AND s.status = 'concluida') AS total_spent,
         (SELECT MAX(s.created_at) FROM sales s WHERE s.customer_id = c.id AND s.status = 'concluida') AS last_purchase
    FROM customers c
`;

/**
 * @param {import('../db').Database} db
 * @param {{search?: string, active?: boolean|null, limit?: number, sort?: 'name'|'recent'|'spent'}} [filters]
 */
function list(db, filters = {}) {
  const where = [];
  const params = [];
  const search = String(filters.search || '').trim();
  if (search) {
    where.push('(c.name LIKE ? OR c.document LIKE ? OR c.phone LIKE ? OR c.email LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
  }
  if (filters.active === true) where.push('c.active = 1');
  if (filters.active === false) where.push('c.active = 0');

  const orderBy = {
    name: 'c.name COLLATE NOCASE',
    recent: 'last_purchase DESC NULLS LAST, c.name COLLATE NOCASE',
    spent: 'total_spent DESC, c.name COLLATE NOCASE',
  }[filters.sort] || 'c.name COLLATE NOCASE';

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = db.all(
    `${CUSTOMER_SELECT} ${whereSql} ORDER BY ${orderBy} LIMIT ?`,
    ...params,
    Math.min(Math.max(Number(filters.limit) || 300, 1), 1000),
  );
  const total = Number(db.value(`SELECT COUNT(*) FROM customers c ${whereSql}`, ...params) || 0);
  return { items: rows.map(mapCustomer), total };
}

function get(db, id) {
  const row = db.get(`${CUSTOMER_SELECT} WHERE c.id = ?`, Number(id));
  assert(row, 'CLIENTE_NAO_ENCONTRADO', 'Cliente não encontrado.');
  const customer = mapCustomer(row);
  const recentSales = db.all(
    `SELECT id, number, total, created_at, status
       FROM sales
      WHERE customer_id = ?
      ORDER BY created_at DESC
      LIMIT 10`,
    customer.id,
  );
  return {
    ...customer,
    recentSales: recentSales.map((sale) => ({
      id: sale.id,
      number: sale.number,
      total: formatMoney(sale.total),
      totalCents: sale.total,
      createdAt: sale.created_at,
      createdAtLabel: formatDate(String(sale.created_at).slice(0, 10)),
      status: sale.status,
    })),
  };
}

/** Busca por nome/documento para o seletor rápido do PDV. */
function search(db, term, limit = 10) {
  const text = String(term || '').trim();
  if (!text) return list(db, { active: true, limit }).items;
  return list(db, { search: text, active: true, limit }).items;
}

function validate(db, input, ignoreId = null) {
  const name = String(input.name || '').trim();
  assert(name.length >= 3, 'NOME_OBRIGATORIO', 'Informe o nome do cliente.');
  const document = String(input.document || '').trim();
  assert(document.length <= 24, 'DOCUMENTO_INVALIDO', 'Documento muito longo.');
  if (document) {
    const duplicated = db.get('SELECT id, name FROM customers WHERE document = ? AND id <> ?', document, ignoreId || 0);
    assert(!duplicated, 'DOCUMENTO_DUPLICADO', `O documento ${document} já pertence a "${duplicated?.name}".`);
  }
  const email = String(input.email || '').trim();
  if (email) {
    assert(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 'EMAIL_INVALIDO', 'Informe um e-mail válido.');
  }
  return {
    name,
    document: document || null,
    phone: String(input.phone || '').trim() || null,
    email: email || null,
    address: String(input.address || '').trim() || null,
    notes: String(input.notes || '').trim() || null,
    active: input.active === undefined ? true : Boolean(input.active),
  };
}

function create(db, input, user) {
  const data = validate(db, input);
  const timestamp = now();
  const result = db.run(
    `INSERT INTO customers (name, document, phone, email, address, notes, active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    data.name,
    data.document,
    data.phone,
    data.email,
    data.address,
    data.notes,
    data.active ? 1 : 0,
    timestamp,
    timestamp,
  );
  const id = Number(result.lastInsertRowid);
  audit(db, { entity: 'customer', entityId: id, action: 'create', details: { name: data.name }, userId: user?.id ?? null });
  return get(db, id);
}

function update(db, input, user) {
  const current = get(db, input.id);
  const data = validate(db, { ...current, ...input }, current.id);
  db.run(
    `UPDATE customers SET name = ?, document = ?, phone = ?, email = ?, address = ?, notes = ?, active = ?, updated_at = ?
      WHERE id = ?`,
    data.name,
    data.document,
    data.phone,
    data.email,
    data.address,
    data.notes,
    data.active ? 1 : 0,
    now(),
    current.id,
  );
  audit(db, {
    entity: 'customer',
    entityId: current.id,
    action: 'update',
    details: { name: data.name, active: data.active },
    userId: user?.id ?? null,
  });
  return get(db, current.id);
}

/** Cliente com vendas não pode ser excluído: apenas desativado. */
function remove(db, id, user) {
  const customer = get(db, Number(id));
  const sales = Number(db.value('SELECT COUNT(*) FROM sales WHERE customer_id = ?', customer.id) || 0);
  if (sales > 0) {
    db.run('UPDATE customers SET active = 0, updated_at = ? WHERE id = ?', now(), customer.id);
    audit(db, {
      entity: 'customer',
      entityId: customer.id,
      action: 'deactivate',
      details: { reason: 'cliente possui vendas' },
      userId: user?.id ?? null,
    });
    return { deleted: false, customer: get(db, customer.id) };
  }
  db.run('DELETE FROM customers WHERE id = ?', customer.id);
  audit(db, { entity: 'customer', entityId: customer.id, action: 'delete', details: { name: customer.name }, userId: user?.id ?? null });
  return { deleted: true, customer };
}

function stats(db) {
  const row = db.get(
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN active = 1 THEN 1 ELSE 0 END) AS active,
            (SELECT COUNT(DISTINCT customer_id) FROM sales WHERE customer_id IS NOT NULL AND status = 'concluida') AS buyers
       FROM customers`,
  );
  return {
    total: Number(row?.total || 0),
    active: Number(row?.active || 0),
    buyers: Number(row?.buyers || 0),
  };
}

module.exports = { list, get, search, create, update, remove, stats, mapCustomer };
