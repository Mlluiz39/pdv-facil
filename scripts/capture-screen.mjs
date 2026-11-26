#!/usr/bin/env node
/**
 * Captura determinística de uma tela do app em viewport exato.
 *
 * Uso: node scripts/capture-screen.mjs <rota> <arquivo.png> [largura] [altura]
 * Ex.: node scripts/capture-screen.mjs dashboard /tmp/ref/app-dashboard.png 1366 900
 */

const ENDPOINT = process.env.CDP_ENDPOINT || 'http://127.0.0.1:9222';
const [route = 'dashboard', file = '/tmp/pdv-screen.png', widthArg = '1366', heightArg = '900'] = process.argv.slice(2);
const width = Number(widthArg);
const height = Number(heightArg);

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

async function main() {
  const { send, close } = await connect();
  try {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await sleep(400);

    // Navega pela hash (mais confiável que clicar no menu) e limpa sobreposições.
    await evaluate(send, `(() => {
      document.querySelectorAll('.overlay').forEach((el) => el.remove());
      document.querySelectorAll('.toast').forEach((el) => el.remove());
      window.location.hash = '#/${route}';
      return true;
    })()`);

    // Espera a rota atual aparecer com conteúdo.
    const started = Date.now();
    while (Date.now() - started < 8000) {
      const state = await evaluate(
        send,
        `JSON.stringify({
           hash: location.hash,
           title: document.querySelector('.page-head__title, .receipt__paper, .login__card-title')?.textContent?.trim() || '',
           cards: document.querySelectorAll('.card, .kpi-card, .receipt__paper, .receipt__paper').length,
           overlays: document.querySelectorAll('.overlay').length })`,
      );
      const parsed = JSON.parse(state);
      if (parsed.hash === `#/${route}` && parsed.cards > 0 && parsed.overlays === 0) break;
      await sleep(200);
    }
    await sleep(500);

    const result = await send('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: true,
      clip: { x: 0, y: 0, width, height, scale: 1 },
    });
    const { writeFileSync, mkdirSync } = await import('node:fs');
    const { dirname } = await import('node:path');
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, Buffer.from(result.data, 'base64'));
    await send('Emulation.clearDeviceMetricsOverride');
    console.log(file);
  } finally {
    close();
  }
}

main().catch((error) => {
  console.error('[capture]', error.message);
  process.exitCode = 1;
});
