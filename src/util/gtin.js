'use strict';

/**
 * Inteligência sobre códigos de barras de varejo (GS1).
 *
 * O que um EAN-13 REALMENTE contém: apenas o GTIN (identificador).
 *   [ prefixo do país/empresa ][ código do item ][ dígito verificador ]
 * Não há nome, preço, peso ou estoque dentro do código.
 *
 * O que dá para extrair localmente (offline):
 *   - validade do dígito verificador (pega erro de digitação/leitura);
 *   - faixa de prefixo: país, uso interno da loja (20–29), peso variável (02),
 *     cupom, livro, caixa/fardo (GTIN-14);
 *   - o prefixo da empresa (mas a razão social só existe na base da GS1).
 *
 * O que NÃO dá para extrair: preço e descrição. O preço é escolha da loja
 * (está na gôndola e no sistema, não na embalagem impressa em código).
 */

/** Faixas de prefixo GS1 (primeiros 3 dígitos) mais relevantes. */
const COUNTRY_RANGES = [
  [0, 19, 'Estados Unidos / Canadá'],
  [20, 29, 'Uso interno da loja'],
  [30, 39, 'Estados Unidos (medicamentos)'],
  [40, 49, 'Uso restrito GS1'],
  [50, 59, 'Cupons'],
  [60, 139, 'Estados Unidos / Canadá'],
  [200, 299, 'Uso interno da loja'],
  [300, 379, 'França'],
  [380, 380, 'Bulgária'],
  [383, 383, 'Eslovênia'],
  [385, 385, 'Croácia'],
  [387, 387, 'Bósnia e Herzegovina'],
  [389, 389, 'Montenegro'],
  [400, 440, 'Alemanha'],
  [450, 459, 'Japão'],
  [460, 469, 'Rússia'],
  [470, 470, 'Quirguistão'],
  [471, 471, 'Taiwan'],
  [474, 474, 'Estônia'],
  [475, 475, 'Letônia'],
  [476, 476, 'Azerbaijão'],
  [477, 477, 'Lituânia'],
  [478, 478, 'Uzbequistão'],
  [479, 479, 'Sri Lanka'],
  [480, 480, 'Filipinas'],
  [481, 481, 'Belarus'],
  [482, 482, 'Ucrânia'],
  [484, 484, 'Moldávia'],
  [485, 485, 'Armênia'],
  [486, 486, 'Geórgia'],
  [487, 487, 'Cazaquistão'],
  [489, 489, 'Hong Kong'],
  [490, 499, 'Japão'],
  [500, 509, 'Reino Unido'],
  [520, 520, 'Grécia'],
  [528, 528, 'Líbano'],
  [529, 529, 'Chipre'],
  [531, 531, 'Macedônia do Norte'],
  [535, 535, 'Malta'],
  [539, 539, 'Irlanda'],
  [540, 549, 'Bélgica / Luxemburgo'],
  [560, 560, 'Portugal'],
  [569, 569, 'Islândia'],
  [570, 579, 'Dinamarca'],
  [590, 590, 'Polônia'],
  [594, 594, 'Romênia'],
  [599, 599, 'Hungria'],
  [600, 601, 'África do Sul'],
  [603, 603, 'Gana'],
  [608, 608, 'Bahrein'],
  [609, 609, 'Maurício'],
  [611, 611, 'Marrocos'],
  [613, 613, 'Argélia'],
  [616, 616, 'Quênia'],
  [618, 618, 'Costa do Marfim'],
  [619, 619, 'Tunísia'],
  [621, 621, 'Síria'],
  [622, 622, 'Egito'],
  [624, 624, 'Líbia'],
  [625, 625, 'Jordânia'],
  [626, 626, 'Irã'],
  [627, 627, 'Kuwait'],
  [628, 628, 'Arábia Saudita'],
  [629, 629, 'Emirados Árabes Unidos'],
  [640, 649, 'Finlândia'],
  [690, 699, 'China'],
  [700, 709, 'Noruega'],
  [729, 729, 'Israel'],
  [730, 739, 'Suécia'],
  [740, 740, 'Guatemala'],
  [741, 741, 'El Salvador'],
  [742, 742, 'Honduras'],
  [743, 743, 'Nicarágua'],
  [744, 744, 'Costa Rica'],
  [745, 745, 'Panamá'],
  [746, 746, 'República Dominicana'],
  [750, 750, 'México'],
  [754, 755, 'Canadá'],
  [759, 759, 'Venezuela'],
  [760, 769, 'Suíça'],
  [770, 770, 'Colômbia'],
  [773, 773, 'Uruguai'],
  [775, 775, 'Peru'],
  [777, 777, 'Bolívia'],
  [778, 779, 'Argentina'],
  [780, 780, 'Chile'],
  [784, 784, 'Paraguai'],
  [786, 786, 'Equador'],
  [789, 790, 'Brasil'],
  [800, 839, 'Itália'],
  [840, 849, 'Espanha'],
  [850, 850, 'Cuba'],
  [858, 858, 'Eslováquia'],
  [859, 859, 'República Tcheca'],
  [860, 860, 'Sérvia'],
  [865, 865, 'Mongólia'],
  [867, 867, 'Coreia do Norte'],
  [868, 869, 'Turquia'],
  [870, 879, 'Holanda'],
  [880, 880, 'Coreia do Sul'],
  [885, 885, 'Tailândia'],
  [888, 888, 'Singapura'],
  [890, 890, 'Índia'],
  [893, 893, 'Vietnã'],
  [896, 896, 'Paquistão'],
  [899, 899, 'Indonésia'],
  [900, 919, 'Áustria'],
  [930, 939, 'Austrália'],
  [940, 949, 'Nova Zelândia'],
  [955, 955, 'Malásia'],
  [958, 958, 'Macau'],
];

/** Remove separadores; mantém apenas caracteres válidos. */
function compact(code) {
  return String(code ?? '')
    .trim()
    .replace(/[\s\-.]/g, '')
    .toUpperCase();
}

/** Apenas dígitos? */
function isNumeric(text) {
  return /^\d+$/.test(text);
}

/**
 * Calcula o dígito verificador (módulo 10, pesos 3/1 da direita para a esquerda).
 * @param {string} base dígitos sem o verificador
 * @returns {number|null}
 */
function computeCheckDigit(base) {
  const digits = String(base ?? '').replace(/\D/g, '');
  if (!digits) return null;
  let sum = 0;
  let weight = 3;
  for (let index = digits.length - 1; index >= 0; index -= 1) {
    sum += Number(digits[index]) * weight;
    weight = weight === 3 ? 1 : 3;
  }
  return (10 - (sum % 10)) % 10;
}

/** Verifica o dígito verificador do código completo. */
function isValidCheckDigit(code) {
  const digits = compact(code);
  if (!isNumeric(digits) || digits.length < 8) return false;
  const expected = computeCheckDigit(digits.slice(0, -1));
  return expected !== null && expected === Number(digits.slice(-1));
}

/** Formato provável do código. */
function detectFormat(code) {
  const digits = compact(code);
  if (!isNumeric(digits)) return 'personalizado';
  switch (digits.length) {
    case 8:
      return 'EAN-8';
    case 12:
      return 'UPC-A';
    case 13:
      return 'EAN-13';
    case 14:
      return 'GTIN-14';
    default:
      return 'personalizado';
  }
}

function countryFromPrefix(digits) {
  if (!isNumeric(digits) || digits.length < 3) return null;
  const prefix = Number(digits.slice(0, 3));
  const range = COUNTRY_RANGES.find(([start, end]) => prefix >= start && prefix <= end);
  return range ? { range: `${String(range[0]).padStart(3, '0')}–${String(range[1]).padStart(3, '0')}`, country: range[2] } : null;
}

/**
 * Classificação de uso do código (faixas reservadas da GS1).
 * @returns {{kind: string, label: string, hint: string}}
 */
function classify(digits, format) {
  if (format === 'personalizado') {
    return {
      kind: 'personalizado',
      label: 'Código próprio da loja',
      hint: 'Código criado pela loja (etiqueta interna). Só funciona aqui: não é um código de fabricante.',
    };
  }

  if (format === 'GTIN-14') {
    return {
      kind: 'logistica',
      label: 'GTIN-14 (caixa/fardo)',
      hint: 'Identifica a caixa fechada, não a unidade. Use o código do item unitário para vender no balcão.',
    };
  }

  const prefix3 = Number(digits.slice(0, 3));
  const prefix2 = Number(digits.slice(0, 2));

  // 020–029: peso variável (restrito) · 20–29 e 200–299: uso interno da loja
  if (prefix3 >= 20 && prefix3 <= 29) {
    return {
      kind: 'interno',
      label: 'Uso interno da loja',
      hint: 'Faixa reservada a etiquetas da própria loja (balança/PLU). O layout é definido pelo seu equipamento.',
    };
  }
  if (prefix3 >= 200 && prefix3 <= 299) {
    return {
      kind: 'interno',
      label: 'Uso interno da loja (200–299)',
      hint: 'Faixa reservada a etiquetas da loja, inclusive balanças. Pode conter PLU, peso ou valor conforme a configuração da balança.',
    };
  }
  if (prefix2 === 2) {
    return {
      kind: 'peso-variavel',
      label: 'Peso variável (restrito)',
      hint: 'Prefixo 02: usado por balanças com peso/preço embutido na etiqueta.',
    };
  }
  if ((prefix3 >= 981 && prefix3 <= 984) || prefix2 === 99) {
    return {
      kind: 'cupom',
      label: 'Cupom / voucher GS1',
      hint: 'Faixa usada para cupons e vales — normalmente não vira produto no PDV.',
    };
  }
  if (prefix3 === 978 || prefix3 === 979) {
    return { kind: 'livro', label: 'ISBN (livro)', hint: 'Faixa de livros (ISBN). Pode ser cadastrado normalmente.' };
  }

  return {
    kind: 'varejo',
    label: 'Código de fabricante (varejo)',
    hint: 'Identifica o produto no mundo todo, mas não guarda nome nem preço — esses dados são seus, no cadastro.',
  };
}

/**
 * Analisa um código lido/digitado.
 * @param {string} raw
 * @returns {{code: string, digits: string, format: string, numeric: boolean, valid: boolean,
 *            checkDigitOk: boolean|null, expectedCheckDigit: number|null,
 *            country: string|null, countryRange: string|null, kind: string, kindLabel: string,
 *            hint: string, size: number}}
 */
function analyze(raw) {
  const code = compact(raw);
  const digits = code.replace(/\D/g, '');
  const numeric = isNumeric(code);
  const format = detectFormat(code);
  const hasCheckDigit = ['EAN-8', 'UPC-A', 'EAN-13', 'GTIN-14'].includes(format);
  const expectedCheckDigit = hasCheckDigit ? computeCheckDigit(code.slice(0, -1)) : null;
  const checkDigitOk = hasCheckDigit ? expectedCheckDigit === Number(code.slice(-1)) : null;
  const isIsbn = Number(code.slice(0, 3)) === 978 || Number(code.slice(0, 3)) === 979;
  const geo = hasCheckDigit ? countryFromPrefix(code) : null;
  const classification = classify(digits, format);

  return {
    code,
    digits,
    format,
    numeric,
    size: code.length,
    valid: hasCheckDigit ? checkDigitOk === true : code.length >= 6,
    checkDigitOk,
    expectedCheckDigit,
    country: isIsbn ? 'Livro (ISBN)' : geo ? geo.country : null,
    countryRange: geo ? geo.range : null,
    kind: classification.kind,
    kindLabel: classification.label,
    hint: classification.hint,
  };
}

/** Rótulo curto para exibir ao operador. */
function describe(raw) {
  const info = analyze(raw);
  const parts = [info.format];
  if (info.country) parts.push(info.country);
  if (info.kind !== 'varejo') parts.push(info.kindLabel);
  if (info.checkDigitOk === false) parts.push('dígito verificador inválido');
  return parts.join(' • ');
}

module.exports = {
  analyze,
  describe,
  computeCheckDigit,
  isValidCheckDigit,
  detectFormat,
  countryFromPrefix,
  compact,
};
