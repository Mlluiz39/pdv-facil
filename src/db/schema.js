'use strict';

/**
 * Esquema do banco local (SQLite).
 *
 * Regras de modelagem:
 * - Valores monetários são INTEGER em centavos.
 * - Quantidades são REAL para permitir venda por peso.
 * - Vendas guardam cópia do nome/preço do produto (histórico é imutável,
 *   mesmo que o cadastro mude depois).
 * - Toda alteração de estoque passa por stock_movements (auditoria).
 */

const MIGRATIONS = [
  {
    version: 1,
    name: 'estrutura-inicial',
    sql: `
      CREATE TABLE users (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        name          TEXT    NOT NULL,
        username      TEXT    NOT NULL COLLATE NOCASE UNIQUE,
        password_hash TEXT    NOT NULL,
        role          TEXT    NOT NULL CHECK (role IN ('admin', 'operador')),
        active        INTEGER NOT NULL DEFAULT 1,
        last_login_at TEXT,
        created_at    TEXT    NOT NULL,
        updated_at    TEXT    NOT NULL
      );

      CREATE TABLE settings (
        key        TEXT PRIMARY KEY,
        value      TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE customers (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        name       TEXT    NOT NULL,
        document   TEXT,
        phone      TEXT,
        email      TEXT,
        address    TEXT,
        notes      TEXT,
        active     INTEGER NOT NULL DEFAULT 1,
        created_at TEXT    NOT NULL,
        updated_at TEXT    NOT NULL
      );

      CREATE TABLE categories (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        name       TEXT    NOT NULL COLLATE NOCASE UNIQUE,
        color      TEXT,
        created_at TEXT    NOT NULL
      );

      CREATE TABLE products (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        name        TEXT    NOT NULL,
        barcode     TEXT    UNIQUE,
        category_id INTEGER REFERENCES categories (id) ON DELETE SET NULL,
        unit        TEXT    NOT NULL DEFAULT 'UN',
        price       INTEGER NOT NULL CHECK (price >= 0),
        cost        INTEGER NOT NULL DEFAULT 0 CHECK (cost >= 0),
        stock       REAL    NOT NULL DEFAULT 0,
        min_stock   REAL    NOT NULL DEFAULT 0,
        active      INTEGER NOT NULL DEFAULT 1,
        created_at  TEXT    NOT NULL,
        updated_at  TEXT    NOT NULL
      );
      CREATE INDEX idx_products_name ON products (name);
      CREATE INDEX idx_products_category ON products (category_id);
      CREATE INDEX idx_products_active ON products (active);

      CREATE TABLE stock_movements (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id    INTEGER NOT NULL REFERENCES products (id) ON DELETE CASCADE,
        type          TEXT    NOT NULL CHECK (type IN ('entrada', 'saida', 'ajuste', 'venda', 'cancelamento', 'inventario')),
        quantity      REAL    NOT NULL,
        balance_after REAL    NOT NULL,
        reason        TEXT,
        user_id       INTEGER REFERENCES users (id),
        sale_id       INTEGER,
        created_at    TEXT    NOT NULL
      );
      CREATE INDEX idx_stock_product ON stock_movements (product_id, created_at);

      CREATE TABLE cash_sessions (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        opening_amount  INTEGER NOT NULL CHECK (opening_amount >= 0),
        opened_by       INTEGER NOT NULL REFERENCES users (id),
        opened_at       TEXT    NOT NULL,
        closed_by       INTEGER REFERENCES users (id),
        closed_at       TEXT,
        counted_amount  INTEGER,
        expected_amount INTEGER,
        difference      INTEGER,
        notes           TEXT,
        status          TEXT    NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed'))
      );
      CREATE INDEX idx_cash_status ON cash_sessions (status, opened_at);

      CREATE TABLE sales (
        id             INTEGER PRIMARY KEY AUTOINCREMENT,
        number         TEXT    NOT NULL UNIQUE,
        session_id     INTEGER REFERENCES cash_sessions (id),
        customer_id    INTEGER REFERENCES customers (id) ON DELETE SET NULL,
        user_id        INTEGER NOT NULL REFERENCES users (id),
        subtotal       INTEGER NOT NULL,
        discount       INTEGER NOT NULL DEFAULT 0,
        total          INTEGER NOT NULL,
        payment_method TEXT    NOT NULL,
        amount_paid    INTEGER NOT NULL,
        change_amount  INTEGER NOT NULL DEFAULT 0,
        status         TEXT    NOT NULL DEFAULT 'concluida' CHECK (status IN ('concluida', 'cancelada')),
        canceled_by    INTEGER REFERENCES users (id),
        canceled_at    TEXT,
        cancel_reason  TEXT,
        note           TEXT,
        created_at     TEXT    NOT NULL
      );
      CREATE INDEX idx_sales_created ON sales (created_at);
      CREATE INDEX idx_sales_session ON sales (session_id);

      CREATE TABLE sale_items (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        sale_id      INTEGER NOT NULL REFERENCES sales (id) ON DELETE CASCADE,
        product_id   INTEGER REFERENCES products (id) ON DELETE SET NULL,
        product_name TEXT    NOT NULL,
        barcode      TEXT,
        unit         TEXT    NOT NULL DEFAULT 'UN',
        quantity     REAL    NOT NULL,
        unit_price   INTEGER NOT NULL,
        unit_cost    INTEGER NOT NULL DEFAULT 0,
        discount     INTEGER NOT NULL DEFAULT 0,
        total        INTEGER NOT NULL
      );
      CREATE INDEX idx_sale_items_sale ON sale_items (sale_id);
      CREATE INDEX idx_sale_items_product ON sale_items (product_id);

      CREATE TABLE cash_movements (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id  INTEGER NOT NULL REFERENCES cash_sessions (id) ON DELETE CASCADE,
        type        TEXT    NOT NULL CHECK (type IN ('abertura', 'venda', 'sangria', 'suprimento', 'cancelamento')),
        amount      INTEGER NOT NULL,
        description TEXT,
        user_id     INTEGER REFERENCES users (id),
        sale_id     INTEGER REFERENCES sales (id) ON DELETE SET NULL,
        created_at  TEXT    NOT NULL
      );
      CREATE INDEX idx_cash_movements_session ON cash_movements (session_id, created_at);

      CREATE TABLE audit_log (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        entity     TEXT    NOT NULL,
        entity_id  INTEGER,
        action     TEXT    NOT NULL,
        details    TEXT,
        user_id    INTEGER REFERENCES users (id),
        created_at TEXT    NOT NULL
      );
      CREATE INDEX idx_audit_entity ON audit_log (entity, entity_id);
    `,
  },
];

const SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version;

module.exports = { MIGRATIONS, SCHEMA_VERSION };
