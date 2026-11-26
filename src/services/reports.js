'use strict';

const { today, addDays, startOfMonth, endOfMonth, formatDate, formatDayMonth, weekdayName } = require('../util/datetime');
const { formatMoney } = require('../util/money');
const { PAYMENT_METHODS, paymentMethod } = require('../util/constants');
const { normalizePeriod } = require('../util/datetime');
const cash = require('./cash');
const products = require('./products');
const sales = require('./sales');

/**
 * Indicadores do painel e relatórios por período.
 * Todas as consultas ignoram vendas canceladas nos totais de faturamento.
 */

function money(cents) {
  return formatMoney(Math.round(Number(cents) || 0));
}

function safeAverage(totalCents, count) {
  if (!count) return 0;
  return Math.round(totalCents / count);
}

/** Série diária contínua (inclui dias sem venda). */
function dailySeries(db, from, to) {
  const rows = db.all(
    `SELECT substr(created_at, 1, 10) AS day,
            COUNT(*) AS count,
            COALESCE(SUM(total), 0) AS total
       FROM sales
      WHERE status = 'concluida' AND substr(created_at, 1, 10) BETWEEN ? AND ?
      GROUP BY day
      ORDER BY day ASC`,
    from,
    to,
  );
  const byDay = new Map(rows.map((row) => [row.day, row]));
  const series = [];
  let cursor = from;
  let guard = 0;
  while (cursor <= to && guard < 400) {
    const row = byDay.get(cursor);
    series.push({
      date: cursor,
      label: formatDate(cursor).slice(0, 5),
      fullLabel: formatDate(cursor),
      weekday: weekdayName(cursor),
      count: Number(row?.count || 0),
      totalCents: Math.round(Number(row?.total || 0)),
      total: money(row?.total),
    });
    cursor = addDays(cursor, 1);
    guard += 1;
  }
  return series;
}

function paymentBreakdown(db, fromDateTime, toDateTime) {
  const rows = db.all(
    `SELECT payment_method AS method, COUNT(*) AS count, COALESCE(SUM(total), 0) AS total
       FROM sales
      WHERE status = 'concluida' AND created_at BETWEEN ? AND ?
      GROUP BY payment_method`,
    fromDateTime,
    toDateTime,
  );
  const totals = new Map(rows.map((row) => [row.method, row]));
  const grandTotal = [...totals.values()].reduce((acc, row) => acc + Number(row.total), 0);

  return PAYMENT_METHODS.map((method) => {
    const row = totals.get(method.id);
    const totalCents = Math.round(Number(row?.total || 0));
    return {
      method: method.id,
      label: method.label,
      short: method.short,
      tone: method.tone,
      count: Number(row?.count || 0),
      totalCents,
      total: money(totalCents),
      percent: grandTotal ? Number(((totalCents / grandTotal) * 100).toFixed(1)) : 0,
    };
  }).filter((entry) => entry.count > 0);
}

function topProducts(db, fromDateTime, toDateTime, limit = 8) {
  return db
    .all(
      `SELECT i.product_name AS name, i.product_id AS product_id,
              SUM(i.quantity) AS quantity,
              SUM(i.total) AS total,
              SUM(i.quantity * i.unit_cost) AS cost
         FROM sale_items i
         JOIN sales s ON s.id = i.sale_id
        WHERE s.status = 'concluida' AND s.created_at BETWEEN ? AND ?
        GROUP BY i.product_name
        ORDER BY total DESC
        LIMIT ?`,
      fromDateTime,
      toDateTime,
      Math.min(Math.max(Number(limit) || 8, 1), 50),
    )
    .map((row) => ({
      productId: row.product_id,
      name: row.name,
      quantity: Number(row.quantity),
      totalCents: Math.round(Number(row.total)),
      total: money(row.total),
      profitCents: Math.round(Number(row.total) - Number(row.cost || 0)),
      profit: money(Number(row.total) - Number(row.cost || 0)),
    }));
}

function topCustomers(db, fromDateTime, toDateTime, limit = 6) {
  return db
    .all(
      `SELECT c.name AS name, COUNT(s.id) AS count, COALESCE(SUM(s.total), 0) AS total
         FROM sales s
         JOIN customers c ON c.id = s.customer_id
        WHERE s.status = 'concluida' AND s.created_at BETWEEN ? AND ?
        GROUP BY c.id
        ORDER BY total DESC
        LIMIT ?`,
      fromDateTime,
      toDateTime,
      Math.min(Math.max(Number(limit) || 6, 1), 50),
    )
    .map((row) => ({
      name: row.name,
      count: Number(row.count),
      totalCents: Math.round(Number(row.total)),
      total: money(row.total),
    }));
}

function operatorBreakdown(db, fromDateTime, toDateTime) {
  return db
    .all(
      `SELECT u.id, u.name, u.role, COUNT(s.id) AS count, COALESCE(SUM(s.total), 0) AS total
         FROM sales s
         JOIN users u ON u.id = s.user_id
        WHERE s.status = 'concluida' AND s.created_at BETWEEN ? AND ?
        GROUP BY u.id
        ORDER BY total DESC`,
      fromDateTime,
      toDateTime,
    )
    .map((row) => ({
      id: row.id,
      name: row.name,
      role: row.role,
      count: Number(row.count),
      totalCents: Math.round(Number(row.total)),
      total: money(row.total),
    }));
}

/**
 * Dados do painel inicial.
 */
function dashboard(db) {
  const day = today();
  const monthStart = startOfMonth(day);
  const monthEnd = endOfMonth(day);
  const yesterday = addDays(day, -1);
  const weekStart = addDays(day, -6);
  const nowDateTime = `${day} 23:59:59`;

  const todayRow = db.get(
    `SELECT COUNT(*) AS count, COALESCE(SUM(total), 0) AS total, COALESCE(SUM(discount), 0) AS discount
       FROM sales WHERE status = 'concluida' AND substr(created_at, 1, 10) = ?`,
    day,
  );
  const yesterdayRow = db.get(
    `SELECT COUNT(*) AS count, COALESCE(SUM(total), 0) AS total
       FROM sales WHERE status = 'concluida' AND substr(created_at, 1, 10) = ?`,
    yesterday,
  );
  const monthRow = db.get(
    `SELECT COUNT(*) AS count, COALESCE(SUM(total), 0) AS total
       FROM sales WHERE status = 'concluida' AND substr(created_at, 1, 10) BETWEEN ? AND ?`,
    monthStart,
    monthEnd,
  );
  const canceledRow = db.get(
    `SELECT COUNT(*) AS count, COALESCE(SUM(total), 0) AS total
       FROM sales WHERE status = 'cancelada' AND substr(created_at, 1, 10) BETWEEN ? AND ?`,
    monthStart,
    monthEnd,
  );
  const itemsRow = db.get(
    `SELECT COALESCE(SUM(i.quantity), 0) AS quantity
       FROM sale_items i JOIN sales s ON s.id = i.sale_id
      WHERE s.status = 'concluida' AND substr(s.created_at, 1, 10) = ?`,
    day,
  );
  const weekRow = db.get(
    `SELECT COALESCE(SUM(total), 0) AS total, COUNT(*) AS count
       FROM sales WHERE status = 'concluida' AND substr(created_at, 1, 10) BETWEEN ? AND ?`,
    weekStart,
    day,
  );

  const yesterdayTotal = Math.round(Number(yesterdayRow?.total || 0));
  const todayTotal = Math.round(Number(todayRow?.total || 0));
  const trend = yesterdayTotal === 0 ? (todayTotal > 0 ? 100 : 0) : Number((((todayTotal - yesterdayTotal) / yesterdayTotal) * 100).toFixed(1));

  const cashSession = cash.current(db);
  const openSession = Boolean(cashSession);

  return {
    date: day,
    dateLabel: formatDate(day),
    weekday: weekdayName(day),
    today: {
      count: Number(todayRow?.count || 0),
      totalCents: todayTotal,
      total: money(todayTotal),
      ticketCents: safeAverage(todayTotal, Number(todayRow?.count || 0)),
      ticket: money(safeAverage(todayTotal, Number(todayRow?.count || 0))),
      discountCents: Math.round(Number(todayRow?.discount || 0)),
      discount: money(todayRow?.discount),
      itemsSold: Number(itemsRow?.quantity || 0),
      trendPercent: trend,
      trendUp: trend >= 0,
      yesterdayTotal: money(yesterdayTotal),
    },
    month: {
      label: formatDayMonth(monthStart).replace(/^\d+ de /, ''),
      count: Number(monthRow?.count || 0),
      totalCents: Math.round(Number(monthRow?.total || 0)),
      total: money(monthRow?.total),
      ticketCents: safeAverage(Number(monthRow?.total || 0), Number(monthRow?.count || 0)),
      ticket: money(safeAverage(Number(monthRow?.total || 0), Number(monthRow?.count || 0))),
      canceledCount: Number(canceledRow?.count || 0),
      canceledTotal: money(canceledRow?.total),
    },
    week: {
      totalCents: Math.round(Number(weekRow?.total || 0)),
      total: money(weekRow?.total),
      count: Number(weekRow?.count || 0),
    },
    series: dailySeries(db, weekStart, day),
    payments: paymentBreakdown(db, `${day} 00:00:00`, nowDateTime),
    topProducts: topProducts(db, `${weekStart} 00:00:00`, nowDateTime, 5),
    lowStock: products.lowStock(db, 5),
    lowStockCount: products.stats(db).lowStock,
    recentSales: sales.list(db, { limit: 6 }).items,
    cash: cashSession
      ? {
          open: true,
          expectedAmount: cashSession.expectedAmount,
          expectedAmountCents: cashSession.expectedAmountCents,
          salesCount: cashSession.salesCount,
          salesTotal: cashSession.salesTotal,
          openedAtLabel: cashSession.openedAtLabel,
          openedByName: cashSession.openedByName,
          durationLabel: cashSession.durationLabel,
        }
      : { open: false },
    productStats: products.stats(db),
  };
}

/**
 * Relatório completo de um período.
 * @param {import('../db').Database} db
 * @param {{from?: string, to?: string}} period
 */
function report(db, period) {
  const range = normalizePeriod(period);
  const row = db.get(
    `SELECT COUNT(*) AS count,
            COALESCE(SUM(total), 0) AS total,
            COALESCE(SUM(discount), 0) AS discount,
            COALESCE(SUM(subtotal), 0) AS subtotal
       FROM sales
      WHERE status = 'concluida' AND created_at BETWEEN ? AND ?`,
    range.fromDateTime,
    range.toDateTime,
  );
  const itemsRow = db.get(
    `SELECT COALESCE(SUM(i.quantity), 0) AS quantity, COALESCE(SUM(i.quantity * i.unit_cost), 0) AS cost
       FROM sale_items i JOIN sales s ON s.id = i.sale_id
      WHERE s.status = 'concluida' AND s.created_at BETWEEN ? AND ?`,
    range.fromDateTime,
    range.toDateTime,
  );
  const canceled = db.get(
    `SELECT COUNT(*) AS count, COALESCE(SUM(total), 0) AS total
       FROM sales WHERE status = 'cancelada' AND created_at BETWEEN ? AND ?`,
    range.fromDateTime,
    range.toDateTime,
  );

  const count = Number(row?.count || 0);
  const totalCents = Math.round(Number(row?.total || 0));
  const costCents = Math.round(Number(itemsRow?.cost || 0));

  return {
    period: {
      from: range.from,
      to: range.to,
      fromLabel: formatDate(range.from),
      toLabel: formatDate(range.to),
      days: dailySeries(db, range.from, range.to).length,
    },
    summary: {
      count,
      totalCents,
      total: money(totalCents),
      ticketCents: safeAverage(totalCents, count),
      ticket: money(safeAverage(totalCents, count)),
      discountCents: Math.round(Number(row?.discount || 0)),
      discount: money(row?.discount),
      itemsSold: Number(itemsRow?.quantity || 0),
      costCents,
      cost: money(costCents),
      profitCents: totalCents - costCents,
      profit: money(totalCents - costCents),
      canceledCount: Number(canceled?.count || 0),
      canceledTotal: money(canceled?.total),
    },
    series: dailySeries(db, range.from, range.to),
    payments: paymentBreakdown(db, range.fromDateTime, range.toDateTime),
    products: topProducts(db, range.fromDateTime, range.toDateTime, 15),
    customers: topCustomers(db, range.fromDateTime, range.toDateTime, 8),
    operators: operatorBreakdown(db, range.fromDateTime, range.toDateTime),
    lowStock: products.lowStock(db, 50),
  };
}

/** Movimentações de estoque consolidadas por tipo no período. */
function stockReport(db, period) {
  const range = normalizePeriod(period);
  const rows = db.all(
    `SELECT m.type, COUNT(*) AS count, COALESCE(SUM(ABS(m.quantity)), 0) AS quantity
       FROM stock_movements m
      WHERE m.created_at BETWEEN ? AND ?
      GROUP BY m.type`,
    range.fromDateTime,
    range.toDateTime,
  );
  const labels = {
    entrada: 'Entradas',
    saida: 'Saídas',
    ajuste: 'Ajustes',
    inventario: 'Inventários',
    venda: 'Baixas por venda',
    cancelamento: 'Estornos de venda',
  };
  return {
    period: { from: range.from, to: range.to, fromLabel: formatDate(range.from), toLabel: formatDate(range.to) },
    rows: rows.map((row) => ({
      type: row.type,
      label: labels[row.type] || row.type,
      count: Number(row.count),
      quantity: Number(row.quantity),
    })),
  };
}

module.exports = { dashboard, report, stockReport, dailySeries, paymentBreakdown, topProducts, paymentMethod };
