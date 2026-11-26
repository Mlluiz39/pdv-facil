'use strict';

const { AppError, assert } = require('../util/errors');
const { now, today, formatDateTime, formatDate, formatTime } = require('../util/datetime');
const { formatMoney, formatQuantity, parseMoney, parseQuantity } = require('../util/money');
const { PAYMENT_IDS, SALE_STATUS_LABELS, paymentMethod } = require('../util/constants');
const { audit } = require('./audit');
const settings = require('./settings');
const cash = require('./cash');

/**
 * Vendas: registro, consulta, cancelamento e dados do comprovante.
 *
 * Uma venda só é gravada dentro de uma transação: venda, itens, baixa de
 * estoque e movimentação de caixa entram juntos ou não entram.
 */

/** Métodos que exigem valor exato (não há troco). */
function allowsChange(methodId) {
  return Boolean(paymentMethod(methodId).change);
}

function nextNumber(db, dateString = today()) {
  const prefix = String(dateString).replace(/-/g, '');
  const row = db.get('SELECT number FROM sales WHERE number LIKE ? ORDER BY number DESC LIMIT 1', `PDV-${prefix}-%`);
  const lastSeq = row ? Number(String(row.number).split('-').pop()) || 0 : 0;
  return `PDV-${prefix}-${String(lastSeq + 1).padStart(4, '0')}`;
}

function mapItem(row) {
  return {
    id: row.id,
    productId: row.product_id,
    productName: row.product_name,
    barcode: row.barcode || '',
    unit: row.unit,
    quantity: Number(row.quantity),
    quantityLabel: formatQuantity(row.quantity, row.unit),
    unitPriceCents: row.unit_price,
    unitPrice: formatMoney(row.unit_price),
    discountCents: row.discount,
    discount: formatMoney(row.discount),
    totalCents: row.total,
    total: formatMoney(row.total),
  };
}

function mapSale(row, items = []) {
  if (!row) return null;
  return {
    id: row.id,
    number: row.number,
    shortNumber: `#${String(row.number).split('-').pop()}`,
    status: row.status,
    statusLabel: SALE_STATUS_LABELS[row.status] || row.status,
    sessionId: row.session_id,
    customerId: row.customer_id || null,
    customerName: row.customer_name || 'Consumidor final',
    userId: row.user_id,
    userName: row.user_name || '—',
    subtotalCents: row.subtotal,
    subtotal: formatMoney(row.subtotal),
    discountCents: row.discount,
    discount: formatMoney(row.discount),
    totalCents: row.total,
    total: formatMoney(row.total),
    paymentMethod: row.payment_method,
    paymentLabel: paymentMethod(row.payment_method).label,
    paymentTone: paymentMethod(row.payment_method).tone,
    amountPaidCents: row.amount_paid,
    amountPaid: formatMoney(row.amount_paid),
    changeCents: row.change_amount,
    change: formatMoney(row.change_amount),
    itemCount: Number(row.item_count ?? items.length ?? 0),
    createdAt: row.created_at,
    createdAtLabel: formatDateTime(row.created_at),
    dateLabel: formatDate(String(row.created_at).slice(0, 10)),
    timeLabel: formatTime(row.created_at),
    canceledAt: row.canceled_at || null,
    canceledAtLabel: row.canceled_at ? formatDateTime(row.canceled_at) : null,
    canceledBy: row.canceled_by || null,
    canceledByName: row.canceled_by_name || null,
    cancelReason: row.cancel_reason || '',
    note: row.note || '',
    items,
  };
}

const SALE_SELECT = `
  SELECT s.*, u.name AS user_name, c.name AS customer_name, cb.name AS canceled_by_name,
         (SELECT COALESCE(SUM(1), 0) FROM sale_items i WHERE i.sale_id = s.id) AS item_count
    FROM sales s
    LEFT JOIN users u ON u.id = s.user_id
    LEFT JOIN customers c ON c.id = s.customer_id
    LEFT JOIN users cb ON cb.id = s.canceled_by
`;

/**
 * Registra uma venda.
 * @param {import('../db').Database} db
 * @param {{items: Array<{productId?: number, barcode?: string, quantity: number|string, unitPrice?: number|string, discount?: number|string}>, customerId?: number|null, discount?: number|string, paymentMethod: string, amountPaid?: number|string, note?: string}} input
 * @param {{id: number, role: string}} user
 */
function create(db, input, user) {
  const itemsInput = Array.isArray(input?.items) ? input.items : [];
  assert(itemsInput.length > 0, 'VENDA_SEM_ITENS', 'Adicione ao menos um produto para finalizar a venda.');

  assert(PAYMENT_IDS.includes(input?.paymentMethod), 'PAGAMENTO_INVALIDO', 'Selecione a forma de pagamento.');

  const cashRequired = settings.getBool(db, 'cash_required_for_sale', true);
  const session = cash.openSession(db);
  if (cashRequired) {
    assert(session, 'CAIXA_FECHADO', 'Abra o caixa antes de registrar vendas.');
  }

  const allowNegativeStock = settings.getBool(db, 'allow_negative_stock', false);

  // ---- resolve produtos e valida estoque
  const resolved = [];
  for (const raw of itemsInput) {
    const quantity = parseQuantity(raw.quantity ?? 1, 'quantidade');
    assert(quantity > 0, 'QUANTIDADE_INVALIDA', 'A quantidade deve ser maior que zero.');

    let product = null;
    if (raw.productId) {
      product = db.get('SELECT * FROM products WHERE id = ?', Number(raw.productId));
    } else if (raw.barcode) {
      product = db.get('SELECT * FROM products WHERE barcode = ?', String(raw.barcode).trim());
    }
    assert(product, 'PRODUTO_NAO_ENCONTRADO', 'Um dos produtos da venda não foi encontrado.');
    assert(product.active, 'PRODUTO_INATIVO', `O produto "${product.name}" está inativo.`);

    const hasCustomPrice = raw.unitPrice !== undefined && raw.unitPrice !== null && raw.unitPrice !== '';
    if (hasCustomPrice) {
      assert(user.role === 'admin', 'PERMISSAO_NEGADA', 'Apenas administradores podem alterar o preço na venda.');
    }
    const unitPrice = hasCustomPrice ? Math.max(0, parseMoney(raw.unitPrice, 'preço')) : product.price;

    const itemDiscount = Math.max(0, parseMoney(raw.discount ?? 0, 'desconto do item'));
    const gross = Math.round(unitPrice * quantity);
    assert(itemDiscount <= gross, 'DESCONTO_INVALIDO', `O desconto do item "${product.name}" é maior que o valor.`);

    resolved.push({
      product,
      quantity,
      unitPrice,
      discount: itemDiscount,
      total: gross - itemDiscount,
      gross,
    });
  }

  // Soma quantidades por produto para conferir estoque uma única vez.
  const requiredByProduct = new Map();
  for (const item of resolved) {
    const key = item.product.id;
    const entry = requiredByProduct.get(key) || { product: item.product, quantity: 0 };
    entry.quantity += item.quantity;
    requiredByProduct.set(key, entry);
  }
  if (!allowNegativeStock) {
    const insufficient = [...requiredByProduct.values()].filter(
      (entry) => Number(entry.product.stock) < entry.quantity - 1e-9,
    );
    if (insufficient.length) {
      const detail = insufficient
        .map(
          (entry) =>
            `${entry.product.name} (disponível ${formatQuantity(entry.product.stock, entry.product.unit)}, pedido ${formatQuantity(entry.quantity, entry.product.unit)})`,
        )
        .join('; ');
      const error = new AppError('ESTOQUE_INSUFICIENTE', `Estoque insuficiente: ${detail}.`);
      error.details = {
        items: insufficient.map((entry) => ({
          productId: entry.product.id,
          name: entry.product.name,
          available: Number(entry.product.stock),
          required: entry.quantity,
        })),
      };
      throw error;
    }
  }

  // ---- totais e desconto
  const grossSubtotal = resolved.reduce((acc, item) => acc + item.gross, 0);
  const itemsDiscount = resolved.reduce((acc, item) => acc + item.discount, 0);
  const saleDiscount = Math.max(0, parseMoney(input.discount ?? 0, 'desconto'));
  assert(saleDiscount <= grossSubtotal - itemsDiscount, 'DESCONTO_INVALIDO', 'O desconto é maior que o valor da venda.');

  const totalDiscount = itemsDiscount + saleDiscount;
  const subtotal = grossSubtotal;
  const total = subtotal - totalDiscount;

  // Limite de desconto para operadores (configurável).
  if (user.role !== 'admin') {
    const canDiscount = settings.getBool(db, 'operator_can_discount', true);
    assert(canDiscount || totalDiscount === 0, 'PERMISSAO_NEGADA', 'Descontos são permitidos apenas para administradores.');
    const maxPercent = settings.getNumber(db, 'max_discount_percent', 100);
    if (maxPercent < 100 && total > 0) {
      const applied = (totalDiscount / subtotal) * 100;
      assert(applied <= maxPercent + 1e-9, 'DESCONTO_EXCEDIDO', `O desconto máximo permitido é ${maxPercent}% do total.`);
    }
  }

  // ---- pagamento
  const method = String(input.paymentMethod);
  let amountPaid = total;
  let changeAmount = 0;
  if (allowsChange(method)) {
    const informed = input.amountPaid === undefined || input.amountPaid === null || input.amountPaid === ''
      ? total
      : parseMoney(input.amountPaid, 'valor recebido');
    assert(informed >= total, 'PAGAMENTO_INSUFICIENTE', `O valor recebido (${formatMoney(informed)}) é menor que o total (${formatMoney(total)}).`);
    amountPaid = informed;
    changeAmount = informed - total;
  }

  const customerId = input.customerId ? Number(input.customerId) : null;
  if (customerId) {
    const customer = db.get('SELECT id, active FROM customers WHERE id = ?', customerId);
    assert(customer, 'CLIENTE_NAO_ENCONTRADO', 'Cliente não encontrado.');
  }

  const timestamp = now();
  let saleId = 0;

  db.transaction(() => {
    const number = nextNumber(db, timestamp.slice(0, 10));
    const result = db.run(
      `INSERT INTO sales (number, session_id, customer_id, user_id, subtotal, discount, total,
                          payment_method, amount_paid, change_amount, status, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'concluida', ?, ?)`,
      number,
      session ? session.id : null,
      customerId,
      user.id,
      subtotal,
      totalDiscount,
      total,
      method,
      amountPaid,
      changeAmount,
      String(input.note || '').trim() || null,
      timestamp,
    );
    saleId = Number(result.lastInsertRowid);

    for (const item of resolved) {
      db.run(
        `INSERT INTO sale_items (sale_id, product_id, product_name, barcode, unit, quantity, unit_price, unit_cost, discount, total)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        saleId,
        item.product.id,
        item.product.name,
        item.product.barcode || null,
        item.product.unit,
        item.quantity,
        item.unitPrice,
        item.product.cost || 0,
        item.discount,
        item.total,
      );
    }

    // Baixa de estoque (uma movimentação por produto, somando quantidades).
    for (const entry of requiredByProduct.values()) {
      require('./products').recordMovement(db, {
        productId: entry.product.id,
        type: 'venda',
        quantity: -entry.quantity,
        reason: `Venda ${number}`,
        userId: user.id,
        saleId,
      });
    }

    // Dinheiro entra na gaveta pelo valor da venda (o troco já é do cliente).
    if (allowsChange(method) && session) {
      db.run(
        `INSERT INTO cash_movements (session_id, type, amount, description, user_id, sale_id, created_at)
         VALUES (?, 'venda', ?, ?, ?, ?, ?)`,
        session.id,
        total,
        `Venda ${number}`,
        user.id,
        saleId,
        timestamp,
      );
    }

    audit(db, {
      entity: 'sale',
      entityId: saleId,
      action: 'create',
      details: { number, total, method, items: resolved.length },
      userId: user.id,
    });
  });

  return get(db, saleId);
}

/** Venda completa (com itens). */
function get(db, id) {
  const row = db.get(`${SALE_SELECT} WHERE s.id = ?`, Number(id));
  assert(row, 'VENDA_NAO_ENCONTRADA', 'Venda não encontrada.');
  const items = db.all('SELECT * FROM sale_items WHERE sale_id = ? ORDER BY id', row.id).map(mapItem);
  return mapSale(row, items);
}

/**
 * Lista vendas com filtros da tela de histórico.
 * @param {import('../db').Database} db
 * @param {{from?: string, to?: string, status?: string, paymentMethod?: string, userId?: number, customerId?: number, search?: string, sessionId?: number, limit?: number, offset?: number}} [filters]
 */
function list(db, filters = {}) {
  const where = [];
  const params = [];

  if (filters.from) {
    where.push('s.created_at >= ?');
    params.push(`${filters.from} 00:00:00`);
  }
  if (filters.to) {
    where.push('s.created_at <= ?');
    params.push(`${filters.to} 23:59:59`);
  }
  if (filters.status && filters.status !== 'todas') {
    where.push('s.status = ?');
    params.push(filters.status);
  }
  if (filters.paymentMethod && filters.paymentMethod !== 'todas') {
    where.push('s.payment_method = ?');
    params.push(filters.paymentMethod);
  }
  if (filters.userId) {
    where.push('s.user_id = ?');
    params.push(Number(filters.userId));
  }
  if (filters.customerId) {
    where.push('s.customer_id = ?');
    params.push(Number(filters.customerId));
  }
  if (filters.sessionId) {
    where.push('s.session_id = ?');
    params.push(Number(filters.sessionId));
  }
  const search = String(filters.search || '').trim();
  if (search) {
    where.push('(s.number LIKE ? OR c.name LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const limit = Math.min(Math.max(Number(filters.limit) || 60, 1), 500);
  const offset = Math.max(Number(filters.offset) || 0, 0);

  const rows = db.all(
    `${SALE_SELECT} ${whereSql} ORDER BY s.created_at DESC, s.id DESC LIMIT ? OFFSET ?`,
    ...params,
    limit,
    offset,
  );
  const totals = db.get(
    `SELECT COUNT(*) AS count,
            COALESCE(SUM(CASE WHEN s.status = 'concluida' THEN s.total ELSE 0 END), 0) AS total,
            COALESCE(SUM(CASE WHEN s.status = 'cancelada' THEN 1 ELSE 0 END), 0) AS canceled
       FROM sales s LEFT JOIN customers c ON c.id = s.customer_id ${whereSql}`,
    ...params,
  );

  return {
    items: rows.map((row) => mapSale(row)),
    total: Number(totals?.count || 0),
    totalSoldCents: Number(totals?.total || 0),
    totalSold: formatMoney(Number(totals?.total || 0)),
    canceledCount: Number(totals?.canceled || 0),
    limit,
    offset,
  };
}

/**
 * Cancela venda (restrito a administrador e com o caixa da venda aberto).
 * @param {import('../db').Database} db
 * @param {{id: number, reason: string}} input
 * @param {{id: number, role: string}} user
 */
function cancel(db, input, user) {
  assert(user.role === 'admin', 'PERMISSAO_NEGADA', 'Apenas administradores podem cancelar vendas.');
  const sale = get(db, input.id);
  assert(sale.status === 'concluida', 'VENDA_JA_CANCELADA', 'Esta venda já está cancelada.');
  const reason = String(input.reason || '').trim();
  assert(reason.length >= 5, 'MOTIVO_OBRIGATORIO', 'Descreva o motivo do cancelamento (mínimo 5 caracteres).');

  const session = sale.sessionId ? db.get('SELECT * FROM cash_sessions WHERE id = ?', sale.sessionId) : null;
  if (sale.sessionId) {
    assert(session && session.status === 'open', 'CAIXA_FECHADO', 'Só é possível cancelar vendas com o caixa da venda aberto.');
  }

  const timestamp = now();
  db.transaction(() => {
    db.run(
      "UPDATE sales SET status = 'cancelada', canceled_by = ?, canceled_at = ?, cancel_reason = ? WHERE id = ?",
      user.id,
      timestamp,
      reason,
      sale.id,
    );

    for (const item of sale.items) {
      if (!item.productId) continue;
      require('./products').recordMovement(db, {
        productId: item.productId,
        type: 'cancelamento',
        quantity: item.quantity,
        reason: `Cancelamento da venda ${sale.number}`,
        userId: user.id,
        saleId: sale.id,
      });
    }

    if (allowsChange(sale.paymentMethod) && session) {
      db.run(
        `INSERT INTO cash_movements (session_id, type, amount, description, user_id, sale_id, created_at)
         VALUES (?, 'cancelamento', ?, ?, ?, ?, ?)`,
        sale.sessionId,
        -sale.totalCents,
        `Cancelamento da venda ${sale.number}`,
        user.id,
        sale.id,
        timestamp,
      );
    }

    audit(db, {
      entity: 'sale',
      entityId: sale.id,
      action: 'cancel',
      details: { number: sale.number, total: sale.totalCents, reason },
      userId: user.id,
    });
  });

  return get(db, sale.id);
}

/**
 * Dados do comprovante não fiscal (bobina 80 mm).
 */
function receipt(db, id) {
  const sale = get(db, id);
  const store = settings.getAll(db);
  return {
    store: {
      name: store.store_name || 'PDV',
      document: store.store_document || '',
      address: store.store_address || '',
      phone: store.store_phone || '',
      slogan: store.store_slogan || '',
    },
    footer: store.receipt_footer || '',
    sale,
    issuedAt: now(),
    issuedAtLabel: formatDateTime(now()),
  };
}

/** Última venda concluída (usada no atalho de reimpressão). */
function lastSale(db) {
  const row = db.get(`${SALE_SELECT} WHERE s.status = 'concluida' ORDER BY s.id DESC LIMIT 1`);
  return row ? mapSale(row) : null;
}

module.exports = { create, get, list, cancel, receipt, nextNumber, lastSale, mapSale, mapItem };
