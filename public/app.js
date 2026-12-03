// public/app.js — PDV Fácil
// Interface em React 18 (vendorizado localmente) para um caixa simples e offline.
(function () {
  'use strict';

  const { createElement: h, useState, useEffect, useMemo } = window.React;

  // ==========================================================================
  // Utilidades
  // ==========================================================================

  // --------------------------------------------------------------------------
  // Dinheiro: os números digitados entram pela direita, como centavos.
  // Ex.: 3 → 0,03 · 38 → 0,38 · 387 → 3,87 · 3871 → 38,71
  // --------------------------------------------------------------------------

  const numeroMoeda = valor => {
    if (typeof valor === 'number') return Number.isFinite(valor) ? valor : 0;
    let texto = String(valor ?? '').trim();
    if (!texto) return 0;
    texto = texto.replace(/[^\d,.-]/g, '');
    if (texto.includes(',')) texto = texto.replace(/\./g, '').replace(',', '.');
    const numero = Number(texto);
    return Number.isFinite(numero) ? numero : 0;
  };

  const textoMoeda = valor => {
    if (valor === '' || valor == null) return '';
    return numeroMoeda(valor).toLocaleString('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  };

  const mascararMoeda = digitos => {
    const limpo = String(digitos ?? '').replace(/\D/g, '').slice(0, 11);
    if (!limpo) return '';
    const centavos = limpo.slice(-2).padStart(2, '0');
    const inteiros = (limpo.slice(0, -2).replace(/^0+/, '') || '0').replace(
      /\B(?=(\d{3})+(?!\d))/g,
      '.'
    );
    return `${inteiros},${centavos}`;
  };

  const fmtMoeda = valor => {
    const num = numeroMoeda(valor);
    return num.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  };

  const fmtData = iso => {
    if (!iso) return '-';
    const [data] = String(iso).split('T');
    const [ano, mes, dia] = data.split('-');
    if (!ano || !mes || !dia) return iso;
    return `${dia}/${mes}/${ano}`;
  };

  const fmtDataLocal = iso => {
    if (!iso) return '-';
    try {
      return new Date(iso).toLocaleDateString('pt-BR');
    } catch {
      return fmtData(iso);
    }
  };

  const fmtDataHora = iso => {
    if (!iso) return '-';
    try {
      return new Date(iso).toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return iso;
    }
  };

  const fmtHora = iso => {
    if (!iso) return '-';
    try {
      return new Date(iso).toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '-';
    }
  };

  const fmtTamanho = bytes => {
    const valor = Number(bytes) || 0;
    if (valor < 1024) return `${valor} B`;
    const kb = valor / 1024;
    if (kb < 1024) return `${Math.max(1, Math.round(kb))} KB`;
    return `${(kb / 1024).toFixed(1)} MB`;
  };

  const tipoBackup = arquivo => {
    if (String(arquivo).startsWith('fechamento-')) return 'Fechamento de caixa';
    if (String(arquivo).startsWith('antes-')) return 'Antes de restaurar';
    return 'Automático';
  };

  const normalizar = valor =>
    String(valor ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();

  const isoLocal = data => {
    const d = data || new Date();
    const ano = d.getFullYear();
    const mes = String(d.getMonth() + 1).padStart(2, '0');
    const dia = String(d.getDate()).padStart(2, '0');
    return `${ano}-${mes}-${dia}`;
  };

  const intervalo = periodo => {
    const hoje = new Date();
    const de = new Date(hoje);
    const ate = new Date(hoje);
    if (periodo === 'ontem') {
      de.setDate(de.getDate() - 1);
      ate.setDate(ate.getDate() - 1);
    } else if (periodo === '7') {
      de.setDate(de.getDate() - 6);
    } else if (periodo === 'mes') {
      de.setDate(1);
    }
    return { de: isoLocal(de), ate: isoLocal(ate) };
  };

  const cn = (...partes) => partes.filter(Boolean).join(' ');
  const iniciais = nome =>
    String(nome || '?')
      .split(' ')
      .filter(Boolean)
      .map(p => p[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();

  const nomePerfil = perfil => (perfil === 'Admin' ? 'Administrador' : 'Operador');

  // Imagens locais para produtos sem foto (capa com a inicial, gerada na hora).
  const PALETA_CAPAS = [
    ['#FDE7D8', '#B84A1B'],
    ['#E3F2E8', '#1F7A4D'],
    ['#E4ECFB', '#244E9E'],
    ['#FBE8F1', '#A32B62'],
    ['#FBF2D7', '#7A5600'],
    ['#EDE7FA', '#5B3AA6'],
    ['#E0F2FE', '#0369A1'],
    ['#F3E8E2', '#7C3A1D'],
  ];

  const hashTexto = texto => {
    let hash = 0;
    for (let i = 0; i < texto.length; i++) {
      hash = (hash * 31 + texto.charCodeAt(i)) | 0;
    }
    return Math.abs(hash);
  };

  const imagemInicial = nome => {
    const texto = String(nome || '?').trim() || '?';
    const letra = texto[0].toUpperCase().replace(/[<>&"']/g, '');
    const [fundo, tinta] = PALETA_CAPAS[hashTexto(normalizar(texto)) % PALETA_CAPAS.length];
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">` +
      `<rect width="200" height="200" rx="26" fill="${fundo}"/>` +
      `<text x="100" y="124" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="82" font-weight="700" fill="${tinta}">${letra}</text>` +
      `</svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  };

  const imagemDoProduto = produto =>
    produto && produto.imagem ? produto.imagem : imagemInicial(produto && produto.nome);

  // Cliente HTTP com mensagens amigáveis.
  async function api(caminho, opcoes = {}) {
    const token = localStorage.getItem('pdv_token');
    const headers = {
      'Content-Type': 'application/json',
      ...(opcoes.headers || {}),
    };
    if (token) headers.Authorization = `Bearer ${token}`;

    let resposta;
    try {
      resposta = await fetch(caminho, { ...opcoes, headers });
    } catch {
      throw new Error('Não foi possível falar com o sistema. Verifique se ele está ligado.');
    }

    let dados = {};
    try {
      dados = await resposta.json();
    } catch {
      dados = {};
    }

    if (!resposta.ok) {
      if (resposta.status === 401 && caminho !== '/api/auth/login') {
        localStorage.removeItem('pdv_token');
        localStorage.removeItem('pdv_usuario');
        window.location.reload();
      }
      throw new Error(dados.erro || 'Não foi possível concluir. Tente novamente.');
    }

    return dados;
  }

  // ==========================================================================
  // Ícones (SVG local, sem depender de internet)
  // ==========================================================================

  const ICONES = {
    carrinho: [
      ['circle', { cx: 9, cy: 21, r: 1.6 }],
      ['circle', { cx: 19, cy: 21, r: 1.6 }],
      ['path', { d: 'M3 3h2l2.4 12.2a2 2 0 0 0 2 1.6h9.3a2 2 0 0 0 2-1.6L22 7H6' }],
    ],
    dinheiro: [
      ['rect', { x: 2, y: 6, width: 20, height: 12, rx: 2 }],
      ['circle', { cx: 12, cy: 12, r: 3 }],
      ['path', { d: 'M6 12h.01M18 12h.01' }],
    ],
    caixa: [
      ['path', { d: 'M21 8l-9-5-9 5 9 5 9-5z' }],
      ['path', { d: 'M3 8v8l9 5 9-5V8' }],
      ['path', { d: 'M12 13v8' }],
    ],
    recibo: [
      ['path', { d: 'M6 3h12v18l-3-2-3 2-3-2-3 2V3z' }],
      ['path', { d: 'M9 8h6M9 12h6M9 16h3' }],
    ],
    menu: [
      ['path', { d: 'M4 7h16M4 12h16M4 17h16' }],
    ],
    ajuda: [
      ['circle', { cx: 12, cy: 12, r: 9 }],
      ['path', { d: 'M9.2 9a3 3 0 0 1 5.7 1c0 2-2.8 2.4-2.8 4' }],
      ['path', { d: 'M12 17h.01' }],
    ],
    sair: [
      ['path', { d: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4' }],
      ['path', { d: 'M16 17l5-5-5-5M21 12H9' }],
    ],
    mais: [['path', { d: 'M12 5v14M5 12h14' }]],
    menos: [['path', { d: 'M5 12h14' }]],
    lixeira: [
      ['path', { d: 'M3 6h18' }],
      ['path', { d: 'M8 6V4h8v2' }],
      ['path', { d: 'M19 6l-1 15H6L5 6' }],
      ['path', { d: 'M10 11v6M14 11v6' }],
    ],
    impressora: [
      ['path', { d: 'M6 9V3h12v6' }],
      ['path', { d: 'M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2' }],
      ['rect', { x: 6, y: 14, width: 12, height: 7, rx: 1 }],
    ],
    check: [['path', { d: 'M5 13l4 4L19 7' }]],
    checkCircle: [
      ['circle', { cx: 12, cy: 12, r: 9 }],
      ['path', { d: 'M8 12l3 3 5-6' }],
    ],
    setaDireita: [['path', { d: 'M5 12h14M13 6l6 6-6 6' }]],
    setaEsquerda: [['path', { d: 'M19 12H5M11 6l-6 6 6 6' }]],
    setaCima: [['path', { d: 'M12 19V5M6 11l6-6 6 6' }]],
    setaBaixo: [['path', { d: 'M12 5v14M6 13l6 6 6-6' }]],
    busca: [
      ['circle', { cx: 11, cy: 11, r: 7 }],
      ['path', { d: 'M20 20l-4-4' }],
    ],
    camera: [
      ['path', { d: 'M4 8h3l2-3h6l2 3h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2z' }],
      ['circle', { cx: 12, cy: 13, r: 3.5 }],
    ],
    pix: [
      ['path', { d: 'M12 2l10 10-10 10L2 12z' }],
      ['path', { d: 'M7 12l5-5 5 5-5 5z' }],
    ],
    cartao: [
      ['rect', { x: 2, y: 5, width: 20, height: 14, rx: 2 }],
      ['path', { d: 'M2 10h20M6 15h3' }],
    ],
    usuario: [
      ['circle', { cx: 12, cy: 8, r: 4 }],
      ['path', { d: 'M4 21a8 8 0 0 1 16 0' }],
    ],
    usuarios: [
      ['circle', { cx: 9, cy: 8, r: 4 }],
      ['path', { d: 'M2 21a7 7 0 0 1 14 0' }],
      ['path', { d: 'M16 4a4 4 0 0 1 0 8' }],
      ['path', { d: 'M18 21a7 7 0 0 0-3-6' }],
    ],
    grafico: [
      ['path', { d: 'M3 21h18' }],
      ['path', { d: 'M6 21V11M12 21V4M18 21v-6' }],
    ],
    cadeado: [
      ['rect', { x: 4, y: 10, width: 16, height: 11, rx: 2 }],
      ['path', { d: 'M8 10V7a4 4 0 0 1 8 0v3' }],
      ['path', { d: 'M12 15v2' }],
    ],
    calendario: [
      ['rect', { x: 3, y: 5, width: 18, height: 16, rx: 2 }],
      ['path', { d: 'M16 3v4M8 3v4M3 11h18' }],
    ],
    lapis: [
      ['path', { d: 'M12 20h9' }],
      ['path', { d: 'M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z' }],
    ],
    foto: [
      ['rect', { x: 3, y: 3, width: 18, height: 18, rx: 2 }],
      ['circle', { cx: 8.5, cy: 8.5, r: 1.5 }],
      ['path', { d: 'M21 15l-5-5L5 21' }],
    ],
    x: [['path', { d: 'M6 6l12 12M18 6L6 18' }]],
    info: [
      ['circle', { cx: 12, cy: 12, r: 9 }],
      ['path', { d: 'M12 11v5M12 8h.01' }],
    ],
    alerta: [
      ['path', { d: 'M12 3l10 18H2z' }],
      ['path', { d: 'M12 9v5M12 17h.01' }],
    ],
    moeda: [
      ['circle', { cx: 12, cy: 12, r: 9 }],
      ['path', { d: 'M8 10h8M8 14h8M12 7v10' }],
    ],
    relogio: [
      ['circle', { cx: 12, cy: 12, r: 9 }],
      ['path', { d: 'M12 7v5l3 2' }],
    ],
    escudo: [
      ['path', { d: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z' }],
      ['path', { d: 'M9 12l2 2 4-4' }],
    ],
    carteira: [
      ['rect', { x: 3, y: 6, width: 18, height: 14, rx: 2 }],
      ['path', { d: 'M3 10h18' }],
      ['path', { d: 'M16 14h2' }],
    ],
    tendencia: [
      ['path', { d: 'M3 17l6-6 4 4 7-8' }],
      ['path', { d: 'M14 7h6v6' }],
    ],
    loja: [
      ['path', { d: 'M3 9l2-6h14l2 6' }],
      ['path', { d: 'M3 9h18v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z' }],
      ['path', { d: 'M8 15h3' }],
    ],
    sacola: [
      ['path', { d: 'M6 7h12l1 14H5L6 7z' }],
      ['path', { d: 'M9 7a3 3 0 0 1 6 0' }],
    ],
    abrirCaixa: [
      ['rect', { x: 3, y: 10, width: 18, height: 11, rx: 2 }],
      ['path', { d: 'M3 14h18' }],
      ['path', { d: 'M12 7V3M9 6l3-3 3 3' }],
    ],
  };

  function Icone({ nome, tamanho = 20, className }) {
    const formas = ICONES[nome] || ICONES.info;
    return h(
      'svg',
      {
        viewBox: '0 0 24 24',
        width: tamanho,
        height: tamanho,
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 2,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        className,
        'aria-hidden': 'true',
      },
      formas.map(([tag, props], indice) => h(tag, { key: indice, ...props }))
    );
  }

  // ==========================================================================
  // Componentes de apoio
  // ==========================================================================

  function Modal({ aberto, titulo, subtitulo, onClose, children, footer, tamanho }) {
    useEffect(() => {
      if (!aberto) return undefined;
      const overflowAnterior = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      const aoTeclar = evento => {
        if (evento.key === 'Escape' && onClose) onClose();
      };
      window.addEventListener('keydown', aoTeclar);
      return () => {
        document.body.style.overflow = overflowAnterior;
        window.removeEventListener('keydown', aoTeclar);
      };
    }, [aberto, onClose]);

    if (!aberto) return null;

    return h(
      'div',
      {
        className: 'modal-backdrop',
        onMouseDown: evento => {
          if (evento.target === evento.currentTarget && onClose) onClose();
        },
      },
      h(
        'div',
        { className: cn('modal', tamanho), role: 'dialog', 'aria-modal': 'true' },
        h(
          'div',
          { className: 'modal-head' },
          h(
            'div',
            null,
            h('h3', { className: 'modal-title' }, titulo),
            subtitulo && h('p', { className: 'modal-sub' }, subtitulo)
          ),
          onClose &&
            h(
              'button',
              { type: 'button', className: 'modal-close', onClick: onClose, 'aria-label': 'Fechar' },
              h(Icone, { nome: 'x' })
            )
        ),
        h('div', { className: 'modal-body' }, children),
        footer && h('div', { className: 'modal-foot' }, footer)
      )
    );
  }

  function Confirmar({
    aberto,
    titulo,
    texto,
    confirmar = 'Confirmar',
    cancelar = 'Cancelar',
    perigo,
    erro,
    onConfirm,
    onClose,
    carregando,
  }) {
    return h(Modal, {
      aberto,
      titulo,
      onClose: carregando ? undefined : onClose,
      children: h(
        'div',
        null,
        h(Alerta, { tipo: 'error' }, erro),
        h('p', { style: { fontSize: '16px', color: 'var(--ink-soft)' } }, texto)
      ),
      footer: h(
        'div',
        { style: { display: 'flex', gap: '9px', flexWrap: 'wrap', justifyContent: 'flex-end', width: '100%' } },
        h('button', { type: 'button', className: 'btn btn-ghost', onClick: onClose, disabled: carregando }, cancelar),
        h(
          'button',
          {
            type: 'button',
            className: cn('btn', perigo ? 'btn-danger' : 'btn-success'),
            onClick: onConfirm,
            disabled: carregando,
          },
          carregando ? 'Aguarde...' : confirmar
        )
      ),
    });
  }

  function Alerta({ tipo = 'info', children }) {
    if (!children) return null;
    const icone = tipo === 'error' ? 'alerta' : tipo === 'success' ? 'checkCircle' : 'info';
    return h(
      'div',
      { className: `alert alert-${tipo}` },
      h(Icone, { nome: icone }),
      h('span', null, children)
    );
  }

  function Campo({ label, ajuda, htmlFor, children }) {
    return h(
      'div',
      { className: 'field' },
      label && h('label', { className: 'field-label', htmlFor }, label),
      children,
      ajuda && h('span', { className: 'field-help' }, ajuda)
    );
  }

  /**
   * Campo de dinheiro com máscara de centavos.
   * O usuário digita só números e a vírgula aparece sozinha: 387 → 3,87.
   */
  function CampoMoeda({ id, valor, onChange, className = 'input', autoFocus, ...resto }) {
    return h(
      'div',
      { className: 'money-field' },
      h('span', { className: 'money-prefix', 'aria-hidden': 'true' }, 'R$'),
      h('input', {
        ...resto,
        id,
        className,
        type: 'text',
        inputMode: 'numeric',
        autoComplete: 'off',
        placeholder: '0,00',
        value: textoMoeda(valor),
        autoFocus,
        onFocus: evento => evento.target.select(),
        onChange: evento => {
          const digitos = String(evento.target.value || '').replace(/\D/g, '');
          onChange(digitos ? mascararMoeda(digitos) : '');
        },
      })
    );
  }

  function Vazio({ imagem, titulo, texto, children }) {
    return h(
      'div',
      { className: 'empty' },
      imagem && h('img', { src: imagem, alt: '' }),
      h('div', { className: 'empty-title' }, titulo),
      texto && h('p', { className: 'empty-text' }, texto),
      children
    );
  }

  function Carregando({ texto = 'Carregando...' }) {
    return h(
      'div',
      { className: 'loading' },
      h('div', { className: 'spinner' }),
      h('div', null, texto)
    );
  }

  function Dica({ children, tom = 'info' }) {
    return h(
      'div',
      { className: cn('hint', tom === 'warm' && 'warm', tom === 'green' && 'green') },
      h(Icone, { nome: 'info' }),
      h('div', null, children)
    );
  }

  function Selo({ tipo, children }) {
    return h('span', { className: `badge ${tipo || 'muted'}` }, children);
  }

  // ==========================================================================
  // Comprovante 80mm
  // ==========================================================================

  function Comprovante80mm({ venda }) {
    if (!venda) return null;
    return h(
      'div',
      { id: 'printable-receipt', className: 'receipt-container' },
      h(
        'div',
        { className: 'receipt-header' },
        h('h2', null, 'PDV FÁCIL'),
        h('div', null, 'CUPOM NÃO FISCAL'),
        h('div', null, `Venda Nº: ${String(venda.id).padStart(6, '0')}`),
        h('div', null, fmtDataHora(venda.criado_em)),
        venda.cliente_nome && h('div', null, `Cliente: ${venda.cliente_nome}`),
        venda.status === 'Cancelada' &&
          h('div', { style: { color: '#B3261E', fontWeight: 'bold' } }, '*** VENDA CANCELADA ***')
      ),
      h(
        'div',
        { style: { borderBottom: '1px dashed #000', paddingBottom: '4px', marginBottom: '4px', fontWeight: 'bold' } },
        h('div', { className: 'receipt-item-row' }, h('span', null, 'ITEM / QTD x PREÇO'), h('span', null, 'TOTAL'))
      ),
      h(
        'div',
        null,
        (venda.itens || []).map((item, indice) =>
          h(
            'div',
            { key: indice, style: { marginBottom: '6px' } },
            h('div', null, `${indice + 1}. ${item.nome}`),
            h(
              'div',
              { className: 'receipt-item-row' },
              h('span', { style: { paddingLeft: '10px' } }, `${item.quantidade} UN x ${fmtMoeda(item.preco_unitario)}`),
              h('span', null, fmtMoeda(item.subtotal))
            )
          )
        )
      ),
      h(
        'div',
        { className: 'receipt-totals' },
        h('div', { className: 'receipt-item-row' }, h('span', null, 'Subtotal:'), h('span', null, fmtMoeda(venda.subtotal))),
        venda.desconto > 0 &&
          h('div', { className: 'receipt-item-row' }, h('span', null, 'Desconto:'), h('span', null, `- ${fmtMoeda(venda.desconto)}`)),
        h(
          'div',
          { className: 'receipt-item-row', style: { fontWeight: 'bold', fontSize: '13px' } },
          h('span', null, 'TOTAL:'),
          h('span', null, fmtMoeda(venda.total))
        )
      ),
      h(
        'div',
        { style: { marginBottom: '8px' } },
        h('div', { style: { fontWeight: 'bold', marginBottom: '2px' } }, 'PAGAMENTOS:'),
        (venda.pagamentos || []).map((pagamento, indice) =>
          h(
            'div',
            { key: indice, className: 'receipt-item-row' },
            h('span', null, pagamento.forma),
            h('span', null, fmtMoeda(pagamento.valor))
          )
        ),
        venda.troco > 0 &&
          h(
            'div',
            { className: 'receipt-item-row', style: { fontWeight: 'bold' } },
            h('span', null, 'Troco:'),
            h('span', null, fmtMoeda(venda.troco))
          )
      ),
      h(
        'div',
        { className: 'receipt-footer' },
        h('div', null, 'Obrigado pela preferência!'),
        h('div', null, 'Volte sempre!'),
        h('div', { style: { marginTop: '4px', fontSize: '9px' } }, 'SISTEMA PDV FÁCIL · OFFLINE')
      )
    );
  }

  // ==========================================================================
  // Login
  // ==========================================================================

  function TelaLogin({ onLogin, onAjuda }) {
    const [email, setEmail] = useState('admin@pdv.local');
    const [senha, setSenha] = useState('admin123');
    const [erro, setErro] = useState('');
    const [carregando, setCarregando] = useState(false);

    const entrar = async evento => {
      evento.preventDefault();
      setErro('');
      setCarregando(true);
      try {
        const resposta = await api('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, senha }),
        });
        localStorage.setItem('pdv_token', resposta.token);
        localStorage.setItem('pdv_usuario', JSON.stringify(resposta.usuario));
        onLogin(resposta.usuario);
      } catch (e) {
        setErro(e.message);
      } finally {
        setCarregando(false);
      }
    };

    return h(
      'div',
      { className: 'login-page' },
      h(
        'form',
        { className: 'login-card', onSubmit: entrar },
        h('img', { className: 'login-logo', src: '/img/logo-pdv.svg', alt: '' }),
        h('h1', { className: 'login-title' }, 'PDV Fácil'),
        h('p', { className: 'login-sub' }, 'O caixa simples para o seu negócio.'),
        h(Alerta, { tipo: 'error' }, erro),
        h(
          Campo,
          { label: 'E-mail', htmlFor: 'login-email' },
          h('input', {
            id: 'login-email',
            className: 'input input-lg',
            type: 'email',
            required: true,
            autoComplete: 'username',
            value: email,
            onChange: evento => setEmail(evento.target.value),
          })
        ),
        h(
          Campo,
          { label: 'Senha', htmlFor: 'login-senha' },
          h('input', {
            id: 'login-senha',
            className: 'input input-lg',
            type: 'password',
            required: true,
            autoComplete: 'current-password',
            value: senha,
            onChange: evento => setSenha(evento.target.value),
          })
        ),
        h(
          'button',
          { className: 'btn btn-lg btn-block', type: 'submit', disabled: carregando },
          carregando ? 'Entrando...' : 'Entrar',
          !carregando && h(Icone, { nome: 'setaDireita' })
        ),
        h(
          'div',
          { className: 'login-demo' },
          h('strong', null, 'Primeira vez?'),
          ' O acesso já está preenchido. É só tocar em ',
          h('strong', null, 'Entrar'),
          '.'
        ),
        h(
          'div',
          { className: 'login-help' },
          'Precisa de ajuda? ',
          h('button', { type: 'button', onClick: onAjuda }, 'Ver o passo a passo')
        )
      )
    );
  }

  // ==========================================================================
  // Barra superior
  // ==========================================================================

  const ABAS = [
    { id: 'vender', rotulo: 'Vender', icone: 'carrinho' },
    { id: 'caixa', rotulo: 'Caixa', icone: 'dinheiro' },
    { id: 'produtos', rotulo: 'Produtos', icone: 'caixa' },
    { id: 'vendas', rotulo: 'Vendas', icone: 'recibo' },
    { id: 'mais', rotulo: 'Mais', icone: 'menu' },
  ];

  const ABAS_SECUNDARIAS = ['clientes', 'usuarios', 'fluxo', 'relatorios', 'resumo', 'backup'];

  function Navbar({ user, rota, setRota, onLogout, caixaAberto, caixaVerificado, onAjuda }) {
    return h(
      'header',
      { className: 'topbar' },
      h(
        'div',
        { className: 'topbar-inner' },
        h(
          'button',
          { type: 'button', className: 'brand', onClick: () => setRota('vender'), 'aria-label': 'Ir para Vender' },
          h('img', { className: 'brand-logo', src: '/img/logo-pdv.svg', alt: '' }),
          h(
            'span',
            null,
            h('span', { className: 'brand-title' }, 'PDV Fácil'),
            h('span', { className: 'brand-sub' }, 'Seu caixa, simples assim')
          )
        ),
        h(
          'button',
          {
            type: 'button',
            className: cn('status-pill', caixaAberto && 'aberto'),
            onClick: () => setRota('caixa'),
            title: 'Ir para o caixa',
          },
          h('span', { className: 'status-dot' }),
          !caixaVerificado ? 'Verificando...' : caixaAberto ? 'Caixa aberto' : 'Caixa fechado'
        ),
        h(
          'nav',
          { className: 'nav-tabs', 'aria-label': 'Menu principal' },
          ABAS.map(aba => {
            const ativo =
              rota === aba.id || (aba.id === 'mais' && ABAS_SECUNDARIAS.includes(rota));
            return h(
              'button',
              {
                key: aba.id,
                type: 'button',
                className: cn('nav-tab', ativo && 'active'),
                onClick: () => setRota(aba.id),
                'aria-label': aba.rotulo,
                title: aba.rotulo,
              },
              h(Icone, { nome: aba.icone }),
              h('span', null, aba.rotulo)
            );
          })
        ),
        h(
          'div',
          { className: 'topbar-actions' },
          h(
            'button',
            { type: 'button', className: 'icon-btn', onClick: onAjuda, title: 'Ajuda e passo a passo', 'aria-label': 'Ajuda' },
            h(Icone, { nome: 'ajuda' })
          ),
          h(
            'div',
            { className: 'user-chip' },
            h('span', { className: 'user-avatar' }, iniciais(user.nome)),
            h(
              'span',
              null,
              h('span', { className: 'user-name' }, user.nome),
              normalizar(user.nome) !== normalizar(nomePerfil(user.perfil)) &&
                h('span', { className: 'user-role' }, nomePerfil(user.perfil))
            )
          ),
          h(
            'button',
            { type: 'button', className: 'btn btn-ghost btn-sm', onClick: onLogout, title: 'Sair do sistema' },
            h(Icone, { nome: 'sair', tamanho: 18 }),
            h('span', { className: 'hide-mobile' }, 'Sair')
          )
        )
      )
    );
  }

  // ==========================================================================
  // Tela: Vender (PDV)
  // ==========================================================================

  const FORMAS_PAGAMENTO = [
    { id: 'Dinheiro', nome: 'Dinheiro', dica: 'Digite o valor e veja o troco', icone: 'dinheiro', classe: 'dinheiro' },
    { id: 'Pix', nome: 'Pix', dica: 'Receba na hora pelo celular', icone: 'pix', classe: 'pix' },
    { id: 'Debito', nome: 'Cartão de débito', dica: 'Passe na maquininha', icone: 'cartao', classe: 'debito' },
    { id: 'Credito', nome: 'Cartão de crédito', dica: 'Passe na maquininha', icone: 'cartao', classe: 'credito' },
  ];

  function TelaVender({ setRota, caixaAberto, caixaVerificado }) {
    const [produtos, setProdutos] = useState([]);
    const [carregando, setCarregando] = useState(true);
    const [busca, setBusca] = useState('');
    const [carrinho, setCarrinho] = useState([]);
    const [desconto, setDesconto] = useState('');
    const [mostrarDesconto, setMostrarDesconto] = useState(false);
    const [clienteId, setClienteId] = useState('');
    const [clientes, setClientes] = useState([]);
    const [mostrarCliente, setMostrarCliente] = useState(false);
    const [pagamentoAberto, setPagamentoAberto] = useState(false);
    const [forma, setForma] = useState(null);
    const [valorRecebido, setValorRecebido] = useState('');
    const [processando, setProcessando] = useState(false);
    const [erro, setErro] = useState('');
    const [erroPagamento, setErroPagamento] = useState('');
    const [venda, setVenda] = useState(null);
    const [confirmarLimpar, setConfirmarLimpar] = useState(false);
    const buscaRef = window.React.useRef(null);

    const carregarProdutos = async () => {
      try {
        const lista = await api('/api/produtos');
        setProdutos(lista);
      } catch (e) {
        setErro(e.message);
      } finally {
        setCarregando(false);
      }
    };

    useEffect(() => {
      carregarProdutos();
      api('/api/clientes')
        .then(lista => setClientes(lista))
        .catch(() => {});
    }, []);

    useEffect(() => {
      if (!venda && buscaRef.current) buscaRef.current.focus();
    }, [venda]);

    const termo = normalizar(busca);
    const filtrados = useMemo(() => {
      if (!termo) return produtos;
      return produtos.filter(produto => {
        return (
          normalizar(produto.nome).includes(termo) ||
          normalizar(produto.codigo_barras).includes(termo)
        );
      });
    }, [produtos, termo]);

    const subtotal = carrinho.reduce((total, item) => total + item.produto.preco * item.qtd, 0);
    const descontoNum = Math.max(0, numeroMoeda(desconto));
    const descontoInvalido = subtotal > 0 && descontoNum >= subtotal;
    const descontoAplicado = descontoInvalido ? 0 : Math.min(descontoNum, subtotal);
    const total = Number((subtotal - descontoAplicado).toFixed(2));
    const totalItens = carrinho.reduce((soma, item) => soma + item.qtd, 0);
    const recebido = valorRecebido === '' ? total : numeroMoeda(valorRecebido);
    const falta = Math.max(0, Number((total - recebido).toFixed(2)));
    const troco = Math.max(0, Number((recebido - total).toFixed(2)));

    const adicionar = (produto, limparBusca) => {
      if (!produto) return;
      if (produto.estoque <= 0) {
        setErro(`"${produto.nome}" está sem estoque.`);
        return;
      }
      const existente = carrinho.find(item => item.produto.id === produto.id);
      if (existente && existente.qtd >= produto.estoque) {
        setErro(`Só há ${produto.estoque} unidade(s) de "${produto.nome}".`);
        return;
      }
      if (existente) {
        setCarrinho(
          carrinho.map(item =>
            item.produto.id === produto.id ? { ...item, qtd: item.qtd + 1 } : item
          )
        );
      } else {
        setCarrinho([...carrinho, { produto, qtd: 1 }]);
      }
      setErro('');
      if (limparBusca) setBusca('');
    };

    const mudarQtd = (produto, delta) => {
      const item = carrinho.find(i => i.produto.id === produto.id);
      if (!item) return;
      const novaQtd = item.qtd + delta;
      if (novaQtd <= 0) {
        setCarrinho(carrinho.filter(i => i.produto.id !== produto.id));
        return;
      }
      if (novaQtd > produto.estoque) {
        setErro(`Só há ${produto.estoque} unidade(s) de "${produto.nome}".`);
        return;
      }
      setCarrinho(carrinho.map(i => (i.produto.id === produto.id ? { ...i, qtd: novaQtd } : i)));
      setErro('');
    };

    const remover = produto => {
      setCarrinho(carrinho.filter(item => item.produto.id !== produto.id));
    };

    const limparVenda = () => {
      setCarrinho([]);
      setDesconto('');
      setMostrarDesconto(false);
      setClienteId('');
      setMostrarCliente(false);
      setErro('');
    };

    const abrirPagamento = () => {
      if (!carrinho.length) return;
      if (descontoInvalido) {
        setErro('O desconto precisa ser menor que o subtotal.');
        return;
      }
      setForma(null);
      setValorRecebido('');
      setErroPagamento('');
      setPagamentoAberto(true);
    };

    const escolherForma = formaEscolhida => {
      setForma(formaEscolhida);
      setErroPagamento('');
      setValorRecebido(formaEscolhida === 'Dinheiro' ? total.toFixed(2) : '');
    };

    const confirmarPagamento = () => {
      if (!forma || !carrinho.length) return;
      const valorPago =
        forma === 'Dinheiro' && valorRecebido !== '' ? numeroMoeda(valorRecebido) : total;
      if (forma === 'Dinheiro' && valorPago < total) {
        setErroPagamento('O valor entregue é menor que o total. Confira o valor.');
        return;
      }
      finalizar(forma, valorPago);
    };

    const finalizar = async (formaPagamento, valorPago) => {
      setProcessando(true);
      setErroPagamento('');
      try {
        const resposta = await api('/api/vendas', {
          method: 'POST',
          body: JSON.stringify({
            clienteId: clienteId ? Number(clienteId) : null,
            desconto: descontoAplicado,
            itens: carrinho.map(item => ({ produtoId: item.produto.id, quantidade: item.qtd })),
            pagamentos: [{ forma: formaPagamento, valor: Number(valorPago.toFixed(2)) }],
          }),
        });
        const detalhe = await api(`/api/vendas/${resposta.id}`);
        setVenda({ ...resposta, forma: formaPagamento, detalhe });
        setPagamentoAberto(false);
        setCarrinho([]);
        setDesconto('');
        setMostrarDesconto(false);
        setClienteId('');
        setMostrarCliente(false);
        setValorRecebido('');
        await carregarProdutos();
      } catch (e) {
        setErroPagamento(e.message);
      } finally {
        setProcessando(false);
      }
    };

    const fecharSucesso = () => {
      setVenda(null);
      window.setTimeout(() => {
        if (buscaRef.current) buscaRef.current.focus();
      }, 60);
    };

    if (!caixaVerificado) return h(Carregando, { texto: 'Verificando o caixa...' });

    if (!caixaAberto) {
      return h(
        'div',
        { className: 'card bloqueio' },
        h('img', { src: '/img/caixa-fechado.svg', alt: '' }),
        h('h2', null, 'O caixa está fechado'),
        h(
          'p',
          null,
          'Para vender, primeiro abra o caixa e informe quanto tem de troco na gaveta.'
        ),
        h(
          'button',
          { className: 'btn btn-lg', onClick: () => setRota('caixa') },
          h(Icone, { nome: 'abrirCaixa' }),
          'Abrir o caixa agora'
        )
      );
    }

    const produtoCard = produto =>
      h(
        'button',
        {
          key: produto.id,
          type: 'button',
          className: 'produto-card',
          disabled: produto.estoque <= 0,
          onClick: () => adicionar(produto, false),
          title: produto.estoque > 0 ? `Adicionar ${produto.nome}` : 'Sem estoque',
        },
        h(
          'div',
          { className: 'produto-foto' },
          h('img', { src: imagemDoProduto(produto), alt: produto.nome, loading: 'lazy' }),
          produto.estoque > 0 &&
            h('span', { className: 'produto-add' }, h(Icone, { nome: 'mais', tamanho: 15 })),
          produto.estoque <= 0 && h('span', { className: 'produto-selo' }, 'Acabou'),
          produto.estoque > 0 &&
            produto.estoque <= produto.estoque_minimo &&
            h('span', { className: 'produto-selo baixo' }, 'Últimas un.')
        ),
        h('div', { className: 'produto-nome' }, produto.nome),
        h('div', { className: 'produto-preco' }, fmtMoeda(produto.preco)),
        h(
          'div',
          {
            className: cn(
              'produto-estoque',
              produto.estoque > 0 && produto.estoque <= produto.estoque_minimo && 'baixo'
            ),
          },
          produto.estoque > 0 ? `${produto.estoque} em estoque` : 'Sem estoque'
        )
      );

    const itemCarrinho = item =>
      h(
        'div',
        { key: item.produto.id, className: 'cart-item' },
        h('img', { className: 'cart-thumb', src: imagemDoProduto(item.produto), alt: '' }),
        h(
          'div',
          { className: 'cart-info' },
          h('div', { className: 'cart-name' }, item.produto.nome),
          h('div', { className: 'cart-unit' }, `${fmtMoeda(item.produto.preco)} cada`),
          h(
            'div',
            { className: 'cart-controls' },
            h(
              'button',
              {
                type: 'button',
                className: 'qty-btn',
                onClick: () => mudarQtd(item.produto, -1),
                'aria-label': `Diminuir ${item.produto.nome}`,
              },
              h(Icone, { nome: 'menos', tamanho: 16 })
            ),
            h('span', { className: 'qty-value' }, item.qtd),
            h(
              'button',
              {
                type: 'button',
                className: 'qty-btn',
                onClick: () => mudarQtd(item.produto, 1),
                'aria-label': `Aumentar ${item.produto.nome}`,
              },
              h(Icone, { nome: 'mais', tamanho: 16 })
            )
          )
        ),
        h(
          'div',
          null,
          h('div', { className: 'cart-line-total' }, fmtMoeda(item.produto.preco * item.qtd)),
          h(
            'button',
            {
              type: 'button',
              className: 'cart-remove',
              onClick: () => remover(item.produto),
              'aria-label': `Remover ${item.produto.nome}`,
            },
            h(Icone, { nome: 'lixeira', tamanho: 15 })
          )
        )
      );

    return h(
      'div',
      null,
      h(
        'div',
        { className: 'page-head' },
        h(
          'div',
          null,
          h('h1', { className: 'page-title' }, 'Vender'),
          h(
            'p',
            { className: 'page-sub' },
            'Toque no produto para colocar na venda. Depois toque em “Receber” para escolher o pagamento.'
          )
        ),
        h(
          'button',
          { type: 'button', className: 'btn btn-ghost hide-mobile', onClick: () => setRota('caixa') },
          h(Icone, { nome: 'dinheiro' }),
          'Ver caixa'
        )
      ),

      h(
        'div',
        { className: 'pdv' },
        h(
          'div',
          { className: 'pdv-main' },
          h(
            'div',
            { className: 'search-box' },
            h(Icone, { nome: 'busca' }),
            h('input', {
              ref: buscaRef,
              className: 'input input-lg',
              type: 'text',
              placeholder: 'Buscar produto...',
              value: busca,
              onChange: evento => setBusca(evento.target.value),
              onKeyDown: evento => {
                if (evento.key !== 'Enter') return;
                evento.preventDefault();
                const codigo = busca.trim();
                const porCodigo = produtos.find(
                  produto => String(produto.codigo_barras || '') === codigo
                );
                if (porCodigo) {
                  adicionar(porCodigo, true);
                } else if (filtrados.length === 1) {
                  adicionar(filtrados[0], true);
                }
              },
              'aria-label': 'Buscar produto',
            }),
            busca &&
              h(
                'button',
                {
                  type: 'button',
                  className: 'search-clear',
                  onClick: () => setBusca(''),
                  'aria-label': 'Limpar busca',
                },
                h(Icone, { nome: 'x', tamanho: 18 })
              )
          ),
          h(Alerta, { tipo: 'error' }, erro),
          h(
            'div',
            { className: 'produtos-head' },
            h('h2', null, busca ? 'Resultados da busca' : 'Produtos'),
            h('span', null, `${filtrados.length} produto(s)`)
          ),
          carregando
            ? h(Carregando, { texto: 'Carregando os produtos...' })
            : filtrados.length === 0
            ? h(
                'div',
                { className: 'card' },
                h(Vazio, {
                  imagem: '/img/sem-produtos.svg',
                  titulo: busca ? 'Nenhum produto encontrado' : 'Nenhum produto cadastrado',
                  texto: busca
                    ? 'Tente outro nome. Você não precisa colocar acento.'
                    : 'Peça ao administrador para cadastrar os produtos do seu negócio.',
                  children: busca
                    ? h(
                        'button',
                        { type: 'button', className: 'btn btn-ghost', onClick: () => setBusca('') },
                        'Limpar busca'
                      )
                    : null,
                })
              )
            : h('div', { className: 'produtos-grid' }, filtrados.map(produtoCard))
        ),

        carrinho.length > 0 &&
          h(
            'div',
            { className: 'mobile-cart-bar' },
            h(
              'div',
              { className: 'mobile-cart-info' },
              h('strong', null, `${totalItens} ${totalItens === 1 ? 'item' : 'itens'}`),
              h('span', null, fmtMoeda(total))
            ),
            h(
              'button',
              { type: 'button', className: 'btn btn-success', onClick: abrirPagamento },
              h(Icone, { nome: 'checkCircle' }),
              'Receber'
            )
          ),

        h(
          'aside',
          { className: 'cart-panel', 'aria-label': 'Carrinho da venda' },
          h(
            'div',
            { className: 'cart-head' },
            h(
              'div',
              { className: 'cart-head-left' },
              h(Icone, { nome: 'carrinho' }),
              'Carrinho',
              totalItens > 0 && h('span', { className: 'cart-count' }, totalItens)
            ),
            carrinho.length > 0 &&
              h(
                'button',
                {
                  type: 'button',
                  className: 'link-btn',
                  onClick: () => setConfirmarLimpar(true),
                },
                h(Icone, { nome: 'lixeira', tamanho: 16 }),
                'Limpar'
              )
          ),
          carrinho.length === 0
            ? h(
                'div',
                { className: 'cart-empty' },
                h('img', { src: '/img/carrinho-vazio.svg', alt: '' }),
                h('strong', null, 'Nenhum produto ainda'),
                'Toque em um produto para começar a venda.'
              )
            : h('div', { className: 'cart-items' }, carrinho.map(itemCarrinho)),
          carrinho.length > 0 &&
            h(
              'div',
              { className: 'cart-summary' },
              h(
                'div',
                { className: 'sum-line' },
                h('span', null, 'Subtotal'),
                h('span', { className: 'valor' }, fmtMoeda(subtotal))
              ),
              h(
                'div',
                { className: 'cart-extra' },
                mostrarDesconto
                  ? h(
                      'div',
                      null,
                      h('label', { className: 'field-label', htmlFor: 'desconto' }, 'Desconto em reais'),
                      h(CampoMoeda, {
                        id: 'desconto',
                        valor: desconto,
                        onChange: setDesconto,
                      }),
                      h(
                        'span',
                        { className: 'field-help' },
                        'Digite só os números. Exemplo: 387 vira 3,87.'
                      ),
                      descontoInvalido &&
                        h(
                          'span',
                          { className: 'field-help', style: { color: 'var(--red)' } },
                          'O desconto precisa ser menor que o subtotal.'
                        )
                    )
                  : h(
                      'button',
                      {
                        type: 'button',
                        className: 'link-btn',
                        onClick: () => setMostrarDesconto(true),
                      },
                      h(Icone, { nome: 'moeda', tamanho: 16 }),
                      'Dar desconto'
                    )
              ),
              h(
                'div',
                { className: 'cart-extra' },
                mostrarCliente
                  ? h(
                      'div',
                      null,
                      h('label', { className: 'field-label', htmlFor: 'cliente' }, 'Cliente'),
                      h(
                        'select',
                        {
                          id: 'cliente',
                          className: 'input',
                          value: clienteId,
                          onChange: evento => setClienteId(evento.target.value),
                        },
                        h('option', { value: '' }, 'Cliente não identificado'),
                        clientes
                          .filter(cliente => cliente.ativo)
                          .map(cliente => h('option', { key: cliente.id, value: cliente.id }, cliente.nome))
                      )
                    )
                  : h(
                      'button',
                      {
                        type: 'button',
                        className: 'link-btn',
                        onClick: () => setMostrarCliente(true),
                      },
                      h(Icone, { nome: 'usuario', tamanho: 16 }),
                      'Identificar cliente'
                    )
              ),
              h(
                'div',
                { className: 'sum-line total' },
                h('span', null, 'Total'),
                h('span', { className: 'valor' }, fmtMoeda(total))
              ),
              h(
                'div',
                { className: 'cart-actions' },
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'btn btn-success btn-lg btn-block',
                    onClick: abrirPagamento,
                    disabled: !carrinho.length || descontoInvalido,
                  },
                  h(Icone, { nome: 'checkCircle' }),
                  `Receber ${fmtMoeda(total)}`
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'btn btn-ghost btn-block',
                    onClick: () => setConfirmarLimpar(true),
                  },
                  'Cancelar venda'
                )
              )
            )
        )
      ),

      h(
        Modal,
        {
          aberto: pagamentoAberto,
          titulo: 'Receber pagamento',
          subtitulo: `Venda com ${totalItens} item(ns)`,
          onClose: () => {
            if (!processando) setPagamentoAberto(false);
          },
          children: !forma
            ? h(
                'div',
                null,
                h(
                  'div',
                  { className: 'pay-total' },
                  h('span', null, 'Total a receber'),
                  h('strong', null, fmtMoeda(total))
                ),
                h(
                  'p',
                  { className: 'muted', style: { marginBottom: '12px', fontWeight: 600 } },
                  'Como o cliente vai pagar?'
                ),
                h(
                  'div',
                  { className: 'pay-options' },
                  FORMAS_PAGAMENTO.map(opcao =>
                    h(
                      'button',
                      {
                        key: opcao.id,
                        type: 'button',
                        className: 'pay-option',
                        onClick: () => escolherForma(opcao.id),
                      },
                      h(
                        'span',
                        { className: `pay-icon ${opcao.classe}` },
                        h(Icone, { nome: opcao.icone })
                      ),
                      h(
                        'span',
                        null,
                        h('span', { className: 'pay-name' }, opcao.nome),
                        h('span', { className: 'pay-sub' }, opcao.dica)
                      )
                    )
                  )
                ),
                h(Alerta, { tipo: 'error' }, erroPagamento)
              )
            : h(
                'div',
                null,
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'link-btn',
                    onClick: () => {
                      setForma(null);
                      setErroPagamento('');
                    },
                  },
                  h(Icone, { nome: 'setaEsquerda', tamanho: 16 }),
                  'Trocar forma de pagamento'
                ),
                h(
                  'div',
                  { className: 'pay-total' },
                  h(
                    'span',
                    null,
                    `Pagamento em ${FORMAS_PAGAMENTO.find(opcao => opcao.id === forma)?.nome || forma}`
                  ),
                  h('strong', null, fmtMoeda(total))
                ),
                forma === 'Dinheiro'
                  ? h(
                      'div',
                      null,
                      h(
                        'div',
                        { className: 'field' },
                        h('label', { className: 'field-label', htmlFor: 'valor-recebido' }, 'Quanto o cliente entregou?'),
                        h(CampoMoeda, {
                          id: 'valor-recebido',
                          className: 'input input-lg',
                          valor: valorRecebido,
                          onChange: setValorRecebido,
                          autoFocus: true,
                        }),
                        h(
                          'span',
                          { className: 'field-help' },
                          'Digite só os números: 387 vira 3,87. O troco aparece automaticamente.'
                        )
                      ),
                      h(
                        'div',
                        { className: 'quick-values' },
                        h(
                          'button',
                          {
                            type: 'button',
                            className: 'quick-value',
                            onClick: () => setValorRecebido(total.toFixed(2)),
                          },
                          'Valor exato'
                        ),
                        [20, 50, 100, 200].map(valor =>
                          h(
                            'button',
                            {
                              key: valor,
                              type: 'button',
                              className: 'quick-value',
                              onClick: () => setValorRecebido(valor.toFixed(2)),
                            },
                            fmtMoeda(valor)
                          )
                        )
                      ),
                      falta > 0
                        ? h(
                            'div',
                            { className: 'troco-box falta' },
                            h('span', null, 'Falta receber'),
                            h('strong', null, fmtMoeda(falta))
                          )
                        : h(
                            'div',
                            { className: 'troco-box' },
                            h('span', null, 'Troco a devolver'),
                            h('strong', null, fmtMoeda(troco))
                          )
                    )
                  : h(
                      'div',
                      { className: 'alert alert-info' },
                      h(Icone, { nome: 'info' }),
                      h(
                        'span',
                        null,
                        forma === 'Pix'
                          ? 'Confira no seu celular se o Pix caiu na conta antes de confirmar.'
                          : 'Passe o cartão na maquininha e confirme o pagamento antes de finalizar.'
                      )
                    ),
                h(Alerta, { tipo: 'error' }, erroPagamento)
              ),
          footer: h(
            'div',
            { style: { display: 'flex', gap: '9px', justifyContent: 'flex-end', width: '100%' } },
            h(
              'button',
              {
                type: 'button',
                className: 'btn btn-ghost',
                onClick: () => setPagamentoAberto(false),
                disabled: processando,
              },
              'Cancelar'
            ),
            forma &&
              h(
                'button',
                {
                  type: 'button',
                  className: 'btn btn-success',
                  onClick: confirmarPagamento,
                  disabled: processando || (forma === 'Dinheiro' && recebido < total),
                },
                processando ? 'Salvando...' : forma === 'Dinheiro' ? 'Finalizar venda' : 'Confirmar pagamento'
              )
          ),
        }
      ),

      h(
        Modal,
        {
          aberto: !!venda,
          titulo: 'Venda concluída',
          subtitulo: venda ? `Venda nº ${String(venda.id).padStart(6, '0')}` : '',
          onClose: fecharSucesso,
          tamanho: 'modal-lg',
          children:
            venda &&
            h(
              'div',
              { className: 'success-card' },
              h('div', { className: 'success-icon' }, h(Icone, { nome: 'check', tamanho: 46 })),
              h('h2', null, 'Tudo certo!'),
              h('div', { className: 'success-total' }, fmtMoeda(venda.total)),
              venda.troco > 0 &&
                h(
                  'div',
                  { className: 'troco-box', style: { justifyContent: 'center', marginTop: '6px' } },
                  h('span', null, 'Troco a devolver:'),
                  h('strong', null, fmtMoeda(venda.troco))
                ),
              h(
                'p',
                { className: 'success-meta' },
                `Venda nº ${String(venda.id).padStart(6, '0')} · ${FORMAS_PAGAMENTO.find(opcao => opcao.id === venda.forma)?.nome || venda.forma}`
              ),
              h(
                'div',
                { style: { marginTop: '18px', borderTop: '1px solid var(--line)', paddingTop: '14px' } },
                h(Comprovante80mm, { venda: venda.detalhe }),
                h('p', { className: 'print-hint' }, 'O cupom já está pronto. Toque em “Imprimir cupom”.')
              )
            ),
          footer: h(
            'div',
            { style: { display: 'flex', gap: '9px', justifyContent: 'space-between', width: '100%' } },
            h(
              'button',
              { type: 'button', className: 'btn btn-ghost', onClick: () => window.print() },
              h(Icone, { nome: 'impressora' }),
              'Imprimir cupom'
            ),
            h(
              'button',
              { type: 'button', className: 'btn btn-success', onClick: fecharSucesso },
              'Nova venda'
            )
          ),
        }
      ),

      h(Confirmar, {
        aberto: confirmarLimpar,
        titulo: 'Cancelar esta venda?',
        texto: 'O carrinho será esvaziado. Os produtos continuam disponíveis na lista.',
        confirmar: 'Sim, cancelar venda',
        cancelar: 'Continuar vendendo',
        perigo: true,
        onConfirm: () => {
          limparVenda();
          setConfirmarLimpar(false);
        },
        onClose: () => setConfirmarLimpar(false),
      })
    );
  }

  // ==========================================================================
  // Tela: Caixa
  // ==========================================================================

  function TelaCaixa({ caixaAberto, caixaVerificado, recarregarCaixa }) {
    const [resumo, setResumo] = useState(null);
    const [movs, setMovs] = useState([]);
    const [historico, setHistorico] = useState([]);
    const [carregando, setCarregando] = useState(true);
    const [valorAbertura, setValorAbertura] = useState('100');
    const [erro, setErro] = useState('');
    const [movTipo, setMovTipo] = useState(null);
    const [movValor, setMovValor] = useState('');
    const [movMotivo, setMovMotivo] = useState('');
    const [fecharAberto, setFecharAberto] = useState(false);
    const [valorContado, setValorContado] = useState('');
    const [fechamento, setFechamento] = useState(null);
    const [salvando, setSalvando] = useState(false);

    const carregar = async () => {
      setCarregando(true);
      try {
        if (caixaAberto) {
          const [resumoAtual, movimentacoes] = await Promise.all([
            api(`/api/caixas/${caixaAberto.id}/resumo`),
            api(`/api/caixas/${caixaAberto.id}/movimentacoes`),
          ]);
          setResumo(resumoAtual);
          setMovs(movimentacoes);
        } else {
          setResumo(null);
          setMovs([]);
        }
        const lista = await api('/api/caixas');
        setHistorico(lista);
      } catch (e) {
        setErro(e.message);
      } finally {
        setCarregando(false);
      }
    };

    useEffect(() => {
      carregar();
    }, [caixaAberto]);

    const abrirCaixa = async () => {
      setSalvando(true);
      setErro('');
      try {
        await api('/api/caixas/abrir', {
          method: 'POST',
          body: JSON.stringify({ valorAbertura: numeroMoeda(valorAbertura) }),
        });
        setFechamento(null);
        await recarregarCaixa();
      } catch (e) {
        setErro(e.message);
      } finally {
        setSalvando(false);
      }
    };

    const abrirMovimentacao = tipo => {
      setErro('');
      setMovTipo(tipo);
      setMovValor('');
      setMovMotivo(tipo === 'Sangria' ? 'Depósito no cofre' : 'Troco');
    };

    const salvarMovimentacao = async () => {
      const valor = numeroMoeda(movValor);
      if (!valor || valor <= 0) {
        setErro('Informe um valor maior que zero.');
        return;
      }
      setSalvando(true);
      setErro('');
      try {
        await api(`/api/caixas/${caixaAberto.id}/movimentar`, {
          method: 'POST',
          body: JSON.stringify({
            tipo: movTipo,
            valor,
            descricao: movMotivo.trim() || (movTipo === 'Sangria' ? 'Retirada de dinheiro' : 'Colocação de dinheiro'),
          }),
        });
        setMovTipo(null);
        await carregar();
      } catch (e) {
        setErro(e.message);
      } finally {
        setSalvando(false);
      }
    };

    const fecharCaixa = async () => {
      if (valorContado === '') {
        setErro('Informe quanto dinheiro você contou na gaveta.');
        return;
      }
      setSalvando(true);
      setErro('');
      try {
        const fechado = await api(`/api/caixas/${caixaAberto.id}/fechar`, {
          method: 'POST',
          body: JSON.stringify({ valorInformado: numeroMoeda(valorContado) }),
        });
        setFechamento(fechado);
        setFecharAberto(false);
        setValorContado('');
        await recarregarCaixa();
        await carregar();
      } catch (e) {
        setErro(e.message);
      } finally {
        setSalvando(false);
      }
    };

    const diferencaFechamento = fechamento
      ? Number(fechamento.caixa.diferenca || 0)
      : 0;

    const motivos =
      movTipo === 'Sangria'
        ? ['Depósito no cofre', 'Pagamento de fornecedor', 'Retirada', 'Outro']
        : ['Troco', 'Reforço de caixa', 'Depósito', 'Outro'];

    const contado = valorContado === '' ? null : numeroMoeda(valorContado);
    const diferencaContagem =
      contado == null || !resumo
        ? null
        : Number((contado - resumo.saldoEsperado).toFixed(2));

    if (!caixaVerificado) return h(Carregando, { texto: 'Verificando o caixa...' });

    return h(
      'div',
      null,
      h(
        'div',
        { className: 'page-head' },
        h(
          'div',
          null,
          h('h1', { className: 'page-title' }, 'Caixa'),
          h(
            'p',
            { className: 'page-sub' },
            'Abra o caixa no começo do dia, guarde o dinheiro com segurança e feche no fim do expediente.'
          )
        )
      ),

      fechamento &&
        h(
          'div',
          { className: cn('fechamento-card', diferencaFechamento < 0 && 'negativo') },
          h(Icone, { nome: diferencaFechamento < 0 ? 'alerta' : 'checkCircle' }),
          h(
            'div',
            null,
            h('strong', null, 'Caixa fechado com sucesso'),
            diferencaFechamento === 0
              ? 'O valor conferiu certinho.'
              : diferencaFechamento > 0
              ? `Sobrou ${fmtMoeda(diferencaFechamento)} na gaveta.`
              : `Faltou ${fmtMoeda(Math.abs(diferencaFechamento))} na gaveta.`
          )
        ),

      !caixaAberto
        ? h(
            'div',
            { className: 'card open-caixa' },
            h('img', { src: '/img/passo-abrir-caixa.svg', alt: '' }),
            h('h2', { className: 'text-center' }, 'Abra o caixa para começar'),
            h(
              'p',
              { className: 'muted text-center', style: { maxWidth: '460px', margin: '0 auto 16px' } },
              'Conte o dinheiro do troco que já está na gaveta e informe o valor abaixo. Se ainda não tiver troco, coloque 0.'
            ),
            h(Alerta, { tipo: 'error' }, erro),
            h(
              'div',
              { className: 'abrir-chips' },
              [0, 50, 100, 200].map(valor =>
                h(
                  'button',
                  {
                    key: valor,
                    type: 'button',
                    className: 'quick-value',
                    onClick: () => setValorAbertura(String(valor)),
                  },
                  valor === 0 ? 'Sem troco' : fmtMoeda(valor)
                )
              )
            ),
            h(
              Campo,
              {
                label: 'Quanto tem de troco na gaveta?',
                htmlFor: 'valor-abertura',
                ajuda: 'Esse valor é o fundo de troco. Ele não é uma venda. Digite só números: 500 vira 5,00.',
              },
              h(CampoMoeda, {
                id: 'valor-abertura',
                className: 'input input-lg',
                valor: valorAbertura,
                onChange: setValorAbertura,
              })
            ),
            h(
              'button',
              {
                type: 'button',
                className: 'btn btn-success btn-lg btn-block',
                onClick: abrirCaixa,
                disabled: salvando,
              },
              salvando ? 'Abrindo...' : 'Abrir caixa',
              !salvando && h(Icone, { nome: 'abrirCaixa' })
            )
          )
        : h(
            'div',
            null,
            h(
              'div',
              { className: 'caixa-top' },
              h(
                'div',
                null,
                h(
                  'h2',
                  null,
                  h('span', { className: 'status-dot', style: { color: 'var(--green)' } }),
                  'Caixa aberto'
                ),
                h(
                  'div',
                  { className: 'muted' },
                  `Operador: ${caixaAberto.usuario_nome || 'Você'} · Aberto às ${fmtHora(caixaAberto.aberto_em)}`
                )
              ),
              resumo &&
                h(
                  'div',
                  { className: 'caixa-top-actions' },
                  h(
                    'button',
                    { type: 'button', className: 'btn btn-ghost', onClick: () => abrirMovimentacao('Suprimento') },
                    h(Icone, { nome: 'setaBaixo' }),
                    'Colocar dinheiro'
                  ),
                  h(
                    'button',
                    { type: 'button', className: 'btn btn-ghost', onClick: () => abrirMovimentacao('Sangria') },
                    h(Icone, { nome: 'setaCima' }),
                    'Tirar dinheiro'
                  )
                )
            ),

            resumo &&
              h(
                'div',
                { className: 'metric-grid' },
                h(
                  'div',
                  { className: 'metric destaque' },
                  h('div', { className: 'metric-label' }, 'Dinheiro que deve estar na gaveta'),
                  h('div', { className: 'metric-value' }, fmtMoeda(resumo.saldoEsperado)),
                  h('div', { className: 'metric-sub' }, 'Fundo de troco + dinheiro das vendas − retiradas')
                ),
                h(
                  'div',
                  { className: 'metric' },
                  h('div', { className: 'metric-label' }, 'Vendido em dinheiro'),
                  h('div', { className: 'metric-value', style: { color: 'var(--green)' } }, fmtMoeda(resumo.dinheiro)),
                  h('div', { className: 'metric-sub' }, 'Somente pagamentos em espécie')
                ),
                h(
                  'div',
                  { className: 'metric' },
                  h('div', { className: 'metric-label' }, 'Pix e cartões'),
                  h('div', { className: 'metric-value' }, fmtMoeda(resumo.pix + resumo.debito + resumo.credito)),
                  h(
                    'div',
                    { className: 'metric-sub' },
                    `Pix: ${fmtMoeda(resumo.pix)} · Cartões: ${fmtMoeda(resumo.debito + resumo.credito)}`
                  )
                ),
                h(
                  'div',
                  { className: 'metric' },
                  h('div', { className: 'metric-label' }, 'Vendas neste caixa'),
                  h('div', { className: 'metric-value' }, resumo.qtdVendas),
                  h('div', { className: 'metric-sub' }, `Total vendido: ${fmtMoeda(resumo.totalVendas)}`)
                )
              ),

            resumo &&
              h(
                'div',
                { className: 'actions-grid' },
                h(
                  'button',
                  { type: 'button', className: 'action-card', onClick: () => abrirMovimentacao('Suprimento') },
                  h('span', { className: 'action-icon verde' }, h(Icone, { nome: 'setaBaixo' })),
                  h('strong', null, 'Colocar dinheiro'),
                  h('span', null, 'Reforce o troco da gaveta.')
                ),
                h(
                  'button',
                  { type: 'button', className: 'action-card', onClick: () => abrirMovimentacao('Sangria') },
                  h('span', { className: 'action-icon laranja' }, h(Icone, { nome: 'setaCima' })),
                  h('strong', null, 'Tirar dinheiro'),
                  h('span', null, 'Leve dinheiro para o cofre com segurança.')
                ),
                h(
                  'button',
                  { type: 'button', className: 'action-card', onClick: () => { setErro(''); setFecharAberto(true); } },
                  h('span', { className: 'action-icon vermelho' }, h(Icone, { nome: 'cadeado' })),
                  h('strong', null, 'Fechar caixa'),
                  h('span', null, 'Conte o dinheiro e encerre o expediente.')
                )
              ),

            h(Alerta, { tipo: 'error' }, erro),

            movs.length > 0 &&
              h(
                'div',
                { className: 'card', style: { marginTop: '18px' } },
                h('div', { className: 'card-head' }, h('h2', null, 'Movimentações deste caixa')),
                h(
                  'div',
                  { className: 'table-wrap' },
                  h(
                    'table',
                    { className: 'table' },
                    h(
                      'thead',
                      null,
                      h(
                        'tr',
                        null,
                        h('th', null, 'Horário'),
                        h('th', null, 'Tipo'),
                        h('th', null, 'Motivo'),
                        h('th', { className: 'num' }, 'Valor')
                      )
                    ),
                    h(
                      'tbody',
                      null,
                      movs.map(mov => {
                        const saida = ['Saida', 'Sangria'].includes(mov.tipo);
                        return h(
                          'tr',
                          { key: mov.id },
                          h('td', null, fmtHora(mov.criado_em)),
                          h('td', null, h(Selo, { tipo: saida ? 'err' : 'ok' }, mov.tipo)),
                          h('td', null, mov.descricao),
                          h(
                            'td',
                            { className: 'num', style: { fontWeight: 700, color: saida ? 'var(--red)' : 'var(--green)' } },
                            `${saida ? '−' : '+'} ${fmtMoeda(mov.valor)}`
                          )
                        );
                      })
                    )
                  )
                )
              ),

            h(
              'div',
              { className: 'card', style: { marginTop: '18px' } },
              h('div', { className: 'card-head' }, h('h2', null, 'Caixas de hoje')),
              carregando
                ? h(Carregando, { texto: 'Carregando o histórico...' })
                : historico.length === 0
                ? h(Vazio, {
                    imagem: '/img/sem-vendas.svg',
                    titulo: 'Nenhum caixa registrado hoje',
                    texto: 'Assim que você abrir o caixa, ele aparece aqui.',
                  })
                : h(
                    'div',
                    { className: 'table-wrap' },
                    h(
                      'table',
                      { className: 'table' },
                      h(
                        'thead',
                        null,
                        h(
                          'tr',
                          null,
                          h('th', null, 'Abertura'),
                          h('th', null, 'Operador'),
                          h('th', null, 'Fechamento'),
                          h('th', { className: 'num' }, 'Diferença'),
                          h('th', { className: 'center' }, 'Status')
                        )
                      ),
                      h(
                        'tbody',
                        null,
                        historico.map(caixa => {
                          const diferenca = caixa.diferenca;
                          return h(
                            'tr',
                            { key: caixa.id },
                            h('td', null, fmtHora(caixa.aberto_em)),
                            h('td', null, caixa.usuario_nome),
                            h('td', null, caixa.fechado_em ? fmtHora(caixa.fechado_em) : '—'),
                            h(
                              'td',
                              {
                                className: 'num',
                                style: {
                                  fontWeight: 700,
                                  color:
                                    diferenca == null
                                      ? 'inherit'
                                      : diferenca < 0
                                      ? 'var(--red)'
                                      : diferenca > 0
                                      ? 'var(--green)'
                                      : 'inherit',
                                },
                              },
                              diferenca == null ? '—' : fmtMoeda(diferenca)
                            ),
                            h(
                              'td',
                              { className: 'center' },
                              h(Selo, { tipo: caixa.status === 'Aberto' ? 'ok' : 'muted' }, caixa.status)
                            )
                          );
                        })
                      )
                    )
                  )
            )
          ),

      h(
        Modal,
        {
          aberto: !!movTipo,
          titulo: movTipo === 'Sangria' ? 'Tirar dinheiro da gaveta' : 'Colocar dinheiro na gaveta',
          subtitulo:
            movTipo === 'Sangria'
              ? 'Use quando for levar dinheiro para o cofre ou pagar algo.'
              : 'Use quando precisar de mais troco na gaveta.',
          onClose: () => {
            if (!salvando) {
              setMovTipo(null);
              setErro('');
            }
          },
          children: h(
            'div',
            null,
            h(Alerta, { tipo: 'error' }, erro),
            h(
              Campo,
              { label: 'Valor (R$)', htmlFor: 'mov-valor' },
              h(CampoMoeda, {
                id: 'mov-valor',
                className: 'input input-lg',
                valor: movValor,
                onChange: setMovValor,
                autoFocus: true,
              })
            ),
            h(
              'div',
              { className: 'quick-values', style: { marginBottom: '16px' } },
              [10, 20, 50, 100].map(valor =>
                h(
                  'button',
                  {
                    key: valor,
                    type: 'button',
                    className: 'quick-value',
                    onClick: () => setMovValor(String(valor)),
                  },
                  fmtMoeda(valor)
                )
              )
            ),
            h(
              Campo,
              { label: 'Motivo', htmlFor: 'mov-motivo' },
              h(
                'div',
                { className: 'chips', style: { marginBottom: '8px' } },
                motivos.map(motivo =>
                  h(
                    'button',
                    {
                      key: motivo,
                      type: 'button',
                      className: cn('chip', movMotivo === motivo && 'active'),
                      onClick: () => setMovMotivo(motivo),
                    },
                    motivo
                  )
                )
              ),
              h('input', {
                id: 'mov-motivo',
                className: 'input',
                type: 'text',
                value: movMotivo,
                onChange: evento => setMovMotivo(evento.target.value),
                placeholder: 'Ex.: depósito no cofre',
              })
            )
          ),
          footer: h(
            'div',
            { style: { display: 'flex', gap: '9px', justifyContent: 'flex-end', width: '100%' } },
            h(
              'button',
              { type: 'button', className: 'btn btn-ghost', onClick: () => setMovTipo(null), disabled: salvando },
              'Cancelar'
            ),
            h(
              'button',
              { type: 'button', className: 'btn btn-success', onClick: salvarMovimentacao, disabled: salvando },
              salvando ? 'Salvando...' : 'Confirmar'
            )
          ),
        }
      ),

      h(
        Modal,
        {
          aberto: fecharAberto,
          titulo: 'Fechar o caixa',
          subtitulo: 'Conte todo o dinheiro que está na gaveta.',
          onClose: () => {
            if (!salvando) {
              setFecharAberto(false);
              setErro('');
            }
          },
          children: h(
            'div',
            null,
            h(Alerta, { tipo: 'error' }, erro),
            resumo &&
              h(
                'div',
                { className: 'hint warm' },
                h(Icone, { nome: 'info' }),
                h(
                  'div',
                  null,
                  'O sistema calcula ',
                  h('strong', null, fmtMoeda(resumo.saldoEsperado)),
                  ' na gaveta (fundo de troco + dinheiro das vendas − retiradas).'
                )
              ),
            h(
              Campo,
              {
                label: 'Quanto dinheiro você contou?',
                htmlFor: 'valor-contado',
                ajuda: 'Some as notas e moedas da gaveta e digite o total.',
              },
              h(CampoMoeda, {
                id: 'valor-contado',
                className: 'input input-lg',
                valor: valorContado,
                onChange: setValorContado,
                autoFocus: true,
              })
            ),
            diferencaContagem != null &&
              h(
                'div',
                { className: cn('troco-box', diferencaContagem < 0 && 'falta') },
                h(
                  'span',
                  null,
                  diferencaContagem === 0
                    ? 'Certinho, o valor confere'
                    : diferencaContagem > 0
                    ? 'Sobrou na gaveta'
                    : 'Faltou na gaveta'
                ),
                h('strong', null, fmtMoeda(Math.abs(diferencaContagem)))
              )
          ),
          footer: h(
            'div',
            { style: { display: 'flex', gap: '9px', justifyContent: 'flex-end', width: '100%' } },
            h(
              'button',
              { type: 'button', className: 'btn btn-ghost', onClick: () => setFecharAberto(false), disabled: salvando },
              'Cancelar'
            ),
            h(
              'button',
              { type: 'button', className: 'btn btn-danger', onClick: fecharCaixa, disabled: salvando },
              salvando ? 'Fechando...' : 'Fechar caixa'
            )
          ),
        }
      )
    );
  }

  // ==========================================================================
  // Tela: Produtos
  // ==========================================================================

  const PRODUTO_VAZIO = {
    id: 0,
    nome: '',
    codigoBarras: '',
    preco: '',
    custo: '',
    estoque: '',
    estoqueMinimo: '5',
    imagem: '',
    ativo: true,
  };

  const IMAGENS_PRONTAS = [
    { src: '/img/produtos/bebida.svg', nome: 'Bebida' },
    { src: '/img/produtos/lanche.svg', nome: 'Lanche' },
    { src: '/img/produtos/doce.svg', nome: 'Doce' },
    { src: '/img/produtos/cafe.svg', nome: 'Café' },
    { src: '/img/produtos/salgado.svg', nome: 'Salgado' },
    { src: '/img/produtos/outro.svg', nome: 'Outro' },
  ];

  function TelaProdutos({ user }) {
    const [produtos, setProdutos] = useState([]);
    const [carregando, setCarregando] = useState(true);
    const [busca, setBusca] = useState('');
    const [modal, setModal] = useState(false);
    const [form, setForm] = useState(PRODUTO_VAZIO);
    const [mostrarDetalhes, setMostrarDetalhes] = useState(false);
    const [erro, setErro] = useState('');
    const [salvando, setSalvando] = useState(false);
    const [ajuste, setAjuste] = useState(null);
    const [ajusteTipo, setAjusteTipo] = useState('Entrada');
    const [ajusteQtd, setAjusteQtd] = useState('');
    const [ajusteMotivo, setAjusteMotivo] = useState('Compra de fornecedor');
    const [erroAjuste, setErroAjuste] = useState('');
    const [salvandoAjuste, setSalvandoAjuste] = useState(false);
    const admin = user.perfil === 'Admin';

    const carregar = async () => {
      setCarregando(true);
      try {
        const lista = await api('/api/produtos?incluirInativos=true');
        setProdutos(lista);
      } catch (e) {
        setErro(e.message);
      } finally {
        setCarregando(false);
      }
    };

    useEffect(() => {
      carregar();
    }, []);

    const termo = normalizar(busca);
    const filtrados = useMemo(() => {
      if (!termo) return produtos;
      return produtos.filter(
        produto =>
          normalizar(produto.nome).includes(termo) ||
          normalizar(produto.codigo_barras).includes(termo)
      );
    }, [produtos, termo]);

    const abrirNovo = () => {
      setForm(PRODUTO_VAZIO);
      setMostrarDetalhes(false);
      setErro('');
      setModal(true);
    };

    const abrirEditar = produto => {
      setForm({
        id: produto.id,
        nome: produto.nome,
        codigoBarras: produto.codigo_barras || '',
        preco: String(produto.preco ?? ''),
        custo: String(produto.custo ?? ''),
        estoque: String(produto.estoque ?? ''),
        estoqueMinimo: String(produto.estoque_minimo ?? '0'),
        imagem: produto.imagem || '',
        ativo: Boolean(produto.ativo),
      });
      setMostrarDetalhes(false);
      setErro('');
      setModal(true);
    };

    const lerFoto = arquivo => {
      if (!arquivo) return;
      if (!arquivo.type || !arquivo.type.startsWith('image/')) {
        setErro('Escolha um arquivo de imagem (JPG, PNG...).');
        return;
      }
      if (arquivo.size > 12 * 1024 * 1024) {
        setErro('Esta foto é muito grande. Escolha uma imagem menor que 12 MB.');
        return;
      }
      const leitor = new FileReader();
      leitor.onload = () => {
        const imagem = new Image();
        imagem.onload = () => {
          const lado = Math.min(imagem.width, imagem.height);
          const sx = (imagem.width - lado) / 2;
          const sy = (imagem.height - lado) / 2;
          const canvas = document.createElement('canvas');
          canvas.width = 400;
          canvas.height = 400;
          const contexto = canvas.getContext('2d');
          contexto.fillStyle = '#FFFFFF';
          contexto.fillRect(0, 0, 400, 400);
          contexto.drawImage(imagem, sx, sy, lado, lado, 0, 0, 400, 400);
          const dados = canvas.toDataURL('image/jpeg', 0.82);
          setForm(atual => ({ ...atual, imagem: dados }));
        };
        imagem.onerror = () => setErro('Não foi possível abrir esta foto. Tente outra.');
        imagem.src = leitor.result;
      };
      leitor.onerror = () => setErro('Não foi possível ler o arquivo. Tente novamente.');
      leitor.readAsDataURL(arquivo);
    };

    const salvar = async () => {
      setErro('');
      if (!form.nome.trim()) {
        setErro('Digite o nome do produto.');
        return;
      }
      if (!(numeroMoeda(form.preco) > 0)) {
        setErro('Digite um preço de venda maior que zero.');
        return;
      }
      setSalvando(true);
      try {
        await api('/api/produtos', {
          method: 'POST',
          body: JSON.stringify({
            ...form,
            nome: form.nome.trim(),
            preco: numeroMoeda(form.preco),
            custo: numeroMoeda(form.custo),
            estoque: Number(form.estoque) || 0,
            estoqueMinimo: Number(form.estoqueMinimo) || 0,
            imagem: form.imagem || null,
          }),
        });
        setModal(false);
        await carregar();
      } catch (e) {
        setErro(e.message);
      } finally {
        setSalvando(false);
      }
    };

    const abrirAjuste = produto => {
      setAjuste(produto);
      setAjusteTipo('Entrada');
      setAjusteQtd('');
      setAjusteMotivo('Compra de fornecedor');
      setErroAjuste('');
    };

    const salvarAjuste = async () => {
      const quantidade = Number(ajusteQtd);
      if (!quantidade || quantidade <= 0) {
        setErroAjuste('Informe uma quantidade maior que zero.');
        return;
      }
      if (!ajusteMotivo.trim()) {
        setErroAjuste('Informe o motivo da alteração.');
        return;
      }
      setSalvandoAjuste(true);
      setErroAjuste('');
      try {
        const delta = ajusteTipo === 'Entrada' ? quantidade : -quantidade;
        await api(`/api/produtos/${ajuste.id}/ajustar`, {
          method: 'POST',
          body: JSON.stringify({ delta, motivo: ajusteMotivo.trim() }),
        });
        setAjuste(null);
        await carregar();
      } catch (e) {
        setErroAjuste(e.message);
      } finally {
        setSalvandoAjuste(false);
      }
    };

    const cardProduto = produto => {
      const baixo = produto.estoque <= produto.estoque_minimo;
      return h(
        'div',
        { key: produto.id, className: 'admin-card' },
        h(
          'div',
          { className: 'admin-foto' },
          h('img', { src: imagemDoProduto(produto), alt: produto.nome, loading: 'lazy' }),
          h(
            'span',
            { className: cn('admin-status', !produto.ativo && 'inativo') },
            produto.ativo ? 'À venda' : 'Inativo'
          )
        ),
        h(
          'div',
          { className: 'admin-info' },
          h('strong', null, produto.nome),
          h('span', { className: 'admin-preco' }, fmtMoeda(produto.preco)),
          h(
            'span',
            { className: cn('admin-estoque', baixo && produto.ativo && 'baixo') },
            `Estoque: ${produto.estoque} un.${baixo && produto.ativo ? ' · estoque baixo' : ''}`
          )
        ),
        admin &&
          h(
            'div',
            { className: 'admin-actions' },
            h(
              'button',
              { type: 'button', className: 'btn btn-ghost', onClick: () => abrirEditar(produto) },
              h(Icone, { nome: 'lapis', tamanho: 16 }),
              'Editar'
            ),
            h(
              'button',
              { type: 'button', className: 'btn btn-ghost', onClick: () => abrirAjuste(produto) },
              'Ajustar'
            )
          )
      );
    };

    return h(
      'div',
      null,
      h(
        'div',
        { className: 'page-head' },
        h(
          'div',
          null,
          h('h1', { className: 'page-title' }, 'Produtos'),
          h(
            'p',
            { className: 'page-sub' },
            admin
              ? 'Cadastre o que você vende, com foto e preço. A quantidade é baixada sozinha a cada venda.'
              : 'Veja os produtos e a quantidade disponível. Só o administrador pode alterar.'
          )
        ),
        admin &&
          h(
            'button',
            { type: 'button', className: 'btn btn-success', onClick: abrirNovo },
            h(Icone, { nome: 'mais' }),
            'Adicionar produto'
          )
      ),

      h(Alerta, { tipo: 'error' }, erro),

      h(
        'div',
        { className: 'search-box' },
        h(Icone, { nome: 'busca' }),
        h('input', {
          className: 'input input-lg',
          type: 'text',
          placeholder: 'Buscar produto...',
          value: busca,
          onChange: evento => setBusca(evento.target.value),
          'aria-label': 'Buscar produto',
        }),
        busca &&
          h(
            'button',
            { type: 'button', className: 'search-clear', onClick: () => setBusca(''), 'aria-label': 'Limpar busca' },
            h(Icone, { nome: 'x', tamanho: 18 })
          )
      ),

      carregando
        ? h(Carregando, { texto: 'Carregando os produtos...' })
        : filtrados.length === 0
        ? h(
            'div',
            { className: 'card' },
            h(Vazio, {
              imagem: '/img/sem-produtos.svg',
              titulo: busca ? 'Nenhum produto encontrado' : 'Nenhum produto cadastrado',
              texto: busca
                ? 'Tente outro nome. Você não precisa colocar acento.'
                : admin
                ? 'Toque em “Adicionar produto” para começar.'
                : 'Peça ao administrador para cadastrar os produtos.',
              children: admin && !busca
                ? h(
                    'button',
                    { type: 'button', className: 'btn btn-success', onClick: abrirNovo },
                    h(Icone, { nome: 'mais' }),
                    'Adicionar produto'
                  )
                : null,
            })
          )
        : h('div', { className: 'admin-grid' }, filtrados.map(cardProduto)),

      h(
        Modal,
        {
          aberto: modal,
          titulo: form.id ? 'Editar produto' : 'Adicionar produto',
          subtitulo: 'Quanto mais simples, melhor. Só o nome e o preço são obrigatórios.',
          tamanho: 'modal-lg',
          onClose: () => {
            if (!salvando) setModal(false);
          },
          children: h(
            'div',
            null,
            h(Alerta, { tipo: 'error' }, erro),
            h(
              'div',
              { className: 'foto-picker' },
              h('img', {
                className: 'foto-preview',
                src: imagemDoProduto(form),
                alt: 'Prévia da foto do produto',
              }),
              h(
                'div',
                null,
                h(
                  'div',
                  { className: 'foto-actions' },
                  h(
                    'label',
                    { className: 'btn btn-ghost btn-sm', htmlFor: 'foto-arquivo' },
                    h(Icone, { nome: 'camera', tamanho: 18 }),
                    'Escolher foto'
                  ),
                  h('input', {
                    id: 'foto-arquivo',
                    type: 'file',
                    accept: 'image/*',
                    style: { display: 'none' },
                    onChange: evento => {
                      const arquivo = evento.target.files && evento.target.files[0];
                      if (arquivo) lerFoto(arquivo);
                      evento.target.value = '';
                    },
                  }),
                  form.imagem &&
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'btn btn-ghost btn-sm',
                        onClick: () => setForm({ ...form, imagem: '' }),
                      },
                      'Remover foto'
                    )
                ),
                h(
                  'div',
                  { className: 'foto-galeria' },
                  IMAGENS_PRONTAS.map(opcao =>
                    h(
                      'button',
                      {
                        key: opcao.src,
                        type: 'button',
                        className: cn('foto-opcao', form.imagem === opcao.src && 'selected'),
                        onClick: () => setForm({ ...form, imagem: opcao.src }),
                        title: opcao.nome,
                      },
                      h('img', { src: opcao.src, alt: opcao.nome })
                    )
                  )
                ),
                h(
                  'div',
                  { className: 'foto-ajuda' },
                  'Se não escolher foto, o sistema cria uma capa com a inicial do produto.'
                )
              )
            ),

            h(
              Campo,
              { label: 'Nome do produto', htmlFor: 'produto-nome' },
              h('input', {
                id: 'produto-nome',
                className: 'input',
                type: 'text',
                placeholder: 'Ex.: Água mineral 500ml',
                value: form.nome,
                onChange: evento => setForm({ ...form, nome: evento.target.value }),
                autoFocus: true,
              })
            ),

            h(
              'div',
              { className: 'form-grid form-grid-2' },
              h(
                Campo,
                { label: 'Preço de venda (R$)', htmlFor: 'produto-preco' },
                h(CampoMoeda, {
                  id: 'produto-preco',
                  valor: form.preco,
                  onChange: valor => setForm({ ...form, preco: valor }),
                })
              ),
              !form.id &&
                h(
                  Campo,
                  {
                    label: 'Quantidade em estoque',
                    htmlFor: 'produto-estoque',
                    ajuda: 'Quantas unidades você tem hoje?',
                  },
                  h('input', {
                    id: 'produto-estoque',
                    className: 'input',
                    type: 'number',
                    min: '0',
                    placeholder: '0',
                    value: form.estoque,
                    onChange: evento => setForm({ ...form, estoque: evento.target.value }),
                  })
                )
            ),

            form.id > 0 &&
              h(
                'div',
                { className: 'hint warm' },
                h(Icone, { nome: 'info' }),
                h(
                  'div',
                  null,
                  'Estoque atual: ',
                  h('strong', null, `${form.estoque} un.`),
                  ' Para mudar a quantidade, use o botão “Ajustar” na lista de produtos.'
                )
              ),

            h(
              'button',
              {
                type: 'button',
                className: 'link-btn',
                onClick: () => setMostrarDetalhes(!mostrarDetalhes),
                style: { marginBottom: '10px' },
              },
              h(Icone, { nome: mostrarDetalhes ? 'menos' : 'mais', tamanho: 16 }),
              mostrarDetalhes ? 'Menos detalhes' : 'Mais detalhes (opcional)'
            ),

            mostrarDetalhes &&
              h(
                'div',
                null,
                h(
                  'div',
                  { className: 'form-grid form-grid-2' },
                  h(
                    Campo,
                    {
                      label: 'Quanto você pagou (R$)',
                      htmlFor: 'produto-custo',
                      ajuda: 'Serve para calcular seu lucro.',
                    },
                    h(CampoMoeda, {
                      id: 'produto-custo',
                      valor: form.custo,
                      onChange: valor => setForm({ ...form, custo: valor }),
                    })
                  ),
                  h(
                    Campo,
                    {
                      label: 'Código de barras',
                      htmlFor: 'produto-codigo',
                      ajuda: 'Opcional. Ajuda a passar o leitor.',
                    },
                    h('input', {
                      id: 'produto-codigo',
                      className: 'input',
                      type: 'text',
                      value: form.codigoBarras,
                      onChange: evento => setForm({ ...form, codigoBarras: evento.target.value }),
                    })
                  )
                ),
                h(
                  Campo,
                  {
                    label: 'Avisar quando o estoque chegar a',
                    htmlFor: 'produto-minimo',
                    ajuda: 'O sistema mostra um alerta quando a quantidade ficar baixa.',
                  },
                  h('input', {
                    id: 'produto-minimo',
                    className: 'input',
                    type: 'number',
                    min: '0',
                    value: form.estoqueMinimo,
                    onChange: evento => setForm({ ...form, estoqueMinimo: evento.target.value }),
                  })
                )
              ),

            h(
              'label',
              { className: 'check-row' },
              h('input', {
                type: 'checkbox',
                checked: form.ativo,
                onChange: evento => setForm({ ...form, ativo: evento.target.checked }),
              }),
              h(
                'span',
                null,
                h('strong', null, 'Produto à venda'),
                h('span', { className: 'field-help', style: { marginTop: '2px' } }, 'Desmarque se não quiser que ele apareça na tela de venda.')
              )
            )
          ),
          footer: h(
            'div',
            { style: { display: 'flex', gap: '9px', justifyContent: 'flex-end', width: '100%' } },
            h(
              'button',
              { type: 'button', className: 'btn btn-ghost', onClick: () => setModal(false), disabled: salvando },
              'Cancelar'
            ),
            h(
              'button',
              { type: 'button', className: 'btn btn-success', onClick: salvar, disabled: salvando },
              salvando ? 'Salvando...' : 'Salvar produto'
            )
          ),
        }
      ),

      h(
        Modal,
        {
          aberto: !!ajuste,
          titulo: 'Ajustar estoque',
          subtitulo: ajuste ? ajuste.nome : '',
          onClose: () => {
            if (!salvandoAjuste) setAjuste(null);
          },
          children: h(
            'div',
            null,
            h(Alerta, { tipo: 'error' }, erroAjuste),
            ajuste &&
              h(
                'div',
                { className: 'metric destaque', style: { marginBottom: '16px' } },
                h('div', { className: 'metric-label' }, 'Quantidade atual'),
                h('div', { className: 'metric-value' }, `${ajuste.estoque} un.`)
              ),
            h(
              'div',
              { className: 'chips', style: { marginBottom: '14px' } },
              h(
                'button',
                {
                  type: 'button',
                  className: cn('chip', ajusteTipo === 'Entrada' && 'active'),
                  onClick: () => {
                    setAjusteTipo('Entrada');
                    setAjusteMotivo('Compra de fornecedor');
                  },
                },
                'Entrou mercadoria'
              ),
              h(
                'button',
                {
                  type: 'button',
                  className: cn('chip', ajusteTipo === 'Saida' && 'active'),
                  onClick: () => {
                    setAjusteTipo('Saida');
                    setAjusteMotivo('Perda ou quebra');
                  },
                },
                'Saiu mercadoria'
              )
            ),
            h(
              Campo,
              { label: 'Quantidade', htmlFor: 'ajuste-qtd' },
              h('input', {
                id: 'ajuste-qtd',
                className: 'input input-lg',
                type: 'number',
                min: '1',
                step: '1',
                placeholder: 'Ex.: 10',
                value: ajusteQtd,
                onChange: evento => setAjusteQtd(evento.target.value),
                autoFocus: true,
              })
            ),
            h(
              Campo,
              { label: 'Motivo', htmlFor: 'ajuste-motivo' },
              h(
                'div',
                { className: 'chips', style: { marginBottom: '8px' } },
                (ajusteTipo === 'Entrada'
                  ? ['Compra de fornecedor', 'Devolução', 'Contagem']
                  : ['Perda ou quebra', 'Vencimento', 'Contagem']
                ).map(motivo =>
                  h(
                    'button',
                    {
                      key: motivo,
                      type: 'button',
                      className: cn('chip', ajusteMotivo === motivo && 'active'),
                      onClick: () => setAjusteMotivo(motivo),
                    },
                    motivo
                  )
                )
              ),
              h('input', {
                id: 'ajuste-motivo',
                className: 'input',
                type: 'text',
                value: ajusteMotivo,
                onChange: evento => setAjusteMotivo(evento.target.value),
              })
            )
          ),
          footer: h(
            'div',
            { style: { display: 'flex', gap: '9px', justifyContent: 'flex-end', width: '100%' } },
            h(
              'button',
              { type: 'button', className: 'btn btn-ghost', onClick: () => setAjuste(null), disabled: salvandoAjuste },
              'Cancelar'
            ),
            h(
              'button',
              { type: 'button', className: 'btn btn-success', onClick: salvarAjuste, disabled: salvandoAjuste },
              salvandoAjuste ? 'Salvando...' : 'Confirmar ajuste'
            )
          ),
        }
      )
    );
  }

  // ==========================================================================
  // Tela: Vendas
  // ==========================================================================

  const PERIODOS = [
    { id: 'hoje', rotulo: 'Hoje' },
    { id: 'ontem', rotulo: 'Ontem' },
    { id: '7', rotulo: 'Últimos 7 dias' },
    { id: 'mes', rotulo: 'Este mês' },
  ];

  const nomeFormas = {
    Dinheiro: 'Dinheiro',
    Pix: 'Pix',
    Debito: 'Débito',
    Credito: 'Crédito',
  };

  function TelaVendas({ user }) {
    const [vendas, setVendas] = useState([]);
    const [carregando, setCarregando] = useState(true);
    const [periodo, setPeriodo] = useState('hoje');
    const [detalhe, setDetalhe] = useState(null);
    const [cancelar, setCancelar] = useState(null);
    const [erro, setErro] = useState('');
    const [aviso, setAviso] = useState('');
    const [cancelando, setCancelando] = useState(false);

    const carregar = async () => {
      setCarregando(true);
      setErro('');
      try {
        const { de, ate } = intervalo(periodo);
        const lista = await api(`/api/vendas?de=${de}&ate=${ate}`);
        setVendas(lista);
      } catch (e) {
        setErro(e.message);
      } finally {
        setCarregando(false);
      }
    };

    useEffect(() => {
      setDetalhe(null);
      setAviso('');
      carregar();
    }, [periodo]);

    const abrirDetalhe = async venda => {
      try {
        const completa = await api(`/api/vendas/${venda.id}`);
        setDetalhe(completa);
      } catch (e) {
        setErro(e.message);
      }
    };

    const confirmarCancelamento = async () => {
      if (!cancelar) return;
      setCancelando(true);
      setErro('');
      try {
        await api(`/api/vendas/${cancelar.id}/cancelar`, { method: 'POST' });
        setCancelar(null);
        setDetalhe(null);
        setAviso('Venda cancelada. Os produtos voltaram para o estoque.');
        await carregar();
      } catch (e) {
        setErro(e.message);
      } finally {
        setCancelando(false);
      }
    };

    const concluidas = vendas.filter(venda => venda.status === 'Concluida');
    const totalPeriodo = concluidas.reduce((soma, venda) => soma + Number(venda.total || 0), 0);

    return h(
      'div',
      null,
      h(
        'div',
        { className: 'page-head' },
        h(
          'div',
          null,
          h('h1', { className: 'page-title' }, 'Vendas'),
          h(
            'p',
            { className: 'page-sub' },
            'Veja o que foi vendido, abra o cupom de novo ou cancele uma venda feita por engano.'
          )
        )
      ),

      h(
        'div',
        { className: 'chips', style: { marginBottom: '16px' } },
        PERIODOS.map(opcao =>
          h(
            'button',
            {
              key: opcao.id,
              type: 'button',
              className: cn('chip', periodo === opcao.id && 'active'),
              onClick: () => setPeriodo(opcao.id),
            },
            opcao.rotulo
          )
        )
      ),

      h(Alerta, { tipo: 'error' }, erro),
      h(Alerta, { tipo: 'success' }, aviso),

      h(
        'div',
        { className: 'sales-summary' },
        h(
          'div',
          null,
          h('div', { className: 'label' }, 'Vendido no período'),
          h('div', { className: 'big' }, fmtMoeda(totalPeriodo))
        ),
        h(
          'div',
          null,
          h('div', { className: 'label' }, 'Vendas concluídas'),
          h('div', { className: 'big' }, concluidas.length)
        ),
        h(
          'div',
          null,
          h('div', { className: 'label' }, 'Média por venda'),
          h('div', { className: 'big' }, fmtMoeda(concluidas.length ? totalPeriodo / concluidas.length : 0))
        )
      ),

      carregando
        ? h(Carregando, { texto: 'Carregando as vendas...' })
        : vendas.length === 0
        ? h(
            'div',
            { className: 'card' },
            h(Vazio, {
              imagem: '/img/sem-vendas.svg',
              titulo: 'Nenhuma venda neste período',
              texto: 'Quando você vender, a venda aparece aqui com o valor e o cupom.',
              children: h(
                'button',
                { type: 'button', className: 'btn btn-success', onClick: () => window.location.reload() },
                'Atualizar lista'
              ),
            })
          )
        : h(
            'div',
            { className: 'sales-list' },
            vendas.map(venda => {
              const formas = String(venda.formas || '')
                .split(',')
                .filter(Boolean)
                .map(forma => nomeFormas[forma] || forma)
                .join(' + ');
              return h(
                'button',
                {
                  key: venda.id,
                  type: 'button',
                  className: 'sale-card',
                  onClick: () => abrirDetalhe(venda),
                },
                h(
                  'div',
                  { className: 'sale-time' },
                  fmtHora(venda.criado_em),
                  h('span', null, fmtDataLocal(venda.criado_em))
                ),
                h(
                  'div',
                  { className: 'sale-main' },
                  h(
                    'div',
                    { className: 'row', style: { gap: '7px', flexWrap: 'wrap' } },
                    h('strong', null, `Venda nº ${String(venda.id).padStart(6, '0')}`),
                    venda.status === 'Cancelada' && h(Selo, { tipo: 'err' }, 'Cancelada')
                  ),
                  h(
                    'div',
                    { className: cn('sale-meta', venda.status === 'Cancelada' && 'cancelada') },
                    `${venda.qtd_itens || 0} item(ns)${formas ? ` · ${formas}` : ''}${venda.cliente_nome ? ` · ${venda.cliente_nome}` : ''}`
                  )
                ),
                h(
                  'div',
                  { className: cn('sale-total', venda.status === 'Cancelada' && 'cancelada') },
                  fmtMoeda(venda.total)
                ),
                h(
                  'div',
                  { className: 'sale-chevron' },
                  h(Icone, { nome: 'setaDireita', tamanho: 18 })
                )
              );
            })
          ),

      h(
        Modal,
        {
          aberto: !!detalhe,
          titulo: detalhe ? `Venda nº ${String(detalhe.id).padStart(6, '0')}` : '',
          subtitulo: detalhe ? fmtDataHora(detalhe.criado_em) : '',
          tamanho: 'modal-lg',
          onClose: () => setDetalhe(null),
          children: detalhe && h(Comprovante80mm, { venda: detalhe }),
          footer:
            detalhe &&
            h(
              'div',
              { style: { display: 'flex', gap: '9px', justifyContent: 'space-between', width: '100%', flexWrap: 'wrap' } },
              h(
                'div',
                null,
                user.perfil === 'Admin' &&
                  detalhe.status === 'Concluida' &&
                  h(
                    'button',
                    { type: 'button', className: 'btn btn-danger btn-sm', onClick: () => setCancelar(detalhe) },
                    h(Icone, { nome: 'x', tamanho: 17 }),
                    'Cancelar venda'
                  )
              ),
              h(
                'div',
                { style: { display: 'flex', gap: '8px' } },
                h(
                  'button',
                  { type: 'button', className: 'btn btn-ghost', onClick: () => window.print() },
                  h(Icone, { nome: 'impressora' }),
                  'Imprimir'
                ),
                h('button', { type: 'button', className: 'btn btn-success', onClick: () => setDetalhe(null) }, 'Fechar')
              )
            ),
        }
      ),

      h(Confirmar, {
        aberto: !!cancelar,
        titulo: 'Cancelar esta venda?',
        texto: cancelar
          ? `A venda nº ${String(cancelar.id).padStart(6, '0')} será cancelada e os produtos voltam ao estoque. Só é possível cancelar enquanto o caixa estiver aberto.`
          : '',
        erro,
        confirmar: 'Sim, cancelar venda',
        cancelar: 'Voltar',
        perigo: true,
        carregando: cancelando,
        onConfirm: confirmarCancelamento,
        onClose: () => !cancelando && setCancelar(null),
      })
    );
  }

  // ==========================================================================
  // Tela: Clientes
  // ==========================================================================

  function TelaClientes() {
    const [clientes, setClientes] = useState([]);
    const [carregando, setCarregando] = useState(true);
    const [busca, setBusca] = useState('');
    const [modal, setModal] = useState(false);
    const [form, setForm] = useState({ id: 0, nome: '', cpfCnpj: '', telefone: '', email: '', ativo: true });
    const [erro, setErro] = useState('');
    const [salvando, setSalvando] = useState(false);

    const carregar = async () => {
      setCarregando(true);
      try {
        const lista = await api('/api/clientes?incluirInativos=true');
        setClientes(lista);
      } catch (e) {
        setErro(e.message);
      } finally {
        setCarregando(false);
      }
    };

    useEffect(() => {
      carregar();
    }, []);

    const termo = normalizar(busca);
    const filtrados = useMemo(() => {
      if (!termo) return clientes;
      return clientes.filter(
        cliente =>
          normalizar(cliente.nome).includes(termo) ||
          normalizar(cliente.telefone).includes(termo) ||
          normalizar(cliente.cpf_cnpj).includes(termo)
      );
    }, [clientes, termo]);

    const abrirNovo = () => {
      setForm({ id: 0, nome: '', cpfCnpj: '', telefone: '', email: '', ativo: true });
      setErro('');
      setModal(true);
    };

    const abrirEditar = cliente => {
      setForm({
        id: cliente.id,
        nome: cliente.nome,
        cpfCnpj: cliente.cpf_cnpj || '',
        telefone: cliente.telefone || '',
        email: cliente.email || '',
        ativo: Boolean(cliente.ativo),
      });
      setErro('');
      setModal(true);
    };

    const salvar = async () => {
      if (!form.nome.trim()) {
        setErro('Digite o nome do cliente.');
        return;
      }
      setSalvando(true);
      setErro('');
      try {
        await api('/api/clientes', { method: 'POST', body: JSON.stringify(form) });
        setModal(false);
        await carregar();
      } catch (e) {
        setErro(e.message);
      } finally {
        setSalvando(false);
      }
    };

    return h(
      'div',
      null,
      h(
        'div',
        { className: 'page-head' },
        h(
          'div',
          null,
          h('h1', { className: 'page-title' }, 'Clientes'),
          h(
            'p',
            { className: 'page-sub' },
            'Identifique o cliente na venda para guardar o histórico. Não é obrigatório.'
          )
        ),
        h(
          'button',
          { type: 'button', className: 'btn btn-success', onClick: abrirNovo },
          h(Icone, { nome: 'mais' }),
          'Novo cliente'
        )
      ),

      h(Alerta, { tipo: 'error' }, erro),

      h(
        'div',
        { className: 'search-box' },
        h(Icone, { nome: 'busca' }),
        h('input', {
          className: 'input input-lg',
          type: 'text',
          placeholder: 'Buscar por nome, telefone ou CPF...',
          value: busca,
          onChange: evento => setBusca(evento.target.value),
          'aria-label': 'Buscar cliente',
        })
      ),

      carregando
        ? h(Carregando, { texto: 'Carregando os clientes...' })
        : filtrados.length === 0
        ? h(
            'div',
            { className: 'card' },
            h(Vazio, {
              imagem: '/img/sem-produtos.svg',
              titulo: busca ? 'Nenhum cliente encontrado' : 'Nenhum cliente cadastrado',
              texto: busca ? 'Tente outro nome ou telefone.' : 'Cadastre um cliente para identificar as vendas.',
              children: !busca
                ? h('button', { type: 'button', className: 'btn btn-success', onClick: abrirNovo }, 'Novo cliente')
                : null,
            })
          )
        : h(
            'div',
            { className: 'card flush' },
            h(
              'div',
              { className: 'table-wrap' },
              h(
                'table',
                { className: 'table' },
                h(
                  'thead',
                  null,
                  h(
                    'tr',
                    null,
                    h('th', null, 'Cliente'),
                    h('th', null, 'Telefone'),
                    h('th', { className: 'center' }, 'Status'),
                    h('th', { className: 'center' }, 'Ações')
                  )
                ),
                h(
                  'tbody',
                  null,
                  filtrados.map(cliente =>
                    h(
                      'tr',
                      { key: cliente.id },
                      h(
                        'td',
                        null,
                        h('div', { style: { fontWeight: 700 } }, cliente.nome),
                        h(
                          'div',
                          { className: 'muted', style: { fontSize: '12px' } },
                          [cliente.cpf_cnpj, cliente.email].filter(Boolean).join(' · ') || 'Sem CPF/e-mail'
                        )
                      ),
                      h('td', null, cliente.telefone || '—'),
                      h(
                        'td',
                        { className: 'center' },
                        h(Selo, { tipo: cliente.ativo ? 'ok' : 'muted' }, cliente.ativo ? 'Ativo' : 'Inativo')
                      ),
                      h(
                        'td',
                        { className: 'center' },
                        h(
                          'button',
                          { type: 'button', className: 'btn btn-ghost btn-sm', onClick: () => abrirEditar(cliente) },
                          'Editar'
                        )
                      )
                    )
                  )
                )
              )
            )
          ),

      h(
        Modal,
        {
          aberto: modal,
          titulo: form.id ? 'Editar cliente' : 'Novo cliente',
          subtitulo: 'Só o nome é obrigatório.',
          onClose: () => {
            if (!salvando) setModal(false);
          },
          children: h(
            'div',
            null,
            h(Alerta, { tipo: 'error' }, erro),
            h(
              Campo,
              { label: 'Nome do cliente', htmlFor: 'cliente-nome' },
              h('input', {
                id: 'cliente-nome',
                className: 'input',
                type: 'text',
                value: form.nome,
                onChange: evento => setForm({ ...form, nome: evento.target.value }),
                autoFocus: true,
              })
            ),
            h(
              'div',
              { className: 'form-grid form-grid-2' },
              h(
                Campo,
                { label: 'CPF ou CNPJ', htmlFor: 'cliente-cpf' },
                h('input', {
                  id: 'cliente-cpf',
                  className: 'input',
                  type: 'text',
                  value: form.cpfCnpj,
                  onChange: evento => setForm({ ...form, cpfCnpj: evento.target.value }),
                })
              ),
              h(
                Campo,
                { label: 'Telefone / WhatsApp', htmlFor: 'cliente-telefone' },
                h('input', {
                  id: 'cliente-telefone',
                  className: 'input',
                  type: 'text',
                  value: form.telefone,
                  onChange: evento => setForm({ ...form, telefone: evento.target.value }),
                })
              )
            ),
            h(
              Campo,
              { label: 'E-mail', htmlFor: 'cliente-email' },
              h('input', {
                id: 'cliente-email',
                className: 'input',
                type: 'email',
                value: form.email,
                onChange: evento => setForm({ ...form, email: evento.target.value }),
              })
            ),
            h(
              'label',
              { className: 'check-row' },
              h('input', {
                type: 'checkbox',
                checked: form.ativo,
                onChange: evento => setForm({ ...form, ativo: evento.target.checked }),
              }),
              h('span', null, 'Cliente ativo')
            )
          ),
          footer: h(
            'div',
            { style: { display: 'flex', gap: '9px', justifyContent: 'flex-end', width: '100%' } },
            h('button', { type: 'button', className: 'btn btn-ghost', onClick: () => setModal(false), disabled: salvando }, 'Cancelar'),
            h('button', { type: 'button', className: 'btn btn-success', onClick: salvar, disabled: salvando }, salvando ? 'Salvando...' : 'Salvar cliente')
          ),
        }
      )
    );
  }

  // ==========================================================================
  // Tela: Usuários
  // ==========================================================================

  function TelaUsuarios() {
    const [usuarios, setUsuarios] = useState([]);
    const [carregando, setCarregando] = useState(true);
    const [modal, setModal] = useState(false);
    const [form, setForm] = useState({ id: 0, nome: '', email: '', perfil: 'Operador', senha: '', ativo: true });
    const [erro, setErro] = useState('');
    const [salvando, setSalvando] = useState(false);

    const carregar = async () => {
      setCarregando(true);
      try {
        const lista = await api('/api/usuarios');
        setUsuarios(lista);
      } catch (e) {
        setErro(e.message);
      } finally {
        setCarregando(false);
      }
    };

    useEffect(() => {
      carregar();
    }, []);

    const abrirNovo = () => {
      setForm({ id: 0, nome: '', email: '', perfil: 'Operador', senha: '', ativo: true });
      setErro('');
      setModal(true);
    };

    const abrirEditar = usuario => {
      setForm({
        id: usuario.id,
        nome: usuario.nome,
        email: usuario.email,
        perfil: usuario.perfil,
        senha: '',
        ativo: Boolean(usuario.ativo),
      });
      setErro('');
      setModal(true);
    };

    const salvar = async () => {
      if (!form.nome.trim()) {
        setErro('Digite o nome do usuário.');
        return;
      }
      if (!form.email.trim()) {
        setErro('Digite o e-mail de acesso.');
        return;
      }
      if (!form.id && form.senha.length < 6) {
        setErro('A senha precisa ter pelo menos 6 caracteres.');
        return;
      }
      setSalvando(true);
      setErro('');
      try {
        await api('/api/usuarios', { method: 'POST', body: JSON.stringify(form) });
        setModal(false);
        await carregar();
      } catch (e) {
        setErro(e.message);
      } finally {
        setSalvando(false);
      }
    };

    return h(
      'div',
      null,
      h(
        'div',
        { className: 'page-head' },
        h(
          'div',
          null,
          h('h1', { className: 'page-title' }, 'Usuários'),
          h(
            'p',
            { className: 'page-sub' },
            'Crie um acesso para cada pessoa. O Operador vende e mexe no caixa; o Administrador pode tudo.'
          )
        ),
        h(
          'button',
          { type: 'button', className: 'btn btn-success', onClick: abrirNovo },
          h(Icone, { nome: 'mais' }),
          'Novo usuário'
        )
      ),

      h(Alerta, { tipo: 'error' }, erro),

      carregando
        ? h(Carregando, { texto: 'Carregando os usuários...' })
        : h(
            'div',
            { className: 'card flush' },
            h(
              'div',
              { className: 'table-wrap' },
              h(
                'table',
                { className: 'table' },
                h(
                  'thead',
                  null,
                  h(
                    'tr',
                    null,
                    h('th', null, 'Nome'),
                    h('th', null, 'E-mail'),
                    h('th', null, 'Perfil'),
                    h('th', { className: 'center' }, 'Status'),
                    h('th', { className: 'center' }, 'Ações')
                  )
                ),
                h(
                  'tbody',
                  null,
                  usuarios.map(usuario =>
                    h(
                      'tr',
                      { key: usuario.id },
                      h('td', { style: { fontWeight: 700 } }, usuario.nome),
                      h('td', null, usuario.email),
                      h('td', null, h(Selo, { tipo: usuario.perfil === 'Admin' ? 'ok' : 'muted' }, nomePerfil(usuario.perfil))),
                      h(
                        'td',
                        { className: 'center' },
                        h(Selo, { tipo: usuario.ativo ? 'ok' : 'err' }, usuario.ativo ? 'Ativo' : 'Inativo')
                      ),
                      h(
                        'td',
                        { className: 'center' },
                        h('button', { type: 'button', className: 'btn btn-ghost btn-sm', onClick: () => abrirEditar(usuario) }, 'Editar')
                      )
                    )
                  )
                )
              )
            )
          ),

      h(
        Modal,
        {
          aberto: modal,
          titulo: form.id ? 'Editar usuário' : 'Novo usuário',
          subtitulo: 'Cada pessoa usa o próprio e-mail e senha.',
          onClose: () => {
            if (!salvando) setModal(false);
          },
          children: h(
            'div',
            null,
            h(Alerta, { tipo: 'error' }, erro),
            h(
              Campo,
              { label: 'Nome completo', htmlFor: 'usuario-nome' },
              h('input', {
                id: 'usuario-nome',
                className: 'input',
                type: 'text',
                value: form.nome,
                onChange: evento => setForm({ ...form, nome: evento.target.value }),
                autoFocus: true,
              })
            ),
            h(
              Campo,
              { label: 'E-mail de acesso', htmlFor: 'usuario-email' },
              h('input', {
                id: 'usuario-email',
                className: 'input',
                type: 'email',
                value: form.email,
                onChange: evento => setForm({ ...form, email: evento.target.value }),
              })
            ),
            h(
              Campo,
              { label: 'Perfil de permissão', htmlFor: 'usuario-perfil' },
              h(
                'select',
                {
                  id: 'usuario-perfil',
                  className: 'input',
                  value: form.perfil,
                  onChange: evento => setForm({ ...form, perfil: evento.target.value }),
                },
                h('option', { value: 'Operador' }, 'Operador — vende e mexe no caixa'),
                h('option', { value: 'Admin' }, 'Administrador — acesso completo')
              )
            ),
            h(
              Campo,
              {
                label: form.id ? 'Nova senha (deixe vazio para manter)' : 'Senha de acesso',
                htmlFor: 'usuario-senha',
                ajuda: 'Mínimo de 6 caracteres. Anote e entregue para a pessoa.',
              },
              h('input', {
                id: 'usuario-senha',
                className: 'input',
                type: 'password',
                autoComplete: 'new-password',
                value: form.senha,
                onChange: evento => setForm({ ...form, senha: evento.target.value }),
              })
            ),
            h(
              'label',
              { className: 'check-row' },
              h('input', {
                type: 'checkbox',
                checked: form.ativo,
                onChange: evento => setForm({ ...form, ativo: evento.target.checked }),
              }),
              h('span', null, 'Usuário ativo')
            )
          ),
          footer: h(
            'div',
            { style: { display: 'flex', gap: '9px', justifyContent: 'flex-end', width: '100%' } },
            h('button', { type: 'button', className: 'btn btn-ghost', onClick: () => setModal(false), disabled: salvando }, 'Cancelar'),
            h('button', { type: 'button', className: 'btn btn-success', onClick: salvar, disabled: salvando }, salvando ? 'Salvando...' : 'Salvar usuário')
          ),
        }
      )
    );
  }

  // ==========================================================================
  // Tela: Fluxo de caixa
  // ==========================================================================

  function TelaFluxo() {
    const [dias, setDias] = useState([]);
    const [periodo, setPeriodo] = useState('7');
    const [carregando, setCarregando] = useState(true);
    const [erro, setErro] = useState('');

    const carregar = async () => {
      setCarregando(true);
      try {
        const { de, ate } = intervalo(periodo);
        const lista = await api(`/api/relatorios/fluxo?de=${de}&ate=${ate}`);
        setDias(lista);
      } catch (e) {
        setErro(e.message);
      } finally {
        setCarregando(false);
      }
    };

    useEffect(() => {
      carregar();
    }, [periodo]);

    const totais = dias.reduce(
      (acc, dia) => ({
        vendas: acc.vendas + Number(dia.vendas || 0),
        entradas: acc.entradas + Number(dia.entradas || 0),
        saidas: acc.saidas + Number(dia.saidas || 0),
        saldo: acc.saldo + Number(dia.saldo || 0),
      }),
      { vendas: 0, entradas: 0, saidas: 0, saldo: 0 }
    );

    return h(
      'div',
      null,
      h(
        'div',
        { className: 'page-head' },
        h(
          'div',
          null,
          h('h1', { className: 'page-title' }, 'Fluxo de caixa'),
          h('p', { className: 'page-sub' }, 'Entradas e saídas de dinheiro, dia a dia.')
        )
      ),

      h(
        'div',
        { className: 'chips', style: { marginBottom: '16px' } },
        PERIODOS.map(opcao =>
          h(
            'button',
            {
              key: opcao.id,
              type: 'button',
              className: cn('chip', periodo === opcao.id && 'active'),
              onClick: () => setPeriodo(opcao.id),
            },
            opcao.rotulo
          )
        )
      ),

      h(Alerta, { tipo: 'error' }, erro),

      h(
        'div',
        { className: 'metric-grid', style: { marginBottom: '18px' } },
        h(
          'div',
          { className: 'metric', style: { background: 'var(--green-soft)', borderColor: '#BFE0CB' } },
          h('div', { className: 'metric-label' }, 'Saldo do período'),
          h('div', { className: 'metric-value', style: { color: 'var(--green-dark)' } }, fmtMoeda(totais.saldo))
        ),
        h(
          'div',
          { className: 'metric' },
          h('div', { className: 'metric-label' }, 'Vendas'),
          h('div', { className: 'metric-value' }, fmtMoeda(totais.vendas))
        ),
        h(
          'div',
          { className: 'metric' },
          h('div', { className: 'metric-label' }, 'Entradas'),
          h('div', { className: 'metric-value', style: { color: 'var(--green)' } }, fmtMoeda(totais.entradas))
        ),
        h(
          'div',
          { className: 'metric' },
          h('div', { className: 'metric-label' }, 'Saídas'),
          h('div', { className: 'metric-value', style: { color: 'var(--red)' } }, fmtMoeda(totais.saidas))
        )
      ),

      carregando
        ? h(Carregando, { texto: 'Carregando o fluxo de caixa...' })
        : h(
            'div',
            { className: 'card flush' },
            h(
              'div',
              { className: 'table-wrap' },
              h(
                'table',
                { className: 'table' },
                h(
                  'thead',
                  null,
                  h(
                    'tr',
                    null,
                    h('th', null, 'Dia'),
                    h('th', { className: 'num' }, 'Vendas'),
                    h('th', { className: 'num' }, 'Entradas'),
                    h('th', { className: 'num' }, 'Saídas'),
                    h('th', { className: 'num' }, 'Sangrias'),
                    h('th', { className: 'num' }, 'Suprimentos'),
                    h('th', { className: 'num' }, 'Saldo')
                  )
                ),
                h(
                  'tbody',
                  null,
                  dias.map(dia =>
                    h(
                      'tr',
                      { key: dia.dia },
                      h('td', { style: { fontWeight: 700 } }, fmtData(dia.dia)),
                      h('td', { className: 'num', style: { color: 'var(--green)' } }, fmtMoeda(dia.vendas)),
                      h('td', { className: 'num' }, fmtMoeda(dia.entradas)),
                      h('td', { className: 'num', style: { color: 'var(--red)' } }, fmtMoeda(dia.saidas)),
                      h('td', { className: 'num' }, fmtMoeda(dia.sangrias)),
                      h('td', { className: 'num' }, fmtMoeda(dia.suprimentos)),
                      h(
                        'td',
                        {
                          className: 'num',
                          style: { fontWeight: 700, color: dia.saldo >= 0 ? 'var(--green)' : 'var(--red)' },
                        },
                        fmtMoeda(dia.saldo)
                      )
                    )
                  )
                )
              )
            )
          )
    );
  }

  // ==========================================================================
  // Tela: Relatórios
  // ==========================================================================

  function TelaRelatorios() {
    const [produtos, setProdutos] = useState([]);
    const [periodo, setPeriodo] = useState('mes');
    const [carregando, setCarregando] = useState(true);
    const [erro, setErro] = useState('');

    const carregar = async () => {
      setCarregando(true);
      try {
        const { de, ate } = intervalo(periodo);
        const lista = await api(`/api/relatorios/produtos?de=${de}&ate=${ate}`);
        setProdutos(lista);
      } catch (e) {
        setErro(e.message);
      } finally {
        setCarregando(false);
      }
    };

    useEffect(() => {
      carregar();
    }, [periodo]);

    const totalReceita = produtos.reduce((soma, produto) => soma + Number(produto.receita || 0), 0);
    const totalVendidos = produtos.reduce((soma, produto) => soma + Number(produto.vendidos || 0), 0);
    const maisVendido = produtos.reduce(
      (melhor, produto) => (Number(produto.receita || 0) > Number(melhor?.receita || 0) ? produto : melhor),
      null
    );

    return h(
      'div',
      null,
      h(
        'div',
        { className: 'page-head' },
        h(
          'div',
          null,
          h('h1', { className: 'page-title' }, 'Relatórios'),
          h('p', { className: 'page-sub' }, 'Descubra o que vende mais e quanto cada produto rendeu.')
        )
      ),

      h(
        'div',
        { className: 'chips', style: { marginBottom: '16px' } },
        PERIODOS.map(opcao =>
          h(
            'button',
            {
              key: opcao.id,
              type: 'button',
              className: cn('chip', periodo === opcao.id && 'active'),
              onClick: () => setPeriodo(opcao.id),
            },
            opcao.rotulo
          )
        )
      ),

      h(Alerta, { tipo: 'error' }, erro),

      h(
        'div',
        { className: 'metric-grid', style: { marginBottom: '18px' } },
        h(
          'div',
          { className: 'metric', style: { background: 'var(--green-soft)', borderColor: '#BFE0CB' } },
          h('div', { className: 'metric-label' }, 'Receita no período'),
          h('div', { className: 'metric-value', style: { color: 'var(--green-dark)' } }, fmtMoeda(totalReceita))
        ),
        h(
          'div',
          { className: 'metric' },
          h('div', { className: 'metric-label' }, 'Itens vendidos'),
          h('div', { className: 'metric-value' }, totalVendidos)
        ),
        h(
          'div',
          { className: 'metric' },
          h('div', { className: 'metric-label' }, 'Produto que mais rendeu'),
          h(
            'div',
            { className: 'metric-value', style: { fontSize: '20px' } },
            maisVendido && maisVendido.receita > 0 ? maisVendido.nome : 'Ainda sem vendas'
          )
        )
      ),

      carregando
        ? h(Carregando, { texto: 'Calculando o relatório...' })
        : h(
            'div',
            { className: 'card flush' },
            h(
              'div',
              { className: 'table-wrap' },
              h(
                'table',
                { className: 'table' },
                h(
                  'thead',
                  null,
                  h(
                    'tr',
                    null,
                    h('th', null, 'Produto'),
                    h('th', { className: 'num' }, 'Vendidos'),
                    h('th', { className: 'num' }, 'Receita'),
                    h('th', { className: 'num' }, 'Estoque atual')
                  )
                ),
                h(
                  'tbody',
                  null,
                  produtos.map(produto =>
                    h(
                      'tr',
                      { key: produto.id },
                      h(
                        'td',
                        null,
                        h(
                          'div',
                          { className: 'table-produto' },
                          h('img', { src: imagemDoProduto(produto), alt: '' }),
                          produto.nome
                        )
                      ),
                      h('td', { className: 'num' }, produto.vendidos),
                      h(
                        'td',
                        { className: 'num', style: { color: 'var(--green)', fontWeight: 700 } },
                        fmtMoeda(produto.receita)
                      ),
                      h('td', { className: 'num' }, produto.estoque)
                    )
                  )
                )
              )
            )
          )
    );
  }

  // ==========================================================================
  // Tela: Resumo do dia
  // ==========================================================================

  function TelaResumo({ setRota }) {
    const [dados, setDados] = useState(null);
    const [erro, setErro] = useState('');

    useEffect(() => {
      api('/api/relatorios/dashboard').then(setDados).catch(e => setErro(e.message));
    }, []);

    if (erro) return h(Alerta, { tipo: 'error' }, erro);
    if (!dados) return h(Carregando, { texto: 'Carregando o resumo...' });

    const maiorDia = Math.max(...dados.ultimos7.map(dia => dia.valor), 1);
    const maiorForma = Math.max(...dados.porForma.map(forma => forma.valor), 1);

    return h(
      'div',
      null,
      h(
        'div',
        { className: 'page-head' },
        h(
          'div',
          null,
          h('h1', { className: 'page-title' }, 'Resumo do dia'),
          h('p', { className: 'page-sub' }, 'Um panorama rápido do movimento. Para vender, use o menu “Vender”.')
        ),
        h(
          'button',
          { type: 'button', className: 'btn btn-success', onClick: () => setRota('vender') },
          h(Icone, { nome: 'carrinho' }),
          'Vender agora'
        )
      ),

      h(
        'div',
        { className: 'metric-grid' },
        h(
          'div',
          { className: 'metric destaque' },
          h('div', { className: 'metric-label' }, 'Vendido hoje'),
          h('div', { className: 'metric-value' }, fmtMoeda(dados.vendasHoje)),
          h('div', { className: 'metric-sub' }, `${dados.qtdHoje} venda(s) concluída(s)`)
        ),
        h(
          'div',
          { className: 'metric' },
          h('div', { className: 'metric-label' }, 'Média por venda'),
          h('div', { className: 'metric-value' }, fmtMoeda(dados.ticketMedioHoje)),
          h('div', { className: 'metric-sub' }, 'Valor médio de cada atendimento')
        ),
        h(
          'div',
          { className: 'metric' },
          h('div', { className: 'metric-label' }, 'Vendido no mês'),
          h('div', { className: 'metric-value' }, fmtMoeda(dados.vendasMes)),
          h('div', { className: 'metric-sub' }, `${dados.qtdMes} venda(s) no mês`)
        ),
        h(
          'div',
          { className: 'metric' },
          h('div', { className: 'metric-label' }, 'Caixas abertos agora'),
          h('div', { className: 'metric-value' }, dados.caixasAbertos),
          h('div', { className: 'metric-sub' }, dados.caixasAbertos > 0 ? 'Operação ativa' : 'Nenhum operador ativo')
        )
      ),

      h(
        'div',
        { className: 'resumo-grid', style: { marginTop: '18px' } },
        h(
          'div',
          { className: 'card' },
          h('div', { className: 'card-head' }, h('h2', null, 'Vendas nos últimos 7 dias')),
          h(
            'div',
            { className: 'chart' },
            dados.ultimos7.map(dia =>
              h(
                'div',
                { key: dia.dia, className: 'chart-col' },
                h('div', { className: 'chart-val' }, dia.valor > 0 ? fmtMoeda(dia.valor) : ''),
                h('div', {
                  className: cn('chart-bar', !dia.valor && 'zero'),
                  style: { height: `${Math.max(4, Math.round((dia.valor / maiorDia) * 100))}%` },
                  title: fmtMoeda(dia.valor),
                }),
                h('div', { className: 'chart-label' }, dia.dia.slice(8))
              )
            )
          )
        ),
        h(
          'div',
          { className: 'card' },
          h('div', { className: 'card-head' }, h('h2', null, 'Formas de pagamento (mês)')),
          dados.porForma.length === 0
            ? h('p', { className: 'muted' }, 'Nenhum pagamento registrado neste mês.')
            : h(
                'div',
                { className: 'pay-list' },
                dados.porForma.map(forma =>
                  h(
                    'div',
                    { key: forma.forma, className: 'pay-row' },
                    h(
                      'div',
                      { className: 'pay-row-top' },
                      h('span', null, nomeFormas[forma.forma] || forma.forma),
                      h('span', null, `${fmtMoeda(forma.valor)} · ${Math.round((forma.valor / (dados.vendasMes || 1)) * 100)}%`)
                    ),
                    h(
                      'div',
                      { className: 'pay-track' },
                      h('div', {
                        className: 'pay-fill',
                        style: { width: `${Math.max(3, Math.round((forma.valor / maiorForma) * 100))}%` },
                      })
                    )
                  )
                )
              )
        )
      ),

      h(
        'div',
        { className: 'resumo-grid' },
        h(
          'div',
          { className: 'card' },
          h('div', { className: 'card-head' }, h('h2', null, 'Produtos que mais venderam (mês)')),
          dados.top.length === 0
            ? h('p', { className: 'muted' }, 'Ainda não há vendas neste mês.')
            : h(
                'div',
                { className: 'top-list' },
                dados.top.map((produto, indice) =>
                  h(
                    'div',
                    { key: `${produto.nome}-${indice}`, className: 'top-row' },
                    h('span', { className: cn('pos', indice === 0 && 'gold') }, indice + 1),
                    h('img', { src: imagemDoProduto(produto), alt: '' }),
                    h(
                      'div',
                      { style: { flex: 1, minWidth: 0 } },
                      h('div', { style: { fontWeight: 700, fontSize: '13.5px' } }, produto.nome),
                      h('div', { className: 'muted', style: { fontSize: '12px' } }, `${produto.qtd} un. vendida(s)`)
                    ),
                    h('strong', { style: { fontSize: '13.5px' } }, fmtMoeda(produto.receita))
                  )
                )
              )
        ),
        h(
          'div',
          { className: 'card' },
          h(
            'div',
            { className: 'card-head' },
            h('h2', null, 'Estoque baixo'),
            h('button', { type: 'button', className: 'btn btn-ghost btn-sm', onClick: () => setRota('produtos') }, 'Ver produtos')
          ),
          dados.estoqueBaixo.length === 0
            ? h('p', { className: 'muted' }, 'Nenhum produto com estoque baixo. Tudo em ordem.')
            : h(
                'div',
                { className: 'top-list' },
                dados.estoqueBaixo.map(produto =>
                  h(
                    'div',
                    { key: produto.id, className: 'top-row' },
                    h('img', { src: imagemDoProduto(produto), alt: '' }),
                    h(
                      'div',
                      { style: { flex: 1, minWidth: 0 } },
                      h('div', { style: { fontWeight: 700, fontSize: '13.5px' } }, produto.nome),
                      h('div', { className: 'muted', style: { fontSize: '12px' } }, `Mínimo: ${produto.estoque_minimo} un.`)
                    ),
                    h(Selo, { tipo: 'err' }, `${produto.estoque} un.`)
                  )
                )
              )
        )
      )
    );
  }

  // ==========================================================================
  // Tela: Cópia de segurança (backup)
  // ==========================================================================

  function TelaBackup() {
    const [backups, setBackups] = useState([]);
    const [carregando, setCarregando] = useState(true);
    const [erro, setErro] = useState('');
    const [aviso, setAviso] = useState('');
    const [criando, setCriando] = useState(false);
    const [baixando, setBaixando] = useState('');
    const [restaurar, setRestaurar] = useState(null);
    const [restaurando, setRestaurando] = useState(false);

    const carregar = async () => {
      setCarregando(true);
      try {
        const lista = await api('/api/backups');
        setBackups(lista);
      } catch (e) {
        setErro(e.message);
      } finally {
        setCarregando(false);
      }
    };

    useEffect(() => {
      carregar();
    }, []);

    const criar = async () => {
      setCriando(true);
      setErro('');
      setAviso('');
      try {
        const resposta = await api('/api/backups', { method: 'POST' });
        setBackups(resposta.backups || []);
        setAviso('Backup criado com sucesso.');
      } catch (e) {
        setErro(e.message);
      } finally {
        setCriando(false);
      }
    };

    const baixar = async arquivo => {
      setBaixando(arquivo);
      setErro('');
      setAviso('');
      try {
        const token = localStorage.getItem('pdv_token');
        const resposta = await fetch(`/api/backups/${encodeURIComponent(arquivo)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!resposta.ok) {
          const dados = await resposta.json().catch(() => ({}));
          throw new Error(dados.erro || 'Não foi possível baixar o backup.');
        }
        const blob = await resposta.blob();
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = arquivo;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 2000);
        setAviso('Backup baixado. Guarde o arquivo em um pen drive ou na nuvem.');
      } catch (e) {
        setErro(e.message);
      } finally {
        setBaixando('');
      }
    };

    const confirmarRestauracao = async () => {
      if (!restaurar) return;
      setRestaurando(true);
      setErro('');
      try {
        await api(`/api/backups/${encodeURIComponent(restaurar.arquivo)}/restaurar`, {
          method: 'POST',
        });
        localStorage.removeItem('pdv_token');
        localStorage.removeItem('pdv_usuario');
        setAviso('Backup restaurado. Abrindo a tela de login...');
        window.setTimeout(() => window.location.reload(), 1600);
      } catch (e) {
        setErro(e.message);
        setRestaurando(false);
      }
    };

    const ultimo = backups[0];
    const espacoUsado = backups.reduce((soma, backup) => soma + Number(backup.tamanho || 0), 0);

    return h(
      'div',
      null,
      h(
        'div',
        { className: 'page-head' },
        h(
          'div',
          null,
          h('h1', { className: 'page-title' }, 'Cópia de segurança'),
          h(
            'p',
            { className: 'page-sub' },
            'Backups dos seus produtos, vendas, clientes, caixa e usuários. Baixe uma cópia para guardar fora do computador.'
          )
        ),
        h(
          'button',
          { type: 'button', className: 'btn btn-success', onClick: criar, disabled: criando },
          h(Icone, { nome: 'caixa' }),
          criando ? 'Criando...' : 'Criar backup agora'
        )
      ),

      h(
        Dica,
        { tom: 'green' },
        'O sistema cria uma cópia automaticamente a cada 6 horas e ao fechar o caixa. Mantemos os 30 backups mais recentes.'
      ),

      h(Alerta, { tipo: 'error' }, erro),
      h(Alerta, { tipo: 'success' }, aviso),

      h(
        'div',
        { className: 'metric-grid', style: { marginBottom: '18px' } },
        h(
          'div',
          { className: 'metric destaque' },
          h('div', { className: 'metric-label' }, 'Último backup'),
          h(
            'div',
            { className: 'metric-value', style: { fontSize: '21px' } },
            ultimo ? fmtDataHora(ultimo.criadoEm) : 'Nenhum ainda'
          ),
          h(
            'div',
            { className: 'metric-sub' },
            ultimo ? `Tamanho: ${fmtTamanho(ultimo.tamanho)}` : 'Crie o primeiro backup agora'
          )
        ),
        h(
          'div',
          { className: 'metric' },
          h('div', { className: 'metric-label' }, 'Backups guardados'),
          h('div', { className: 'metric-value' }, backups.length),
          h('div', { className: 'metric-sub' }, 'Cópias disponíveis para restaurar')
        ),
        h(
          'div',
          { className: 'metric' },
          h('div', { className: 'metric-label' }, 'Espaço usado'),
          h('div', { className: 'metric-value' }, fmtTamanho(espacoUsado)),
          h('div', { className: 'metric-sub' }, 'Na pasta data/backups')
        )
      ),

      h(
        'div',
        { className: 'card flush' },
        h(
          'div',
          {
            className: 'card-head',
            style: { padding: '16px 20px', margin: 0, borderBottom: '1px solid var(--line)' },
          },
          h('h2', null, 'Backups disponíveis'),
          h('span', { className: 'muted', style: { fontSize: '13px' } }, 'Mais recentes primeiro')
        ),
        carregando
          ? h(Carregando, { texto: 'Carregando os backups...' })
          : backups.length === 0
          ? h(Vazio, {
              imagem: '/img/sem-vendas.svg',
              titulo: 'Nenhum backup ainda',
              texto: 'Toque em “Criar backup agora” para gerar a primeira cópia.',
            })
          : h(
              'div',
              { className: 'table-wrap', style: { border: 0, borderRadius: 0 } },
              h(
                'table',
                { className: 'table' },
                h(
                  'thead',
                  null,
                  h(
                    'tr',
                    null,
                    h('th', null, 'Quando'),
                    h('th', { className: 'num' }, 'Tamanho'),
                    h('th', null, 'Backup'),
                    h('th', { className: 'center' }, 'Ações')
                  )
                ),
                h(
                  'tbody',
                  null,
                  backups.map(backup =>
                    h(
                      'tr',
                      { key: backup.arquivo },
                      h('td', { style: { fontWeight: 600 } }, fmtDataHora(backup.criadoEm)),
                      h('td', { className: 'num' }, fmtTamanho(backup.tamanho)),
                      h(
                        'td',
                        null,
                        h('div', { style: { fontWeight: 600, fontSize: '13px' } }, tipoBackup(backup.arquivo)),
                        h(
                          'div',
                          { className: 'muted', style: { fontSize: '11px', wordBreak: 'break-all' } },
                          backup.arquivo
                        )
                      ),
                      h(
                        'td',
                        { className: 'center' },
                        h(
                          'div',
                          { className: 'row', style: { justifyContent: 'center', flexWrap: 'wrap' } },
                          h(
                            'button',
                            {
                              type: 'button',
                              className: 'btn btn-ghost btn-sm',
                              onClick: () => baixar(backup.arquivo),
                              disabled: baixando === backup.arquivo,
                            },
                            h(Icone, { nome: 'setaBaixo', tamanho: 16 }),
                            baixando === backup.arquivo ? 'Baixando...' : 'Baixar'
                          ),
                          h(
                            'button',
                            {
                              type: 'button',
                              className: 'btn btn-danger btn-sm',
                              onClick: () => {
                                setErro('');
                                setRestaurar(backup);
                              },
                            },
                            'Restaurar'
                          )
                        )
                      )
                    )
                  )
                )
              )
            )
      ),

      h(
        'p',
        { className: 'muted', style: { marginTop: '14px', fontSize: '13px' } },
        'Guarde uma cópia baixada em um pen drive ou na nuvem (Google Drive, OneDrive...). Para restaurar, escolha um backup acima. O backup inclui usuários e senhas da época.'
      ),

      h(Confirmar, {
        aberto: !!restaurar,
        titulo: 'Restaurar este backup?',
        texto: restaurar
          ? `Os dados atuais serão substituídos pelos dados do backup de ${fmtDataHora(restaurar.criadoEm)}. Uma cópia do estado atual será criada antes. Você vai entrar com a senha que existia na época do backup.`
          : '',
        erro,
        confirmar: 'Sim, restaurar',
        cancelar: 'Cancelar',
        perigo: true,
        carregando: restaurando,
        onConfirm: confirmarRestauracao,
        onClose: () => {
          if (!restaurando) setRestaurar(null);
        },
      })
    );
  }

  // ==========================================================================
  // Tela: Mais
  // ==========================================================================

  function TelaMais({ user, setRota, onAjuda, onLogout }) {
    const admin = user.perfil === 'Admin';
    const opcoes = [
      {
        rotulo: 'Resumo do dia',
        texto: 'Veja quanto vendeu hoje e nos últimos dias.',
        icone: 'grafico',
        cor: 'azul',
        rota: 'resumo',
      },
      {
        rotulo: 'Clientes',
        texto: 'Cadastre clientes para identificar as vendas.',
        icone: 'usuarios',
        cor: 'verde',
        rota: 'clientes',
      },
      {
        rotulo: 'Fluxo de caixa',
        texto: 'Acompanhe entradas e saídas de dinheiro.',
        icone: 'carteira',
        cor: 'amarelo',
        rota: 'fluxo',
      },
      {
        rotulo: 'Relatórios',
        texto: 'Descubra quais produtos vendem mais.',
        icone: 'tendencia',
        cor: 'azul',
        rota: 'relatorios',
      },
      {
        rotulo: 'Cópia de segurança',
        texto: 'Baixe uma cópia dos seus dados ou restaure um backup.',
        icone: 'caixa',
        cor: 'amarelo',
        rota: 'backup',
        somenteAdmin: true,
      },
      {
        rotulo: 'Usuários e senhas',
        texto: 'Crie acessos para a equipe.',
        icone: 'escudo',
        cor: 'verde',
        rota: 'usuarios',
        somenteAdmin: true,
      },
      {
        rotulo: 'Ajuda e passo a passo',
        texto: 'Aprenda a usar o PDV em poucos minutos.',
        icone: 'ajuda',
        cor: 'laranja',
        acao: onAjuda,
      },
      {
        rotulo: 'Sair do sistema',
        texto: 'Encerrar o acesso neste computador.',
        icone: 'sair',
        cor: 'vermelho',
        acao: onLogout,
      },
    ].filter(opcao => !opcao.somenteAdmin || admin);

    return h(
      'div',
      null,
      h(
        'div',
        { className: 'page-head' },
        h(
          'div',
          null,
          h('h1', { className: 'page-title' }, 'Mais opções'),
          h(
            'p',
            { className: 'page-sub' },
            `Olá, ${String(user.nome || '').split(' ')[0] || 'usuário'}. O que você precisa agora?`
          )
        )
      ),
      h(
        'div',
        { className: 'mais-grid' },
        opcoes.map(opcao =>
          h(
            'button',
            {
              key: opcao.rotulo,
              type: 'button',
              className: 'mais-card',
              onClick: () => (opcao.rota ? setRota(opcao.rota) : opcao.acao && opcao.acao()),
            },
            h('span', { className: `mais-icon ${opcao.cor}` }, h(Icone, { nome: opcao.icone })),
            h(
              'span',
              null,
              h('strong', null, opcao.rotulo),
              h('span', null, opcao.texto)
            )
          )
        )
      ),
      h(
        'p',
        { className: 'muted', style: { marginTop: '24px', fontSize: '13px' } },
        'PDV Fácil · funciona sem internet · seus dados ficam neste computador'
      )
    );
  }

  // ==========================================================================
  // Guia rápido (primeira vez + ajuda)
  // ==========================================================================

  const PASSOS_GUIA = [
    {
      titulo: 'Abra o caixa',
      texto: 'Informe quanto tem de troco na gaveta. Exemplo: R$ 100,00.',
      imagem: '/img/passo-abrir-caixa.svg',
    },
    {
      titulo: 'Toque nos produtos',
      texto: 'Na tela Vender, toque na foto do produto. Use + e − para mudar a quantidade.',
      imagem: '/img/passo-escolher.svg',
    },
    {
      titulo: 'Receba o pagamento',
      texto: 'Toque em Receber, escolha Dinheiro, Pix ou Cartão. No dinheiro, o troco aparece sozinho.',
      imagem: '/img/passo-pagar.svg',
    },
    {
      titulo: 'Imprima o cupom',
      texto: 'Toque em Imprimir cupom. Se não sair, confira se a impressora está ligada.',
      imagem: '/img/passo-imprimir.svg',
    },
  ];

  function ModalGuia({ aberto, onClose, primeiraVez }) {
    return h(
      'div',
      null,
      h(Modal, {
        aberto,
        titulo: primeiraVez ? 'Bem-vindo ao PDV Fácil!' : 'Como usar o PDV Fácil',
        subtitulo: primeiraVez
          ? 'Quatro passos e você já está vendendo.'
          : 'Um guia rápido para consultar quando precisar.',
        tamanho: 'modal-lg',
        onClose,
        children: h(
          'div',
          null,
          h(
            'div',
            { className: 'guide-intro' },
            h('img', { src: '/img/logo-pdv.svg', alt: '' }),
            h(
              'p',
              null,
              primeiraVez
                ? 'Você só precisa abrir o caixa uma vez por dia. Depois é só tocar nos produtos e receber.'
                : 'Siga a ordem dos passos. O sistema foi feito para ser usado no balcão, sem complicação.'
            )
          ),
          h(
            'div',
            { className: 'guide-steps' },
            PASSOS_GUIA.map((passo, indice) =>
              h(
                'div',
                { key: passo.titulo, className: 'guide-step' },
                h('span', { className: 'guide-num' }, indice + 1),
                h('img', { src: passo.imagem, alt: '' }),
                h(
                  'div',
                  { className: 'guide-step-body' },
                  h('div', { className: 'guide-step-title' }, passo.titulo),
                  h('div', { className: 'guide-step-text' }, passo.texto)
                )
              )
            )
          ),
          !primeiraVez &&
            h(
              'div',
              { className: 'faq' },
              h('h3', null, 'Dúvidas frequentes'),
              h(
                'details',
                null,
                h('summary', null, 'O sistema pede para abrir o caixa. O que faço?'),
                h('p', null, 'Vá em Caixa, informe quanto tem de troco na gaveta e toque em “Abrir caixa”. Só é possível vender com o caixa aberto.')
              ),
              h(
                'details',
                null,
                h('summary', null, 'Não encontro um produto.'),
                h('p', null, 'Confira se o produto está ativo e com estoque em Produtos. Você também pode buscar só por uma parte do nome, sem acento.')
              ),
              h(
                'details',
                null,
                h('summary', null, 'Como dou desconto?'),
                h('p', null, 'Na tela Vender, toque em “Dar desconto”, digite o valor em reais e finalize a venda normalmente.')
              ),
              h(
                'details',
                null,
                h('summary', null, 'Como cancelo uma venda?'),
                h('p', null, 'Vá em Vendas, toque na venda e escolha “Cancelar venda”. Só o administrador pode cancelar, e o caixa precisa estar aberto.')
              ),
              h(
                'details',
                null,
                h('summary', null, 'Como coloco a foto de um produto?'),
                h('p', null, 'Em Produtos, toque em Editar (ou Adicionar produto), escolha “Escolher foto” e selecione uma imagem do computador. Você também pode usar uma imagem pronta.')
              ),
              h(
                'details',
                null,
                h('summary', null, 'Como faço backup dos meus dados?'),
                h('p', null, 'Vá em Mais → Cópia de segurança. O sistema cria uma cópia automática a cada 6 horas e ao fechar o caixa. Toque em Baixar para guardar no pen drive ou na nuvem. Para restaurar, escolha um backup na lista e confirme.')
              ),
              h(
                'details',
                null,
                h('summary', null, 'Preciso de internet?'),
                h('p', null, 'Não. O PDV Fácil funciona no seu computador e os dados ficam salvos nele. Basta abrir o sistema no navegador.')
              ),
              h(
                'details',
                null,
                h('summary', null, 'O cupom não imprimiu.'),
                h('p', null, 'Confira se a impressora térmica está ligada e escolhida na janela de impressão. Deixe as margens como “Nenhuma” e o papel como 80mm.')
              )
            )
        ),
        footer: h(
          'div',
          { style: { display: 'flex', gap: '9px', justifyContent: 'flex-end', width: '100%' } },
          primeiraVez &&
            h(
              'button',
              { type: 'button', className: 'btn btn-ghost', onClick: onClose },
              'Ver depois'
            ),
          h(
            'button',
            { type: 'button', className: 'btn btn-success', onClick: onClose },
            primeiraVez ? 'Começar a vender' : 'Entendi'
          )
        ),
      })
    );
  }

  // ==========================================================================
  // Aplicação
  // ==========================================================================

  class LimiteDeErro extends window.React.Component {
    constructor(props) {
      super(props);
      this.state = { erro: null };
    }

    static getDerivedStateFromError(erro) {
      return { erro };
    }

    render() {
      if (this.state.erro) {
        return h(
          'div',
          { className: 'login-page' },
          h(
            'div',
            { className: 'login-card' },
            h('img', { className: 'login-logo', src: '/img/logo-pdv.svg', alt: '' }),
            h('h1', { className: 'login-title' }, 'Ops, algo deu errado'),
            h(
              'p',
              { className: 'login-sub' },
              'Feche e abra o sistema novamente. Se continuar, avise o responsável pelo PDV.'
            ),
            h(
              'button',
              { type: 'button', className: 'btn btn-block', onClick: () => window.location.reload() },
              'Recarregar o sistema'
            )
          )
        );
      }
      return this.props.children;
    }
  }

  function App() {
    const [user, setUser] = useState(() => {
      try {
        return JSON.parse(localStorage.getItem('pdv_usuario'));
      } catch {
        return null;
      }
    });
    const [rota, setRota] = useState('vender');
    const [caixaAberto, setCaixaAberto] = useState(null);
    const [caixaVerificado, setCaixaVerificado] = useState(false);
    const [guiaAberto, setGuiaAberto] = useState(false);
    const [boasVindas, setBoasVindas] = useState(false);

    const verificarCaixa = async () => {
      if (!user) {
        setCaixaAberto(null);
        setCaixaVerificado(true);
        return;
      }
      try {
        const caixa = await api('/api/caixas/aberto');
        setCaixaAberto(caixa);
      } catch {
        setCaixaAberto(null);
      } finally {
        setCaixaVerificado(true);
      }
    };

    useEffect(() => {
      window.__PDV_MONTADO = true;
      if (!window.pdv) return;
      const offNav = typeof window.pdv.onNavigate === 'function'
        ? window.pdv.onNavigate(destino => {
            setRota(destino);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          })
        : null;
      const offPrint = typeof window.pdv.onPrint === 'function'
        ? window.pdv.onPrint(() => window.print())
        : null;
      return () => {
        if (offNav) offNav();
        if (offPrint) offPrint();
      };
    }, []);

    useEffect(() => {
      verificarCaixa();
    }, [user]);

    const entrar = usuario => {
      setUser(usuario);
      setRota('vender');
      setCaixaVerificado(false);
      if (!localStorage.getItem('pdv_bemvindo')) {
        localStorage.setItem('pdv_bemvindo', '1');
        setBoasVindas(true);
      }
    };

    const sair = () => {
      localStorage.removeItem('pdv_token');
      localStorage.removeItem('pdv_usuario');
      setUser(null);
      setCaixaAberto(null);
      setCaixaVerificado(true);
      setRota('vender');
      setGuiaAberto(false);
    };

    const irPara = destino => {
      setRota(destino);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    if (!user) {
      return h(
        'div',
        null,
        h(TelaLogin, { onLogin: entrar, onAjuda: () => setGuiaAberto(true) }),
        h(ModalGuia, {
          aberto: guiaAberto,
          onClose: () => setGuiaAberto(false),
          primeiraVez: false,
        })
      );
    }

    const rotaEfetiva =
      (rota === 'usuarios' || rota === 'backup') && user.perfil !== 'Admin' ? 'mais' : rota;

    let conteudo;
    if (rotaEfetiva === 'vender') {
      conteudo = h(TelaVender, { setRota: irPara, caixaAberto, caixaVerificado });
    } else if (rotaEfetiva === 'caixa') {
      conteudo = h(TelaCaixa, {
        caixaAberto,
        caixaVerificado,
        recarregarCaixa: verificarCaixa,
      });
    } else if (rotaEfetiva === 'produtos') {
      conteudo = h(TelaProdutos, { user });
    } else if (rotaEfetiva === 'vendas') {
      conteudo = h(TelaVendas, { user });
    } else if (rotaEfetiva === 'clientes') {
      conteudo = h(TelaClientes);
    } else if (rotaEfetiva === 'usuarios') {
      conteudo = h(TelaUsuarios);
    } else if (rotaEfetiva === 'fluxo') {
      conteudo = h(TelaFluxo);
    } else if (rotaEfetiva === 'relatorios') {
      conteudo = h(TelaRelatorios);
    } else if (rotaEfetiva === 'resumo') {
      conteudo = h(TelaResumo, { setRota: irPara });
    } else if (rotaEfetiva === 'backup') {
      conteudo = h(TelaBackup);
    } else {
      conteudo = h(TelaMais, {
        user,
        setRota: irPara,
        onAjuda: () => setGuiaAberto(true),
        onLogout: sair,
      });
    }

    return h(
      'div',
      { className: 'app-shell' },
      h(Navbar, {
        user,
        rota: rotaEfetiva,
        setRota: irPara,
        onLogout: sair,
        caixaAberto,
        caixaVerificado,
        onAjuda: () => setGuiaAberto(true),
      }),
      h('main', { className: 'page' }, conteudo),
      h(ModalGuia, {
        aberto: boasVindas,
        onClose: () => setBoasVindas(false),
        primeiraVez: true,
      }),
      h(ModalGuia, {
        aberto: guiaAberto && !boasVindas,
        onClose: () => setGuiaAberto(false),
        primeiraVez: false,
      })
    );
  }

  const container = document.getElementById('root');
  if (container) {
    window.ReactDOM.createRoot(container).render(
      h(LimiteDeErro, null, h(App))
    );
  }
})();
