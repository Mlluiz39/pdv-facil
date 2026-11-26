import { h, mount } from '../dom.js';
import { icon } from '../icons.js';
import { api, errorMessage } from '../api.js';
import { store } from '../store.js';
import { toastError } from '../components/toast.js';
import {
  alert,
  barChart,
  card,
  donutChart,
  emptyState,
  hbarList,
  kpiCard,
  listItem,
  pageHead,
  paymentBadge,
  statusBadge,
  table,
} from '../components/ui.js';
import * as fmt from '../format.js';

/** Painel inicial: o "resumo do sistema" da apresentação. */
export async function render(host, ctx) {
  const loading = h(
    'div',
    { class: 'grid grid--kpi' },
    ...Array.from({ length: 4 }, () => h('div', { class: 'kpi', style: { minHeight: '118px', opacity: '0.35' } })),
  );
  mount(host, loading);

  let data;
  try {
    data = await api.call('dashboard.summary');
  } catch (error) {
    mount(host, emptyState({ iconName: 'alert', title: 'Não foi possível carregar o painel', text: errorMessage(error) }));
    return;
  }

  const trendFoot = h(
    'span',
    { class: data.today.trendUp ? 'up' : 'down' },
    icon(data.today.trendUp ? 'arrowUpRight' : 'arrowDownRight', { size: 13 }),
    `${fmt.percent(Math.abs(data.today.trendPercent))} vs. ontem`,
  );

  const reload = () => render(host, ctx);

  const head = pageHead({
    eyebrow: fmt.fullDate(data.date),
    title: 'Painel',
    sub: `Resumo do movimento de ${fmt.dayMonth(data.date)}`,
    actions: [
      h(
        'button',
        {
          class: 'btn btn--outline',
          type: 'button',
          onClick: () => reload(),
        },
        icon('refresh', { size: 16 }),
        'Atualizar',
      ),
      h(
        'button',
        { class: 'btn btn--outline', type: 'button', onClick: () => ctx.navigate('venda') },
        icon('cart', { size: 16 }),
        'Nova venda',
        h('kbd', { style: { background: 'rgba(255,255,255,.18)', borderColor: 'rgba(255,255,255,.3)', color: '#fff' } }, 'F2'),
      ),
    ],
  });

  const cashAlert = data.cash.open
    ? null
    : alert({
        tone: 'warning',
        title: 'Caixa fechado',
        text: 'Abra o caixa para registrar vendas e movimentar dinheiro.',
        action: h(
          'button',
          { class: 'btn btn--sm btn--soft', type: 'button', onClick: () => ctx.navigate('caixa') },
          icon('wallet', { size: 15 }),
          'Abrir caixa',
        ),
      });

  const kpis = h(
    'div',
    { class: 'grid grid--kpi' },
    kpiCard({
      tone: 'violet',
      iconName: 'dollar',
      label: 'Vendas hoje',
      value: data.today.total,
      foot: h('span', null, `${data.today.count} venda${data.today.count === 1 ? '' : 's'} • `, trendFoot),
    }),
    kpiCard({
      tone: 'neutral',
      iconName: 'receipt',
      label: 'Ticket médio',
      value: data.today.ticket,
      foot: 'Média por venda de hoje',
    }),
    kpiCard({
      tone: 'pink',
      iconName: 'trendingUp',
      label: `Faturamento ${data.month.label}`,
      value: data.month.total,
      foot: `${data.month.count} vendas no mês`,
    }),
    kpiCard({
      tone: 'amber',
      iconName: 'calendar',
      label: 'Últimos 7 dias',
      value: data.week.total,
      foot: `${data.week.count} vendas na semana`,
    }),
    kpiCard({
      tone: 'sky',
      iconName: 'cart',
      label: 'Itens vendidos',
      value: `${data.today.itemsSold}`,
      foot: `Desconto hoje: ${data.today.discount}`,
    }),
    kpiCard({
      tone: 'indigo',
      iconName: 'package',
      label: 'Estoque baixo',
      value: `${data.lowStockCount}`,
      foot: data.lowStockCount ? 'Produtos para repor' : 'Nenhum alerta',
    }),
    kpiCard({
      tone: 'amber',
      iconName: 'undo',
      label: 'Canceladas no mês',
      value: `${data.month.canceledCount}`,
      foot: data.month.canceledCount ? data.month.canceledTotal : 'Nenhum cancelamento',
    }),
    kpiCard({
      tone: 'rose',
      iconName: 'tag',
      label: 'Produtos ativos',
      value: `${data.productStats.active}`,
      foot: `${data.productStats.outOfStock} sem estoque`,
    }),
  );

  const salesChart = card({
    title: 'Vendas dos últimos 7 dias',
    sub: 'Faturamento diário (vendas concluídas)',
    iconName: 'chart',
    actions: [
      h(
        'button',
        { class: 'btn btn--sm btn--ghost', type: 'button', onClick: () => ctx.navigate('relatorios') },
        'Ver relatórios',
        icon('chevronRight', { size: 15 }),
      ),
    ],
    body: h(
      'div',
      { class: 'stack', style: { gap: '14px' } },
      barChart(data.series),
      h(
        'div',
        { class: 'row', style: { justifyContent: 'space-between', gap: '12px' } },
        h(
          'div',
          { class: 'row-3' },
          h('span', { class: 'chip chip--green' }, icon('checkCircle', { size: 13 }), 'Melhor dia: ' + bestDay(data.series)),
        ),
        h('span', { class: 'card__sub', style: { marginTop: '0' } }, `Média diária ${averageDay(data.series)}`),
      ),
    ),
  });

  const paymentsCard = card({
    title: 'Formas de pagamento',
    sub: 'Participação nas vendas de hoje',
    iconName: 'wallet',
    className: 'card--rail',
    body: data.payments.length
      ? donutChart(
          data.payments.map((payment) => ({
            label: payment.short,
            total: payment.total,
            totalCents: payment.totalCents,
            tone: payment.tone,
          })),
          'Hoje',
        )
      : emptyState({
          iconName: 'wallet',
          title: 'Sem vendas hoje',
          text: 'As formas de pagamento aparecem aqui após a primeira venda do dia.',
        }),
  });

  const lowStockCard = card({
    title: 'Alertas de estoque',
    sub: data.lowStockCount ? `${data.lowStockCount} produto(s) no limite ou zerado(s)` : 'Estoque saudável',
    iconName: 'alert',
    flush: true,
    actions: [
      h(
        'button',
        { class: 'btn btn--sm btn--ghost', type: 'button', onClick: () => ctx.navigate('produtos') },
        'Ver produtos',
      ),
    ],
    body: data.lowStock.length
      ? h(
          'div',
          { class: 'list' },
          ...data.lowStock.map((product) =>
            listItem({
              iconName: product.isOutOfStock ? 'circleX' : 'alert',
              title: product.name,
              meta: `${product.categoryName} • mínimo ${product.minStockLabel}`,
              value: product.isOutOfStock ? 'Zerado' : product.stockLabel,
              tone: product.isOutOfStock ? 'out' : '',
            }),
          ),
        )
      : h('div', { class: 'list' }, listItem({ iconName: 'checkCircle', title: 'Nenhum produto abaixo do mínimo', meta: 'Todos os itens estão com estoque adequado.' })),
  });

  const topProductsCard = card({
    title: 'Produtos mais vendidos',
    sub: 'Últimos 7 dias por faturamento',
    iconName: 'tag',
    body: data.topProducts.length
      ? hbarList(
          data.topProducts.map((product, index) => ({
            label: product.name,
            value: product.total,
            weight: product.totalCents,
            tone: ['green', 'sky', 'violet', 'indigo', 'amber'][index % 5],
          })),
        )
      : emptyState({ iconName: 'package', title: 'Nenhuma venda no período', text: 'Os produtos mais vendidos aparecem aqui.' }),
  });

  const recentCard = card({
    title: 'Últimas vendas',
    sub: 'Movimento recente do caixa',
    iconName: 'history',
    flush: true,
    actions: [
      h(
        'button',
        { class: 'btn btn--sm btn--ghost', type: 'button', onClick: () => ctx.navigate('historico') },
        'Ver histórico',
        icon('chevronRight', { size: 15 }),
      ),
    ],
    body: table({
      columns: [
        {
          label: 'Venda',
          render: (row) =>
            h(
              'div',
              null,
              h('div', { class: 'cell-main' }, row.shortNumber),
              h('div', { class: 'cell-sub' }, row.customerName),
            ),
        },
        {
          label: 'Operador',
          render: (row) => h('div', { class: 'row-3' }, h('span', { class: 'avatar avatar--sm' }, fmt.initials(row.userName)), row.userName),
        },
        { label: 'Pagamento', render: (row) => paymentBadge(row.paymentMethod, row.paymentLabel) },
        { label: 'Hora', render: (row) => `${row.timeLabel}`, align: 'center' },
        { label: 'Total', render: (row) => row.total, align: 'right' },
        {
          label: 'Situação',
          render: (row) => statusBadge(row.status, row.statusLabel),
          align: 'center',
        },
      ],
      rows: data.recentSales,
      empty: emptyState({
        iconName: 'receipt',
        title: 'Nenhuma venda registrada',
        text: 'Assim que a primeira venda do dia for concluída ela aparece aqui.',
        action: h(
          'button',
          { class: 'btn btn--primary', type: 'button', onClick: () => ctx.navigate('venda') },
          icon('cart', { size: 16 }),
          'Abrir frente de caixa',
        ),
      }),
      onRowClick: (row) => ctx.navigate('comprovante', { id: row.id }),
    }),
  });

  mount(
    host,
    head,
    cashAlert,
    h(
      'div',
      { class: 'grid grid--dash' },
      h(
        'div',
        { class: 'stack' },
        h(
          'div',
          { class: 'strip' },
          h(
            'div',
            { class: 'strip__title' },
            icon('dashboard', { size: 17 }),
            h('span', null, 'Resumo do dia'),
            h('span', { class: 'strip__sub' }, `${data.today.count} venda(s) • ticket ${data.today.ticket}`),
          ),
          h(
            'button',
            { class: 'btn btn--sm btn--ghost', type: 'button', onClick: () => reload() },
            icon('refresh', { size: 15 }),
            'Atualizar',
          ),
        ),
        kpis,
        salesChart,
        recentCard,
      ),
      h('div', { class: 'stack' }, paymentsCard, lowStockCard, topProductsCard),
    ),
  );
}

function bestDay(series) {
  if (!series.length) return '—';
  const best = series.reduce((acc, item) => (item.totalCents > acc.totalCents ? item : acc), series[0]);
  return best.totalCents ? `${best.weekday} (${best.total})` : '—';
}

function averageDay(series) {
  if (!series.length) return '—';
  const total = series.reduce((acc, item) => acc + item.totalCents, 0);
  return fmt.money(Math.round(total / series.length));
}
