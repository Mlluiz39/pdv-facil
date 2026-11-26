'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { parseMoney, formatMoney, formatMoneyInput, parseQuantity, formatQuantity, lineTotal } = require('../src/util/money');
const { normalizePeriod, addDays, startOfMonth, endOfMonth, formatDate, formatDateTime, minutesBetween, formatDuration } = require('../src/util/datetime');
const { hashPassword, verifyPassword, validatePasswordStrength } = require('../src/util/password');
const { toWireError, AppError } = require('../src/util/errors');

/** Testes das funções utilitárias (valores monetários, datas, senhas). */

test('parseMoney aceita os formatos que o operador digita', () => {
  assert.equal(parseMoney('12,50'), 1250);
  assert.equal(parseMoney('12.50'), 1250);
  assert.equal(parseMoney('R$ 1.234,56'), 123456);
  assert.equal(parseMoney('1234'), 123400);
  assert.equal(parseMoney('0,05'), 5);
  assert.equal(parseMoney(''), 0);
  assert.equal(parseMoney(null), 0);
  assert.equal(parseMoney(12.5), 1250);
  assert.equal(parseMoney('-3,10'), -310);
});

test('parseMoney rejeita textos sem número', () => {
  assert.throws(() => parseMoney('abc', 'preço'), /preço informado é inválido/);
});

test('formatMoney e formatMoneyInput formatam no padrão brasileiro', () => {
  assert.equal(formatMoney(0), 'R$ 0,00');
  assert.equal(formatMoney(5), 'R$ 0,05');
  assert.equal(formatMoney(123456), 'R$ 1.234,56');
  assert.equal(formatMoney(-2500), '-R$ 25,00');
  assert.equal(formatMoneyInput(1250), '12,50');
});

test('quantidades fracionadas (venda por peso)', () => {
  assert.equal(parseQuantity('1,5'), 1.5);
  assert.equal(parseQuantity('0.750'), 0.75);
  assert.equal(formatQuantity(2), '2');
  assert.equal(formatQuantity(1.5), '1,5');
  assert.equal(formatQuantity(1.5, 'KG'), '1,5 KG');
  assert.equal(formatQuantity(0.125), '0,125');
});

test('lineTotal arredonda apenas o resultado final', () => {
  assert.equal(lineTotal(2790, 3), 8370);
  assert.equal(lineTotal(4490, 0.234), 1051); // 1.050,66 → 1.051
  assert.equal(lineTotal(1000, 2, 300), 1700);
});

test('normalizePeriod aceita intervalo invertido e vazio', () => {
  assert.deepEqual(normalizePeriod({ from: '2026-11-10', to: '2026-11-20' }), {
    from: '2026-11-10',
    to: '2026-11-20',
    fromDateTime: '2026-11-10 00:00:00',
    toDateTime: '2026-11-20 23:59:59',
  });
  const inverted = normalizePeriod({ from: '2026-11-20', to: '2026-11-10' });
  assert.equal(inverted.from, '2026-11-10');
  assert.equal(inverted.to, '2026-11-20');

  const todayOnly = normalizePeriod({});
  assert.equal(todayOnly.from, todayOnly.to);
});

test('helpers de data: somas, limites do mês e formatação', () => {
  assert.equal(addDays('2026-11-30', 1), '2026-12-01');
  assert.equal(addDays('2026-01-01', -1), '2025-12-31');
  assert.equal(startOfMonth('2026-11-26'), '2026-11-01');
  assert.equal(endOfMonth('2026-11-26'), '2026-11-30');
  assert.equal(endOfMonth('2026-02-10'), '2026-02-28');
  assert.equal(endOfMonth('2028-02-10'), '2028-02-29');
  assert.equal(formatDate('2026-11-26'), '26/11/2026');
  assert.equal(formatDateTime('2026-11-26 14:32:10'), '26/11 14:32');
  assert.equal(formatDateTime('2026-11-26 14:32:10', { withYear: true, withSeconds: true }), '26/11/2026 14:32:10');
  assert.equal(minutesBetween('2026-11-26 10:00:00', '2026-11-26 12:30:00'), 150);
  assert.equal(formatDuration(150), '2h 30min');
  assert.equal(formatDuration(45), '45min');
});

test('senhas usam scrypt com salt e verificam corretamente', () => {
  const hash = hashPassword('senhaSegura1');
  assert.match(hash, /^scrypt\$\d+\$\d+\$\d+\$[0-9a-f]+\$[0-9a-f]+$/);
  assert.equal(verifyPassword('senhaSegura1', hash), true);
  assert.equal(verifyPassword('senhaErrada', hash), false);
  assert.equal(verifyPassword('senhaSegura1', 'hash-invalido'), false);

  const outro = hashPassword('senhaSegura1');
  assert.notEqual(hash, outro, 'salt diferente deve gerar hash diferente');

  assert.match(validatePasswordStrength('123'), /pelo menos 4/);
  assert.equal(validatePasswordStrength('1234'), null);
});

test('toWireError traduz erros de negócio e de banco', () => {
  const business = toWireError(new AppError('X', 'mensagem clara'));
  assert.equal(business.ok, false);
  assert.equal(business.error.code, 'X');
  assert.equal(business.error.message, 'mensagem clara');

  const unique = toWireError(Object.assign(new Error('UNIQUE constraint failed: products.barcode'), { code: 'ERR_SQLITE_ERROR' }));
  assert.equal(unique.error.code, 'REGISTRO_DUPLICADO');
  assert.match(unique.error.message, /código de barras/);

  const fk = toWireError(Object.assign(new Error('FOREIGN KEY constraint failed'), { code: 'ERR_SQLITE_ERROR' }));
  assert.equal(fk.error.code, 'REGISTRO_EM_USO');

  const generic = toWireError(new Error('boom'));
  assert.equal(generic.error.code, 'ERRO_INTERNO');
  assert.equal(generic.error.details.raw, 'boom');
});
