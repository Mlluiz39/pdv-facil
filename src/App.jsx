// src/App.jsx - Componente raiz React
import React, { useState, useEffect } from 'react';
import { api } from './services/api';
import { Navbar } from './components/Navbar';
import { Login } from './pages/Login';
import { Dashboard } from './pages/Dashboard';
import { Pdv } from './pages/Pdv';
import { Caixa } from './pages/Caixa';
import { Vendas } from './pages/Vendas';
import { Produtos } from './pages/Produtos';
import { Clientes } from './pages/Clientes';
import { Usuarios } from './pages/Usuarios';
import { FluxoCaixa } from './pages/FluxoCaixa';
import { Relatorios } from './pages/Relatorios';

export function App() {
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('pdv_usuario'));
    } catch {
      return null;
    }
  });
  const [rota, setRota] = useState('dashboard');
  const [caixaAberto, setCaixaAberto] = useState(null);

  const verificarCaixa = async () => {
    if (!user) return;
    try {
      const c = await api('/api/caixas/aberto');
      setCaixaAberto(c);
    } catch {
      setCaixaAberto(null);
    }
  };

  useEffect(() => {
    if (user) verificarCaixa();
  }, [user, rota]);

  const handleLogout = () => {
    localStorage.removeItem('pdv_token');
    localStorage.removeItem('pdv_usuario');
    setUser(null);
  };

  if (!user) {
    return <Login onLogin={u => { setUser(u); setRota('dashboard'); }} />;
  }

  let conteudo;
  if (rota === 'dashboard') conteudo = <Dashboard setRota={setRota} />;
  else if (rota === 'pdv') conteudo = <Pdv setRota={setRota} caixaAberto={caixaAberto} />;
  else if (rota === 'caixa') conteudo = <Caixa user={user} caixaAberto={caixaAberto} recarregarCaixa={verificarCaixa} />;
  else if (rota === 'vendas') conteudo = <Vendas user={user} />;
  else if (rota === 'produtos') conteudo = <Produtos user={user} />;
  else if (rota === 'clientes') conteudo = <Clientes />;
  else if (rota === 'usuarios') conteudo = <Usuarios />;
  else if (rota === 'fluxo') conteudo = <FluxoCaixa />;
  else if (rota === 'relatorios') conteudo = <Relatorios />;
  else conteudo = <h2>Página não encontrada</h2>;

  return (
    <div className="app-container">
      <Navbar user={user} rota={rota} setRota={setRota} onLogout={handleLogout} caixaAberto={caixaAberto} />
      <main className="main-content">
        {conteudo}
      </main>
    </div>
  );
}
export default App;
