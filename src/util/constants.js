'use strict';

/** Constantes compartilhadas entre serviços, IPC e interface. */

const ROLES = {
  admin: 'Administrador',
  operador: 'Operador',
};

const PAYMENT_METHODS = [
  { id: 'dinheiro', label: 'Dinheiro', short: 'Dinheiro', tone: 'green', change: true },
  { id: 'pix', label: 'PIX', short: 'PIX', tone: 'sky', change: false },
  { id: 'debito', label: 'Cartão de débito', short: 'Débito', tone: 'violet', change: false },
  { id: 'credito', label: 'Cartão de crédito', short: 'Crédito', tone: 'indigo', change: false },
  { id: 'voucher', label: 'Voucher / Vale', short: 'Voucher', tone: 'amber', change: false },
];

const PAYMENT_IDS = PAYMENT_METHODS.map((method) => method.id);

const UNITS = [
  { id: 'UN', label: 'Unidade (UN)' },
  { id: 'KG', label: 'Quilograma (KG)' },
  { id: 'G', label: 'Grama (G)' },
  { id: 'L', label: 'Litro (L)' },
  { id: 'ML', label: 'Mililitro (ML)' },
  { id: 'CX', label: 'Caixa (CX)' },
  { id: 'PCT', label: 'Pacote (PCT)' },
];

const STOCK_MOVEMENT_LABELS = {
  entrada: 'Entrada',
  saida: 'Saída',
  ajuste: 'Ajuste manual',
  inventario: 'Inventário',
  venda: 'Venda',
  cancelamento: 'Cancelamento de venda',
};

const SALE_STATUS_LABELS = {
  concluida: 'Concluída',
  cancelada: 'Cancelada',
};

/** Cores pastel usadas nas categorias/produtos (mesma paleta do design). */
const CATEGORY_COLORS = ['sky', 'amber', 'violet', 'green', 'pink', 'indigo', 'rose', 'teal'];

function paymentMethod(id) {
  return PAYMENT_METHODS.find((method) => method.id === id) || { id, label: id, short: id, tone: 'sky', change: false };
}

module.exports = {
  ROLES,
  PAYMENT_METHODS,
  PAYMENT_IDS,
  UNITS,
  STOCK_MOVEMENT_LABELS,
  SALE_STATUS_LABELS,
  CATEGORY_COLORS,
  paymentMethod,
};
