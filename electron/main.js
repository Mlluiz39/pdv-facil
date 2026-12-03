'use strict';

const { app, BrowserWindow, ipcMain, dialog, shell, Menu } = require('electron');
const path = require('node:path');
const { APP_NAME, APP_VERSION, BUILD_TARGET } = require('./constants');

/**
 * Processo principal do Electron: janela, servidor local embutido e atalhos.
 */

app.setName(APP_NAME);
if (process.platform === 'win32') {
  app.setAppUserModelId('br.com.mlluiz.pdvreactnode');
}

/**
 * Pasta de dados (banco SQLite e backups automáticos).
 *
 * - Modo portátil: ao lado do executável, em `data/`.
 * - Instalado: em `%APPDATA%/PDV Fácil/data` (gravável sem administrador).
 * - Desenvolvimento (`npm start`): na raiz do projeto, em `data/`.
 */
function resolveDataDir() {
  if (process.env.PDV_DATA_DIR) return path.resolve(process.env.PDV_DATA_DIR);
  if (process.env.DATA_DIR) return path.resolve(process.env.DATA_DIR);
  if (process.env.PORTABLE_EXECUTABLE_DIR) {
    return path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'data');
  }
  if (!app.isPackaged) return path.join(app.getAppPath(), 'data');
  return path.join(app.getPath('userData'), 'data');
}

const DATA_DIR = resolveDataDir();
process.env.DATA_DIR = DATA_DIR;

const { startServer } = require('../server/index');

/** @type {{ server: import('node:http').Server, port: number, close: () => Promise<void> } | null} */
let serverHandle = null;
/** @type {BrowserWindow | null} */
let mainWindow = null;
let quitting = false;

function registerIpc() {
  ipcMain.handle('pdv:app-info', async () => ({
    ok: true,
    data: {
      name: APP_NAME,
      version: APP_VERSION,
      target: BUILD_TARGET,
      dataDir: DATA_DIR,
      dbPath: path.join(DATA_DIR, 'pdv.db'),
      isPackaged: app.isPackaged,
      platform: process.platform,
      electron: process.versions.electron,
      node: process.versions.node,
    },
  }));

  ipcMain.handle('pdv:open-data-folder', async () => {
    await shell.openPath(DATA_DIR);
    return { ok: true, path: DATA_DIR };
  });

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
        { label: 'Vender (F2)', accelerator: 'F2', click: () => navigate('vender') },
        { label: 'Caixa (F3)', accelerator: 'F3', click: () => navigate('caixa') },
        { label: 'Vendas (F5)', accelerator: 'F5', click: () => navigate('vendas') },
        { type: 'separator' },
        { label: 'Resumo (F1)', accelerator: 'F1', click: () => navigate('resumo') },
      ],
    },
    {
      label: 'Cadastros',
      submenu: [
        { label: 'Produtos (F6)', accelerator: 'F6', click: () => navigate('produtos') },
        { label: 'Clientes (F7)', accelerator: 'F7', click: () => navigate('clientes') },
      ],
    },
    {
      label: 'Gestão',
      submenu: [
        { label: 'Relatórios (F8)', accelerator: 'F8', click: () => navigate('relatorios') },
        { label: 'Fluxo de Caixa', click: () => navigate('fluxo') },
        { label: 'Backup (F9)', accelerator: 'F9', click: () => navigate('backup') },
        { label: 'Usuários (F10)', accelerator: 'F10', click: () => navigate('usuarios') },
      ],
    },
    {
      label: 'Sistema',
      submenu: [
        { label: 'Recarregar', accelerator: 'CmdOrCtrl+R', role: 'reload' },
        { label: 'Ferramentas de desenvolvedor', accelerator: 'CmdOrCtrl+Shift+I', role: 'toggleDevTools' },
        { type: 'separator' },
        { label: 'Abrir pasta de dados', click: () => shell.openPath(DATA_DIR) },
        { label: 'Tela cheia', accelerator: 'F11', role: 'togglefullscreen' },
        { label: 'Imprimir', accelerator: 'CmdOrCtrl+P', click: () => mainWindow?.webContents.send('pdv:print') },
        { type: 'separator' },
        { label: 'Sair', accelerator: 'Alt+F4', role: 'quit' },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  const baseUrl = `http://127.0.0.1:${serverHandle.port}`;

  mainWindow = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 1120,
    minHeight: 720,
    show: false,
    backgroundColor: '#f7f2ea',
    title: `${APP_NAME} — Ponto de Venda Offline`,
    autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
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

  mainWindow.loadURL(`${baseUrl}/`);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url) && !url.startsWith(baseUrl)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(baseUrl)) {
      event.preventDefault();
      if (/^https?:/i.test(url)) shell.openExternal(url);
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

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

  app.whenReady().then(async () => {
    try {
      serverHandle = await startServer({ port: 0, host: '127.0.0.1', quiet: true });
    } catch (error) {
      dialog.showErrorBox(
        'Não foi possível iniciar o PDV',
        `O banco de dados ou servidor local não pôde ser iniciado.\n\nPasta de dados: ${DATA_DIR}\n\nDetalhe: ${error.message}`,
      );
      app.quit();
      return;
    }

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

  app.on('before-quit', async (event) => {
    if (quitting) return;
    quitting = true;
    event.preventDefault();
    try {
      if (serverHandle) await serverHandle.close();
    } catch {
      /* fecha melhor esforço */
    }
    app.exit(0);
  });
}

process.on('uncaughtException', (error) => {
  console.error('[PDV] erro não tratado:', error);
  dialog.showErrorBox('Erro inesperado', String(error && error.stack ? error.stack : error));
});

module.exports = { resolveDataDir, DATA_DIR };
