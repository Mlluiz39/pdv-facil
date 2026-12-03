// src/pages/Dashboard.jsx
import React, { useState, useEffect } from 'react';
import { api, fmtMoeda } from '../services/api';

export function Dashboard({ setRota }) {
  const [dash, setDash] = useState(null);

  useEffect(() => {
    api('/api/relatorios/dashboard').then(setDash).catch(console.error);
  }, []);

  if (!dash) return <p className="muted">Carregando indicadores...</p>;

  return (
    <div>
      <h1>Visão Geral do PDV</h1>
      <div className="metrics-grid">
        <div className="metric-card">
          <div className="metric-label">Vendas Hoje</div>
          <div className="metric-val">{fmtMoeda(dash.vendasHoje)}</div>
          <div className="metric-sub">{dash.qtdHoje} vendas concluídas</div>
        </div>
        <div className="metric-card">
          <div className="metric-label">Ticket Médio Hoje</div>
          <div className="metric-val">{fmtMoeda(dash.ticketMedioHoje)}</div>
          <div className="metric-sub">Média por atendimento</div>
        </div>
        <div className="metric-card">
          <div className="metric-label">Vendas no Mês</div>
          <div className="metric-val">{fmtMoeda(dash.vendasMes)}</div>
          <div className="metric-sub">{dash.qtdMes} vendas acumuladas</div>
        </div>
        <div className="metric-card">
          <div className="metric-label">Caixas Abertos</div>
          <div className="metric-val">{dash.caixasAbertos}</div>
          <div className="metric-sub">{dash.caixasAbertos > 0 ? 'Operação ativa' : 'Nenhum operador ativo'}</div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '20px', marginBottom: '24px' }}>
        <div className="card">
          <div className="card-title">Vendas nos Últimos 7 Dias</div>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: '12px', height: '140px', paddingTop: '20px' }}>
            {dash.ultimos7.map((u, i) => {
              const max = Math.max(...dash.ultimos7.map(x => x.valor), 1);
              const pct = Math.max(10, Math.round((u.valor / max) * 100));
              return (
                <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', justifyContent: 'flex-end' }}>
                  <div title={fmtMoeda(u.valor)} style={{ width: '100%', background: 'var(--accent)', height: `${pct}%`, borderRadius: '4px 4px 0 0', opacity: u.valor > 0 ? 1 : 0.3 }} />
                  <span style={{ fontSize: '10px', color: 'var(--muted)', marginTop: '6px' }}>{u.dia.substring(8)}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="card">
          <div className="card-title">Vendas por Forma de Pagamento (Mês)</div>
          {dash.porForma.length === 0 ? (
            <p className="muted">Nenhum pagamento registrado neste mês.</p>
          ) : (
            <div>
              {dash.porForma.map((p, idx) => {
                const max = dash.vendasMes || 1;
                const pct = Math.round((p.valor / max) * 100);
                return (
                  <div key={idx} style={{ marginBottom: '10px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', marginBottom: '4px' }}>
                      <span style={{ fontWeight: '600' }}>{p.forma}</span>
                      <span>{fmtMoeda(p.valor)} ({pct}%)</span>
                    </div>
                    <div style={{ height: '8px', background: 'var(--surface-alt)', borderRadius: '4px', overflow: 'hidden' }}>
                      <div style={{ width: `${pct}%`, height: '100%', background: 'var(--ok)' }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '20px' }}>
        <div className="card flush">
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--line)', fontWeight: 'bold' }}>Top 5 Produtos Mais Vendidos (Mês)</div>
          <table className="tbl">
            <thead>
              <tr>
                <th>Produto</th>
                <th className="num">Qtd</th>
                <th className="num">Receita</th>
              </tr>
            </thead>
            <tbody>
              {dash.top.length === 0 ? (
                <tr><td colSpan="3" className="muted center">Sem dados de vendas.</td></tr>
              ) : (
                dash.top.map((t, i) => (
                  <tr key={i}>
                    <td>{t.nome}</td>
                    <td className="num">{t.qtd}</td>
                    <td className="num">{fmtMoeda(t.receita)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="card flush">
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--line)', fontWeight: 'bold', display: 'flex', justifyContent: 'space-between' }}>
            <span>⚠️ Alerta de Estoque Baixo</span>
            <button className="btn ghost sm" onClick={() => setRota('produtos')}>Ver Produtos</button>
          </div>
          <table className="tbl">
            <thead>
              <tr>
                <th>Produto</th>
                <th className="num">Estoque</th>
                <th className="num">Mínimo</th>
              </tr>
            </thead>
            <tbody>
              {dash.estoqueBaixo.length === 0 ? (
                <tr><td colSpan="3" className="muted center">Nenhum produto em nível crítico.</td></tr>
              ) : (
                dash.estoqueBaixo.map((b, i) => (
                  <tr key={i}>
                    <td>{b.nome}</td>
                    <td className="num" style={{ color: 'var(--err)', fontWeight: 'bold' }}>{b.estoque}</td>
                    <td className="num">{b.estoque_minimo}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
