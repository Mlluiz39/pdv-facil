// src/pages/Usuarios.jsx
import React, { useState, useEffect } from 'react';
import { api } from '../services/api';
import { Modal } from '../components/Modal';

export function Usuarios() {
  const [usuarios, setUsuarios] = useState([]);
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState({ id: 0, nome: '', email: '', perfil: 'Operador', senha: '', ativo: true });
  const [erro, setErro] = useState('');

  const carregar = async () => {
    try {
      const u = await api('/api/usuarios');
      setUsuarios(u);
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => { carregar(); }, []);

  const abrirNovo = () => {
    setForm({ id: 0, nome: '', email: '', perfil: 'Operador', senha: '', ativo: true });
    setErro('');
    setModal(true);
  };

  const abrirEditar = u => {
    setForm({
      id: u.id,
      nome: u.nome,
      email: u.email,
      perfil: u.perfil,
      senha: '',
      ativo: Boolean(u.ativo),
    });
    setErro('');
    setModal(true);
  };

  const salvar = async () => {
    setErro('');
    try {
      await api('/api/usuarios', {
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
        <h1 style={{ margin: 0 }}>Usuários e Operadores</h1>
        <button className="btn ok" onClick={abrirNovo}>+ Novo Usuário</button>
      </div>

      <div className="card flush">
        <table className="tbl">
          <thead>
            <tr>
              <th>Nome</th>
              <th>E-mail</th>
              <th>Perfil</th>
              <th className="center">Status</th>
              <th className="center">Ações</th>
            </tr>
          </thead>
          <tbody>
            {usuarios.map(u => (
              <tr key={u.id}>
                <td style={{ fontWeight: '600' }}>{u.nome}</td>
                <td>{u.email}</td>
                <td><span className={`badge ${u.perfil === 'Admin' ? 'ok' : 'muted'}`}>{u.perfil}</span></td>
                <td className="center">
                  <span className={`badge ${u.ativo ? 'ok' : 'err'}`}>{u.ativo ? 'Ativo' : 'Inativo'}</span>
                </td>
                <td className="center">
                  <button className="btn ghost sm" onClick={() => abrirEditar(u)}>Editar</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal
        aberto={modal}
        titulo={form.id ? 'Editar Usuário' : 'Novo Usuário'}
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
            <label>Nome Completo</label>
            <input className="inp" value={form.nome} onChange={e => setForm({ ...form, nome: e.target.value })} />
          </div>
          <div className="form-group">
            <label>E-mail de Acesso</label>
            <input className="inp" type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
          </div>
          <div className="form-group">
            <label>Perfil de Permissão</label>
            <select className="inp" value={form.perfil} onChange={e => setForm({ ...form, perfil: e.target.value })}>
              <option value="Operador">Operador (Vendas e Caixa)</option>
              <option value="Admin">Administrador (Acesso Completo)</option>
            </select>
          </div>
          <div className="form-group">
            <label>{form.id ? 'Nova Senha (deixe em branco para manter a atual)' : 'Senha de Acesso (mínimo 6 caracteres)'}</label>
            <input className="inp" type="password" value={form.senha} onChange={e => setForm({ ...form, senha: e.target.value })} />
          </div>
          <div className="form-group">
            <label>
              <input type="checkbox" checked={form.ativo} onChange={e => setForm({ ...form, ativo: e.target.checked })} />
              {' '}Usuário Ativo
            </label>
          </div>
        </div>
      </Modal>
    </div>
  );
}
