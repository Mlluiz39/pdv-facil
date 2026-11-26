'use strict';

const { assert } = require('../util/errors');
const { now } = require('../util/datetime');
const { parseMoney, parseQuantity, formatMoney, formatQuantity } = require('../util/money');
const { UNITS, STOCK_MOVEMENT_LABELS, CATEGORY_COLORS } = require('../util/constants');
const { audit } = require('./audit');

/**
 * Cadastro de produtos, categorias e movimentação de estoque.
 *
 * Estoque nunca é escrito diretamente: toda alteração gera uma linha em
 * stock_movements com saldo resultante, motivo e usuário responsável.
 */

const SORTS = {
  name: 'p.name COLLATE NOCASE ASC',
  price_asc: 'p.price ASC',
  price_desc: 'p.price DESC',
  stock_asc: 'p.stock ASC',
  stock_desc: 'p.stock DESC',
  recent: 'p.updated_at DESC, p.id DESC',
};

function categoryColor(name, fallbackIndex = 0) {
  if (!name) return CATEGORY_COLORS[fallbackIndex % CATEGORY_COLORS.length];
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) hash = (hash * 31 + name.charCodeAt(i)) % 9973;
  return CATEGORY_COLORS[hash % CATEGORY_COLORS.length];
}

/** Normaliza a linha do banco para o formato consumido pela interface. */
function mapProduct(row) {
  if (!row) return null;
  const lowStockAlert = Number(row.low_stock_alert ?? 1) === 1;
  const stock = Number(row.stock) || 0;
  const minStock = Number(row.min_stock) || 0;
  return {
    id: row.id,
    name: row.name,
    barcode: row.barcode || '',
    unit: row.unit || 'UN',
    priceCents: row.price,
    price: formatMoney(row.price),
    costCents: row.cost,
    stock,
    stockLabel: formatQuantity(stock, row.unit || ''),
    minStock,
    minStockLabel: formatQuantity(minStock, row.unit || ''),
    active: Boolean(row.active),
    categoryId: row.category_id || null,
    categoryName: row.category_name || 'Sem categoria',
    categoryColor: row.category_color || categoryColor(row.category_name),
    isLowStock: lowStockAlert && stock <= minStock,
    isOutOfStock: stock <= 0,
    marginPercent:
      row.price > 0 && row.cost > 0 ? Number((((row.price - row.cost) / row.price) * 100).toFixed(1)) : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const PRODUCT_SELECT = `
  SELECT p.*, c.name AS category_name, c.color AS category_color,
         (SELECT value FROM settings WHERE key = 'low_stock_alert') AS low_stock_alert
    FROM products p
    LEFT JOIN categories c ON c.id = p.category_id
`;

/**
 * Lista produtos com filtros usados pela tela de cadastro e pela busca do PDV.
 * @param {import('../db').Database} db
 * @param {{search?: string, categoryId?: number|null, active?: boolean|null, stock?: 'low'|'out'|'available'|null, sort?: string, limit?: number, offset?: number}} [filters]
 */
function list(db, filters = {}) {
  const where = [];
  const params = [];

  const search = String(filters.search || '').trim();
  if (search) {
    where.push('(p.name LIKE ? OR p.barcode LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }
  if (filters.categoryId) {
    where.push('p.category_id = ?');
    params.push(Number(filters.categoryId));
  }
  if (filters.active === true) where.push('p.active = 1');
  if (filters.active === false) where.push('p.active = 0');

  if (filters.stock === 'low') where.push('p.stock <= p.min_stock');
  if (filters.stock === 'out') where.push('p.stock <= 0');
  if (filters.stock === 'available') where.push('p.stock > 0');

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const orderSql = SORTS[filters.sort] || SORTS.name;
  const limit = Math.min(Math.max(Number(filters.limit) || 300, 1), 1000);
  const offset = Math.max(Number(filters.offset) || 0, 0);

  const rows = db.all(`${PRODUCT_SELECT} ${whereSql} ORDER BY ${orderSql} LIMIT ? OFFSET ?`, ...params, limit, offset);
  const total = Number(db.value(`SELECT COUNT(*) FROM products p ${whereSql}`, ...params) || 0);

  return { items: rows.map(mapProduct), total, limit, offset };
}

/** Busca rápida usada pelo campo de código de barras / nome do PDV. */
function search(db, term, limit = 12) {
  const text = String(term || '').trim();
  if (!text) return [];
  const like = `%${text}%`;
  const begins = `${text}%`;
  return db
    .all(
      `${PRODUCT_SELECT}
       WHERE p.active = 1 AND (p.barcode = ? OR p.name LIKE ?)
       ORDER BY CASE WHEN p.barcode = ? THEN 0 WHEN p.name LIKE ? THEN 1 ELSE 2 END, p.name COLLATE NOCASE
       LIMIT ?`,
      text,
      like,
      text,
      begins,
      Math.min(Math.max(Number(limit) || 12, 1), 50),
    )
    .map(mapProduct);
}

/** Produto ativo pelo código de barras (leitor). */
function byBarcode(db, barcode) {
  const code = String(barcode || '').trim();
  if (!code) return null;
  const row = db.get(`${PRODUCT_SELECT} WHERE p.barcode = ?`, code);
  if (!row) return null;
  return mapProduct(row);
}

function get(db, id) {
  const row = db.get(`${PRODUCT_SELECT} WHERE p.id = ?`, Number(id));
  assert(row, 'PRODUTO_NAO_ENCONTRADO', 'Produto não encontrado.');
  return mapProduct(row);
}

function normalizeBarcode(value) {
  const text = String(value || '').trim().replace(/\s/g, '');
  if (!text) return null;
  assert(text.length <= 64, 'CODIGO_INVALIDO', 'O código de barras deve ter até 64 caracteres.');
  assert(/^[0-9A-Za-z._-]+$/.test(text), 'CODIGO_INVALIDO', 'O código de barras deve conter apenas números e letras.');
  return text;
}

function validateUnit(unit) {
  const text = String(unit || 'UN').trim().toUpperCase();
  assert(
    UNITS.some((option) => option.id === text),
    'UNIDADE_INVALIDA',
    'Unidade de medida inválida.',
  );
  return text;
}

function assertBarcodeFree(db, barcode, ignoreId = null) {
  if (!barcode) return;
  const existing = db.get('SELECT id, name FROM products WHERE barcode = ? AND id <> ?', barcode, ignoreId || 0);
  assert(!existing, 'CODIGO_DUPLICADO', `O código ${barcode} já está cadastrado para "${existing?.name}".`);
}

/** Registra movimentação de estoque e atualiza o saldo do produto. */
function recordMovement(db, { productId, type, quantity, reason, userId, saleId = null }) {
  const product = db.get('SELECT id, stock, unit FROM products WHERE id = ?', productId);
  assert(product, 'PRODUTO_NAO_ENCONTRADO', 'Produto não encontrado.');
  const balanceAfter = Number((Number(product.stock) + Number(quantity)).toFixed(4));
  db.run(
    `INSERT INTO stock_movements (product_id, type, quantity, balance_after, reason, user_id, sale_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    productId,
    type,
    quantity,
    balanceAfter,
    reason || null,
    userId ?? null,
    saleId,
    now(),
  );
  db.run('UPDATE products SET stock = ?, updated_at = ? WHERE id = ?', balanceAfter, now(), productId);
  return balanceAfter;
}

/**
 * Cria produto.
 * @param {import('../db').Database} db
 * @param {object} input
 * @param {{id: number}} user
 */
function create(db, input, user) {
  const name = String(input.name || '').trim();
  assert(name.length >= 2, 'NOME_OBRIGATORIO', 'Informe o nome do produto.');
  const price = parseMoney(input.price, 'preço');
  assert(price >= 0, 'PRECO_INVALIDO', 'O preço não pode ser negativo.');
  const cost = parseMoney(input.cost, 'custo');
  assert(cost >= 0, 'CUSTO_INVALIDO', 'O custo não pode ser negativo.');
  const unit = validateUnit(input.unit);
  const barcode = normalizeBarcode(input.barcode);
  assertBarcodeFree(db, barcode);
  const minStock = Math.max(0, parseQuantity(input.minStock ?? 0, 'estoque mínimo'));
  const initialStock = parseQuantity(input.stock ?? 0, 'estoque inicial');

  const categoryId = input.categoryId ? Number(input.categoryId) : null;
  if (categoryId) {
    assert(db.get('SELECT id FROM categories WHERE id = ?', categoryId), 'CATEGORIA_INVALIDA', 'Categoria não encontrada.');
  }

  const timestamp = now();
  let productId = 0;
  db.transaction(() => {
    const result = db.run(
      `INSERT INTO products (name, barcode, category_id, unit, price, cost, stock, min_stock, active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?, 1, ?, ?)`,
      name,
      barcode,
      categoryId,
      unit,
      price,
      cost,
      minStock,
      timestamp,
      timestamp,
    );
    productId = Number(result.lastInsertRowid);
    if (initialStock !== 0) {
      recordMovement(db, {
        productId,
        type: 'entrada',
        quantity: initialStock,
        reason: 'Estoque inicial do cadastro',
        userId: user?.id ?? null,
      });
    }
    audit(db, {
      entity: 'product',
      entityId: productId,
      action: 'create',
      details: { name, price, stock: initialStock },
      userId: user?.id ?? null,
    });
  });

  return get(db, productId);
}

/**
 * Atualiza dados cadastrais (estoque tem fluxo próprio).
 */
function update(db, input, user) {
  const current = get(db, input.id);
  const name = input.name === undefined ? current.name : String(input.name).trim();
  assert(name.length >= 2, 'NOME_OBRIGATORIO', 'Informe o nome do produto.');
  const price = input.price === undefined ? current.priceCents : parseMoney(input.price, 'preço');
  assert(price >= 0, 'PRECO_INVALIDO', 'O preço não pode ser negativo.');
  const cost = input.cost === undefined ? current.costCents : parseMoney(input.cost, 'custo');
  assert(cost >= 0, 'CUSTO_INVALIDO', 'O custo não pode ser negativo.');
  const unit = validateUnit(input.unit === undefined ? current.unit : input.unit);
  const barcode = input.barcode === undefined ? current.barcode || null : normalizeBarcode(input.barcode);
  assertBarcodeFree(db, barcode, current.id);
  const minStock =
    input.minStock === undefined ? current.minStock : Math.max(0, parseQuantity(input.minStock, 'estoque mínimo'));
  const categoryId = input.categoryId === undefined ? current.categoryId : input.categoryId ? Number(input.categoryId) : null;
  if (categoryId) {
    assert(db.get('SELECT id FROM categories WHERE id = ?', categoryId), 'CATEGORIA_INVALIDA', 'Categoria não encontrada.');
  }
  const active = input.active === undefined ? current.active : Boolean(input.active);

  db.transaction(() => {
    db.run(
      `UPDATE products
          SET name = ?, barcode = ?, category_id = ?, unit = ?, price = ?, cost = ?, min_stock = ?, active = ?, updated_at = ?
        WHERE id = ?`,
      name,
      barcode,
      categoryId,
      unit,
      price,
      cost,
      minStock,
      active ? 1 : 0,
      now(),
      current.id,
    );
    audit(db, {
      entity: 'product',
      entityId: current.id,
      action: 'update',
      details: {
        name,
        from: { price: current.priceCents, cost: current.costCents, unit: current.unit, active: current.active },
        to: { price, cost, unit, active },
      },
      userId: user?.id ?? null,
    });
  });

  return get(db, current.id);
}

/**
 * Ajuste de estoque auditado.
 * @param {import('../db').Database} db
 * @param {{productId: number, mode: 'ajuste'|'entrada'|'saida', quantity: number|string, reason: string}} input
 * @param {{id: number}} user
 */
function adjustStock(db, input, user) {
  const product = get(db, input.productId);
  const mode = ['ajuste', 'entrada', 'saida', 'inventario'].includes(input.mode) ? input.mode : 'ajuste';
  const quantity = parseQuantity(input.quantity, 'quantidade');
  assert(quantity >= 0 || mode === 'ajuste', 'QUANTIDADE_INVALIDA', 'A quantidade informada é inválida.');
  const reason = String(input.reason || '').trim();
  assert(reason.length >= 3, 'MOTIVO_OBRIGATORIO', 'Descreva o motivo do ajuste de estoque.');

  let delta = 0;
  let type = 'ajuste';
  if (mode === 'entrada') {
    delta = Math.abs(quantity);
    assert(delta > 0, 'QUANTIDADE_INVALIDA', 'Informe uma quantidade maior que zero.');
    type = 'entrada';
  } else if (mode === 'saida') {
    delta = -Math.abs(quantity);
    assert(delta < 0, 'QUANTIDADE_INVALIDA', 'Informe uma quantidade maior que zero.');
    type = 'saida';
  } else {
    // Ajuste absoluto (inventário): define o saldo final.
    assert(quantity >= 0, 'QUANTIDADE_INVALIDA', 'O estoque não pode ficar negativo.');
    delta = Number((quantity - product.stock).toFixed(4));
    type = mode === 'inventario' ? 'inventario' : 'ajuste';
  }

  assert(delta !== 0, 'SEM_ALTERACAO', 'A quantidade informada não altera o estoque atual.');

  db.transaction(() => {
    const balance = recordMovement(db, {
      productId: product.id,
      type,
      quantity: delta,
      reason,
      userId: user?.id ?? null,
    });
    audit(db, {
      entity: 'product',
      entityId: product.id,
      action: 'stock_adjust',
      details: { mode, delta, balance, reason },
      userId: user?.id ?? null,
    });
  });

  return get(db, product.id);
}

/** Histórico de movimentações de um produto. */
function movements(db, productId, limit = 100) {
  return db
    .all(
      `SELECT m.*, u.name AS user_name
         FROM stock_movements m
         LEFT JOIN users u ON u.id = m.user_id
        WHERE m.product_id = ?
        ORDER BY m.id DESC
        LIMIT ?`,
      Number(productId),
      Math.min(Math.max(Number(limit) || 100, 1), 500),
    )
    .map((row) => ({
      id: row.id,
      type: row.type,
      typeLabel: STOCK_MOVEMENT_LABELS[row.type] || row.type,
      quantity: Number(row.quantity),
      quantityLabel: `${row.quantity > 0 ? '+' : ''}${formatQuantity(row.quantity)}`,
      balanceAfter: Number(row.balance_after),
      balanceLabel: formatQuantity(row.balance_after),
      reason: row.reason || '',
      userName: row.user_name || 'Sistema',
      saleId: row.sale_id || null,
      createdAt: row.created_at,
    }));
}

/** Remove produto sem histórico de vendas; caso contrário apenas desativa. */
function remove(db, id, user) {
  const product = get(db, id);
  const sold = Number(db.value('SELECT COUNT(*) FROM sale_items WHERE product_id = ?', product.id) || 0);
  const moved = Number(
    db.value("SELECT COUNT(*) FROM stock_movements WHERE product_id = ? AND type IN ('venda','cancelamento')", product.id) || 0,
  );

  if (sold > 0 || moved > 0) {
    db.run('UPDATE products SET active = 0, updated_at = ? WHERE id = ?', now(), product.id);
    audit(db, {
      entity: 'product',
      entityId: product.id,
      action: 'deactivate',
      details: { reason: 'histórico de vendas preservado' },
      userId: user?.id ?? null,
    });
    return { deleted: false, product: get(db, product.id) };
  }

  db.transaction(() => {
    db.run('DELETE FROM stock_movements WHERE product_id = ?', product.id);
    db.run('DELETE FROM products WHERE id = ?', product.id);
    audit(db, {
      entity: 'product',
      entityId: product.id,
      action: 'delete',
      details: { name: product.name },
      userId: user?.id ?? null,
    });
  });
  return { deleted: true, product };
}

/** Produtos com estoque baixo/zerado para os alertas do painel. */
function lowStock(db, limit = 12) {
  return db
    .all(
      `${PRODUCT_SELECT}
        WHERE p.active = 1 AND p.stock <= p.min_stock
        ORDER BY (p.stock - p.min_stock) ASC, p.stock ASC
        LIMIT ?`,
      Math.min(Math.max(Number(limit) || 12, 1), 100),
    )
    .map(mapProduct);
}

/** Indicadores do catálogo (usados no topo da tela de produtos). */
function stats(db) {
  const row = db.get(
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN active = 1 THEN 1 ELSE 0 END) AS active,
            SUM(CASE WHEN active = 1 AND stock <= min_stock THEN 1 ELSE 0 END) AS low,
            SUM(CASE WHEN active = 1 AND stock <= 0 THEN 1 ELSE 0 END) AS out_of_stock,
            SUM(CASE WHEN active = 1 THEN stock * cost ELSE 0 END) AS stock_cost,
            SUM(CASE WHEN active = 1 THEN stock * price ELSE 0 END) AS stock_value
       FROM products`,
  );
  return {
    total: Number(row?.total || 0),
    active: Number(row?.active || 0),
    lowStock: Number(row?.low || 0),
    outOfStock: Number(row?.out_of_stock || 0),
    stockCostCents: Math.round(Number(row?.stock_cost || 0)),
    stockValueCents: Math.round(Number(row?.stock_value || 0)),
  };
}

// ---------------------------------------------------------------- categorias

function listCategories(db) {
  return db
    .all(
      `SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.active = 1) AS product_count
         FROM categories c
        ORDER BY c.name COLLATE NOCASE`,
    )
    .map((row) => ({
      id: row.id,
      name: row.name,
      color: row.color || categoryColor(row.name),
      productCount: Number(row.product_count) || 0,
    }));
}

function createCategory(db, input, user) {
  const name = String(input.name || '').trim();
  assert(name.length >= 2, 'NOME_OBRIGATORIO', 'Informe o nome da categoria.');
  assert(!db.get('SELECT id FROM categories WHERE name = ?', name), 'CATEGORIA_DUPLICADA', `A categoria "${name}" já existe.`);
  const result = db.run(
    'INSERT INTO categories (name, color, created_at) VALUES (?, ?, ?)',
    name,
    input.color || categoryColor(name),
    now(),
  );
  audit(db, { entity: 'category', entityId: Number(result.lastInsertRowid), action: 'create', details: { name }, userId: user?.id ?? null });
  return listCategories(db).find((category) => category.id === Number(result.lastInsertRowid));
}

function updateCategory(db, input, user) {
  const id = Number(input.id);
  const row = db.get('SELECT * FROM categories WHERE id = ?', id);
  assert(row, 'CATEGORIA_NAO_ENCONTRADA', 'Categoria não encontrada.');
  const name = input.name === undefined ? row.name : String(input.name).trim();
  assert(name.length >= 2, 'NOME_OBRIGATORIO', 'Informe o nome da categoria.');
  const duplicated = db.get('SELECT id FROM categories WHERE name = ? AND id <> ?', name, id);
  assert(!duplicated, 'CATEGORIA_DUPLICADA', `A categoria "${name}" já existe.`);
  db.run('UPDATE categories SET name = ?, color = ? WHERE id = ?', name, input.color || row.color, id);
  audit(db, { entity: 'category', entityId: id, action: 'update', details: { name }, userId: user?.id ?? null });
  return listCategories(db).find((category) => category.id === id);
}

function removeCategory(db, id, user) {
  const row = db.get('SELECT * FROM categories WHERE id = ?', Number(id));
  assert(row, 'CATEGORIA_NAO_ENCONTRADA', 'Categoria não encontrada.');
  const inUse = Number(db.value('SELECT COUNT(*) FROM products WHERE category_id = ?', row.id) || 0);
  assert(!inUse, 'CATEGORIA_EM_USO', `Esta categoria possui ${inUse} produto(s) vinculado(s).`);
  db.run('DELETE FROM categories WHERE id = ?', row.id);
  audit(db, { entity: 'category', entityId: row.id, action: 'delete', details: { name: row.name }, userId: user?.id ?? null });
  return { deleted: true };
}

module.exports = {
  list,
  search,
  byBarcode,
  get,
  create,
  update,
  adjustStock,
  movements,
  remove,
  lowStock,
  stats,
  listCategories,
  createCategory,
  updateCategory,
  removeCategory,
  mapProduct,
  recordMovement,
};
