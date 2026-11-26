'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { openDatabase } = require('../src/db');
const apiFactory = require('../src/services/api');

/**
 * Testes de integração dos serviços (sem Electron): sobem um banco em memória,
 * aplicam o esquema e exercitam os fluxos reais do PDV.
 */

function createApp() {
  const db = openDatabase(':memory:', { seedDemo: false });
  const hooks = {
    appInfo: () => ({ name: 'PDV Offline', version: 'test' }),
    exportCsv: () => ({ ok: true }),
    backup: () => ({ path: '/tmp/backup.db' }),
    resetData: () => ({ ok: true }),
    openDataFolder: () => ({ ok: true }),
    databaseInfo: () => ({ path: ':memory:', sizeBytes: 0 }),
  };
  const api = apiFactory.createApi({ db, hooks });
  return { db, api };
}

function loginAdmin(api) {
  const result = api.login({ username: 'admin', password: 'admin' });
  assert.equal(result.ok, true, 'login admin deve funcionar');
  return result.data.user;
}

function loginOperador(api) {
  const result = api.login({ username: 'operador', password: '1234' });
  assert.equal(result.ok, true, 'login operador deve funcionar');
  return result.data.user;
}

function createProduct(api, overrides = {}) {
  const result = api.call('products.create', {
    name: 'Café Torrado 500g',
    price: '18,90',
    cost: '14,20',
    stock: 10,
    minStock: 3,
    unit: 'UN',
    barcode: '7891234567895',
    ...overrides,
  });
  assert.equal(result.ok, true, JSON.stringify(result.error));
  return result.data.product;
}

test('login inválido não cria sessão', () => {
  const { api } = createApp();
  const result = api.login({ username: 'admin', password: 'errada' });
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'CREDENCIAIS_INVALIDAS');
  assert.equal(api.hasSession(), false);
});

test('métodos exigem sessão ativa', () => {
  const { api } = createApp();
  const result = api.call('products.list', {});
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'NAO_AUTENTICADO');
});

test('operador não pode executar operações de administrador', () => {
  const { api } = createApp();
  loginOperador(api);
  const result = api.call('products.create', { name: 'Teste', price: '1,00' });
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'PERMISSAO_NEGADA');
});

test('cadastro de produto normaliza preço em centavos e cria estoque inicial auditado', () => {
  const { db, api } = createApp();
  loginAdmin(api);
  const product = createProduct(api, { price: 'R$ 1.234,56', stock: 7 });

  assert.equal(product.priceCents, 123456);
  assert.equal(product.stock, 7);
  const movements = api.call('products.movements', { productId: product.id }).data.items;
  assert.equal(movements.length, 1);
  assert.equal(movements[0].type, 'entrada');
  assert.equal(Number(db.value('SELECT stock FROM products WHERE id = ?', product.id)), 7);
});

test('produto duplicado por código de barras é recusado com mensagem clara', () => {
  const { api } = createApp();
  loginAdmin(api);
  createProduct(api);
  const duplicated = api.call('products.create', { name: 'Outro', price: '5,00', barcode: '7891234567895' });
  assert.equal(duplicated.ok, false);
  assert.equal(duplicated.error.code, 'CODIGO_DUPLICADO');
  assert.match(duplicated.error.message, /já está cadastrado/i);
});

test('ajuste de estoque exige motivo e registra saldo resultante', () => {
  const { api } = createApp();
  loginAdmin(api);
  const product = createProduct(api);

  const semMotivo = api.call('products.adjustStock', { productId: product.id, mode: 'entrada', quantity: 5, reason: '' });
  assert.equal(semMotivo.ok, false);
  assert.equal(semMotivo.error.code, 'MOTIVO_OBRIGATORIO');

  const entrada = api.call('products.adjustStock', { productId: product.id, mode: 'entrada', quantity: 5, reason: 'Compra fornecedor' });
  assert.equal(entrada.ok, true);
  assert.equal(entrada.data.product.stock, 15);

  const ajuste = api.call('products.adjustStock', { productId: product.id, mode: 'ajuste', quantity: 12, reason: 'Inventário mensal' });
  assert.equal(ajuste.ok, true);
  assert.equal(ajuste.data.product.stock, 12);

  const movements = api.call('products.movements', { productId: product.id }).data.items;
  assert.equal(movements[0].balanceAfter, 12);
  assert.equal(movements[0].type, 'ajuste');
});

test('venda exige caixa aberto quando a configuração está ativa', () => {
  const { api } = createApp();
  loginAdmin(api);
  const product = createProduct(api);
  const result = api.call('sales.create', {
    items: [{ productId: product.id, quantity: 1 }],
    paymentMethod: 'dinheiro',
  });
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'CAIXA_FECHADO');
});

test('venda em dinheiro calcula total, troco, baixa estoque e movimenta o caixa', () => {
  const { api } = createApp();
  loginAdmin(api);
  const product = createProduct(api, { price: '10,00', stock: 10 });

  api.call('cash.open', { openingAmount: '100,00' });
  const sale = api.call('sales.create', {
    items: [{ productId: product.id, quantity: 3 }],
    discount: '5,00',
    paymentMethod: 'dinheiro',
    amountPaid: '50,00',
  });

  assert.equal(sale.ok, true, JSON.stringify(sale.error));
  const data = sale.data.sale;
  assert.equal(data.subtotalCents, 3000);
  assert.equal(data.discountCents, 500);
  assert.equal(data.totalCents, 2500);
  assert.equal(data.changeCents, 2500);
  assert.equal(data.items[0].quantity, 3);

  const productAfter = api.call('products.get', { id: product.id }).data.product;
  assert.equal(productAfter.stock, 7);

  const session = api.call('cash.current', {}).data.session;
  assert.equal(session.expectedAmountCents, 10000 + 2500);
  assert.equal(session.salesCount, 1);
});

test('estoque insuficiente bloqueia a venda e informa o disponível', () => {
  const { api } = createApp();
  loginAdmin(api);
  const product = createProduct(api, { stock: 2 });
  api.call('cash.open', { openingAmount: '0' });

  const result = api.call('sales.create', {
    items: [{ productId: product.id, quantity: 5 }],
    paymentMethod: 'pix',
  });
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'ESTOQUE_INSUFICIENTE');
  assert.match(result.error.message, /disponível 2/);
  assert.equal(result.error.details.items[0].available, 2);
});

test('venda sem dinheiro não altera o saldo esperado da gaveta', () => {
  const { api } = createApp();
  loginAdmin(api);
  const product = createProduct(api, { price: '25,00' });
  api.call('cash.open', { openingAmount: '50,00' });

  const sale = api.call('sales.create', {
    items: [{ productId: product.id, quantity: 2 }],
    paymentMethod: 'pix',
  });
  assert.equal(sale.ok, true);
  assert.equal(sale.data.sale.totalCents, 5000);

  const session = api.call('cash.current', {}).data.session;
  assert.equal(session.expectedAmountCents, 5000);
  assert.equal(session.salesTotalCents, 5000);
});

test('cancelamento restaura estoque, estorna caixa e é restrito ao administrador', () => {
  const { api } = createApp();
  loginAdmin(api);
  const product = createProduct(api, { price: '10,00', stock: 10 });
  api.call('cash.open', { openingAmount: '0' });
  const sale = api.call('sales.create', {
    items: [{ productId: product.id, quantity: 4 }],
    paymentMethod: 'dinheiro',
    amountPaid: '40,00',
  }).data.sale;

  // Operador não pode cancelar.
  loginOperador(api);
  const denied = api.call('sales.cancel', { id: sale.id, reason: 'cliente desistiu' });
  assert.equal(denied.ok, false);
  assert.equal(denied.error.code, 'PERMISSAO_NEGADA');

  loginAdmin(api);
  const canceled = api.call('sales.cancel', { id: sale.id, reason: 'cliente desistiu da compra' });
  assert.equal(canceled.ok, true, JSON.stringify(canceled.error));
  assert.equal(canceled.data.sale.status, 'cancelada');

  const productAfter = api.call('products.get', { id: product.id }).data.product;
  assert.equal(productAfter.stock, 10);

  const session = api.call('cash.current', {}).data.session;
  assert.equal(session.expectedAmountCents, 0);
  assert.equal(session.cashSalesCents + session.cancelamentosCents * -1, 0);
});

test('fechamento de caixa calcula sobra e falta', () => {
  const { api } = createApp();
  loginAdmin(api);
  const product = createProduct(api, { price: '20,00', stock: 10 });
  api.call('cash.open', { openingAmount: '100,00' });
  api.call('sales.create', {
    items: [{ productId: product.id, quantity: 2 }],
    paymentMethod: 'dinheiro',
    amountPaid: '40,00',
  });
  api.call('cash.sangria', { amount: '30,00', description: 'Depósito bancário' });

  const session = api.call('cash.current', {}).data.session;
  assert.equal(session.expectedAmountCents, 10000 + 4000 - 3000);

  const closed = api.call('cash.close', { countedAmount: '105,00', notes: 'Conferência do turno' });
  assert.equal(closed.ok, true, JSON.stringify(closed.error));
  assert.equal(closed.data.session.expectedAmountCents, 11000);
  assert.equal(closed.data.session.countedAmountCents, 10500);
  assert.equal(closed.data.session.differenceCents, -500);

  const afterClose = api.call('cash.current', {}).data.session;
  assert.equal(afterClose, null);

  const reopen = api.call('cash.open', { openingAmount: '0' });
  assert.equal(reopen.ok, true);
});

test('sangria maior que o saldo em dinheiro é bloqueada', () => {
  const { api } = createApp();
  loginAdmin(api);
  api.call('cash.open', { openingAmount: '50,00' });
  const result = api.call('cash.sangria', { amount: '80,00', description: 'Retirada' });
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'SALDO_INSUFICIENTE');
});

test('relatórios consolidam vendas do período e ignoram canceladas', () => {
  const { api } = createApp();
  loginAdmin(api);
  const product = createProduct(api, { price: '10,00', stock: 50, cost: '6,00' });
  api.call('cash.open', { openingAmount: '0' });

  api.call('sales.create', { items: [{ productId: product.id, quantity: 2 }], paymentMethod: 'dinheiro', amountPaid: '20,00' });
  api.call('sales.create', { items: [{ productId: product.id, quantity: 1 }], paymentMethod: 'pix' });
  const toCancel = api.call('sales.create', {
    items: [{ productId: product.id, quantity: 5 }],
    paymentMethod: 'debito',
  }).data.sale;
  api.call('sales.cancel', { id: toCancel.id, reason: 'erro de digitação do operador' });

  const dashboard = api.call('dashboard.summary', {}).data;
  assert.equal(dashboard.today.count, 2);
  assert.equal(dashboard.today.totalCents, 3000);
  assert.equal(dashboard.month.canceledCount, 1);
  assert.equal(dashboard.payments.length, 2);

  const report = api.call('reports.period', {}).data;
  assert.equal(report.summary.count, 2);
  assert.equal(report.summary.totalCents, 3000);
  assert.equal(report.summary.profitCents, 3000 - 1800);
  assert.equal(report.users_note, undefined);
});

test('cliente com venda não é excluído, apenas desativado', () => {
  const { api } = createApp();
  loginAdmin(api);
  const product = createProduct(api);
  const customer = api.call('customers.create', { name: 'Maria de Souza', document: '111.222.333-44' }).data.customer;
  api.call('cash.open', { openingAmount: '0' });
  api.call('sales.create', {
    items: [{ productId: product.id, quantity: 1 }],
    customerId: customer.id,
    paymentMethod: 'dinheiro',
    amountPaid: '20,00',
  });

  const removed = api.call('customers.remove', { id: customer.id });
  assert.equal(removed.ok, true);
  assert.equal(removed.data.deleted, false);
  const after = api.call('customers.get', { id: customer.id }).data.customer;
  assert.equal(after.active, false);
  assert.equal(after.purchases, 1);
});

test('último administrador não pode ser desativado', () => {
  const { api } = createApp();
  const admin = loginAdmin(api);
  const result = api.call('admin.users.update', { id: admin.id, active: false });
  assert.equal(result.ok, false);
  assert.ok(['OPERACAO_BLOQUEADA', 'ULTIMO_ADMIN'].includes(result.error.code));
});

test('troca de senha exige senha atual correta', () => {
  const { api } = createApp();
  loginAdmin(api);
  const wrong = api.call('auth.changePassword', { currentPassword: 'errada', newPassword: 'nova123' });
  assert.equal(wrong.ok, false);

  const ok = api.call('auth.changePassword', { currentPassword: 'admin', newPassword: 'nova123' });
  assert.equal(ok.ok, true);

  api.logout();
  assert.equal(api.login({ username: 'admin', password: 'nova123' }).ok, true);
  assert.equal(api.login({ username: 'admin', password: 'admin' }).ok, false);
});

test('comprovante traz dados da loja, itens e troco', () => {
  const { api } = createApp();
  loginAdmin(api);
  const product = createProduct(api, { price: '7,50' });
  api.call('cash.open', { openingAmount: '0' });
  const sale = api.call('sales.create', {
    items: [{ productId: product.id, quantity: 2 }],
    paymentMethod: 'dinheiro',
    amountPaid: '20,00',
  }).data.sale;

  const receipt = api.call('sales.receipt', { id: sale.id }).data.receipt;
  assert.equal(receipt.store.name.length > 0, true);
  assert.equal(receipt.sale.items.length, 1);
  assert.equal(receipt.sale.totalCents, 1500);
  assert.equal(receipt.sale.changeCents, 500);
});

test('configurações só podem ser alteradas por administrador', () => {
  const { api } = createApp();
  loginOperador(api);
  assert.equal(api.call('settings.update', { store_name: 'Outro nome' }).error.code, 'PERMISSAO_NEGADA');

  loginAdmin(api);
  const updated = api.call('settings.update', { store_name: 'Mercadinho Central' });
  assert.equal(updated.ok, true);
  assert.equal(updated.data.settings.store_name, 'Mercadinho Central');
});
