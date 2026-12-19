'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const readline = require('readline');
const { spawn } = require('child_process');
const { createTimerServer, isSeaRuntime } = require('./server');

const APP_ID = 'obs-live-commerce-timer';
const DEFAULT_PORT = 3456;
const MAX_FALLBACK_OFFSETS = 20;

function hasFlag(flag) {
  return process.argv.includes(flag);
}

function shouldOpenBrowser() {
  if (hasFlag('--no-open')) return false;
  if (process.env.NO_OPEN === '1' || process.env.NO_OPEN === 'true') return false;
  return true;
}

function ensureDirWritable(dirPath) {
  try {
    fs.mkdirSync(dirPath, { recursive: true });
    const probe = path.join(dirPath, `.write-probe-${process.pid}-${Date.now()}`);
    fs.writeFileSync(probe, 'ok', 'utf8');
    fs.unlinkSync(probe);
    return true;
  } catch {
    return false;
  }
}

function resolveWritableStateFilePath() {
  if (process.env.TIMER_DATA_DIR) {
    const customDir = path.resolve(process.env.TIMER_DATA_DIR);
    if (ensureDirWritable(customDir)) {
      return path.join(customDir, 'state.json');
    }
  }

  const baseDir = isSeaRuntime() ? path.dirname(process.execPath) : __dirname;
  const portableDataDir = path.join(baseDir, 'data');
  if (ensureDirWritable(portableDataDir)) {
    return path.join(portableDataDir, 'state.json');
  }

  const localAppData =
    process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const fallbackDir = path.join(localAppData, 'LiveCommerceTimer');
  ensureDirWritable(fallbackDir);
  return path.join(fallbackDir, 'state.json');
}

function probeExistingTimerServer(host, port) {
  return new Promise((resolve) => {
    const req = http.get(
      {
        host: host === '0.0.0.0' ? '127.0.0.1' : host,
        port,
        path: '/health',
        timeout: 1500,
      },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(body);
            resolve(Boolean(parsed && parsed.ok && parsed.app === APP_ID));
          } catch {
            resolve(false);
          }
        });
      }
    );

    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
    req.on('error', () => resolve(false));
  });
}

function openBrowser(url) {
  if (!shouldOpenBrowser()) return;

  try {
    let child;
    if (process.platform === 'win32') {
      child = spawn('cmd.exe', ['/c', 'start', '', url], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      });
    } else if (process.platform === 'darwin') {
      child = spawn('open', [url], { detached: true, stdio: 'ignore' });
    } else {
      child = spawn('xdg-open', [url], { detached: true, stdio: 'ignore' });
    }
    if (child) {
      child.on('error', () => {});
      child.unref();
    }
  } catch {
    // Ignore browser launch errors; URL is printed in console
  }
}

async function waitBeforeExit(ms) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  if (process.platform === 'win32' && process.stdout.isTTY) {
    process.stdout.write('\x1b]0;OBS 라이브 커머스 타이머\x07');
  }

  const preferredPort = Number(process.env.PORT) || DEFAULT_PORT;
  const host = process.env.HOST || '127.0.0.1';
  const displayHost = host === '0.0.0.0' || host === '127.0.0.1' ? 'localhost' : host;
  const stateFilePath = resolveWritableStateFilePath();

  let activeInstance = null;
  let boundPort = null;
  let usedFallbackPort = false;
  let shuttingDown = false;

  const shutdown = async (reason) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log('');
    console.log(`[종료] 타이머 서버를 정리하는 중입니다... (${reason})`);

    const forceTimer = setTimeout(() => {
      process.exit(0);
    }, 3000);
    forceTimer.unref();

    try {
      if (activeInstance) {
        await activeInstance.close();
      }
    } catch {
      // Ignore close errors during shutdown
    } finally {
      clearTimeout(forceTimer);
      console.log('[종료] 서버가 안전하게 종료되었습니다.');
      process.exit(0);
    }
  };

  for (let offset = 0; offset <= MAX_FALLBACK_OFFSETS; offset++) {
    const candidatePort = preferredPort + offset;
    const candidate = createTimerServer({
      port: candidatePort,
      host,
      stateFilePath,
      onShutdownRequest: () => shutdown('웹 설정 페이지 종료 버튼'),
    });

    try {
      const info = await candidate.start();
      activeInstance = candidate;
      boundPort = info.port;
      usedFallbackPort = offset > 0;
      break;
    } catch (err) {
      try {
        await candidate.close();
      } catch {
        // ignore
      }

      if (err && err.code === 'EADDRINUSE') {
        if (offset === 0) {
          const isSameApp = await probeExistingTimerServer(host, candidatePort);
          if (isSameApp) {
            const existingUrl = `http://${displayHost}:${candidatePort}/`;
            console.log('');
            console.log('======================================================');
            console.log('  OBS 라이브 커머스 타이머가 이미 실행 중입니다.');
            console.log('======================================================');
            console.log(`  설정 페이지 열기 : ${existingUrl}`);
            console.log(`  OBS 오버레이     : http://${displayHost}:${candidatePort}/overlay`);
            console.log('======================================================');
            openBrowser(existingUrl);
            if (shouldOpenBrowser()) {
              await waitBeforeExit(2000);
            }
            process.exit(0);
          }
        }
        continue;
      }

      throw err;
    }
  }

  if (!activeInstance || !boundPort) {
    console.error(
      `[오류] 사용 가능한 포트(${preferredPort}~${preferredPort + MAX_FALLBACK_OFFSETS})를 찾지 못했습니다.`
    );
    console.error('다른 프로그램을 종료하거나 PORT 환경변수를 지정해 다시 실행해 주세요.');
    if (process.stdin.isTTY) {
      await waitBeforeExit(5000);
    }
    process.exit(1);
  }

  const settingsUrl = `http://${displayHost}:${boundPort}/`;
  const overlayUrl = `http://${displayHost}:${boundPort}/overlay`;

  console.log('');
  console.log('======================================================');
  console.log('  OBS 라이브 커머스 카운트다운 타이머 (포터블)');
  console.log('======================================================');
  console.log(`  설정 페이지   : ${settingsUrl}`);
  console.log(`  OBS 오버레이  : ${overlayUrl}`);
  console.log(`  데이터 저장   : ${stateFilePath}`);
  console.log('======================================================');
  if (usedFallbackPort) {
    console.log(
      `  [안내] 기본 포트(${preferredPort})가 다른 프로그램에서 사용 중이어서`
    );
    console.log(
      `         포트 ${boundPort}로 시작했습니다. OBS 오버레이 주소를 확인하세요.`
    );
    console.log('======================================================');
  }
  console.log('  * 브라우저에서 설정 페이지가 자동으로 열립니다.');
  console.log('  * 이 창을 닫거나 Ctrl+C / Q+Enter 또는 웹의 [서버 종료]로 종료합니다.');
  console.log('  * 설정 페이지를 다시 열려면 O+Enter 를 입력하세요.');
  console.log('');

  openBrowser(settingsUrl);

  process.on('SIGINT', () => shutdown('SIGINT / Ctrl+C'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGHUP', () => shutdown('콘솔 창 닫힘'));
  process.on('SIGBREAK', () => shutdown('SIGBREAK'));

  if (process.stdin.isTTY) {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    rl.on('line', (line) => {
      const cmd = line.trim().toLowerCase();
      if (cmd === 'q' || cmd === 'quit' || cmd === 'exit') {
        rl.close();
        shutdown('사용자 입력');
      } else if (cmd === 'o' || cmd === 'open') {
        console.log(`[안내] 설정 페이지를 엽니다: ${settingsUrl}`);
        openBrowser(settingsUrl);
      }
    });
    rl.on('close', () => {
      if (!shuttingDown) {
        shutdown('입력 스트림 종료');
      }
    });
  }
}

main().catch((err) => {
  console.error('[오류] 타이머 서버 실행 실패:', err && err.message ? err.message : err);
  process.exit(1);
});
