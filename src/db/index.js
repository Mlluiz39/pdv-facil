'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const { MIGRATIONS, SCHEMA_VERSION } = require('./schema');
const { hashPassword } = require('../util/password');
const { now } = require('../util/datetime');
const { AppError } = require('../util/errors');
const { demoCategories, demoProducts, demoCustomers } = require('./seed-data');

/**
 * Conexão com o banco local do PDV.
 *
 * O arquivo fica em `<raiz>/data/pdv.db`. A conexão é única por processo
 * (o processo principal do Electron é o único que acessa o banco).
 */

/** Valores padrão de configuração da loja/PDV. */
const DEFAULT_SETTINGS = {
  store_name: 'Mercadinho Bom Preço',
  store_document: '',
  store_address: '',
  store_phone: '',
  store_slogan: 'Vendas, caixa e gestão em um só lugar',
  receipt_footer: 'Obrigado pela preferência! Este comprovante não é documento fiscal.',
  low_stock_alert: '1',
  allow_negative_stock: '0',
  cash_required_for_sale: '1',
  operator_can_discount: '1',
  max_discount_percent: '100',
  auto_print_receipt: '0',
};

/** Linhas do node:sqlite têm protótipo nulo; o IPC espera objetos comuns. */
function plain(row) {
  return row ? { ...row } : row;
}

function plainAll(rows) {
  return (rows || []).map(plain);
}

const TABLES_WITH_DEMO_DATA = ['sale_items', 'sales', 'cash_movements', 'cash_sessions', 'stock_movements'];

class Database {
  /**
   * @param {string} file caminho absoluto do arquivo .db
   * @param {{seedDemo?: boolean}} [options]
   */
  constructor(file, options = {}) {
    this.file = file;
    this.seedDemo = options.seedDemo !== false;
    fs.mkdirSync(path.dirname(file), { recursive: true });

    this.db = new DatabaseSync(file);
    // WAL mantém leitura fluida enquanto o operador finaliza uma venda;
    // synchronous=FULL prioriza durabilidade (é um caixa: não pode perder venda).
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = FULL;
      PRAGMA foreign_keys = ON;
      PRAGMA busy_timeout = 5000;
      PRAGMA temp_store = MEMORY;
    `);

    this.migrate();
    this.seed();
  }

  // ---------------------------------------------------------------- helpers

  /** Executa uma instrução que não retorna linhas. */
  run(sql, ...params) {
    return this.db.prepare(sql).run(...params);
  }

  /** Retorna a primeira linha. */
  get(sql, ...params) {
    return plain(this.db.prepare(sql).get(...params));
  }

  /** Retorna todas as linhas. */
  all(sql, ...params) {
    return plainAll(this.db.prepare(sql).all(...params));
  }

  /** Retorna o primeiro valor da primeira linha. */
  value(sql, ...params) {
    const row = this.db.prepare(sql).get(...params);
    if (!row) return undefined;
    return Object.values(row)[0];
  }

  /** Executa SQL livre (DDL, PRAGMAs). */
  exec(sql) {
    this.db.exec(sql);
  }

  /**
   * Executa `fn` dentro de uma transação com rollback automático em erro.
   * Não aninha transações: chamadas internas devem usar `this.run` diretamente.
   * @template T
   * @param {() => T} fn
   * @returns {T}
   */
  transaction(fn) {
    if (this.inTransaction) return fn();
    this.db.exec('BEGIN IMMEDIATE');
    this.inTransaction = true;
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        /* rollback já aplicado pelo SQLite */
      }
      throw error;
    } finally {
      this.inTransaction = false;
    }
  }

  close() {
    try {
      this.db.close();
    } catch {
      /* já fechado */
    }
  }

  /** Tamanho do arquivo principal do banco, em bytes. */
  sizeBytes() {
    try {
      const stat = fs.statSync(this.file);
      return stat.size;
    } catch {
      return 0;
    }
  }

  /** Cópia consistente do banco para backup (VACUUM INTO). */
  backupTo(targetPath) {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    const escaped = String(targetPath).replace(/'/g, "''");
    this.db.exec(`VACUUM INTO '${escaped}'`);
    return targetPath;
  }

  // ------------------------------------------------------------- migrações

  currentVersion() {
    return Number(this.value('PRAGMA user_version') || 0);
  }

  migrate() {
    const current = this.currentVersion();
    if (current > SCHEMA_VERSION) {
      throw new AppError(
        'BANCO_MAIS_NOVO',
        `O banco de dados desta máquina (versão ${current}) foi criado por uma versão mais nova do PDV. Atualize o aplicativo.`,
      );
    }
    if (current === SCHEMA_VERSION) return;

    for (const migration of MIGRATIONS) {
      if (migration.version <= current) continue;
      this.transaction(() => {
        this.db.exec(migration.sql);
        this.db.exec(`PRAGMA user_version = ${migration.version}`);
      });
    }
  }

  // ----------------------------------------------------------------- seed

  /**
   * Primeira execução: usuários padrão, configurações e catálogo de exemplo.
   * Nunca sobrescreve dados existentes.
   */
  seed() {
    const createdAt = now();

    this.transaction(() => {
      for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
        this.run('INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, ?)', key, value, createdAt);
      }

      const usersCount = Number(this.value('SELECT COUNT(*) FROM users') || 0);
      if (usersCount === 0) {
        this.run(
          'INSERT INTO users (name, username, password_hash, role, active, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)',
          'Administrador',
          'admin',
          hashPassword('admin'),
          'admin',
          createdAt,
          createdAt,
        );
        this.run(
          'INSERT INTO users (name, username, password_hash, role, active, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)',
          'Operador de Caixa',
          'operador',
          hashPassword('1234'),
          'operador',
          createdAt,
          createdAt,
        );
      }

      if (!this.seedDemo) return;

      const seeded = this.get("SELECT value FROM settings WHERE key = 'demo_seeded'");
      if (seeded) return;

      const productsCount = Number(this.value('SELECT COUNT(*) FROM products') || 0);
      const categoriesCount = Number(this.value('SELECT COUNT(*) FROM categories') || 0);
      const customersCount = Number(this.value('SELECT COUNT(*) FROM customers') || 0);
      if (productsCount > 0 || categoriesCount > 0 || customersCount > 0) {
        this.run(
          "INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES ('demo_seeded', 'skipped', ?)",
          createdAt,
        );
        return;
      }

      const categoryIds = new Map();
      for (const category of demoCategories()) {
        const result = this.run(
          'INSERT INTO categories (name, color, created_at) VALUES (?, ?, ?)',
          category.name,
          category.color,
          createdAt,
        );
        categoryIds.set(category.name, result.lastInsertRowid);
      }

      for (const product of demoProducts()) {
        this.run(
          `INSERT INTO products (name, barcode, category_id, unit, price, cost, stock, min_stock, active, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
          product.name,
          product.barcode,
          categoryIds.get(product.category) || null,
          product.unit,
          product.priceCents,
          product.costCents,
          product.stock,
          product.minStock,
          createdAt,
          createdAt,
        );
      }

      for (const customer of demoCustomers()) {
        this.run(
          `INSERT INTO customers (name, document, phone, email, address, active, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
          customer.name,
          customer.document,
          customer.phone,
          customer.email,
          customer.address,
          createdAt,
          createdAt,
        );
      }

      this.run("INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES ('demo_seeded', 'yes', ?)", createdAt);
    });
  }

  /**
   * Apaga todos os dados operacionais e recria a base de demonstração.
   * Usado pela tela de configurações (ação destrutiva, exige confirmação).
   */
  resetData({ keepUsers = false } = {}) {
    this.transaction(() => {
      for (const table of TABLES_WITH_DEMO_DATA) this.run(`DELETE FROM ${table}`);
      this.run('DELETE FROM sale_items');
      this.run('DELETE FROM sales');
      this.run('DELETE FROM stock_movements');
      this.run('DELETE FROM products');
      this.run('DELETE FROM categories');
      this.run('DELETE FROM customers');
      this.run("DELETE FROM settings WHERE key = 'demo_seeded'");
      if (!keepUsers) {
        this.run('DELETE FROM users');
      }
      this.run('DELETE FROM audit_log');
      this.db.exec("DELETE FROM sqlite_sequence WHERE name IN ('sales','sale_items','cash_sessions','cash_movements','stock_movements','products','categories','customers','audit_log')");
    });
    this.seed();
  }
}

/**
 * Abre (ou cria) o banco do PDV.
 * @param {string} file caminho absoluto do arquivo
 * @param {{seedDemo?: boolean}} [options]
 * @returns {Database}
 */
function openDatabase(file, options = {}) {
  return new Database(file, options);
}

module.exports = { Database, openDatabase, DEFAULT_SETTINGS };
