// src/components/Navbar.jsx
import React from 'react';

export function Navbar({ user, rota, setRota, onLogout, caixaAberto }) {
  return (
    <nav className="navbar">
      <div className="nav-inner">
        <div className="nav-brand" onClick={() => setRota('dashboard')}>
          PDV
          <span>{caixaAberto ? '🟢 Caixa Aberto' : '🔴 Caixa Fechado'}</span>
        </div>
        <div className="nav-links">
          <a className={`nav-item ${rota === 'dashboard' ? 'active' : ''}`} onClick={() => setRota('dashboard')}>Dashboard</a>
          <a className={`nav-item ${rota === 'pdv' ? 'active' : ''}`} onClick={() => setRota('pdv')}>PDV (Vender)</a>
          <a className={`nav-item ${rota === 'caixa' ? 'active' : ''}`} onClick={() => setRota('caixa')}>Caixa</a>
          <a className={`nav-item ${rota === 'vendas' ? 'active' : ''}`} onClick={() => setRota('vendas')}>Vendas</a>
          <a className={`nav-item ${rota === 'produtos' ? 'active' : ''}`} onClick={() => setRota('produtos')}>Produtos</a>
          <a className={`nav-item ${rota === 'clientes' ? 'active' : ''}`} onClick={() => setRota('clientes')}>Clientes</a>
          {user.perfil === 'Admin' && (
            <a className={`nav-item ${rota === 'usuarios' ? 'active' : ''}`} onClick={() => setRota('usuarios')}>Usuários</a>
          )}
          <a className={`nav-item ${rota === 'fluxo' ? 'active' : ''}`} onClick={() => setRota('fluxo')}>Fluxo</a>
          <a className={`nav-item ${rota === 'relatorios' ? 'active' : ''}`} onClick={() => setRota('relatorios')}>Relatórios</a>
        </div>
        <div className="nav-user">
          <div className="user-badge">
            <div className="user-name">{user.nome}</div>
            <div className="user-role">{user.perfil}</div>
          </div>
          <button className="btn ghost sm" onClick={onLogout}>Sair</button>
        </div>
      </div>
    </nav>
  );
}
