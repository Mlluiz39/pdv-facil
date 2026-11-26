import { h, mount, debounce } from '../dom.js';
import { icon } from '../icons.js';
import { api, errorMessage } from '../api.js';
import { store } from '../store.js';
import { toast, toastError } from '../components/toast.js';
import { confirmDialog, openModal } from '../components/modal.js';
import {
  card,
  chip,
  emptyState,
  field,
  kpi,
  moneyField,
  pageHead,
  table,
  textField,
} from '../components/ui.js';
import * as fmt from '../format.js';

/** Cadastro de produtos, estoque e categorias. */

const STATE = {
  search: '',
  categoryId: null,
  status: 'active',
  sort: 'name',
  items: [],
  total: 0,
  categories: [],
  stats: null,
};

export async function render(host, ctx) {
  if (ctx.params && ctx.params.search !== undefined) {
    STATE.search = ctx.params.search || '';
  }

  const searchInput = h('input', {
    class: 'input',
    type: 'search',
    value: STATE.search,
    placeholder: 'Buscar por nome ou código de barras…',
    'aria-label': 'Buscar produto',
    onInput: (event) => {
      STATE.search = event.target.value;
      debouncedReload();
    },
  });

  const categorySelect = h('select', {
    class: 'select',
    style: { width: '190px' },
    'aria-label': 'Filtrar por categoria',
    onChange: (event) => {
      STATE.categoryId = event.target.value ? Number(event.target.value) : null;
      reload();
    },
  });

  const sortSelect = h('select', {
    class: 'select',
    style: { width: '180px' },
    'aria-label': 'Ordenar produtos',
    onChange: (event) => {
      STATE.sort = event.target.value;
      reload();
    },
  });
  mountOptions(
    sortSelect,
    [
      { value: 'name', label: 'Nome (A-Z)' },
      { value: 'recent', label: 'Alterados recentemente' },
      { value: 'stock_asc', label: 'Menor estoque' },
      { value: 'price_desc', label: 'Maior preço' },
      { value: 'price_asc', label: 'Menor preço' },
    ],
    STATE.sort,
  );

  const pillsHost = h('div', { class: 'pills' });
  const statsHost = h('div', { class: 'grid grid--kpi' });
  const tableHost = h('div');

  const canManage = store.isAdmin;

  mount(
    host,
    pageHead({
      eyebrow: 'Cadastros',
      title: 'Produtos e estoque',
      sub: 'Catálogo, preços e movimentações auditadas',
      actions: [
        h(
          'button',
          { class: 'btn btn--outline', type: 'button', onClick: exportCsv },
          icon('download', { size: 16 }),
          'Exportar CSV',
        ),
        h(
          'button',
          { class: 'btn btn--outline', type: 'button', onClick: openCategories },
          icon('tag', { size: 16 }),
          'Categorias',
        ),
        canManage
          ? h(
              'button',
              { class: 'btn btn--primary', type: 'button', onClick: () => productModal(null) },
              icon('plus', { size: 16 }),
              'Novo produto',
            )
          : null,
      ],
    }),
    statsHost,
    canManage ? scanCard() : null,
    card({
      title: 'Catálogo',
      sub: 'Use a busca ou filtre por categoria e situação de estoque',
      iconName: 'package',
      flush: true,
      actions: [
        h('div', { class: 'input-wrap', style: { width: '300px' } },
          h('span', { class: 'input-wrap__icon' }, icon('search', { size: 17 })),
          searchInput,
        ),
        categorySelect,
        sortSelect,
      ],
      body: h('div', null, h('div', { style: { padding: '0 20px 8px' } }, pillsHost), tableHost),
    }),
  );

  const debouncedReload = debounce(() => reload(), 260);

  await reloadCategories();
  await reload();

  // ------------------------------------------------------------------- dados

  async function reloadCategories() {
    try {
      const { items } = await api.call('categories.list', {}, { silent: true });
      STATE.categories = items;
      mountOptions(
        categorySelect,
        [
          { value: '', label: 'Todas as categorias' },
          ...items.map((category) => ({ value: category.id, label: `${category.name} (${category.productCount})` })),
        ],
        STATE.categoryId || '',
      );
    } catch {
      /* categorias são opcionais na tela */
    }
  }

  async function reload() {
    try {
      const filters = {
        search: STATE.search,
        categoryId: STATE.categoryId,
        sort: STATE.sort,
        limit: 500,
      };
      if (STATE.status === 'active') filters.active = true;
      if (STATE.status === 'inactive') filters.active = false;
      if (STATE.status === 'low') {
        filters.active = true;
        filters.stock = 'low';
      }
      if (STATE.status === 'out') {
        filters.active = true;
        filters.stock = 'out';
      }

      const [data, stats] = await Promise.all([
        api.call('products.list', filters),
        api.call('products.stats', {}, { silent: true }).catch(() => null),
      ]);
      STATE.items = data.items;
      STATE.total = data.total;
      STATE.stats = stats;
      renderStats();
      renderPills();
      renderTable();
    } catch (error) {
      mount(tableHost, emptyState({ iconName: 'alert', title: 'Não foi possível carregar os produtos', text: errorMessage(error) }));
    }
  }

  function renderStats() {
    if (!STATE.stats) {
      mount(statsHost);
      return;
    }
    mount(
      statsHost,
      kpi({ tone: 'sky', iconName: 'package', label: 'Produtos ativos', value: String(STATE.stats.active), foot: `${STATE.stats.total} cadastrados no total` }),
      kpi({
        tone: STATE.stats.lowStock ? 'amber' : 'teal',
        iconName: 'alert',
        label: 'Estoque baixo',
        value: String(STATE.stats.lowStock),
        foot: `${STATE.stats.outOfStock} zerado(s)`,
      }),
      kpi({ tone: 'green', iconName: 'dollar', label: 'Estoque a preço de venda', value: fmt.money(STATE.stats.stockValueCents), foot: 'Potencial de faturamento' }),
      kpi({ tone: 'violet', iconName: 'tag', label: 'Custo do estoque', value: fmt.money(STATE.stats.stockCostCents), foot: 'Capital imobilizado' }),
    );
  }

  function renderPills() {
    const options = [
      { id: 'active', label: 'Ativos' },
      { id: 'low', label: 'Estoque baixo' },
      { id: 'out', label: 'Zerados' },
      { id: 'inactive', label: 'Inativos' },
      { id: 'all', label: 'Todos' },
    ];
    mount(
      pillsHost,
      ...options.map((option) =>
        h(
          'button',
          {
            class: `pill ${STATE.status === option.id ? 'is-active' : ''}`.trim(),
            type: 'button',
            onClick: () => {
              STATE.status = option.id;
              reload();
            },
          },
          option.label,
        ),
      ),
    );
  }

  function renderTable() {
    if (!STATE.items.length) {
      mount(
        tableHost,
        emptyState({
          iconName: 'package',
          title: STATE.search ? 'Nenhum produto encontrado' : 'Nenhum produto cadastrado',
          text: STATE.search
            ? `Nada corresponde a "${STATE.search}".`
            : 'Cadastre o primeiro produto para começar a vender.',
          action: canManage
            ? h('button', { class: 'btn btn--primary', type: 'button', onClick: () => productModal(null) }, icon('plus', { size: 16 }), 'Novo produto')
            : null,
        }),
      );
      return;
    }

    mount(
      tableHost,
      table({
        columns: [
          {
            label: 'Produto',
            render: (row) =>
              h(
                'div',
                null,
                h('div', { class: 'cell-main' }, row.name),
                h('div', { class: 'cell-sub' }, row.barcode || 'sem código de barras'),
              ),
          },
          {
            label: 'Categoria',
            render: (row) => chip(row.categoryName, row.categoryColor || 'outline'),
          },
          { label: 'Preço', render: (row) => h('span', { class: 'num strong' }, row.price), align: 'right' },
          {
            label: 'Estoque',
            align: 'right',
            render: (row) =>
              h(
                'span',
                {
                  class: 'chip',
                  style: row.isOutOfStock
                    ? { background: 'var(--danger-soft)', color: 'var(--danger)' }
                    : row.isLowStock
                      ? { background: 'var(--amber-soft)', color: 'var(--amber)' }
                      : { background: 'var(--green-soft)', color: 'var(--green)' },
                },
                row.stockLabel,
              ),
          },
          { label: 'Mínimo', render: (row) => h('span', { class: 'muted num' }, row.minStockLabel), align: 'right' },
          {
            label: 'Situação',
            align: 'center',
            render: (row) =>
              row.active
                ? h('span', { class: 'chip chip--green' }, 'Ativo')
                : h('span', { class: 'chip chip--outline' }, 'Inativo'),
          },
          {
            label: '',
            align: 'right',
            render: (row) =>
              h(
                'div',
                { class: 'row-3', style: { justifyContent: 'flex-end' } },
                h(
                  'button',
                  {
                    class: 'btn btn--sm btn--ghost',
                    type: 'button',
                    title: 'Ver histórico de estoque',
                    'aria-label': `Histórico de estoque de ${row.name}`,
                    onClick: (event) => {
                      event.stopPropagation();
                      stockHistory(row);
                    },
                  },
                  icon('history', { size: 15 }),
                ),
                canManage
                  ? h(
                      'button',
                      {
                        class: 'btn btn--sm btn--ghost',
                        type: 'button',
                        title: 'Ajustar estoque',
                        'aria-label': `Ajustar estoque de ${row.name}`,
                        onClick: (event) => {
                          event.stopPropagation();
                          stockModal(row);
                        },
                      },
                      icon('scale', { size: 15 }),
                    )
                  : null,
                canManage
                  ? h(
                      'button',
                      {
                        class: 'btn btn--sm btn--ghost',
                        type: 'button',
                        title: 'Editar produto',
                        'aria-label': `Editar ${row.name}`,
                        onClick: (event) => {
                          event.stopPropagation();
                          productModal(row);
                        },
                      },
                      icon('pencil', { size: 15 }),
                    )
                  : null,
              ),
          },
        ],
        rows: STATE.items,
      }),
    );
  }

  // ------------------------------------------------- cadastro rápido (leitor)

  /**
   * Fluxo pensado para quem está cadastrando o mercado inteiro:
   * passeia o leitor pelo produto. Se o código já existe, abre para edição;
   * se é novo, abre o formulário com o código preenchido.
   */
  function scanCard() {
    const input = h('input', {
      class: 'input',
      type: 'text',
      placeholder: 'Passe o leitor no produto ou digite o código…',
      'aria-label': 'Código de barras para cadastro rápido',
      autocomplete: 'off',
      onKeydown: (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          handleScan(event.target.value);
        }
      },
    });

    const handleScan = async (rawCode) => {
      const code = String(rawCode || '').trim();
      if (!code) return;
      input.value = '';
      try {
        const { product } = await api.call('products.byBarcode', { barcode: code }, { silent: true });
        if (product) {
          toast.info('Código já cadastrado', `${product.name} • ${product.price}`);
          productModal(product, { onSaved: () => input.focus() });
          return;
        }
        toast.info('Código novo', `Preencha os dados de ${code}.`);
        productModal(null, { barcode: code, onSaved: () => input.focus() });
      } catch (error) {
        toastError(error);
      }
    };

    return h(
      'div',
      { class: 'card card--tinted' },
      h(
        'div',
        { class: 'card__body', style: { display: 'flex', gap: '14px', alignItems: 'center', flexWrap: 'wrap' } },
        h(
          'div',
          { class: 'kpi__icon', style: { background: 'var(--brand-soft)', color: 'var(--brand-strong)', width: '38px', height: '38px' } },
          icon('barcode', { size: 19 }),
        ),
        h(
          'div',
          { class: 'grow', style: { minWidth: '260px' } },
          h('div', { class: 'card__title', style: { fontSize: '15px' } }, 'Cadastro rápido com leitor'),
          h('div', { class: 'card__sub' }, 'Leia o código de barras: se for novo, o formulário abre com o código já preenchido.'),
        ),
        h('div', { class: 'input-wrap', style: { width: 'min(420px, 100%)' } },
          h('span', { class: 'input-wrap__icon' }, icon('barcode', { size: 17 })),
          input,
          h('div', { class: 'input-wrap__action' }, h('span', { class: 'chip chip--outline' }, 'Enter')),
        ),
        h(
          'button',
          { class: 'btn btn--outline', type: 'button', onClick: () => input.focus() },
          icon('search', { size: 16 }),
          'Focar leitura',
        ),
      ),
    );
  }

  // ------------------------------------------------------------- modal produto

  function productModal(product, options = {}) {
    const editing = Boolean(product);
    const nameInput = h('input', {
      class: 'input',
      type: 'text',
      value: product?.name || '',
      'data-autofocus': 'true',
      onKeydown: (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          priceInput.focus();
        }
      },
    });
    const barcodeHint = h('div', { class: 'field__hint' }, 'Aceita EAN-13, EAN-8, UPC-A, GTIN-14 ou código interno da loja.');

    /** Mostra o que o código realmente é (formato, país, validade, tipo de etiqueta). */
    const inspectBarcode = debounce(async () => {
      const code = barcodeInput.value.trim();
      if (!code) {
        mount(barcodeHint, 'Aceita EAN-13, EAN-8, UPC-A, GTIN-14 ou código interno da loja.');
        return;
      }
      try {
        const { analysis } = await api.call('barcode.analyze', { code }, { silent: true });
        const chipTone = analysis.checkDigitOk === false ? 'rose' : analysis.kind === 'varejo' ? 'green' : 'amber';
        mount(
          barcodeHint,
          h(
            'div',
            { class: 'row', style: { gap: '6px', flexWrap: 'wrap', marginTop: '2px' } },
            chip(analysis.format, chipTone),
            analysis.country ? chip(analysis.country, 'outline') : null,
            // Em etiqueta interna o dígito pode não seguir o padrão: não alarmar.
            analysis.checkDigitOk === false && (analysis.kind === 'varejo' || analysis.kind === 'livro')
              ? chip('dígito verificador inválido', 'rose')
              : analysis.checkDigitOk
                ? chip('válido', 'green')
                : null,
            analysis.kind !== 'varejo' ? chip(analysis.kindLabel, 'amber') : null,
          ),
          h('div', { style: { marginTop: '4px', lineHeight: '1.5' } }, analysis.hint),
        );
      } catch {
        /* a dica é informativa: falha não bloqueia o cadastro */
      }
    }, 350);

    const barcodeInput = h('input', {
      class: 'input',
      type: 'text',
      value: product?.barcode || options.barcode || '',
      placeholder: 'Escaneie ou digite',
      onInput: () => inspectBarcode(),
      // O leitor "digita" o código; manter o foco no nome agiliza o cadastro.
      onKeydown: (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          nameInput.focus();
        }
      },
    });
    const priceInput = h('input', {
      class: 'input input--money',
      type: 'text',
      inputmode: 'decimal',
      value: product ? fmt.moneyInput(product.priceCents) : '',
      placeholder: '0,00',
      // No cadastro rápido, Enter no preço já salva o produto.
      onKeydown: (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          saveButton.click();
        }
      },
    });
    const costInput = h('input', { class: 'input input--money', type: 'text', inputmode: 'decimal', value: product ? fmt.moneyInput(product.costCents) : '', placeholder: '0,00' });
    const stockInput = h('input', { class: 'input input--qty', type: 'text', inputmode: 'decimal', value: product ? fmt.quantity(product.stock) : '0' });
    const minStockInput = h('input', { class: 'input input--qty', type: 'text', inputmode: 'decimal', value: product ? fmt.quantity(product.minStock) : '0' });
    const categorySelect = h('select', { class: 'select' });
    const unitSelect = h('select', { class: 'select' });
    const activeCheck = h('input', { type: 'checkbox', checked: product ? product.active : true });

    mountOptions(
      categorySelect,
      [{ value: '', label: 'Sem categoria' }, ...STATE.categories.map((category) => ({ value: category.id, label: category.name }))],
      product?.categoryId || '',
    );
    mountOptions(
      unitSelect,
      store.catalog.units.map((unit) => ({ value: unit.id, label: unit.label })),
      product?.unit || 'UN',
    );

    if (barcodeInput.value) inspectBarcode();

    const saveButton = h('button', { class: 'btn btn--primary', type: 'button' }, editing ? 'Salvar alterações' : 'Cadastrar produto');

    const modal = openModal({
      title: editing ? 'Editar produto' : 'Novo produto',
      sub: editing ? product.name : 'Cadastre um item do catálogo',
      size: 'lg',
      body: h(
        'div',
        { class: 'stack', style: { gap: '16px' } },
        h(
          'div',
          { class: 'form-grid' },
          field({ label: 'Nome do produto', required: true, control: nameInput, className: 'span-2' }),
          h(
            'div',
            { class: 'field' },
            h('label', { class: 'field__label' }, 'Código de barras'),
            barcodeInput,
            barcodeHint,
          ),
          field({ label: 'Categoria', control: categorySelect }),
          field({ label: 'Unidade', control: unitSelect, hint: 'KG/L permitem venda por peso.' }),
          field({ label: 'Preço de venda (R$)', required: true, control: priceInput }),
          field({ label: 'Custo (R$)', control: costInput, hint: 'Usado no cálculo de lucro dos relatórios.' }),
          editing
            ? null
            : field({ label: 'Estoque inicial', control: stockInput, hint: 'Gera uma entrada auditada no estoque.' }),
          field({ label: 'Estoque mínimo', control: minStockInput, hint: 'Abaixo deste valor o produto entra em alerta.' }),
        ),
        editing
          ? null
          : null,
        h('label', { class: 'check' }, activeCheck, 'Produto ativo (aparece na venda)'),
      ),
      footer: [
        editing
          ? h(
              'button',
              {
                class: 'btn btn--ghost',
                type: 'button',
                style: { color: 'var(--danger)' },
                onClick: () => removeProduct(product, modal),
              },
              icon('trash', { size: 16 }),
              'Excluir',
            )
          : null,
        h('div', { class: 'grow' }),
        h('button', { class: 'btn btn--outline', type: 'button', onClick: () => modal.close() }, 'Cancelar'),
        saveButton,
      ],
    });

    saveButton.addEventListener('click', async () => {
      const payload = {
        name: nameInput.value.trim(),
        barcode: barcodeInput.value.trim(),
        categoryId: categorySelect.value || null,
        unit: unitSelect.value,
        price: fmt.moneyInput(fmt.parseMoneyInput(priceInput.value)).replace(',', '.'),
        cost: fmt.moneyInput(fmt.parseMoneyInput(costInput.value)).replace(',', '.'),
        minStock: String(minStockInput.value).replace(',', '.'),
        active: activeCheck.checked,
      };
      if (!payload.name) {
        toast.warning('Nome obrigatório', 'Informe o nome do produto.');
        nameInput.focus();
        return;
      }
      // Código de fabricante com dígito verificador inválido: confirma antes de gravar.
      try {
        const { analysis } = await api.call('barcode.analyze', { code: payload.barcode }, { silent: true });
        if (analysis.checkDigitOk === false) {
          const proceed = await confirmDialog({
            title: 'Código com dígito verificador inválido',
            message:
              `O código ${payload.barcode} não passa na validação do ${analysis.format}. ` +
              'Isso costuma indicar erro de digitação ou etiqueta danificada — mas códigos internos da loja podem não seguir a regra. Salvar mesmo assim?',
            confirmLabel: 'Salvar assim',
            cancelLabel: 'Corrigir código',
            tone: 'danger',
          });
          if (!proceed) {
            barcodeInput.focus();
            return;
          }
        }
      } catch {
        /* se a análise falhar, segue o cadastro */
      }

      saveButton.classList.add('is-loading');
      try {
        if (editing) {
          await api.call('products.update', { id: product.id, ...payload });
          toast.success('Produto atualizado', payload.name);
        } else {
          await api.call('products.create', { ...payload, stock: String(stockInput.value).replace(',', '.') });
          toast.success('Produto cadastrado', payload.name);
        }
        modal.close();
        await reloadCategories();
        await reload();
        await ctx.refreshShell();
        if (typeof options.onSaved === 'function') options.onSaved();
      } catch (error) {
        toastError(error);
      } finally {
        saveButton.classList.remove('is-loading');
      }
    });
  }

  async function removeProduct(product, modal) {
    const confirmed = await confirmDialog({
      title: 'Excluir produto',
      message: `Deseja remover "${product.name}"? Se houver vendas registradas, o produto será apenas desativado para preservar o histórico.`,
      confirmLabel: 'Excluir',
      tone: 'danger',
    });
    if (!confirmed) return;
    try {
      const result = await api.call('products.remove', { id: product.id });
      modal.close();
      toast.success(result.deleted ? 'Produto excluído' : 'Produto desativado', product.name);
      await reload();
    } catch (error) {
      toastError(error);
    }
  }

  // ------------------------------------------------------------- estoque modal

  function stockModal(product) {
    const modeSelect = h('select', { class: 'select' });
    mountOptions(
      modeSelect,
      [
        { value: 'entrada', label: 'Entrada (compra/recebimento)' },
        { value: 'saida', label: 'Saída (perda/quebra)' },
        { value: 'ajuste', label: 'Ajuste de inventário (define o saldo)' },
      ],
      'entrada',
    );
    const qtyInput = h('input', { class: 'input input--qty', type: 'text', inputmode: 'decimal', value: '1', 'data-autofocus': 'true' });
    const reasonInput = h('input', { class: 'input', type: 'text', placeholder: 'Ex.: nota fiscal 1234, inventário mensal' });
    const hintBox = h('div', { class: 'field__hint' }, `Estoque atual: ${product.stockLabel}`);

    modeSelect.addEventListener('change', () => {
      hintBox.textContent =
        modeSelect.value === 'ajuste'
          ? `Informe o saldo final desejado. Estoque atual: ${product.stockLabel}`
          : `Informe a quantidade a ${modeSelect.value === 'entrada' ? 'adicionar' : 'retirar'}. Estoque atual: ${product.stockLabel}`;
    });

    const saveButton = h('button', { class: 'btn btn--primary', type: 'button' }, 'Registrar movimentação');

    const modal = openModal({
      title: 'Movimentar estoque',
      sub: product.name,
      size: 'sm',
      body: h(
        'div',
        { class: 'stack', style: { gap: '14px' } },
        field({ label: 'Tipo de movimentação', control: modeSelect }),
        field({ label: 'Quantidade', required: true, control: qtyInput, hint: '' }),
        hintBox,
        field({ label: 'Motivo', required: true, control: reasonInput, hint: 'Registrado na auditoria com seu usuário.' }),
      ),
      footer: [
        h('button', { class: 'btn btn--outline', type: 'button', onClick: () => modal.close() }, 'Cancelar'),
        h('div', { class: 'grow' }),
        saveButton,
      ],
    });

    saveButton.addEventListener('click', async () => {
      const qty = String(qtyInput.value).replace(',', '.');
      if (!qty || Number(qty) === 0) {
        toast.warning('Quantidade inválida', 'Informe uma quantidade diferente de zero.');
        qtyInput.focus();
        return;
      }
      if (reasonInput.value.trim().length < 3) {
        toast.warning('Motivo obrigatório', 'Descreva o motivo da movimentação.');
        reasonInput.focus();
        return;
      }
      saveButton.classList.add('is-loading');
      try {
        await api.call('products.adjustStock', {
          productId: product.id,
          mode: modeSelect.value,
          quantity: qty,
          reason: reasonInput.value.trim(),
        });
        modal.close();
        toast.success('Estoque atualizado', product.name);
        await reload();
        await ctx.refreshShell();
      } catch (error) {
        toastError(error);
      } finally {
        saveButton.classList.remove('is-loading');
      }
    });
  }

  async function stockHistory(product) {
    const host = h('div', { class: 'stack', style: { gap: '12px' } }, h('div', { class: 'empty' }, 'Carregando histórico…'));
    const modal = openModal({
      title: 'Histórico de estoque',
      sub: product.name,
      size: 'lg',
      body: host,
      footer: [h('div', { class: 'grow' }), h('button', { class: 'btn btn--outline', type: 'button', onClick: () => modal.close() }, 'Fechar')],
    });

    try {
      const { items } = await api.call('products.movements', { productId: product.id, limit: 100 });
      mount(
        host,
        items.length
          ? table({
              compact: true,
              columns: [
                { label: 'Data', render: (row) => fmt.dateTime(row.createdAt) },
                { label: 'Tipo', render: (row) => chip(row.typeLabel, row.quantity > 0 ? 'green' : 'rose') },
                {
                  label: 'Qtd.',
                  align: 'right',
                  render: (row) => h('span', { class: 'num strong', style: { color: row.quantity > 0 ? 'var(--green)' : 'var(--danger)' } }, row.quantityLabel),
                },
                { label: 'Saldo', render: (row) => row.balanceLabel, align: 'right' },
                { label: 'Motivo', render: (row) => h('span', { class: 'cell-sub' }, row.reason || '—') },
                { label: 'Usuário', render: (row) => h('span', { class: 'cell-sub' }, row.userName) },
              ],
              rows: items,
            })
          : emptyState({ iconName: 'history', title: 'Sem movimentações', text: 'Nenhuma alteração de estoque registrada para este produto.' }),
      );
    } catch (error) {
      mount(host, emptyState({ iconName: 'alert', title: 'Falha ao carregar histórico', text: errorMessage(error) }));
    }
  }

  // ------------------------------------------------------------ categorias

  function openCategories() {
    const nameInput = h('input', { class: 'input', type: 'text', placeholder: 'Nome da nova categoria' });
    const listHost = h('div', { class: 'stack', style: { gap: '6px' } });

    const addButton = h('button', { class: 'btn btn--primary', type: 'button' }, icon('plus', { size: 16 }), 'Adicionar');

    const modal = openModal({
      title: 'Categorias',
      sub: 'Agrupam produtos nas pastilhas da frente de caixa',
      size: 'md',
      body: h(
        'div',
        { class: 'stack', style: { gap: '14px' } },
        h('div', { class: 'row', style: { gap: '8px' } }, nameInput, addButton),
        listHost,
      ),
      footer: [h('div', { class: 'grow' }), h('button', { class: 'btn btn--outline', type: 'button', onClick: () => modal.close() }, 'Fechar')],
    });

    const paint = () => {
      mount(
        listHost,
        ...(STATE.categories.length
          ? STATE.categories.map((category) =>
              h(
                'div',
                { class: 'row', style: { padding: '8px 10px', border: '1px solid var(--line)', borderRadius: '10px' } },
                chip(category.name, category.color),
                h('span', { class: 'card__sub grow', style: { marginTop: '0' } }, `${category.productCount} produto(s)`),
                canManage
                  ? h(
                      'button',
                      {
                        class: 'btn btn--sm btn--ghost',
                        type: 'button',
                        style: { color: 'var(--danger)' },
                        title: 'Excluir categoria',
                        onClick: async () => {
                          try {
                            await api.call('categories.remove', { id: category.id });
                            toast.success('Categoria excluída', category.name);
                            await reloadCategories();
                            paint();
                            await reload();
                          } catch (error) {
                            toastError(error);
                          }
                        },
                      },
                      icon('trash', { size: 15 }),
                    )
                  : null,
              ),
            )
          : [emptyState({ iconName: 'tag', title: 'Nenhuma categoria', text: 'Crie categorias para organizar o catálogo.' })]),
      );
    };
    paint();

    addButton.addEventListener('click', async () => {
      const name = nameInput.value.trim();
      if (name.length < 2) {
        toast.warning('Nome inválido', 'Informe o nome da categoria.');
        return;
      }
      try {
        await api.call('categories.create', { name });
        nameInput.value = '';
        toast.success('Categoria criada', name);
        await reloadCategories();
        paint();
      } catch (error) {
        toastError(error);
      }
    });
  }

  async function exportCsv() {
    try {
      const result = await api.call('reports.exportCsv', { type: 'products' });
      if (result && result.ok) toast.success('Arquivo gerado', result.path);
      else if (result && result.canceled) toast.info('Exportação cancelada');
      else toast.warning('Não foi possível exportar', result?.error || '');
    } catch (error) {
      toastError(error);
    }
  }
}

/** Preenche um <select> com opções. */
function mountOptions(select, options, currentValue) {
  select.replaceChildren(
    ...options.map((option) =>
      h('option', { value: option.value, selected: String(option.value) === String(currentValue) }, option.label),
    ),
  );
}
