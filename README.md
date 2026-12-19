# OBS 라이브 커머스 카운트다운 타이머 (MVP)

OBS Studio의 **Browser Source**에서 바로 사용할 수 있는 가벼운 로컬 카운트다운 타이머입니다.  
외부 패키지 의존성 없이 **Node.js 기본 내장 모듈**만으로 HTTP + WebSocket 서버를 구동하며, 설정 페이지와 OBS 오버레이가 실시간으로 동기화됩니다.

---

## 주요 기능

- **실시간 WebSocket 동기화**: 설정 페이지에서 변경한 시간/스타일이 OBS 오버레이에 즉시 반영됩니다. (`file://` 방식 미사용)
- **투명 배경 OBS 오버레이**: 별도 크로마키나 Custom CSS 없이 OBS Browser Source에 바로 얹을 수 있습니다.
- **타이머 제어**:
  - 프리셋: `3분`, `5분`, `10분`, `30분`, `1시간`
  - 직접 시간 입력: `시 / 분 / 초`
  - 제어 버튼: `시작 / 일시정지 / 재개`, `초기화`, `+1분`, `+5분`
- **기본 스타일 설정 & 실시간 미리보기**:
  - 라벨 문구(비우면 숨김), 글자 크기, 글자 색상(컬러 피커 + 빠른 색상 버튼), 정렬(좌/중/우)
  - 투명/어두움/밝음 배경 전환 미리보기
- **서버 재시작 및 재연결 복구**:
  - 모든 타이머/스타일 상태를 서버에서 관리하고 `data/state.json`에 자동 저장합니다.
  - 방송 중 서버가 재시작되거나 OBS 오버레이가 재연결되어도 진행 중이던 카운트다운(종료 시각 `endAt` 기준)과 스타일이 그대로 이어집니다.

---

## 실행 방법

### 사전 요구사항
- **Node.js 18 이상** (별도 `npm install` 필요 없음)

### 서버 실행
프로젝트 폴더에서 아래 명령을 실행합니다.

```bash
node server.js
```

기본 포트는 `3456`입니다. 포트를 바꾸고 싶다면 `PORT` 환경변수를 지정하세요.

```powershell
# PowerShell
$env:PORT=4000; node server.js
```

```bash
# macOS / Linux / Git Bash
PORT=4000 node server.js
```

---

## 접속 주소

서버가 실행되면 아래 주소를 사용합니다. (기본 포트 `3456` 기준)

| 용도 | 주소 |
| --- | --- |
| **설정 / 제어 페이지** | `http://localhost:3456/` |
| **OBS 오버레이 페이지** | `http://localhost:3456/overlay` |
| **WebSocket 엔드포인트** | `ws://localhost:3456/ws` |
| **상태 조회 API (참고용)** | `http://localhost:3456/api/state` |

---

## OBS Studio 적용 방법

1. 로컬에서 `node server.js`로 타이머 서버를 실행합니다.
2. 브라우저에서 설정 페이지(`http://localhost:3456/`)를 열어둡니다.
3. OBS Studio의 **소스 목록(Sources)**에서 `+` → **브라우저(Browser)**를 선택해 새 소스를 추가합니다.
4. 속성 창에서 아래와 같이 입력합니다.
   - **URL**: `http://localhost:3456/overlay`
   - **너비(Width)**: `800` (방송 레이아웃에 맞게 조절 가능)
   - **높이(Height)**: `260` (글자 크기가 크면 300~400 정도로 여유 있게 설정)
   - **사용자 지정 CSS(Custom CSS)**: 기본값이 투명 배경이므로 비워두어도 됩니다.
5. **확인(OK)**을 누르면 투명 배경의 타이머가 장면에 표시됩니다. 원하는 위치로 드래그해 배치하세요.
6. 설정 페이지(`http://localhost:3456/`)에서 프리셋·시간·라벨·색상·정렬을 조작하면 OBS 화면에 즉시 반영됩니다.

> **팁**: OBS 브라우저 소스 속성에서 **"보이지 않을 때 소스 종료"** 옵션을 켜더라도, 장면으로 다시 돌아올 때 WebSocket으로 서버의 현재 남은 시간을 즉시 받아와 자동으로 동기화됩니다.

---

## 프로젝트 구조

```text
TIMER/
├── server.js          # HTTP 정적/API 서버 + WebSocket 브로드캐스트
├── lib/
│   ├── ws.js          # 순수 Node.js RFC 6455 WebSocket 서버 구현
│   └── timerStore.js  # 서버 기준 타이머 상태 머신 및 data/state.json 영속화
├── public/
│   ├── index.html     # 설정 / 제어 페이지 (미리보기 포함)
│   ├── overlay.html   # OBS Browser Source용 투명 오버레이 페이지
│   ├── shared.js      # 시간 포맷, 서버 시각 보정, 자동 재연결 WS 클라이언트
│   └── styles.css     # 설정 페이지 스타일
├── test/
│   └── server.test.js # HTTP/WebSocket 동기화 및 서버 재시작 복구 테스트
├── data/
│   └── state.json     # 실행 시 자동 생성되는 타이머 상태 저장 파일
└── package.json
```

---

## 테스트 실행

Windows에서는 프로젝트 폴더의 `run-tests.bat`을 더블 클릭하면 테스트를 실행하고 결과 창을 유지합니다.

명령줄을 사용할 경우:

```bash
node --test test/server.test.js
```

또는 `npm test`를 실행할 수 있습니다.
