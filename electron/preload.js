'use strict';

const { contextBridge, ipcRenderer } = require('electron');

/**
 * Ponte segura entre a interface React e o processo principal Electron.
 *
 * O renderer não tem acesso direto a Node.js nem ao sistema de arquivos.
 */
function safe(promise) {
  return promise.catch((error) => ({
    ok: false,
    error: error && error.message ? error.message : 'Falha de comunicação com o sistema.',
  }));
}

const api = {
  /** Informações do aplicativo e pasta de dados. */
  appInfo: () => safe(ipcRenderer.invoke('pdv:app-info')),
  /** Abre a pasta de dados (banco SQLite e backups) no Explorer. */
  openDataFolder: () => safe(ipcRenderer.invoke('pdv:open-data-folder')),
  /** Controles de janela do Windows. */
  window: (action) => safe(ipcRenderer.invoke('pdv:window', action)),
  /** Atalho de impressão (Ctrl+P) disparado pelo menu do aplicativo. */
  onPrint: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('pdv:print', listener);
    return () => ipcRenderer.removeListener('pdv:print', listener);
  },
  /** Atalhos de navegação vindos do menu do aplicativo. */
  onNavigate: (callback) => {
    const listener = (_event, route) => callback(route);
    ipcRenderer.on('pdv:navigate', listener);
    return () => ipcRenderer.removeListener('pdv:navigate', listener);
  },
  /** Identificação do ambiente. */
  versions: {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
  },
};

contextBridge.exposeInMainWorld('pdv', api);
