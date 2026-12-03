// src/pages/Caixa.jsx
import React, { useState, useEffect } from 'react';
import { api, fmtMoeda, fmtDataHora } from '../services/api';
import { Modal } from '../components/Modal';

export function Caixa({ user, caixaAberto, recarregarCaixa }) {
  const [resumo, setResumo] = useState(null);
  const [movs, setMovs] = useState([]);
  const [historico, setHistorico] = useState([]);
  const [valorAbertura, setValorAbertura] = useState('100.00');
  const [modalMov, setModalMov] = useState(false);
  const [modalFechar, setModalFechar] = useState(false);
  const [tipoMov, setTipoMov] = useState('Sangria');
  const [valorMov, setValorMov] = useState('');
  const [descMov, setDescMov] = useState('');
  const [valorContado, setValorContado] = useState('');
  const [erro, setErro] = useState('');

  const carregarDados = async () => {
    if (caixaAberto) {
      try {
        const r = await api(`/api/caixas/${caixaAberto.id}/resumo`);
        setResumo(r);
        const m = await api(`/api/caixas/${caixaAberto.id}/movimentacoes`);
        setMovs(m);
      } catch (e) {
        console.error(e);
      }
    }
    try {
      const hist = await api('/api/caixas');
      setHistorico(hist);
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    carregarDados();
  }, [caixaAberto]);

  const handleAbrir = async () => {
    setErro('');
    try {
      await api('/api/caixas/abrir', {
        method: 'POST',
        body: JSON.stringify({ valorAbertura: Number(valorAbertura) || 0 }),
      });
      recarregarCaixa();
    } catch (e) {
      setErro(e.message);
    }
  };

  const handleMovimentar = async () => {
    setErro('');
    try {
      await api(`/api/caixas/${caixaAberto.id}/movimentar`, {
        method: 'POST',
        body: JSON.stringify({ tipo: tipoMov, valor: Number(valorMov), descricao: descMov }),
      });
      setModalMov(false);
      setValorMov('');
      setDescMov('');
      carregarDados();
    } catch (e) {
      setErro(e.message);
    }
  };

  const handleFechar = async () => {
    setErro('');
    try {
      await api(`/api/caixas/${caixaAberto.id}/fechar`, {
        method: 'POST',
        body: JSON.stringify({ valorInformado: Number(valorContado) || 0 }),
      });
      setModalFechar(false);
      setValorContado('');
      recarregarCaixa();
    } catch (e) {
      setErro(e.message);
    }
  };

  return (
    <div>
      <h1>Gestão de Caixa</h1>

      {!caixaAberto ? (
        <div className="card" style={{ maxWidth: '440px', margin: '20px auto', padding: '24px' }}>
          <h2>Abrir Caixa do Operador</h2>
          <p className="muted" style={{ marginBottom: '16px' }}>Informe o valor inicial da gaveta (fundo de troco):</p>
          {erro && <div className="alert err">{erro}</div>}
          <div className="form-group">
            <label>Valor de Abertura (R$)</label>
            <input
              className="inp big"
              type="number"
              step="10"
              value={valorAbertura}
              onChange={e => setValorAbertura(e.target.value)}
            />
          </div>
          <button className="btn block big ok" onClick={handleAbrir}>Abrir Caixa</button>
        </div>
      ) : (
        <div>
          {resumo && (
            <div>
              <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontSize: '13px', color: 'var(--muted)' }}>
                    Caixa Nº {caixaAberto.id} · Operador: {caixaAberto.usuario_nome}
                  </div>
                  <div style={{ fontSize: '18px', fontWeight: 'bold' }}>
                    Aberto em {fmtDataHora(caixaAberto.aberto_em)}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <button className="btn ghost" onClick={() => setModalMov(true)}>± Movimentar Gaveta</button>
                  <button className="btn danger" onClick={() => setModalFechar(true)}>🔒 Fechar Caixa</button>
                </div>
              </div>

              <div className="metrics-grid">
                <div className="metric-card">
                  <div className="metric-label">Valor de Abertura</div>
                  <div className="metric-val">{fmtMoeda(resumo.caixa.valor_abertura)}</div>
                </div>
                <div className="metric-card">
                  <div className="metric-label">Vendas em Dinheiro</div>
                  <div className="metric-val" style={{ color: 'var(--ok)' }}>{fmtMoeda(resumo.dinheiro)}</div>
                </div>
                <div className="metric-card">
                  <div className="metric-label">Pix / Cartões</div>
                  <div className="metric-val">{fmtMoeda(resumo.pix + resumo.debito + resumo.credito)}</div>
                  <div className="metric-sub">Pix: {fmtMoeda(resumo.pix)} · D/C: {fmtMoeda(resumo.debito + resumo.credito)}</div>
                </div>
                <div className="metric-card" style={{ background: 'var(--surface-alt)' }}>
                  <div className="metric-label">Saldo Esperado na Gaveta</div>
                  <div className="metric-val" style={{ color: 'var(--accent)' }}>{fmtMoeda(resumo.saldoEsperado)}</div>
                  <div className="metric-sub">Abertura + Dinheiro + Entradas − Sangrias</div>
                </div>
              </div>
            </div>
          )}

          <div className="card flush" style={{ marginTop: '20px' }}>
            <div style={{ padding: '16px 20px', fontWeight: 'bold', borderBottom: '1px solid var(--line)' }}>
              Movimentações da Gaveta (Sangrias / Suprimentos)
            </div>
            <table className="tbl">
              <thead>
                <tr>
                  <th>Horário</th>
                  <th>Tipo</th>
                  <th>Descrição</th>
                  <th className="num">Valor</th>
                </tr>
              </thead>
              <tbody>
                {movs.length === 0 ? (
                  <tr><td colSpan="4" className="muted center">Nenhuma movimentação avulsa registrada neste caixa.</td></tr>
                ) : (
                  movs.map(m => (
                    <tr key={m.id}>
                      <td>{fmtDataHora(m.criado_em)}</td>
                      <td><span className={`badge ${['Saida', 'Sangria'].includes(m.tipo) ? 'err' : 'ok'}`}>{m.tipo}</span></td>
                      <td>{m.descricao}</td>
                      <td className="num" style={{ fontWeight: 'bold' }}>{fmtMoeda(m.valor)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        aberto={modalMov}
        titulo="Movimentar Caixa"
        onClose={() => setModalMov(false)}
        footer={
          <div>
            <button className="btn ghost" onClick={() => setModalMov(false)}>Cancelar</button>
            <button className="btn ok" onClick={handleMovimentar}>Confirmar</button>
          </div>
        }
      >
        <div>
          {erro && <div className="alert err">{erro}</div>}
          <div className="form-group">
            <label>Tipo de Operação</label>
            <select className="inp" value={tipoMov} onChange={e => setTipoMov(e.target.value)}>
              <option value="Sangria">Sangria (Retirada de dinheiro para o cofre)</option>
              <option value="Suprimento">Suprimento (Reforço de troco para a gaveta)</option>
              <option value="Entrada">Entrada avulsa</option>
              <option value="Saida">Saída avulsa (Despesa rápida)</option>
            </select>
          </div>
          <div className="form-group">
            <label>Valor (R$)</label>
            <input className="inp" type="number" step="5" value={valorMov} onChange={e => setValorMov(e.target.value)} />
          </div>
          <div className="form-group">
            <label>Descrição / Motivo</label>
            <input className="inp" placeholder="Ex: Troco inicial ou recolhimento" value={descMov} onChange={e => setDescMov(e.target.value)} />
          </div>
        </div>
      </Modal>

      <Modal
        aberto={modalFechar}
        titulo="Fechamento de Caixa (Conferência Cega)"
        onClose={() => setModalFechar(false)}
        footer={
          <div>
            <button className="btn ghost" onClick={() => setModalFechar(false)}>Cancelar</button>
            <button className="btn danger" onClick={handleFechar}>Confirmar Fechamento</button>
          </div>
        }
      >
        <div>
          {erro && <div className="alert err">{erro}</div>}
          <p className="muted" style={{ marginBottom: '14px' }}>
            Conte o dinheiro físico presente na gaveta e informe o total abaixo:
          </p>
          <div className="form-group">
            <label>Valor Contado em Dinheiro (R$)</label>
            <input className="inp big" type="number" step="0.5" value={valorContado} onChange={e => setValorContado(e.target.value)} />
          </div>
        </div>
      </Modal>

      <div className="card flush" style={{ marginTop: '30px' }}>
        <div style={{ padding: '16px 20px', fontWeight: 'bold', borderBottom: '1px solid var(--line)' }}>
          Histórico Recente de Caixas
        </div>
        <table className="tbl">
          <thead>
            <tr>
              <th>ID</th>
              <th>Operador</th>
              <th>Aberto em</th>
              <th>Fechado em</th>
              <th className="num">Abertura</th>
              <th className="num">Esperado</th>
              <th className="num">Informado</th>
              <th className="num">Diferença</th>
              <th className="center">Status</th>
            </tr>
          </thead>
          <tbody>
            {historico.map(c => (
              <tr key={c.id}>
                <td>#{c.id}</td>
                <td>{c.usuario_nome}</td>
                <td>{fmtDataHora(c.aberto_em)}</td>
                <td>{c.fechado_em ? fmtDataHora(c.fechado_em) : '-'}</td>
                <td className="num">{fmtMoeda(c.valor_abertura)}</td>
                <td className="num">{c.valor_esperado != null ? fmtMoeda(c.valor_esperado) : '-'}</td>
                <td className="num">{c.valor_informado != null ? fmtMoeda(c.valor_informado) : '-'}</td>
                <td className="num" style={{ fontWeight: 'bold', color: c.diferenca < 0 ? 'var(--err)' : (c.diferenca > 0 ? 'var(--ok)' : 'inherit') }}>
                  {c.diferenca != null ? fmtMoeda(c.diferenca) : '-'}
                </td>
                <td className="center">
                  <span className={`badge ${c.status === 'Aberto' ? 'ok' : 'muted'}`}>{c.status}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
