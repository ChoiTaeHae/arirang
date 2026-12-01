# 아리랑 (AriRang)

여러 구글 시트와 단톡방에 흩어진 동아리 운영 정보를 한 화면에 모으고, AI 에이전트 '아리'이 시트 갱신·담당자 알림·문서 조회를 대신 처리하는 웹 서비스입니다.

- 대회: 우송대 2026-2학기 AI 프로젝트 경진대회 「Sol-AIM Project」 본선 (Track 1 자율제작형, Agentic AI)
- 이름: 서비스는 **아리랑**(= '아리'랑 함께), 에이전트이자 캐릭터는 청자색 아기 도깨비 **아리**
- 팀 codev: 최태해(팀장, 에이전트·백엔드) · 주시호(화면·데이터)
- 배포 주소: https://arirang-mocha.vercel.app (시연 동아리: `/club/bitsori`)

> 시트와 화면에 나오는 이름·연락처는 모두 **가짜 데이터**입니다. 실제 동아리 부원 정보는 사용하지 않습니다.

## 해결하는 문제

| 문제 | 아리가 하는 일 |
|---|---|
| 대표가 기도·묵상·찬양 담당에게 순서마다 개인 메시지를 반복 발송 | 담당자 알림 생성 (같은 사람·같은 날은 1건으로 묶음) |
| 담당자가 빠지면 대체할 사람을 대표가 일일이 찾음 | 그날 그 역할을 신청했고 자리가 없는 사람을 배치 횟수 순으로 정리 → 대표가 고름 |
| 용도별 시트 링크가 여러 단톡방에 흩어짐 | 연결된 시트를 한 화면에 탭으로 표시 (5초 간격 갱신) |
| 입회원서 같은 링크가 단톡방에 묻힘 | 문서함 검색 ("입회원서 어딨어?") |
| 새 운영표를 만들 때마다 시트를 손으로 만듦 | 채팅으로 설명하면 날짜목록형 시트 생성·연결 |

## 주요 기능

- **시트 통합 표시**: 배치표·날짜목록·타임테이블 세 종류의 시트를 한 화면에서 탭으로 전환
- **담당자 알림**: 배치 알림, 신청 받기 알림, 알림함(안 읽은 알림 표시)
- **빠진 자리 채우기**: 후보 목록(추천 없이 배치 횟수 순) → 대표 선택 → 확인 → 시트 갱신 → 새 담당자에게만 알림
- **교환 요청**: 날짜목록형 시트에서 두 사람이 모두 허락하면 맞바꾸고 대표에게 통보
- **문서함 조회**: 문서 이름·설명으로 검색해 링크 안내
- **시트 생성**: "청소 당번표 만들어줘. 12월 월~목, 부원 전체 돌아가면서" → 확인 후 새 탭 생성·연결
- **권한 구분**: 시연용 계정 선택(임원 / 부원). 부원은 시트 변경 요청이 거절됨

## 설계 원칙

1. **구글 시트가 원본**: 별도 DB 없음. 아리가 시트를 읽고 쓰고, 화면은 시트를 보여줌
2. **AI는 해석, 코드는 실행**: LLM은 요청을 이해해 도구를 고르고 문구를 씀. 후보 계산·중복 검사·시트 기록은 규칙 기반 코드가 처리
   - 시트를 바꾸는 도구는 "제안"만 만들고, 사용자가 화면에서 확인을 누르면 `/api/chat/confirm`이 **LLM 없이** 실행
3. **아리는 사람을 정하지 않음**: 후보 정리·규칙 검사·기록·알림은 아리가, 결정은 대표(또는 당사자)가

```
사용자 ─ 채팅 ─▶ /api/chat (LLM + 조회·제안 도구) ─▶ 제안 카드
                                                    │ 확인
                                                    ▼
                      /api/chat/confirm · /api/swaps/[id] (코드만) ─▶ Google Sheets
화면 ◀─ 5초 polling ─ /api/sheets ◀──────────────────────────────────────┘
```

## 기술 스택

| 영역 | 사용 |
|---|---|
| 프레임워크 | Next.js 16 (App Router) + TypeScript, React 19 |
| 화면 | Tailwind CSS 4, shadcn/ui(Base UI), lucide-react, SUIT 글꼴 |
| 데이터 | Google Sheets API (`googleapis`, 서비스 계정) |
| AI | Vercel AI SDK (`ai`, `@ai-sdk/react`, `@ai-sdk/google`, `@ai-sdk/groq`), zod |
| LLM | Gemini Flash-Lite (기본) → 예비 모델 → Groq `openai/gpt-oss-120b` (비상) |
| 배포 | Vercel (GitHub `main` 자동 배포) |

## 로컬에서 실행하기

필요: Node.js 20 이상, npm

```bash
npm install
cp .env.example .env.local   # 값 채우기 (아래 표)
npm run dev                  # http://localhost:3000
```

자세한 절차(구글 클라우드 서비스 계정 만들기, 시트 공유)는 [`docs/setup.md`](docs/setup.md)를 봅니다.

### 환경변수 (`.env.local`)

| 이름 | 설명 |
|---|---|
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | 서비스 계정 이메일. 연결할 모든 시트를 이 이메일에 **편집자**로 공유 |
| `GOOGLE_PRIVATE_KEY` | 서비스 계정 비공개 키. 큰따옴표로 감싸고 줄바꿈은 `\n` |
| `SPREADSHEET_ID` | 시스템 시트(부원·연결된 시트·문서함·알림함·교환요청·설정) 파일 ID |
| `NEXT_PUBLIC_USE_MOCK` | `1`이면 시트·LLM 없이 가짜 데이터로 동작 (비상 시연용). 평소에는 비움 |
| `LLM_PROVIDER` | `google` (기본) 또는 `groq` |
| `LLM_MODEL` | 비우면 `gemini-3.5-flash-lite` |
| `LLM_FALLBACK_MODEL` | 기본 모델 실패 시 시도할 구글 모델 (선택) |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Gemini API 키 |
| `GROQ_API_KEY` | Groq API 키 (비상용) |
| `GROQ_MODEL` | 비우면 `openai/gpt-oss-120b` |

> 키와 서비스 계정 JSON은 `.env.local`에만 둡니다. 커밋 금지. 팀원 간 전달은 Bitwarden Send로 합니다.

## Vercel 배포

1. vercel.com에서 이 GitHub 저장소를 Import (프레임워크 Next.js 자동 인식, 빌드 설정 기본값)
2. Project Settings → Environment Variables에 위 표의 값을 입력
   - `NEXT_PUBLIC_USE_MOCK`은 넣지 않음 (넣으면 가짜 데이터 모드로 배포됨)
   - `GOOGLE_PRIVATE_KEY`는 `.env.local`과 같은 값(`\n` 포함)을 그대로 붙여 넣음
   - 환경변수를 바꾼 뒤에는 **Redeploy**해야 반영됨
3. `main`에 합칠 때마다 자동 배포. PR마다 미리보기(Preview) 배포가 만들어짐
4. 채팅·확인 API는 `maxDuration = 30`(초)로 설정되어 있음

**주의: 시트 구조(머리글·열)를 바꿀 때는 코드를 먼저 `main`에 합치고 배포가 끝난 뒤에 시트를 바꿉니다.** 배포된 옛 코드가 새 구조의 시트를 읽으면 화면이 깨집니다.

## 스크립트

| 명령 | 하는 일 |
|---|---|
| `npm run dev` / `build` / `start` / `lint` | 개발 서버 / 빌드 / 실행 / 린트 |
| `npm run reset-demo -- --yes` | 시연 전 초기화: 배치표·날짜목록·타임테이블 값을 처음 상태로, 알림함·교환요청 비우기, 시연 중 만든 시트 탭·연결 행 삭제 |
| `npm run compare-snapshot` | 실제 시트에서 읽은 데이터와 가짜 데이터(mock) 비교 |
| `npm run check:tools` | 에이전트 도구(후보·배정·교환·문서·시트 생성 등) 규칙 검사 |

## 운영·시연 메모

- **구글 시트 읽기 한도**: 서비스 계정당 분당 60회. 화면 1회 갱신 = 읽기 5회, 결과는 9초간 캐시. 시연할 때는 **브라우저 창 하나만** 띄움
- 시트를 직접 고치면 화면에 반영되기까지 최대 약 10초
- **LLM 예비 순서**: 429·5xx는 한 번 재시도, 첫 글자가 10초 넘게 안 오면 다음 모델로. Groq 무료 티어는 분당 토큰이 적어 비상용
- **3중 백업**: 배포 주소(기본) → 노트북 로컬 `npm run dev`(예비) → 시연 영상. 시트·LLM이 모두 안 되면 `NEXT_PUBLIC_USE_MOCK=1`

## 한계와 향후 계획

- 실제 로그인 없음 (시연용 계정 선택)
- 채팅으로 만드는 시트는 날짜목록형만 지원
- 동방 예약(중복 방지), 회차 마감, 임원 교체 인수인계, 사람별 시트 권한, AI의 머리글 자동 파악은 향후 계획
- 실시간 반영은 polling. Apps Script 트리거는 향후 계획

## 폴더 구조

```
app/
  page.tsx                 계정 선택 (시연용 로그인)
  club/[clubId]/page.tsx   메인: 시트 패널 + 알림함 + 문서함 + 채팅
  api/chat/                아리 에이전트, confirm(확인 후 실행)
  api/sheets/              화면용 시트 조회 (polling)
  api/swaps/[id]/          교환 요청 수락·거절
components/club/           화면 컴포넌트
lib/
  sheets/                  시트 읽기·쓰기·생성, 캐시
  agent/                   프롬프트, 도구, 제안·확인
  llm.ts                   LLM 제공사·예비 모델 전환
  mock/                    가짜 데이터 (비상 시연용)
scripts/                   reset-demo, compare-snapshot, check-tools
docs/                      setup · data-schema · requirements · tasks
DESIGN.md                  화면 디자인 규칙
```

## 문서

- [`docs/setup.md`](docs/setup.md): 개발 환경 세팅
- [`docs/data-schema.md`](docs/data-schema.md): 시트 구조 (시트 종류 × 변경 방식)
- [`docs/requirements.md`](docs/requirements.md): 시트별 요구사항
- [`docs/tasks.md`](docs/tasks.md): 할 일과 화면↔백엔드 약속
- [`DESIGN.md`](DESIGN.md): 디자인 규칙

## 사용한 도구·오픈소스

- 오픈소스: Next.js, React, Tailwind CSS, shadcn/ui, Base UI, lucide-react, Vercel AI SDK, googleapis, zod, tsx
- 캐릭터 이미지: Google Gemini 이미지 생성으로 시안 제작
- 글꼴: SUIT (SIL Open Font License 1.1, `app/fonts/SUIT-LICENSE.txt`)
- AI 모델(서비스 내): Google Gemini, Groq (gpt-oss-120b)
- 개발에 사용한 AI 도구: Claude (Claude Code), Cursor
- 데이터: Google Sheets (가짜 데이터)
