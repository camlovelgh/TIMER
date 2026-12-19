'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createTimerServer } = require('../server');

function makeTempStateFile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'obs-timer-test-'));
  return {
    dir,
    file: path.join(dir, 'state.json'),
  };
}

function connectWS(port) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    const queue = [];
    const waiters = [];

    ws.addEventListener('message', (evt) => {
      const data = JSON.parse(evt.data);
      if (waiters.length > 0) {
        const next = waiters.shift();
        next(data);
      } else {
        queue.push(data);
      }
    });

    ws.addEventListener('open', () => {
      resolve({
        ws,
        send(obj) {
          ws.send(JSON.stringify(obj));
        },
        nextMessage(timeoutMs = 2000) {
          if (queue.length > 0) {
            return Promise.resolve(queue.shift());
          }
          return new Promise((res, rej) => {
            const timer = setTimeout(() => {
              rej(new Error('Timed out waiting for WS message'));
            }, timeoutMs);
            waiters.push((msg) => {
              clearTimeout(timer);
              res(msg);
            });
          });
        },
        close() {
          ws.close();
        },
      });
    });

    ws.addEventListener('error', (err) => reject(err));
  });
}

test('HTTP routes serve settings page, transparent overlay, assets, and state API', async () => {
  const tmp = makeTempStateFile();
  const srv = createTimerServer({ port: 0, stateFilePath: tmp.file });
  const { port } = await srv.start();

  try {
    const base = `http://127.0.0.1:${port}`;

    const indexRes = await fetch(`${base}/`);
    assert.equal(indexRes.status, 200);
    const indexHtml = await indexRes.text();
    assert.match(indexHtml, /OBS 라이브 커머스 타이머/);

    const overlayRes = await fetch(`${base}/overlay`);
    assert.equal(overlayRes.status, 200);
    const overlayHtml = await overlayRes.text();
    assert.match(overlayHtml, /background:\s*transparent/i);

    const sharedRes = await fetch(`${base}/shared.js`);
    assert.equal(sharedRes.status, 200);

    const cssRes = await fetch(`${base}/styles.css`);
    assert.equal(cssRes.status, 200);

    const apiRes = await fetch(`${base}/api/state`);
    assert.equal(apiRes.status, 200);
    const apiJson = await apiRes.json();
    assert.equal(apiJson.status, 'idle');
    assert.equal(apiJson.remainingMs, 5 * 60 * 1000);
  } finally {
    await srv.close();
    fs.rmSync(tmp.dir, { recursive: true, force: true });
  }
});

test('WebSocket syncs timer controls, +1m/+5m, and style updates in real time', async () => {
  const tmp = makeTempStateFile();
  const srv = createTimerServer({ port: 0, stateFilePath: tmp.file });
  const { port } = await srv.start();

  let control;
  let overlay;
  try {
    control = await connectWS(port);
    overlay = await connectWS(port);

    // Initial state snapshot on connect
    const initCtrl = await control.nextMessage();
    const initOverlay = await overlay.nextMessage();
    assert.equal(initCtrl.type, 'state');
    assert.equal(initOverlay.state.remainingMs, 5 * 60 * 1000);

    // Set preset 10 minutes
    control.send({ type: 'setDuration', durationMs: 10 * 60 * 1000 });
    await control.nextMessage();
    const afterPreset = await overlay.nextMessage();
    assert.equal(afterPreset.state.remainingMs, 10 * 60 * 1000);
    assert.equal(afterPreset.state.status, 'idle');

    // Start timer
    control.send({ type: 'start' });
    await control.nextMessage();
    const afterStart = await overlay.nextMessage();
    assert.equal(afterStart.state.status, 'running');
    assert.ok(typeof afterStart.state.endAt === 'number');

    // Add +1 min while running
    control.send({ type: 'addTime', deltaMs: 60 * 1000 });
    await control.nextMessage();
    const afterAdd1m = await overlay.nextMessage();
    assert.equal(afterAdd1m.state.status, 'running');
    assert.ok(afterAdd1m.state.remainingMs > 10.5 * 60 * 1000);

    // Pause timer
    control.send({ type: 'pause' });
    await control.nextMessage();
    const afterPause = await overlay.nextMessage();
    assert.equal(afterPause.state.status, 'paused');
    assert.equal(afterPause.state.endAt, null);

    // Add +5 min while paused
    const beforeAdd5 = afterPause.state.remainingMs;
    control.send({ type: 'addTime', deltaMs: 5 * 60 * 1000 });
    await control.nextMessage();
    const afterAdd5m = await overlay.nextMessage();
    assert.equal(afterAdd5m.state.remainingMs, beforeAdd5 + 5 * 60 * 1000);

    // Update style
    control.send({
      type: 'updateStyle',
      style: {
        label: '선착순 마감 임박!',
        fontSize: 120,
        color: '#FFE14D',
        align: 'left',
      },
    });
    await control.nextMessage();
    const afterStyle = await overlay.nextMessage();
    assert.deepEqual(afterStyle.state.style, {
      label: '선착순 마감 임박!',
      fontSize: 120,
      color: '#FFE14D',
      align: 'left',
    });

    // Reset restores initialDurationMs (10m) and keeps style
    control.send({ type: 'reset' });
    await control.nextMessage();
    const afterReset = await overlay.nextMessage();
    assert.equal(afterReset.state.status, 'idle');
    assert.equal(afterReset.state.remainingMs, 10 * 60 * 1000);
    assert.equal(afterReset.state.style.label, '선착순 마감 임박!');
  } finally {
    if (control) control.close();
    if (overlay) overlay.close();
    await srv.close();
    fs.rmSync(tmp.dir, { recursive: true, force: true });
  }
});

test('Server restart preserves running countdown and style state for reconnecting OBS overlay', async () => {
  const tmp = makeTempStateFile();

  // First server instance
  let srv1 = createTimerServer({ port: 0, stateFilePath: tmp.file });
  let bound = await srv1.start();

  const control = await connectWS(bound.port);
  await control.nextMessage();

  control.send({ type: 'setDuration', durationMs: 3 * 60 * 1000 });
  await control.nextMessage();

  control.send({
    type: 'updateStyle',
    style: { label: '라이브 특가', fontSize: 110, color: '#34D399', align: 'right' },
  });
  await control.nextMessage();

  control.send({ type: 'start' });
  const started = await control.nextMessage();
  assert.equal(started.state.status, 'running');
  const originalEndAt = started.state.endAt;

  control.close();
  await srv1.close();

  // Simulate brief downtime during server restart
  await new Promise((r) => setTimeout(r, 150));

  // Second server instance loading same persisted state file
  const srv2 = createTimerServer({ port: 0, stateFilePath: tmp.file });
  const bound2 = await srv2.start();

  let reconnectedOverlay;
  try {
    reconnectedOverlay = await connectWS(bound2.port);
    const snapshot = await reconnectedOverlay.nextMessage();

    assert.equal(snapshot.state.status, 'running');
    assert.equal(snapshot.state.endAt, originalEndAt);
    assert.ok(snapshot.state.remainingMs < 3 * 60 * 1000);
    assert.ok(snapshot.state.remainingMs > 2.9 * 60 * 1000);
    assert.deepEqual(snapshot.state.style, {
      label: '라이브 특가',
      fontSize: 110,
      color: '#34D399',
      align: 'right',
    });
  } finally {
    if (reconnectedOverlay) reconnectedOverlay.close();
    await srv2.close();
    fs.rmSync(tmp.dir, { recursive: true, force: true });
  }
});
