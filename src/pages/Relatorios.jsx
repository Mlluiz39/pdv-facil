// src/pages/Relatorios.jsx
import React, { useState, useEffect } from 'react';
import { api, fmtMoeda } from '../services/api';

export function Relatorios() {
  const [prods, setProds] = useState([]);

  useEffect(() => {
    api('/api/relatorios/produtos').then(setProds).catch(console.error);
  }, []);

  return (
    <div>
      <h1>Relatório de Desempenho de Produtos</h1>
      <div className="card flush">
        <table className="tbl">
          <thead>
            <tr>
              <th>Produto</th>
              <th>Cód. Barras</th>
              <th className="num">Qtd Vendida</th>
              <th className="num">Receita Total</th>
              <th className="num">Estoque Atual</th>
            </tr>
          </thead>
          <tbody>
            {prods.map(p => (
              <tr key={p.id}>
                <td style={{ fontWeight: '600' }}>{p.nome}</td>
                <td className="muted">{p.codigoBarras || '-'}</td>
                <td className="num" style={{ fontWeight: 'bold' }}>{p.vendidos}</td>
                <td className="num" style={{ color: 'var(--ok)', fontWeight: 'bold' }}>{fmtMoeda(p.receita)}</td>
                <td className="num">{p.estoque}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
