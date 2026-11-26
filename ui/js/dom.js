/**
 * Utilitários de DOM — montagem declarativa sem framework nem build step.
 *
 * h('div', { class: 'card', onClick: fn }, 'texto', h('span', null, 'ok'))
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Lista de atributos que devem ser aplicados via setAttribute. */
const ATTRS = new Set(['type', 'value', 'min', 'max', 'step', 'placeholder', 'title', 'role', 'for', 'tabindex']);

/**
 * Cria nós de DOM.
 * @param {string|Function} tag
 * @param {object|null} props
 * @param {...any} children
 * @returns {HTMLElement|SVGElement|DocumentFragment|Node}
 */
export function h(tag, props, ...children) {
  if (typeof tag === 'function') return tag({ ...(props || {}), children });

  const el = document.createElement(tag);
  const config = props || {};

  for (const [key, value] of Object.entries(config)) {
    if (value === null || value === undefined || value === false) continue;

    if (key === 'class' || key === 'className') {
      el.className = Array.isArray(value) ? value.filter(Boolean).join(' ') : String(value);
      continue;
    }
    if (key === 'style' && typeof value === 'object') {
      Object.assign(el.style, value);
      continue;
    }
    if (key === 'dataset' && typeof value === 'object') {
      Object.assign(el.dataset, value);
      continue;
    }
    if (key === 'html') {
      el.innerHTML = value;
      continue;
    }
    if (key === 'text') {
      el.textContent = String(value);
      continue;
    }
    if (key === 'ref' && typeof value === 'function') {
      value(el);
      continue;
    }
    if (key.startsWith('on') && typeof value === 'function') {
      el.addEventListener(key.slice(2).toLowerCase(), value);
      continue;
    }
    if (ATTRS.has(key) || key.startsWith('aria-') || key.startsWith('data-')) {
      el.setAttribute(key, value === true ? 'true' : String(value));
      continue;
    }
    // Propriedades diretas (disabled, checked, value, id, name, ...)
    if (key in el) {
      try {
        el[key] = value;
        continue;
      } catch {
        /* cai para atributo */
      }
    }
    el.setAttribute(key, String(value));
  }

  appendChildren(el, children);
  return el;
}

function appendChildren(parent, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false || child === true) continue;
    if (child instanceof Node) {
      parent.appendChild(child);
    } else {
      parent.appendChild(document.createTextNode(String(child)));
    }
  }
}

/** Fragmento de vários nós. */
export function frag(...children) {
  const fragment = document.createDocumentFragment();
  appendChildren(fragment, children);
  return fragment;
}

/** Texto seguro. */
export function t(value) {
  return document.createTextNode(value === null || value === undefined ? '' : String(value));
}

/** Substitui todo o conteúdo de um elemento. */
export function mount(parent, ...children) {
  parent.replaceChildren(...[children.flat(Infinity)].flat().filter((child) => child !== null && child !== undefined && child !== false));
  return parent;
}

/** Atalhos de consulta. */
export const q = (selector, root = document) => root.querySelector(selector);
export const qa = (selector, root = document) => Array.from(root.querySelectorAll(selector));

/** Delegação de eventos. */
export function delegate(root, type, selector, handler) {
  const listener = (event) => {
    const target = event.target instanceof Element ? event.target.closest(selector) : null;
    if (target && root.contains(target)) handler(event, target);
  };
  root.addEventListener(type, listener);
  return () => root.removeEventListener(type, listener);
}

/** Cria elemento SVG a partir de string de conteúdo (ícones constantes). */
export function svgFromString(content, size = 20, extraClass = '') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.75');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  if (extraClass) svg.setAttribute('class', extraClass);
  svg.innerHTML = content;
  return svg;
}

/** Debounce simples para campos de busca. */
export function debounce(fn, delay = 250) {
  let timer = 0;
  const wrapped = (...args) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => fn(...args), delay);
  };
  wrapped.cancel = () => window.clearTimeout(timer);
  return wrapped;
}

/** Executa callback ao pressionar Enter. */
export function onEnter(handler) {
  return (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      handler(event);
    }
  };
}

/** Foca o primeiro campo de um container. */
export function focusFirst(container) {
  const target = container.querySelector('input:not([type="hidden"]), select, textarea, button');
  if (target) target.focus();
}

/** Formata número para exibição sem depender de Intl. */
export function clsx(...values) {
  return values.filter(Boolean).join(' ');
}
