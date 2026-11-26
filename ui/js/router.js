/**
 * Roteador simples baseado em hash.
 *
 * Rotas: #/dashboard, #/venda, #/caixa, #/produtos, #/clientes, #/usuarios,
 *        #/historico, #/relatorios, #/configuracoes, #/comprovante/12
 */

const routes = new Map();
let currentRoute = null;
let onChange = null;
let started = false;

export function register(name, config) {
  routes.set(name, config);
}

export function parseHash(hash = window.location.hash) {
  const clean = String(hash || '').replace(/^#\/?/, '');
  const [path, query] = clean.split('?');
  const segments = path.split('/').filter(Boolean);
  const name = segments[0] || 'dashboard';
  const params = {};
  if (segments[1]) params.id = segments[1];
  if (query) {
    for (const pair of query.split('&')) {
      const [key, value] = pair.split('=');
      if (key) params[decodeURIComponent(key)] = decodeURIComponent(value || '');
    }
  }
  return { name, params };
}

/**
 * Navega para uma rota.
 * @param {string} name
 * @param {object} [params]
 */
export function navigate(name, params = {}) {
  const query = Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&');
  const idPart = params.id ? `/${params.id}` : '';
  const target = `#/${name}${idPart}${query ? `?${query}` : ''}`;
  if (window.location.hash === target) {
    if (onChange) onChange(parseHash(target));
    return;
  }
  window.location.hash = target;
}

export function current() {
  return currentRoute;
}

/**
 * Inicia o roteador.
 * @param {(route: {name: string, params: object}) => void} handler
 */
export function start(handler) {
  onChange = handler;
  if (!started) {
    window.addEventListener('hashchange', () => {
      const route = parseHash();
      currentRoute = route;
      if (onChange) onChange(route);
    });
    started = true;
  }
  currentRoute = parseHash();
  if (onChange) onChange(currentRoute);
}

export function routeConfig(name) {
  return routes.get(name) || null;
}

export function routeNames() {
  return [...routes.keys()];
}

export const router = { register, navigate, current, start, routeConfig, routeNames, parseHash };
