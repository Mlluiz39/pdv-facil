'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { analyze, describe, computeCheckDigit, isValidCheckDigit, detectFormat } = require('../src/util/gtin');

/** Testes da leitura técnica de códigos de barras (GS1). */

test('dígito verificador EAN-13 é calculado e conferido', () => {
  // códigos reais de fabricantes brasileiros
  assert.equal(computeCheckDigit('789100031550'), 7);
  assert.equal(computeCheckDigit('789490001151'), 7);
  assert.equal(isValidCheckDigit('7891000315507'), true);
  // um dígito trocado quebra a validação (erro de digitação/leitura)
  assert.equal(isValidCheckDigit('7891000315506'), false);
});

test('detecta o formato pelo comprimento', () => {
  assert.equal(detectFormat('7891000315507'), 'EAN-13');
  assert.equal(detectFormat('12345670'), 'EAN-8');
  assert.equal(detectFormat('012345678905'), 'UPC-A');
  assert.equal(detectFormat('00012345600012'), 'GTIN-14');
  assert.equal(detectFormat('ABC-123'), 'personalizado');
});

test('identifica o país pelo prefixo GS1', () => {
  assert.equal(analyze('7891000315507').country, 'Brasil');
  assert.equal(analyze('7622300336737').country, 'Suíça');
  assert.equal(analyze('8410100000006').country, 'Espanha');
});

test('reconhece faixas reservadas (loja, cupom, livro, caixa)', () => {
  const interna = analyze('2123456789012');
  assert.equal(interna.kind, 'interno');
  assert.match(interna.kindLabel, /intern/i);

  const cupom = analyze('9812345678901');
  assert.equal(cupom.kind, 'cupom');

  const livro = analyze('9788535902778');
  assert.equal(livro.kind, 'livro');
  assert.equal(livro.country, 'Livro (ISBN)');

  const caixa = analyze('00012345600012');
  assert.equal(caixa.kind, 'logistica');
});

test('código livre da loja é aceito como personalizado', () => {
  const interno = analyze('balcao-01');
  assert.equal(interno.format, 'personalizado');
  assert.equal(interno.kind, 'personalizado');
  assert.equal(interno.valid, true, 'código interno com 6+ caracteres é aceitável');
});

test('describe resume o que o código é para o operador', () => {
  assert.match(describe('7891000315507'), /EAN-13 • Brasil/);
  assert.match(describe('7891000315506'), /inválido/);
});

test('análise sempre devolve os campos esperados', () => {
  const info = analyze(' 7891000315507 ');
  assert.equal(info.code, '7891000315507');
  assert.equal(info.checkDigitOk, true);
  assert.equal(info.expectedCheckDigit, 7);
  assert.equal(info.numeric, true);
  assert.ok(info.hint.length > 10);
  assert.equal(info.size, 13);
});
