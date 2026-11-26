'use strict';

/**
 * Catálogo de demonstração usado somente na primeira execução.
 * Barcodes seguem o padrão EAN-13 com dígito verificador válido,
 * para que o leitor de código de barras funcione em testes reais.
 */

/** Calcula o dígito verificador EAN-13 de 12 dígitos. */
function ean13CheckDigit(base12) {
  const digits = String(base12).slice(0, 12).split('').map(Number);
  const sum = digits.reduce((acc, digit, index) => acc + digit * (index % 2 === 0 ? 1 : 3), 0);
  const check = (10 - (sum % 10)) % 10;
  return `${String(base12).slice(0, 12)}${check}`;
}

const categories = [
  { name: 'Bebidas', color: 'sky' },
  { name: 'Mercearia', color: 'amber' },
  { name: 'Limpeza', color: 'violet' },
  { name: 'Hortifruti', color: 'green' },
  { name: 'Padaria', color: 'pink' },
  { name: 'Frios e Laticínios', color: 'indigo' },
  { name: 'Higiene', color: 'rose' },
];

// [nome, categoria, preço (R$), custo (R$), estoque, estoque mínimo, unidade]
const products = [
  ['Arroz Branco Tipo 1 5kg', 'Mercearia', 27.9, 21.4, 48, 10, 'UN'],
  ['Feijão Carioca 1kg', 'Mercearia', 8.49, 6.1, 62, 15, 'UN'],
  ['Açúcar Refinado 1kg', 'Mercearia', 5.29, 3.9, 40, 12, 'UN'],
  ['Café Torrado e Moído 500g', 'Mercearia', 18.9, 14.2, 35, 10, 'UN'],
  ['Óleo de Soja 900ml', 'Mercearia', 7.19, 5.4, 24, 8, 'UN'],
  ['Macarrão Espaguete 500g', 'Mercearia', 4.39, 2.9, 55, 12, 'UN'],
  ['Leite Integral 1L', 'Frios e Laticínios', 5.49, 4.2, 72, 24, 'UN'],
  ['Queijo Mussarela (kg)', 'Frios e Laticínios', 44.9, 36.5, 6, 2, 'KG'],
  ['Presunto Cozido (kg)', 'Frios e Laticínios', 38.5, 29.9, 4.2, 2, 'KG'],
  ['Iogurte Natural 170g', 'Frios e Laticínios', 3.29, 2.1, 30, 10, 'UN'],
  ['Manteiga com Sal 200g', 'Frios e Laticínios', 12.9, 9.5, 14, 5, 'UN'],
  ['Pão Francês (kg)', 'Padaria', 16.9, 8.4, 12, 4, 'KG'],
  ['Pão de Forma Tradicional', 'Padaria', 9.49, 6.8, 9, 4, 'UN'],
  ['Bolo de Cenoura Fatia', 'Padaria', 6.5, 3.2, 12, 4, 'UN'],
  ['Refrigerante Cola 2L', 'Bebidas', 9.99, 7.1, 36, 12, 'UN'],
  ['Refrigerante Guaraná 2L', 'Bebidas', 8.79, 6.2, 28, 12, 'UN'],
  ['Água Mineral 500ml', 'Bebidas', 2.49, 1.1, 96, 24, 'UN'],
  ['Suco de Laranja 1L', 'Bebidas', 7.99, 5.6, 18, 6, 'UN'],
  ['Cerveja Lata 350ml', 'Bebidas', 3.79, 2.6, 120, 36, 'UN'],
  ['Energético 473ml', 'Bebidas', 9.49, 6.9, 16, 6, 'UN'],
  ['Banana Prata (kg)', 'Hortifruti', 6.99, 3.8, 8.5, 3, 'KG'],
  ['Tomate Italiano (kg)', 'Hortifruti', 8.49, 5.2, 6.2, 3, 'KG'],
  ['Batata Lavada (kg)', 'Hortifruti', 5.49, 3.1, 14.8, 5, 'KG'],
  ['Maçã Gala (kg)', 'Hortifruti', 9.9, 6.3, 7.4, 3, 'KG'],
  ['Detergente Neutro 500ml', 'Limpeza', 2.89, 1.7, 42, 12, 'UN'],
  ['Sabão em Pó 1kg', 'Limpeza', 14.9, 11.2, 20, 8, 'UN'],
  ['Água Sanitária 2L', 'Limpeza', 6.49, 4.3, 15, 6, 'UN'],
  ['Papel Higiênico 12 rolos', 'Higiene', 22.9, 17.4, 11, 5, 'UN'],
  ['Sabonete Glicerinado 90g', 'Higiene', 2.19, 1.2, 48, 12, 'UN'],
  ['Creme Dental 90g', 'Higiene', 4.99, 3.2, 26, 10, 'UN'],
  ['Desinfetante Lavanda 2L', 'Limpeza', 7.9, 5.5, 9, 6, 'UN'],
  ['Shampoo 325ml', 'Higiene', 16.9, 12.1, 8, 6, 'UN'],
];

const customers = [
  ['Maria Aparecida Souza', '123.456.789-00', '(11) 98877-1201', 'maria.souza@exemplo.com.br', 'Rua das Acácias, 120 - Jardim Aurora'],
  ['João Batista Ferreira', '234.567.890-11', '(11) 97654-3320', 'joao.ferreira@exemplo.com.br', 'Av. das Palmeiras, 890 - Centro'],
  ['Cooperativa Bom Preço', '12.345.678/0001-90', '(11) 3344-1200', 'compras@bompreco.com.br', 'Rua do Comércio, 45 - Vila Nova'],
  ['Fernanda Lima Costa', '345.678.901-22', '(11) 96543-8890', 'fernanda.costa@exemplo.com.br', 'Rua Sete de Setembro, 32'],
  ['Carlos Eduardo Ramos', '456.789.012-33', '(11) 95432-7761', 'carlos.ramos@exemplo.com.br', 'Rua Bahia, 210 - Bairro Industrial'],
];

/** @returns {Array<{name: string, color: string}>} */
function demoCategories() {
  return categories.map((category) => ({ ...category }));
}

/** @returns {Array<object>} produtos de demonstração com barcode válido */
function demoProducts() {
  return products.map(([name, category, price, cost, stock, minStock, unit], index) => ({
    name,
    category,
    priceCents: Math.round(price * 100),
    costCents: Math.round(cost * 100),
    stock,
    minStock,
    unit,
    barcode: ean13CheckDigit(789100000000 + index * 137),
  }));
}

/** @returns {Array<object>} clientes de demonstração */
function demoCustomers() {
  return customers.map(([name, document, phone, email, address]) => ({ name, document, phone, email, address }));
}

module.exports = { demoCategories, demoProducts, demoCustomers, ean13CheckDigit };
