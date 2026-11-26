#!/usr/bin/env node
/**
 * Probe CDP para verificar a interface renderizada no Electron.
 *
 * Uso:
 *   node scripts/cdp.mjs list
 *   node scripts/cdp.mjs eval "<expressão JS>"      # imprime JSON
 *   node scripts/cdp.mjs shot <arquivo.png>
 *   node scripts/cdp.mjs console                     # erros/avisos capturados
 */

const ENDPOINT = process.env.CDP_ENDPOINT || 'http://127.0.0.1:9222';

async function targets() {
  const response = await fetch(`${ENDPOINT}/json/list`);
  return response.json();
}

async function connect() {
  const list = await targets();
  const page = list.find((target) => target.type === 'page');
  if (!page) throw new Error('Nenhuma página encontrada no endpoint CDP');
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });

  let nextId = 1;
  const pending = new Map();
  const events = [];

  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(JSON.stringify(message.error)));
      else resolve(message.result);
      return;
    }
    if (message.method) events.push(message);
  });

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });

  return { send, events, close: () => socket.close() };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function evaluate(send, expression) {
  const result = await send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
    userGesture: true,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  }
  return result.result.value;
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);

  if (command === 'list') {
    const list = await targets();
    for (const target of list) console.log(`${target.type}\t${target.title}\t${target.url}`);
    return;
  }

  const { send, events, close } = await connect();
  try {
    if (command === 'eval') {
      const expression = rest.join(' ');
      const value = await evaluate(send, expression);
      console.log(typeof value === 'string' ? value : JSON.stringify(value, null, 2));
      return;
    }

    if (command === 'shot') {
      const file = rest[0] || '/tmp/pdv-shot.png';
      const result = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      const { writeFileSync } = await import('node:fs');
      writeFileSync(file, Buffer.from(result.data, 'base64'));
      console.log(file);
      return;
    }

    if (command === 'console') {
      await send('Runtime.enable');
      await send('Log.enable');
      const collected = events
        .filter((event) =>
          ['Runtime.consoleAPICalled', 'Runtime.exceptionThrown', 'Log.entryAdded'].includes(event.method),
        )
        .map((event) => ({ method: event.method, params: event.params }));
      console.log(JSON.stringify(collected, null, 2));
      return;
    }

    if (command === 'shot-size') {
      // Captura em um viewport exato (para comparar com a referência 1366x900)
      const width = Number(rest[0] || 1366);
      const height = Number(rest[1] || 900);
      const file = rest[2] || `/tmp/pdv-${width}x${height}.png`;
      await send('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await sleep(600);
      const result = await send('Page.captureScreenshot', {
        format: 'png',
        captureBeyondViewport: true,
        clip: { x: 0, y: 0, width, height, scale: 1 },
      });
      const { writeFileSync } = await import('node:fs');
      writeFileSync(file, Buffer.from(result.data, 'base64'));
      await send('Emulation.clearDeviceMetricsOverride');
      console.log(file);
      return;
    }

    if (command === 'reload') {
      await send('Page.reload', { ignoreCache: true });
      console.log('recarregado');
      return;
    }

    console.error('Comando inválido. Use: list | eval | shot | console | reload');
    process.exitCode = 1;
  } finally {
    close();
  }
}

main().catch((error) => {
  console.error('[cdp]', error.message);
  process.exitCode = 1;
});
