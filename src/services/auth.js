'use strict';

const { AppError, assert } = require('../util/errors');
const { now } = require('../util/datetime');
const { hashPassword, verifyPassword, validatePasswordStrength } = require('../util/password');
const { ROLES } = require('../util/constants');
const { audit } = require('./audit');

/**
 * Autenticação e gestão de usuários.
 * A senha nunca sai do processo principal: o renderer recebe apenas o perfil.
 */

/** Projeção segura do usuário (sem hash de senha). */
function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    username: row.username,
    role: row.role,
    roleLabel: ROLES[row.role] || row.role,
    active: Boolean(row.active),
    lastLoginAt: row.last_login_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Autentica usuário e senha.
 * @param {import('../db').Database} db
 * @param {{username: string, password: string}} credentials
 * @returns {object} usuário público
 */
function login(db, { username, password }) {
  const login = String(username || '').trim();
  const secret = String(password || '');
  assert(login.length > 0, 'CREDENCIAIS_OBRIGATORIAS', 'Informe o usuário.');
  assert(secret.length > 0, 'CREDENCIAIS_OBRIGATORIAS', 'Informe a senha.');

  const row = db.get('SELECT * FROM users WHERE username = ?', login);
  // Mensagem única para usuário inexistente e senha errada (não revela cadastro).
  if (!row || !verifyPassword(secret, row.password_hash)) {
    audit(db, {
      entity: 'auth',
      entityId: row ? row.id : null,
      action: 'login_falhou',
      details: { username: login },
      userId: row ? row.id : null,
    });
    throw new AppError('CREDENCIAIS_INVALIDAS', 'Usuário ou senha incorretos.');
  }
  if (!row.active) {
    throw new AppError('USUARIO_INATIVO', 'Este usuário está desativado. Procure o administrador.');
  }

  const timestamp = now();
  db.run('UPDATE users SET last_login_at = ? WHERE id = ?', timestamp, row.id);
  audit(db, { entity: 'auth', entityId: row.id, action: 'login', userId: row.id });
  return publicUser({ ...row, last_login_at: timestamp });
}

/** Recarrega o usuário (usado ao retomar a sessão ou checar permissões). */
function getById(db, id) {
  return publicUser(db.get('SELECT * FROM users WHERE id = ?', id));
}

function requireUserRow(db, id) {
  const row = db.get('SELECT * FROM users WHERE id = ?', id);
  assert(row, 'USUARIO_NAO_ENCONTRADO', 'Usuário não encontrado.');
  return row;
}

/** Lista usuários com contagem de vendas do mês corrente. */
function list(db) {
  return db
    .all(
      `SELECT u.*,
              (SELECT COUNT(*) FROM sales s
                WHERE s.user_id = u.id
                  AND s.status = 'concluida'
                  AND substr(s.created_at, 1, 7) = substr(?, 1, 7)) AS sales_month
         FROM users u
        ORDER BY u.active DESC, u.role, u.name COLLATE NOCASE`,
      now(),
    )
    .map((row) => ({ ...publicUser(row), salesMonth: Number(row.sales_month) || 0 }));
}

function validateUsername(username) {
  const text = String(username || '').trim();
  assert(text.length >= 3, 'USUARIO_INVALIDO', 'O usuário deve ter pelo menos 3 caracteres.');
  assert(text.length <= 32, 'USUARIO_INVALIDO', 'O usuário deve ter no máximo 32 caracteres.');
  assert(/^[a-zA-Z0-9._-]+$/.test(text), 'USUARIO_INVALIDO', 'Use apenas letras, números, ponto, hífen ou sublinhado.');
  return text;
}

/**
 * Cria usuário.
 * @param {import('../db').Database} db
 * @param {{name: string, username: string, password: string, role: string}} input
 * @param {{id: number}} actor
 */
function create(db, input, actor) {
  const name = String(input.name || '').trim();
  assert(name.length >= 2, 'NOME_OBRIGATORIO', 'Informe o nome do usuário.');
  const username = validateUsername(input.username);
  const passwordError = validatePasswordStrength(input.password);
  assert(!passwordError, 'SENHA_FRACA', passwordError || '');
  assert(['admin', 'operador'].includes(input.role), 'PERFIL_INVALIDO', 'Perfil de acesso inválido.');

  const existing = db.get('SELECT id FROM users WHERE username = ?', username);
  assert(!existing, 'USUARIO_DUPLICADO', `O usuário "${username}" já está em uso.`);

  const timestamp = now();
  const result = db.run(
    'INSERT INTO users (name, username, password_hash, role, active, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)',
    name,
    username,
    hashPassword(input.password),
    input.role,
    timestamp,
    timestamp,
  );
  audit(db, {
    entity: 'user',
    entityId: Number(result.lastInsertRowid),
    action: 'create',
    details: { name, username, role: input.role },
    userId: actor?.id ?? null,
  });
  return getById(db, Number(result.lastInsertRowid));
}

/** Quantidade de administradores ativos (para não travar o sistema). */
function activeAdminCount(db, excludingId = 0) {
  return Number(
    db.value("SELECT COUNT(*) FROM users WHERE role = 'admin' AND active = 1 AND id <> ?", excludingId) || 0,
  );
}

/**
 * Atualiza nome, perfil e situação do usuário.
 * @param {import('../db').Database} db
 * @param {{id: number, name?: string, role?: string, active?: boolean}} input
 * @param {{id: number}} actor
 */
function update(db, input, actor) {
  const row = requireUserRow(db, input.id);
  const name = input.name === undefined ? row.name : String(input.name).trim();
  assert(name.length >= 2, 'NOME_OBRIGATORIO', 'Informe o nome do usuário.');
  const role = input.role === undefined ? row.role : input.role;
  assert(['admin', 'operador'].includes(role), 'PERFIL_INVALIDO', 'Perfil de acesso inválido.');
  const active = input.active === undefined ? Boolean(row.active) : Boolean(input.active);

  const isSelf = Number(actor?.id) === Number(row.id);
  if (isSelf && (!active || role !== 'admin') && row.role === 'admin') {
    // Evita que o admin logado se tranque fora do próprio sistema.
    assert(false, 'OPERACAO_BLOQUEADA', 'Você não pode remover seu próprio acesso de administrador.');
  }
  const losesAdmin = row.role === 'admin' && activeAdminCount(db, row.id) === 0 && (!active || role !== 'admin');
  assert(!losesAdmin, 'ULTIMO_ADMIN', 'É necessário manter ao menos um administrador ativo.');

  const timestamp = now();
  db.run('UPDATE users SET name = ?, role = ?, active = ?, updated_at = ? WHERE id = ?', name, role, active ? 1 : 0, timestamp, row.id);
  audit(db, {
    entity: 'user',
    entityId: row.id,
    action: 'update',
    details: { name, role, active },
    userId: actor?.id ?? null,
  });
  return getById(db, row.id);
}

/**
 * Redefine a senha de um usuário (ação administrativa).
 * @param {import('../db').Database} db
 * @param {{id: number, password: string}} input
 * @param {{id: number}} actor
 */
function setPassword(db, { id, password }, actor) {
  const row = requireUserRow(db, id);
  const passwordError = validatePasswordStrength(password);
  assert(!passwordError, 'SENHA_FRACA', passwordError || '');
  db.run('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', hashPassword(password), now(), row.id);
  audit(db, { entity: 'user', entityId: row.id, action: 'senha_alterada', userId: actor?.id ?? null });
  return getById(db, row.id);
}

/**
 * Troca a própria senha, exigindo a senha atual.
 * @param {import('../db').Database} db
 * @param {{currentPassword: string, newPassword: string}} input
 * @param {{id: number}} actor
 */
function changeOwnPassword(db, { currentPassword, newPassword }, actor) {
  const row = requireUserRow(db, actor.id);
  assert(verifyPassword(String(currentPassword || ''), row.password_hash), 'SENHA_ATUAL_INVALIDA', 'A senha atual está incorreta.');
  const passwordError = validatePasswordStrength(newPassword);
  assert(!passwordError, 'SENHA_FRACA', passwordError || '');
  assert(String(currentPassword) !== String(newPassword), 'SENHA_IGUAL', 'A nova senha deve ser diferente da atual.');
  db.run('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', hashPassword(newPassword), now(), row.id);
  audit(db, { entity: 'user', entityId: row.id, action: 'senha_alterada_propria', userId: row.id });
  return getById(db, row.id);
}

/**
 * Desativa usuário (não há exclusão para preservar o histórico de vendas).
 */
function deactivate(db, id, actor) {
  return update(db, { id, active: false }, actor);
}

module.exports = {
  publicUser,
  login,
  getById,
  list,
  create,
  update,
  setPassword,
  changeOwnPassword,
  deactivate,
  activeAdminCount,
};
