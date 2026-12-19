# OBS 라이브 커머스 카운트다운 타이머

OBS Studio의 **Browser Source**에서 바로 사용할 수 있는 가벼운 로컬 카운트다운 타이머입니다.  
Windows 포터블 실행 파일(`LiveCommerceTimer.exe`)을 제공하므로 **Node.js 설치나 터미널 명령 없이** 압축을 풀고 더블 클릭만으로 바로 사용할 수 있습니다.

---

## 주요 기능

- **더블 클릭 포터블 실행 (Windows)**: 압축을 풀고 `LiveCommerceTimer.exe`를 더블 클릭하면 로컬 타이머 서버가 실행되고 기본 브라우저에서 설정 화면이 자동으로 열립니다.
- **실시간 WebSocket 동기화**: 설정 페이지에서 변경한 시간/스타일이 OBS 오버레이에 즉시 반영됩니다. (`file://` 방식 미사용)
- **투명 배경 OBS 오버레이**: 별도 크로마키나 Custom CSS 없이 OBS Browser Source에 바로 얹을 수 있습니다.
- **타이머 제어**:
  - 프리셋: `3분`, `5분`, `10분`, `30분`, `1시간`
  - 직접 시간 입력: `시 / 분 / 초`
  - 제어 버튼: `시작 / 일시정지 / 재개`, `초기화`, `+1분`, `+5분`
- **디자인 설정 & 실시간 미리보기**:
  - 라벨 문구(비우면 숨김), 글자 크기, 글자 색상(컬러 피커 + 빠른 색상 버튼), 정렬(좌/중/우)
  - 투명/어두움/밝음 배경 전환 미리보기
- **상태 자동 저장 및 재연결 복구**:
  - 타이머 상태와 스타일이 `state.json`에 자동 저장되어, 앱 재시작이나 OBS 장면 전환 후에도 진행 중이던 카운트다운(종료 시각 `endAt` 기준)과 디자인이 그대로 이어집니다.

---

## Windows 포터블 앱 사용 방법 (일반 사용자용)

### 1. 다운로드 및 더블 클릭 실행
1. 배포 파일 `LiveCommerceTimer-win-x64.zip`의 압축을 원하는 폴더에 **모두 풀어 주세요**.  
   *(주의: 압축 파일 안에서 바로 실행하면 설정 저장이 정상 동작하지 않을 수 있습니다.)*
2. 압축을 푼 `LiveCommerceTimer` 폴더 안의 **`LiveCommerceTimer.exe`**를 더블 클릭합니다.
3. 검은 실행 창이 열리며 로컬 타이머 서버가 시작되고, 기본 웹 브라우저에서 **설정 페이지(`http://localhost:3456/`)**가 자동으로 열립니다.
   - 방송 중에는 검은 실행 창을 최소화해 두어도 괜찮습니다. (닫으면 서버가 종료됩니다.)

### 2. OBS Studio에 오버레이 URL 추가
1. `LiveCommerceTimer.exe`를 실행해 둔 상태에서 OBS Studio를 엽니다.
2. OBS의 **소스 목록(Sources)**에서 `+` → **브라우저(Browser)**를 선택해 새 소스를 추가합니다.
3. 브라우저 설정 페이지 우측 상단의 **`오버레이 URL 복사`** 버튼을 누르거나, 아래 주소를 직접 입력합니다.
   - **URL**: `http://localhost:3456/overlay` *(다른 포트로 실행된 경우 설정 페이지 상단에 표시된 주소를 그대로 복사하세요.)*
   - **너비(Width)**: `800` (방송 레이아웃에 맞게 조절 가능)
   - **높이(Height)**: `260` (글자 크기가 크면 `300~400` 정도로 여유 있게 설정)
   - **사용자 지정 CSS(Custom CSS)**: 기본값이 투명 배경이므로 비워두어도 됩니다.
4. **확인(OK)**을 누르면 투명 배경의 타이머가 장면에 표시됩니다. 원하는 위치로 드래그해 배치하세요.
5. 브라우저 설정 페이지에서 프리셋·시간·라벨·색상·정렬을 조작하면 OBS 화면에 즉시 반영됩니다.

> **팁**: OBS 브라우저 소스 속성에서 **"보이지 않을 때 소스 종료"** 옵션을 켜더라도, 장면으로 다시 돌아올 때 WebSocket으로 서버의 현재 남은 시간을 즉시 받아와 자동으로 동기화됩니다.

### 3. 종료 방법
아래 방법 중 편한 방법으로 종료하면 로컬 서버와 연결이 안전하게 정리됩니다.
- 브라우저 설정 페이지 우측 상단의 **`서버 종료`** 버튼 클릭
- `LiveCommerceTimer.exe` 실행 창 닫기(`X` 버튼)
- 실행 창에서 `Ctrl + C` 또는 `Q` 입력 후 `Enter`

*(브라우저 탭만 실수로 닫았다면 실행 창에서 `O` 입력 후 `Enter`를 누르거나, `LiveCommerceTimer.exe`를 다시 더블 클릭하면 설정 페이지가 다시 열립니다.)*

---

## 문제 해결 (Troubleshooting)

- **Windows Defender SmartScreen("Windows의 PC 보호") 경고창이 뜰 때**  
  코드 서명이 없는 로컬 빌드 실행 파일이라 처음 실행 시 경고가 표시될 수 있습니다. 경고창에서 **`추가 정보`** → **`실행`**을 클릭하면 정상 실행됩니다.
- **`LiveCommerceTimer.exe`를 이미 실행했는데 또 더블 클릭한 경우**  
  중복 서버를 띄우지 않고, 이미 실행 중인 타이머 서버를 감지해 브라우저 설정 페이지만 다시 열어줍니다.
- **기본 포트(`3456`)를 다른 프로그램이 이미 사용 중인 경우**  
  자동으로 다음 빈 포트(`3457`~`3476`)를 찾아 실행하며 콘솔 창에 안내 메시지를 표시합니다. 이 경우 설정 페이지 상단의 **`오버레이 URL 복사`** 버튼으로 변경된 주소를 복사해 OBS에 넣어 주세요.
- **설정이 저장되지 않을 때 / 데이터 저장 위치**  
  기본적으로 `LiveCommerceTimer.exe`와 같은 폴더의 `data\state.json`에 저장됩니다. `Program Files`처럼 쓰기 권한이 없는 폴더에서 실행한 경우에는 자동으로 `%LOCALAPPDATA%\LiveCommerceTimer\state.json`에 저장됩니다.
- **OBS에 타이머가 보이지 않을 때**  
  1. `LiveCommerceTimer.exe` 실행 창이 켜져 있는지 확인하세요.  
  2. OBS 브라우저 소스의 URL이 설정 페이지 상단에 표시된 주소(`http://localhost:포트/overlay`)와 일치하는지 확인하세요.  
  3. OBS 소스 우클릭 → **상호 작용** 또는 속성에서 **현재 페이지의 캐시 새로고침**을 눌러보세요.

---

## 개발자용 안내 (직접 실행 및 포터블 재빌드)

### 포터블 패키징 방식
이 앱은 OBS Browser Source와 사용자 기본 브라우저를 그대로 활용하므로 200MB 이상의 Chromium을 포함하는 Electron 대신 **Node.js Single Executable Application (SEA)** 방식으로 패키징합니다.  
기존 Node.js 서버/WebSocket/정적 리소스(`public/*`)를 단일 `.exe`에 내장해 가볍고 빠르게 동작하며, 사용자 PC에 Node.js 설치를 요구하지 않습니다.

### 사전 요구사항 (개발 / 빌드 환경)
- **Windows (x64)**
- **Node.js 20 이상** (권장: Node.js 24 LTS)

### 개발 모드 직접 실행
런타임 의존성 없이 바로 실행할 수 있습니다.

```powershell
# 일반 서버 실행
node server.js

# 포터블 런처 동작(자동 브라우저 열기/포트 처리) 테스트
node portable-entry.js
```

포트나 데이터 경로를 바꾸고 싶다면 환경변수를 지정할 수 있습니다.

```powershell
$env:PORT=4000; node server.js
# 자동 브라우저 열기 비활성화
$env:NO_OPEN="1"; node portable-entry.js
```

### Windows 포터블 재빌드 방법
빌드 의존성(`esbuild`, `postject`)을 설치한 뒤 포터블 빌드 스크립트를 실행합니다.

```powershell
npm install
npm run build:portable
```

*(PowerShell 실행 정책으로 `npm`이 차단되면 `npm.cmd install`, `npm.cmd run build:portable` 또는 `node scripts/build-portable.js`를 사용하세요.)*

빌드가 완료되면 아래 산출물이 생성됩니다.
- 스테이징 실행 파일: `build/portable/stage/LiveCommerceTimer/LiveCommerceTimer.exe`
- 배포용 ZIP 패키지: `portable-release/LiveCommerceTimer-win-x64.zip`

---

## 접속 주소 (기본 포트 `3456` 기준)

| 용도 | 주소 |
| --- | --- |
| **설정 / 제어 페이지** | `http://localhost:3456/` |
| **OBS 오버레이 페이지** | `http://localhost:3456/overlay` |
| **WebSocket 엔드포인트** | `ws://localhost:3456/ws` |
| **상태 조회 API** | `http://localhost:3456/api/state` |
| **헬스 체크 API** | `http://localhost:3456/health` |

---

## 프로젝트 구조

```text
TIMER/
├── server.js                    # HTTP 정적(SEA 내장/파일시스템)/API 서버 + WebSocket 브로드캐스트
├── portable-entry.js            # Windows 포터블 실행 진입점 (포트 처리, 브라우저 열기, 데이터 경로, 종료 정리)
├── scripts/
│   └── build-portable.js        # esbuild + Node.js SEA + postject 포터블 ZIP 빌드 스크립트
├── lib/
│   ├── ws.js                    # 순수 Node.js RFC 6455 WebSocket 서버 구현
│   └── timerStore.js            # 서버 기준 타이머 상태 머신 및 state.json 영속화
├── public/
│   ├── index.html               # 설정 / 제어 페이지 (미리보기 + 포터블 종료 버튼)
│   ├── overlay.html             # OBS Browser Source용 투명 오버레이 페이지
│   ├── shared.js                # 시간 포맷, 서버 시각 보정, 자동 재연결 WS 클라이언트
│   └── styles.css               # 설정 페이지 스타일
├── test/
│   └── server.test.js           # HTTP/WebSocket 동기화 및 서버 재시작 복구 테스트
├── portable-release/
│   └── LiveCommerceTimer-win-x64.zip  # 빌드된 Windows 포터블 배포 패키지
└── package.json
```

---

## 테스트 실행

Windows에서는 프로젝트 폴더의 `run-tests.bat`을 더블 클릭하거나 명령줄에서 아래 명령을 실행합니다.

```bash
node --test test/server.test.js
```
