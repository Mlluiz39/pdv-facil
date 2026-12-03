// src/pages/Clientes.jsx
import React, { useState, useEffect } from 'react';
import { api } from '../services/api';
import { Modal } from '../components/Modal';

export function Clientes() {
  const [clientes, setClientes] = useState([]);
  const [busca, setBusca] = useState('');
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState({ id: 0, nome: '', cpfCnpj: '', telefone: '', email: '', ativo: true });
  const [erro, setErro] = useState('');

  const carregar = async () => {
    try {
      const c = await api(`/api/clientes?q=${encodeURIComponent(busca)}&incluirInativos=true`);
      setClientes(c);
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => { carregar(); }, [busca]);

  const abrirNovo = () => {
    setForm({ id: 0, nome: '', cpfCnpj: '', telefone: '', email: '', ativo: true });
    setErro('');
    setModal(true);
  };

  const abrirEditar = c => {
    setForm({
      id: c.id,
      nome: c.nome,
      cpfCnpj: c.cpf_cnpj || '',
      telefone: c.telefone || '',
      email: c.email || '',
      ativo: Boolean(c.ativo),
    });
    setErro('');
    setModal(true);
  };

  const salvar = async () => {
    setErro('');
    try {
      await api('/api/clientes', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setModal(false);
      carregar();
    } catch (e) {
      setErro(e.message);
    }
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
        <h1 style={{ margin: 0 }}>Cadastro de Clientes</h1>
        <button className="btn ok" onClick={abrirNovo}>+ Novo Cliente</button>
      </div>

      <div className="card" style={{ padding: '12px' }}>
        <input
          className="inp"
          placeholder="Buscar por nome, CPF/CNPJ ou telefone..."
          value={busca}
          onChange={e => setBusca(e.target.value)}
        />
      </div>

      <div className="card flush">
        <table className="tbl">
          <thead>
            <tr>
              <th>Nome</th>
              <th>CPF / CNPJ</th>
              <th>Telefone</th>
              <th>E-mail</th>
              <th className="center">Status</th>
              <th className="center">Ações</th>
            </tr>
          </thead>
          <tbody>
            {clientes.map(c => (
              <tr key={c.id}>
                <td style={{ fontWeight: '600' }}>{c.nome}</td>
                <td>{c.cpf_cnpj || '-'}</td>
                <td>{c.telefone || '-'}</td>
                <td>{c.email || '-'}</td>
                <td className="center">
                  <span className={`badge ${c.ativo ? 'ok' : 'muted'}`}>{c.ativo ? 'Ativo' : 'Inativo'}</span>
                </td>
                <td className="center">
                  <button className="btn ghost sm" onClick={() => abrirEditar(c)}>Editar</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal
        aberto={modal}
        titulo={form.id ? 'Editar Cliente' : 'Novo Cliente'}
        onClose={() => setModal(false)}
        footer={
          <div>
            <button className="btn ghost" onClick={() => setModal(false)}>Cancelar</button>
            <button className="btn ok" onClick={salvar}>Salvar</button>
          </div>
        }
      >
        <div>
          {erro && <div className="alert err">{erro}</div>}
          <div className="form-group">
            <label>Nome Completo / Razão Social</label>
            <input className="inp" value={form.nome} onChange={e => setForm({ ...form, nome: e.target.value })} />
          </div>
          <div className="form-group">
            <label>CPF ou CNPJ</label>
            <input className="inp" value={form.cpfCnpj} onChange={e => setForm({ ...form, cpfCnpj: e.target.value })} />
          </div>
          <div className="form-group">
            <label>Telefone / WhatsApp</label>
            <input className="inp" value={form.telefone} onChange={e => setForm({ ...form, telefone: e.target.value })} />
          </div>
          <div className="form-group">
            <label>E-mail</label>
            <input className="inp" type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
          </div>
          <div className="form-group">
            <label>
              <input type="checkbox" checked={form.ativo} onChange={e => setForm({ ...form, ativo: e.target.checked })} />
              {' '}Cliente Ativo
            </label>
          </div>
        </div>
      </Modal>
    </div>
  );
}
