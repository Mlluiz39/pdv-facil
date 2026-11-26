/**
 * Impressão.
 *
 * Dois modos:
 *  - `receipt`  → comprovante em bobina térmica de 80 mm (padrão do print.css)
 *  - `document` → conteúdo de tela (relatórios) em A4, com cabeçalho
 *
 * O conteúdo é clonado para `#print-root`; o `print.css` esconde a aplicação
 * e mostra apenas essa área durante a impressão.
 */

let overrideEl = null;

function clearOverride() {
  if (overrideEl) {
    overrideEl.remove();
    overrideEl = null;
  }
}

/**
 * @param {HTMLElement} node
 * @param {{mode?: 'receipt'|'document'}} [options]
 * @returns {{ok: boolean, error?: string}}
 */
export function printNode(node, { mode = 'receipt' } = {}) {
  const printRoot = document.getElementById('print-root');
  if (!printRoot) return { ok: false, error: 'Área de impressão indisponível.' };
  if (!node) return { ok: false, error: 'Nada para imprimir.' };

  clearOverride();
  if (mode === 'document') {
    // Sobrescreve o tamanho de página (o print.css é otimizado para 80 mm).
    overrideEl = document.createElement('style');
    overrideEl.textContent =
      '@page { size: A4 portrait; margin: 12mm } .receipt__paper { width: auto !important; padding: 0 !important }';
    document.head.appendChild(overrideEl);
  }

  printRoot.replaceChildren(node.cloneNode(true));

  const cleanup = () => {
    printRoot.replaceChildren();
    clearOverride();
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);

  window.setTimeout(() => {
    window.print();
    // Alguns drivers não emitem `afterprint`.
    window.setTimeout(cleanup, 2500);
  }, 60);

  return { ok: true };
}

/**
 * Monta a folha de um documento de tela (relatório) com cabeçalho e data.
 * @param {HTMLElement} content
 * @param {{title: string, subtitle?: string}} [meta]
 * @returns {HTMLElement}
 */
export function buildPrintDocument(content, meta = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'print-doc';
  wrap.style.cssText = 'font-family: Inter, system-ui, sans-serif; color: #111; padding: 0 2mm';

  if (meta.title) {
    const header = document.createElement('div');
    header.style.cssText = 'display:flex;justify-content:space-between;align-items:flex-end;gap:12px;margin-bottom:12px;border-bottom:1px solid #ccc;padding-bottom:8px';
    const left = document.createElement('div');
    const strong = document.createElement('strong');
    strong.style.cssText = 'font-size:16px';
    strong.textContent = meta.title;
    left.appendChild(strong);
    if (meta.subtitle) {
      const sub = document.createElement('div');
      sub.style.cssText = 'font-size:11px;color:#555;margin-top:2px';
      sub.textContent = meta.subtitle;
      left.appendChild(sub);
    }
    const right = document.createElement('div');
    right.style.cssText = 'font-size:11px;color:#555;text-align:right';
    right.textContent = new Date().toLocaleString('pt-BR');
    header.append(left, right);
    wrap.appendChild(header);
  }

  const clone = content.cloneNode(true);
  // Remove elementos exclusivos da tela.
  clone.querySelectorAll('.no-print, button, .toasts').forEach((el) => el.remove());
  clone.style.padding = '0';
  wrap.appendChild(clone);
  return wrap;
}

/**
 * Busca o comprovante de uma venda e imprime.
 * @param {{call: Function}} api
 * @param {number} saleId
 * @param {(receipt: object) => HTMLElement} buildPaper
 */
export async function printSaleReceipt(api, saleId, buildPaper) {
  const { receipt } = await api.call('sales.receipt', { id: saleId });
  return printNode(buildPaper(receipt));
}
