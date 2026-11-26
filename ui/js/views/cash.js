import { h, mount } from '../dom.js';
import { icon } from '../icons.js';
import { api, errorMessage } from '../api.js';
import { store } from '../store.js';
import { toast, toastError } from '../components/toast.js';
import { confirmDialog, openModal } from '../components/modal.js';
import {
  alert,
  card,
  emptyState,
  field,
  kpi,
  listItem,
  moneyField,
  pageHead,
  summaryStrip,
  table,
  textareaField,
} from '../components/ui.js';
import * as fmt from '../format.js';

/**
 * Tela de caixa: abertura com fundo de troco, sangria, suprimento,
 * conferência e fechamento com sobra/falta.
 */

export async function render(host, ctx) {
  mount(host, h('div', { class: 'view' }, h('div', { class: 'empty' }, 'Carregando caixa…')));

  let session = null;
  let history = [];
  try {
    const [current, historyData] = await Promise.all([
      api.call('cash.current'),
      api.call('cash.history', { limit: 20 }, { silent: true }).catch(() => ({ items: [] })),
    ]);
    session = current.session;
    history = historyData.items;
  } catch (error) {
    mount(host, emptyState({ iconName: 'alert', title: 'Não foi possível carregar o caixa', text: errorMessage(error) }));
    return;
  }

  const reload = () => render(host, ctx);

  if (!session) {
    mount(host, closedView());
    return;
  }
  mount(host, openView(session));

  // ------------------------------------------------------------------ fechado

  function closedView() {
    const openingInput = h('input', {
      class: 'input input--money',
      type: 'text',
      inputmode: 'decimal',
      placeholder: '0,00',
      value: '100,00',
      'data-autofocus': 'true',
      'aria-label': 'Fundo de troco',
    });
    const openButton = h(
      'button',
      { class: 'btn btn--success btn--lg btn--block', type: 'button' },
      icon('power', { size: 18 }),
      'Abrir caixa',
    );

    openButton.addEventListener('click', async () => {
      const cents = fmt.parseMoneyInput(openingInput.value);
      if (cents < 0) {
        toast.warning('Valor inválido', 'O fundo de troco não pode ser negativo.');
        return;
      }
      openButton.classList.add('is-loading');
      try {
        await api.call('cash.open', { openingAmount: fmt.moneyInput(cents).replace(',', '.') });
        toast.success('Caixa aberto', `Fundo de troco ${fmt.money(cents)}.`);
        await ctx.refreshShell();
        reload();
      } catch (error) {
        toastError(error);
        openButton.classList.remove('is-loading');
      }
    });

    return h(
      'div',
      { class: 'view' },
      pageHead({
        eyebrow: fmt.fullDate(fmt.today()),
        title: 'Caixa',
        sub: 'Nenhum caixa aberto neste momento',
      }),
      h(
        'div',
        { class: 'grid', style: { gridTemplateColumns: 'minmax(0, 420px) minmax(0, 1fr)', alignItems: 'start' } },
        card({
          title: 'Abertura de caixa',
          sub: 'Informe o fundo de troco disponível na gaveta',
          iconName: 'power',
          body: h(
            'div',
            { class: 'stack', style: { gap: '16px' } },
            field({
              label: 'Fundo de troco (R$)',
              hint: 'Valor em dinheiro que já está na gaveta para troco.',
              control: openingInput,
            }),
            h(
              'div',
              { class: 'quick-cash' },
              ...[0, 5000, 10000, 20000].map((value) =>
                h(
                  'button',
                  {
                    type: 'button',
                    onClick: () => {
                      openingInput.value = fmt.moneyInput(value);
                    },
                  },
                  value === 0 ? 'Sem troco' : fmt.money(value),
                ),
              ),
            ),
            openButton,
            h(
              'p',
              { class: 'field__hint', style: { lineHeight: '1.6' } },
              'Depois de abrir, o operador pode vender, registrar sangrias e suprimentos. O fechamento calcula sobra ou falta comparando o valor contado com o esperado.',
            ),
          ),
        }),
        card({
          title: 'Últimos fechamentos',
          sub: history.length ? `${history.length} caixa(s) encerrado(s)` : 'Sem histórico ainda',
          iconName: 'history',
          flush: true,
          body: history.length
            ? h(
                'div',
                { class: 'list' },
                ...history.slice(0, 8).map((entry) =>
                  listItem({
                    iconName: entry.differenceCents === 0 ? 'checkCircle' : entry.differenceCents > 0 ? 'arrowUpRight' : 'arrowDownRight',
                    title: `${entry.openedAtLabel} → ${entry.closedAtLabel}`,
                    meta: `${entry.closedByName} • esperado ${entry.expectedAmount} • contado ${entry.countedAmount}`,
                    value: entry.differenceCents === 0 ? 'Sem sobra' : entry.difference,
                    tone: entry.differenceCents === 0 ? '' : entry.differenceCents > 0 ? 'in' : 'out',
                  }),
                ),
              )
            : emptyState({
                iconName: 'wallet',
                title: 'Nenhum caixa fechado',
                text: 'O histórico aparece após o primeiro fechamento.',
              }),
        }),
      ),
    );
  }

  // ------------------------------------------------------------------- aberto

  function openView(current) {
    const actions = [
      h(
        'button',
        { class: 'btn btn--outline', type: 'button', onClick: () => moneyModal('sangria') },
        icon('arrowDownRight', { size: 16 }),
        'Sangria',
      ),
      h(
        'button',
        { class: 'btn btn--outline', type: 'button', onClick: () => moneyModal('suprimento') },
        icon('arrowUpRight', { size: 16 }),
        'Suprimento',
      ),
      h(
        'button',
        { class: 'btn btn--primary', type: 'button', onClick: openCloseModal },
        icon('power', { size: 16 }),
        'Fechar caixa',
      ),
    ];

    return h(
      'div',
      { class: 'view' },
      pageHead({
        eyebrow: `Aberto às ${current.openedAtLabel}`,
        title: 'Caixa',
        sub: `Operador ${current.openedByName} • ${current.durationLabel} de operação`,
        actions,
      }),
      h(
        'div',
        { class: 'grid grid--kpi' },
        kpi({ tone: 'brand', iconName: 'wallet', label: 'Saldo esperado', value: current.expectedAmount, foot: 'Dinheiro na gaveta' }),
        kpi({ tone: 'green', iconName: 'banknote', label: 'Vendas em dinheiro', value: current.cashSales, foot: `${current.salesCount} venda(s) no caixa` }),
        kpi({ tone: 'sky', iconName: 'arrowDownRight', label: 'Sangrias', value: current.sangrias, foot: 'Retiradas do caixa' }),
        kpi({ tone: 'violet', iconName: 'arrowUpRight', label: 'Suprimentos', value: current.suprimentos, foot: 'Entradas de dinheiro' }),
      ),
      h(
        'div',
        { class: 'grid grid--dash' },
        h(
          'div',
          { class: 'stack' },
          card({
            title: 'Movimentações do caixa',
            sub: 'Tudo o que entrou e saiu nesta sessão',
            iconName: 'history',
            flush: true,
            body: current.movements.length
              ? h(
                  'div',
                  { class: 'list' },
                  ...[...current.movements].reverse().map((movement) =>
                    listItem({
                      iconName:
                        movement.type === 'sangria'
                          ? 'arrowDownRight'
                          : movement.type === 'suprimento'
                            ? 'arrowUpRight'
                            : movement.type === 'venda'
                              ? 'banknote'
                              : movement.type === 'cancelamento'
                                ? 'undo'
                                : 'power',
                      title: movement.typeLabel + (movement.description ? ` • ${movement.description}` : ''),
                      meta: `${movement.createdAtLabel} • ${movement.userName}`,
                      value: movement.amount,
                      tone: movement.amountCents > 0 ? 'in' : movement.amountCents < 0 ? 'out' : '',
                    }),
                  ),
                )
              : emptyState({
                  iconName: 'wallet',
                  title: 'Nenhuma movimentação',
                  text: 'As vendas em dinheiro, sangrias e suprimentos aparecem aqui.',
                }),
          }),
          history.length
            ? card({
                title: 'Fechamentos anteriores',
                sub: 'Conferência dos últimos caixas',
                iconName: 'clock',
                flush: true,
                body: table({
                  compact: true,
                  columns: [
                    { label: 'Abertura', render: (row) => h('div', { class: 'cell-main' }, row.openedAtLabel), },
                    { label: 'Fechado por', render: (row) => row.closedByName },
                    { label: 'Esperado', render: (row) => row.expectedAmount, align: 'right' },
                    { label: 'Contado', render: (row) => row.countedAmount, align: 'right' },
                    {
                      label: 'Diferença',
                      align: 'right',
                      render: (row) =>
                        h(
                          'span',
                          {
                            class: 'chip',
                            style:
                              row.differenceCents === 0
                                ? { background: 'var(--green-soft)', color: 'var(--green)' }
                                : { background: 'var(--danger-soft)', color: 'var(--danger)' },
                          },
                          row.difference,
                        ),
                    },
                  ],
                  rows: history.slice(0, 10),
                }),
              })
            : null,
        ),
        h(
          'div',
          { class: 'stack' },
          card({
            title: 'Resumo da sessão',
            sub: 'Conferência rápida',
            iconName: 'receipt',
            body: h(
              'div',
              { class: 'stack', style: { gap: '12px' } },
              summaryStrip([
                { label: 'Fundo de troco', value: current.openingAmount },
                { label: 'Vendas no caixa', value: current.salesTotal },
              ]),
              h(
                'div',
                { class: 'stack', style: { gap: '8px' } },
                h('div', { class: 'total-row' }, h('span', null, 'Fundo de troco'), h('span', null, current.openingAmount)),
                h('div', { class: 'total-row' }, h('span', null, 'Vendas em dinheiro'), h('span', null, current.cashSales)),
                h('div', { class: 'total-row' }, h('span', null, 'Suprimentos'), h('span', null, current.suprimentos)),
                h('div', { class: 'total-row total-row--discount' }, h('span', null, 'Sangrias'), h('span', null, `- ${current.sangrias}`)),
                h('div', { class: 'total-row total-row--discount' }, h('span', null, 'Cancelamentos'), h('span', null, `- ${current.cancelamentos}`)),
                h('div', { class: 'total-row total-row--grand' }, h('span', null, 'Saldo esperado'), h('span', null, current.expectedAmount)),
              ),
            ),
          }),
          card({
            title: 'Recebimentos por forma',
            sub: 'Vendas concluídas nesta sessão',
            iconName: 'creditCard',
            body: current.byMethod.length
              ? h(
                  'div',
                  { class: 'stack', style: { gap: '8px' } },
                  ...current.byMethod.map((entry) =>
                    h(
                      'div',
                      { class: 'total-row' },
                      h('span', null, `${entry.label} (${entry.count})`),
                      h('span', null, entry.total),
                    ),
                  ),
                )
              : emptyState({ iconName: 'creditCard', title: 'Sem vendas', text: 'Nenhuma venda registrada nesta sessão.' }),
          }),
          card({
            title: 'Atenção',
            sub: 'Boas práticas de caixa',
            iconName: 'shield',
            body: alert({
              tone: 'info',
              title: 'Sangria acima do saldo é bloqueada',
              text: 'O sistema impede retiradas maiores que o dinheiro disponível e registra cada movimentação com o usuário responsável.',
            }),
          }),
        ),
      ),
    );
  }

  // ------------------------------------------------------------ movimentações

  function moneyModal(type) {
    const isSangria = type === 'sangria';
    const amountInput = h('input', {
      class: 'input input--money',
      type: 'text',
      inputmode: 'decimal',
      placeholder: '0,00',
      'data-autofocus': 'true',
    });
    const reasonInput = h('input', {
      class: 'input',
      type: 'text',
      placeholder: isSangria ? 'Ex.: depósito bancário, pagamento de fornecedor' : 'Ex.: troco extra, reforço de gaveta',
    });

    const saveButton = h(
      'button',
      { class: `btn ${isSangria ? 'btn--primary' : 'btn--success'}`, type: 'button' },
      isSangria ? 'Registrar sangria' : 'Registrar suprimento',
    );

    const modal = openModal({
      title: isSangria ? 'Sangria de caixa' : 'Suprimento de caixa',
      sub: isSangria ? 'Retirada de dinheiro da gaveta' : 'Entrada de dinheiro na gaveta',
      size: 'sm',
      body: h(
        'div',
        { class: 'stack', style: { gap: '14px' } },
        field({ label: 'Valor (R$)', required: true, control: amountInput }),
        field({ label: 'Motivo', required: true, control: reasonInput, hint: 'Fica registrado na auditoria do caixa.' }),
        isSangria
          ? alert({ tone: 'info', text: `Disponível em dinheiro agora: ${session.expectedAmount}` })
          : null,
      ),
      footer: [
        h('button', { class: 'btn btn--outline', type: 'button', onClick: () => modal.close() }, 'Cancelar'),
        h('div', { class: 'grow' }),
        saveButton,
      ],
    });

    saveButton.addEventListener('click', async () => {
      const cents = fmt.parseMoneyInput(amountInput.value);
      if (cents <= 0) {
        toast.warning('Valor inválido', 'Informe um valor maior que zero.');
        amountInput.focus();
        return;
      }
      if (!reasonInput.value.trim()) {
        toast.warning('Motivo obrigatório', 'Descreva o motivo da movimentação.');
        reasonInput.focus();
        return;
      }
      saveButton.classList.add('is-loading');
      try {
        await api.call(isSangria ? 'cash.sangria' : 'cash.suprimento', {
          amount: fmt.moneyInput(cents).replace(',', '.'),
          description: reasonInput.value.trim(),
        });
        modal.close();
        toast.success(isSangria ? 'Sangria registrada' : 'Suprimento registrado', fmt.money(cents));
        await ctx.refreshShell();
        reload();
      } catch (error) {
        toastError(error);
        saveButton.classList.remove('is-loading');
      }
    });
  }

  // -------------------------------------------------------------- fechamento

  function openCloseModal() {
    const countedInput = h('input', {
      class: 'input input--money',
      type: 'text',
      inputmode: 'decimal',
      value: fmt.moneyInput(session.expectedAmountCents),
      'data-autofocus': 'true',
      'aria-label': 'Valor contado na gaveta',
    });
    const notesInput = h('textarea', { class: 'textarea', rows: 2, placeholder: 'Observações do fechamento (opcional)' });
    const differenceHost = h('div');
    const context = { confirmed: false };

    const update = () => {
      const counted = fmt.parseMoneyInput(countedInput.value);
      const diff = counted - session.expectedAmountCents;
      mount(
        differenceHost,
        h(
          'div',
          { class: `change-box ${diff === 0 ? '' : diff > 0 ? '' : 'change-box--empty'}`.trim() },
          h(
            'div',
            null,
            h('div', { class: 'change-box__label' }, diff === 0 ? 'Caixa conferido' : diff > 0 ? 'Sobra de caixa' : 'Falta de caixa'),
            h('div', { class: 'card__sub', style: { marginTop: '2px' } }, `Esperado ${session.expectedAmount} • contado ${fmt.money(counted)}`),
          ),
          h('div', { class: 'change-box__value', style: diff < 0 ? { color: 'var(--danger)' } : null }, fmt.money(Math.abs(diff))),
        ),
      );
    };

    countedInput.addEventListener('input', update);

    const closeButton = h('button', { class: 'btn btn--primary', type: 'button' }, icon('check', { size: 16 }), 'Confirmar fechamento');

    const modal = openModal({
      title: 'Fechar caixa',
      sub: 'Confira o dinheiro da gaveta antes de encerrar',
      size: 'md',
      body: h(
        'div',
        { class: 'stack', style: { gap: '14px' } },
        h(
          'div',
          { class: 'stack', style: { gap: '6px' } },
          h('div', { class: 'total-row' }, h('span', null, 'Saldo esperado'), h('span', null, session.expectedAmount)),
          h('div', { class: 'total-row' }, h('span', null, 'Vendas em dinheiro'), h('span', null, session.cashSales)),
          h('div', { class: 'total-row total-row--discount' }, h('span', null, 'Sangrias'), h('span', null, `- ${session.sangrias}`)),
          h('div', { class: 'total-row' }, h('span', null, 'Suprimentos'), h('span', null, session.suprimentos)),
        ),
        h('hr', { class: 'divider' }),
        field({ label: 'Valor contado na gaveta (R$)', required: true, control: countedInput }),
        differenceHost,
        field({ label: 'Observações', control: notesInput }),
      ),
      footer: [
        h('button', { class: 'btn btn--outline', type: 'button', onClick: () => modal.close() }, 'Cancelar'),
        h('div', { class: 'grow' }),
        closeButton,
      ],
    });

    update();

    closeButton.addEventListener('click', async () => {
      const counted = fmt.parseMoneyInput(countedInput.value);
      if (counted < 0) {
        toast.warning('Valor inválido', 'O valor contado não pode ser negativo.');
        return;
      }
      closeButton.classList.add('is-loading');
      try {
        const { session: closed } = await api.call('cash.close', {
          countedAmount: fmt.moneyInput(counted).replace(',', '.'),
          notes: notesInput.value.trim(),
        });
        modal.close();
        await ctx.refreshShell();
        const diff = closed.differenceCents;
        toast.success(
          'Caixa fechado',
          diff === 0 ? 'Sem sobra ou falta.' : `${diff > 0 ? 'Sobra' : 'Falta'} de ${closed.difference}.`,
        );
        reload();
      } catch (error) {
        toastError(error);
        closeButton.classList.remove('is-loading');
      }
    });
  }
}
