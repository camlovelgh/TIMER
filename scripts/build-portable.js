'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const esbuild = require('esbuild');
const { inject } = require('postject');

const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const BUILD_DIR = path.join(ROOT_DIR, 'build', 'portable');
const STAGE_ROOT_DIR = path.join(BUILD_DIR, 'stage');
const STAGE_APP_DIR = path.join(STAGE_ROOT_DIR, 'LiveCommerceTimer');
const RELEASE_DIR = path.join(ROOT_DIR, 'portable-release');
const ZIP_NAME = 'LiveCommerceTimer-win-x64.zip';
const ZIP_PATH = path.join(RELEASE_DIR, ZIP_NAME);
const EXE_NAME = 'LiveCommerceTimer.exe';
const EXE_PATH = path.join(STAGE_APP_DIR, EXE_NAME);

const QUICK_START_TXT = `========================================================
  OBS 라이브 커머스 카운트다운 타이머 (Windows 포터블)
========================================================

[1. 실행 방법]
1) 압축을 원하는 폴더에 모두 풀어 주세요.
   (압축 파일 안에서 바로 실행하지 마세요.)
2) LiveCommerceTimer.exe 를 더블 클릭하면:
   - 로컬 타이머 서버가 자동으로 시작됩니다.
   - 기본 웹 브라우저에서 설정 화면(http://localhost:3456/)이 열립니다.
   - Node.js 설치나 터미널 명령이 필요하지 않습니다.

[2. OBS Studio 연결 방법]
1) OBS Studio 소스 목록에서 [+] -> [브라우저(Browser)]를 추가합니다.
2) URL에 아래 주소를 입력합니다:
   http://localhost:3456/overlay
   (설정 화면 상단의 [오버레이 URL 복사] 버튼을 누르면 바로 복사됩니다.)
3) 너비 800, 높이 260~360 정도로 설정 후 확인을 누릅니다.
   (배경은 자동으로 투명하게 표시됩니다.)

[3. 종료 방법]
- 설정 화면 우측 상단의 [서버 종료] 버튼을 누르거나,
- LiveCommerceTimer.exe 검은 창을 닫으면(X 버튼 / Ctrl+C) 서버가 정리됩니다.

[4. 데이터 저장 위치]
- 타이머 상태와 스타일은 실행 파일 옆 data\\state.json 에 자동 저장됩니다.
- 실행 폴더에 쓰기 권한이 없으면 %LOCALAPPDATA%\\LiveCommerceTimer\\state.json 에 저장됩니다.
`;

function collectPublicAssets() {
  const assets = {};
  const entries = fs.readdirSync(PUBLIC_DIR, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isFile()) {
      assets[`public/${entry.name}`] = path.join(PUBLIC_DIR, entry.name);
    }
  }
  return assets;
}

function formatMB(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function build() {
  if (process.platform !== 'win32') {
    throw new Error('Windows 포터블 빌드 스크립트는 Windows 환경에서 실행해야 합니다.');
  }

  console.log('[1/6] 빌드 디렉터리 준비 중...');
  fs.rmSync(BUILD_DIR, { recursive: true, force: true });
  fs.mkdirSync(STAGE_APP_DIR, { recursive: true });
  fs.mkdirSync(RELEASE_DIR, { recursive: true });

  const bundlePath = path.join(BUILD_DIR, 'bundle.cjs');
  const seaConfigPath = path.join(BUILD_DIR, 'sea-config.json');
  const blobPath = path.join(BUILD_DIR, 'sea-prep.blob');

  console.log('[2/6] 애플리케이션 번들 생성 중 (esbuild)...');
  await esbuild.build({
    entryPoints: [path.join(ROOT_DIR, 'portable-entry.js')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    external: ['node:sea'],
    outfile: bundlePath,
  });

  console.log('[3/6] Node.js SEA blob 생성 중...');
  const assets = collectPublicAssets();
  const seaConfig = {
    main: bundlePath,
    output: blobPath,
    disableExperimentalSEAWarning: true,
    useCodeCache: false,
    assets,
  };
  fs.writeFileSync(seaConfigPath, JSON.stringify(seaConfig, null, 2), 'utf8');

  execFileSync(process.execPath, ['--experimental-sea-config', seaConfigPath], {
    cwd: ROOT_DIR,
    stdio: 'inherit',
  });

  console.log('[4/6] 실행 파일 생성 및 SEA blob 주입 중 (postject)...');
  fs.copyFileSync(process.execPath, EXE_PATH);
  const blobBuffer = fs.readFileSync(blobPath);
  await inject(EXE_PATH, 'NODE_SEA_BLOB', blobBuffer, {
    sentinelFuse: 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2',
    overwrite: true,
  });

  console.log('[5/6] 포터블 패키지 문서 복사 중...');
  fs.writeFileSync(path.join(STAGE_APP_DIR, '사용법.txt'), QUICK_START_TXT, 'utf8');
  const readmeSrc = path.join(ROOT_DIR, 'README.md');
  if (fs.existsSync(readmeSrc)) {
    fs.copyFileSync(readmeSrc, path.join(STAGE_APP_DIR, 'README.md'));
  }

  console.log('[6/6] ZIP 압축 패키지 생성 중...');
  if (fs.existsSync(ZIP_PATH)) {
    fs.unlinkSync(ZIP_PATH);
  }
  execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `$ProgressPreference = 'SilentlyContinue'; Compress-Archive -Path '${STAGE_APP_DIR}' -DestinationPath '${ZIP_PATH}' -CompressionLevel Optimal`,
    ],
    { cwd: ROOT_DIR, stdio: 'inherit' }
  );

  const exeStat = fs.statSync(EXE_PATH);
  const zipStat = fs.statSync(ZIP_PATH);
  console.log('');
  console.log('======================================================');
  console.log('  Windows 포터블 빌드 완료');
  console.log('======================================================');
  console.log(`  실행 파일 : ${EXE_PATH} (${formatMB(exeStat.size)})`);
  console.log(`  ZIP 배포본 : ${ZIP_PATH} (${formatMB(zipStat.size)})`);
  console.log('======================================================');
}

build().catch((err) => {
  console.error('[빌드 실패]', err && err.stack ? err.stack : err);
  process.exit(1);
});
