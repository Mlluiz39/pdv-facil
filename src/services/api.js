'use strict';

const { AppError, assert, toWireError } = require('../util/errors');
const { now } = require('../util/datetime');
const { PAYMENT_METHODS, UNITS, ROLES, CATEGORY_COLORS, STOCK_MOVEMENT_LABELS, SALE_STATUS_LABELS } = require('../util/constants');
const auth = require('./auth');
const products = require('./products');
const customers = require('./customers');
const cash = require('./cash');
const sales = require('./sales');
const reports = require('./reports');
const settings = require('./settings');
const gtin = require('../util/gtin');

/**
 * Camada de aplicação exposta ao renderer via IPC.
 *
 * Um único ponto de entrada (`call`) recebe o nome do método, valida a sessão,
 * aplica a permissão e delega ao serviço. Erros sempre voltam como
 * `{ ok: false, error }` — nunca como exceção serializada.
 */

/** Métodos que qualquer usuário autenticado pode chamar. */
function buildRegistry({ db, hooks }) {
  return {
    // ------------------------------------------------------------ sessão
    'auth.login': {
      permission: 'public',
      handler: (params) => {
        const user = auth.login(db, params || {});
        return { user };
      },
    },
    'auth.me': { permission: 'any', handler: (_params, ctx) => ({ user: ctx.user }) },
    'auth.changePassword': {
      permission: 'any',
      handler: (params, ctx) => ({ user: auth.changeOwnPassword(db, params || {}, ctx.user) }),
    },

    // ------------------------------------------------------------- setup
    'app.bootstrap': {
      permission: 'any',
      handler: (_params, ctx) => ({
        user: ctx.user,
        settings: settings.getAll(db),
        catalog: {
          paymentMethods: PAYMENT_METHODS,
          units: UNITS,
          roles: Object.entries(ROLES).map(([id, label]) => ({ id, label })),
          categoryColors: CATEGORY_COLORS,
          stockMovementLabels: STOCK_MOVEMENT_LABELS,
          saleStatusLabels: SALE_STATUS_LABELS,
        },
        app: hooks.appInfo(),
        cashOpen: cash.isOpen(db),
        demoSeeded: settings.get(db, 'demo_seeded') === 'yes',
      }),
    },

    // ------------------------------------------------------------ painel
    'dashboard.summary': { permission: 'any', handler: () => reports.dashboard(db) },

    // ---------------------------------------------------------- produtos
    'products.list': { permission: 'any', handler: (params) => products.list(db, params || {}) },
    'products.search': { permission: 'any', handler: (params) => ({ items: products.search(db, params?.term, params?.limit) }) },
    'products.byBarcode': { permission: 'any', handler: (params) => ({ product: products.byBarcode(db, params?.barcode) }) },
    // Leitura técnica do código (dígito verificador, país, tipo de etiqueta)
    'barcode.analyze': { permission: 'any', handler: (params) => ({ analysis: gtin.analyze(params?.code) }) },
    'products.get': { permission: 'any', handler: (params) => ({ product: products.get(db, params?.id) }) },
    'products.stats': { permission: 'any', handler: () => products.stats(db) },
    'products.movements': {
      permission: 'any',
      handler: (params) => ({ items: products.movements(db, params?.productId, params?.limit) }),
    },
    'products.create': {
      permission: 'admin',
      handler: (params, ctx) => ({ product: products.create(db, params || {}, ctx.user) }),
    },
    'products.update': {
      permission: 'admin',
      handler: (params, ctx) => ({ product: products.update(db, params || {}, ctx.user) }),
    },
    'products.adjustStock': {
      permission: 'admin',
      handler: (params, ctx) => ({ product: products.adjustStock(db, params || {}, ctx.user) }),
    },
    'products.remove': {
      permission: 'admin',
      handler: (params, ctx) => products.remove(db, params?.id, ctx.user),
    },
    'categories.list': { permission: 'any', handler: () => ({ items: products.listCategories(db) }) },
    'categories.create': {
      permission: 'admin',
      handler: (params, ctx) => ({ category: products.createCategory(db, params || {}, ctx.user) }),
    },
    'categories.update': {
      permission: 'admin',
      handler: (params, ctx) => ({ category: products.updateCategory(db, params || {}, ctx.user) }),
    },
    'categories.remove': {
      permission: 'admin',
      handler: (params, ctx) => products.removeCategory(db, params?.id, ctx.user),
    },

    // ---------------------------------------------------------- clientes
    'customers.list': { permission: 'any', handler: (params) => customers.list(db, params || {}) },
    'customers.search': { permission: 'any', handler: (params) => ({ items: customers.search(db, params?.term, params?.limit) }) },
    'customers.get': { permission: 'any', handler: (params) => ({ customer: customers.get(db, params?.id) }) },
    'customers.stats': { permission: 'any', handler: () => customers.stats(db) },
    'customers.create': {
      permission: 'any',
      handler: (params, ctx) => ({ customer: customers.create(db, params || {}, ctx.user) }),
    },
    'customers.update': {
      permission: 'any',
      handler: (params, ctx) => ({ customer: customers.update(db, params || {}, ctx.user) }),
    },
    'customers.remove': {
      permission: 'admin',
      handler: (params, ctx) => customers.remove(db, params?.id, ctx.user),
    },

    // ------------------------------------------------------------- caixa
    'cash.current': { permission: 'any', handler: () => ({ session: cash.current(db) }) },
    'cash.open': { permission: 'any', handler: (params, ctx) => ({ session: cash.open(db, params || {}, ctx.user) }) },
    'cash.close': { permission: 'any', handler: (params, ctx) => ({ session: cash.close(db, params || {}, ctx.user) }) },
    'cash.sangria': { permission: 'any', handler: (params, ctx) => ({ session: cash.sangria(db, params || {}, ctx.user) }) },
    'cash.suprimento': {
      permission: 'any',
      handler: (params, ctx) => ({ session: cash.suprimento(db, params || {}, ctx.user) }),
    },
    'cash.history': { permission: 'any', handler: (params) => ({ items: cash.history(db, params?.limit) }) },
    'cash.today': { permission: 'any', handler: () => ({ stats: cash.statsForDay(db) }) },

    // ------------------------------------------------------------ vendas
    'sales.create': { permission: 'any', handler: (params, ctx) => ({ sale: sales.create(db, params || {}, ctx.user) }) },
    'sales.list': { permission: 'any', handler: (params) => sales.list(db, params || {}) },
    'sales.get': { permission: 'any', handler: (params) => ({ sale: sales.get(db, params?.id) }) },
    'sales.last': { permission: 'any', handler: () => ({ sale: sales.lastSale(db) }) },
    'sales.receipt': { permission: 'any', handler: (params) => ({ receipt: sales.receipt(db, params?.id) }) },
    'sales.cancel': {
      permission: 'admin',
      handler: (params, ctx) => ({ sale: sales.cancel(db, params || {}, ctx.user) }),
    },

    // -------------------------------------------------------- relatórios
    'reports.dashboard': { permission: 'any', handler: () => reports.dashboard(db) },
    'reports.period': { permission: 'any', handler: (params) => reports.report(db, params || {}) },
    'reports.stock': { permission: 'any', handler: (params) => reports.stockReport(db, params || {}) },
    'reports.exportCsv': {
      permission: 'any',
      handler: (params, ctx) => hooks.exportCsv(db, params || {}, ctx.user),
    },

    // ------------------------------------------------------ configurações
    'settings.get': { permission: 'any', handler: () => ({ settings: settings.getAll(db) }) },
    'settings.update': {
      permission: 'admin',
      handler: (params, ctx) => ({ settings: settings.update(db, params || {}, ctx.user) }),
    },
    'admin.users.list': { permission: 'admin', handler: () => ({ items: auth.list(db) }) },
    'admin.users.create': {
      permission: 'admin',
      handler: (params, ctx) => ({ user: auth.create(db, params || {}, ctx.user) }),
    },
    'admin.users.update': {
      permission: 'admin',
      handler: (params, ctx) => ({ user: auth.update(db, params || {}, ctx.user) }),
    },
    'admin.users.setPassword': {
      permission: 'admin',
      handler: (params, ctx) => ({ user: auth.setPassword(db, params || {}, ctx.user) }),
    },
    'admin.backup': { permission: 'admin', handler: (_params, ctx) => hooks.backup(db, ctx.user) },
    'admin.resetData': {
      permission: 'admin',
      handler: (params, ctx) => hooks.resetData(db, params || {}, ctx.user),
    },
    'admin.openDataFolder': { permission: 'admin', handler: () => hooks.openDataFolder() },
    'admin.db.info': { permission: 'any', handler: () => ({ database: hooks.databaseInfo() }) },
  };
}

/**
 * Cria a instância da API com controle de sessão em memória.
 * @param {{db: import('../db').Database, hooks: object}} options
 */
function createApi({ db, hooks }) {
  const registry = buildRegistry({ db, hooks });
  /** @type {{id:number, name:string, username:string, role:string}|null} */
  let session = null;

  function mergeSession() {
    if (!session) return null;
    const fresh = auth.getById(db, session.id);
    if (!fresh || !fresh.active) {
      session = null;
      return null;
    }
    session = fresh;
    return fresh;
  }

  function resolveContext(entry) {
    if (entry.permission === 'public') return { user: null };
    const user = mergeSession();
    assert(user, 'NAO_AUTENTICADO', 'Sua sessão expirou. Faça login novamente.');
    return { user };
  }

  /**
   * Executa um método da API.
   * @param {string} method
   * @param {object} params
   */
  function call(method, params) {
    try {
      const entry = registry[method];
      assert(entry, 'METODO_INVALIDO', 'Operação não reconhecida pelo sistema.');
      const ctx = resolveContext(entry);
      if (entry.permission === 'admin') {
        assert(ctx.user && ctx.user.role === 'admin', 'PERMISSAO_NEGADA', 'Esta operação é restrita a administradores.');
      }
      const data = entry.handler(params || {}, ctx);
      return { ok: true, data };
    } catch (error) {
      return toWireError(error);
    }
  }

  /** Login usado pelo processo principal (a sessão vive na main). */
  function login(credentials) {
    const result = call('auth.login', credentials);
    if (result.ok) {
      session = result.data.user;
      return { ok: true, data: { user: session } };
    }
    return result;
  }

  function logout() {
    if (session) {
      // Registro de auditoria best-effort; a sessão é descartada mesmo em falha.
      try {
        require('./audit').audit(db, { entity: 'auth', entityId: session.id, action: 'logout', userId: session.id });
      } catch {
        /* ignora */
      }
    }
    session = null;
    return { ok: true, data: { timestamp: now() } };
  }

  function getSession() {
    return mergeSession();
  }

  function hasSession() {
    return Boolean(session);
  }

  return { call, login, logout, getSession, hasSession, methods: Object.keys(registry) };
}

module.exports = { createApi, AppError };
