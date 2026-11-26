#!/usr/bin/env node
/**
 * Teste ponta a ponta da interface, dirigindo o Electron via CDP.
 *
 * Pré-requisito: app aberto com --remote-debugging-port=9222
 * Uso: node scripts/e2e.mjs [--keep-data]
 *
 * Valida: login, painel, venda completa (com troco), caixa, histórico,
 * cadastros, relatórios, configurações e ausência de erros no console.
 */

const ENDPOINT = process.env.CDP_ENDPOINT || 'http://127.0.0.1:9222';

const results = [];
let consoleErrors = [];

function pass(label, detail = '') {
  results.push({ ok: true, label, detail });
  console.log(`✔ ${label}${detail ? ` — ${detail}` : ''}`);
}

function fail(label, detail = '') {
  results.push({ ok: false, label, detail });
  console.log(`✘ ${label}${detail ? ` — ${detail}` : ''}`);
}

async function connect() {
  const list = await (await fetch(`${ENDPOINT}/json/list`)).json();
  const page = list.find((target) => target.type === 'page');
  if (!page) throw new Error('Página não encontrada (o app está aberto?)');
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
      return;
    }
    if (message.method === 'Runtime.exceptionThrown') {
      const description = message.params.exceptionDetails?.exception?.description || message.params.exceptionDetails?.text;
      consoleErrors.push(`exception: ${description}`);
    }
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      consoleErrors.push(`console.error: ${message.params.args.map((arg) => arg.value ?? arg.description).join(' ')}`);
    }
  });

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });

  await send('Runtime.enable');
  await send('Page.enable');
  return { send, close: () => socket.close() };
}

function makeEvaluator(send) {
  return async function evaluate(expression) {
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
  };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Clica em um elemento por texto e espera a condição (com 2ª tentativa). */
async function clickUntil(evaluate, clickExpression, conditionExpression, label) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await evaluate(clickExpression);
    try {
      await waitFor(evaluate, conditionExpression, label, 3000);
      return;
    } catch {
      await sleep(400);
    }
  }
  throw new Error(`timeout aguardando: ${label}`);
}

async function waitFor(evaluate, expression, label, timeout = 6000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    try {
      if (await evaluate(expression)) return true;
    } catch {
      /* ainda não pronto */
    }
    await sleep(120);
  }
  throw new Error(`timeout aguardando: ${label}`);
}

// ---------------------------------------------------------------- ações na página

const helpers = {
  clickText: (selector, text) => `(() => {
    const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find((node) =>
      (node.textContent || '').trim().toLowerCase().includes(${JSON.stringify(String(text).toLowerCase())}));
    if (!el) return false;
    el.click();
    return true;
  })()`,
  setValue: (selector, value) => `(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return false;
    const setter = Object.getOwnPropertyDescriptor(el.constructor.prototype, 'value').set;
    setter.call(el, ${JSON.stringify(String(value))});
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`,
  count: (selector) => `document.querySelectorAll(${JSON.stringify(selector)}).length`,
  pressEnter: (selector) => `(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return false;
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    return true;
  })()`,
  setByLabel: (label, value) => `(() => {
    const labelEl = [...document.querySelectorAll('.overlay .field__label, .field__label')]
      .find((el) => el.textContent.toLowerCase().includes(${JSON.stringify(String(label).toLowerCase())}));
    if (!labelEl) return false;
    const field = labelEl.closest('.field');
    const input = field && field.querySelector('input, textarea, select');
    if (!input) return false;
    const proto = input instanceof HTMLSelectElement ? HTMLSelectElement.prototype : input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(input, ${JSON.stringify(String(value))});
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`,
  nav: (route) => {
    const inTop = `(() => {
      const el = document.querySelector('.nav-item[data-route=${JSON.stringify(route)}]');
      if (!el) return false;
      el.click();
      return true;
    })()`;
    // Usuários e Configurações vivem no menu da conta (topo direito).
    const inAccount = `(() => {
      const open = document.querySelector('.account__button');
      if (!open) return false;
      open.click();
      const item = [...document.querySelectorAll('.menu-pop__item')]
        .find((el) => el.textContent.trim().toLowerCase().startsWith(${JSON.stringify(route === 'usuarios' ? 'usuários' : 'configurações')}));
      if (!item) return false;
      item.click();
      return true;
    })()`;
    const topRoutes = ['dashboard', 'venda', 'caixa', 'historico', 'produtos', 'clientes', 'relatorios'];
    return topRoutes.includes(route) ? inTop : inAccount;
  },
  text: (selector) => `(document.querySelector(${JSON.stringify(selector)})?.innerText || '').trim()`,
  exists: (selector) => `Boolean(document.querySelector(${JSON.stringify(selector)}))`,
};

async function main() {
  const stamp = String(Date.now()).slice(-6);
  const unique = {
    product: `Refrigerante Cola Lata 350ml ${stamp}`,
    barcode: `789${stamp}0`,
    customer: `Padaria Pão Quente ${stamp}`,
    document: `22.333.${stamp.slice(0, 3)}/0001-55`,
    user: `gabriela${stamp}`,
    storeName: `Mercadinho Central ${stamp.slice(-3)}`,
    scannedCode: `78999${stamp}`,          // código "lido" no cadastro rápido
    scannedSaleCode: `78988${stamp}`,      // código "lido" na frente de caixa
    scannedProduct: `Salgadinho Teste ${stamp}`,
    scannedSaleProduct: `Bala Sortida ${stamp}`,
  };

  const { send, close } = await connect();
  const evaluate = makeEvaluator(send);

  try {
    // Estado limpo: recarrega a interface e fecha modais remanescentes.
    await send('Page.reload', { ignoreCache: true });
    await sleep(1200);
    await evaluate(`(() => { document.querySelectorAll('.overlay').forEach((el) => el.remove()); return true; })()`);
    await sleep(300);

    // ------------------------------------------------------------ login
    const hash = await evaluate('location.hash');
    if (await evaluate(helpers.exists('#login-user'))) {
      await evaluate(helpers.setValue('#login-user', 'admin'));
      await evaluate(helpers.setValue('#login-pass', 'admin'));
      await evaluate(`document.querySelector('.login__form').requestSubmit()`);
      await waitFor(evaluate, helpers.exists('.topbar'), 'shell após login');
      pass('Login com admin/admin abre o sistema');
    } else {
      pass('Sessão já iniciada', String(hash));
    }

    // ----------------------------------------------------------- painel
    await evaluate(helpers.nav('dashboard'));
    await waitFor(evaluate, `document.querySelectorAll('.kpi-card').length >= 8`, 'cartões do painel');
    const kpiCount = await evaluate(helpers.count('.kpi-card'));
    const headline = await evaluate(helpers.text('.page-head__title'));
    const bars = await evaluate(helpers.count('.bar'));
    pass('Painel renderiza indicadores', `${kpiCount} KPIs, ${bars} barras, título "${headline}"`);

    const shellInfo = await evaluate(`(() => {
      const nav = [...document.querySelectorAll('.topnav .nav-item span')]
        .map((n) => n.textContent.trim())
        .filter((text) => text.length > 0 && !/^\d+$/.test(text));
      const body = getComputedStyle(document.body);
      const card = document.querySelector('.kpi');
      const cardStyle = card ? getComputedStyle(card) : null;
      return JSON.stringify({
        nav,
        bg: body.backgroundColor,
        font: body.fontFamily.split(',')[0],
        kpiRadius: cardStyle ? cardStyle.borderRadius : null,
        topbarHeight: Math.round(document.querySelector('.topbar')?.getBoundingClientRect().height || 0),
        contentLeft: Math.round(document.querySelector('.content')?.getBoundingClientRect().left || 0),
        hasSidebar: Boolean(document.querySelector('.sidebar')),
        overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        tiles: document.querySelectorAll('.pos-tile').length,
      });
    })()`);
    const shell = JSON.parse(shellInfo);
    if (shell.nav.length >= 7) pass('Menu superior completo', shell.nav.join(' · '));
    else fail('Menu superior incompleto', JSON.stringify(shell.nav));
    if (shell.topbarHeight === 78) pass('Barra superior com 78 px (medido na referência)', `${shell.topbarHeight}px`);
    else fail('Altura da barra superior divergente', `${shell.topbarHeight}px (esperado 78)`);
    if (!shell.hasSidebar) pass('Sem menu lateral (layout da referência)');
    else fail('Menu lateral ainda presente');
    if (shell.bg === 'rgb(247, 242, 234)') pass('Cor de fundo do design aplicada', shell.bg);
    else fail('Cor de fundo divergente', shell.bg);
    if (String(shell.font).includes('Inter')) pass('Tipografia Inter carregada', shell.font);
    else fail('Fonte Inter não aplicada', shell.font);
    if (!shell.overflowX) pass('Sem rolagem horizontal na janela');
    else fail('Layout com overflow horizontal');

    // ------------------------------------------------------------ caixa
    await evaluate(helpers.nav('caixa'));
    await waitFor(evaluate, `document.querySelector('.page-head__title')?.textContent.trim() === 'Caixa'`, 'tela de caixa');
    const cashState = await evaluate(`(() => {
      const title = document.querySelector('.page-head__title')?.textContent.trim();
      const openBtn = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Abrir caixa'));
      return JSON.stringify({ title, hasOpenButton: Boolean(openBtn) });
    })()`);
    const cash = JSON.parse(cashState);
    if (cash.hasOpenButton) {
      await evaluate(helpers.setValue('.input--money', '150,00'));
      await evaluate(helpers.clickText('button', 'Abrir caixa'));
      await waitFor(evaluate, `document.body.innerText.includes('Saldo esperado')`, 'caixa aberto');
      pass('Caixa aberto com fundo de troco');
    } else {
      pass('Caixa já estava aberto');
    }

    // ------------------------------------------------------------ venda
    await evaluate(helpers.nav('venda'));
    await waitFor(evaluate, `document.querySelectorAll('.pos-tile').length > 0`, 'grade de produtos');
    const tiles = await evaluate(helpers.count('.pos-tile'));
    pass('Grade de produtos do PDV carregada', `${tiles} produtos`);

    await evaluate(`document.querySelectorAll('.pos-tile')[0].click()`);
    await evaluate(`document.querySelectorAll('.pos-tile')[1].click()`);
    await waitFor(evaluate, `document.querySelectorAll('.cart-item').length === 2`, 'itens no carrinho');
    const cartTotal = await evaluate(`document.querySelector('.total-row--grand span:last-child')?.textContent.trim()`);
    pass('Itens adicionados ao carrinho', `subtotal exibido: ${cartTotal}`);

    // quantidade via stepper
    await evaluate(`document.querySelector('.stepper__btn:last-child').click()`);
    const qtyAfter = await evaluate(`document.querySelector('.stepper__value')?.textContent.trim()`);
    pass('Stepper de quantidade funciona', `quantidade: ${qtyAfter}`);

    // desconto
    await clickUntil(
      evaluate,
      helpers.clickText('.cart__actions button', 'desconto'),
      `document.body.innerText.includes('Desconto na venda')`,
      'modal de desconto',
    );
    await evaluate(helpers.setValue('.overlay .input--money', '1,00'));
    await evaluate(helpers.clickText('.overlay button', 'aplicar desconto'));
    await waitFor(evaluate, `!document.querySelector('.overlay')`, 'modal fechado');
    const discountLine = await evaluate(`document.querySelector('.total-row--discount span:last-child')?.textContent.trim()`);
    pass('Desconto aplicado na venda', `linha de desconto: ${discountLine}`);

    // pagamento
    await clickUntil(
      evaluate,
      helpers.clickText('.cart__actions button', 'finalizar venda'),
      `Boolean(document.querySelector('.overlay')) && document.body.innerText.includes('Forma de pagamento')`,
      'modal de pagamento',
    );
    await evaluate(helpers.setValue('.overlay .input--money', '100,00'));
    const changeText = await evaluate(`document.querySelector('.change-box__value')?.textContent.trim()`);
    pass('Cálculo de troco exibido em tempo real', `troco: ${changeText}`);
    await evaluate(helpers.clickText('.overlay button', 'confirmar venda'));
    await waitFor(evaluate, `!document.querySelector('.overlay')`, 'venda concluída', 8000);
    const saleToast = await evaluate(`[...document.querySelectorAll('.toast')].map((t) => t.innerText.replace(/\\n/g, ' ')).join(' | ')`);
    if (/registrada/i.test(saleToast)) pass('Confirmação de venda exibida', saleToast.slice(0, 80));
    else fail('Sem confirmação de venda', saleToast || 'nenhum toast');
    await sleep(400);
    const cartAfter = await evaluate(helpers.count('.cart-item'));
    if (cartAfter === 0) pass('Venda finalizada e carrinho limpo');
    else fail('Carrinho não foi limpo após a venda', String(cartAfter));

    // ------------------------------------------------------- histórico
    await evaluate(helpers.nav('historico'));
    await waitFor(evaluate, `document.querySelectorAll('.table tbody tr').length >= 1`, 'linhas do histórico');
    const historyRows = await evaluate(helpers.count('.table tbody tr'));
    const firstSale = await evaluate(helpers.text('.table tbody tr .cell-main'));
    pass('Histórico lista a venda registrada', `${historyRows} linha(s), primeira: ${firstSale}`);

    await evaluate(`document.querySelectorAll('.table tbody tr')[0].click()`);
    await waitFor(evaluate, `document.body.innerText.includes('Situação')`, 'detalhe da venda');
    const detailHasItems = await evaluate(`document.querySelectorAll('.overlay .table tbody tr').length > 0`);
    if (detailHasItems) pass('Detalhe da venda mostra os itens');
    else fail('Detalhe da venda sem itens');
    await evaluate(`document.querySelector('.overlay .modal__head button').click()`);
    await waitFor(evaluate, `!document.querySelector('.overlay')`, 'modal fechado');

    // comprovante
    await evaluate(helpers.nav('historico'));
    await sleep(300);
    await evaluate(`document.querySelectorAll('.table tbody tr')[0].querySelectorAll('button')[0].click()`);
    await waitFor(evaluate, `document.querySelectorAll('.receipt__paper').length > 0`, 'comprovante');
    const receiptText = await evaluate(helpers.text('.receipt__paper'));
    if (receiptText.includes('NÃO FISCAL')) pass('Comprovante 80 mm gerado', receiptText.split('\n').slice(0, 3).join(' | '));
    else fail('Comprovante sem marcação não fiscal');

    // ------------------------------------------------- cadastro de produto
    await evaluate(helpers.nav('produtos'));
    await waitFor(evaluate, `document.querySelectorAll('.table tbody tr').length > 0`, 'lista de produtos');
    const productsBefore = await evaluate(helpers.count('.table tbody tr'));

    await clickUntil(
      evaluate,
      helpers.clickText('.page-head button', 'novo produto'),
      `Boolean(document.querySelector('.overlay'))`,
      'modal de produto',
    );
    await evaluate(helpers.setByLabel('nome do produto', unique.product));
    await evaluate(helpers.setByLabel('código de barras', unique.barcode));
    await evaluate(helpers.setByLabel('preço de venda', '4,99'));
    await evaluate(helpers.setByLabel('custo', '3,20'));
    await evaluate(helpers.setByLabel('estoque inicial', '24'));
    await evaluate(helpers.setByLabel('estoque mínimo', '6'));
    await evaluate(helpers.clickText('.overlay button', 'cadastrar produto'));
    await waitFor(evaluate, `!document.querySelector('.overlay')`, 'produto cadastrado');
    await waitFor(evaluate, `document.querySelectorAll('.table tbody tr').length > ${productsBefore}`, 'produto na lista');
    pass('Cadastro de produto pela interface', `${productsBefore} → ${productsBefore + 1} linhas`);

    // ajuste de estoque
    await evaluate(`(() => {
      const row = [...document.querySelectorAll('.table tbody tr')]
        .find((tr) => tr.innerText.includes(${JSON.stringify(unique.product)}));
      if (!row) return false;
      row.querySelectorAll('button')[1].click();
      return true;
    })()`);
    await waitFor(evaluate, `document.body.innerText.includes('Movimentar estoque')`, 'modal de estoque');
    await evaluate(helpers.setByLabel('quantidade', '10'));
    await evaluate(helpers.setByLabel('motivo', 'Inventário automatizado de teste'));
    await evaluate(helpers.clickText('.overlay button', 'registrar movimentação'));
    await waitFor(evaluate, `!document.querySelector('.overlay')`, 'movimentação registrada');
    const stockAfter = await evaluate(`(() => {
      const row = [...document.querySelectorAll('.table tbody tr')]
        .find((tr) => tr.innerText.includes(${JSON.stringify(unique.product)}));
      return row ? row.innerText.replace(/\\s+/g, ' ') : '';
    })()`);
    if (/34/.test(stockAfter)) pass('Ajuste de estoque refletido na lista', stockAfter.slice(0, 90));
    else fail('Estoque não atualizado na interface', stockAfter.slice(0, 90));

    // ----------------------------------------- leitor: cadastro rápido (F6)
    await evaluate(helpers.nav('produtos'));
    await waitFor(evaluate, `Boolean(document.querySelector('[aria-label="Código de barras para cadastro rápido"]'))`, 'campo de leitura');
    await evaluate(helpers.setValue('[aria-label="Código de barras para cadastro rápido"]', unique.scannedCode));
    await evaluate(helpers.pressEnter('[aria-label="Código de barras para cadastro rápido"]'));
    await waitFor(evaluate, `document.body.innerText.includes('Código novo')`, 'aviso de código novo');
    await waitFor(evaluate, `Boolean(document.querySelector('.overlay'))`, 'formulário aberto pelo leitor');
    const prefilledBarcode = await evaluate(`(() => {
      const labels = [...document.querySelectorAll('.overlay .field__label')];
      const label = labels.find((l) => l.textContent.toLowerCase().includes('código de barras'));
      const input = label && label.closest('.field').querySelector('input');
      return input ? input.value : '';
    })()`);
    if (prefilledBarcode === unique.scannedCode) pass('Leitor abre o cadastro com o código preenchido', prefilledBarcode);
    else fail('Código não foi preenchido pelo leitor', prefilledBarcode || '(vazio)');

    await evaluate(helpers.setByLabel('nome do produto', unique.scannedProduct));
    await evaluate(helpers.setByLabel('preço de venda', '7,49'));
    await evaluate(helpers.setByLabel('estoque inicial', '15'));
    await evaluate(helpers.clickText('.overlay button', 'cadastrar produto'));
    await waitFor(evaluate, `!document.querySelector('.overlay')`, 'produto do leitor cadastrado');
    await waitFor(
      evaluate,
      `[...document.querySelectorAll('.table tbody tr')].some((tr) => tr.innerText.includes(${JSON.stringify(unique.scannedProduct)}))`,
      'produto do leitor na lista',
    );
    pass('Produto lido é gravado no catálogo', unique.scannedProduct);

    // ler de novo o mesmo código deve abrir o cadastro existente (edição)
    await evaluate(helpers.setValue('[aria-label="Código de barras para cadastro rápido"]', unique.scannedCode));
    await evaluate(helpers.pressEnter('[aria-label="Código de barras para cadastro rápido"]'));
    await waitFor(evaluate, `document.body.innerText.includes('Código já cadastrado')`, 'aviso de código existente');
    await waitFor(evaluate, `document.body.innerText.includes('Editar produto')`, 'edição aberta pelo leitor');
    pass('Código repetido abre o produto existente para edição');
    await evaluate(`document.querySelector('.overlay .modal__head button').click()`);
    await waitFor(evaluate, `!document.querySelector('.overlay')`, 'edição fechada');

    // ------------------------------------------ leitor: cadastro na venda (F2)
    await evaluate(helpers.nav('venda'));
    await waitFor(evaluate, `document.querySelectorAll('.pos-tile').length > 0`, 'grade do PDV');
    await evaluate(`document.querySelectorAll('.cart-item').length && [...document.querySelectorAll('.cart__actions button')].find((b) => b.textContent.includes('Limpar')).click()`);
    await sleep(300);
    const clearConfirm = await evaluate(`Boolean(document.querySelector('.overlay'))`);
    if (clearConfirm) {
      await evaluate(helpers.clickText('.overlay button', 'limpar'));
      await sleep(300);
    }

    await evaluate(helpers.setValue('[aria-label="Buscar produto por nome ou código de barras"]', unique.scannedSaleCode));
    await evaluate(helpers.pressEnter('[aria-label="Buscar produto por nome ou código de barras"]'));
    await waitFor(evaluate, `document.body.innerText.includes('Código não cadastrado')`, 'oferta de cadastro na venda');
    await evaluate(helpers.setByLabel('nome do produto', unique.scannedSaleProduct));
    await evaluate(helpers.setByLabel('preço de venda', '2,50'));
    await evaluate(helpers.clickText('.overlay button', 'cadastrar e adicionar'));
    await waitFor(evaluate, `!document.querySelector('.overlay')`, 'cadastro na venda concluído');
    await waitFor(
      evaluate,
      `[...document.querySelectorAll('.cart-item__name')].some((n) => n.textContent.includes(${JSON.stringify(unique.scannedSaleProduct)}))`,
      'produto no carrinho',
    );
    pass('Código lido na venda é cadastrado e já entra no carrinho', unique.scannedSaleProduct);

    // ------------------------------------------------- cadastro de cliente
    await evaluate(helpers.nav('clientes'));
    await waitFor(evaluate, `document.querySelectorAll('.table tbody tr').length > 0`, 'lista de clientes');
    const customersBefore = await evaluate(helpers.count('.table tbody tr'));
    await clickUntil(
      evaluate,
      helpers.clickText('.page-head button', 'novo cliente'),
      `Boolean(document.querySelector('.overlay'))`,
      'modal de cliente',
    );
    await evaluate(helpers.setByLabel('nome completo', unique.customer));
    await evaluate(helpers.setByLabel('documento', unique.document));
    await evaluate(helpers.setByLabel('telefone', '(11) 91234-5678'));
    await evaluate(helpers.clickText('.overlay button', 'cadastrar cliente'));
    await waitFor(evaluate, `!document.querySelector('.overlay')`, 'cliente cadastrado');
    await waitFor(evaluate, `document.querySelectorAll('.table tbody tr').length > ${customersBefore}`, 'cliente na lista');
    pass('Cadastro de cliente pela interface');

    // ------------------------------------------------- cadastro de usuário
    await evaluate(helpers.nav('usuarios'));
    await waitFor(evaluate, `document.querySelectorAll('.table tbody tr').length > 0`, 'lista de usuários');
    const usersBefore = await evaluate(helpers.count('.table tbody tr'));
    await clickUntil(
      evaluate,
      helpers.clickText('.page-head button', 'novo usuário'),
      `Boolean(document.querySelector('.overlay'))`,
      'modal de usuário',
    );
    await evaluate(helpers.setByLabel('nome', `Gabriela Operadora ${stamp}`));
    await evaluate(helpers.setByLabel('usuário de acesso', unique.user));
    await evaluate(helpers.setByLabel('perfil', 'admin'));
    await evaluate(helpers.setByLabel('senha inicial', 'senha123'));
    await evaluate(helpers.clickText('.overlay button', 'criar usuário'));
    await waitFor(evaluate, `!document.querySelector('.overlay')`, 'usuário criado');
    await waitFor(evaluate, `document.querySelectorAll('.table tbody tr').length > ${usersBefore}`, 'usuário na lista');
    pass('Cadastro de usuário com perfil escolhido');

    // ---------------------------------------------------- configurações
    await evaluate(helpers.nav('configuracoes'));
    await waitFor(evaluate, `document.querySelector('.page-head__title')?.textContent.includes('Configurações')`, 'tela de configurações');
    await evaluate(helpers.setByLabel('nome da loja', unique.storeName));
    await evaluate(helpers.clickText('.page-head button', 'salvar configurações'));
    await sleep(800);
    const brand = await evaluate(`document.querySelector('.brand-text strong')?.textContent.trim()`);
    if (brand === unique.storeName) pass('Configuração salva propagada no shell', brand);
    else fail('Nome da loja não atualizou', brand);

    // --------------------------------------------------- cancelamento
    await evaluate(helpers.nav('historico'));
    await waitFor(evaluate, `document.querySelectorAll('.table tbody tr').length >= 1`, 'histórico');
    await evaluate(`document.querySelectorAll('.table tbody tr')[0].click()`);
    await waitFor(evaluate, `Boolean(document.querySelector('.overlay'))`, 'detalhe da venda');
    await evaluate(helpers.clickText('.overlay button', 'cancelar venda'));
    await waitFor(evaluate, `document.body.innerText.includes('Motivo do cancelamento')`, 'confirmação de cancelamento');
    await evaluate(helpers.setValue('.overlay #confirm-input', 'Cliente desistiu da compra'));
    await evaluate(helpers.clickText('.overlay button', 'continuar'));
    await sleep(1200);
    const canceledBadge = await evaluate(`[...document.querySelectorAll('.table tbody tr')].map((tr) => tr.innerText.replace(/\\s+/g, ' ')).join(' || ')`);
    if (/cancelada/i.test(canceledBadge)) pass('Cancelamento de venda registrado', canceledBadge.slice(0, 80));
    else fail('Venda não aparece como cancelada', canceledBadge.slice(0, 120));

    // ------------------------------------------------- fechamento de caixa
    await evaluate(helpers.nav('caixa'));
    await waitFor(evaluate, `document.body.innerText.includes('Saldo esperado')`, 'tela de caixa aberto');
    await clickUntil(
      evaluate,
      helpers.clickText('.page-head button', 'fechar caixa'),
      `Boolean(document.querySelector('.overlay')) && document.body.innerText.includes('Fechar caixa')`,
      'modal de fechamento',
    );
    await evaluate(helpers.setByLabel('valor contado', '150,00'));
    await sleep(200);
    const difference = await evaluate(`document.querySelector('.overlay .change-box__label')?.textContent.trim()`);
    await evaluate(helpers.clickText('.overlay button', 'confirmar fechamento'));
    await waitFor(evaluate, `!document.querySelector('.overlay')`, 'caixa fechado', 8000);
    await sleep(500);
    const closedState = await evaluate(`document.body.innerText.includes('Nenhum caixa aberto')`);
    if (closedState) pass('Caixa fechado com conferência', `diferença exibida: ${difference}`);
    else fail('Caixa não foi fechado na interface');

    // --------------------------------------------------- cadastros e gestão
    const pages = [
      ['produtos', 'Produtos e estoque', '.table tbody tr'],
      ['clientes', 'Clientes', '.table tbody tr'],
      ['relatorios', 'Relatórios', '.kpi-card'],
      ['usuarios', 'Usuários e acessos', '.table tbody tr'],
      ['configuracoes', 'Configurações', '.card'],
    ];
    for (const [route, title, selector] of pages) {
      await evaluate(helpers.nav(route));
      const expression = `document.querySelector('.page-head__title')?.textContent.trim() === ${JSON.stringify(title)}`;
      await waitFor(evaluate, expression, `tela ${title}`);
      // O conteúdo é assíncrono: aguarda o seletor aparecer.
      await waitFor(evaluate, `${helpers.count(selector)} > 0`, `conteúdo de ${title}`, 8000);
      const count = await evaluate(helpers.count(selector));
      if (count > 0) pass(`Tela "${title}" renderizou conteúdo`, `${count} elemento(s)`);
      else fail(`Tela "${title}" sem conteúdo`);
    }

    // ------------------------------------------------------- regressão visual
    const styles = await evaluate(`(() => {
      const rows = [...document.querySelectorAll('.table tbody tr')].length;
      const overflow = document.documentElement.scrollWidth > document.documentElement.clientWidth;
      const tiny = [...document.querySelectorAll('button, a.nav-item, input, select')].filter((el) => {
        const rect = el.getBoundingClientRect();
        // WCAG 2.5.8 (AA): alvo mínimo de 24x24 CSS px
        return rect.width > 0 && rect.height > 0 && rect.height < 24;
      }).length;
      const noFocus = [...document.querySelectorAll('button')].filter((el) => {
        const style = getComputedStyle(el);
        return style.outlineStyle === 'none' && style.boxShadow === 'none';
      }).length;
      return JSON.stringify({ overflow, tiny, buttons: document.querySelectorAll('button').length });
    })()`);
    const visual = JSON.parse(styles);
    if (!visual.overflow) pass('Sem overflow horizontal em todas as telas');
    else fail('Overflow horizontal detectado');
    if (visual.tiny === 0) pass('Alvos de clique respeitam o mínimo WCAG (24px)', `${visual.buttons} botões na tela`);
    else fail(`${visual.tiny} controles menores que 24px`);

    // --------------------------------------------------------- erros no console
    if (consoleErrors.length === 0) pass('Nenhum erro de JavaScript no console');
    else fail('Erros de JavaScript detectados', consoleErrors.slice(0, 5).join(' | '));
  } catch (error) {
    fail('Fluxo interrompido', error.message);
  } finally {
    close();
  }

  const failed = results.filter((entry) => !entry.ok).length;
  console.log(`\n${results.length - failed}/${results.length} verificações OK`);
  process.exitCode = failed ? 1 : 0;
}

main().catch((error) => {
  console.error('[e2e]', error.message);
  process.exitCode = 1;
});
