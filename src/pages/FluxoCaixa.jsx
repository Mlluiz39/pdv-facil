// src/pages/FluxoCaixa.jsx
import React, { useState, useEffect } from 'react';
import { api, fmtMoeda, fmtData } from '../services/api';

export function FluxoCaixa() {
  const [dias, setDias] = useState([]);

  useEffect(() => {
    api('/api/relatorios/fluxo').then(setDias).catch(console.error);
  }, []);

  return (
    <div>
      <h1>Fluxo de Caixa Diário</h1>
      <div className="card flush">
        <table className="tbl">
          <thead>
            <tr>
              <th>Data</th>
              <th className="num">Vendas</th>
              <th className="num">Entradas</th>
              <th className="num">Saídas</th>
              <th className="num">Sangrias</th>
              <th className="num">Suprimentos</th>
              <th className="num">Saldo Líquido</th>
            </tr>
          </thead>
          <tbody>
            {dias.map((d, i) => (
              <tr key={i}>
                <td style={{ fontWeight: 'bold' }}>{fmtData(d.dia)}</td>
                <td className="num" style={{ color: 'var(--ok)' }}>{fmtMoeda(d.vendas)}</td>
                <td className="num">{fmtMoeda(d.entradas)}</td>
                <td className="num" style={{ color: 'var(--err)' }}>{fmtMoeda(d.saidas)}</td>
                <td className="num">{fmtMoeda(d.sangrias)}</td>
                <td className="num">{fmtMoeda(d.suprimentos)}</td>
                <td className="num" style={{ fontWeight: 'bold', color: d.saldo >= 0 ? 'var(--ok)' : 'var(--err)' }}>{fmtMoeda(d.saldo)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
