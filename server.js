'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { SimpleWSServer } = require('./lib/ws');
const { TimerStore } = require('./lib/timerStore');

const PUBLIC_DIR = path.join(__dirname, 'public');
const DEFAULT_STATE_FILE = path.join(__dirname, 'data', 'state.json');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const ROUTES = {
  '/': 'index.html',
  '/index.html': 'index.html',
  '/settings': 'index.html',
  '/control': 'index.html',
  '/overlay': 'overlay.html',
  '/overlay.html': 'overlay.html',
  '/shared.js': 'shared.js',
  '/styles.css': 'styles.css',
};

function serveFile(res, filename) {
  const filePath = path.join(PUBLIC_DIR, filename);
  const ext = path.extname(filename).toLowerCase();
  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    res.end(content);
  });
}

function createTimerServer({
  port = Number(process.env.PORT) || 3456,
  host = process.env.HOST || '127.0.0.1',
  stateFilePath = DEFAULT_STATE_FILE,
} = {}) {
  const store = new TimerStore(stateFilePath);

  const server = http.createServer((req, res) => {
    const reqPath = (req.url || '/').split('?')[0];

    if (req.method === 'GET' && reqPath === '/api/state') {
      const { snapshot } = store.syncClock();
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(JSON.stringify(snapshot));
      return;
    }

    if (req.method === 'GET' && reqPath === '/health') {
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    if (req.method === 'GET' && ROUTES[reqPath]) {
      serveFile(res, ROUTES[reqPath]);
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
  });

  const wss = new SimpleWSServer(server, { path: '/ws' });

  function broadcastState(snapshot) {
    wss.broadcast({
      type: 'state',
      state: snapshot,
      clients: wss.clients.size,
    });
  }

  wss.on('connection', (client) => {
    const { snapshot } = store.syncClock();
    client.send({
      type: 'state',
      state: snapshot,
      clients: wss.clients.size,
    });

    client.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw);
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== 'string') return;

      let nextSnapshot = null;
      switch (msg.type) {
        case 'sync':
          nextSnapshot = store.syncClock().snapshot;
          client.send({
            type: 'state',
            state: nextSnapshot,
            clients: wss.clients.size,
          });
          return;
        case 'start':
          nextSnapshot = store.start();
          break;
        case 'pause':
          nextSnapshot = store.pause();
          break;
        case 'reset':
          nextSnapshot = store.reset();
          break;
        case 'setDuration':
          nextSnapshot = store.setDuration(msg.durationMs, {
            autoStart: Boolean(msg.autoStart),
          });
          break;
        case 'addTime':
          nextSnapshot = store.addTime(msg.deltaMs);
          break;
        case 'updateStyle':
          nextSnapshot = store.updateStyle(msg.style);
          break;
        default:
          return;
      }

      if (nextSnapshot) {
        broadcastState(nextSnapshot);
      }
    });
  });

  // Periodic server-side completion check so finished state persists & broadcasts
  const tickTimer = setInterval(() => {
    const { changed, snapshot } = store.syncClock();
    if (changed) {
      broadcastState(snapshot);
    }
  }, 250);
  tickTimer.unref();

  function start() {
    return new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, host, () => {
        server.off('error', reject);
        const addr = server.address();
        resolve({
          port: addr.port,
          host: addr.address,
        });
      });
    });
  }

  function close() {
    clearInterval(tickTimer);
    wss.close();
    return new Promise((resolve) => {
      server.close(() => resolve());
    });
  }

  return { server, wss, store, start, close };
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3456;
  const host = process.env.HOST || '127.0.0.1';
  const instance = createTimerServer({ port, host });

  instance
    .start()
    .then(({ port: boundPort }) => {
      const displayHost = host === '0.0.0.0' || host === '127.0.0.1' ? 'localhost' : host;
      console.log('');
      console.log('======================================================');
      console.log('  OBS 라이브 커머스 카운트다운 타이머 서버 실행 중');
      console.log('======================================================');
      console.log(`  설정 페이지   : http://${displayHost}:${boundPort}/`);
      console.log(`  OBS 오버레이  : http://${displayHost}:${boundPort}/overlay`);
      console.log(`  WebSocket     : ws://${displayHost}:${boundPort}/ws`);
      console.log('======================================================');
      console.log('  종료하려면 Ctrl + C 를 누르세요.');
      console.log('');
    })
    .catch((err) => {
      console.error('서버 시작 실패:', err.message);
      process.exit(1);
    });

  const shutdown = () => {
    instance.close().then(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

module.exports = { createTimerServer };
