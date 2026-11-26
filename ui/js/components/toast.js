import { h, mount } from '../dom.js';
import { icon } from '../icons.js';

/** Notificações flutuantes (canto inferior direito). */

let container = null;

function ensureContainer() {
  if (!container || !document.body.contains(container)) {
    container = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });
    document.body.appendChild(container);
  }
  return container;
}

const ICONS = { success: 'checkCircle', error: 'alert', info: 'info', warning: 'alert' };

/**
 * Exibe uma notificação.
 * @param {{type?: 'success'|'error'|'info'|'warning', title?: string, text?: string, timeout?: number}} options
 */
export function toast({ type = 'success', title = '', text = '', timeout = 4200 } = {}) {
  const host = ensureContainer();
  const node = h(
    'div',
    { class: `toast toast--${type}`, role: type === 'error' ? 'alert' : 'status' },
    h('div', { class: 'toast__icon' }, icon(ICONS[type] || 'info', { size: 18 })),
    h(
      'div',
      { class: 'grow' },
      title ? h('div', { class: 'toast__title' }, title) : null,
      text ? h('div', { class: 'toast__text' }, text) : null,
    ),
  );

  host.appendChild(node);

  const remove = () => {
    node.classList.add('is-leaving');
    window.setTimeout(() => node.remove(), 200);
  };

  node.addEventListener('click', remove);
  if (timeout > 0) window.setTimeout(remove, timeout);
  return remove;
}

toast.success = (title, text) => toast({ type: 'success', title, text });
toast.error = (title, text) => toast({ type: 'error', title, text, timeout: 6000 });
toast.info = (title, text) => toast({ type: 'info', title, text });
toast.warning = (title, text) => toast({ type: 'warning', title, text, timeout: 5200 });

/** Erro de API padronizado. */
export function toastError(error, fallback = 'Não foi possível concluir a operação.') {
  const text = error && error.message ? error.message : fallback;
  return toast.error('Atenção', text);
}
