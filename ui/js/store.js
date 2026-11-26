/**
 * Estado da aplicação em memória (somente leitura para as telas).
 * Qualquer alteração notifica os assinantes.
 */

const state = {
  user: null,
  settings: {},
  catalog: {
    paymentMethods: [],
    units: [],
    roles: [],
    categoryColors: [],
    stockMovementLabels: {},
    saleStatusLabels: {},
  },
  app: {},
  cashOpen: false,
  demoSeeded: false,
};

const listeners = new Set();

function notify() {
  for (const listener of listeners) {
    try {
      listener(state);
    } catch (error) {
      console.error('[PDV] falha em assinante do estado:', error);
    }
  }
}

export const store = {
  get() {
    return state;
  },

  get user() {
    return state.user;
  },

  get settings() {
    return state.settings;
  },

  get catalog() {
    return state.catalog;
  },

  get app() {
    return state.app;
  },

  get isAdmin() {
    return state.user?.role === 'admin';
  },

  /** Carrega dados de sessão após o login. */
  async hydrate() {
    const data = await window.pdv.call('app.bootstrap').then((result) => {
      if (!result || result.ok !== true) throw new Error('Falha ao carregar o sistema.');
      return result.data;
    });
    state.user = data.user;
    state.settings = data.settings || {};
    state.catalog = { ...state.catalog, ...(data.catalog || {}) };
    state.app = data.app || {};
    state.cashOpen = Boolean(data.cashOpen);
    state.demoSeeded = Boolean(data.demoSeeded);
    notify();
    return state;
  },

  setUser(user) {
    state.user = user;
    notify();
  },

  setCashOpen(open) {
    state.cashOpen = Boolean(open);
    notify();
  },

  setSettings(settings) {
    state.settings = settings;
    notify();
  },

  patch(partial) {
    Object.assign(state, partial);
    notify();
  },

  /** Rótulo configurável da loja. */
  get storeName() {
    return state.settings.store_name || 'PDV Offline';
  },

  /** Nome curto da forma de pagamento. */
  paymentShort(id) {
    const method = state.catalog.paymentMethods.find((item) => item.id === id);
    return method ? method.short : id;
  },

  paymentMethod(id) {
    return state.catalog.paymentMethods.find((item) => item.id === id) || null;
  },

  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
