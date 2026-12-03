// src/services/api.js - Cliente de API para React
export const fmtMoeda = val => {
  const num = Number(val) || 0;
  return num.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
};

export const fmtData = iso => {
  if (!iso) return '-';
  const [d] = iso.split('T');
  const [ano, mes, dia] = d.split('-');
  return `${dia}/${mes}/${ano}`;
};

export const fmtDataHora = iso => {
  if (!iso) return '-';
  try {
    const dt = new Date(iso);
    return dt.toLocaleString('pt-BR', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit'
    });
  } catch {
    return iso;
  }
};

export async function api(path, options = {}) {
  const token = localStorage.getItem('pdv_token');
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && path !== '/api/auth/login') {
      localStorage.removeItem('pdv_token');
      localStorage.removeItem('pdv_usuario');
      window.location.reload();
    }
    throw new Error(data.erro || 'Ocorreu um erro na requisição.');
  }
  return data;
}
