'use strict';

/**
 * Erro de negócio com código estável, seguro para trafegar pelo IPC.
 * O renderer mostra `message` ao operador; `code` permite tratamentos específicos.
 */
class AppError extends Error {
  /**
   * @param {string} code código estável (ex.: PRODUTO_NAO_ENCONTRADO)
   * @param {string} message mensagem em português para o operador
   * @param {object} [details] dados auxiliares (campos inválidos, etc.)
   */
  constructor(code, message, details) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }

  toJSON() {
    return { code: this.code, message: this.message, details: this.details };
  }
}

/**
 * Garante uma condição de negócio.
 * @param {unknown} condition
 * @param {string} code
 * @param {string} message
 * @param {object} [details]
 */
function assert(condition, code, message, details) {
  if (!condition) throw new AppError(code, message, details);
}

/** Converte qualquer erro em objeto serializável para o IPC. */
function toWireError(error) {
  if (error instanceof AppError) {
    return { ok: false, error: error.toJSON() };
  }
  const message = error instanceof Error ? error.message : String(error);
  const sqliteCode = error && typeof error === 'object' ? error.code : undefined;
  if (sqliteCode === 'ERR_SQLITE_ERROR') {
    // Erros de integridade do SQLite são apresentados de forma amigável.
    const constraint = /UNIQUE constraint failed: ([^\s]+)/i.exec(message);
    if (constraint) {
      return {
        ok: false,
        error: { code: 'REGISTRO_DUPLICADO', message: `Já existe um registro com este ${describeColumn(constraint[1])}.` },
      };
    }
    const fk = /FOREIGN KEY constraint failed/i.test(message);
    if (fk) {
      return {
        ok: false,
        error: {
          code: 'REGISTRO_EM_USO',
          message: 'Este registro está vinculado a outros dados e não pode ser alterado desta forma.',
        },
      };
    }
  }
  return {
    ok: false,
    error: { code: 'ERRO_INTERNO', message: 'Ocorreu um erro inesperado. Tente novamente.', details: { raw: message } },
  };
}

function describeColumn(columnRef) {
  const column = String(columnRef).split('.').pop();
  const labels = {
    username: 'usuário',
    barcode: 'código de barras',
    name: 'nome',
    number: 'número',
    reference: 'referência',
  };
  return labels[column] || column;
}

module.exports = { AppError, assert, toWireError };
