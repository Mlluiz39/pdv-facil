// server/backup.js - Backups consistentes do SQLite e restauração pelo navegador.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { db, DATA_DIR } = require('./db');

const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const MAX_BACKUPS = 30;
const INTERVALO_MS = 6 * 60 * 60 * 1000; // a cada 6 horas

const PREFIXOS = ['pdv', 'fechamento', 'antes'];

// Ordem segura para apagar e inserir respeitando as chaves estrangeiras.
const TABELAS = [
  'usuarios',
  'clientes',
  'produtos',
  'caixas',
  'movimentacoes_caixa',
  'vendas',
  'venda_itens',
  'venda_pagamentos',
  'estoque_movimentos',
];

function garantirPasta() {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
}

const dois = numero => String(numero).padStart(2, '0');

function carimboData(data = new Date()) {
  return [
    data.getFullYear(),
    dois(data.getMonth() + 1),
    dois(data.getDate()),
  ].join('-') + '_' + [
    dois(data.getHours()),
    dois(data.getMinutes()),
    dois(data.getSeconds()),
    String(data.getMilliseconds()).padStart(3, '0'),
  ].join('-');
}

function nomeValido(arquivo) {
  if (typeof arquivo !== 'string') return false;
  return new RegExp(`^(${PREFIXOS.join('|')})-\\d{4}-\\d{2}-\\d{2}_\\d{2}-\\d{2}-\\d{2}-\\d{3}\\.db$`).test(arquivo);
}

function listarBackups() {
  garantirPasta();
  return fs.readdirSync(BACKUP_DIR)
    .filter(nomeValido)
    .map(arquivo => {
      const info = fs.statSync(path.join(BACKUP_DIR, arquivo));
      return { arquivo, tamanho: info.size, criadoEm: info.mtime.toISOString() };
    })
    .sort((a, b) => new Date(b.criadoEm).getTime() - new Date(a.criadoEm).getTime());
}

function podar(preservar) {
  const lista = listarBackups().filter(item => item.arquivo !== preservar);
  for (const item of lista.slice(MAX_BACKUPS)) {
    try {
      fs.unlinkSync(path.join(BACKUP_DIR, item.arquivo));
    } catch {
      // Se não conseguir apagar, tenta na próxima rodada.
    }
  }
}

function criarBackup(prefixo = 'pdv', preservar = '') {
  if (!PREFIXOS.includes(prefixo)) {
    throw new Error('Tipo de backup inválido.');
  }

  garantirPasta();
  const arquivo = `${prefixo}-${carimboData()}.db`;
  const destino = path.join(BACKUP_DIR, arquivo);

  if (fs.existsSync(destino)) {
    throw new Error('Já existe um backup neste instante. Tente novamente em alguns segundos.');
  }

  // VACUUM INTO gera uma cópia compacta e consistente, incluindo dados do WAL.
  const caminhoSql = destino.replace(/'/g, "''");
  try {
    db.exec(`VACUUM INTO '${caminhoSql}'`);
  } catch (erro) {
    try {
      fs.unlinkSync(destino);
    } catch {
      // Ignora arquivo parcial.
    }
    throw erro;
  }

  const info = fs.statSync(destino);
  if (!info.size) {
    try { fs.unlinkSync(destino); } catch {}
    throw new Error('O backup foi criado vazio. Tente novamente.');
  }

  podar(preservar);
  return { arquivo, tamanho: info.size, criadoEm: info.mtime.toISOString() };
}

function caminhoBackup(arquivo) {
  if (!nomeValido(arquivo)) {
    throw new Error('Nome de backup inválido.');
  }
  const base = path.basename(arquivo);
  const caminho = path.join(BACKUP_DIR, base);
  if (!caminho.startsWith(BACKUP_DIR + path.sep) || !fs.existsSync(caminho)) {
    throw new Error('Backup não encontrado.');
  }
  return caminho;
}

function restaurarBackup(arquivo) {
  const caminho = caminhoBackup(arquivo);
  const caminhoSql = caminho.replace(/'/g, "''");
  const alias = 'backup_restore';
  let anexado = false;

  try {
    db.exec(`DETACH DATABASE ${alias}`);
  } catch {
    // Nenhum backup anexado anteriormente.
  }

  db.exec('PRAGMA foreign_keys = OFF');
  try {
    db.exec(`ATTACH DATABASE '${caminhoSql}' AS ${alias}`);
    anexado = true;

    const existentes = new Set(
      db.prepare(`SELECT name FROM ${alias}.sqlite_master WHERE type = 'table'`).all().map(linha => linha.name)
    );

    for (const tabela of TABELAS) {
      if (!existentes.has(tabela)) {
        throw new Error('Este arquivo não parece ser um backup do PDV Fácil.');
      }
      const colunasAtuais = db.prepare(`PRAGMA main.table_info(${tabela})`).all().map(coluna => coluna.name).join(',');
      const colunasBackup = db.prepare(`PRAGMA ${alias}.table_info(${tabela})`).all().map(coluna => coluna.name).join(',');
      if (colunasAtuais !== colunasBackup) {
        throw new Error(`O backup foi feito em uma versão diferente do sistema (tabela ${tabela}).`);
      }
    }

    db.exec('BEGIN');
    for (const tabela of [...TABELAS].reverse()) {
      db.exec(`DELETE FROM ${tabela}`);
    }
    for (const tabela of TABELAS) {
      db.exec(`INSERT INTO ${tabela} SELECT * FROM ${alias}.${tabela}`);
    }
    db.exec('COMMIT');

    db.exec(`DETACH DATABASE ${alias}`);
    anexado = false;

    const problemas = db.prepare('PRAGMA foreign_key_check').all();
    if (problemas.length) {
      console.warn(`[BACKUP] Restauração concluída com ${problemas.length} aviso(s) de integridade.`);
    }

    return { ok: true };
  } catch (erro) {
    try { db.exec('ROLLBACK'); } catch {}
    if (anexado) {
      try { db.exec(`DETACH DATABASE ${alias}`); } catch {}
    }
    throw erro;
  } finally {
    try { db.exec('PRAGMA foreign_keys = ON'); } catch {}
  }
}

function iniciarBackupsAutomaticos() {
  const rodar = () => {
    try {
      garantirPasta();
      const ultimo = listarBackups()[0];
      if (ultimo && Date.now() - new Date(ultimo.criadoEm).getTime() < INTERVALO_MS) {
        return;
      }
      const backup = criarBackup('pdv');
      console.log(`[BACKUP] ${backup.arquivo} criado (${backup.tamanho} bytes).`);
    } catch (erro) {
      console.error('[BACKUP] Não foi possível criar o backup automático:', erro.message);
    }
  };

  rodar();
  const timer = setInterval(rodar, INTERVALO_MS);
  if (timer.unref) timer.unref();
}

module.exports = {
  BACKUP_DIR,
  criarBackup,
  listarBackups,
  restaurarBackup,
  caminhoBackup,
  iniciarBackupsAutomaticos,
};
