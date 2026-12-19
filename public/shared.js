(function (global) {
  'use strict';

  function pad2(n) {
    return String(Math.floor(Math.max(0, n))).padStart(2, '0');
  }

  function formatRemaining(ms) {
    const safeMs = Math.max(0, Number(ms) || 0);
    const totalSeconds = safeMs > 0 ? Math.ceil(safeMs / 1000) : 0;
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    if (hours > 0) {
      return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`;
    }
    return `${pad2(minutes)}:${pad2(seconds)}`;
  }

  function computeRemainingMs(state, clockOffsetMs) {
    if (!state) return 0;
    if (state.status === 'running' && typeof state.endAt === 'number') {
      const serverNow = Date.now() + (clockOffsetMs || 0);
      return Math.max(0, state.endAt - serverNow);
    }
    return Math.max(0, Number(state.remainingMs) || 0);
  }

  function applyOverlayStyle(containerEl, labelEl, timeEl, style, scale) {
    if (!style) return;
    const ratio = typeof scale === 'number' && scale > 0 ? scale : 1;
    const fontSize = Math.max(12, Math.round((Number(style.fontSize) || 96) * ratio));
    const labelSize = Math.max(11, Math.round(fontSize * 0.28));
    const align = style.align || 'center';
    const color = style.color || '#FFFFFF';
    const labelText = typeof style.label === 'string' ? style.label.trim() : '';

    if (containerEl) {
      containerEl.style.textAlign = align;
      if (align === 'left') {
        containerEl.style.alignItems = 'flex-start';
      } else if (align === 'right') {
        containerEl.style.alignItems = 'flex-end';
      } else {
        containerEl.style.alignItems = 'center';
      }
    }

    if (labelEl) {
      labelEl.textContent = labelText;
      labelEl.style.display = labelText ? 'block' : 'none';
      labelEl.style.fontSize = `${labelSize}px`;
      labelEl.style.color = color;
    }

    if (timeEl) {
      timeEl.style.fontSize = `${fontSize}px`;
      timeEl.style.color = color;
    }
  }

  function createTimerClient({ onState, onStatus }) {
    let ws = null;
    let reconnectDelay = 500;
    let reconnectTimer = null;
    let currentState = null;
    let clockOffsetMs = 0;
    let closedByUser = false;

    function notifyStatus(status) {
      if (typeof onStatus === 'function') {
        onStatus(status);
      }
    }

    function connect() {
      if (closedByUser) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;

      notifyStatus('connecting');
      try {
        ws = new WebSocket(wsUrl);
      } catch {
        scheduleReconnect();
        return;
      }

      ws.addEventListener('open', () => {
        reconnectDelay = 500;
        notifyStatus('connected');
      });

      ws.addEventListener('message', (event) => {
        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }
        if (msg && msg.type === 'state' && msg.state) {
          currentState = msg.state;
          if (typeof msg.state.serverTime === 'number') {
            clockOffsetMs = msg.state.serverTime - Date.now();
          }
          if (typeof onState === 'function') {
            onState(currentState, clockOffsetMs, msg.clients);
          }
        }
      });

      ws.addEventListener('close', () => {
        notifyStatus('disconnected');
        scheduleReconnect();
      });

      ws.addEventListener('error', () => {
        try {
          ws.close();
        } catch {
          // ignore
        }
      });
    }

    function scheduleReconnect() {
      if (closedByUser || reconnectTimer) return;
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        reconnectDelay = Math.min(3000, Math.round(reconnectDelay * 1.5));
        connect();
      }, reconnectDelay);
    }

    function send(payload) {
      if (!ws || ws.readyState !== WebSocket.OPEN) return false;
      ws.send(JSON.stringify(payload));
      return true;
    }

    function destroy() {
      closedByUser = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws) ws.close();
    }

    connect();

    return {
      send,
      destroy,
      getState: () => currentState,
      getClockOffsetMs: () => clockOffsetMs,
    };
  }

  global.TimerShared = {
    formatRemaining,
    computeRemainingMs,
    applyOverlayStyle,
    createTimerClient,
  };
})(window);
