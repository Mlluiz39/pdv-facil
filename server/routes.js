// server/routes.js - Regras de negócio e rotas de API do PDV
const fs = require('node:fs');
const { db, hashSenha, verificarSenha } = require('./db');
const { gerarToken, obterUsuarioReq } = require('./auth');
const {
  criarBackup,
  listarBackups,
  restaurarBackup,
  caminhoBackup,
} = require('./backup');

// Formatação e cálculo de datas (garante fuso local idêntico entre Node e SQLite)
function hojeLocal() {
  return db.prepare("SELECT date('now', 'localtime') as hoje").get().hoje;
}

function handleRoutes(req, res, pathname, query, body) {
  function json(data, status = 200) {
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    });
    res.end(JSON.stringify(data));
  }

  function erro(mensagem, status = 400) {
    return json({ erro: mensagem }, status);
  }

  // Preflight CORS
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    });
    return res.end();
  }

  // ==========================================
  // AUTENTICAÇÃO
  // ==========================================
  if (pathname === '/api/auth/login' && req.method === 'POST') {
    const { email, senha } = body || {};
    if (!email || !senha) return erro('Informe e-mail e senha.');

    const user = db.prepare('SELECT * FROM usuarios WHERE LOWER(email) = LOWER(?)').get(email.trim());
    if (!user || !user.ativo || !verificarSenha(senha, user.senha_hash)) {
      return erro('E-mail ou senha inválidos.', 401);
    }

    const token = gerarToken(user);
    return json({
      token,
      usuario: {
        id: user.id,
        nome: user.nome,
        email: user.email,
        perfil: user.perfil,
      },
    });
  }

  // Todas as demais rotas requerem autenticação
  const usuario = obterUsuarioReq(req);
  if (!usuario) {
    return erro('Acesso não autorizado. Faça login novamente.', 401);
  }

  if (pathname === '/api/auth/me' && req.method === 'GET') {
    return json({ usuario });
  }

  // ==========================================
  // BACKUP E RESTAURAÇÃO (Apenas Admin)
  // ==========================================
  function exigirAdminBackup() {
    if (usuario.perfil !== 'Admin') {
      erro('Apenas o administrador pode acessar os backups.', 403);
      return true;
    }
    return false;
  }

  if (pathname === '/api/backups' && req.method === 'GET') {
    const bloqueio = exigirAdminBackup();
    if (bloqueio) return bloqueio;
    return json(listarBackups());
  }

  if (pathname === '/api/backups' && req.method === 'POST') {
    const bloqueio = exigirAdminBackup();
    if (bloqueio) return bloqueio;
    try {
      const backup = criarBackup('pdv');
      return json({ ok: true, backup, backups: listarBackups() });
    } catch (e) {
      return erro(`Não foi possível criar o backup: ${e.message}`);
    }
  }

  const matchDownloadBackup = pathname.match(/^\/api\/backups\/([^/]+)$/);
  if (matchDownloadBackup && req.method === 'GET') {
    const bloqueio = exigirAdminBackup();
    if (bloqueio) return bloqueio;

    let arquivo;
    try {
      arquivo = decodeURIComponent(matchDownloadBackup[1]);
    } catch {
      return erro('Nome de backup inválido.');
    }

    let caminho;
    try {
      caminho = caminhoBackup(arquivo);
    } catch (e) {
      return erro(e.message, 404);
    }

    const info = fs.statSync(caminho);
    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${arquivo}"`,
      'Content-Length': info.size,
      'Cache-Control': 'no-store',
    });
    fs.createReadStream(caminho).pipe(res);
    return;
  }

  const matchRestaurarBackup = pathname.match(/^\/api\/backups\/([^/]+)\/restaurar$/);
  if (matchRestaurarBackup && req.method === 'POST') {
    const bloqueio = exigirAdminBackup();
    if (bloqueio) return bloqueio;

    let arquivo;
    try {
      arquivo = decodeURIComponent(matchRestaurarBackup[1]);
    } catch {
      return erro('Nome de backup inválido.');
    }

    try {
      // Cria uma cópia do estado atual antes de substituir os dados.
      criarBackup('antes', arquivo);
      restaurarBackup(arquivo);
      return json({ ok: true });
    } catch (e) {
      return erro(`Não foi possível restaurar o backup: ${e.message}`);
    }
  }

  // ==========================================
  // CAIXA
  // ==========================================
  if (pathname === '/api/caixas/aberto' && req.method === 'GET') {
    const caixa = db.prepare(`
      SELECT c.*, u.nome as usuario_nome
      FROM caixas c
      JOIN usuarios u ON u.id = c.usuario_id
      WHERE c.usuario_id = ? AND c.status = 'Aberto'
    `).get(usuario.id);
    return json(caixa || null);
  }

  if (pathname === '/api/caixas/abrir' && req.method === 'POST') {
    const valorAbertura = Number(body?.valorAbertura || 0);
    if (isNaN(valorAbertura) || valorAbertura < 0) {
      return erro('O valor de abertura não pode ser negativo.');
    }

    const jaAberto = db.prepare("SELECT id FROM caixas WHERE usuario_id = ? AND status = 'Aberto'").get(usuario.id);
    if (jaAberto) return erro('Você já possui um caixa aberto.');

    const agora = new Date().toISOString();
    const info = db.prepare(`
      INSERT INTO caixas (usuario_id, valor_abertura, aberto_em, status)
      VALUES (?, ?, ?, 'Aberto')
    `).run(usuario.id, valorAbertura, agora);

    const caixa = db.prepare('SELECT * FROM caixas WHERE id = ?').get(info.lastInsertRowid);
    return json(caixa);
  }

  // Helper de resumo de caixa
  function obterResumoCaixa(caixaId) {
    const caixa = db.prepare(`
      SELECT c.*, u.nome as usuario_nome
      FROM caixas c
      JOIN usuarios u ON u.id = c.usuario_id
      WHERE c.id = ?
    `).get(caixaId);
    if (!caixa) return null;

    // Pagamentos das vendas deste caixa
    const pagamentos = db.prepare(`
      SELECT vp.forma, SUM(vp.valor) as valor
      FROM venda_pagamentos vp
      JOIN vendas v ON v.id = vp.venda_id
      WHERE v.caixa_id = ? AND v.status = 'Concluida'
      GROUP BY vp.forma
    `).all(caixaId);

    const qtdVendas = db.prepare(`
      SELECT COUNT(*) as qtd FROM vendas WHERE caixa_id = ? AND status = 'Concluida'
    `).get(caixaId).qtd;

    const movs = db.prepare(`
      SELECT tipo, SUM(valor) as valor
      FROM movimentacoes_caixa
      WHERE caixa_id = ?
      GROUP BY tipo
    `).all(caixaId);

    const P = forma => (pagamentos.find(p => p.forma === forma)?.valor || 0);
    const M = tipo => (movs.find(m => m.tipo === tipo)?.valor || 0);

    const dinheiro = P('Dinheiro');
    const pix = P('Pix');
    const debito = P('Debito');
    const credito = P('Credito');
    const entradas = M('Entrada');
    const saidas = M('Saida');
    const sangrias = M('Sangria');
    const suprimentos = M('Suprimento');

    const totalVendas = dinheiro + pix + debito + credito;
    const saldoEsperado = Number((caixa.valor_abertura + dinheiro + entradas + suprimentos - saidas - sangrias).toFixed(2));

    return {
      caixa,
      dinheiro,
      pix,
      debito,
      credito,
      qtdVendas,
      entradas,
      saidas,
      sangrias,
      suprimentos,
      totalVendas,
      saldoEsperado,
    };
  }

  const matchResumo = pathname.match(/^\/api\/caixas\/(\d+)\/resumo$/);
  if (matchResumo && req.method === 'GET') {
    const resumo = obterResumoCaixa(Number(matchResumo[1]));
    if (!resumo) return erro('Caixa não encontrado.', 404);
    return json(resumo);
  }

  const matchFechar = pathname.match(/^\/api\/caixas\/(\d+)\/fechar$/);
  if (matchFechar && req.method === 'POST') {
    const caixaId = Number(matchFechar[1]);
    const valorInformado = Number(body?.valorInformado || 0);
    if (isNaN(valorInformado) || valorInformado < 0) {
      return erro('O valor contado não pode ser negativo.');
    }

    const resumo = obterResumoCaixa(caixaId);
    if (!resumo) return erro('Caixa não encontrado.', 404);
    if (resumo.caixa.status !== 'Aberto') return erro('Este caixa já está fechado.');
    if (resumo.caixa.usuario_id !== usuario.id && usuario.perfil !== 'Admin') {
      return erro('Apenas o responsável pelo caixa pode fechá-lo.');
    }

    const agora = new Date().toISOString();
    const diferenca = Number((valorInformado - resumo.saldoEsperado).toFixed(2));

    db.prepare(`
      UPDATE caixas
      SET fechado_em = ?, valor_informado = ?, valor_esperado = ?, diferenca = ?, status = 'Fechado'
      WHERE id = ?
    `).run(agora, valorInformado, resumo.saldoEsperado, diferenca, caixaId);

    // Um backup ao fechar o caixa guarda o movimento do dia.
    try {
      criarBackup('fechamento');
    } catch (e) {
      console.error('[BACKUP] Não foi possível criar o backup de fechamento:', e.message);
    }

    return json(obterResumoCaixa(caixaId));
  }

  const matchMovimentar = pathname.match(/^\/api\/caixas\/(\d+)\/movimentar$/);
  if (matchMovimentar && req.method === 'POST') {
    const caixaId = Number(matchMovimentar[1]);
    const { tipo, descricao } = body || {};
    const valor = Number(body?.valor || 0);

    if (!['Entrada', 'Saida', 'Sangria', 'Suprimento'].includes(tipo)) {
      return erro('Tipo de movimentação inválido.');
    }
    if (isNaN(valor) || valor <= 0) return erro('Informe um valor maior que zero.');
    if (!descricao || !descricao.trim()) return erro('Informe uma descrição.');

    const resumo = obterResumoCaixa(caixaId);
    if (!resumo) return erro('Caixa não encontrado.', 404);
    if (resumo.caixa.status !== 'Aberto') return erro('O caixa está fechado.');
    if (resumo.caixa.usuario_id !== usuario.id && usuario.perfil !== 'Admin') {
      return erro('Apenas o responsável pelo caixa pode movimentá-lo.');
    }

    if (['Saida', 'Sangria'].includes(tipo) && valor > resumo.saldoEsperado) {
      return erro(`Saldo em dinheiro insuficiente (Saldo: R$ ${resumo.saldoEsperado.toFixed(2)}).`);
    }

    const agora = new Date().toISOString();
    db.prepare(`
      INSERT INTO movimentacoes_caixa (caixa_id, usuario_id, tipo, valor, descricao, criado_em)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(caixaId, usuario.id, tipo, valor, descricao.trim(), agora);

    return json({ ok: true, resumo: obterResumoCaixa(caixaId) });
  }

  const matchMovsList = pathname.match(/^\/api\/caixas\/(\d+)\/movimentacoes$/);
  if (matchMovsList && req.method === 'GET') {
    const caixaId = Number(matchMovsList[1]);
    const movs = db.prepare(`
      SELECT m.*, u.nome as usuario_nome
      FROM movimentacoes_caixa m
      JOIN usuarios u ON u.id = m.usuario_id
      WHERE m.caixa_id = ?
      ORDER BY m.criado_em DESC
    `).all(caixaId);
    return json(movs);
  }

  if (pathname === '/api/caixas' && req.method === 'GET') {
    const de = query.de || hojeLocal();
    const ate = query.ate || hojeLocal();
    let sql = `
      SELECT c.*, u.nome as usuario_nome
      FROM caixas c
      JOIN usuarios u ON u.id = c.usuario_id
      WHERE date(c.aberto_em, 'localtime') >= date(?) AND date(c.aberto_em, 'localtime') <= date(?)
    `;
    const params = [de, ate];
    if (query.usuarioId) {
      sql += ' AND c.usuario_id = ?';
      params.push(Number(query.usuarioId));
    }
    sql += ' ORDER BY c.aberto_em DESC';
    const lista = db.prepare(sql).all(...params);
    return json(lista);
  }

  // ==========================================
  // PRODUTOS
  // ==========================================
  if (pathname === '/api/produtos' && req.method === 'GET') {
    const q = (query.q || '').trim();
    const incInativos = query.incluirInativos === 'true';

    let sql = 'SELECT * FROM produtos WHERE 1=1';
    const params = [];
    if (!incInativos) sql += ' AND ativo = 1';
    if (q) {
      sql += ' AND (nome LIKE ? OR codigo_barras LIKE ?)';
      params.push(`%${q}%`, `%${q}%`);
    }
    sql += ' ORDER BY nome LIMIT 500';
    return json(db.prepare(sql).all(...params));
  }

  if (pathname === '/api/produtos/buscar' && req.method === 'GET') {
    const q = (query.q || '').trim();
    if (!q) return json([]);
    const take = Number(query.take) || 12;
    const sql = `
      SELECT * FROM produtos
      WHERE ativo = 1 AND (nome LIKE ? OR codigo_barras LIKE ?)
      ORDER BY nome
      LIMIT ?
    `;
    return json(db.prepare(sql).all(`%${q}%`, `%${q}%`, take));
  }

  if (pathname === '/api/produtos' && req.method === 'POST') {
    const { id, nome, codigoBarras, preco, custo, estoque, estoqueMinimo, imagem, ativo } = body || {};
    if (!nome || !nome.trim()) return erro('Informe o nome do produto.');
    const precoNum = Number(preco);
    if (isNaN(precoNum) || precoNum <= 0) return erro('O preço deve ser maior que zero.');

    const cod = (codigoBarras && codigoBarras.trim()) ? codigoBarras.trim() : null;
    const agora = new Date().toISOString();

    if (cod) {
      const existeCod = db.prepare('SELECT id FROM produtos WHERE codigo_barras = ? AND id != ?').get(cod, id || 0);
      if (existeCod) return erro('Já existe um produto com este código de barras.');
    }

    if (!id || id === 0) {
      const estNum = Number(estoque) || 0;
      const res = db.prepare(`
        INSERT INTO produtos (nome, codigo_barras, preco, custo, estoque, estoque_minimo, imagem, ativo, criado_em)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(nome.trim(), cod, precoNum, Number(custo) || 0, estNum, Number(estoqueMinimo) || 0, imagem || null, ativo !== false ? 1 : 0, agora);

      if (estNum > 0) {
        db.prepare(`
          INSERT INTO estoque_movimentos (produto_id, tipo, quantidade, motivo, criado_em)
          VALUES (?, 'Entrada', ?, 'Estoque inicial', ?)
        `).run(res.lastInsertRowid, estNum, agora);
      }
      return json(db.prepare('SELECT * FROM produtos WHERE id = ?').get(res.lastInsertRowid));
    } else {
      db.prepare(`
        UPDATE produtos
        SET nome = ?, codigo_barras = ?, preco = ?, custo = ?, estoque_minimo = ?, imagem = ?, ativo = ?
        WHERE id = ?
      `).run(nome.trim(), cod, precoNum, Number(custo) || 0, Number(estoqueMinimo) || 0, imagem || null, ativo !== false ? 1 : 0, id);
      return json(db.prepare('SELECT * FROM produtos WHERE id = ?').get(id));
    }
  }

  const matchAjusteProd = pathname.match(/^\/api\/produtos\/(\d+)\/ajustar$/);
  if (matchAjusteProd && req.method === 'POST') {
    const produtoId = Number(matchAjusteProd[1]);
    const delta = Number(body?.delta);
    const motivo = (body?.motivo || '').trim();

    if (isNaN(delta) || delta === 0) return erro('Informe uma quantidade diferente de zero.');
    if (!motivo) return erro('Informe o motivo do ajuste.');

    db.exec('BEGIN TRANSACTION');
    try {
      const prod = db.prepare('SELECT estoque FROM produtos WHERE id = ?').get(produtoId);
      if (!prod) {
        db.exec('ROLLBACK');
        return erro('Produto não encontrado.', 404);
      }
      if (prod.estoque + delta < 0) {
        db.exec('ROLLBACK');
        return erro('Ajuste inválido: o estoque não pode ficar negativo.');
      }

      db.prepare('UPDATE produtos SET estoque = estoque + ? WHERE id = ?').run(delta, produtoId);
      const agora = new Date().toISOString();
      db.prepare(`
        INSERT INTO estoque_movimentos (produto_id, tipo, quantidade, motivo, criado_em)
        VALUES (?, ?, ?, ?, ?)
      `).run(produtoId, delta > 0 ? 'Entrada' : 'Ajuste', delta, motivo, agora);

      db.exec('COMMIT');
      return json(db.prepare('SELECT * FROM produtos WHERE id = ?').get(produtoId));
    } catch (e) {
      db.exec('ROLLBACK');
      return erro(e.message);
    }
  }

  // ==========================================
  // CLIENTES
  // ==========================================
  if (pathname === '/api/clientes' && req.method === 'GET') {
    const q = (query.q || '').trim();
    const incInativos = query.incluirInativos === 'true';

    let sql = 'SELECT * FROM clientes WHERE 1=1';
    const params = [];
    if (!incInativos) sql += ' AND ativo = 1';
    if (q) {
      sql += ' AND (nome LIKE ? OR cpf_cnpj LIKE ? OR telefone LIKE ?)';
      params.push(`%${q}%`, `%${q}%`, `%${q}%`);
    }
    sql += ' ORDER BY nome LIMIT 500';
    return json(db.prepare(sql).all(...params));
  }

  if (pathname === '/api/clientes' && req.method === 'POST') {
    const { id, nome, cpfCnpj, telefone, email, ativo } = body || {};
    if (!nome || !nome.trim()) return erro('Informe o nome do cliente.');

    const limpo = s => (s && s.trim()) ? s.trim() : null;
    const agora = new Date().toISOString();

    if (!id || id === 0) {
      const res = db.prepare(`
        INSERT INTO clientes (nome, cpf_cnpj, telefone, email, ativo, criado_em)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(nome.trim(), limpo(cpfCnpj), limpo(telefone), limpo(email), ativo !== false ? 1 : 0, agora);
      return json(db.prepare('SELECT * FROM clientes WHERE id = ?').get(res.lastInsertRowid));
    } else {
      db.prepare(`
        UPDATE clientes
        SET nome = ?, cpf_cnpj = ?, telefone = ?, email = ?, ativo = ?
        WHERE id = ?
      `).run(nome.trim(), limpo(cpfCnpj), limpo(telefone), limpo(email), ativo !== false ? 1 : 0, id);
      return json(db.prepare('SELECT * FROM clientes WHERE id = ?').get(id));
    }
  }

  // ==========================================
  // USUÁRIOS (Apenas Admin)
  // ==========================================
  if (pathname === '/api/usuarios' && req.method === 'GET') {
    if (usuario.perfil !== 'Admin') return erro('Acesso restrito ao perfil Administrador.', 403);
    const usuarios = db.prepare('SELECT id, nome, email, perfil, ativo, criado_em FROM usuarios ORDER BY nome').all();
    return json(usuarios);
  }

  if (pathname === '/api/usuarios' && req.method === 'POST') {
    if (usuario.perfil !== 'Admin') return erro('Acesso restrito ao perfil Administrador.', 403);
    const { id, nome, email, perfil, ativo, senha } = body || {};

    if (!nome || !nome.trim()) return erro('Informe o nome.');
    if (!email || !email.trim()) return erro('Informe o e-mail.');

    const emailLimpo = email.trim().toLowerCase();
    const jaExiste = db.prepare('SELECT id FROM usuarios WHERE LOWER(email) = ? AND id != ?').get(emailLimpo, id || 0);
    if (jaExiste) return erro('Já existe um usuário com este e-mail.');

    const agora = new Date().toISOString();

    if (!id || id === 0) {
      if (!senha || senha.length < 6) return erro('A senha deve ter ao menos 6 caracteres.');
      const res = db.prepare(`
        INSERT INTO usuarios (nome, email, senha_hash, perfil, ativo, criado_em)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(nome.trim(), emailLimpo, hashSenha(senha), perfil || 'Operador', ativo !== false ? 1 : 0, agora);
      return json({ ok: true, id: res.lastInsertRowid });
    } else {
      const atual = db.prepare('SELECT * FROM usuarios WHERE id = ?').get(id);
      if (!atual) return erro('Usuário não encontrado.', 404);

      const deixaDeSerAdmin = atual.perfil === 'Admin' && atual.ativo === 1 && (perfil !== 'Admin' || !ativo);
      if (deixaDeSerAdmin) {
        const outrosAdmins = db.prepare("SELECT COUNT(*) as qtd FROM usuarios WHERE perfil = 'Admin' AND ativo = 1 AND id != ?").get(id).qtd;
        if (outrosAdmins === 0) {
          return erro('Não é possível desativar ou remover permissão do último administrador ativo.');
        }
      }

      if (senha && senha.trim()) {
        if (senha.length < 6) return erro('A senha deve ter ao menos 6 caracteres.');
        db.prepare(`
          UPDATE usuarios
          SET nome = ?, email = ?, perfil = ?, ativo = ?, senha_hash = ?
          WHERE id = ?
        `).run(nome.trim(), emailLimpo, perfil || 'Operador', ativo !== false ? 1 : 0, hashSenha(senha), id);
      } else {
        db.prepare(`
          UPDATE usuarios
          SET nome = ?, email = ?, perfil = ?, ativo = ?
          WHERE id = ?
        `).run(nome.trim(), emailLimpo, perfil || 'Operador', ativo !== false ? 1 : 0, id);
      }
      return json({ ok: true });
    }
  }

  // ==========================================
  // VENDAS (PDV E HISTÓRICO)
  // ==========================================
  if (pathname === '/api/vendas' && req.method === 'POST') {
    const { clienteId, desconto, itens, pagamentos } = body || {};

    if (!itens || !Array.isArray(itens) || itens.length === 0) {
      return erro('Adicione ao menos um produto no carrinho.');
    }
    if (itens.some(i => !i.quantidade || i.quantidade <= 0)) {
      return erro('Quantidade inválida.');
    }

    // Verifica se o caixa do operador está aberto
    const caixa = db.prepare("SELECT id FROM caixas WHERE usuario_id = ? AND status = 'Aberto'").get(usuario.id);
    if (!caixa) return erro('Abra o caixa antes de vender.');

    if (clienteId) {
      const cli = db.prepare('SELECT id FROM clientes WHERE id = ? AND ativo = 1').get(clienteId);
      if (!cli) return erro('Cliente selecionado é inválido.');
    }

    db.exec('BEGIN TRANSACTION');
    try {
      // Agrupa itens duplicados
      const agrupados = {};
      for (const item of itens) {
        agrupados[item.produtoId] = (agrupados[item.produtoId] || 0) + item.quantidade;
      }

      const vendaItens = [];
      let subtotal = 0;

      for (const [prodIdStr, qtd] of Object.entries(agrupados)) {
        const prodId = Number(prodIdStr);
        // Sempre relê o preço e estoque oficial do banco de dados
        const prod = db.prepare('SELECT * FROM produtos WHERE id = ? AND ativo = 1').get(prodId);
        if (!prod) {
          throw new Error('Há produto indisponível ou inativo no carrinho.');
        }
        if (prod.estoque < qtd) {
          throw new Error(`Estoque insuficiente para ${prod.nome}. Disponível: ${prod.estoque}.`);
        }

        const itemSubtotal = Number((prod.preco * qtd).toFixed(2));
        subtotal += itemSubtotal;
        vendaItens.push({
          produtoId: prod.id,
          nome: prod.nome,
          quantidade: qtd,
          precoUnitario: prod.preco,
          subtotal: itemSubtotal,
        });
      }

      subtotal = Number(subtotal.toFixed(2));
      const desc = Math.round(Number(desconto || 0) * 100) / 100;
      if (desc < 0 || desc >= subtotal) {
        throw new Error('Valor de desconto inválido.');
      }
      const total = Number((subtotal - desc).toFixed(2));

      // Processa pagamentos
      const pagamentosValidos = (pagamentos || [])
        .filter(p => Number(p.valor) > 0)
        .map(p => ({ forma: p.forma, valor: Number(Number(p.valor).toFixed(2)) }));

      const totalRecebido = Number(pagamentosValidos.reduce((acc, p) => acc + p.valor, 0).toFixed(2));
      if (totalRecebido < total) {
        throw new Error(`Pagamento insuficiente: faltam R$ ${(total - totalRecebido).toFixed(2)}.`);
      }

      const troco = Number((totalRecebido - total).toFixed(2));
      if (troco > 0) {
        const dinheiro = pagamentosValidos.find(p => p.forma === 'Dinheiro');
        if (!dinheiro || dinheiro.valor < troco) {
          throw new Error('O troco só pode ser concedido sobre pagamento em dinheiro.');
        }
        dinheiro.valor = Number((dinheiro.valor - troco).toFixed(2));
      }

      const pagamentosLiquidos = pagamentosValidos.filter(p => p.valor > 0);
      const agora = new Date().toISOString();

      // Grava a venda
      const resVenda = db.prepare(`
        INSERT INTO vendas (caixa_id, usuario_id, cliente_id, subtotal, desconto, total, valor_recebido, troco, status, criado_em)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Concluida', ?)
      `).run(caixa.id, usuario.id, clienteId || null, subtotal, desc, total, totalRecebido, troco, agora);

      const vendaId = resVenda.lastInsertRowid;

      // Grava itens e deduz estoque de forma atômica
      const insItem = db.prepare(`
        INSERT INTO venda_itens (venda_id, produto_id, nome, quantidade, preco_unitario, subtotal)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
      const updEstoque = db.prepare(`
        UPDATE produtos SET estoque = estoque - ? WHERE id = ? AND estoque >= ?
      `);
      const insMovEstoque = db.prepare(`
        INSERT INTO estoque_movimentos (produto_id, tipo, quantidade, motivo, venda_id, criado_em)
        VALUES (?, 'Venda', ?, 'Venda', ?, ?)
      `);

      for (const item of vendaItens) {
        insItem.run(vendaId, item.produtoId, item.nome, item.quantidade, item.precoUnitario, item.subtotal);
        const mudou = updEstoque.run(item.quantidade, item.produtoId, item.quantidade);
        if (mudou.changes === 0) {
          throw new Error(`Estoque insuficiente concorrente para ${item.nome}.`);
        }
        insMovEstoque.run(item.produtoId, -item.quantidade, vendaId, agora);
      }

      // Grava pagamentos líquidos
      const insPag = db.prepare(`
        INSERT INTO venda_pagamentos (venda_id, forma, valor)
        VALUES (?, ?, ?)
      `);
      for (const p of pagamentosLiquidos) {
        insPag.run(vendaId, p.forma, p.valor);
      }

      db.exec('COMMIT');
      return json({ id: Number(vendaId), total, troco });
    } catch (e) {
      db.exec('ROLLBACK');
      return erro(e.message);
    }
  }

  if (pathname === '/api/vendas' && req.method === 'GET') {
    const de = query.de || hojeLocal();
    const ate = query.ate || hojeLocal();
    let sql = `
      SELECT v.*, u.nome as usuario_nome, c.nome as cliente_nome,
        (SELECT COALESCE(SUM(vi.quantidade), 0) FROM venda_itens vi WHERE vi.venda_id = v.id) as qtd_itens,
        (SELECT GROUP_CONCAT(DISTINCT vp.forma) FROM venda_pagamentos vp WHERE vp.venda_id = v.id) as formas
      FROM vendas v
      JOIN usuarios u ON u.id = v.usuario_id
      LEFT JOIN clientes c ON c.id = v.cliente_id
      WHERE date(v.criado_em, 'localtime') >= date(?) AND date(v.criado_em, 'localtime') <= date(?)
    `;
    const params = [de, ate];
    if (query.status) {
      sql += ' AND v.status = ?';
      params.push(query.status);
    }
    sql += ' ORDER BY v.criado_em DESC';

    const vendas = db.prepare(sql).all(...params);
    return json(vendas);
  }

  const matchVendaDetalhe = pathname.match(/^\/api\/vendas\/(\d+)$/);
  if (matchVendaDetalhe && req.method === 'GET') {
    const id = Number(matchVendaDetalhe[1]);
    const venda = db.prepare(`
      SELECT v.*, u.nome as usuario_nome, c.nome as cliente_nome, c.cpf_cnpj as cliente_cpf
      FROM vendas v
      JOIN usuarios u ON u.id = v.usuario_id
      LEFT JOIN clientes c ON c.id = v.cliente_id
      WHERE v.id = ?
    `).get(id);

    if (!venda) return erro('Venda não encontrada.', 404);

    venda.itens = db.prepare('SELECT * FROM venda_itens WHERE venda_id = ?').all(id);
    venda.pagamentos = db.prepare('SELECT * FROM venda_pagamentos WHERE venda_id = ?').all(id);

    return json(venda);
  }

  const matchCancelarVenda = pathname.match(/^\/api\/vendas\/(\d+)\/cancelar$/);
  if (matchCancelarVenda && req.method === 'POST') {
    if (usuario.perfil !== 'Admin') {
      return erro('Apenas administradores podem cancelar vendas.', 403);
    }

    const id = Number(matchCancelarVenda[1]);
    db.exec('BEGIN TRANSACTION');
    try {
      const venda = db.prepare('SELECT * FROM vendas WHERE id = ?').get(id);
      if (!venda) throw new Error('Venda não encontrada.');
      if (venda.status === 'Cancelada') throw new Error('Esta venda já foi cancelada.');

      // Regra de negócio: só cancela se o caixa onde ela foi feita ainda estiver ABERTO
      const caixa = db.prepare('SELECT status FROM caixas WHERE id = ?').get(venda.caixa_id);
      if (!caixa || caixa.status !== 'Aberto') {
        throw new Error('A venda só pode ser cancelada enquanto o respectivo caixa estiver aberto.');
      }

      const agora = new Date().toISOString();
      db.prepare(`
        UPDATE vendas
        SET status = 'Cancelada', cancelada_em = ?, cancelada_por_id = ?
        WHERE id = ?
      `).run(agora, usuario.id, id);

      // Devolve itens ao estoque
      const itens = db.prepare('SELECT produto_id, quantidade FROM venda_itens WHERE venda_id = ?').all(id);
      for (const item of itens) {
        db.prepare('UPDATE produtos SET estoque = estoque + ? WHERE id = ?').run(item.quantidade, item.produto_id);
        db.prepare(`
          INSERT INTO estoque_movimentos (produto_id, tipo, quantidade, motivo, venda_id, criado_em)
          VALUES (?, 'Cancelamento', ?, 'Venda cancelada', ?, ?)
        `).run(item.produto_id, item.quantidade, id, agora);
      }

      db.exec('COMMIT');
      return json({ ok: true });
    } catch (e) {
      db.exec('ROLLBACK');
      return erro(e.message);
    }
  }

  // ==========================================
  // RELATÓRIOS E DASHBOARD
  // ==========================================
  if (pathname === '/api/relatorios/dashboard' && req.method === 'GET') {
    const hoje = hojeLocal();
    const dHoje = new Date();
    const iniMes = `${dHoje.getFullYear()}-${String(dHoje.getMonth() + 1).padStart(2, '0')}-01`;

    // Vendas hoje
    const statsHoje = db.prepare(`
      SELECT COUNT(*) as qtd, COALESCE(SUM(total), 0) as total
      FROM vendas
      WHERE status = 'Concluida' AND date(criado_em, 'localtime') = date(?)
    `).get(hoje);

    // Vendas mês
    const statsMes = db.prepare(`
      SELECT COUNT(*) as qtd, COALESCE(SUM(total), 0) as total
      FROM vendas
      WHERE status = 'Concluida' AND date(criado_em, 'localtime') >= date(?)
    `).get(iniMes);

    const caixasAbertos = db.prepare("SELECT COUNT(*) as qtd FROM caixas WHERE status = 'Aberto'").get().qtd;

    // Últimos 7 dias
    const ultimos7 = [];
    for (let i = 6; i >= 0; i--) {
      const dt = new Date();
      dt.setDate(dt.getDate() - i);
      const diaIso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      const v = db.prepare(`
        SELECT COALESCE(SUM(total), 0) as total
        FROM vendas
        WHERE status = 'Concluida' AND date(criado_em, 'localtime') = date(?)
      `).get(diaIso).total;
      ultimos7.push({ dia: diaIso, valor: v });
    }

    // Por forma de pagamento no mês
    const porForma = db.prepare(`
      SELECT vp.forma, SUM(vp.valor) as valor
      FROM venda_pagamentos vp
      JOIN vendas v ON v.id = vp.venda_id
      WHERE v.status = 'Concluida' AND date(v.criado_em, 'localtime') >= date(?)
      GROUP BY vp.forma
      ORDER BY valor DESC
    `).all(iniMes);

    // Top 5 produtos mais vendidos no mês
    const top = db.prepare(`
      SELECT vi.produto_id, vi.nome, SUM(vi.quantidade) as qtd, SUM(vi.subtotal) as receita,
        (SELECT p.imagem FROM produtos p WHERE p.id = vi.produto_id) as imagem
      FROM venda_itens vi
      JOIN vendas v ON v.id = vi.venda_id
      WHERE v.status = 'Concluida' AND date(v.criado_em, 'localtime') >= date(?)
      GROUP BY vi.produto_id, vi.nome
      ORDER BY receita DESC
      LIMIT 5
    `).all(iniMes);

    // Produtos com estoque baixo
    const estoqueBaixo = db.prepare(`
      SELECT id, nome, codigo_barras, estoque, estoque_minimo, preco, imagem
      FROM produtos
      WHERE ativo = 1 AND estoque <= estoque_minimo
      ORDER BY estoque ASC
      LIMIT 8
    `).all();

    const ticketMedioHoje = statsHoje.qtd > 0 ? Number((statsHoje.total / statsHoje.qtd).toFixed(2)) : 0;

    return json({
      vendasHoje: statsHoje.total,
      qtdHoje: statsHoje.qtd,
      ticketMedioHoje,
      vendasMes: statsMes.total,
      qtdMes: statsMes.qtd,
      caixasAbertos,
      ultimos7,
      porForma,
      top,
      estoqueBaixo,
    });
  }

  if (pathname === '/api/relatorios/fluxo' && req.method === 'GET') {
    const de = query.de || hojeLocal();
    const ate = query.ate || hojeLocal();

    const dias = [];
    const inicio = new Date(de + 'T00:00:00');
    const fim = new Date(ate + 'T00:00:00');

    for (let d = new Date(inicio); d <= fim; d.setDate(d.getDate() + 1)) {
      const diaIso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

      const vendas = db.prepare(`
        SELECT COALESCE(SUM(total), 0) as total
        FROM vendas
        WHERE status = 'Concluida' AND date(criado_em, 'localtime') = date(?)
      `).get(diaIso).total;

      const movs = db.prepare(`
        SELECT tipo, COALESCE(SUM(valor), 0) as total
        FROM movimentacoes_caixa
        WHERE date(criado_em, 'localtime') = date(?)
        GROUP BY tipo
      `).all(diaIso);

      const M = t => (movs.find(m => m.tipo === t)?.total || 0);
      const entradas = M('Entrada');
      const saidas = M('Saida');
      const sangrias = M('Sangria');
      const suprimentos = M('Suprimento');
      const saldo = vendas + entradas - saidas;

      dias.push({
        dia: diaIso,
        vendas,
        entradas,
        saidas,
        sangrias,
        suprimentos,
        saldo,
      });
    }

    return json(dias);
  }

  if (pathname === '/api/relatorios/produtos' && req.method === 'GET') {
    const de = query.de || hojeLocal();
    const ate = query.ate || hojeLocal();

    const vendidos = db.prepare(`
      SELECT vi.produto_id, SUM(vi.quantidade) as qtd, SUM(vi.subtotal) as receita
      FROM venda_itens vi
      JOIN vendas v ON v.id = vi.venda_id
      WHERE v.status = 'Concluida' AND date(v.criado_em, 'localtime') >= date(?) AND date(v.criado_em, 'localtime') <= date(?)
      GROUP BY vi.produto_id
    `).all(de, ate);

    const prods = db.prepare('SELECT * FROM produtos WHERE ativo = 1').all();

    const resultado = prods.map(p => {
      const v = vendidos.find(x => x.produto_id === p.id);
      return {
        id: p.id,
        nome: p.nome,
        codigoBarras: p.codigo_barras,
        vendidos: v?.qtd || 0,
        receita: v?.receita || 0,
        estoque: p.estoque,
        estoqueMinimo: p.estoque_minimo,
        imagem: p.imagem || null,
      };
    }).sort((a, b) => b.receita - a.receita);

    return json(resultado);
  }

  // Rota não encontrada
  return erro('Rota da API não encontrada.', 404);
}

module.exports = { handleRoutes };
