import { h, mount } from '../dom.js';
import { icon } from '../icons.js';
import { api, errorMessage } from '../api.js';
import { toast } from '../components/toast.js';
import { printNode } from '../print.js';
import { emptyState, pageHead } from '../components/ui.js';
import * as fmt from '../format.js';

/**
 * Comprovante não fiscal dimensionado para bobina térmica de 80 mm.
 * A impressão usa a área #print-root (ver print.css).
 */

export async function render(host, ctx) {
  const id = Number(ctx.params?.id || 0);

  mount(host, h('div', { class: 'empty' }, 'Carregando comprovante…'));

  let receipt;
  try {
    if (!id) {
      const { sale } = await api.call('sales.last', {}, { silent: true });
      if (!sale) {
        mount(
          host,
          emptyState({
            iconName: 'receipt',
            title: 'Nenhuma venda para exibir',
            text: 'Registre uma venda na frente de caixa para gerar o comprovante.',
            action: h('button', { class: 'btn btn--primary', type: 'button', onClick: () => ctx.navigate('venda') }, icon('cart', { size: 16 }), 'Abrir frente de caixa'),
          }),
        );
        return;
      }
      const data = await api.call('sales.receipt', { id: sale.id });
      receipt = data.receipt;
    } else {
      const data = await api.call('sales.receipt', { id });
      receipt = data.receipt;
    }
  } catch (error) {
    mount(
      host,
      emptyState({
        iconName: 'alert',
        title: 'Não foi possível carregar o comprovante',
        text: errorMessage(error),
        action: h('button', { class: 'btn btn--outline', type: 'button', onClick: () => ctx.navigate('historico') }, 'Ir para o histórico'),
      }),
    );
    return;
  }

  const paper = receiptPaper(receipt);

  mount(
    host,
    pageHead({
      eyebrow: receipt.sale.number,
      title: 'Comprovante da venda',
      sub: `${receipt.sale.dateLabel} às ${receipt.sale.timeLabel} • ${receipt.sale.userName}`,
      actions: [
        h(
          'button',
          { class: 'btn btn--outline', type: 'button', onClick: () => ctx.navigate('historico') },
          icon('arrowLeft', { size: 16 }),
          'Histórico',
        ),
        h(
          'button',
          { class: 'btn btn--outline', type: 'button', onClick: () => ctx.navigate('venda') },
          icon('cart', { size: 16 }),
          'Nova venda',
        ),
        h(
          'button',
          { class: 'btn btn--primary', type: 'button', onClick: () => print(paper) },
          icon('printer', { size: 16 }),
          'Imprimir',
        ),
      ],
    }),
    h(
      'div',
      { class: 'grid', style: { gridTemplateColumns: 'minmax(0, 1fr) minmax(300px, 360px)', alignItems: 'start', gap: '18px' } },
      h(
        'div',
        { class: 'card' },
        h(
          'div',
          { class: 'card__head' },
          h(
            'div',
            null,
            h('div', { class: 'card__title' }, icon('printer', { size: 18 }), 'Pré-visualização'),
            h('div', { class: 'card__sub' }, 'Bobina térmica 80 mm • comprovante não fiscal'),
          ),
          h('span', { class: 'chip chip--outline' }, '80 mm'),
        ),
        h('div', { class: 'card__body' }, h('div', { class: 'receipt' }, paper)),
      ),
      h(
        'div',
        { class: 'stack' },
        summaryCard(receipt, ctx),
        printTips(),
      ),
    ),
  );

  function print(node) {
    const result = printNode(node);
    if (result.ok) {
      toast.info('Impressão enviada', 'Selecione a impressora térmica de 80 mm na janela do Windows.');
    } else {
      toast.warning('Não foi possível imprimir', result.error || '');
    }
  }
}

/** Monta o "papel" do comprovante. */
export function receiptPaper(receipt) {
  const { store: shop, sale, footer, issuedAtLabel } = receipt;
  const line = () => h('hr', { class: 'receipt__rule' });
  const row = (label, value, className = '') =>
    h('div', { class: `receipt__row ${className}`.trim() }, h('span', null, label), h('span', null, value));

  return h(
    'div',
    { class: 'receipt__paper' },
    h(
      'div',
      { class: 'receipt__store' },
      h('strong', null, shop.name),
      shop.document ? h('span', null, shop.document) : null,
      shop.address ? h('span', null, shop.address) : null,
      shop.phone ? h('span', null, `Tel: ${shop.phone}`) : null,
    ),
    line(),
    h('div', { class: 'receipt__center' }, 'COMPROVANTE NÃO FISCAL'),
    h('div', { class: 'receipt__center' }, `Venda ${sale.shortNumber} • ${sale.dateLabel} ${sale.timeLabel}`),
    line(),
    h(
      'div',
      { class: 'receipt__rows' },
      sale.items.length
        ? h(
            'div',
            null,
            ...sale.items.map((item) =>
              h(
                'div',
                { class: 'receipt__row receipt__row--item' },
                h(
                  'span',
                  { class: 'receipt__item-name' },
                  `${item.quantityLabel} ${item.productName}`,
                ),
                h('span', null, item.total),
              ),
            ),
          )
        : h('div', { class: 'receipt__center' }, 'Sem itens'),
    ),
    line(),
    row('Subtotal', sale.subtotal),
    sale.discountCents ? row('Desconto', `- ${sale.discount}`) : null,
    h('div', { class: 'receipt__row receipt__total' }, h('span', null, 'TOTAL'), h('span', null, sale.total)),
    line(),
    row('Pagamento', sale.paymentLabel),
    sale.changeCents ? row('Recebido', sale.amountPaid) : null,
    sale.changeCents ? row('Troco', sale.change) : null,
    line(),
    row('Cliente', sale.customerName),
    row('Operador', sale.userName),
    line(),
    shop.slogan ? h('div', { class: 'receipt__center' }, shop.slogan) : null,
    h('div', { class: 'receipt__center' }, footer || ''),
    h('div', { class: 'receipt__center', style: { marginTop: '4px' } }, `Emitido em ${issuedAtLabel}`),
    barcode(sale.number),
  );
}

/** Desenho simples de código de barras a partir do número da venda. */
function barcode(text) {
  const seed = String(text).split('').map((char) => char.charCodeAt(0));
  const bars = [];
  seed.forEach((code, index) => {
    const count = 3 + (code % 3);
    for (let i = 0; i < count; i += 1) {
      bars.push(h('i', { style: { height: `${18 + ((code + i + index) % 12)}px` } }));
    }
  });
  return h('div', { class: 'receipt__barcode', 'aria-hidden': 'true' }, ...bars);
}

function summaryCard(receipt, ctx) {
  const sale = receipt.sale;
  return h(
    'div',
    { class: 'card' },
    h(
      'div',
      { class: 'card__head' },
      h(
        'div',
        null,
        h('div', { class: 'card__title' }, icon('receipt', { size: 18 }), 'Resumo da venda'),
        h('div', { class: 'card__sub' }, `${sale.itemCount} item(ns) • ${sale.paymentLabel}`),
      ),
    ),
    h(
      'div',
      { class: 'card__body' },
      h(
        'div',
        { class: 'stack', style: { gap: '8px' } },
        h('div', { class: 'total-row' }, h('span', null, 'Cliente'), h('span', null, sale.customerName)),
        h('div', { class: 'total-row' }, h('span', null, 'Operador'), h('span', null, sale.userName)),
        h('div', { class: 'total-row' }, h('span', null, 'Data'), h('span', null, `${sale.dateLabel} ${sale.timeLabel}`)),
        h('div', { class: 'total-row' }, h('span', null, 'Situação'), h('span', null, sale.statusLabel)),
        h('hr', { class: 'divider' }),
        h('div', { class: 'total-row' }, h('span', null, 'Subtotal'), h('span', null, sale.subtotal)),
        h('div', { class: 'total-row total-row--discount' }, h('span', null, 'Desconto'), h('span', null, sale.discount)),
        h('div', { class: 'total-row total-row--grand' }, h('span', null, 'Total'), h('span', null, sale.total)),
        sale.changeCents ? h('div', { class: 'total-row' }, h('span', null, 'Troco'), h('span', null, sale.change)) : null,
      ),
    ),
  );
}

function printTips() {
  return h(
    'div',
    { class: 'card card--tinted' },
    h(
      'div',
      { class: 'card__body' },
      h(
        'div',
        { class: 'stack', style: { gap: '8px' } },
        h('div', { class: 'eyebrow neutral' }, 'Dica de impressão'),
        h(
          'p',
          { class: 'card__sub', style: { marginTop: '0', lineHeight: '1.6' } },
          'Na janela de impressão, escolha a impressora térmica (EPSON, Daruma, Elgin ou Bematech), papel de 80 mm e escalonamento 100%. Para reimprimir, abra a venda no histórico.',
        ),
      ),
    ),
  );
}
