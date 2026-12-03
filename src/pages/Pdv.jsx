// src/pages/Pdv.jsx - Ponto de Venda com Cupom 80mm
import React, { useState, useEffect } from 'react';
import { api, fmtMoeda } from '../services/api';
import { Modal } from '../components/Modal';
import { Receipt80mm } from '../components/Receipt80mm';

export function Pdv({ setRota, caixaAberto }) {
  const [busca, setBusca] = useState('');
  const [resultados, setResultados] = useState([]);
  const [carrinho, setCarrinho] = useState([]);
  const [desconto, setDesconto] = useState(0);
  const [clienteId, setClienteId] = useState('');
  const [clientes, setClientes] = useState([]);
  const [valorPag, setValorPag] = useState('');
  const [pagamentos, setPagamentos] = useState([]);
  const [erro, setErro] = useState('');
  const [vendaConcluida, setVendaConcluida] = useState(null);
  const [imprimirVenda, setImprimirVenda] = useState(null);

  useEffect(() => {
    api('/api/clientes').then(setClientes).catch(console.error);
  }, []);

  const onBuscar = async val => {
    setBusca(val);
    if (!val.trim()) {
      setResultados([]);
      return;
    }
    try {
      const res = await api(`/api/produtos/buscar?q=${encodeURIComponent(val)}&take=8`);
      setResultados(res);
    } catch (e) {
      console.error(e);
    }
  };

  const addProduto = prod => {
    if (prod.estoque <= 0) return;
    const exist = carrinho.find(c => c.produto.id === prod.id);
    if (exist) {
      if (exist.qtd + 1 > prod.estoque) {
        setErro(`Estoque máximo atingido para ${prod.nome} (${prod.estoque} un).`);
        return;
      }
      setCarrinho(carrinho.map(c => c.produto.id === prod.id ? { ...c, qtd: c.qtd + 1 } : c));
    } else {
      setCarrinho([...carrinho, { produto: prod, qtd: 1 }]);
    }
    setBusca('');
    setResultados([]);
    setErro('');
  };

  const alterarQtd = (prodId, delta) => {
    setCarrinho(carrinho.map(c => {
      if (c.produto.id !== prodId) return c;
      const nQtd = c.qtd + delta;
      if (nQtd <= 0) return null;
      if (nQtd > c.produto.estoque) {
        setErro(`Estoque máximo disponível: ${c.produto.estoque}`);
        return c;
      }
      return { ...c, qtd: nQtd };
    }).filter(Boolean));
  };

  const removerItem = prodId => {
    setCarrinho(carrinho.filter(c => c.produto.id !== prodId));
  };

  const subtotal = carrinho.reduce((acc, c) => acc + (c.produto.preco * c.qtd), 0);
  const descVal = Math.min(subtotal, Math.max(0, Number(desconto) || 0));
  const total = Number((subtotal - descVal).toFixed(2));
  const totalPago = pagamentos.reduce((acc, p) => acc + p.valor, 0);
  const falta = Math.max(0, Number((total - totalPago).toFixed(2)));
  const troco = Math.max(0, Number((totalPago - total).toFixed(2)));

  const addPagamento = forma => {
    const val = valorPag ? Number(Number(valorPag).toFixed(2)) : falta;
    if (val <= 0) return;

    if (forma !== 'Dinheiro' && (totalPago + val) > total) {
      setErro('Troco só é permitido para pagamento em Dinheiro.');
      return;
    }

    setPagamentos([...pagamentos, { forma, valor: val }]);
    setValorPag('');
    setErro('');
  };

  const removerPag = idx => {
    setPagamentos(pagamentos.filter((_, i) => i !== idx));
  };

  const finalizarVenda = async () => {
    setErro('');
    try {
      const res = await api('/api/vendas', {
        method: 'POST',
        body: JSON.stringify({
          clienteId: clienteId ? Number(clienteId) : null,
          desconto: descVal,
          itens: carrinho.map(c => ({ produtoId: c.produto.id, quantidade: c.qtd })),
          pagamentos,
        }),
      });

      const detalhe = await api(`/api/vendas/${res.id}`);
      setVendaConcluida(res);
      setImprimirVenda(detalhe);

      setCarrinho([]);
      setDesconto(0);
      setPagamentos([]);
      setClienteId('');
    } catch (err) {
      setErro(err.message);
    }
  };

  if (!caixaAberto) {
    return (
      <div className="card" style={{ maxWidth: '480px', margin: '40px auto', textAlign: 'center', padding: '32px' }}>
        <h2>Caixa Fechado</h2>
        <p className="muted" style={{ marginBottom: '20px' }}>É necessário abrir o caixa do operador para iniciar as vendas no PDV.</p>
        <button className="btn big" onClick={() => setRota('caixa')}>Ir para Abertura de Caixa</button>
      </div>
    );
  }

  return (
    <div>
      <h1>Ponto de Venda (PDV)</h1>
      <div className="pdv-layout">
        <div>
          <div className="card">
            <input
              className="inp big"
              placeholder="🔍 Digite o nome ou código de barras e selecione..."
              value={busca}
              onChange={e => onBuscar(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && resultados.length > 0) {
                  addProduto(resultados[0]);
                }
              }}
            />
            {resultados.length > 0 && (
              <div className="search-results">
                {resultados.map(p => (
                  <button
                    key={p.id}
                    className="search-item"
                    disabled={p.estoque <= 0}
                    onClick={() => addProduto(p)}
                  >
                    <div>
                      <div style={{ fontWeight: '600' }}>{p.nome}</div>
                      <div className="muted" style={{ fontSize: '11px' }}>Cód: {p.codigo_barras || 'N/A'} · Estoque: {p.estoque}</div>
                    </div>
                    <div style={{ fontWeight: '700', color: 'var(--accent)' }}>{fmtMoeda(p.preco)}</div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="card flush">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Item</th>
                  <th className="num">Preço</th>
                  <th className="center">Qtd</th>
                  <th className="num">Subtotal</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {carrinho.length === 0 ? (
                  <tr><td colSpan="5" className="muted center" style={{ padding: '32px' }}>Carrinho vazio. Busque um produto para começar a venda.</td></tr>
                ) : (
                  carrinho.map(c => (
                    <tr key={c.produto.id}>
                      <td>{c.produto.nome}</td>
                      <td className="num">{fmtMoeda(c.produto.preco)}</td>
                      <td className="center">
                        <button className="mini-btn" onClick={() => alterarQtd(c.produto.id, -1)}>−</button>
                        <span style={{ margin: '0 8px', fontWeight: 'bold' }}>{c.qtd}</span>
                        <button className="mini-btn" onClick={() => alterarQtd(c.produto.id, 1)}>+</button>
                      </td>
                      <td className="num" style={{ fontWeight: '600' }}>{fmtMoeda(c.produto.preco * c.qtd)}</td>
                      <td className="center">
                        <button className="mini-btn" style={{ color: 'var(--err)' }} onClick={() => removerItem(c.produto.id)}>✕</button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <h3>Resumo do Pedido</h3>
          <div className="sum-row">
            <span>Subtotal:</span>
            <span style={{ fontWeight: '600' }}>{fmtMoeda(subtotal)}</span>
          </div>
          <div className="sum-row">
            <span>Desconto (R$):</span>
            <input
              className="inp sm"
              type="number"
              min="0"
              step="0.5"
              style={{ width: '100px', textAlign: 'right' }}
              value={desconto}
              onChange={e => setDesconto(e.target.value)}
            />
          </div>
          <div className="sum-row total">
            <span>TOTAL:</span>
            <span style={{ color: 'var(--accent)' }}>{fmtMoeda(total)}</span>
          </div>

          <div style={{ margin: '14px 0' }}>
            <label>Cliente</label>
            <select className="inp" value={clienteId} onChange={e => setClienteId(e.target.value)}>
              <option value="">Consumidor Final (Não identificado)</option>
              {clientes.filter(c => c.ativo).map(c => (
                <option key={c.id} value={c.id}>{c.nome}</option>
              ))}
            </select>
          </div>

          <div style={{ marginTop: '16px', borderTop: '1px solid var(--line)', paddingTop: '14px' }}>
            <label>Valor a Pagar (R$)</label>
            <input
              className="inp"
              type="number"
              step="0.5"
              placeholder={falta > 0 ? falta.toFixed(2) : 'Valor'}
              value={valorPag}
              onChange={e => setValorPag(e.target.value)}
            />
            <div className="pay-btns">
              <button className="btn ghost sm" onClick={() => addPagamento('Dinheiro')}>💵 Dinheiro</button>
              <button className="btn ghost sm" onClick={() => addPagamento('Pix')}>⚡ Pix</button>
              <button className="btn ghost sm" onClick={() => addPagamento('Debito')}>💳 Débito</button>
              <button className="btn ghost sm" onClick={() => addPagamento('Credito')}>💳 Crédito</button>
            </div>
          </div>

          {pagamentos.length > 0 && (
            <div style={{ margin: '12px 0' }}>
              {pagamentos.map((p, idx) => (
                <div key={idx} className="sum-row">
                  <span>{p.forma}:</span>
                  <span>
                    {fmtMoeda(p.valor)}
                    <button className="mini-btn" style={{ marginLeft: '8px', color: 'var(--err)' }} onClick={() => removerPag(idx)}>✕</button>
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="sum-row">
            <span>Total Pago:</span>
            <span style={{ fontWeight: '600' }}>{fmtMoeda(totalPago)}</span>
          </div>
          {troco > 0 && (
            <div className="sum-row ok" style={{ fontSize: '16px', fontWeight: 'bold' }}>
              <span>Troco em Dinheiro:</span>
              <span>{fmtMoeda(troco)}</span>
            </div>
          )}
          {falta > 0 && carrinho.length > 0 && (
            <div className="sum-row falta" style={{ fontWeight: 'bold' }}>
              <span>Falta Pagar:</span>
              <span>{fmtMoeda(falta)}</span>
            </div>
          )}

          {erro && <div className="alert err" style={{ marginTop: '12px' }}>{erro}</div>}

          <div style={{ marginTop: '20px' }}>
            <button
              className="btn block big ok"
              disabled={carrinho.length === 0 || falta > 0}
              onClick={finalizarVenda}
            >
              ✔ Finalizar Venda
            </button>
            <button
              className="btn block ghost"
              style={{ marginTop: '8px' }}
              disabled={carrinho.length === 0}
              onClick={() => { setCarrinho([]); setPagamentos([]); setDesconto(0); }}
            >
              Limpar Carrinho
            </button>
          </div>
        </div>
      </div>

      <Modal
        aberto={!!vendaConcluida}
        titulo="Venda Concluída com Sucesso!"
        onClose={() => { setVendaConcluida(null); setImprimirVenda(null); }}
        footer={
          <div style={{ display: 'flex', gap: '10px', width: '100%', justifyContent: 'space-between' }}>
            <button className="btn ghost" onClick={() => window.print()}>🖨 Imprimir Cupom 80mm</button>
            <button className="btn ok" onClick={() => { setVendaConcluida(null); setImprimirVenda(null); }}>Nova Venda</button>
          </div>
        }
      >
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '48px', color: 'var(--ok)', marginBottom: '8px' }}>✔</div>
          <h2>{fmtMoeda(vendaConcluida?.total)}</h2>
          {vendaConcluida?.troco > 0 && (
            <div style={{ color: 'var(--ok)', fontSize: '18px', fontWeight: 'bold', margin: '8px 0' }}>
              Troco a devolver: {fmtMoeda(vendaConcluida.troco)}
            </div>
          )}
          <p className="muted">Venda Nº {vendaConcluida?.id} gravada com baixa imediata no estoque.</p>
          {imprimirVenda && (
            <div style={{ margin: '20px 0' }}>
              <Receipt80mm venda={imprimirVenda} />
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
