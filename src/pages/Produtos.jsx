// src/pages/Produtos.jsx
import React, { useState, useEffect } from 'react';
import { api, fmtMoeda } from '../services/api';
import { Modal } from '../components/Modal';

export function Produtos({ user }) {
  const [prods, setProds] = useState([]);
  const [busca, setBusca] = useState('');
  const [modal, setModal] = useState(false);
  const [modalAjuste, setModalAjuste] = useState(false);
  const [prodForm, setProdForm] = useState({ id: 0, nome: '', codigoBarras: '', preco: '', custo: '', estoque: '', estoqueMinimo: '', ativo: true });
  const [ajusteForm, setAjusteForm] = useState({ produtoId: 0, nome: '', delta: '', motivo: '' });
  const [erro, setErro] = useState('');

  const carregar = async () => {
    try {
      const p = await api(`/api/produtos?q=${encodeURIComponent(busca)}&incluirInativos=true`);
      setProds(p);
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => { carregar(); }, [busca]);

  const abrirNovo = () => {
    setProdForm({ id: 0, nome: '', codigoBarras: '', preco: '', custo: '', estoque: '', estoqueMinimo: '10', ativo: true });
    setErro('');
    setModal(true);
  };

  const abrirEditar = p => {
    setProdForm({
      id: p.id,
      nome: p.nome,
      codigoBarras: p.codigo_barras || '',
      preco: p.preco,
      custo: p.custo,
      estoque: p.estoque,
      estoqueMinimo: p.estoque_minimo,
      ativo: Boolean(p.ativo),
    });
    setErro('');
    setModal(true);
  };

  const abrirAjustar = p => {
    setAjusteForm({ produtoId: p.id, nome: p.nome, delta: '', motivo: '' });
    setErro('');
    setModalAjuste(true);
  };

  const salvarProduto = async () => {
    setErro('');
    try {
      await api('/api/produtos', {
        method: 'POST',
        body: JSON.stringify(prodForm),
      });
      setModal(false);
      carregar();
    } catch (e) {
      setErro(e.message);
    }
  };

  const salvarAjuste = async () => {
    setErro('');
    try {
      await api(`/api/produtos/${ajusteForm.produtoId}/ajustar`, {
        method: 'POST',
        body: JSON.stringify({ delta: Number(ajusteForm.delta), motivo: ajusteForm.motivo }),
      });
      setModalAjuste(false);
      carregar();
    } catch (e) {
      setErro(e.message);
    }
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
        <h1 style={{ margin: 0 }}>Cadastro de Produtos & Estoque</h1>
        {user.perfil === 'Admin' && <button className="btn ok" onClick={abrirNovo}>+ Novo Produto</button>}
      </div>

      <div className="card" style={{ padding: '12px' }}>
        <input
          className="inp"
          placeholder="Buscar por nome ou código de barras..."
          value={busca}
          onChange={e => setBusca(e.target.value)}
        />
      </div>

      <div className="card flush">
        <table className="tbl">
          <thead>
            <tr>
              <th>Nome</th>
              <th>Cód. Barras</th>
              <th className="num">Preço</th>
              <th className="num">Custo</th>
              <th className="num">Estoque</th>
              <th className="num">Mínimo</th>
              <th className="center">Status</th>
              <th className="center">Ações</th>
            </tr>
          </thead>
          <tbody>
            {prods.map(p => (
              <tr key={p.id}>
                <td style={{ fontWeight: '600' }}>{p.nome}</td>
                <td className="muted">{p.codigo_barras || '-'}</td>
                <td className="num" style={{ fontWeight: 'bold' }}>{fmtMoeda(p.preco)}</td>
                <td className="num">{fmtMoeda(p.custo)}</td>
                <td className="num" style={{ fontWeight: 'bold', color: p.estoque <= p.estoque_minimo ? 'var(--err)' : 'inherit' }}>{p.estoque}</td>
                <td className="num">{p.estoque_minimo}</td>
                <td className="center">
                  <span className={`badge ${p.ativo ? 'ok' : 'muted'}`}>{p.ativo ? 'Ativo' : 'Inativo'}</span>
                </td>
                <td className="center">
                  {user.perfil === 'Admin' && (
                    <div style={{ display: 'flex', gap: '6px', justifyContent: 'center' }}>
                      <button className="btn ghost sm" onClick={() => abrirEditar(p)}>Editar</button>
                      <button className="btn ghost sm" onClick={() => abrirAjustar(p)}>± Ajustar</button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal
        aberto={modal}
        titulo={prodForm.id ? 'Editar Produto' : 'Novo Produto'}
        onClose={() => setModal(false)}
        footer={
          <div>
            <button className="btn ghost" onClick={() => setModal(false)}>Cancelar</button>
            <button className="btn ok" onClick={salvarProduto}>Salvar</button>
          </div>
        }
      >
        <div>
          {erro && <div className="alert err">{erro}</div>}
          <div className="form-group">
            <label>Nome do Produto</label>
            <input className="inp" value={prodForm.nome} onChange={e => setProdForm({ ...prodForm, nome: e.target.value })} />
          </div>
          <div className="form-group">
            <label>Código de Barras</label>
            <input className="inp" value={prodForm.codigoBarras} onChange={e => setProdForm({ ...prodForm, codigoBarras: e.target.value })} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div className="form-group">
              <label>Preço de Venda (R$)</label>
              <input className="inp" type="number" step="0.1" value={prodForm.preco} onChange={e => setProdForm({ ...prodForm, preco: e.target.value })} />
            </div>
            <div className="form-group">
              <label>Preço de Custo (R$)</label>
              <input className="inp" type="number" step="0.1" value={prodForm.custo} onChange={e => setProdForm({ ...prodForm, custo: e.target.value })} />
            </div>
          </div>
          {!prodForm.id && (
            <div className="form-group">
              <label>Estoque Inicial</label>
              <input className="inp" type="number" value={prodForm.estoque} onChange={e => setProdForm({ ...prodForm, estoque: e.target.value })} />
            </div>
          )}
          <div className="form-group">
            <label>Estoque Mínimo (Alerta)</label>
            <input className="inp" type="number" value={prodForm.estoqueMinimo} onChange={e => setProdForm({ ...prodForm, estoqueMinimo: e.target.value })} />
          </div>
          <div className="form-group">
            <label>
              <input type="checkbox" checked={prodForm.ativo} onChange={e => setProdForm({ ...prodForm, ativo: e.target.checked })} />
              {' '}Produto Ativo para Venda
            </label>
          </div>
        </div>
      </Modal>

      <Modal
        aberto={modalAjuste}
        titulo={`Ajuste de Estoque · ${ajusteForm.nome}`}
        onClose={() => setModalAjuste(false)}
        footer={
          <div>
            <button className="btn ghost" onClick={() => setModalAjuste(false)}>Cancelar</button>
            <button className="btn ok" onClick={salvarAjuste}>Confirmar Ajuste</button>
          </div>
        }
      >
        <div>
          {erro && <div className="alert err">{erro}</div>}
          <div className="form-group">
            <label>Quantidade a Ajustar (positivo entra, negativo sai)</label>
            <input className="inp" type="number" placeholder="Ex: 10 ou -5" value={ajusteForm.delta} onChange={e => setAjusteForm({ ...ajusteForm, delta: e.target.value })} />
          </div>
          <div className="form-group">
            <label>Motivo do Ajuste</label>
            <input className="inp" placeholder="Ex: Contagem de inventário / Quebra / Troca" value={ajusteForm.motivo} onChange={e => setAjusteForm({ ...ajusteForm, motivo: e.target.value })} />
          </div>
        </div>
      </Modal>
    </div>
  );
}
