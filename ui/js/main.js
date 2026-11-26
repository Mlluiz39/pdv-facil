import { app } from './app.js';
import { toastError } from './components/toast.js';

/** Ponto de entrada da interface. */

// Erros não tratados nunca deixam a tela em branco: são exibidos ao operador.
window.addEventListener('error', (event) => {
  console.error('[PDV] erro na interface:', event.error || event.message);
});

window.addEventListener('unhandledrejection', (event) => {
  console.error('[PDV] promessa rejeitada:', event.reason);
  if (event.reason && event.reason.name === 'ApiError') {
    toastError(event.reason);
  }
});

// Desativa o menu de contexto padrão do Chromium (é um app, não um site).
window.addEventListener('contextmenu', (event) => {
  const target = event.target;
  const isField = target instanceof HTMLElement && ['INPUT', 'TEXTAREA'].includes(target.tagName);
  if (!isField) event.preventDefault();
});

// Bloqueia arrastar arquivos para dentro da janela (evita navegar para fora do app).
for (const type of ['dragover', 'drop']) {
  window.addEventListener(type, (event) => event.preventDefault());
}

app.start().catch((error) => {
  console.error('[PDV] falha ao iniciar:', error);
  const root = document.getElementById('app');
  if (root) {
    root.innerHTML = '';
    const box = document.createElement('div');
    box.style.cssText =
      'display:grid;place-items:center;height:100vh;padding:32px;text-align:center;font-family:system-ui,sans-serif;color:#251a13';
    box.innerHTML = `<div><strong style="font-size:18px">Não foi possível iniciar a interface</strong>
      <p style="color:#6e6155;margin-top:8px">${String(error && error.message ? error.message : error)}</p></div>`;
    root.appendChild(box);
  }
});
