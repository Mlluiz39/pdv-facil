import { h, mount } from '../dom.js';
import { icon } from '../icons.js';

/**
 * Modais acessíveis: foco preso, fecha com Esc, devolve o foco ao abrir/fechar.
 */

let openStack = [];

/**
 * @param {{title: string, sub?: string, size?: 'sm'|'md'|'lg'|'xl', body?: Node|Node[]|string, footer?: Node|Node[],
 *          onClose?: Function, closeOnOverlay?: boolean, dismissible?: boolean}} options
 * @returns {{el: HTMLElement, close: Function, setBody: Function, setFooter: Function}}
 */
export function openModal(options) {
  const {
    title,
    sub = '',
    size = 'md',
    body = null,
    footer = null,
    onClose,
    closeOnOverlay = true,
    dismissible = true,
  } = options;

  const previousFocus = document.activeElement;

  const overlay = h('div', { class: 'overlay', role: 'presentation' });
  const bodyHost = h('div', { class: 'modal__body' });
  const footerHost = h('div', { class: 'modal__foot' });
  if (body) mount(bodyHost, body);
  if (footer) mount(footerHost, footer);

  const modal = h(
    'div',
    {
      class: `modal modal--${size}`,
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': title,
      tabindex: '-1',
      onClick: (event) => event.stopPropagation(),
    },
    h(
      'div',
      { class: 'modal__head' },
      h(
        'div',
        null,
        h('div', { class: 'modal__title' }, title),
        sub ? h('div', { class: 'modal__sub' }, sub) : null,
      ),
      dismissible
        ? h(
            'button',
            { class: 'btn btn--icon', type: 'button', 'aria-label': 'Fechar', onClick: () => close() },
            icon('x', { size: 18 }),
          )
        : null,
    ),
    bodyHost,
    footer ? footerHost : null,
  );

  overlay.appendChild(modal);

  function close(result) {
    if (!overlay.isConnected) return;
    overlay.remove();
    openStack = openStack.filter((entry) => entry.overlay !== overlay);
    document.removeEventListener('keydown', onKeyDown, true);
    if (previousFocus && typeof previousFocus.focus === 'function') {
      window.setTimeout(() => previousFocus.focus(), 0);
    }
    if (onClose) onClose(result);
  }

  function onKeyDown(event) {
    if (openStack.length && openStack[openStack.length - 1].overlay !== overlay) return;
    if (event.key === 'Escape' && dismissible) {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key === 'Tab') {
      const focusables = modal.querySelectorAll(
        'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  }

  if (closeOnOverlay) {
    overlay.addEventListener('mousedown', (event) => {
      if (event.target === overlay) close();
    });
  }

  document.body.appendChild(overlay);
  document.addEventListener('keydown', onKeyDown, true);
  openStack.push({ overlay });

  window.setTimeout(() => {
    const autofocus = modal.querySelector('[data-autofocus]');
    const firstField = modal.querySelector('input:not([type="hidden"]), select, textarea');
    (autofocus || firstField || modal).focus();
  }, 30);

  return {
    el: modal,
    close,
    setBody(node) {
      mount(bodyHost, node);
    },
    setFooter(node) {
      if (!footerHost.isConnected) return;
      mount(footerHost, node);
    },
  };
}

/** Fecha o modal mais recente. */
export function closeTopModal() {
  const top = openStack[openStack.length - 1];
  if (!top) return false;
  top.overlay.remove();
  openStack = openStack.slice(0, -1);
  return true;
}

/** Há algum modal aberto? */
export function hasOpenModal() {
  return openStack.length > 0;
}

/**
 * Diálogo de confirmação.
 * @param {{title: string, message: string, confirmLabel?: string, cancelLabel?: string,
 *          tone?: 'primary'|'danger'|'success', input?: {label: string, placeholder?: string, value?: string}}} options
 * @returns {Promise<boolean|string|null>} false/null quando cancelado
 */
export function confirmDialog(options) {
  const {
    title,
    message,
    confirmLabel = 'Confirmar',
    cancelLabel = 'Cancelar',
    tone = 'primary',
    input = null,
  } = options;

  return new Promise((resolve) => {
    let resolved = false;
    let inputEl = null;

    const finish = (value) => {
      if (resolved) return;
      resolved = true;
      modal.close();
      resolve(value);
    };

    const body = h(
      'div',
      { class: 'stack', style: { gap: '14px' } },
      h('p', { class: 'soft', style: { fontSize: '14px', lineHeight: '1.6' } }, message),
      input
        ? h(
            'div',
            { class: 'field' },
            h('label', { class: 'field__label', for: 'confirm-input' }, input.label),
            h('input', {
              class: 'input',
              id: 'confirm-input',
              type: 'text',
              placeholder: input.placeholder || '',
              value: input.value || '',
              'data-autofocus': 'true',
              onInput: (event) => {
                inputEl = event.target;
              },
              ref: (el) => {
                inputEl = el;
              },
            }),
          )
        : null,
    );

    const footer = [
      h('button', { class: 'btn btn--outline', type: 'button', onClick: () => finish(false) }, cancelLabel),
      h(
        'button',
        {
          class: `btn btn--${tone}`,
          type: 'button',
          'data-autofocus': input ? null : 'true',
          onClick: () => finish(input ? (inputEl ? inputEl.value : '') : true),
        },
        confirmLabel,
      ),
    ];

    const modal = openModal({
      title,
      size: 'sm',
      body,
      footer,
      onClose: () => {
        if (!resolved) {
          resolved = true;
          resolve(false);
        }
      },
    });
  });
}
