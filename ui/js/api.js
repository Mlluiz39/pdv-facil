/**
 * Cliente da API exposta pelo processo principal (window.pdv).
 * Centraliza o tratamento de erros e o disparo de eventos.
 */

const bridge = () => window.pdv;

export class ApiError extends Error {
  constructor(payload) {
    super(payload?.message || 'Não foi possível concluir a operação.');
    this.name = 'ApiError';
    this.code = payload?.code || 'ERRO_DESCONHECIDO';
    this.details = payload?.details || null;
  }
}

/** Emite eventos globais (sessão expirada, banco alterado). */
function emit(eventName, detail) {
  window.dispatchEvent(new CustomEvent(`pdv:${eventName}`, { detail }));
}

async function unwrap(promise, { silent = false } = {}) {
  const result = await promise;
  if (!result || result.ok !== true) {
    const error = new ApiError(result?.error);
    if (!silent) {
      if (error.code === 'NAO_AUTENTICADO') emit('unauthorized', error);
    }
    throw error;
  }
  return result.data;
}

export const api = {
  /**
   * Chama um método do backend.
   * @param {string} method
   * @param {object} [params]
   * @param {{silent?: boolean}} [options]
   */
  call(method, params = {}, options = {}) {
    return unwrap(bridge().call(method, params), options);
  },

  async login(credentials) {
    const result = await bridge().login(credentials);
    if (!result || result.ok !== true) throw new ApiError(result?.error);
    return result.data.user;
  },

  async logout() {
    await bridge().logout();
  },

  async session() {
    const result = await bridge().session();
    return result?.data?.user || null;
  },

  bootstrap() {
    return api.call('app.bootstrap');
  },

  versions() {
    return bridge().versions || {};
  },

  onNavigate(callback) {
    return bridge().onNavigate(callback);
  },

  window(action) {
    return bridge().window(action);
  },
};

/** Mensagem amigável para qualquer erro. */
export function errorMessage(error) {
  if (error instanceof ApiError) return error.message;
  if (error && error.message) return error.message;
  return 'Ocorreu um erro inesperado.';
}
