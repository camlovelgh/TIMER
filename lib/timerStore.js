'use strict';

const fs = require('fs');
const path = require('path');

const MAX_DURATION_MS = 24 * 60 * 60 * 1000; // 24 hours max
const VALID_ALIGNS = new Set(['left', 'center', 'right']);
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function createDefaultState(now = Date.now()) {
  return {
    status: 'idle', // 'idle' | 'running' | 'paused' | 'finished'
    initialDurationMs: 5 * 60 * 1000,
    remainingMs: 5 * 60 * 1000,
    endAt: null,
    style: {
      label: '타임특가 종료까지',
      fontSize: 96,
      color: '#FFFFFF',
      align: 'center',
    },
    updatedAt: now,
  };
}

function clampDuration(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(MAX_DURATION_MS, Math.round(n)));
}

function sanitizeStyle(input, current) {
  const next = { ...current };
  if (typeof input.label === 'string') {
    next.label = input.label.slice(0, 80);
  }
  if (input.fontSize !== undefined) {
    const size = Number(input.fontSize);
    if (Number.isFinite(size)) {
      next.fontSize = Math.max(24, Math.min(220, Math.round(size)));
    }
  }
  if (typeof input.color === 'string' && HEX_COLOR_RE.test(input.color.trim())) {
    next.color = input.color.trim().toUpperCase();
  }
  if (typeof input.align === 'string' && VALID_ALIGNS.has(input.align)) {
    next.align = input.align;
  }
  return next;
}

class TimerStore {
  constructor(stateFilePath) {
    this.stateFilePath = stateFilePath;
    this.state = createDefaultState();
    this._load();
  }

  _load() {
    if (!this.stateFilePath) return;
    try {
      if (!fs.existsSync(this.stateFilePath)) return;
      const raw = fs.readFileSync(this.stateFilePath, 'utf8');
      const parsed = JSON.parse(raw);
      const base = createDefaultState();

      const status = ['idle', 'running', 'paused', 'finished'].includes(parsed.status)
        ? parsed.status
        : 'idle';
      const initialDurationMs = clampDuration(
        parsed.initialDurationMs ?? base.initialDurationMs
      );
      let remainingMs = clampDuration(parsed.remainingMs ?? initialDurationMs);
      let endAt = typeof parsed.endAt === 'number' && Number.isFinite(parsed.endAt)
        ? parsed.endAt
        : null;

      let normalizedStatus = status;
      const now = Date.now();

      if (status === 'running') {
        if (endAt !== null) {
          remainingMs = Math.max(0, endAt - now);
          if (remainingMs === 0) {
            normalizedStatus = 'finished';
            endAt = null;
          }
        } else {
          // Fallback if endAt was missing
          endAt = now + remainingMs;
          if (remainingMs === 0) {
            normalizedStatus = 'finished';
            endAt = null;
          }
        }
      } else {
        endAt = null;
      }

      this.state = {
        status: normalizedStatus,
        initialDurationMs,
        remainingMs,
        endAt,
        style: sanitizeStyle(parsed.style || {}, base.style),
        updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : now,
      };
    } catch {
      // If state file is corrupted or unreadable, start with clean default state
      this.state = createDefaultState();
    }
  }

  _persist() {
    if (!this.stateFilePath) return;
    try {
      const dir = path.dirname(this.stateFilePath);
      fs.mkdirSync(dir, { recursive: true });
      const tmpPath = `${this.stateFilePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(this.state, null, 2), 'utf8');
      fs.renameSync(tmpPath, this.stateFilePath);
    } catch (err) {
      console.error('[TimerStore] Failed to persist state:', err.message);
    }
  }

  /**
   * Computes up-to-date snapshot. Returns { changed, snapshot }.
   */
  syncClock(now = Date.now()) {
    let changed = false;
    if (this.state.status === 'running' && this.state.endAt !== null) {
      const remaining = Math.max(0, this.state.endAt - now);
      if (remaining === 0) {
        this.state.status = 'finished';
        this.state.remainingMs = 0;
        this.state.endAt = null;
        this.state.updatedAt = now;
        this._persist();
        changed = true;
      }
    }
    return { changed, snapshot: this.getSnapshot(now) };
  }

  getSnapshot(now = Date.now()) {
    let remainingMs = this.state.remainingMs;
    if (this.state.status === 'running' && this.state.endAt !== null) {
      remainingMs = Math.max(0, this.state.endAt - now);
    }
    return {
      status: this.state.status,
      initialDurationMs: this.state.initialDurationMs,
      remainingMs,
      endAt: this.state.endAt,
      style: { ...this.state.style },
      updatedAt: this.state.updatedAt,
      serverTime: now,
    };
  }

  setDuration(durationMs, { autoStart = false } = {}) {
    const now = Date.now();
    const clamped = clampDuration(durationMs);
    this.state.initialDurationMs = clamped;
    this.state.remainingMs = clamped;

    if (autoStart && clamped > 0) {
      this.state.status = 'running';
      this.state.endAt = now + clamped;
    } else {
      this.state.status = clamped === 0 ? 'finished' : 'idle';
      this.state.endAt = null;
    }

    this.state.updatedAt = now;
    this._persist();
    return this.getSnapshot(now);
  }

  start() {
    const now = Date.now();
    this.syncClock(now);

    if (this.state.status === 'running') {
      return this.getSnapshot(now);
    }

    // If finished or 0, restart from initialDurationMs if available
    if (this.state.remainingMs <= 0) {
      if (this.state.initialDurationMs > 0) {
        this.state.remainingMs = this.state.initialDurationMs;
      } else {
        return this.getSnapshot(now);
      }
    }

    this.state.status = 'running';
    this.state.endAt = now + this.state.remainingMs;
    this.state.updatedAt = now;
    this._persist();
    return this.getSnapshot(now);
  }

  pause() {
    const now = Date.now();
    if (this.state.status !== 'running') {
      return this.getSnapshot(now);
    }
    const remaining = Math.max(0, (this.state.endAt ?? now) - now);
    this.state.remainingMs = remaining;
    this.state.endAt = null;
    this.state.status = remaining === 0 ? 'finished' : 'paused';
    this.state.updatedAt = now;
    this._persist();
    return this.getSnapshot(now);
  }

  reset() {
    const now = Date.now();
    this.state.remainingMs = this.state.initialDurationMs;
    this.state.endAt = null;
    this.state.status = this.state.initialDurationMs === 0 ? 'finished' : 'idle';
    this.state.updatedAt = now;
    this._persist();
    return this.getSnapshot(now);
  }

  addTime(deltaMs) {
    const now = Date.now();
    this.syncClock(now);
    const delta = Number(deltaMs);
    if (!Number.isFinite(delta) || delta === 0) {
      return this.getSnapshot(now);
    }

    if (this.state.status === 'running' && this.state.endAt !== null) {
      const currentRemaining = Math.max(0, this.state.endAt - now);
      const nextRemaining = clampDuration(currentRemaining + delta);
      this.state.remainingMs = nextRemaining;
      if (nextRemaining === 0) {
        this.state.status = 'finished';
        this.state.endAt = null;
      } else {
        this.state.endAt = now + nextRemaining;
      }
    } else {
      const nextRemaining = clampDuration(this.state.remainingMs + delta);
      this.state.remainingMs = nextRemaining;
      this.state.endAt = null;
      if (nextRemaining === 0) {
        this.state.status = 'finished';
      } else if (this.state.status === 'finished') {
        this.state.status = 'paused';
      }
      // If timer hasn't started yet (idle), also keep initialDurationMs in sync
      if (this.state.status === 'idle') {
        this.state.initialDurationMs = nextRemaining;
      }
    }

    this.state.updatedAt = now;
    this._persist();
    return this.getSnapshot(now);
  }

  updateStyle(partialStyle) {
    const now = Date.now();
    this.syncClock(now);
    if (partialStyle && typeof partialStyle === 'object') {
      this.state.style = sanitizeStyle(partialStyle, this.state.style);
      this.state.updatedAt = now;
      this._persist();
    }
    return this.getSnapshot(now);
  }
}

module.exports = { TimerStore, createDefaultState };
