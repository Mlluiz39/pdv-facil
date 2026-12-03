// server/index.js - Servidor HTTP principal Node.js para API REST e SPA React
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const url = require('node:url');
const { initDb, closeDb } = require('./db');
const { iniciarBackupsAutomaticos } = require('./backup');
const { handleRoutes } = require('./routes');

const DEFAULT_PORT = parseInt(process.env.PORT || '3000', 10);
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

// Mime types comuns
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function createRequestHandler() {
  return (req, res) => {
    const parsedUrl = url.parse(req.url, true);
    const pathname = parsedUrl.pathname;

    // Roteamento de API
    if (pathname.startsWith('/api/') || pathname === '/api') {
      let bodyData = '';
      req.on('data', chunk => {
        bodyData += chunk;
        // Prevenção contra payloads gigantescos
        if (bodyData.length > 5 * 1024 * 1024) {
          req.destroy();
        }
      });

      req.on('end', () => {
        let body = null;
        if (bodyData) {
          try {
            body = JSON.parse(bodyData);
          } catch {
            body = {};
          }
        }
        try {
          handleRoutes(req, res, pathname, parsedUrl.query, body);
        } catch (err) {
          console.error('Erro na rota de API:', err);
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ erro: 'Erro interno no servidor: ' + err.message }));
        }
      });
      return;
    }

    // Arquivos estáticos do frontend React (SPA)
    let safePath = path.normalize(pathname).replace(/^(\.\.[\/\\])+/, '');
    if (safePath === '/' || safePath === '\\') {
      safePath = '/index.html';
    }

    let filePath = path.join(PUBLIC_DIR, safePath);

    // Se o arquivo não existir fisicamente, faz fallback para index.html (SPA client routing)
    fs.stat(filePath, (err, stats) => {
      if (err || !stats.isFile()) {
        filePath = path.join(PUBLIC_DIR, 'index.html');
      }

      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';

      fs.readFile(filePath, (readErr, content) => {
        if (readErr) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('404 - Arquivo não encontrado');
          return;
        }
        res.writeHead(200, {
          'Content-Type': contentType,
          // App local: nada de cache antigo no navegador do cliente.
          'Cache-Control': 'no-store, no-cache, must-revalidate',
          Pragma: 'no-cache',
          Expires: '0',
        });
        res.end(content);
      });
    });
  };
}

function startServer({ port = DEFAULT_PORT, host = '0.0.0.0', quiet = false } = {}) {
  // Inicializa banco de dados SQLite e seed inicial
  initDb();

  // Cópias de segurança automáticas (a cada 6 horas, mantendo as 30 mais recentes)
  iniciarBackupsAutomaticos();

  const server = http.createServer(createRequestHandler());

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.removeListener('error', reject);
      const address = server.address();
      const boundPort = typeof address === 'object' && address ? address.port : port;
      if (!quiet) {
        console.log(`\n======================================================`);
        console.log(`  🚀 PDV Node.js + React + SQLite rodando com sucesso!`);
        console.log(`  Local:   http://localhost:${boundPort}`);
        console.log(`  Fuso:    ${Intl.DateTimeFormat().resolvedOptions().timeZone} (${new Date().toLocaleString('pt-BR')})`);
        console.log(`  Offline: 100% autônomo (sem dependência de nuvem)`);
        console.log(`  Admin:   admin@pdv.local / admin123`);
        console.log(`======================================================\n`);
      }
      resolve({
        server,
        port: boundPort,
        close: () =>
          new Promise(done => {
            server.close(() => {
              try {
                closeDb();
              } catch {
                /* fecha melhor esforço */
              }
              done();
            });
          }),
      });
    });
  });
}

if (require.main === module) {
  startServer().catch(err => {
    console.error('Erro ao iniciar servidor:', err);
    process.exit(1);
  });
}

module.exports = { startServer, closeDb };
