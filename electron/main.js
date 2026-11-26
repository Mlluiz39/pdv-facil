'use strict';

const { app, BrowserWindow, ipcMain, dialog, shell, Menu, protocol, net } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');

const { openDatabase } = require('../src/db');
const { createApi } = require('../src/services/api');
const { toWireError } = require('../src/util/errors');
const { formatMoney } = require('../src/util/money');
const { formatDateTime, now, today } = require('../src/util/datetime');
const { APP_NAME, APP_VERSION, BUILD_TARGET } = require('./constants');

/**
 * Processo principal: janela, banco local e ponte IPC.
 *
 * O banco SQLite e a sessão do usuário vivem SOMENTE aqui. O renderer nunca
 * toca no sistema de arquivos nem no banco: ele chama métodos por IPC.
 */

app.setName(APP_NAME);
// Agrupa a janela corretamente na barra de tarefas do Windows.
if (process.platform === 'win32') app.setAppUserModelId('br.com.mlluiz.pdvoffline');

// A interface é servida por um esquema próprio (app://pdv/), o que permite
// ES modules, CSP restritiva e caminhos relativos previsíveis — sem servidor HTTP.
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
  },
]);

const UI_ROOT = path.join(__dirname, '..', 'ui');

/** @type {import('../src/db').Database|null} */
let database = null;
/** @type {import('../src/services/api').createApi|null} */
let api = null;
/** @type {BrowserWindow|null} */
let mainWindow = null;
let quitting = false;

/**
 * Pasta de dados (banco, backups).
 *
 * - Modo portátil (PDV portátil): ao lado do executável, em `data/`.
 * - Instalado: em `%APPDATA%/PDV Offline/data` (gravável sem administrador).
 * - Desenvolvimento (`npm start`): na raiz do projeto, em `data/`.
 */
function resolveDataDir() {
  if (process.env.PDV_DATA_DIR) return path.resolve(process.env.PDV_DATA_DIR);
  if (process.env.PORTABLE_EXECUTABLE_DIR) return path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'data');
  if (!app.isPackaged) return path.join(app.getAppPath(), 'data');
  return path.join(app.getPath('userData'), 'data');
}

const DATA_DIR = resolveDataDir();
const DB_FILE = path.join(DATA_DIR, 'pdv.db');

function initDatabase() {
  database = openDatabase(DB_FILE, { seedDemo: true });
  return database;
}

// ------------------------------------------------------------------ helpers

function fileSizeLabel(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(2)} MB`;
}

function csvEscape(value) {
  const text = value === null || value === undefined ? '' : String(value);
  return /[";\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function toCsv(columns, rows) {
  const header = columns.map((column) => csvEscape(column.label)).join(';');
  const body = rows.map((row) => columns.map((column) => csvEscape(column.value(row))).join(';'));
  return `\uFEFF${[header, ...body].join('\r\n')}`;
}

async function saveFile({ defaultName, filters, content, encoding = 'utf8' }) {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Salvar arquivo',
    defaultPath: path.join(DATA_DIR, defaultName),
    filters,
  });
  if (result.canceled || !result.filePath) return { ok: false, canceled: true };
  fs.mkdirSync(path.dirname(result.filePath), { recursive: true });
  fs.writeFileSync(result.filePath, content, encoding);
  return { ok: true, path: result.filePath };
}

// --------------------------------------------------------------------- hooks

const hooks = {
  appInfo() {
    return {
      name: APP_NAME,
      version: APP_VERSION,
      dataDir: DATA_DIR,
      dbPath: DB_FILE,
      isPackaged: app.isPackaged,
      target: BUILD_TARGET,
      platform: process.platform,
      electron: process.versions.electron,
      node: process.versions.node,
      startedAt: now(),
      today: today(),
    };
  },

  databaseInfo() {
    const sizeBytes = database ? database.sizeBytes() : 0;
    const walPath = `${DB_FILE}-wal`;
    let walBytes = 0;
    try {
      walBytes = fs.statSync(walPath).size;
    } catch {
      walBytes = 0;
    }
    return {
      path: DB_FILE,
      dataDir: DATA_DIR,
      sizeBytes,
      sizeLabel: fileSizeLabel(sizeBytes),
      walBytes,
      walLabel: fileSizeLabel(walBytes),
      schemaVersion: database ? database.currentVersion() : 0,
      counts: database
        ? {
            products: Number(database.value('SELECT COUNT(*) FROM products') || 0),
            customers: Number(database.value('SELECT COUNT(*) FROM customers') || 0),
            sales: Number(database.value('SELECT COUNT(*) FROM sales') || 0),
            users: Number(database.value('SELECT COUNT(*) FROM users') || 0),
          }
        : null,
    };
  },

  async exportCsv(db, params) {
    const type = params.type || 'sales';
    const stamp = now().replace(/[: ]/g, '-');

    if (type === 'sales') {
      const { report } = require('../src/services/reports');
      const data = report(db, { from: params.from, to: params.to });
      const rows = db.all(
        `SELECT s.number, s.created_at, s.status, s.payment_method, s.subtotal, s.discount, s.total,
                u.name AS user_name, c.name AS customer_name,
                (SELECT COUNT(*) FROM sale_items i WHERE i.sale_id = s.id) AS items
           FROM sales s
           LEFT JOIN users u ON u.id = s.user_id
           LEFT JOIN customers c ON c.id = s.customer_id
          WHERE s.created_at BETWEEN ? AND ?
          ORDER BY s.created_at ASC`,
        `${data.period.from} 00:00:00`,
        `${data.period.to} 23:59:59`,
      );
      const content = toCsv(
        [
          { label: 'Venda', value: (row) => row.number },
          { label: 'Data', value: (row) => formatDateTime(row.created_at) },
          { label: 'Situação', value: (row) => (row.status === 'cancelada' ? 'Cancelada' : 'Concluída') },
          { label: 'Pagamento', value: (row) => row.payment_method },
          { label: 'Itens', value: (row) => row.items },
          { label: 'Subtotal', value: (row) => (row.subtotal / 100).toFixed(2).replace('.', ',') },
          { label: 'Desconto', value: (row) => (row.discount / 100).toFixed(2).replace('.', ',') },
          { label: 'Total', value: (row) => (row.total / 100).toFixed(2).replace('.', ',') },
          { label: 'Operador', value: (row) => row.user_name || '' },
          { label: 'Cliente', value: (row) => row.customer_name || 'Consumidor final' },
        ],
        rows,
      );
      return saveFile({
        defaultName: `vendas-${data.period.from}-a-${data.period.to}.csv`,
        filters: [{ name: 'Planilha CSV', extensions: ['csv'] }],
        content,
      });
    }

    if (type === 'products') {
      const rows = db.all(
        `SELECT p.name, p.barcode, p.unit, p.price, p.cost, p.stock, p.min_stock, p.active, c.name AS category
           FROM products p LEFT JOIN categories c ON c.id = p.category_id
          ORDER BY p.name COLLATE NOCASE`,
      );
      const content = toCsv(
        [
          { label: 'Produto', value: (row) => row.name },
          { label: 'Código de barras', value: (row) => row.barcode || '' },
          { label: 'Categoria', value: (row) => row.category || '' },
          { label: 'Unidade', value: (row) => row.unit },
          { label: 'Preço', value: (row) => (row.price / 100).toFixed(2).replace('.', ',') },
          { label: 'Custo', value: (row) => (row.cost / 100).toFixed(2).replace('.', ',') },
          { label: 'Estoque', value: (row) => String(row.stock).replace('.', ',') },
          { label: 'Estoque mínimo', value: (row) => String(row.min_stock).replace('.', ',') },
          { label: 'Ativo', value: (row) => (row.active ? 'Sim' : 'Não') },
        ],
        rows,
      );
      return saveFile({
        defaultName: `produtos-${stamp}.csv`,
        filters: [{ name: 'Planilha CSV', extensions: ['csv'] }],
        content,
      });
    }

    if (type === 'cash') {
      const rows = db.all(
        `SELECT cs.*, u.name AS opened_by_name, cb.name AS closed_by_name
           FROM cash_sessions cs
           LEFT JOIN users u ON u.id = cs.opened_by
           LEFT JOIN users cb ON cb.id = cs.closed_by
          ORDER BY cs.opened_at DESC LIMIT 200`,
      );
      const content = toCsv(
        [
          { label: 'Caixa', value: (row) => row.id },
          { label: 'Abertura', value: (row) => formatDateTime(row.opened_at) },
          { label: 'Aberto por', value: (row) => row.opened_by_name || '' },
          { label: 'Fundo de troco', value: (row) => (row.opening_amount / 100).toFixed(2).replace('.', ',') },
          { label: 'Fechamento', value: (row) => (row.closed_at ? formatDateTime(row.closed_at) : '') },
          { label: 'Esperado', value: (row) => ((row.expected_amount || 0) / 100).toFixed(2).replace('.', ',') },
          { label: 'Contado', value: (row) => ((row.counted_amount || 0) / 100).toFixed(2).replace('.', ',') },
          { label: 'Diferença', value: (row) => ((row.difference || 0) / 100).toFixed(2).replace('.', ',') },
          { label: 'Situação', value: (row) => (row.status === 'open' ? 'Aberto' : 'Fechado') },
        ],
        rows,
      );
      return saveFile({
        defaultName: `caixas-${stamp}.csv`,
        filters: [{ name: 'Planilha CSV', extensions: ['csv'] }],
        content,
      });
    }

    return { ok: false, error: 'Tipo de exportação não suportado.' };
  },

  async backup(db) {
    const stamp = now().replace(/[: ]/g, '-');
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Salvar cópia de segurança do banco',
      defaultPath: path.join(DATA_DIR, `backup-pdv-${stamp}.db`),
      filters: [{ name: 'Banco SQLite', extensions: ['db'] }],
    });
    if (result.canceled || !result.filePath) return { ok: false, canceled: true };
    const target = result.filePath;
    if (fs.existsSync(target)) fs.unlinkSync(target);
    db.backupTo(target);
    return { ok: true, path: target, sizeLabel: fileSizeLabel(fs.statSync(target).size) };
  },

  resetData(db, params, user) {
    if (String(params.confirm || '').trim().toUpperCase() !== 'APAGAR') {
      return { ok: false, error: 'Digite APAGAR para confirmar a limpeza dos dados.' };
    }
    const backupPath = path.join(DATA_DIR, `backup-antes-limpeza-${now().replace(/[: ]/g, '-')}.db`);
    try {
      db.backupTo(backupPath);
    } catch {
      /* backup é conveniência: não impede a limpeza */
    }
    db.resetData({ keepUsers: false });
    api.logout();
    return { ok: true, backupPath, message: 'Dados apagados. O sistema foi restaurado com o catálogo de exemplo.' };
  },

  openDataFolder() {
    shell.openPath(DATA_DIR);
    return { ok: true, path: DATA_DIR };
  },
};

// ---------------------------------------------------------------------- IPC

function registerIpc() {
  ipcMain.handle('pdv:call', async (_event, method, params) => api.call(method, params));
  ipcMain.handle('pdv:login', async (_event, credentials) => api.login(credentials));
  ipcMain.handle('pdv:logout', async () => api.logout());
  ipcMain.handle('pdv:session', async () => ({ ok: true, data: { user: api.getSession() } }));
  ipcMain.handle('pdv:window', async (_event, action) => {
    if (!mainWindow) return { ok: true };
    if (action === 'minimize') mainWindow.minimize();
    if (action === 'maximize') {
      if (mainWindow.isMaximized()) mainWindow.unmaximize();
      else mainWindow.maximize();
    }
    if (action === 'close') mainWindow.close();
    if (action === 'fullscreen') mainWindow.setFullScreen(!mainWindow.isFullScreen());
    return { ok: true, maximized: mainWindow.isMaximized() };
  });
}

/** Envia navegação para o renderer (atalhos do menu). */
function navigate(route) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('pdv:navigate', route);
  }
}

function buildMenu() {
  const template = [
    {
      label: 'Operação',
      submenu: [
        { label: 'Venda (F2)', accelerator: 'F2', click: () => navigate('sale') },
        { label: 'Caixa (F3)', accelerator: 'F3', click: () => navigate('cash') },
        { label: 'Histórico (F5)', accelerator: 'F5', click: () => navigate('history') },
        { type: 'separator' },
        { label: 'Painel (F1)', accelerator: 'F1', click: () => navigate('dashboard') },
      ],
    },
    {
      label: 'Cadastros',
      submenu: [
        { label: 'Produtos (F6)', accelerator: 'F6', click: () => navigate('products') },
        { label: 'Clientes (F7)', accelerator: 'F7', click: () => navigate('customers') },
      ],
    },
    {
      label: 'Gestão',
      submenu: [
        { label: 'Relatórios (F8)', accelerator: 'F8', click: () => navigate('reports') },
        { label: 'Configurações (F9)', accelerator: 'F9', click: () => navigate('settings') },
        { label: 'Usuários (F10)', click: () => navigate('users') },
      ],
    },
    {
      label: 'Sistema',
      submenu: [
        { label: 'Recarregar', accelerator: 'CmdOrCtrl+R', role: 'reload' },
        { label: 'Ferramentas de desenvolvedor', accelerator: 'CmdOrCtrl+Shift+I', role: 'toggleDevTools' },
        { type: 'separator' },
        { label: 'Tela cheia', accelerator: 'F11', role: 'togglefullscreen' },
        { label: 'Imprimir', accelerator: 'CmdOrCtrl+P', click: () => mainWindow?.webContents.send('pdv:print') },
        { type: 'separator' },
        { label: 'Sair', accelerator: 'Alt+F4', role: 'quit' },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// -------------------------------------------------------- protocolo app://

/** Serve a pasta `ui/` como origem `app://pdv` (sem acesso fora dela). */
function registerProtocol() {
  protocol.handle('app', async (request) => {
    try {
      const url = new URL(request.url);
      let pathname = decodeURIComponent(url.pathname);
      if (pathname === '/' || pathname === '') pathname = '/index.html';
      const resolved = path.resolve(UI_ROOT, `.${pathname}`);
      if (!resolved.startsWith(UI_ROOT)) {
        return new Response('Acesso negado', { status: 403, headers: { 'content-type': 'text/plain' } });
      }
      return await net.fetch(pathToFileURL(resolved).toString());
    } catch (error) {
      return new Response(`Recurso não encontrado: ${error.message}`, {
        status: 404,
        headers: { 'content-type': 'text/plain; charset=utf-8' },
      });
    }
  });
}

// ------------------------------------------------------------------- janela

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 1120,
    minHeight: 720,
    show: false,
    backgroundColor: '#f7f2ea',
    title: `${APP_NAME} — ${database ? database.value("SELECT value FROM settings WHERE key='store_name'") || 'PDV' : 'PDV'}`,
    autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'ui', 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      devTools: !app.isPackaged || process.argv.includes('--dev'),
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.loadURL('app://pdv/index.html');

  // Segurança: nenhum conteúdo remoto é carregado e links externos abrem no
  // navegador padrão (o PDV funciona 100% offline).
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('app://pdv/')) {
      event.preventDefault();
      if (/^https?:/i.test(url)) shell.openExternal(url);
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  if (!app.isPackaged) {
    mainWindow.webContents.on('before-input-event', (event, input) => {
      if (input.control && input.key.toLowerCase() === 'r') {
        mainWindow.webContents.reload();
        event.preventDefault();
      }
    });
  }
}

// ------------------------------------------------------------- ciclo de vida

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    try {
      initDatabase();
      api = createApi({ db: database, hooks });
    } catch (error) {
      dialog.showErrorBox(
        'Não foi possível iniciar o PDV',
        `O banco de dados local não pôde ser aberto.\n\nArquivo: ${DB_FILE}\n\nDetalhe: ${error.message}`,
      );
      app.quit();
      return;
    }
    registerProtocol();
    registerIpc();
    buildMenu();
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    app.quit();
  });

  app.on('before-quit', (event) => {
    if (quitting) return;
    quitting = true;
    try {
      if (database) database.close();
    } catch {
      /* fecha melhor esforço */
    }
    event.preventDefault();
    app.exit(0);
  });
}

process.on('uncaughtException', (error) => {
  console.error('[PDV] erro não tratado:', error);
  dialog.showErrorBox('Erro inesperado', String(error && error.stack ? error.stack : error));
});

module.exports = { resolveDataDir, DB_FILE, DATA_DIR };
