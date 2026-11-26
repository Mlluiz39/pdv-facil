import { h, mount } from './dom.js';
import { icon } from './icons.js';
import { api, errorMessage } from './api.js';
import { store } from './store.js';
import { router } from './router.js';
import { toast, toastError } from './components/toast.js';
import { confirmDialog, openModal } from './components/modal.js';
import { emptyState } from './components/ui.js';
import * as fmt from './format.js';
import { printNode } from './print.js';

import * as loginView from './views/login.js';
import * as dashboardView from './views/dashboard.js';
import * as saleView from './views/sale.js';
import * as cashView from './views/cash.js';
import * as historyView from './views/history.js';
import * as productsView from './views/products.js';
import * as customersView from './views/customers.js';
import * as usersView from './views/users.js';
import * as reportsView from './views/reports.js';
import * as settingsView from './views/settings.js';
import * as receiptView from './views/receipt.js';

/**
 * Shell do aplicativo: barra lateral, topo, roteamento e sessão.
 */

const ROUTES = [
  { name: 'dashboard', title: 'Painel', navLabel: 'Painel', crumb: 'Visão geral', iconName: 'dashboard', view: dashboardView, group: 'Operação' },
  { name: 'venda', title: 'Frente de caixa', navLabel: 'Venda', crumb: 'Operação', iconName: 'cart', view: saleView, group: 'Operação', full: true, shortcut: 'F2' },
  { name: 'caixa', title: 'Caixa', navLabel: 'Caixa', crumb: 'Operação', iconName: 'wallet', view: cashView, group: 'Operação', shortcut: 'F3' },
  { name: 'historico', title: 'Histórico de vendas', navLabel: 'Histórico', crumb: 'Operação', iconName: 'history', view: historyView, group: 'Operação', shortcut: 'F5' },
  { name: 'produtos', title: 'Produtos e estoque', navLabel: 'Produtos', crumb: 'Cadastros', iconName: 'package', view: productsView, group: 'Cadastros', shortcut: 'F6' },
  { name: 'clientes', title: 'Clientes', navLabel: 'Clientes', crumb: 'Cadastros', iconName: 'users', view: customersView, group: 'Cadastros', shortcut: 'F7' },
  { name: 'relatorios', title: 'Relatórios', navLabel: 'Relatórios', crumb: 'Gestão', iconName: 'chart', view: reportsView, group: 'Gestão', shortcut: 'F8' },
  { name: 'usuarios', title: 'Usuários', navLabel: 'Usuários', crumb: 'Gestão', iconName: 'user', view: usersView, group: 'Gestão', adminOnly: true, inAccountMenu: true },
  { name: 'configuracoes', title: 'Configurações', navLabel: 'Configurações', crumb: 'Gestão', iconName: 'settings', view: settingsView, group: 'Gestão', adminOnly: true, inAccountMenu: true, shortcut: 'F9' },
  { name: 'comprovante', title: 'Comprovante', navLabel: 'Comprovante', crumb: 'Vendas', iconName: 'receipt', view: receiptView, hidden: true },
];

const root = () => document.getElementById('app');
const contentEl = () => document.getElementById('content');

let shellRefs = null;
let clockTimer = 0;

// ------------------------------------------------------------------ bootstrap

async function start() {
  const user = await api.session();
  if (!user) {
    renderLogin();
    return;
  }
  await store.hydrate();
  renderShell();
  router.start(handleRoute);
  api.onNavigate((name) => router.navigate(name));
  window.addEventListener('pdv:unauthorized', handleUnauthorized);
  registerPrintShortcut();
}

/** Ctrl+P: imprime o comprovante visível, quando houver. */
function registerPrintShortcut() {
  if (typeof window.pdv?.onPrint !== 'function') return;
  window.pdv.onPrint(() => {
    const paper = document.querySelector('.receipt__paper');
    if (paper) {
      printNode(paper);
      return;
    }
    toast.info('Nada para imprimir', 'Abra um comprovante no histórico de vendas.');
  });
}

function handleUnauthorized() {
  store.setUser(null);
  window.removeEventListener('pdv:unauthorized', handleUnauthorized);
  toast.warning('Sessão encerrada', 'Entre novamente para continuar.');
  renderLogin();
}

// --------------------------------------------------------------------- login

function renderLogin() {
  window.clearInterval(clockTimer);
  shellRefs = null;
  if (window.location.hash) window.location.hash = '';
  loginView.render(root(), {
    onSubmit: async (credentials) => {
      const user = await api.login(credentials);
      await store.hydrate();
      renderShell();
      router.start(handleRoute);
      api.onNavigate((name) => router.navigate(name));
      window.addEventListener('pdv:unauthorized', handleUnauthorized);
      toast.success(`Bem-vindo, ${user.name.split(' ')[0]}!`, 'Caixa pronto para uso.');
      return user;
    },
  });
}

/** Volta para a tela de login (usado no logout). */
async function logout() {
  const confirmed = await confirmDialog({
    title: 'Encerrar sessão',
    message: 'Deseja sair do sistema? O caixa permanece com o estado atual.',
    confirmLabel: 'Sair do sistema',
    cancelLabel: 'Continuar no PDV',
    tone: 'danger',
  });
  if (!confirmed) return;
  await api.logout();
  store.setUser(null);
  renderLogin();
}

// --------------------------------------------------------------------- shell

function renderShell() {
  const { app: appInfo, user } = store;

  const nav = buildNav();

  const searchInput = h('input', {
    class: 'input',
    type: 'search',
    placeholder: 'Buscar produto ou cliente…',
    'aria-label': 'Busca rápida de produtos e clientes',
    autocomplete: 'off',
    onInput: (event) => handleGlobalSearch(event.target.value, searchResults),
    onKeydown: (event) => {
      if (event.key === 'Enter') {
        const term = event.target.value.trim();
        if (term) router.navigate('produtos', { search: term });
        closeSearchResults();
      }
      if (event.key === 'Escape') closeSearchResults();
    },
  });
  const searchResults = h('div', { class: 'combo__list hidden', id: 'global-search-results' });

  const topbar = h(
    'header',
    { class: 'topbar' },
    h(
      'a',
      { class: 'topbar__brand', href: '#/dashboard', 'aria-label': 'Início' },
      h('span', { class: 'brand-mark', 'aria-hidden': 'true' }, icon('store', { size: 20 })),
      h(
        'span',
        { class: 'brand-text' },
        h('strong', null, store.storeName),
        h('span', null, 'PDV Offline • v' + (appInfo.version || '1.1.0')),
      ),
    ),
    h('nav', { class: 'topnav', 'aria-label': 'Navegação principal' }, ...nav),
    h(
      'div',
      { class: 'topbar__actions' },
      h(
        'div',
        { class: 'input-wrap input-wrap--search topbar__search combo' },
        h('span', { class: 'input-wrap__icon' }, icon('search', { size: 17 })),
        searchInput,
        searchResults,
      ),
      h(
        'button',
        { class: 'cash-chip', id: 'cash-chip', type: 'button', onClick: () => router.navigate('caixa') },
        '—',
      ),
      h('span', { class: 'clock', id: 'clock', 'aria-label': 'Horário atual' }, ''),
      accountMenu(user),
    ),
  );

  const main = h(
    'div',
    { class: 'main' },
    h('main', { class: 'content', id: 'content', tabindex: '-1' }),
  );

  mount(root(), h('div', { class: 'app' }, topbar, main));

  shellRefs = { topbar, searchInput, searchResults };
  refreshShell();
  startClock();
}

/** Menu da conta: troca de senha, cadastros administrativos e saída. */
function accountMenu(user) {
  const pop = h('div', { class: 'menu-pop hidden', role: 'menu' });
  const button = h(
    'button',
    {
      class: 'account__button',
      type: 'button',
      'aria-haspopup': 'menu',
      'aria-expanded': 'false',
      onClick: (event) => {
        event.stopPropagation();
        const open = pop.classList.toggle('hidden') === false;
        button.setAttribute('aria-expanded', open ? 'true' : 'false');
      },
    },
    h('span', { class: 'avatar', 'aria-hidden': 'true' }, fmt.initials(user?.name)),
    h('span', { class: 'account__name' }, user?.name || 'Usuário'),
    icon('chevronDown', { size: 15 }),
  );

  const item = (iconName, label, onClick, extraClass = '') =>
    h(
      'button',
      {
        class: `menu-pop__item ${extraClass}`.trim(),
        type: 'button',
        role: 'menuitem',
        onClick: () => {
          closeAccountMenu();
          onClick();
        },
      },
      icon(iconName, { size: 16 }),
      label,
    );

  mount(
    pop,
    h(
      'div',
      { class: 'menu-pop__head' },
      h('div', { class: 'menu-pop__name' }, user?.name || ''),
      h('div', { class: 'menu-pop__role' }, `${user?.roleLabel || ''} • @${user?.username || ''}`),
    ),
    item('lock', 'Trocar minha senha', openAccountModal),
    store.isAdmin ? item('user', 'Usuários', () => router.navigate('usuarios')) : null,
    store.isAdmin ? item('settings', 'Configurações', () => router.navigate('configuracoes')) : null,
    h('hr', { class: 'divider', style: { margin: '6px 0' } }),
    item('logOut', 'Sair do sistema', logout, 'menu-pop__item--danger'),
  );

  const wrapper = h('div', { class: 'account' }, pop, button);
  // Fecha ao clicar fora ou com Esc
  const closeHandler = (event) => {
    if (event.type === 'keydown' && event.key !== 'Escape') return;
    if (event.type === 'click' && wrapper.contains(event.target)) return;
    closeAccountMenu();
  };
  document.addEventListener('click', closeHandler);
  document.addEventListener('keydown', closeHandler);
  return wrapper;
}

/** Fecha o menu da conta, se estiver aberto. */
function closeAccountMenu() {
  const pop = document.querySelector('.menu-pop');
  const button = document.querySelector('.account__button');
  if (!pop) return;
  pop.classList.add('hidden');
  if (button) button.setAttribute('aria-expanded', 'false');
}

function buildNav() {
  const primary = ROUTES.filter((route) => !route.hidden && !route.inAccountMenu);
  return primary
    .filter((route) => !(route.adminOnly && !store.isAdmin))
    .map((route) =>
      h(
        'a',
        {
          class: 'nav-item',
          href: `#/${route.name}`,
          dataset: { route: route.name },
          'aria-label': route.title,
        },
        icon(route.iconName, { size: 17 }),
        h('span', null, route.navLabel || route.title),
        route.name === 'produtos' ? h('span', { class: 'nav-item__badge hidden', id: 'nav-badge-low' }, '') : null,
      ),
    );
}

/** Atualiza trechos dinâmicos do shell (caixa, alertas, nome da loja). */
async function refreshShell() {
  if (!shellRefs) return;

  const brand = document.querySelector('.brand-text strong');
  if (brand) brand.textContent = store.storeName;
  const accountName = document.querySelector('.account__name');
  if (accountName) accountName.textContent = store.user?.name || 'Usuário';

  try {
    const { session } = await api.call('cash.current', {}, { silent: true });
    store.setCashOpen(Boolean(session));

    const chip = document.getElementById('cash-chip');
    if (chip) {
      chip.className = `cash-chip ${session ? '' : 'cash-chip--closed'}`.trim();
      mount(
        chip,
        h('span', { class: 'cash-chip__dot' }),
        session
          ? h('span', null, 'Caixa aberto ', h('strong', null, session.expectedAmount))
          : h('span', null, 'Caixa fechado'),
      );
    }

    const badge = document.getElementById('nav-badge-low');
    if (badge) {
      const stats = await api.call('products.stats', {}, { silent: true }).catch(() => null);
      if (stats && stats.lowStock > 0) {
        badge.textContent = String(stats.lowStock);
        badge.classList.remove('hidden');
        badge.setAttribute('title', `${stats.lowStock} produto(s) com estoque baixo`);
      } else {
        badge.classList.add('hidden');
      }
    }
  } catch {
    /* shell segue funcional mesmo sem dados de caixa */
  }
}

function startClock() {
  window.clearInterval(clockTimer);
  const tick = () => {
    const el = document.getElementById('clock');
    if (!el) return;
    const now = new Date();
    el.textContent = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  };
  tick();
  clockTimer = window.setInterval(tick, 20000);
}

function setActiveNav(name) {
  document.querySelectorAll('.nav-item').forEach((item) => {
    item.classList.toggle('is-active', item.dataset.route === name);
  });
}

function setTopbar(config) {
  document.title = `${config.title || 'PDV'} — ${store.storeName}`;
}

function resolveRoute(route) {
  return ROUTES.find((entry) => entry.name === route.name) || ROUTES[0];
}

async function handleRoute(route) {
  if (!shellRefs) return;
  const config = resolveRoute(route);
  setTopbar(config);
  setActiveNav(config.name);

  const host = contentEl();
  if (!host) return;

  if (config.adminOnly && !store.isAdmin) {
    mount(
      host,
      h(
        'div',
        { class: 'view' },
        emptyState({
          iconName: 'lock',
          title: 'Acesso restrito',
          text: 'Esta área é exclusiva para administradores. Entre com uma conta de administrador para continuar.',
        }),
      ),
    );
    return;
  }

  host.classList.toggle('content--flush', Boolean(config.full));
  const view = h('div', { class: config.full ? 'view view--full' : 'view' });
  mount(host, view);
  host.scrollTop = 0;

  const ctx = {
    api,
    store,
    navigate: router.navigate,
    toast,
    refreshShell,
    user: store.user,
    params: route.params,
  };

  try {
    await config.view.render(view, ctx);
  } catch (error) {
    console.error(`[PDV] erro ao renderizar ${config.name}:`, error);
    mount(
      view,
      emptyState({
        iconName: 'alert',
        title: 'Não foi possível carregar esta tela',
        text: errorMessage(error),
        action: h(
          'button',
          { class: 'btn btn--outline', type: 'button', onClick: () => handleRoute(route) },
          icon('refresh', { size: 16 }),
          'Tentar novamente',
        ),
      }),
    );
  }
}

/** Redireciona após login para a primeira rota útil. */
function currentHashRoute() {
  return router.parseHash();
}

// ------------------------------------------------------------------ utilidades

/** Busca rápida global (produtos e clientes). */
const searchTimer = { id: 0 };

function closeSearchResults() {
  if (!shellRefs) return;
  shellRefs.searchResults.classList.add('hidden');
  shellRefs.searchResults.replaceChildren();
}

function handleGlobalSearch(term, resultsHost) {
  window.clearTimeout(searchTimer.id);
  const text = String(term || '').trim();
  if (text.length < 2) {
    closeSearchResults();
    return;
  }
  searchTimer.id = window.setTimeout(async () => {
    try {
      const [products, customers] = await Promise.all([
        api.call('products.search', { term: text, limit: 5 }, { silent: true }).catch(() => ({ items: [] })),
        api.call('customers.search', { term: text, limit: 4 }, { silent: true }).catch(() => ({ items: [] })),
      ]);
      const rows = [
        ...products.items.map((product) =>
          h(
            'button',
            {
              class: 'combo__item',
              type: 'button',
              onClick: () => {
                closeSearchResults();
                router.navigate('produtos', { search: product.name });
              },
            },
            icon('package', { size: 16 }),
            h('span', { class: 'grow truncate' }, product.name),
            h('small', null, product.price),
          ),
        ),
        ...customers.items.map((customer) =>
          h(
            'button',
            {
              class: 'combo__item',
              type: 'button',
              onClick: () => {
                closeSearchResults();
                router.navigate('clientes', { search: customer.name });
              },
            },
            icon('user', { size: 16 }),
            h('span', { class: 'grow truncate' }, customer.name),
            h('small', null, customer.phone || customer.document || ''),
          ),
        ),
      ];
      resultsHost.replaceChildren(...(rows.length ? rows : [h('div', { class: 'combo__item' }, h('small', null, 'Nada encontrado.')),]));
      resultsHost.classList.remove('hidden');
    } catch {
      closeSearchResults();
    }
  }, 220);
}

/** Modal de conta: trocar senha e sair. */
function openAccountModal() {
  const currentPassword = h('input', { class: 'input', type: 'password', autocomplete: 'current-password', 'data-autofocus': 'true' });
  const newPassword = h('input', { class: 'input', type: 'password', autocomplete: 'new-password' });
  const confirmPassword = h('input', { class: 'input', type: 'password', autocomplete: 'new-password' });
  const errorBox = h('div', { class: 'login__error' });

  const body = h(
    'div',
    { class: 'stack', style: { gap: '16px' } },
    h(
      'div',
      { class: 'row', style: { gap: '12px' } },
      h('span', { class: 'avatar' }, fmt.initials(store.user?.name)),
      h(
        'div',
        null,
        h('div', { style: { fontWeight: '650' } }, store.user?.name || ''),
        h('div', { class: 'card__sub' }, `${store.user?.roleLabel || ''} • @${store.user?.username || ''}`),
      ),
    ),
    h('hr', { class: 'divider' }),
    h('div', { class: 'eyebrow neutral' }, 'Trocar minha senha'),
    h('label', { class: 'field' }, h('span', { class: 'field__label' }, 'Senha atual'), currentPassword),
    h('label', { class: 'field' }, h('span', { class: 'field__label' }, 'Nova senha'), newPassword),
    h('label', { class: 'field' }, h('span', { class: 'field__label' }, 'Confirmar nova senha'), confirmPassword),
    errorBox,
  );

  const saveBtn = h('button', { class: 'btn btn--primary', type: 'button' }, icon('lock', { size: 16 }), 'Salvar senha');

  saveBtn.addEventListener('click', async () => {
    errorBox.classList.remove('is-visible');
    if (!newPassword.value || newPassword.value !== confirmPassword.value) {
      errorBox.textContent = 'A confirmação não confere com a nova senha.';
      errorBox.classList.add('is-visible');
      return;
    }
    saveBtn.classList.add('is-loading');
    try {
      await api.call('auth.changePassword', {
        currentPassword: currentPassword.value,
        newPassword: newPassword.value,
      });
      toast.success('Senha alterada', 'Use a nova senha no próximo acesso.');
      modal.close();
    } catch (error) {
      errorBox.textContent = errorMessage(error);
      errorBox.classList.add('is-visible');
    } finally {
      saveBtn.classList.remove('is-loading');
    }
  });

  const modal = openModal({
    title: 'Minha conta',
    sub: 'Sessão atual e segurança do acesso',
    size: 'sm',
    body,
    footer: [
      h(
        'button',
        { class: 'btn btn--ghost', type: 'button', onClick: () => { modal.close(); logout(); } },
        icon('logOut', { size: 16 }),
        'Sair',
      ),
      h('div', { class: 'grow' }),
      h('button', { class: 'btn btn--outline', type: 'button', onClick: () => modal.close() }, 'Fechar'),
      saveBtn,
    ],
  });
}

export const app = { start, renderLogin, refreshShell };
