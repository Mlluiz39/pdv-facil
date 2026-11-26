'use strict';

const { assert } = require('../util/errors');
const { now, today, formatDate, formatDateTime, minutesBetween, formatDuration } = require('../util/datetime');
const { parseMoney, formatMoney } = require('../util/money');
const { paymentMethod } = require('../util/constants');
const { audit } = require('./audit');

/**
 * Controle de caixa: abertura com fundo de troco, movimentações
 * (sangria/suprimento) e fechamento com conferência de sobra/falta.
 *
 * O saldo esperado em dinheiro é sempre derivado das movimentações:
 *   abertura + vendas em dinheiro + suprimentos − sangrias − cancelamentos
 */

const MOVEMENT_LABELS = {
  abertura: 'Abertura de caixa',
  venda: 'Venda em dinheiro',
  sangria: 'Sangria',
  suprimento: 'Suprimento',
  cancelamento: 'Cancelamento de venda',
};

function openSession(db) {
  return db.get("SELECT * FROM cash_sessions WHERE status = 'open' ORDER BY id DESC LIMIT 1");
}

/** Totais derivados de uma sessão de caixa. */
function computeSummary(db, session) {
  if (!session) return null;
  const movements = db.all(
    `SELECT m.*, u.name AS user_name
       FROM cash_movements m
       LEFT JOIN users u ON u.id = m.user_id
      WHERE m.session_id = ?
      ORDER BY m.id ASC`,
    session.id,
  );

  const sumByType = (type, filter) =>
    movements.filter((movement) => movement.type === type && (!filter || filter(movement))).reduce((acc, movement) => acc + movement.amount, 0);

  const cashSales = sumByType('venda');
  const sangrias = Math.abs(sumByType('sangria'));
  const suprimentos = sumByType('suprimento');
  const cancelamentos = Math.abs(sumByType('cancelamento'));

  const salesRow = db.get(
    `SELECT COUNT(*) AS count,
            COALESCE(SUM(total), 0) AS total,
            COALESCE(SUM(CASE WHEN status = 'cancelada' THEN 1 ELSE 0 END), 0) AS canceled
       FROM sales
      WHERE session_id = ?`,
    session.id,
  );

  const byMethod = db
    .all(
      `SELECT payment_method AS method, COUNT(*) AS count, COALESCE(SUM(total), 0) AS total
         FROM sales
        WHERE session_id = ? AND status = 'concluida'
        GROUP BY payment_method
        ORDER BY total DESC`,
      session.id,
    )
    .map((row) => ({
      method: row.method,
      label: paymentMethod(row.method).label,
      count: Number(row.count),
      totalCents: Number(row.total),
      total: formatMoney(Number(row.total)),
    }));

  const expectedCents = session.opening_amount + cashSales + suprimentos - sangrias - cancelamentos;

  return {
    id: session.id,
    status: session.status,
    openedAt: session.opened_at,
    openedAtLabel: formatDateTime(session.opened_at),
    openedBy: session.opened_by,
    openingAmountCents: session.opening_amount,
    openingAmount: formatMoney(session.opening_amount),
    closedAt: session.closed_at || null,
    closedAtLabel: session.closed_at ? formatDateTime(session.closed_at) : null,
    closedBy: session.closed_by || null,
    countedAmountCents: session.counted_amount,
    countedAmount: session.counted_amount === null || session.counted_amount === undefined ? null : formatMoney(session.counted_amount),
    differenceCents: session.difference,
    difference: session.difference === null || session.difference === undefined ? null : formatMoney(session.difference),
    expectedAmountCents: session.status === 'open' ? expectedCents : session.expected_amount,
    expectedAmount: formatMoney(session.status === 'open' ? expectedCents : session.expected_amount || 0),
    cashSalesCents: cashSales,
    cashSales: formatMoney(cashSales),
    sangriasCents: sangrias,
    sangrias: formatMoney(sangrias),
    suprimentosCents: suprimentos,
    suprimentos: formatMoney(suprimentos),
    cancelamentosCents: cancelamentos,
    cancelamentos: formatMoney(cancelamentos),
    salesCount: Number(salesRow?.count || 0),
    salesCanceledCount: Number(salesRow?.canceled || 0),
    salesTotalCents: Number(salesRow?.total || 0),
    salesTotal: formatMoney(Number(salesRow?.total || 0)),
    byMethod,
    durationMinutes: minutesBetween(session.opened_at, session.closed_at || now()),
    durationLabel: formatDuration(minutesBetween(session.opened_at, session.closed_at || now())),
    notes: session.notes || '',
    movements: movements.map((movement) => ({
      id: movement.id,
      type: movement.type,
      typeLabel: MOVEMENT_LABELS[movement.type] || movement.type,
      amountCents: movement.amount,
      amount: formatMoney(movement.amount),
      description: movement.description || '',
      userName: movement.user_name || '—',
      saleId: movement.sale_id || null,
      createdAt: movement.created_at,
      createdAtLabel: formatDateTime(movement.created_at),
    })),
  };
}

/** Sessão aberta com totais, ou null. */
function current(db) {
  const session = openSession(db);
  if (!session) return null;
  const summary = computeSummary(db, session);
  const openedBy = db.get('SELECT name FROM users WHERE id = ?', session.opened_by);
  const lastClosed = db.get("SELECT * FROM cash_sessions WHERE status = 'closed' ORDER BY id DESC LIMIT 1");
  return {
    ...summary,
    openedByName: openedBy?.name || '—',
    lastClosed: lastClosed ? computeSummary(db, lastClosed) : null,
  };
}

/** Indica se há caixa aberto (usado como pré-condição de venda). */
function isOpen(db) {
  return Boolean(openSession(db));
}

/**
 * Abre o caixa com fundo de troco.
 * @param {import('../db').Database} db
 * @param {{openingAmount: number|string}} input
 * @param {{id: number}} user
 */
function open(db, input, user) {
  assert(!openSession(db), 'CAIXA_JA_ABERTO', 'Já existe um caixa aberto. Feche o caixa atual antes de abrir outro.');
  const openingAmount = parseMoney(input?.openingAmount, 'fundo de troco');
  assert(openingAmount >= 0, 'VALOR_INVALIDO', 'O fundo de troco não pode ser negativo.');

  const timestamp = now();
  let sessionId = 0;
  db.transaction(() => {
    const result = db.run(
      'INSERT INTO cash_sessions (opening_amount, opened_by, opened_at, status) VALUES (?, ?, ?, ?)',
      openingAmount,
      user.id,
      timestamp,
      'open',
    );
    sessionId = Number(result.lastInsertRowid);
    db.run(
      `INSERT INTO cash_movements (session_id, type, amount, description, user_id, created_at)
       VALUES (?, 'abertura', ?, 'Fundo de troco', ?, ?)`,
      sessionId,
      openingAmount,
      user.id,
      timestamp,
    );
    audit(db, {
      entity: 'cash_session',
      entityId: sessionId,
      action: 'open',
      details: { openingAmount },
      userId: user.id,
    });
  });

  return current(db);
}

function requireOpenSession(db) {
  const session = openSession(db);
  assert(session, 'CAIXA_FECHADO', 'Nenhum caixa está aberto. Abra o caixa para continuar.');
  return session;
}

/**
 * Sangria (retirada de dinheiro do caixa).
 */
function sangria(db, input, user) {
  const session = requireOpenSession(db);
  const amount = Math.abs(parseMoney(input?.amount, 'valor'));
  assert(amount > 0, 'VALOR_INVALIDO', 'Informe um valor maior que zero.');
  const description = String(input?.description || '').trim();
  assert(description.length >= 3, 'DESCRICAO_OBRIGATORIA', 'Descreva o motivo da sangria.');

  const summary = computeSummary(db, session);
  assert(
    amount <= summary.expectedAmountCents,
    'SALDO_INSUFICIENTE',
    `O caixa possui ${summary.expectedAmount} em dinheiro. Não é possível retirar ${formatMoney(amount)}.`,
  );

  db.transaction(() => {
    db.run(
      `INSERT INTO cash_movements (session_id, type, amount, description, user_id, created_at)
       VALUES (?, 'sangria', ?, ?, ?, ?)`,
      session.id,
      -amount,
      description,
      user.id,
      now(),
    );
    audit(db, {
      entity: 'cash_session',
      entityId: session.id,
      action: 'sangria',
      details: { amount, description },
      userId: user.id,
    });
  });

  return current(db);
}

/** Suprimento (entrada de dinheiro no caixa). */
function suprimento(db, input, user) {
  const session = requireOpenSession(db);
  const amount = Math.abs(parseMoney(input?.amount, 'valor'));
  assert(amount > 0, 'VALOR_INVALIDO', 'Informe um valor maior que zero.');
  const description = String(input?.description || '').trim();
  assert(description.length >= 3, 'DESCRICAO_OBRIGATORIA', 'Descreva o motivo do suprimento.');

  db.transaction(() => {
    db.run(
      `INSERT INTO cash_movements (session_id, type, amount, description, user_id, created_at)
       VALUES (?, 'suprimento', ?, ?, ?, ?)`,
      session.id,
      amount,
      description,
      user.id,
      now(),
    );
    audit(db, {
      entity: 'cash_session',
      entityId: session.id,
      action: 'suprimento',
      details: { amount, description },
      userId: user.id,
    });
  });

  return current(db);
}

/**
 * Fecha o caixa conferindo o valor contado na gaveta.
 * @param {import('../db').Database} db
 * @param {{countedAmount: number|string, notes?: string}} input
 * @param {{id: number}} user
 */
function close(db, input, user) {
  const session = requireOpenSession(db);
  const countedAmount = parseMoney(input?.countedAmount, 'valor contado');
  assert(countedAmount >= 0, 'VALOR_INVALIDO', 'O valor contado não pode ser negativo.');
  const notes = String(input?.notes || '').trim();
  const summary = computeSummary(db, session);
  const expectedAmount = summary.expectedAmountCents;
  const difference = countedAmount - expectedAmount;
  const timestamp = now();

  db.transaction(() => {
    db.run(
      `UPDATE cash_sessions
          SET status = 'closed', closed_by = ?, closed_at = ?, counted_amount = ?, expected_amount = ?, difference = ?, notes = ?
        WHERE id = ?`,
      user.id,
      timestamp,
      countedAmount,
      expectedAmount,
      difference,
      notes || null,
      session.id,
    );
    audit(db, {
      entity: 'cash_session',
      entityId: session.id,
      action: 'close',
      details: { countedAmount, expectedAmount, difference, salesCount: summary.salesCount },
      userId: user.id,
    });
  });

  const closed = db.get('SELECT * FROM cash_sessions WHERE id = ?', session.id);
  return computeSummary(db, closed);
}

/** Histórico de fechamentos. */
function history(db, limit = 30) {
  return db
    .all(
      `SELECT * FROM cash_sessions
        WHERE status = 'closed'
        ORDER BY closed_at DESC
        LIMIT ?`,
      Math.min(Math.max(Number(limit) || 30, 1), 200),
    )
    .map((session) => {
      const summary = computeSummary(db, session);
      const closedBy = db.get('SELECT name FROM users WHERE id = ?', session.closed_by);
      return { ...summary, closedByName: closedBy?.name || '—' };
    });
}

/** Indicadores do dia para o painel e para o histórico de caixa. */
function statsForDay(db, date = today()) {
  const row = db.get(
    `SELECT COUNT(*) AS operations,
            COALESCE(SUM(CASE WHEN status = 'concluida' THEN total ELSE 0 END), 0) AS total,
            COALESCE(SUM(CASE WHEN payment_method = 'dinheiro' AND status = 'concluida' THEN total ELSE 0 END), 0) AS cash_total
       FROM sales
      WHERE substr(created_at, 1, 10) = ?`,
    date,
  );
  return {
    date,
    dateLabel: formatDate(date),
    operations: Number(row?.operations || 0),
    totalCents: Number(row?.total || 0),
    total: formatMoney(Number(row?.total || 0)),
    cashTotalCents: Number(row?.cash_total || 0),
    cashTotal: formatMoney(Number(row?.cash_total || 0)),
  };
}

module.exports = {
  current,
  open,
  close,
  sangria,
  suprimento,
  history,
  isOpen,
  openSession,
  requireOpenSession,
  computeSummary,
  statsForDay,
};
