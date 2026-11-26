import { h, mount } from '../dom.js';
import { icon } from '../icons.js';
import { api, errorMessage } from '../api.js';
import { store } from '../store.js';
import { toast, toastError } from '../components/toast.js';
import { buildPrintDocument, printNode } from '../print.js';
import {
  barChart,
  card,
  chip,
  donutChart,
  emptyState,
  hbarList,
  kpiCard,
  listItem,
  pageHead,
  periodPills,
  table,
} from '../components/ui.js';
import * as fmt from '../format.js';

/** Relatórios por período: faturamento, pagamentos, equipe, produtos e estoque. */

const STATE = { from: fmt.startOfMonth(), to: fmt.today() };

export async function render(host, ctx) {
  const fromInput = h('input', { class: 'input', type: 'date', value: STATE.from, 'aria-label': 'Data inicial' });
  const toInput = h('input', { class: 'input', type: 'date', value: STATE.to, 'aria-label': 'Data final' });

  const pills = periodPills({
    from: STATE.from,
    to: STATE.to,
    onChange: ({ from, to }) => {
      STATE.from = from;
      STATE.to = to;
      fromInput.value = from;
      toInput.value = to;
      pills.refresh();
      reload();
    },
  });
  const pillsHost = h('div', null, pills.el);

  fromInput.addEventListener('change', () => {
    STATE.from = fromInput.value || fmt.today();
    pills.refresh();
    reload();
  });
  toInput.addEventListener('change', () => {
    STATE.to = toInput.value || fmt.today();
    pills.refresh();
    reload();
  });

  const contentHost = h('div', { class: 'stack' });

  mount(
    host,
    pageHead({
      eyebrow: 'Gestão',
      title: 'Relatórios',
      sub: 'Indicadores de venda, pagamentos, equipe e estoque',
      actions: [
        h('button', { class: 'btn btn--outline', type: 'button', onClick: () => exportCsv('sales') }, icon('download', { size: 16 }), 'Exportar vendas'),
        h('button', { class: 'btn btn--outline', type: 'button', onClick: () => exportCsv('cash') }, icon('wallet', { size: 16 }), 'Exportar caixas'),
        h('button', { class: 'btn btn--outline', type: 'button', onClick: () => printReport() }, icon('printer', { size: 16 }), 'Imprimir / PDF'),
      ],
    }),
    h(
      'div',
      { class: 'card' },
      h(
        'div',
        { class: 'card__body', style: { display: 'flex', gap: '12px', alignItems: 'flex-end', flexWrap: 'wrap' } },
        pillsHost,
        h('div', { class: 'grow' }),
        h('label', { class: 'field' }, h('span', { class: 'field__label' }, 'De'), fromInput),
        h('label', { class: 'field' }, h('span', { class: 'field__label' }, 'Até'), toInput),
      ),
    ),
    contentHost,
  );

  await reload();

  async function reload() {
    mount(contentHost, h('div', { class: 'empty' }, 'Calculando relatórios…'));
    try {
      const [report, stock] = await Promise.all([
        api.call('reports.period', { from: STATE.from, to: STATE.to }),
        api.call('reports.stock', { from: STATE.from, to: STATE.to }, { silent: true }).catch(() => null),
      ]);
      paint(report, stock);
    } catch (error) {
      mount(contentHost, emptyState({ iconName: 'alert', title: 'Não foi possível gerar o relatório', text: errorMessage(error) }));
    }
  }

  function paint(report, stock) {
    const { summary, period } = report;

    const kpis = h(
      'div',
      { class: 'grid grid--kpi-auto' },
      kpiCard({ tone: 'brand', iconName: 'dollar', label: 'Faturamento', value: summary.total, foot: `${summary.count} venda(s) concluída(s)` }),
      kpiCard({ tone: 'sky', iconName: 'receipt', label: 'Ticket médio', value: summary.ticket, foot: `${fmt.quantity(summary.itemsSold)} item(ns)` }),
      kpiCard({ tone: 'green', iconName: 'trendingUp', label: 'Lucro estimado', value: summary.profit, foot: `Custo ${summary.cost}` }),
      kpiCard({ tone: 'violet', iconName: 'percent', label: 'Descontos', value: summary.discount, foot: 'Itens + venda' }),
      kpiCard({
        tone: summary.canceledCount ? 'rose' : 'teal',
        iconName: 'undo',
        label: 'Cancelamentos',
        value: String(summary.canceledCount),
        foot: summary.canceledTotal !== 'R$ 0,00' ? `${summary.canceledTotal} cancelados` : 'Nenhum no período',
      }),
    );

    const chartCard = card({
      title: 'Faturamento por dia',
      sub: `${period.fromLabel} até ${period.toLabel}`,
      iconName: 'chart',
      body: barChart(report.series),
    });

    const paymentsCard = card({
      title: 'Formas de pagamento',
      sub: 'Participação no faturamento',
      iconName: 'wallet',
      body: report.payments.length
        ? donutChart(
            report.payments.map((payment) => ({
              label: `${payment.label} (${payment.count})`,
              total: payment.total,
              totalCents: payment.totalCents,
              tone: payment.tone,
            })),
            'Total',
          )
        : emptyState({ iconName: 'wallet', title: 'Sem vendas', text: 'Nenhum pagamento registrado no período.' }),
    });

    const operatorsCard = card({
      title: 'Desempenho por operador',
      sub: 'Vendas concluídas no período',
      iconName: 'users',
      flush: true,
      body: report.operators.length
        ? table({
            compact: true,
            columns: [
              {
                label: 'Operador',
                render: (row) =>
                  h('div', { class: 'row-3' }, h('span', { class: 'avatar avatar--sm' }, fmt.initials(row.name)), h('span', { class: 'cell-main' }, row.name)),
              },
              { label: 'Vendas', render: (row) => String(row.count), align: 'center' },
              { label: 'Faturamento', render: (row) => h('span', { class: 'num strong' }, row.total), align: 'right' },
              {
                label: 'Ticket médio',
                align: 'right',
                render: (row) => fmt.money(row.count ? Math.round(row.totalCents / row.count) : 0),
              },
            ],
            rows: report.operators,
          })
        : emptyState({ iconName: 'users', title: 'Sem dados', text: 'Nenhuma venda de operador no período.' }),
    });

    const productsCard = card({
      title: 'Produtos vendidos',
      sub: 'Ordenado por faturamento',
      iconName: 'package',
      flush: true,
      body: report.products.length
        ? table({
            compact: true,
            columns: [
              { label: 'Produto', render: (row) => h('div', { class: 'cell-main' }, row.name) },
              { label: 'Qtd.', render: (row) => fmt.quantity(row.quantity), align: 'center' },
              { label: 'Faturamento', render: (row) => h('span', { class: 'num strong' }, row.total), align: 'right' },
              { label: 'Lucro', render: (row) => h('span', { class: 'num', style: { color: 'var(--green)' } }, row.profit), align: 'right' },
            ],
            rows: report.products,
          })
        : emptyState({ iconName: 'package', title: 'Sem produtos vendidos', text: 'Nenhuma venda no período selecionado.' }),
    });

    const customersCard = card({
      title: 'Melhores clientes',
      sub: 'Por valor comprado no período',
      iconName: 'users',
      flush: true,
      body: report.customers.length
        ? h(
            'div',
            { class: 'list' },
            ...report.customers.map((customer) =>
              listItem({
                iconName: 'user',
                title: customer.name,
                meta: `${customer.count} compra(s)`,
                value: customer.total,
              }),
            ),
          )
        : emptyState({ iconName: 'users', title: 'Sem compras identificadas', text: 'Vincule clientes às vendas para ver este ranking.' }),
    });

    const stockCard = card({
      title: 'Movimentação de estoque',
      sub: `${period.fromLabel} até ${period.toLabel}`,
      iconName: 'scale',
      body:
        stock && stock.rows.length
          ? hbarList(
              stock.rows.map((row) => ({
                label: row.label,
                value: `${fmt.quantity(row.quantity)} (${row.count})`,
                weight: row.quantity,
                tone: row.type === 'venda' || row.type === 'saida' ? 'amber' : 'green',
              })),
            )
          : emptyState({ iconName: 'scale', title: 'Sem movimentações', text: 'Nenhuma entrada ou saída de estoque no período.' }),
    });

    const lowStockCard = card({
      title: 'Estoque baixo',
      sub: report.lowStock.length ? `${report.lowStock.length} produto(s) precisam de atenção` : 'Todos os níveis estão adequados',
      iconName: 'alert',
      flush: true,
      body: report.lowStock.length
        ? h(
            'div',
            { class: 'list' },
            ...report.lowStock.slice(0, 10).map((product) =>
              listItem({
                iconName: product.isOutOfStock ? 'circleX' : 'alert',
                title: product.name,
                meta: `${product.categoryName} • mínimo ${product.minStockLabel}`,
                value: product.isOutOfStock ? 'Zerado' : product.stockLabel,
                tone: product.isOutOfStock ? 'out' : '',
              }),
            ),
          )
        : h('div', { class: 'list' }, listItem({ iconName: 'checkCircle', title: 'Nenhum alerta', meta: 'Estoque saudável no momento.' })),
    });

    mount(
      contentHost,
      kpis,
      h('div', { class: 'grid grid--dash' }, chartCard, paymentsCard),
      h('div', { class: 'grid grid--2' }, operatorsCard, productsCard),
      h('div', { class: 'grid grid--2' }, customersCard, stockCard),
      lowStockCard,
    );
  }

  function printReport() {
    const paper = buildPrintDocument(contentHost, {
      title: `Relatório de vendas — ${fmt.date(STATE.from)} a ${fmt.date(STATE.to)}`,
      subtitle: `${store.storeName} • ${store.user?.name || ''}`,
    });
    const result = printNode(paper, { mode: 'document' });
    if (result.ok) toast.info('Impressão enviada', 'Escolha a impressora ou "Salvar como PDF".');
  }

  async function exportCsv(type) {
    try {
      const result = await api.call('reports.exportCsv', { type, from: STATE.from, to: STATE.to });
      if (result && result.ok) toast.success('Arquivo gerado', result.path);
      else if (result && result.canceled) toast.info('Exportação cancelada');
      else toast.warning('Não foi possível exportar', result?.error || '');
    } catch (error) {
      toastError(error);
    }
  }
}
