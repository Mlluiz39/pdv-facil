#!/usr/bin/env node
/**
 * Mede a geometria da interface renderizada (via CDP) em um viewport exato e
 * compara com as medidas extraídas da referência (PDF/apresentação).
 *
 * Uso: node scripts/measure-app.mjs [largura] [altura]
 */

const ENDPOINT = process.env.CDP_ENDPOINT || 'http://127.0.0.1:9222';
const WIDTH = Number(process.argv[2] || 1366);
const HEIGHT = Number(process.argv[3] || 900);

/** Medidas de referência (extraídas das imagens da apresentação). */
const REFERENCE = {
  topbarHeight: 78,
  contentLeft: 69,
  contentRight: 67,
  contentWidth: 1230,
  navFirstText: 286,
  kpiCardWidth: 183,
  kpiCardHeight: 288,
  kpiPastelHeight: 162,
  kpiGap: 15,
  railWidth: 429,
  saleLeft: 705,
  saleRight: 504,
  saleGap: 20,
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function connect() {
  const list = await (await fetch(`${ENDPOINT}/json/list`)).json();
  const page = list.find((target) => target.type === 'page');
  if (!page) throw new Error('Nenhuma página no endpoint CDP');
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });

  let nextId = 1;
  const pending = new Map();
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(JSON.stringify(message.error)));
      else resolve(message.result);
    }
  });

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });

  await send('Runtime.enable');
  return { send, close: () => socket.close() };
}

async function evaluate(send, expression) {
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
  return result.result.value;
}

async function measure(send) {
  const script = `(() => {
    const box = (selector) => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      return { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height) };
    };
    const cards = [...document.querySelectorAll('.kpi-card')].map((el) => {
      const rect = el.getBoundingClientRect();
      return { x: Math.round(rect.x), w: Math.round(rect.width), h: Math.round(rect.height) };
    });
    const nav = [...document.querySelectorAll('.topnav .nav-item')].map((el) => {
      const rect = el.getBoundingClientRect();
      return { x: Math.round(rect.x), w: Math.round(rect.width) };
    });
    return JSON.stringify({
      viewport: { w: window.innerWidth, h: window.innerHeight },
      topbar: box('.topbar'),
      brand: box('.topbar__brand'),
      nav,
      content: box('.content'),
      view: box('.view'),
      kpiCard: box('.kpi-card'),
      kpiPastel: box('.kpi-card__pastel'),
      cards,
      rail: box('.grid--dash > .stack:last-child'),
      saleLeft: box('.sale-columns > .pos__catalog'),
      saleRight: box('.sale-columns > .cart'),
      summaryTiles: [...document.querySelectorAll('.summary-tile')].map((el) => Math.round(el.getBoundingClientRect().width)),
    });
  })()`;
  return JSON.parse(await evaluate(send, script));
}

function line(label, mine, reference, tolerance, unit = 'px') {
  const ok = mine !== null && mine !== undefined && Math.abs(mine - reference) <= tolerance;
  const diff = mine === null || mine === undefined ? '—' : `${mine - reference > 0 ? '+' : ''}${mine - reference}`;
  return `${ok ? '✔' : '✘'} ${label.padEnd(34)} app ${String(mine ?? '—').padStart(5)}${unit}   ref ${String(reference).padStart(5)}${unit}   Δ ${diff}`;
}

async function main() {
  const { send, close } = await connect();
  try {
    await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });
    await sleep(500);

    // Painel
    await evaluate(send, `document.querySelector('.nav-item[data-route="dashboard"]')?.click(); true`);
    await sleep(1400);
    const dash = await measure(send);

    console.log(`\nPAINEL — viewport ${dash.viewport.w}x${dash.viewport.h}\n`);
    console.log(line('altura da barra superior', dash.topbar?.h, REFERENCE.topbarHeight, 0));
    console.log(line('margem esquerda do conteúdo', dash.content?.x, 0, 0));
    console.log(line('largura do conteúdo (view)', dash.view?.w, REFERENCE.contentWidth, 12));
    console.log(line('x do início da view', dash.view?.x, REFERENCE.contentLeft, 6));
    console.log(line('1º item do menu (x)', dash.nav[0]?.x, REFERENCE.navFirstText - 12, 16));
    console.log(line('largura do cartão de indicador', dash.kpiCard?.w, REFERENCE.kpiCardWidth, 2));
    console.log(line('altura do cartão de indicador', dash.kpiCard?.h, REFERENCE.kpiCardHeight, 2));
    console.log(line('altura do bloco pastel', dash.kpiPastel?.h, REFERENCE.kpiPastelHeight, 4));
    const gaps = dash.cards.slice(1).map((card, index) => card.x - (dash.cards[index].x + dash.cards[index].w));
    console.log(line('vão entre cartões', gaps[0], REFERENCE.kpiGap, 2));
    console.log(line('largura da coluna lateral', dash.rail?.w, REFERENCE.railWidth, 2));
    console.log(`   cartões de indicador: ${dash.cards.length}`);

    // Venda
    await evaluate(send, `document.querySelector('.nav-item[data-route="venda"]')?.click(); true`);
    await sleep(1400);
    const sale = await measure(send);
    console.log(`\nVENDA — duas colunas medidas\n`);
    console.log(line('coluna esquerda', sale.saleLeft?.w, REFERENCE.saleLeft, 6));
    console.log(line('coluna direita', sale.saleRight?.w, REFERENCE.saleRight, 6));
    console.log(line('vão entre colunas', sale.saleRight ? sale.saleRight.x - (sale.saleLeft.x + sale.saleLeft.w) : null, REFERENCE.saleGap, 2));
    console.log(`   larguras dos 4 cartões de resumo: ${sale.summaryTiles.join(' / ')} px`);

    await send('Emulation.clearDeviceMetricsOverride');
  } finally {
    close();
  }
}

main().catch((error) => {
  console.error('[measure]', error.message);
  process.exitCode = 1;
});
