'use strict';

const { contextBridge, ipcRenderer } = require('electron');

/**
 * Ponte segura entre a interface e o processo principal.
 *
 * O renderer recebe apenas estas funções — não há acesso a Node, ao sistema
 * de arquivos ou ao banco de dados a partir da interface.
 */

/** Converte erro de transporte em resultado padrão da API. */
function safe(promise) {
  return promise.catch((error) => ({
    ok: false,
    error: { code: 'ERRO_IPC', message: error && error.message ? error.message : 'Falha de comunicação com o sistema.' },
  }));
}

const api = {
  /** Chama um método do backend (ex.: 'sales.create'). */
  call: (method, params = {}) => safe(ipcRenderer.invoke('pdv:call', method, params)),
  /** Autentica e cria a sessão no processo principal. */
  login: (credentials) => safe(ipcRenderer.invoke('pdv:login', credentials)),
  /** Encerra a sessão atual. */
  logout: () => safe(ipcRenderer.invoke('pdv:logout')),
  /** Usuário logado (ou null). */
  session: () => safe(ipcRenderer.invoke('pdv:session')),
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
  /** Identificação do ambiente (para telas de diagnóstico). */
  versions: {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
  },
};

contextBridge.exposeInMainWorld('pdv', api);
