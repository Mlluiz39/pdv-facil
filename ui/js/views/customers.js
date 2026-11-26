import { h, mount, debounce } from '../dom.js';
import { icon } from '../icons.js';
import { api, errorMessage } from '../api.js';
import { store } from '../store.js';
import { toast, toastError } from '../components/toast.js';
import { confirmDialog, openModal } from '../components/modal.js';
import { card, chip, emptyState, field, kpi, pageHead, table } from '../components/ui.js';
import * as fmt from '../format.js';

/** Cadastro de clientes com histórico de compras. */

const STATE = { search: '', items: [], total: 0, stats: null };

export async function render(host, ctx) {
  if (ctx.params && ctx.params.search !== undefined) STATE.search = ctx.params.search || '';

  const searchInput = h('input', {
    class: 'input',
    type: 'search',
    value: STATE.search,
    placeholder: 'Buscar por nome, documento, telefone ou e-mail…',
    'aria-label': 'Buscar cliente',
    onInput: (event) => {
      STATE.search = event.target.value;
      debounced();
    },
  });

  const statsHost = h('div', { class: 'grid grid--kpi' });
  const tableHost = h('div');

  mount(
    host,
    pageHead({
      eyebrow: 'Cadastros',
      title: 'Clientes',
      sub: 'Dados de apoio à operação e histórico de compras',
      actions: [
        h(
          'button',
          { class: 'btn btn--primary', type: 'button', onClick: () => customerModal(null) },
          icon('plus', { size: 16 }),
          'Novo cliente',
        ),
      ],
    }),
    statsHost,
    card({
      title: 'Clientes cadastrados',
      sub: 'Clique em um cliente para ver o histórico',
      iconName: 'users',
      flush: true,
      actions: [
        h(
          'div',
          { class: 'input-wrap', style: { width: '340px' } },
          h('span', { class: 'input-wrap__icon' }, icon('search', { size: 17 })),
          searchInput,
        ),
      ],
      body: tableHost,
    }),
  );

  const debounced = debounce(() => reload(), 250);
  await reload();

  async function reload() {
    try {
      const [data, stats] = await Promise.all([
        api.call('customers.list', { search: STATE.search, limit: 500, sort: 'name' }),
        api.call('customers.stats', {}, { silent: true }).catch(() => null),
      ]);
      STATE.items = data.items;
      STATE.total = data.total;
      STATE.stats = stats;
      renderStats();
      renderTable();
    } catch (error) {
      mount(tableHost, emptyState({ iconName: 'alert', title: 'Não foi possível carregar clientes', text: errorMessage(error) }));
    }
  }

  function renderStats() {
    if (!STATE.stats) return;
    mount(
      statsHost,
      kpi({ tone: 'sky', iconName: 'users', label: 'Clientes', value: String(STATE.stats.total), foot: `${STATE.stats.active} ativo(s)` }),
      kpi({ tone: 'green', iconName: 'receipt', label: 'Já compraram', value: String(STATE.stats.buyers), foot: 'Clientes com venda registrada' }),
      kpi({
        tone: 'violet',
        iconName: 'dollar',
        label: 'Ticket médio por cliente',
        value: averageTicket(),
        foot: 'Clientes identificados',
      }),
    );
  }

  function averageTicket() {
    const buyers = STATE.items.filter((customer) => customer.purchases > 0);
    if (!buyers.length) return '—';
    const total = buyers.reduce((acc, customer) => acc + customer.totalSpentCents, 0);
    const purchases = buyers.reduce((acc, customer) => acc + customer.purchases, 0);
    return fmt.money(purchases ? Math.round(total / purchases) : 0);
  }

  function renderTable() {
    if (!STATE.items.length) {
      mount(
        tableHost,
        emptyState({
          iconName: 'users',
          title: STATE.search ? 'Nenhum cliente encontrado' : 'Nenhum cliente cadastrado',
          text: STATE.search ? `Nada corresponde a "${STATE.search}".` : 'Cadastre clientes para acompanhar compras e preferências.',
          action: h('button', { class: 'btn btn--primary', type: 'button', onClick: () => customerModal(null) }, icon('plus', { size: 16 }), 'Novo cliente'),
        }),
      );
      return;
    }

    mount(
      tableHost,
      table({
        columns: [
          {
            label: 'Cliente',
            render: (customer) =>
              h(
                'div',
                { class: 'row-3' },
                h('span', { class: 'avatar' }, fmt.initials(customer.name)),
                h(
                  'div',
                  null,
                  h('div', { class: 'cell-main' }, customer.name),
                  h('div', { class: 'cell-sub' }, customer.document || 'sem documento'),
                ),
              ),
          },
          {
            label: 'Contato',
            render: (customer) =>
              h(
                'div',
                null,
                h('div', { class: 'cell-main', style: { fontWeight: '500' } }, customer.phone || '—'),
                h('div', { class: 'cell-sub' }, customer.email || ''),
              ),
          },
          { label: 'Compras', render: (customer) => String(customer.purchases), align: 'center' },
          { label: 'Total gasto', render: (customer) => h('span', { class: 'num strong' }, customer.totalSpent), align: 'right' },
          { label: 'Última compra', render: (customer) => customer.lastPurchaseLabel, align: 'center' },
          {
            label: 'Situação',
            align: 'center',
            render: (customer) =>
              customer.active ? chip('Ativo', 'green') : chip('Inativo', 'outline'),
          },
          {
            label: '',
            align: 'right',
            render: (customer) =>
              h(
                'div',
                { class: 'row-3', style: { justifyContent: 'flex-end' } },
                h(
                  'button',
                  {
                    class: 'btn btn--sm btn--ghost',
                    type: 'button',
                    title: 'Editar cliente',
                    'aria-label': `Editar ${customer.name}`,
                    onClick: (event) => {
                      event.stopPropagation();
                      customerModal(customer);
                    },
                  },
                  icon('pencil', { size: 15 }),
                ),
                store.isAdmin
                  ? h(
                      'button',
                      {
                        class: 'btn btn--sm btn--ghost',
                        type: 'button',
                        title: 'Excluir cliente',
                        'aria-label': `Excluir ${customer.name}`,
                        style: { color: 'var(--danger)' },
                        onClick: (event) => {
                          event.stopPropagation();
                          removeCustomer(customer);
                        },
                      },
                      icon('trash', { size: 15 }),
                    )
                  : null,
              ),
          },
        ],
        rows: STATE.items,
        onRowClick: (customer) => customerDetail(customer),
      }),
    );
  }

  // ------------------------------------------------------------ detalhe

  async function customerDetail(customer) {
    let detail = customer;
    try {
      const data = await api.call('customers.get', { id: customer.id });
      detail = data.customer;
    } catch {
      /* usa os dados da lista */
    }

    const modal = openModal({
      title: detail.name,
      sub: detail.document || detail.phone || 'Cliente sem documento',
      size: 'md',
      body: h(
        'div',
        { class: 'stack', style: { gap: '16px' } },
        h(
          'div',
          { class: 'grid', style: { gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: '10px' } },
          h('div', { class: 'kpi kpi--sky', style: { minHeight: 'auto', padding: '12px' } },
            h('span', { class: 'kpi__label' }, 'Compras'),
            h('strong', { class: 'kpi__value', style: { fontSize: '19px' } }, String(detail.purchases)),
          ),
          h('div', { class: 'kpi kpi--green', style: { minHeight: 'auto', padding: '12px' } },
            h('span', { class: 'kpi__label' }, 'Total gasto'),
            h('strong', { class: 'kpi__value', style: { fontSize: '19px' } }, detail.totalSpent),
          ),
          h('div', { class: 'kpi kpi--violet', style: { minHeight: 'auto', padding: '12px' } },
            h('span', { class: 'kpi__label' }, 'Última'),
            h('strong', { class: 'kpi__value', style: { fontSize: '19px' } }, detail.lastPurchaseLabel),
          ),
        ),
        detail.phone || detail.email || detail.address
          ? h(
              'div',
              { class: 'stack', style: { gap: '4px' } },
              detail.phone ? h('div', { class: 'row-3' }, icon('user', { size: 15 }), h('span', null, detail.phone)) : null,
              detail.email ? h('div', { class: 'row-3' }, icon('fileText', { size: 15 }), h('span', null, detail.email)) : null,
              detail.address ? h('div', { class: 'row-3' }, icon('store', { size: 15 }), h('span', null, detail.address)) : null,
            )
          : null,
        detail.notes ? h('p', { class: 'card__sub' }, detail.notes) : null,
        h('div', { class: 'eyebrow neutral' }, 'Últimas compras'),
        detail.recentSales && detail.recentSales.length
          ? table({
              compact: true,
              columns: [
                { label: 'Venda', render: (row) => row.number },
                { label: 'Data', render: (row) => row.createdAtLabel },
                { label: 'Total', render: (row) => row.total, align: 'right' },
                {
                  label: '',
                  align: 'right',
                  render: (row) =>
                    h(
                      'button',
                      {
                        class: 'btn btn--sm btn--ghost',
                        type: 'button',
                        onClick: () => {
                          modal.close();
                          ctx.navigate('comprovante', { id: row.id });
                        },
                      },
                      icon('receipt', { size: 15 }),
                      'Comprovante',
                    ),
                },
              ],
              rows: detail.recentSales,
            })
          : emptyState({ iconName: 'receipt', title: 'Nenhuma compra registrada', text: 'As vendas vinculadas a este cliente aparecem aqui.' }),
      ),
      footer: [
        h('button', { class: 'btn btn--outline', type: 'button', onClick: () => modal.close() }, 'Fechar'),
        h('div', { class: 'grow' }),
        h('button', { class: 'btn btn--primary', type: 'button', onClick: () => { modal.close(); customerModal(detail); } }, icon('pencil', { size: 16 }), 'Editar cliente'),
      ],
    });
  }

  // ------------------------------------------------------------ formulário

  function customerModal(customer) {
    const editing = Boolean(customer);
    const nameInput = h('input', { class: 'input', type: 'text', value: customer?.name || '', 'data-autofocus': 'true' });
    const docInput = h('input', { class: 'input', type: 'text', value: customer?.document || '', placeholder: 'CPF, CNPJ ou outro' });
    const phoneInput = h('input', { class: 'input', type: 'text', value: customer?.phone || '', placeholder: '(00) 00000-0000' });
    const emailInput = h('input', { class: 'input', type: 'email', value: customer?.email || '', placeholder: 'cliente@email.com' });
    const addressInput = h('input', { class: 'input', type: 'text', value: customer?.address || '' });
    const notesInput = h('textarea', { class: 'textarea', rows: 2 });
    notesInput.value = customer?.notes || '';
    const activeCheck = h('input', { type: 'checkbox', checked: customer ? customer.active : true });

    const saveButton = h('button', { class: 'btn btn--primary', type: 'button' }, editing ? 'Salvar alterações' : 'Cadastrar cliente');

    const modal = openModal({
      title: editing ? 'Editar cliente' : 'Novo cliente',
      sub: editing ? customer.name : 'Cadastro de apoio à venda',
      size: 'lg',
      body: h(
        'div',
        { class: 'stack', style: { gap: '16px' } },
        h(
          'div',
          { class: 'form-grid' },
          field({ label: 'Nome completo / razão social', required: true, control: nameInput, className: 'span-2' }),
          field({ label: 'Documento', control: docInput }),
          field({ label: 'Telefone', control: phoneInput }),
          field({ label: 'E-mail', control: emailInput }),
          field({ label: 'Endereço', control: addressInput }),
          field({ label: 'Observações', control: notesInput, className: 'span-full' }),
        ),
        h('label', { class: 'check' }, activeCheck, 'Cliente ativo'),
      ),
      footer: [
        h('div', { class: 'grow' }),
        h('button', { class: 'btn btn--outline', type: 'button', onClick: () => modal.close() }, 'Cancelar'),
        saveButton,
      ],
    });

    saveButton.addEventListener('click', async () => {
      const payload = {
        name: nameInput.value.trim(),
        document: docInput.value.trim(),
        phone: phoneInput.value.trim(),
        email: emailInput.value.trim(),
        address: addressInput.value.trim(),
        notes: notesInput.value.trim(),
        active: activeCheck.checked,
      };
      if (payload.name.length < 3) {
        toast.warning('Nome obrigatório', 'Informe o nome do cliente (mínimo 3 letras).');
        nameInput.focus();
        return;
      }
      saveButton.classList.add('is-loading');
      try {
        if (editing) {
          await api.call('customers.update', { id: customer.id, ...payload });
          toast.success('Cliente atualizado', payload.name);
        } else {
          await api.call('customers.create', payload);
          toast.success('Cliente cadastrado', payload.name);
        }
        modal.close();
        await reload();
      } catch (error) {
        toastError(error);
      } finally {
        saveButton.classList.remove('is-loading');
      }
    });
  }

  async function removeCustomer(customer) {
    const confirmed = await confirmDialog({
      title: 'Excluir cliente',
      message: `Deseja excluir "${customer.name}"? Clientes com vendas registradas serão apenas desativados.`,
      confirmLabel: 'Excluir',
      tone: 'danger',
    });
    if (!confirmed) return;
    try {
      const result = await api.call('customers.remove', { id: customer.id });
      toast.success(result.deleted ? 'Cliente excluído' : 'Cliente desativado', customer.name);
      await reload();
    } catch (error) {
      toastError(error);
    }
  }
}
