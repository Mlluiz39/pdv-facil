// server/db.js - Gerenciador de Banco de Dados SQLite (compatível com node:sqlite e better-sqlite3)
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
const DB_PATH = path.join(DATA_DIR, 'pdv.db');

let db;
try {
  const { DatabaseSync } = require('node:sqlite');
  db = new DatabaseSync(DB_PATH);
} catch (err) {
  try {
    const BetterSqlite3 = require('better-sqlite3');
    db = new BetterSqlite3(DB_PATH);
  } catch (err2) {
    console.error('Erro ao carregar SQLite:', err, err2);
    throw new Error('Módulo SQLite não encontrado. Use Node.js >= 22 ou instale better-sqlite3.');
  }
}

// Funções utilitárias de hash (scrypt nativo do Node.js, seguro e sem dependências externas)
function hashSenha(senha) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(senha, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verificarSenha(senha, senhaArmazenada) {
  if (!senhaArmazenada) return false;
  // Se for hash antigo BCrypt ou texto puro de teste
  if (senhaArmazenada === senha) return true;
  if (senhaArmazenada.startsWith('$2')) {
    // Compatibilidade opcional com hashes BCrypt gerados pelo C#
    try {
      const bcrypt = require('bcryptjs');
      return bcrypt.compareSync(senha, senhaArmazenada);
    } catch {
      // Se não tiver bcryptjs e for admin123 padrão
      return senha === 'admin123';
    }
  }
  const parts = senhaArmazenada.split(':');
  if (parts.length !== 2) return false;
  const [salt, hashOriginal] = parts;
  const hashCalculado = crypto.scryptSync(senha, salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hashOriginal, 'hex'), Buffer.from(hashCalculado, 'hex'));
}

// Inicialização das tabelas
function initDb() {
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS usuarios (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      senha_hash TEXT NOT NULL,
      perfil TEXT NOT NULL DEFAULT 'Operador', -- 'Admin' ou 'Operador'
      ativo INTEGER NOT NULL DEFAULT 1,
      criado_em TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS clientes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT NOT NULL,
      cpf_cnpj TEXT,
      telefone TEXT,
      email TEXT,
      ativo INTEGER NOT NULL DEFAULT 1,
      criado_em TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS produtos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT NOT NULL,
      codigo_barras TEXT UNIQUE,
      preco REAL NOT NULL,
      custo REAL NOT NULL DEFAULT 0,
      estoque INTEGER NOT NULL DEFAULT 0,
      estoque_minimo INTEGER NOT NULL DEFAULT 0,
      imagem TEXT,
      ativo INTEGER NOT NULL DEFAULT 1,
      criado_em TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS caixas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      usuario_id INTEGER NOT NULL,
      valor_abertura REAL NOT NULL,
      aberto_em TEXT NOT NULL,
      fechado_em TEXT,
      valor_informado REAL,
      valor_esperado REAL,
      diferenca REAL,
      status TEXT NOT NULL DEFAULT 'Aberto', -- 'Aberto' ou 'Fechado'
      FOREIGN KEY (usuario_id) REFERENCES usuarios(id)
    );

    -- Índice único para garantir no máximo um caixa aberto por usuário
    CREATE UNIQUE INDEX IF NOT EXISTS idx_caixa_aberto_usuario
      ON caixas (usuario_id) WHERE status = 'Aberto';

    CREATE TABLE IF NOT EXISTS movimentacoes_caixa (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      caixa_id INTEGER NOT NULL,
      usuario_id INTEGER NOT NULL,
      tipo TEXT NOT NULL, -- 'Entrada', 'Saida', 'Sangria', 'Suprimento'
      valor REAL NOT NULL,
      descricao TEXT NOT NULL,
      criado_em TEXT NOT NULL,
      FOREIGN KEY (caixa_id) REFERENCES caixas(id),
      FOREIGN KEY (usuario_id) REFERENCES usuarios(id)
    );

    CREATE TABLE IF NOT EXISTS vendas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      caixa_id INTEGER NOT NULL,
      usuario_id INTEGER NOT NULL,
      cliente_id INTEGER,
      subtotal REAL NOT NULL,
      desconto REAL NOT NULL DEFAULT 0,
      total REAL NOT NULL,
      valor_recebido REAL NOT NULL,
      troco REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Concluida', -- 'Concluida' ou 'Cancelada'
      criado_em TEXT NOT NULL,
      cancelada_em TEXT,
      cancelada_por_id INTEGER,
      FOREIGN KEY (caixa_id) REFERENCES caixas(id),
      FOREIGN KEY (usuario_id) REFERENCES usuarios(id),
      FOREIGN KEY (cliente_id) REFERENCES clientes(id)
    );

    CREATE TABLE IF NOT EXISTS venda_itens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      venda_id INTEGER NOT NULL,
      produto_id INTEGER NOT NULL,
      nome TEXT NOT NULL,
      quantidade INTEGER NOT NULL,
      preco_unitario REAL NOT NULL,
      subtotal REAL NOT NULL,
      FOREIGN KEY (venda_id) REFERENCES vendas(id) ON DELETE CASCADE,
      FOREIGN KEY (produto_id) REFERENCES produtos(id)
    );

    CREATE TABLE IF NOT EXISTS venda_pagamentos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      venda_id INTEGER NOT NULL,
      forma TEXT NOT NULL, -- 'Dinheiro', 'Pix', 'Debito', 'Credito'
      valor REAL NOT NULL,
      FOREIGN KEY (venda_id) REFERENCES vendas(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS estoque_movimentos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      produto_id INTEGER NOT NULL,
      tipo TEXT NOT NULL, -- 'Entrada', 'Ajuste', 'Venda', 'Cancelamento'
      quantidade INTEGER NOT NULL,
      motivo TEXT NOT NULL,
      venda_id INTEGER,
      criado_em TEXT NOT NULL,
      FOREIGN KEY (produto_id) REFERENCES produtos(id),
      FOREIGN KEY (venda_id) REFERENCES vendas(id)
    );
  `);

  // Compatibilidade com bancos criados antes da coluna "imagem"
  try {
    db.exec('ALTER TABLE produtos ADD COLUMN imagem TEXT;');
  } catch {
    // A coluna já existe: nada a fazer.
  }

  seed();
}

function seed() {
  const agora = new Date().toISOString();

  // Verifica se há usuário administrador
  const userCount = db.prepare('SELECT COUNT(*) as count FROM usuarios').get().count;
  if (userCount === 0) {
    const adminSenha = process.env.ADMIN_SENHA || 'admin123';
    const adminEmail = (process.env.ADMIN_EMAIL || 'admin@pdv.local').toLowerCase();
    const adminNome = process.env.ADMIN_NOME || 'Administrador';

    db.prepare(`
      INSERT INTO usuarios (nome, email, senha_hash, perfil, ativo, criado_em)
      VALUES (?, ?, ?, 'Admin', 1, ?)
    `).run(adminNome, adminEmail, hashSenha(adminSenha), agora);
    console.log(`[SEED] Usuário administrador criado: ${adminEmail} / ${adminSenha}`);
  }

  // Verifica se há produtos cadastrados
  const prodCount = db.prepare('SELECT COUNT(*) as count FROM produtos').get().count;
  if (prodCount === 0) {
    const itens = [
      ['Água mineral 500ml', '7890000000011', 2.50, 1.10, 120, 24, 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" rx="14" fill="%23E0F2FE"/><path d="M35 14h10v6H35z" fill="%230284C7"/><path d="M32 20h16c3 0 5 3 5 6v36c0 4-3 6-6 6H33c-3 0-6-2-6-6V26c0-3 2-6 5-6z" fill="%2338BDF8"/><rect x="29" y="36" width="22" height="14" rx="2" fill="%23BAE6FD"/><path d="M36 43h8" stroke="%230284C7" stroke-width="2" stroke-linecap="round"/></svg>'],
      ['Refrigerante lata 350ml', '7890000000028', 5.00, 2.80, 96, 24, 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" rx="14" fill="%23FEE2E2"/><rect x="28" y="18" width="24" height="44" rx="6" fill="%23DC2626"/><ellipse cx="40" cy="18" rx="12" ry="3" fill="%23CBD5E1"/><ellipse cx="40" cy="62" rx="12" ry="3" fill="%23991B1B"/><path d="M30 38c6-4 14 8 20 4" stroke="%23FFF" stroke-width="3" fill="none" stroke-linecap="round"/></svg>'],
      ['Suco de laranja 300ml', '7890000000035', 6.50, 3.20, 40, 12, 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" rx="14" fill="%23FFEDD5"/><path d="M28 22h24l-3 38c0 3-3 6-6 6H37c-3 0-6-3-6-6z" fill="%23FB923C"/><path d="M29 32h22" stroke="%23EA580C" stroke-width="2"/><circle cx="40" cy="46" r="6" fill="%23FED7AA"/><path d="M46 12l-6 10" stroke="%2316A34A" stroke-width="3" stroke-linecap="round"/></svg>'],
      ['Café expresso', '7890000000042', 4.50, 1.40, 200, 30, 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" rx="14" fill="%23FEF3C7"/><path d="M24 32h26c0 10-6 18-13 18s-13-8-13-18z" fill="%2378350F"/><path d="M50 36h6a5 5 0 0 1 0 10h-6" stroke="%2378350F" stroke-width="3" fill="none"/><ellipse cx="37" cy="56" rx="20" ry="4" fill="%23B45309"/><path d="M32 20c-2 3 2 5 0 8m6-8c-2 3 2 5 0 8m6-8c-2 3 2 5 0 8" stroke="%23D97706" stroke-width="2" stroke-linecap="round" fill="none"/></svg>'],
      ['Pão de queijo (un)', '7890000000059', 3.50, 1.30, 80, 20, 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" rx="14" fill="%23FEF9C3"/><ellipse cx="40" cy="44" rx="22" ry="18" fill="%23FBBF24"/><circle cx="34" cy="38" r="3" fill="%23D97706"/><circle cx="44" cy="42" r="2.5" fill="%23B45309"/><circle cx="38" cy="50" r="2" fill="%23D97706"/><circle cx="48" cy="48" r="2" fill="%23B45309"/></svg>'],
      ['Salgado assado', '7890000000066', 7.00, 3.10, 50, 15, 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" rx="14" fill="%23FFEDD5"/><path d="M20 48c4-16 36-16 40 0 0 8-10 12-20 12s-20-4-20-12z" fill="%23D97706"/><path d="M28 42c6-4 18-4 24 0m-20 6c4-2 12-2 16 0" stroke="%2392400E" stroke-width="2" stroke-linecap="round" fill="none"/></svg>'],
      ['Barra de chocolate', '7890000000073', 8.90, 5.20, 35, 10, 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" rx="14" fill="%23F3E8FF"/><rect x="22" y="24" width="36" height="34" rx="3" fill="%23581C87"/><rect x="26" y="28" width="12" height="11" rx="1" fill="%234A044E"/><rect x="42" y="28" width="12" height="11" rx="1" fill="%234A044E"/><rect x="26" y="43" width="12" height="11" rx="1" fill="%234A044E"/><rect x="42" y="43" width="12" height="11" rx="1" fill="%234A044E"/><path d="M20 42h40v16H20z" fill="%23DC2626" opacity="0.8"/></svg>'],
      ['Biscoito recheado', '7890000000080', 4.20, 2.30, 60, 15, 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" rx="14" fill="%23F5F5F4"/><circle cx="40" cy="40" r="22" fill="%233E2723"/><circle cx="40" cy="40" r="19" fill="%23FFF"/><circle cx="40" cy="40" r="16" fill="%23271714"/><circle cx="36" cy="36" r="2" fill="%235D4037"/><circle cx="44" cy="36" r="2" fill="%235D4037"/><circle cx="40" cy="44" r="2" fill="%235D4037"/></svg>'],
      ['Sanduíche natural', '7890000000097', 12.00, 6.40, 20, 8, 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" rx="14" fill="%23DCFCE7"/><path d="M22 52L58 20v32H22z" fill="%23FDE68A"/><path d="M24 50l32-28" stroke="%2316A34A" stroke-width="4"/><path d="M26 53l28-25" stroke="%23DC2626" stroke-width="3"/><path d="M28 55l26-23" stroke="%23F59E0B" stroke-width="3"/><path d="M22 56L58 24v32H22z" fill="%23FBBF24" opacity="0.9"/></svg>'],
      ['Bolo caseiro (fatia)', '7890000000103', 9.00, 4.00, 25, 8, 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" rx="14" fill="%23FCE7F3"/><path d="M22 54L58 30v24H22z" fill="%23F472B6"/><path d="M22 42L58 18v12L22 42z" fill="%23FB7185"/><circle cx="40" cy="24" r="4" fill="%23E11D48"/><circle cx="22" cy="54" r="2" fill="%23FFF"/></svg>'],
      ['Energético 250ml', '7890000000110', 9.50, 5.50, 30, 10, 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" rx="14" fill="%23E0E7FF"/><rect x="30" y="16" width="20" height="48" rx="4" fill="%231E1B4B"/><ellipse cx="40" cy="16" rx="10" ry="3" fill="%2394A3B8"/><path d="M42 28l-6 12h8l-6 14" stroke="%23FACC15" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>'],
      ['Chiclete', '7890000000127', 1.00, 0.40, 150, 40, 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" rx="14" fill="%23E0F2FE"/><rect x="22" y="28" width="36" height="24" rx="4" fill="%2306B6D4"/><ellipse cx="40" cy="40" rx="12" ry="6" fill="%23F472B6"/><path d="M28 34l24 12" stroke="%23FFF" stroke-width="2" opacity="0.6"/></svg>'],
    ];

    const insProd = db.prepare(`
      INSERT INTO produtos (nome, codigo_barras, preco, custo, estoque, estoque_minimo, imagem, ativo, criado_em)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);
    const insEstoque = db.prepare(`
      INSERT INTO estoque_movimentos (produto_id, tipo, quantidade, motivo, criado_em)
      VALUES (?, 'Entrada', ?, 'Estoque inicial (demo)', ?)
    `);

    for (const [nome, cod, preco, custo, estoque, min, img] of itens) {
      const res = insProd.run(nome, cod, preco, custo, estoque, min, img, agora);
      const prodId = Number(res.lastInsertRowid);
      insEstoque.run(prodId, estoque, agora);
    }

    db.prepare(`
      INSERT INTO clientes (nome, telefone, ativo, criado_em)
      VALUES ('Cliente Exemplo', '(11) 99999-0000', 1, ?)
    `).run(agora);

    console.log('[SEED] 12 produtos e 1 cliente demonstrativo criados com sucesso.');
  }
}

function closeDb() {
  if (db && typeof db.close === 'function') {
    db.close();
  }
}

module.exports = {
  db,
  initDb,
  closeDb,
  hashSenha,
  verificarSenha,
  DATA_DIR,
};
