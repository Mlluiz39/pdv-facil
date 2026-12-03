// src/components/Receipt80mm.jsx
import React from 'react';
import { fmtMoeda, fmtDataHora } from '../services/api';

export function Receipt80mm({ venda }) {
  if (!venda) return null;
  return (
    <div id="printable-receipt" className="receipt-container">
      <div className="receipt-header">
        <h2>PDV · SISTEMA DE VENDAS</h2>
        <div>CUPOM NÃO FISCAL</div>
        <div>Venda Nº: {String(venda.id).padStart(6, '0')}</div>
        <div>{fmtDataHora(venda.criado_em)}</div>
        {venda.cliente_nome && <div>Cliente: {venda.cliente_nome}</div>}
        {venda.status === 'Cancelada' && (
          <div style={{ color: 'red', fontWeight: 'bold' }}>*** VENDA CANCELADA ***</div>
        )}
      </div>

      <div style={{ borderBottom: '1px dashed #000', paddingBottom: '4px', marginBottom: '4px', fontWeight: 'bold' }}>
        <div className="receipt-item-row">
          <span>ITEM / QTD x PREÇO</span>
          <span>TOTAL</span>
        </div>
      </div>

      <div>
        {(venda.itens || []).map((it, idx) => (
          <div key={idx} style={{ marginBottom: '6px' }}>
            <div>{idx + 1}. {it.nome}</div>
            <div className="receipt-item-row">
              <span style={{ paddingLeft: '10px' }}>{it.quantidade} UN x {fmtMoeda(it.preco_unitario)}</span>
              <span>{fmtMoeda(it.subtotal)}</span>
            </div>
          </div>
        ))}
      </div>

      <div className="receipt-totals">
        <div className="receipt-item-row">
          <span>Subtotal:</span>
          <span>{fmtMoeda(venda.subtotal)}</span>
        </div>
        {venda.desconto > 0 && (
          <div className="receipt-item-row">
            <span>Desconto:</span>
            <span>- {fmtMoeda(venda.desconto)}</span>
          </div>
        )}
        <div className="receipt-item-row" style={{ fontWeight: 'bold', fontSize: '13px' }}>
          <span>TOTAL:</span>
          <span>{fmtMoeda(venda.total)}</span>
        </div>
      </div>

      <div style={{ marginBottom: '8px' }}>
        <div style={{ fontWeight: 'bold', marginBottom: '2px' }}>PAGAMENTOS:</div>
        {(venda.pagamentos || []).map((pg, i) => (
          <div key={i} className="receipt-item-row">
            <span>{pg.forma}</span>
            <span>{fmtMoeda(pg.valor)}</span>
          </div>
        ))}
        {venda.troco > 0 && (
          <div className="receipt-item-row" style={{ fontWeight: 'bold' }}>
            <span>Troco:</span>
            <span>{fmtMoeda(venda.troco)}</span>
          </div>
        )}
      </div>

      <div className="receipt-footer">
        <div>Obrigado pela preferência!</div>
        <div>Volte sempre!</div>
        <div style={{ marginTop: '4px', fontSize: '9px' }}>SISTEMA PDV OFFLINE</div>
      </div>
    </div>
  );
}
