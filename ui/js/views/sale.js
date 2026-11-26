import { h, mount, debounce } from '../dom.js';
import { icon, paymentIcons } from '../icons.js';
import { api, errorMessage } from '../api.js';
import { store } from '../store.js';
import { toast, toastError } from '../components/toast.js';
import { openModal, confirmDialog } from '../components/modal.js';
import { emptyState, field, keycap } from '../components/ui.js';
import { printNode } from '../print.js';
import { receiptPaper } from './receipt.js';
import * as fmt from '../format.js';

/**
 * Frente de caixa (PDV): busca, carrinho, desconto, pagamento e troco.
 *
 * Fluxo otimizado para teclado + leitor de código de barras:
 * digitar/escanear → Enter adiciona → F4 finaliza.
 */

const TONE_BY_INDEX = ['sky', 'amber', 'violet', 'green', 'pink', 'indigo', 'rose', 'teal'];

export async function render(host, ctx) {
  const state = {
    items: [],
    customer: null,
    discount: 0,
    paymentMethod: 'dinheiro',
    search: '',
    categoryId: null,
    products: [],
    categories: [],
    total: 0,
    loading: true,
  };

  const searchInput = h('input', {
    class: 'input',
    type: 'text',
    placeholder: 'Escaneie o código de barras ou digite o nome do produto…',
    'aria-label': 'Buscar produto por nome ou código de barras',
    autocomplete: 'off',
    'data-autofocus': 'true',
    onInput: (event) => {
      state.search = event.target.value;
      debouncedSearch();
    },
    onKeydown: (event) => handleSearchKey(event),
  });

  const gridHost = h('div', { class: 'pos__grid' });
  const pillsHost = h('div', { class: 'pills' });
  const cartItemsHost = h('div', { class: 'cart__items' });
  const totalsHost = h('div', { class: 'cart__totals' });
  const cartHeadHost = h('div', { class: 'cart__head' });
  const actionsHost = h('div', { class: 'cart__actions' });

  const cashBannerHost = h('div');

  // Faixa de resumo (4 cartões de ~294 px, como na referência)
  const summaryHost = h('div', { class: 'summary-tiles' });

  // Botão principal no cabeçalho da tela (topo direito, verde, 48 px)
  const finalizeButton = h(
    'button',
    { class: 'btn btn--success btn--lg', type: 'button', disabled: true, onClick: () => openPaymentModal() },
    icon('checkCircle', { size: 18 }),
    'Finalizar venda',
    keycap('F4'),
  );

  const saleHead = h(
    'header',
    { class: 'page-head', style: { paddingTop: '0' } },
    h(
      'div',
      { class: 'page-head__text' },
      h('div', { class: 'eyebrow' }, 'Operação'),
      h('h1', { class: 'page-head__title' }, 'Frente de caixa'),
      h('p', { class: 'page-head__sub' }, 'Escaneie o produto ou busque pelo nome e finalize a venda.'),
    ),
    h(
      'div',
      { class: 'toolbar' },
      h(
        'button',
        { class: 'btn btn--outline', type: 'button', onClick: () => searchInput.focus() },
        icon('barcode', { size: 16 }),
        'Focar leitura',
        keycap('F2'),
      ),
      finalizeButton,
    ),
  );

  const catalog = h(
    'section',
    { class: 'pos__catalog' },
    h(
      'div',
      { class: 'card', style: { padding: '16px 16px 0', display: 'flex', flexDirection: 'column', minHeight: '0', flex: '1' } },
      cashBannerHost,
      h(
        'div',
        { class: 'stack', style: { gap: '12px' } },
        h(
          'div',
          { class: 'row', style: { gap: '12px' } },
          h(
            'div',
            { class: 'input-wrap input-wrap--search grow' },
            h('span', { class: 'input-wrap__icon' }, icon('search', { size: 18 })),
            searchInput,
            h(
              'div',
              { class: 'input-wrap__action' },
              h('span', { class: 'chip chip--outline' }, icon('barcode', { size: 13 }), 'Enter'),
            ),
          ),
          h(
            'button',
            {
              class: 'btn btn--outline',
              type: 'button',
              onClick: () => ctx.navigate('produtos'),
              title: 'Abrir cadastro de produtos',
            },
            icon('package', { size: 16 }),
            'Produtos',
          ),
        ),
        pillsHost,
      ),
      gridHost,
    ),
    h(
      'div',
      { class: 'card', style: { padding: '14px 16px' } },
      h(
        'div',
        { class: 'row', style: { gap: '10px', flexWrap: 'wrap', justifyContent: 'space-between' } },
        h(
          'div',
          { class: 'row-3', style: { gap: '16px', flexWrap: 'wrap' } },
          h('span', { class: 'field__hint' }, h('strong', null, 'F2'), ' focar leitura'),
          h('span', { class: 'field__hint' }, h('strong', null, 'Enter'), ' adiciona o produto'),
          h('span', { class: 'field__hint' }, h('strong', null, 'F4'), ' finalizar'),
        ),
        h(
          'button',
          { class: 'btn btn--sm btn--outline', type: 'button', onClick: () => ctx.navigate('historico') },
          icon('history', { size: 15 }),
          'Últimas vendas',
        ),
      ),
    ),
  );

  const cart = h(
    'aside',
    { class: 'cart', 'aria-label': 'Carrinho da venda' },
    cartHeadHost,
    cartItemsHost,
    totalsHost,
    actionsHost,
  );

  mount(
    host,
    h(
      'div',
      { class: 'stack', style: { gap: '16px', height: '100%', minHeight: '0' } },
      saleHead,
      summaryHost,
      h('div', { class: 'sale-columns' }, catalog, cart),
    ),
  );

  // -------------------------------------------------------------- carregamento

  await Promise.all([loadCatalog(), loadCategories(), loadCash()]);
  renderCashBanner();
  renderCatalog();
  renderPills();
  renderCart();
  window.setTimeout(() => searchInput.focus(), 40);

  async function loadCash() {
    try {
      const { session } = await api.call('cash.current', {}, { silent: true });
      state.cashOpen = Boolean(session);
      state.cash = session;
    } catch {
      state.cashOpen = false;
    }
  }

  /** Avisa que o caixa está fechado (a venda exige caixa aberto). */
  function renderCashBanner() {
    if (state.cashOpen) {
      mount(cashBannerHost);
      return;
    }
    mount(
      cashBannerHost,
      h(
        'div',
        { class: 'alert', role: 'status', style: { marginTop: '4px' } },
        icon('wallet', { size: 18 }),
        h(
          'div',
          { class: 'grow' },
          h('strong', null, 'Caixa fechado'),
          h('div', null, 'Abra o caixa com o fundo de troco para registrar vendas.'),
        ),
        h(
          'button',
          { class: 'btn btn--sm btn--soft', type: 'button', onClick: () => ctx.navigate('caixa') },
          'Abrir caixa',
        ),
      ),
    );
  }

  async function loadCatalog() {
    try {
      const data = await api.call('products.list', { active: true, sort: 'name', limit: 500 });
      state.products = data.items;
      state.loading = false;
    } catch (error) {
      toastError(error);
    }
  }

  async function loadCategories() {
    try {
      const { items } = await api.call('categories.list', {}, { silent: true });
      state.categories = items;
    } catch {
      state.categories = [];
    }
  }

  // ------------------------------------------------------------------ catálogo

  function filteredProducts() {
    const term = state.search.trim().toLowerCase();
    return state.products.filter((product) => {
      if (state.categoryId && product.categoryId !== state.categoryId) return false;
      if (!term) return true;
      return (
        product.name.toLowerCase().includes(term) ||
        String(product.barcode || '').includes(term) ||
        product.categoryName.toLowerCase().includes(term)
      );
    });
  }

  function renderPills() {
    const pills = [
      h(
        'button',
        {
          class: `pill ${state.categoryId === null ? 'is-active' : ''}`.trim(),
          type: 'button',
          onClick: () => {
            state.categoryId = null;
            renderPills();
            renderCatalog();
          },
        },
        'Todos',
        h('span', { class: 'pill__count' }, String(state.products.length)),
      ),
      ...state.categories.map((category) =>
        h(
          'button',
          {
            class: `pill ${state.categoryId === category.id ? 'is-active' : ''}`.trim(),
            type: 'button',
            onClick: () => {
              state.categoryId = state.categoryId === category.id ? null : category.id;
              renderPills();
              renderCatalog();
            },
          },
          category.name,
          h('span', { class: 'pill__count' }, String(category.productCount)),
        ),
      ),
    ];
    mount(pillsHost, ...pills);
  }

  function renderCatalog() {
    const items = filteredProducts();
    if (state.loading) {
      mount(gridHost, h('div', { class: 'empty' }, accountSpinner('Carregando produtos…')));
      return;
    }
    if (!items.length) {
      mount(
        gridHost,
        emptyState({
          iconName: state.search ? 'search' : 'package',
          title: state.search ? 'Nenhum produto encontrado' : 'Nenhum produto ativo',
          text: state.search
            ? `Não encontramos nada para "${state.search}". Verifique o nome ou cadastre o produto.`
            : 'Cadastre produtos para começar a vender.',
          action: h(
            'button',
            { class: 'btn btn--outline', type: 'button', onClick: () => ctx.navigate('produtos') },
            icon('package', { size: 16 }),
            'Abrir produtos',
          ),
        }),
      );
      return;
    }

    mount(
      gridHost,
      ...items.map((product, index) => {
        const tone = product.categoryColor || TONE_BY_INDEX[index % TONE_BY_INDEX.length];
        const out = product.isOutOfStock && !allowNegative();
        return h(
          'button',
          {
            class: `pos-tile ${out ? 'pos-tile--out' : ''}`.trim(),
            type: 'button',
            dataset: { productId: String(product.id) },
            style: { '--tile-bg': `var(--tone-${tone}-bg)`, '--tile-fg': `var(--tone-${tone}-fg)` },
            title: `${product.name} • ${product.price} • estoque ${product.stockLabel}`,
            'aria-label': `Adicionar ${product.name}, ${product.price}`,
            onClick: () => addProduct(product),
          },
          h(
            'span',
            { class: 'pos-tile__tag' },
            icon('tag', { size: 11 }),
            product.categoryName,
          ),
          h('span', { class: 'pos-tile__name' }, product.name),
          h(
            'span',
            { class: 'pos-tile__foot' },
            h('span', { class: 'pos-tile__price' }, product.price),
            h('span', { class: 'pos-tile__stock' }, product.stockLabel),
          ),
        );
      }),
    );
  }

  function allowNegative() {
    return store.settings.allow_negative_stock === '1';
  }

  // ------------------------------------------------------------------- busca

  const debouncedSearch = debounce(() => renderCatalog(), 160);

  async function handleSearchKey(event) {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const term = searchInput.value.trim();
    if (!term) return;

    // 1) Código de barras exato
    try {
      const { product } = await api.call('products.byBarcode', { barcode: term }, { silent: true });
      if (product && product.active) {
        addProduct(product);
        searchInput.value = '';
        state.search = '';
        renderCatalog();
        return;
      }
    } catch {
      /* segue para busca por nome */
    }

    // 2) Primeiro resultado da busca por nome
    const list = filteredProducts();
    if (list.length) {
      addProduct(list[0]);
      searchInput.value = '';
      state.search = '';
      renderCatalog();
      return;
    }

    // 3) Código não cadastrado: entende o que o código é antes de agir
    let analysis = null;
    if (/^[0-9A-Za-z._-]{6,64}$/.test(term)) {
      try {
        analysis = (await api.call('barcode.analyze', { code: term }, { silent: true })).analysis;
      } catch {
        analysis = null;
      }
    }

    if (analysis && analysis.kind === 'cupom') {
      toast.info('Código de cupom', analysis.hint);
      return;
    }

    if (analysis && analysis.kind === 'logistica') {
      toast.warning('Código de caixa/fardo', analysis.hint);
      return;
    }

    // Códigos que fazem sentido no catálogo: fabricante, etiqueta da loja ou código livre.
    const registrable = ['varejo', 'interno', 'peso-variavel', 'personalizado', 'livro'];
    if (analysis && registrable.includes(analysis.kind)) {
      if (!store.isAdmin) {
        toast.warning(
          'Código não cadastrado',
          `${term} ainda não está no catálogo. Peça ao administrador para cadastrar o produto.`,
        );
        return;
      }
      const created = await quickCreateProduct(term, analysis);
      if (created) {
        searchInput.value = '';
        state.search = '';
        addProduct(created);
      }
      return;
    }

    toast.warning('Produto não encontrado', `Nenhum item corresponde a "${term}".`);
  }

  // ------------------------------------------- cadastro na hora (leitor/USB)

  /**
   * Cadastro rápido de um código lido no balcão.
   * O produto criado entra direto no carrinho.
   * @param {string} barcode
   * @returns {Promise<object|null>}
   */
  function quickCreateProduct(barcode, analysis = null) {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        modal.close();
        resolve(value);
      };

      const nameInput = h('input', { class: 'input', type: 'text', 'data-autofocus': 'true', placeholder: 'Ex.: Refrigerante Cola 350ml' });
      const priceInput = h('input', { class: 'input input--money', type: 'text', inputmode: 'decimal', placeholder: '0,00' });
      const stockInput = h('input', { class: 'input input--qty', type: 'text', inputmode: 'decimal', value: '1' });
      const categorySelect = h('select', { class: 'select' });
      categorySelect.replaceChildren(
        h('option', { value: '' }, 'Sem categoria'),
        ...state.categories.map((category) => h('option', { value: category.id }, category.name)),
      );
      const unitSelect = h('select', { class: 'select' });
      unitSelect.replaceChildren(
        ...store.catalog.units.map((unit) => h('option', { value: unit.id, selected: unit.id === 'UN' }, unit.label)),
      );

      const saveButton = h(
        'button',
        { class: 'btn btn--primary', type: 'button' },
        icon('check', { size: 16 }),
        'Cadastrar e adicionar',
      );

      const submit = async () => {
        const name = nameInput.value.trim();
        const price = fmt.parseMoneyInput(priceInput.value);
        if (name.length < 2) {
          toast.warning('Nome obrigatório', 'Informe o nome do produto.');
          nameInput.focus();
          return;
        }
        if (price <= 0) {
          toast.warning('Preço inválido', 'Informe o preço de venda do produto.');
          priceInput.focus();
          return;
        }
        saveButton.classList.add('is-loading');
        try {
          const { product } = await api.call('products.create', {
            name,
            barcode,
            price: fmt.moneyInput(price).replace(',', '.'),
            stock: String(stockInput.value || '0').replace(',', '.'),
            minStock: '0',
            unit: unitSelect.value,
            categoryId: categorySelect.value || null,
          });
          state.products.push(product);
          renderPills();
          renderCatalog();
          toast.success('Produto cadastrado', `${product.name} • ${product.price}`);
          finish(product);
        } catch (error) {
          toastError(error);
          saveButton.classList.remove('is-loading');
          saveButton.disabled = false;
        }
      };
      saveButton.addEventListener('click', submit);
      priceInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          submit();
        }
      });

      const modal = openModal({
        title: 'Código não cadastrado',
        sub: `Cadastrar ${barcode} e adicionar à venda`,
        size: 'md',
        body: h(
          'div',
          { class: 'stack', style: { gap: '14px' } },
          h(
            'div',
            { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
            h('span', { class: 'chip chip--brand' }, icon('barcode', { size: 13 }), barcode),
            analysis ? h('span', { class: 'chip chip--outline' }, analysis.format) : null,
            analysis && analysis.country ? h('span', { class: 'chip chip--outline' }, analysis.country) : null,
            analysis && analysis.kind !== 'varejo' ? h('span', { class: 'chip chip--amber' }, analysis.kindLabel) : null,
          ),
          h('span', { class: 'field__hint' }, analysis ? analysis.hint : 'O código lido será gravado no cadastro do produto.'),
          field({ label: 'Nome do produto', required: true, control: nameInput }),
          h(
            'div',
            { class: 'form-grid form-grid--2' },
            field({ label: 'Preço de venda (R$)', required: true, control: priceInput }),
            field({ label: 'Quantidade em estoque', control: stockInput, hint: 'Pode ajustar depois em Produtos.' }),
          ),
          h(
            'div',
            { class: 'form-grid form-grid--2' },
            field({ label: 'Categoria', control: categorySelect }),
            field({ label: 'Unidade', control: unitSelect }),
          ),
        ),
        footer: [
          h('button', { class: 'btn btn--outline', type: 'button', onClick: () => finish(null) }, 'Agora não'),
          h('div', { class: 'grow' }),
          saveButton,
        ],
        onClose: () => {
          if (!settled) {
            settled = true;
            resolve(null);
          }
        },
      });
    });
  }

  // ---------------------------------------------------------------- carrinho

  function findItem(productId) {
    return state.items.find((item) => item.productId === productId) || null;
  }

  function availableQuantity(product) {
    const inCart = findItem(product.id);
    const reserved = inCart ? inCart.quantity : 0;
    return product.stock - reserved;
  }

  function addProduct(product) {
    if (!state.cashOpen && store.settings.cash_required_for_sale !== '0') {
      toast.warning('Caixa fechado', 'Abra o caixa para registrar vendas.');
      ctx.navigate('caixa');
      return;
    }

    const existing = findItem(product.id);
    if (existing) {
      if (!allowNegative() && existing.quantity + 1 > product.stock) {
        toast.warning('Estoque insuficiente', `${product.name}: disponível ${product.stockLabel}.`);
        return;
      }
      existing.quantity += 1;
    } else {
      if (!allowNegative() && product.stock <= 0) {
        toast.warning('Produto sem estoque', `${product.name} está zerado. Faça uma entrada de estoque.`);
        return;
      }
      state.items.push({
        productId: product.id,
        name: product.name,
        unit: product.unit,
        unitLabel: product.unit,
        priceCents: product.priceCents,
        quantity: 1,
        discount: 0,
        stock: product.stock,
        barcode: product.barcode,
        categoryColor: product.categoryColor,
      });
    }
    renderCart();
  }

  function changeQuantity(index, quantity) {
    const item = state.items[index];
    if (!item) return;
    const next = Number(quantity);
    if (!Number.isFinite(next) || next <= 0) {
      state.items.splice(index, 1);
      renderCart();
      return;
    }
    if (!allowNegative() && next > item.stock) {
      toast.warning('Estoque insuficiente', `${item.name}: disponível ${fmt.quantity(item.stock, item.unitLabel)}.`);
      item.quantity = item.stock;
      renderCart();
      return;
    }
    item.quantity = Math.round(next * 1000) / 1000;
    renderCart();
  }

  function removeItem(index) {
    state.items.splice(index, 1);
    renderCart();
  }

  function clearCart() {
    state.items = [];
    state.customer = null;
    state.discount = 0;
    renderCart();
  }

  function subtotalCents() {
    return state.items.reduce((acc, item) => acc + Math.round(item.priceCents * item.quantity), 0);
  }

  function totalCents() {
    return Math.max(0, subtotalCents() - state.discount);
  }

  function itemCount() {
    return state.items.reduce((acc, item) => acc + item.quantity, 0);
  }

  function renderCart() {
    // Faixa de resumo (itens, subtotal, desconto, total)
    mount(
      summaryHost,
      h(
        'article',
        { class: 'summary-tile' },
        h('span', { class: 'summary-tile__label' }, 'Itens no carrinho'),
        h('strong', { class: 'summary-tile__value' }, fmt.quantity(itemCount())),
        h('span', { class: 'summary-tile__hint' }, state.items.length ? `${state.items.length} produto(s)` : 'Nenhum item'),
      ),
      h(
        'article',
        { class: 'summary-tile' },
        h('span', { class: 'summary-tile__label' }, 'Subtotal'),
        h('strong', { class: 'summary-tile__value' }, fmt.money(subtotalCents())),
        h('span', { class: 'summary-tile__hint' }, 'Antes do desconto'),
      ),
      h(
        'article',
        { class: 'summary-tile' },
        h('span', { class: 'summary-tile__label' }, 'Desconto'),
        h('strong', { class: 'summary-tile__value', style: state.discount ? { color: 'var(--danger)' } : null }, state.discount ? `- ${fmt.money(state.discount)}` : fmt.money(0)),
        h('span', { class: 'summary-tile__hint' }, state.customer ? state.customer.name : 'Consumidor final'),
      ),
      h(
        'article',
        { class: 'summary-tile summary-tile--accent' },
        h('span', { class: 'summary-tile__label' }, 'Total da venda'),
        h('strong', { class: 'summary-tile__value' }, fmt.money(totalCents())),
        h('span', { class: 'summary-tile__hint' }, state.cashOpen ? 'Caixa aberto' : 'Abra o caixa para vender'),
      ),
    );
    finalizeButton.disabled = !state.items.length;

    // Cabeçalho com cliente
    mount(
      cartHeadHost,
      h(
        'div',
        null,
        h('div', { class: 'card__title', style: { fontSize: '16px' } }, icon('cart', { size: 18 }), 'Carrinho'),
        h(
          'div',
          { class: 'card__sub' },
          state.items.length
            ? `${fmt.quantity(itemCount())} item(ns) • ${state.customer ? state.customer.name : 'Consumidor final'}`
            : 'Nenhum item adicionado',
        ),
      ),
      h(
        'div',
        { class: 'row-3' },
        h(
          'button',
          { class: 'btn btn--sm btn--ghost', type: 'button', onClick: openCustomerModal, title: 'Vincular cliente' },
          icon('user', { size: 15 }),
          state.customer ? 'Trocar' : 'Cliente',
        ),
        state.items.length
          ? h(
              'button',
              { class: 'btn btn--sm btn--ghost', type: 'button', onClick: askClear, title: 'Limpar carrinho' },
              icon('trash', { size: 15 }),
            )
          : null,
      ),
    );

    // Itens
    if (!state.items.length) {
      mount(
        cartItemsHost,
        emptyState({
          iconName: 'cart',
          title: 'Carrinho vazio',
          text: 'Busque pelo nome ou passe o código de barras do produto.',
        }),
      );
    } else {
      mount(
        cartItemsHost,
        ...state.items.map((item, index) =>
          h(
            'article',
            { class: 'cart-item' },
            h('div', { class: 'cart-item__name', title: item.name }, item.name),
            h('div', { class: 'cart-item__total num' }, fmt.money(Math.round(item.priceCents * item.quantity))),
            h(
              'div',
              { class: 'cart-item__meta' },
              `${fmt.money(item.priceCents)} / ${item.unitLabel} • ${fmt.quantity(item.quantity, item.unitLabel)}`,
            ),
            h(
              'div',
              { class: 'cart-item__controls' },
              h(
                'div',
                { class: 'stepper' },
                h(
                  'button',
                  {
                    class: 'stepper__btn',
                    type: 'button',
                    'aria-label': `Diminuir ${item.name}`,
                    onClick: () => changeQuantity(index, item.quantity - stepFor(item)),
                  },
                  icon('minus', { size: 14 }),
                ),
                h('span', { class: 'stepper__value' }, fmt.quantity(item.quantity)),
                h(
                  'button',
                  {
                    class: 'stepper__btn',
                    type: 'button',
                    'aria-label': `Aumentar ${item.name}`,
                    onClick: () => changeQuantity(index, item.quantity + stepFor(item)),
                  },
                  icon('plus', { size: 14 }),
                ),
              ),
              h('input', {
                class: 'input input--qty',
                type: 'text',
                inputmode: 'decimal',
                value: fmt.quantity(item.quantity),
                'aria-label': `Quantidade de ${item.name}`,
                onChange: (event) => changeQuantity(index, parseQtyInput(event.target.value)),
              }),
              h('div', { class: 'grow' }),
              h(
                'button',
                {
                  class: 'btn btn--sm btn--ghost',
                  type: 'button',
                  style: { color: 'var(--danger)' },
                  onClick: () => removeItem(index),
                  'aria-label': `Remover ${item.name}`,
                },
                icon('trash', { size: 15 }),
              ),
            ),
          ),
        ),
      );
    }

    // Totais
    mount(
      totalsHost,
      h('div', { class: 'total-row' }, h('span', null, 'Subtotal'), h('span', null, fmt.money(subtotalCents()))),
      h(
        'div',
        { class: 'total-row total-row--discount' },
        h('span', null, 'Desconto'),
        h('span', null, state.discount ? `- ${fmt.money(state.discount)}` : fmt.money(0)),
      ),
      h('div', { class: 'total-row total-row--grand' }, h('span', null, 'Total'), h('span', { class: 'num' }, fmt.money(totalCents()))),
    );

    // Ações
    const finalizeDisabled = !state.items.length;
    mount(
      actionsHost,
      h(
        'div',
        { class: 'row-3', style: { gap: '8px' } },
        h(
          'button',
          { class: 'btn btn--outline grow', type: 'button', onClick: openDiscountModal, disabled: !state.items.length },
          icon('percent', { size: 16 }),
          'Desconto',
        ),
        h(
          'button',
          { class: 'btn btn--outline grow', type: 'button', onClick: askClear, disabled: !state.items.length },
          icon('x', { size: 16 }),
          'Limpar',
        ),
      ),
      h(
        'button',
        {
          class: 'btn btn--success btn--lg btn--block',
          type: 'button',
          disabled: finalizeDisabled,
          onClick: openPaymentModal,
        },
        icon('checkCircle', { size: 18 }),
        'Finalizar venda',
        keycap('F4'),
      ),
    );
  }

  function stepFor(item) {
    return item.unitLabel === 'KG' || item.unitLabel === 'L' ? 0.5 : 1;
  }

  async function askClear() {
    if (!state.items.length) return;
    const confirmed = await confirmDialog({
      title: 'Limpar carrinho',
      message: 'Deseja remover todos os itens da venda atual?',
      confirmLabel: 'Limpar',
      cancelLabel: 'Manter itens',
      tone: 'danger',
    });
    if (confirmed) clearCart();
  }

  // ---------------------------------------------------------------- desconto

  function openDiscountModal() {
    const base = subtotalCents();
    const valueInput = h('input', {
      class: 'input input--money',
      type: 'text',
      inputmode: 'decimal',
      value: state.discount ? fmt.moneyInput(state.discount) : '',
      placeholder: '0,00',
      'data-autofocus': 'true',
    });
    const percentInput = h('input', {
      class: 'input input--money',
      type: 'text',
      inputmode: 'decimal',
      value: base && state.discount ? String(Math.round((state.discount / base) * 1000) / 10).replace('.', ',') : '',
      placeholder: '0',
    });
    const preview = h('div', { class: 'total-row total-row--grand' }, h('span', null, 'Novo total'), h('span', { class: 'num' }, fmt.money(base - state.discount)));

    const sync = (source) => {
      let cents = 0;
      if (source === 'value') {
        cents = Math.max(0, fmt.parseMoneyInput(valueInput.value));
        percentInput.value = base ? String(Math.round((cents / base) * 1000) / 10).replace('.', ',') : '';
      } else {
        const pct = Math.min(100, Math.max(0, Number(String(percentInput.value).replace(',', '.')) || 0));
        cents = Math.round((base * pct) / 100);
        valueInput.value = fmt.moneyInput(cents);
      }
      mount(preview, h('span', null, 'Novo total'), h('span', { class: 'num' }, fmt.money(Math.max(0, base - cents))));
    };

    valueInput.addEventListener('input', () => sync('value'));
    percentInput.addEventListener('input', () => sync('percent'));

    const modal = openModal({
      title: 'Desconto na venda',
      sub: 'Informe em reais ou em percentual',
      size: 'sm',
      body: h(
        'div',
        { class: 'stack', style: { gap: '14px' } },
        h('div', { class: 'total-row' }, h('span', null, 'Subtotal atual'), h('span', { class: 'num' }, fmt.money(base))),
        h('div', { class: 'form-grid form-grid--2' },
          h('label', { class: 'field' }, h('span', { class: 'field__label' }, 'Desconto (R$)'), valueInput),
          h('label', { class: 'field' }, h('span', { class: 'field__label' }, 'Desconto (%)'), percentInput),
        ),
        preview,
      ),
      footer: [
        h('button', { class: 'btn btn--ghost', type: 'button', onClick: () => {
          state.discount = 0;
          renderCart();
          modal.close();
        } }, 'Remover desconto'),
        h('div', { class: 'grow' }),
        h('button', { class: 'btn btn--outline', type: 'button', onClick: () => modal.close() }, 'Cancelar'),
        h(
          'button',
          {
            class: 'btn btn--primary',
            type: 'button',
            onClick: () => {
              const cents = Math.max(0, fmt.parseMoneyInput(valueInput.value));
              if (cents > base) {
                toast.warning('Desconto inválido', 'O desconto não pode ser maior que o subtotal.');
                return;
              }
              state.discount = cents;
              renderCart();
              modal.close();
              searchInput.focus();
            },
          },
          'Aplicar desconto',
        ),
      ],
    });
  }

  // ----------------------------------------------------------------- pagamento

  function openPaymentModal() {
    if (!state.items.length) return;

    const total = totalCents();
    let method = state.paymentMethod || (state.items.length ? 'dinheiro' : 'dinheiro');
    let paidCents = total;

    const methodHost = h('div', { class: 'pay-methods' });
    const changeHost = h('div');
    const paidWrap = h('div', { class: 'field' });
    const paidInput = h('input', {
      class: 'input input--money',
      type: 'text',
      inputmode: 'decimal',
      value: fmt.moneyInput(total),
      'aria-label': 'Valor recebido',
      onInput: (event) => {
        paidCents = Math.max(0, fmt.parseMoneyInput(event.target.value));
        renderChange();
      },
      onKeydown: (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          submit();
        }
      },
    });

    const confirmButton = h(
      'button',
      { class: 'btn btn--success btn--lg', type: 'button', onClick: () => submit() },
      icon('check', { size: 18 }),
      'Confirmar venda',
    );

    function renderMethods() {
      mount(
        methodHost,
        ...store.catalog.paymentMethods.map((payment) =>
          h(
            'button',
            {
              class: `pay-method ${method === payment.id ? 'is-active' : ''}`.trim(),
              type: 'button',
              onClick: () => {
                method = payment.id;
                state.paymentMethod = method;
                paidCents = payment.change ? paidCents : total;
                if (payment.change && paidCents < total) paidCents = total;
                paidInput.value = fmt.moneyInput(payment.change ? paidCents : total);
                paidInput.disabled = !payment.change;
                renderMethods();
                renderChange();
              },
            },
            icon(paymentIcons[payment.id] || 'dollar', { size: 18 }),
            payment.label,
          ),
        ),
      );
    }

    function renderChange() {
      const meta = store.paymentMethod(method);
      const needsChange = Boolean(meta && meta.change);
      mount(
        changeHost,
        needsChange
          ? h(
              'div',
              { class: `change-box ${paidCents >= total ? '' : 'change-box--empty'}`.trim() },
              h(
                'div',
                null,
                h('div', { class: 'change-box__label' }, paidCents >= total ? 'Troco' : 'Falta receber'),
                h('div', { class: 'card__sub', style: { marginTop: '2px' } }, `Recebido ${fmt.money(paidCents)}`),
              ),
              h('div', { class: 'change-box__value' }, fmt.money(Math.abs(paidCents - total))),
            )
          : h(
              'div',
              { class: 'change-box change-box--empty' },
              h('div', null, h('div', { class: 'change-box__label' }, 'Pagamento exato'),
                h('div', { class: 'card__sub', style: { marginTop: '2px' } }, meta ? meta.label : '')),
              h('div', { class: 'change-box__value' }, fmt.money(total)),
            ),
      );
      confirmButton.disabled = needsChange && paidCents < total;
    }

    mount(
      paidWrap,
      h('span', { class: 'field__label' }, 'Valor recebido'),
      paidInput,
      h('div', { class: 'quick-cash', style: { marginTop: '8px' } },
        ...[total, 2000, 5000, 10000, 20000]
          .filter((value, index, array) => array.indexOf(value) === index && value >= total)
          .slice(0, 4)
          .map((value) =>
            h(
              'button',
              {
                type: 'button',
                onClick: () => {
                  paidCents = value;
                  paidInput.value = fmt.moneyInput(value);
                  renderChange();
                },
              },
              value === total ? 'Valor exato' : fmt.money(value),
            ),
          ),
      ),
    );

    const modal = openModal({
      title: 'Finalizar venda',
      sub: `${fmt.quantity(itemCount())} item(ns) • ${state.customer ? state.customer.name : 'Consumidor final'}`,
      size: 'md',
      body: h(
        'div',
        { class: 'stack', style: { gap: '16px' } },
        h(
          'div',
          { class: 'row', style: { justifyContent: 'space-between', alignItems: 'flex-end' } },
          h('span', { class: 'field__label' }, 'Total da venda'),
          h('strong', { class: 'num', style: { fontSize: '28px', letterSpacing: '-0.03em' } }, fmt.money(total)),
        ),
        h('div', { class: 'field' }, h('span', { class: 'field__label' }, 'Forma de pagamento'), methodHost),
        paidWrap,
        changeHost,
      ),
      footer: [
        h('button', { class: 'btn btn--outline', type: 'button', onClick: () => modal.close() }, 'Voltar'),
        h('div', { class: 'grow' }),
        confirmButton,
      ],
    });

    renderMethods();
    paidInput.disabled = !store.paymentMethod(method)?.change;
    renderChange();
    window.setTimeout(() => {
      if (store.paymentMethod(method)?.change) {
        paidInput.focus();
        paidInput.select();
      }
    }, 60);

    async function submit() {
      const meta = store.paymentMethod(method);
      if (meta?.change && paidCents < total) {
        toast.warning('Valor insuficiente', `Recebido ${fmt.money(paidCents)} • total ${fmt.money(total)}.`);
        return;
      }
      confirmButton.classList.add('is-loading');
      confirmButton.disabled = true;
      try {
        const { sale } = await api.call('sales.create', {
          items: state.items.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
          })),
          customerId: state.customer ? state.customer.id : null,
          // A API trabalha em reais; a interface guarda centavos internamente.
          discount: fmt.moneyInput(state.discount).replace(',', '.'),
          paymentMethod: method,
          amountPaid: meta?.change ? fmt.moneyInput(paidCents).replace(',', '.') : undefined,
        });
        modal.close();
        clearCart();
        await loadCatalog();
        renderCatalog();
        toast.success(`Venda ${sale.shortNumber} registrada`, `${sale.total} • ${sale.paymentLabel}${sale.changeCents ? ` • troco ${sale.change}` : ''}`);
        if (store.settings.auto_print_receipt === '1') {
          // Imprime sem sair da frente de caixa.
          api.call('sales.receipt', { id: sale.id }, { silent: true })
            .then(({ receipt }) => printNode(receiptPaper(receipt)))
            .catch(() => {});
        }
        searchInput.focus();
      } catch (error) {
        confirmButton.classList.remove('is-loading');
        confirmButton.disabled = false;
        toastError(error);
      }
    }
  }

  // ------------------------------------------------------------------ cliente

  async function openCustomerModal() {
    const searchField = h('input', {
      class: 'input',
      type: 'text',
      placeholder: 'Buscar cliente por nome, documento ou telefone…',
      'data-autofocus': 'true',
    });
    const results = h('div', { class: 'stack', style: { gap: '6px' } });

    const load = async (term) => {
      try {
        const { items } = await api.call('customers.search', { term, limit: 12 });
        mount(
          results,
          h(
            'button',
            {
              class: 'combo__item',
              type: 'button',
              onClick: () => {
                state.customer = null;
                renderCart();
                modal.close();
              },
            },
            icon('user', { size: 16 }),
            h('span', { class: 'grow' }, 'Consumidor final (sem cadastro)'),
          ),
          ...items.map((customer) =>
            h(
              'button',
              {
                class: 'combo__item',
                type: 'button',
                onClick: () => {
                  state.customer = { id: customer.id, name: customer.name };
                  renderCart();
                  modal.close();
                  toast.info('Cliente vinculado', customer.name);
                },
              },
              h('span', { class: 'avatar avatar--sm' }, fmt.initials(customer.name)),
              h('span', { class: 'grow truncate' }, customer.name),
              h('small', null, customer.document || customer.phone || ''),
            ),
          ),
          ...(items.length ? [] : [h('div', { class: 'combo__item' }, h('small', null, 'Nenhum cliente encontrado.'))]),
        );
      } catch (error) {
        toastError(error);
      }
    };

    searchField.addEventListener('input', debounce(() => load(searchField.value), 200));

    const modal = openModal({
      title: 'Cliente da venda',
      sub: 'Opcional — usado para histórico e relatórios',
      size: 'md',
      body: h('div', { class: 'stack', style: { gap: '12px' } }, searchField, results),
      footer: [
        h('button', { class: 'btn btn--outline', type: 'button', onClick: () => modal.close() }, 'Fechar'),
        h('div', { class: 'grow' }),
        h(
          'button',
          { class: 'btn btn--soft', type: 'button', onClick: () => { modal.close(); ctx.navigate('clientes'); } },
          icon('plus', { size: 16 }),
          'Cadastrar cliente',
        ),
      ],
    });

    await load('');
  }

  // --------------------------------------------------------------- atalhos

  const keyHandler = (event) => {
    const modalOpen = document.querySelector('.overlay');
    if (event.key === 'F2') {
      event.preventDefault();
      if (!modalOpen) searchInput.focus();
      return;
    }
    if (event.key === 'F4' || (event.key === 'Enter' && (event.ctrlKey || event.metaKey))) {
      if (modalOpen) return;
      event.preventDefault();
      openPaymentModal();
    }
  };

  document.addEventListener('keydown', keyHandler);
  // Limpa o listener quando a view é substituída (o host é recriado a cada rota)
  const cleanup = new MutationObserver(() => {
    if (!host.isConnected) {
      document.removeEventListener('keydown', keyHandler);
      cleanup.disconnect();
    }
  });
  cleanup.observe(document.getElementById('content') || document.body, { childList: true });
}

/** Converte quantidade digitada ("1,5") em número. */
function parseQtyInput(text) {
  const value = Number(String(text || '').replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(value) ? value : 0;
}

/** Indicador de carregamento simples. */
function accountSpinner(text) {
  return h(
    'div',
    { class: 'row', style: { gap: '10px' } },
    h('span', {
      style: {
        width: '16px',
        height: '16px',
        border: '2px solid var(--line-strong)',
        borderTopColor: 'var(--brand)',
        borderRadius: '50%',
        animation: 'spin 700ms linear infinite',
      },
    }),
    h('span', null, text),
  );
}
