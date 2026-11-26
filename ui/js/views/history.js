import { h, mount, debounce } from '../dom.js';
import { icon } from '../icons.js';
import { api, errorMessage } from '../api.js';
import { store } from '../store.js';
import { toast, toastError } from '../components/toast.js';
import { confirmDialog, openModal } from '../components/modal.js';
import {
  emptyState,
  field,
  pageHead,
  paymentBadge,
  periodPills,
  statusBadge,
  summaryStrip,
  table,
} from '../components/ui.js';
import { receiptPaper } from './receipt.js';
import { printNode } from '../print.js';
import * as fmt from '../format.js';

/** Histórico de vendas com filtros, detalhamento, reimpressão e cancelamento. */

const STATE = {
  from: fmt.today(),
  to: fmt.today(),
  status: 'todas',
  paymentMethod: 'todas',
  search: '',
  items: [],
  summary: null,
};

export async function render(host, ctx) {
  const searchInput = h('input', {
    class: 'input',
    type: 'search',
    value: STATE.search,
    placeholder: 'Número da venda ou cliente…',
    'aria-label': 'Buscar venda',
    onInput: (event) => {
      STATE.search = event.target.value;
      debounced();
    },
  });

  const fromInput = h('input', { class: 'input', type: 'date', value: STATE.from, 'aria-label': 'Data inicial' });
  const toInput = h('input', { class: 'input', type: 'date', value: STATE.to, 'aria-label': 'Data final' });
  const statusSelect = h('select', { class: 'select', style: { width: '150px' }, 'aria-label': 'Situação' });
  statusSelect.replaceChildren(
    ...[
      { value: 'todas', label: 'Todas as situações' },
      { value: 'concluida', label: 'Concluídas' },
      { value: 'cancelada', label: 'Canceladas' },
    ].map((option) => h('option', { value: option.value, selected: option.value === STATE.status }, option.label)),
  );
  const paymentSelect = h('select', { class: 'select', style: { width: '190px' }, 'aria-label': 'Forma de pagamento' });
  paymentSelect.replaceChildren(
    h('option', { value: 'todas', selected: STATE.paymentMethod === 'todas' }, 'Todas as formas'),
    ...store.catalog.paymentMethods.map((payment) => h('option', { value: payment.id, selected: payment.id === STATE.paymentMethod }, payment.label)),
  );

  const summaryHost = h('div');
  const tableHost = h('div');
  const pillsHost = h('div');

  const period = periodPills({
    from: STATE.from,
    to: STATE.to,
    onChange: ({ from, to }) => {
      STATE.from = from;
      STATE.to = to;
      fromInput.value = from;
      toInput.value = to;
      period.refresh();
      reload();
    },
  });
  mount(pillsHost, period.el);

  fromInput.addEventListener('change', () => {
    STATE.from = fromInput.value || fmt.today();
    period.refresh();
    reload();
  });
  toInput.addEventListener('change', () => {
    STATE.to = toInput.value || fmt.today();
    period.refresh();
    reload();
  });
  statusSelect.addEventListener('change', () => {
    STATE.status = statusSelect.value;
    reload();
  });
  paymentSelect.addEventListener('change', () => {
    STATE.paymentMethod = paymentSelect.value;
    reload();
  });

  mount(
    host,
    pageHead({
      eyebrow: 'Operação',
      title: 'Histórico de vendas',
      sub: 'Consulte, reimprima comprovantes e cancele vendas (administrador)',
      actions: [
        h(
          'button',
          { class: 'btn btn--outline', type: 'button', onClick: exportCsv },
          icon('download', { size: 16 }),
          'Exportar CSV',
        ),
        h(
          'button',
          { class: 'btn btn--primary', type: 'button', onClick: () => ctx.navigate('venda') },
          icon('cart', { size: 16 }),
          'Nova venda',
        ),
      ],
    }),
    h(
      'div',
      { class: 'card' },
      h(
        'div',
        { class: 'card__body', style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
        h(
          'div',
          { class: 'row', style: { gap: '10px', flexWrap: 'wrap' } },
          pillsHost,
          h('div', { class: 'grow' }),
          h(
            'div',
            { class: 'row-3' },
            field({ label: '', control: fromInput }),
            h('span', { class: 'muted' }, 'até'),
            field({ label: '', control: toInput }),
          ),
          statusSelect,
          paymentSelect,
          h(
            'div',
            { class: 'input-wrap', style: { width: '240px' } },
            h('span', { class: 'input-wrap__icon' }, icon('search', { size: 17 })),
            searchInput,
          ),
        ),
      ),
    ),
    summaryHost,
    h('div', { class: 'card' }, h('div', { class: 'card__body card__body--flush' }, tableHost)),
  );

  const debounced = debounce(() => reload(), 280);
  await reload();

  async function reload() {
    try {
      const data = await api.call('sales.list', {
        from: STATE.from,
        to: STATE.to,
        status: STATE.status,
        paymentMethod: STATE.paymentMethod,
        search: STATE.search,
        limit: 200,
      });
      STATE.items = data.items;
      STATE.summary = data;
      renderSummary();
      renderTable();
    } catch (error) {
      mount(tableHost, emptyState({ iconName: 'alert', title: 'Não foi possível carregar o histórico', text: errorMessage(error) }));
    }
  }

  function renderSummary() {
    mount(
      summaryHost,
      summaryStrip([
        { label: 'Vendas no período', value: String(STATE.summary.total) },
        { label: 'Faturamento', value: STATE.summary.totalSold },
        { label: 'Canceladas', value: String(STATE.summary.canceledCount), tone: STATE.summary.canceledCount ? 'var(--danger)' : null },
        {
          label: 'Ticket médio',
          value: fmt.money(STATE.summary.total ? Math.round(STATE.summary.totalSoldCents / STATE.summary.total) : 0),
        },
      ]),
    );
  }

  function renderTable() {
    if (!STATE.items.length) {
      mount(
        tableHost,
        emptyState({
          iconName: 'receipt',
          title: 'Nenhuma venda no período',
          text: 'Ajuste as datas ou registre uma nova venda.',
          action: h('button', { class: 'btn btn--primary', type: 'button', onClick: () => ctx.navigate('venda') }, icon('cart', { size: 16 }), 'Ir para a venda'),
        }),
      );
      return;
    }

    mount(
      tableHost,
      table({
        columns: [
          {
            label: 'Venda',
            render: (sale) =>
              h(
                'div',
                null,
                h('div', { class: 'cell-main' }, sale.shortNumber),
                h('div', { class: 'cell-sub' }, sale.customerName),
              ),
          },
          { label: 'Data', render: (sale) => h('div', null, h('div', null, fmt.date(sale.createdAt)), h('div', { class: 'cell-sub' }, sale.timeLabel)) },
          {
            label: 'Operador',
            render: (sale) =>
              h('div', { class: 'row-3' }, h('span', { class: 'avatar avatar--sm' }, fmt.initials(sale.userName)), h('span', null, sale.userName)),
          },
          { label: 'Itens', render: (sale) => String(sale.itemCount), align: 'center' },
          { label: 'Pagamento', render: (sale) => paymentBadge(sale.paymentMethod, sale.paymentLabel) },
          { label: 'Total', render: (sale) => h('span', { class: 'num strong' }, sale.total), align: 'right' },
          { label: 'Situação', render: (sale) => statusBadge(sale.status, sale.statusLabel), align: 'center' },
          {
            label: '',
            align: 'right',
            render: (sale) =>
              h(
                'div',
                { class: 'row-3', style: { justifyContent: 'flex-end' } },
                h(
                  'button',
                  {
                    class: 'btn btn--sm btn--ghost',
                    type: 'button',
                    title: 'Ver comprovante',
                    'aria-label': `Ver comprovante da venda ${sale.shortNumber}`,
                    onClick: (event) => {
                      event.stopPropagation();
                      ctx.navigate('comprovante', { id: sale.id });
                    },
                  },
                  icon('printer', { size: 15 }),
                ),
                h(
                  'button',
                  {
                    class: 'btn btn--sm btn--ghost',
                    type: 'button',
                    title: 'Detalhes da venda',
                    'aria-label': `Detalhes da venda ${sale.shortNumber}`,
                    onClick: (event) => {
                      event.stopPropagation();
                      openSale(sale);
                    },
                  },
                  icon('eye', { size: 15 }),
                ),
              ),
          },
        ],
        rows: STATE.items,
        onRowClick: (sale) => openSale(sale),
      }),
    );
  }

  // ------------------------------------------------------------- detalhe

  async function openSale(saleRow) {
    let sale = saleRow;
    try {
      const data = await api.call('sales.get', { id: saleRow.id });
      sale = data.sale;
    } catch {
      /* usa os dados da lista */
    }

    const body = h(
      'div',
      { class: 'stack', style: { gap: '16px' } },
      h(
        'div',
        { class: 'row', style: { justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' } },
        h(
          'div',
          { class: 'stack', style: { gap: '2px' } },
          h('div', { class: 'cell-sub' }, 'Cliente'),
          h('div', { class: 'strong' }, sale.customerName),
        ),
        h(
          'div',
          { class: 'stack', style: { gap: '2px' } },
          h('div', { class: 'cell-sub' }, 'Operador'),
          h('div', { class: 'strong' }, sale.userName),
        ),
        h(
          'div',
          { class: 'stack', style: { gap: '2px' } },
          h('div', { class: 'cell-sub' }, 'Pagamento'),
          paymentBadge(sale.paymentMethod, sale.paymentLabel),
        ),
        h(
          'div',
          { class: 'stack', style: { gap: '2px' } },
          h('div', { class: 'cell-sub' }, 'Situação'),
          statusBadge(sale.status, sale.statusLabel),
        ),
      ),
      table({
        compact: true,
        columns: [
          { label: 'Produto', render: (item) => h('div', { class: 'cell-main' }, item.productName) },
          { label: 'Qtd.', render: (item) => item.quantityLabel, align: 'center' },
          { label: 'Unitário', render: (item) => item.unitPrice, align: 'right' },
          { label: 'Total', render: (item) => h('span', { class: 'num strong' }, item.total), align: 'right' },
        ],
        rows: sale.items,
      }),
      h(
        'div',
        { class: 'stack', style: { gap: '6px' } },
        h('div', { class: 'total-row' }, h('span', null, 'Subtotal'), h('span', null, sale.subtotal)),
        h('div', { class: 'total-row total-row--discount' }, h('span', null, 'Desconto'), h('span', null, sale.discount)),
        h('div', { class: 'total-row total-row--grand' }, h('span', null, 'Total'), h('span', null, sale.total)),
        sale.changeCents ? h('div', { class: 'total-row' }, h('span', null, 'Troco'), h('span', null, sale.change)) : null,
      ),
      sale.status === 'cancelada'
        ? h(
            'div',
            { class: 'alert alert--danger' },
            icon('circleX', { size: 18 }),
            h(
              'div',
              { class: 'grow' },
              h('strong', null, 'Venda cancelada'),
              h('div', null, `${sale.canceledAtLabel || ''} • ${sale.cancelReason || 'sem motivo informado'}`),
            ),
          )
        : null,
      sale.note ? h('p', { class: 'card__sub' }, `Observação: ${sale.note}`) : null,
    );

    const modal = openModal({
      title: `Venda ${sale.shortNumber}`,
      sub: `${sale.dateLabel} às ${sale.timeLabel}`,
      size: 'lg',
      body,
      footer: [
        store.isAdmin && sale.status === 'concluida'
          ? h(
              'button',
              { class: 'btn btn--ghost', type: 'button', style: { color: 'var(--danger)' }, onClick: () => cancelSale(sale, modal) },
              icon('undo', { size: 16 }),
              'Cancelar venda',
            )
          : null,
        h('div', { class: 'grow' }),
        h(
          'button',
          { class: 'btn btn--outline', type: 'button', onClick: () => printReceipt(sale) },
          icon('printer', { size: 16 }),
          'Imprimir comprovante',
        ),
        h('button', { class: 'btn btn--primary', type: 'button', onClick: () => modal.close() }, 'Fechar'),
      ],
    });
  }

  async function printReceipt(sale) {
    try {
      const data = await api.call('sales.receipt', { id: sale.id });
      const result = printNode(receiptPaper(data.receipt));
      if (result.ok) toast.info('Impressão enviada', 'Selecione a impressora térmica de 80 mm.');
      else toast.warning('Não foi possível imprimir', result.error || '');
    } catch (error) {
      toastError(error);
    }
  }

  async function cancelSale(sale, modal) {
    const confirmed = await confirmDialog({
      title: `Cancelar venda ${sale.shortNumber}`,
      message:
        'O estoque será devolvido e o valor estornado do caixa (quando em dinheiro). Esta ação fica registrada na auditoria.',
      confirmLabel: 'Continuar',
      tone: 'danger',
      input: { label: 'Motivo do cancelamento', placeholder: 'Ex.: cliente desistiu da compra' },
    });
    if (!confirmed) return;
    try {
      await api.call('sales.cancel', { id: sale.id, reason: String(confirmed) });
      modal.close();
      toast.success('Venda cancelada', `${sale.shortNumber} • estoque devolvido`);
      await reload();
      await ctx.refreshShell();
    } catch (error) {
      toastError(error);
    }
  }

  async function exportCsv() {
    try {
      const result = await api.call('reports.exportCsv', { type: 'sales', from: STATE.from, to: STATE.to });
      if (result && result.ok) toast.success('Arquivo gerado', result.path);
      else if (result && result.canceled) toast.info('Exportação cancelada');
      else toast.warning('Não foi possível exportar', result?.error || '');
    } catch (error) {
      toastError(error);
    }
  }
}
