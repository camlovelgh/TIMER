'use strict';

const crypto = require('crypto');
const EventEmitter = require('events');

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const OPCODE_CONT = 0x0;
const OPCODE_TEXT = 0x1;
const OPCODE_CLOSE = 0x8;
const OPCODE_PING = 0x9;
const OPCODE_PONG = 0xA;
const MAX_PAYLOAD_BYTES = 1024 * 1024; // 1MB safety limit

function encodeFrame(opcode, payloadBuffer) {
  const payload = Buffer.isBuffer(payloadBuffer)
    ? payloadBuffer
    : Buffer.from(String(payloadBuffer || ''), 'utf8');
  const len = payload.length;

  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }

  return Buffer.concat([header, payload]);
}

class WSClient extends EventEmitter {
  constructor(socket, req) {
    super();
    this.socket = socket;
    this.req = req;
    this.readyState = 'OPEN';
    this.isAlive = true;
    this._buffer = Buffer.alloc(0);
    this._fragments = [];
    this._fragmentOpcode = null;

    socket.on('data', (chunk) => this._onData(chunk));
    socket.on('close', () => this._cleanup());
    socket.on('error', () => this._cleanup());
  }

  send(data) {
    if (this.readyState !== 'OPEN' || this.socket.destroyed) return false;
    const text = typeof data === 'string' ? data : JSON.stringify(data);
    try {
      this.socket.write(encodeFrame(OPCODE_TEXT, Buffer.from(text, 'utf8')));
      return true;
    } catch {
      this._cleanup();
      return false;
    }
  }

  ping() {
    if (this.readyState !== 'OPEN' || this.socket.destroyed) return;
    try {
      this.socket.write(encodeFrame(OPCODE_PING, Buffer.alloc(0)));
    } catch {
      this._cleanup();
    }
  }

  close(code = 1000) {
    if (this.readyState === 'CLOSED') return;
    this.readyState = 'CLOSED';
    if (!this.socket.destroyed) {
      const payload = Buffer.alloc(2);
      payload.writeUInt16BE(code, 0);
      try {
        this.socket.write(encodeFrame(OPCODE_CLOSE, payload));
      } catch {
        // ignore write errors during close
      }
      this.socket.end();
    }
    this.emit('close');
  }

  _cleanup() {
    if (this.readyState === 'CLOSED') return;
    this.readyState = 'CLOSED';
    this.emit('close');
  }

  _onData(chunk) {
    this._buffer = Buffer.concat([this._buffer, chunk]);

    while (this._buffer.length >= 2) {
      const firstByte = this._buffer[0];
      const secondByte = this._buffer[1];

      const fin = (firstByte & 0x80) !== 0;
      const opcode = firstByte & 0x0f;
      const masked = (secondByte & 0x80) !== 0;
      let payloadLen = secondByte & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (this._buffer.length < 4) return;
        payloadLen = this._buffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (this._buffer.length < 10) return;
        const bigLen = this._buffer.readBigUInt64BE(2);
        if (bigLen > BigInt(MAX_PAYLOAD_BYTES)) {
          this.close(1009);
          return;
        }
        payloadLen = Number(bigLen);
        offset = 10;
      }

      if (payloadLen > MAX_PAYLOAD_BYTES) {
        this.close(1009);
        return;
      }

      const maskLen = masked ? 4 : 0;
      const frameLen = offset + maskLen + payloadLen;
      if (this._buffer.length < frameLen) return;

      let payload = this._buffer.subarray(offset + maskLen, frameLen);
      if (masked) {
        const maskKey = this._buffer.subarray(offset, offset + 4);
        const unmasked = Buffer.alloc(payloadLen);
        for (let i = 0; i < payloadLen; i++) {
          unmasked[i] = payload[i] ^ maskKey[i & 3];
        }
        payload = unmasked;
      }

      this._buffer = this._buffer.subarray(frameLen);
      this._handleFrame(fin, opcode, payload);
    }
  }

  _handleFrame(fin, opcode, payload) {
    this.isAlive = true;

    if (opcode === OPCODE_PING) {
      if (this.readyState === 'OPEN' && !this.socket.destroyed) {
        this.socket.write(encodeFrame(OPCODE_PONG, payload));
      }
      return;
    }

    if (opcode === OPCODE_PONG) {
      return;
    }

    if (opcode === OPCODE_CLOSE) {
      this.close(1000);
      return;
    }

    if (opcode === OPCODE_TEXT) {
      if (fin) {
        this.emit('message', payload.toString('utf8'));
      } else {
        this._fragmentOpcode = OPCODE_TEXT;
        this._fragments = [payload];
      }
      return;
    }

    if (opcode === OPCODE_CONT && this._fragmentOpcode === OPCODE_TEXT) {
      this._fragments.push(payload);
      if (fin) {
        const full = Buffer.concat(this._fragments).toString('utf8');
        this._fragments = [];
        this._fragmentOpcode = null;
        this.emit('message', full);
      }
    }
  }
}

class SimpleWSServer extends EventEmitter {
  constructor(httpServer, { path = '/ws', heartbeatMs = 25000 } = {}) {
    super();
    this.path = path;
    this.clients = new Set();

    httpServer.on('upgrade', (req, socket, head) => {
      const urlPath = (req.url || '/').split('?')[0];
      if (urlPath !== this.path) {
        socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
        socket.destroy();
        return;
      }

      const key = req.headers['sec-websocket-key'];
      const upgrade = (req.headers['upgrade'] || '').toLowerCase();
      if (!key || upgrade !== 'websocket') {
        socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
        socket.destroy();
        return;
      }

      const acceptKey = crypto
        .createHash('sha1')
        .update(key + WS_GUID)
        .digest('base64');

      const headers = [
        'HTTP/1.1 101 Switching Protocols',
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Accept: ${acceptKey}`,
        '\r\n',
      ];
      socket.write(headers.join('\r\n'));

      const client = new WSClient(socket, req);
      this.clients.add(client);

      client.on('close', () => {
        this.clients.delete(client);
      });

      this.emit('connection', client, req);

      if (head && head.length > 0) {
        client._onData(head);
      }
    });

    this._heartbeatTimer = setInterval(() => {
      for (const client of this.clients) {
        if (!client.isAlive) {
          client.socket.destroy();
          this.clients.delete(client);
          continue;
        }
        client.isAlive = false;
        client.ping();
      }
    }, heartbeatMs);
    this._heartbeatTimer.unref();
  }

  broadcast(data) {
    const text = typeof data === 'string' ? data : JSON.stringify(data);
    for (const client of this.clients) {
      client.send(text);
    }
  }

  close() {
    clearInterval(this._heartbeatTimer);
    for (const client of this.clients) {
      client.close(1001);
    }
    this.clients.clear();
  }
}

module.exports = { SimpleWSServer };
