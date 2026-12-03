// src/pages/Vendas.jsx
import React, { useState, useEffect } from 'react';
import { api, fmtMoeda, fmtDataHora } from '../services/api';
import { Modal } from '../components/Modal';
import { Receipt80mm } from '../components/Receipt80mm';

export function Vendas({ user }) {
  const [vendas, setVendas] = useState([]);
  const [vendaDetalhe, setVendaDetalhe] = useState(null);
  const [erro, setErro] = useState('');

  const carregarVendas = async () => {
    try {
      const v = await api('/api/vendas');
      setVendas(v);
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    carregarVendas();
  }, []);

  const verDetalhe = async id => {
    try {
      const d = await api(`/api/vendas/${id}`);
      setVendaDetalhe(d);
    } catch (e) {
      setErro(e.message);
    }
  };

  const cancelarVenda = async id => {
    if (!confirm(`Confirma o cancelamento da venda #${id}? O estoque dos produtos será estornado.`)) return;
    setErro('');
    try {
      await api(`/api/vendas/${id}/cancelar`, { method: 'POST' });
      setVendaDetalhe(null);
      carregarVendas();
    } catch (e) {
      setErro(e.message);
    }
  };

  return (
    <div>
      <h1>Histórico de Vendas</h1>
      {erro && <div className="alert err">{erro}</div>}
      <div className="card flush">
        <table className="tbl">
          <thead>
            <tr>
              <th>Nº Venda</th>
              <th>Data/Hora</th>
              <th>Operador</th>
              <th>Cliente</th>
              <th className="num">Total</th>
              <th className="center">Status</th>
              <th className="center">Ações</th>
            </tr>
          </thead>
          <tbody>
            {vendas.length === 0 ? (
              <tr><td colSpan="7" className="muted center">Nenhuma venda registrada no período.</td></tr>
            ) : (
              vendas.map(v => (
                <tr key={v.id}>
                  <td style={{ fontWeight: 'bold' }}>#{String(v.id).padStart(6, '0')}</td>
                  <td>{fmtDataHora(v.criado_em)}</td>
                  <td>{v.usuario_nome}</td>
                  <td>{v.cliente_nome || 'Consumidor Final'}</td>
                  <td className="num" style={{ fontWeight: 'bold' }}>{fmtMoeda(v.total)}</td>
                  <td className="center">
                    <span className={`badge ${v.status === 'Concluida' ? 'ok' : 'err'}`}>{v.status}</span>
                  </td>
                  <td className="center">
                    <button className="btn ghost sm" onClick={() => verDetalhe(v.id)}>Ver Detalhes</button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Modal
        aberto={!!vendaDetalhe}
        titulo={`Detalhes da Venda #${vendaDetalhe?.id}`}
        onClose={() => setVendaDetalhe(null)}
        footer={
          vendaDetalhe && (
            <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%' }}>
              <div>
                {user.perfil === 'Admin' && vendaDetalhe.status === 'Concluida' && (
                  <button className="btn danger sm" onClick={() => cancelarVenda(vendaDetalhe.id)}>🚫 Cancelar Venda</button>
                )}
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button className="btn ghost" onClick={() => window.print()}>🖨 Imprimir Cupom</button>
                <button className="btn" onClick={() => setVendaDetalhe(null)}>Fechar</button>
              </div>
            </div>
          )
        }
      >
        {vendaDetalhe && (
          <div>
            <Receipt80mm venda={vendaDetalhe} />
          </div>
        )}
      </Modal>
    </div>
  );
}
