// src/pages/Login.jsx
import React, { useState } from 'react';
import { api } from '../services/api';

export function Login({ onLogin }) {
  const [email, setEmail] = useState('admin@pdv.local');
  const [senha, setSenha] = useState('admin123');
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);

  const handleSubmit = async e => {
    e.preventDefault();
    setErro('');
    setCarregando(true);
    try {
      const res = await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, senha }),
      });
      localStorage.setItem('pdv_token', res.token);
      localStorage.setItem('pdv_usuario', JSON.stringify(res.usuario));
      onLogin(res.usuario);
    } catch (err) {
      setErro(err.message);
    } finally {
      setCarregando(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: 'var(--bg)', padding: '20px' }}>
      <form onSubmit={handleSubmit} style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: '14px', padding: '32px', width: 'min(380px, 92vw)', boxShadow: 'var(--shadow-lg)' }}>
        <h1 style={{ margin: '0 0 6px' }}>PDV Offline</h1>
        <p className="muted" style={{ marginBottom: '20px' }}>Entre para abrir o caixa e vender.</p>
        {erro && <div className="alert err">{erro}</div>}
        <div className="form-group">
          <label>E-mail</label>
          <input className="inp" type="email" required value={email} onChange={e => setEmail(e.target.value)} />
        </div>
        <div className="form-group">
          <label>Senha</label>
          <input className="inp" type="password" required value={senha} onChange={e => setSenha(e.target.value)} />
        </div>
        <button className="btn block big" type="submit" disabled={carregando}>
          {carregando ? 'Entrando...' : 'Entrar no Sistema'}
        </button>
        <div style={{ marginTop: '16px', fontSize: '12px', color: 'var(--muted)', textAlign: 'center' }}>
          Login inicial: admin@pdv.local / admin123
        </div>
      </form>
    </div>
  );
}
