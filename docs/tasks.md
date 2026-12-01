# 할 일과 연결 약속 (태해 · 시호)

> 누가 무엇을 언제까지 하는지, 화면과 백엔드가 어떤 모양으로 데이터를 주고받는지 적은 문서예요.
> Claude Code에 일을 시킬 때 "docs/tasks.md의 ○○ 항목 해줘"처럼 쓰면 돼요.
> 항목을 끝내면 `[ ]`를 `[x]`로 바꾸고 같은 PR에 넣어 주세요. 약속(3장)을 바꿀 때는 상대에게 먼저 알리기.
>
> **11/29 밤 개정**: 태해 요구사항(`docs/requirements.md`)과 범용화 합의를 반영했어요. 시트 형식은 `docs/data-schema.md` v0.4.

## 0. 11/29 합의

1. **찬양 빠짐**: 아리랑은 추천하지 않고 **후보 목록(배치 횟수 적은 순)**만 보여 줌. 대표가 고름. 빠진 사람에게는 알림 안 보냄.
2. **아침묵상 교환 요청**: 12/1 첫 작업. 24시간 만료는 넣되 시연에서는 설명만. 대표에게는 **통보만**(승인 없음).
3. **시트 생성**: 운영자가 채팅으로 설명 → 확인 → 시트 생성·연결. 종류는 **날짜목록형 하나만**. 12/2, 12/1 저녁 점검에서 착수 여부 결정.
4. **이름 고정 풀기(범용화)**: `찬양/아침묵상/동방` 고정을 풀고 `연결된 시트`의 이름·종류·변경 방식으로 동작. 12/1, 시호.
   - **태해 부탁**: 도구 안에서 `"찬양"` 같은 시트 이름을 `if`로 비교하지 말고, 시트는 `종류`·`변경 방식`으로 구분하기.
5. **목표 기능 순서**: P0(찬양 빠짐·배치 알림) → 교환 요청 → 이름 고정 풀기 → 문서함 → 시트 생성 → 동방 예약(시간 남으면).
6. 사람마다 볼 수 있는 시트 다르게: **이번엔 안 함**, 발표·설명서에 향후 계획으로.

## 1. 지금 상태 (11/29 밤)

| 부분 | 상태 | 비고 |
|---|---|---|
| 시트 패널, 채팅·확인 카드, 바뀐 칸 강조, 계정 선택, 알림함 | 완료 (가짜 대화) | |
| `GET /api/sheets` | 완료 (v0.3 형식) | v0.4 형식으로 바꿔야 함 → S2 |
| `/api/chat`, 도구, 시트 쓰기 | **태해 작업 중** | T2·T3 |
| seed | **v0.4로 다시 만듦** | 구글 시트 교체는 S2와 같이 |

## 2. 일정과 할 일

### 11/30(월) — P0: 진짜 시트로 찬양 흐름 끝까지

**태해**
- [x] **T2. 시트 쓰기 + 규칙 도구** (`lib/sheets/write.ts`, `lib/agent/tools/`)
  - `write.ts`: 칸 하나 값 쓰기(서식 건드리지 않음 = `values.update`만), 알림함 줄 추가.
  - 도구: `getDuties`(날짜별 담당자), `findMember`, `listCandidates`(빠진 자리 후보 목록, 3.3), `assignDuty`(대표가 고른 사람으로 칸 변경), `createNotifications`(같은 사람 같은 날은 1건, 3.4), `requestApplications`(신청 받기 알림).
  - 시트 읽기는 `lib/sheets/read.ts`의 `readClubSnapshot()` 결과(`ClubSnapshot`)를 쓰기. 셀을 직접 파싱하지 않으면 S2에서 형식이 바뀌어도 영향 없음.
  - 완료 기준: LLM 없이 함수만 불러도 "12/8 찬양 싱어 1 한별빛 빠짐 → 후보 [오은솔 0회, 장하늘 1회]"가 나옴.
  - 결과 (11/30): `npm run check:tools` 15개 통과(가짜 데이터). 진짜 v0.4 시트에서 칸 위치 확인(찬양 12/8 싱어 1·2, 아침묵상 12/8·12/10·12/14 — 쓰기 없이).
    - `listCandidates` → `{ ok, target, candidates: [{ name, count }], steps }`, 카드 문구는 `candidateCard()` (추천 문구 없음)
    - `assignDuty(snapshot, actor, …)` → `AgentAction`(아직 안 씀, 대표·임원만). 실제 기록은 확인 후 `executeAction` / 알림만은 `sendNotifications`
    - 배치 알림은 `assignmentNotifications(snapshot, date)`
    - 시트 이름으로 분기하지 않음: 스냅샷의 `boards`/`room`, 신청 탭 유무, 머리글('역할 | 순번') 유무로 동작. `write.ts`는 날짜 머리글 `12/8 (화)`(월·일 비교)와 날짜목록형 둘 다 찾음
    - 화면 쪽 부탁: `Notification`에 `requestId` 필드가 생기면 `appendNotifications`에 `요청id` 열 연결 (지금은 빈칸으로 씀)
- [x] **T3. `POST /api/chat`** (3.2) — PR #17, 시나리오 ①②③은 S1(PR #18)에서 진짜 시트로 확인
  - 완료 기준: 4장 시나리오 ①②③이 진짜 시트로 됨.
  - 진행 (11/30): `/api/chat` + `/api/chat/confirm` 완성(3.2). 진짜 v0.4 시트 + Gemini로 확인 — "한별빛 12/8 찬양 못 한대" → 후보 카드 [오은솔 0, 장하늘 1] / "12/8 배치 알림 보내줘" → 9명 카드(서도담 묶음) / "12/15 찬양 신청 받아줘" → 15명 카드 / 부원 계정은 거절 / 확인 엔드포인트의 거절 경로(잘못된 id·사람 안 고름·부원·후보 아님). **아직 안 한 것: 진짜 시트에 실제로 쓰는 확인(시연 데이터가 바뀌므로 태해 확인 후)**, 화면 연결(S1).

**시호**
- [x] **S2. v0.4 형식 읽기 + 구글 시트 교체**
  - seed v0.4를 구글 드라이브에 올려 교체(seed/README.md 순서). 태해에게 새 `SPREADSHEET_ID` 전달.
  - `read.ts`: 찬양 날짜 머리글 글자(`12/8 (화)`, 연도 없음), 아침묵상 날짜목록(3.1), 동방 `시트1` + G1 주차, 행사명.
  - `lib/types.ts` 작은 변경(태해에게 알림): `SHEET_KINDS`에 `날짜목록`, `LinkedSheet.mode`(변경 방식), `ClubSettings.currentWeek`는 동방 G1에서 채움.
  - `lib/mock/snapshot.ts`도 새 형식으로. 비교 스크립트로 진짜 시트와 같은지 확인.
- [ ] **S3. 화면**
  - 아침묵상: 날짜목록 보기(세로, 이번 주 강조).
  - 확인 카드: 단일 제안 → **후보 목록에서 고르기**(3.3). 빠진 사람 칩은 그대로.
  - 동방: 행사명 블록.
- [x] **S1. 채팅 연결**: T3가 올라오는 대로 `use-agent-chat.ts`를 `useChat`으로.
  - 결과 (11/30): `useChat` + `/api/chat`, 확인은 `/api/chat/confirm` → 칸 강조·시트 바로 다시 읽기. `NEXT_PUBLIC_USE_MOCK=1`이면 가짜 대화(시연 예비). 4장 ①②③ 진짜 시트로 확인.

**11/30 저녁 점검**: 4장 ①②③이 진짜 시트로 안 되면 12/1은 그것만 마무리(CLAUDE.md 4장 규칙).

### 12/1(화) — 교환 요청, 이름 고정 풀기, 문서함

**태해**
- [ ] **T4. 교환 요청 백엔드** (3.5): `requestSwap` 도구, `POST /api/swaps/[id]`(수락·거절, LLM 없이 코드만), 만료 판정, 대표 통보.
  - 진행 (11/30): 백엔드 완성. `npm run check:tools` 21개(교환 6개 추가). 진짜 시트 + Gemini로 강바다 요청 카드, 남의 날짜 요청 거절, `/api/swaps` 잘못된 요청 거절 확인. **남은 것: 진짜 시트에 실제로 쓰는 끝까지 확인(요청 → 수락 → 두 칸 맞바뀜), 화면 S4.**
- [x] **T5. `searchDocs` 도구**
  - 결과 (11/30): `lib/agent/tools/docs.ts` + 채팅 도구 `searchDocs`. 문서함의 제목·설명·분류로 찾고, 링크는 시트 값 그대로(LLM이 지어내지 않음). 못 찾으면 `{ ok: false, reason, suggestions: 문서 제목들 }`. `check:tools` 23개, 진짜 시트 + Gemini로 "입회원서 어딨어?" → 입회원서 링크 / "회비 안내 있어?" → 회비 납부 안내 / "졸업앨범" → 못 찾음 + 목록 확인.
  - S6 참고: part `tool-searchDocs`의 `output`이 `{ ok: true, docs: ClubDoc[] }`이면 링크 카드로 그릴 수 있음. 아리랑 답에도 url이 한 줄로 들어감(화면이 마크다운 링크를 안 그려서 `[제목](url)`은 쓰지 않게 함).
- [x] **T6. Vercel 배포 + LLM 예비 전환** (Gemini 503·시간초과 → 한 번 재시도 → `gemini-3.5-flash` → Groq). `LLM_PROVIDER=groq`로 한 번 시연 테스트.
  - 배포 (11/30): **https://arirang-mocha.vercel.app** (Vercel Hobby, 태해 GitHub 계정, `main` 머지마다 자동 배포). 환경변수는 `.env`와 같음(`NEXT_PUBLIC_USE_MOCK`은 넣지 않음). 배포 사이트에서 계정 목록·시트 패널·찬양 빠짐 후보 카드·입회원서 링크 확인, 콘솔 오류 없음.
  - 진행 (11/30) — **예비 전환 코드 완료(PR #24).** `lib/llm.ts`가 모델 여러 개를 하나처럼 묶어 순서대로 시도:
    `gemini-3.5-flash-lite` → (429·5xx면 한 번 재시도, 첫 응답 10초 넘으면 바로 다음) → `LLM_FALLBACK_MODEL`(설정했을 때만) → Groq `openai/gpt-oss-120b`(키 있으면).
    - `gemini-3.5-flash`는 무료 등급에서 첫 응답이 64초 걸려(측정) 기본 체인에서 뺐음.
    - Groq 기본 모델 `llama-3.3-70b-versatile`은 Groq에서 없어짐 → `openai/gpt-oss-120b`(3개 비교 중 도구 호출·한국어·지어내지 않기 가장 정확).
    - 확인: 없는 모델 → Groq로 넘김 / 느린 모델 → 10초 뒤 Groq / `LLM_PROVIDER=groq`로 찬양 빠짐 후보 카드 정상.
    - ⚠️ **Groq 무료 등급은 분당 8,000토큰** — 질문 하나에 2,000~3,500토큰이라 Groq만으로는 **1분에 질문 2~3개**가 한계. 생각을 짧게(`reasoningEffort: low`, 숨김) 하고 한도에 걸리면 몇 초 기다렸다 다시 시도하게 했지만, 연달아 물으면 "An error occurred"가 날 수 있음. **Groq은 비상용**으로만 쓰고, 시연은 Gemini 기본 + 질문 사이에 여유.

**시호**
- [ ] **S4. 교환 요청 화면**: 상대 날짜 고르기 카드, 알림함 수락·거절 버튼(`요청id` 있는 알림).
  - 진행 (11/30): `read.ts`가 `요청id` → `Notification.requestId`, `교환요청` 탭 → `ClubSnapshot.swaps`(탭이 없으면 `[]`). 요청 카드("교환 요청 보내기" → "…의 답을 기다리는 중" → 결과), 알림함 "거절" / "수락하고 바꾸기"(`POST /api/swaps/{id}`) → 아침묵상 탭 두 칸 강조. 가짜 모드는 `lib/mock/swaps.ts`(sessionStorage)로 강바다 요청 → 권한결 수락까지. **남은 것: 진짜 시트로 요청 → 수락 → 두 칸 맞바뀜 확인.**
- [x] **S5. 이름 고정 풀기**: `Category` 고정 목록 → 연결된 시트 이름. 탭은 연결된 시트 개수만큼, 색은 연결된 시트 순서로 `cat-1~3`(4번째부터 반복). 알림함 `관련`은 시트 이름. 프롬프트에서 동아리 고유 용어 제거 확인(태해와 같이).
- [x] **S6. 문서함 화면**: 사이드바 "문서함" → 시트 패널 자리에 `snapshot.docs`를 분류별 묶음 + DocRow(`components/club/doc-row.tsx`, `docs-panel.tsx`). 가짜 모드도 동작.
  - 채팅: `tool-searchDocs` ok → 답 아래 DocRow 목록(`ChatPart` `{ type: "docs" }`, `lib/chat.ts`), ok:false → reason + suggestions 글자. 답 글자 속 http(s) 주소는 자동 링크(`rich-text.tsx`).
  - 프롬프트 6-1 변경(태해 영역): 답은 "○○를 찾았어요." 한 문장, url은 쓰지 않음 (화면이 문서 줄로 보여 줌). → T5 참고의 "아리랑 답에도 url이 한 줄로 들어감"은 이제 해당 없음.

**12/1 저녁 점검**: T4·S4·T5·S6이 끝났으면 12/2 시트 생성 착수, 아니면 시트 생성은 발표의 향후 계획으로.

### 12/2(수) — 시트 생성, 저녁 기능 동결

**태해**
- [x] **T8. 동방 예약** (`checkRoom`/`reserveRoom`) — 시간 남을 때만
  - 결과 (12/1): `lib/agent/tools/room.ts`(규칙) + 채팅 도구 `checkRoom`(조회) · `reserveRoom`(확인 카드) + `/api/chat/confirm` 예약 종류(`k: "reserve"`, 확인 때 다시 계산 → `executeAction` → `writeRoomCells`).
    - 규칙: 30분 칸이 **모두 비었을 때만** 칸마다 본인 이름. 이름·행사명이 하나라도 있으면 `{ ok:false, reason, suggestions: ["목 09:00~15:30", …] }`(같은 날 빈 시간, 같은 길이가 들어가는 곳 먼저). 30분 단위 아님·끝이 앞섬·09:00~20:30 밖·이번 주 지난 요일도 거절.
    - `check:tools` 35개(동방 5개). 진짜 시트 + Gemini: "목요일 3시 동방 비어?" → 빈 시간 안내 / "3시~4시 예약" → 장하늘과 겹쳐 거절 + 빈 시간 제안 / "3시~3시 반 예약" → 카드 → 확인 → 시트 목 15:00 = 김가람 → 같은 카드 다시 확인은 거절 → **확인 뒤 칸 되돌림**.
    - 화면(S3) 참고: 카드 part `tool-reserveRoom` → `ActionProposal`(`action.type = "reserve"`, `changedCells`에 `day`·`time`). 거절이면 `{ ok:false, reason, suggestions }`. 조회 `tool-checkRoom`은 `{ ok, label, day, requested?, busy, free }` — 글로 답하므로 그리지 않아도 됨.

**시호**
- [x] **T7. 시트 생성** (3.6, 날짜목록형) **(12/1 시호가 맡음)**: 서비스 계정으로 **새 파일** 대신 codev 소유 파일(`새시트파일`)에 **새 탭 추가**. 생성 후 `연결된 시트`에 한 줄 추가.
  - 결과 (12/1): `createSheet` 도구·확인 실행·되돌리기·reset-demo 정리. `check:tools` 30개. 구현 메모는 3.6. **남은 것: 진짜 시트에 실제로 만드는 확인(같이).**
- [x] **S7. 시트 생성 확인 카드**(기존 카드 재사용) + 새 탭이 패널에 생기는지 확인
  - 결과 (12/1): 카드(요약 줄·질문·맥락·첫 두 주 미리보기·"+ N일 더"·"시트 만들기"), 성공하면 바로 다시 읽고 새 탭으로 전환 + 답 아래 새 시트 DocRow. 진짜 모드 빠른 명령 추가. 가짜 모드는 `lib/mock/sheets.ts`(sessionStorage).
- [x] **S7-2. 화면 다듬기 (12/1 시호)**
  - 버그: 시트를 쓴 뒤 새로고침해야 바뀐 내용(새 탭)이 보이던 것 → `/api/sheets` 3초 캐시를 `lib/sheets/snapshot-cache.ts`(globalThis)로 옮기고, `/api/chat/confirm`·`/api/swaps/[id]` 끝(`finally`)과 교환 요청 만료 처리(`swap-store.ts`)에서 `invalidateSnapshot()`.
  - 버그: 아침묵상 탭을 열면 화면 전체가 위로 밀리던 것 → `scrollIntoView` 대신 시트 패널 상자만 `scrollTo`(`components/club/scroll-panel.ts`, 이번 주로·바뀐 칸으로 둘 다), 바깥 틀 `overflow-clip`.
  - 버그 (12/1 저녁): 진짜 모드 채팅이 "잠시 뒤 다시 시도해 주세요" → 원인은 **구글 시트 읽기 한도(서비스 계정당 분당 60회) 429**. 스냅샷 1번 = 시스템 1 + 연결된 시트 수(청소·기도가 생겨 6회)였고, 5초 polling 만으로 분당 72회.
    고침: 같은 파일의 시트는 batchGet 한 번(`readClubSnapshot`, 지금 5회) / 스냅샷 캐시 9초(`snapshot-cache.ts`, 화면 polling 은 5초 그대로, 남이 직접 고친 내용은 최대 ~10초 늦게) / `/api/chat` 도 같은 캐시를 쓰고 교환요청 탭은 만료 처리할 것이 있을 때만 다시 읽음 / `readSystem` 은 429 에 다시 읽지 않음(탭이 없을 때만) / 도구 예외는 `{ ok:false, reason }`으로 LLM 에 (`guardTools`) / 못 하는 일(시트 복사·배치표형 생성·동방 예약 …)은 프롬프트 6-3 대로 글로 답함 / 화면은 처리한 오류를 `console.warn`(Next 오류 표시 안 뜸)으로, 서버가 준 `{ error }` 문장을 답으로.
  - 버그: 채팅이 길거나 아침묵상 탭에서 브라우저 자체 스크롤이 생겨 화면이 올라가던 것 → 스크롤 상자 안 `sr-only`(absolute)가 페이지 기준으로 잡혀 문서 높이를 늘렸음. 바깥 틀 `relative h-dvh overflow-hidden` + 스크롤 상자마다 `relative` + `min-h-0`/`min-w-0`. 브라우저 탭 제목은 `page.tsx` `generateMetadata`로(화면 코드만으로는 "아리랑"으로 되돌아감). `cacheComponents`라 미리 그리기(prerender) 중에 시트를 읽으면 "Blocking Route" 오류 → `generateMetadata`에서 `await connection()` + 페이지에 빈 `RequestTimeMarker`(Suspense).
  - 로그인 알림 안내(채팅 맨 위, LLM 없음, `login-notice.tsx`), 알림함 빨간 숫자, 채팅 전송 비취, 시트 색(사이드바 막대·선택 탭 글자·밑줄), 브라우저 탭 아이콘·제목, 동기화 끊김 표시("연결이 끊겼어요 · N초 전 데이터", 빨간 띠는 없앰), 첫 로딩 틀, 사이드바 시트 줄 → 그 탭 열기, 탭 넘치면 가로 스크롤. 규칙은 DESIGN.md 2·5·6장.
- [ ] **S8. 시연 영상** 촬영 시작 (기능 동결 직후)

### 12/3(목)
- [ ] **S9. 발표자료, 결과물 설명서** 마무리 (사용한 AI 도구·오픈소스·출처, 역할 분담, 가짜 데이터 사용, 향후 계획: 사람별 시트 권한·다른 시트 종류 생성)
- [ ] 11:00 구글폼 제출 (마감 13:00)

### 같이
- [ ] 매일 저녁 `main`을 받아 둘이 같이 실행해 보기 (11/30, 12/1, 12/2)

### 끝난 것
- [x] 시트 패널, 채팅·확인 카드, 바뀐 칸 강조 (PR #6, #7)
- [x] 계정 선택 + 알림함 (PR #8)
- [x] T1. `GET /api/sheets` (PR #11, v0.3 형식)

## 3. 화면과 백엔드의 약속

공용 타입은 `lib/types.ts`. 바꿀 때는 상대에게 먼저 알리고 PR 설명에 적기.

### 3.1 `GET /api/sheets?clubId=bitsori` → `ClubSnapshot` (시호)
- `lib/mock/snapshot.ts`가 **정답 예시**. "오늘"은 항상 `settings.demoDate`.
- 아침묵상(날짜목록)은 `DutyBoard`로 표현: `slots = [{ role: "담당", seq: null }]`, `dates` = 목록의 날짜 전부, `applications = []`, `counts` = 사람별 횟수. 화면은 `sheet.kind === "날짜목록"`이면 세로 목록으로 그림.
- 동방은 `시트1` 하나, `RoomWeek.label` = G1. 행사명도 칸 값 그대로.
- 실패하면 `{ error }`와 500. 화면은 마지막 데이터를 그대로 보여줌.

### 3.2 `POST /api/chat` — 제안 먼저, 확인 후 실행 (태해)
- 요청 본문: AI SDK `messages` + `actor: DemoSession`.
- 시트를 바꾸는 일은 항상 **제안 도구 → 화면 확인 → 실행 도구** 두 단계. LLM이 확인 없이 시트를 쓰는 길이 없어야 함.
- **확인 방법 (11/30 태해 확정)**: AI SDK 도구 승인 기능은 쓰지 않음(설치된 v7에서 지원 중단 예정). 확인은 **별도 엔드포인트 `POST /api/chat/confirm`** — LLM을 거치지 않고 코드만 실행.
  - 요청: `{ proposalId, choice?, actor }` — `proposalId` = 카드의 `id`, `choice` = 후보 목록 카드에서 고른 이름
  - 응답 200: `{ action: AgentAction, reply: string }` — `action.ok`가 false면 실행 안 됨(`reason`에 사유). true면 시트·알림함 기록 완료 → `changedCells`로 칸 강조, `reply`를 채팅에 한 줄 표시
  - 응답 400/500: `{ error }`
  - 서버는 제안을 저장하지 않음: 무엇을 할지는 `proposalId` 안에 들어 있고, 확인 때 **시트를 새로 읽어 규칙 함수로 다시 계산**한 뒤 씀(그 사이 시트가 바뀌었으면 거절).
- **화면(useChat) 연결**: `DefaultChatTransport({ api: "/api/chat", body: { actor } })`. 패키지 `@ai-sdk/react`는 아직 설치 안 됨 → S1에서 추가(PR 설명에 이름 남기기).
  - 제안 도구 part 이름: `tool-listCandidates`(후보 목록, `candidates` 있음), `tool-prepareAssignmentNotice`(배치 알림), `tool-requestApplications`(신청 받기). `state === "output-available"`일 때 `output`이 `ActionProposal`이면 카드로, `{ ok: false, reason }`이면 글자로.
  - 조회 도구 `tool-getDuties`, `tool-findMember`는 화면에 그리지 않아도 됨(LLM이 결과를 글로 답함).
- 제안 도구 결과는 `lib/chat.ts`의 `ActionProposal` 모양(`action`, `overview`, `steps`, `question`, `context`) + 아래 3.3의 `candidates`.
- 시트를 안 바꾸는 답(조회)은 글자로. `**굵게**`는 화면이 굵게 표시.

### 3.3 찬양 빠짐: 후보 목록 → 대표 선택
```
"한별빛 12/8 찬양 못 한대"
 → listCandidates: 그날 그 역할로 신청 ∧ 그날 어느 자리에도 없음 → 배치 횟수 적은 순
 → 제안 카드: candidates = [{ name: "오은솔", count: 0 }, { name: "장하늘", count: 1 }]  (추천 문구·1순위 표시 없음)
 → 대표가 하나 고름 → 확인 → assignDuty → AgentAction(changedCells, notifications: 새 담당자 1건)
```
- `ActionProposal`에 `candidates?: { name: string; count: number }[]` 추가(시호가 `lib/chat.ts`에). 고른 이름은 확인 요청에 같이 보냄.
- 후보가 없으면 `ok: false`, `reason: "12/8에 싱어로 신청한 사람 중 비어 있는 사람이 없어요."`.
- 대표만 할 수 있음: `actor`의 직책이 대표(또는 임원)가 아니면 거절.

### 3.4 알림
- **같은 사람이 같은 날** 여러 시트·역할을 맡으면 1건으로 묶기 (12/8 서도담: 찬양 싱어 2 + 아침묵상). `관련`은 먼저 오는 하나, 문구에 역할 모두.
- 빠진 사람에게는 보내지 않음. 신청 받기 알림은 그 시트 신청 대상 전원에게 1건씩.
- 알림함 탭에 한 줄씩 추가. 화면은 polling으로 읽음. 알림함은 **담당 날짜별** 묶음.
- 문구는 LLM이 쓰되 날짜·역할·이름은 도구 결과 값을 그대로.

### 3.5 교환 요청 (12/1)
```
A(강바다): "12/10 아묵 못 해. 12/14랑 바꾸고 싶어"
 → requestSwap 제안 카드: "12/10 강바다 ↔ 12/14 권한결 교환을 요청할까요?" → A 확인
 → 교환요청 탭에 '대기' 줄 + 권한결에게 알림(요청id 포함)
B(권한결): 알림함에서 [수락] / [거절]  → POST /api/swaps/{id} { action: "accept" | "reject", actor }
 → 수락: 두 칸 맞바꿈 → 강바다·대표(김가람)에게 알림 / 거절: 강바다에게 알림
```
- 수락·거절은 LLM을 거치지 않는 코드 엔드포인트. 응답은 `AgentAction`(수락 시 `changedCells` 2칸).
- 만료: 읽을 때 `생성시각 + 24시간 < 지금`이고 `대기`면 `만료`로 바꾸고 A에게 알림.
- 상대가 본인이거나, 같은 날짜거나, 이미 `대기` 중인 요청이 있으면 거절.
- **구현 메모 (11/30 태해, 화면 S4용)**
  - 카드: 채팅 도구 `tool-requestSwap` → `ActionProposal`(`action.type = "swap"`). `action.changedCells`는 **수락되면 바뀔 두 칸 미리보기**, `notifications`는 상대에게 갈 알림 미리보기. 후보 고르기 없음(`candidates` 없음).
  - 확인: 기존 `POST /api/chat/confirm { proposalId, actor }` 그대로 → 응답 `{ action, reply, request }`. 이때 `action.changedCells = []`(칸은 아직 안 바뀜), `request` = 새로 만든 `SwapRequest`(상태 `대기`).
  - 수락·거절: `POST /api/swaps/{requestId} { action: "accept" | "reject", actor }` → `{ action, reply, request }`. 받은 사람(`request.to`) 본인만. 수락이면 `action.changedCells` 2칸으로 칸 강조.
  - 타입(`lib/types.ts`): `Notification.requestId?`, `SwapRequest`, `SWAP_STATUSES`, `AgentActionType`에 `"swap"` 추가.
  - **시호 부탁**: `read.ts`가 알림함 `요청id` 열을 `Notification.requestId`로 읽어 줘야 화면에 버튼을 그릴 수 있음. 이미 처리된 요청의 버튼을 숨기려면 `교환요청` 탭 상태도 필요 → 스냅샷에 넣을지, `/api/swaps` 응답으로만 처리할지 정하기.
  - 만료 처리는 채팅·확인·수락/거절 때 `교환요청` 탭을 읽으면서 함(`lib/agent/swap-store.ts`).
  - **정함 (11/30 시호)**: 교환요청 탭은 스냅샷에 넣는다 → `ClubSnapshot.swaps: SwapRequest[]`(시스템 시트 batchGet 에 탭 하나 추가, 시트에 적힌 상태 그대로). 화면은 `lib/swaps.ts` `swapStatusAt`으로 생성 후 24시간 지난 `대기`를 `만료`로 보고 버튼을 숨긴다(시트 기록은 지금처럼 서버가).

### 3.6 시트 생성 (12/2, 날짜목록형만)
```
운영자: "청소 당번표 만들어줘. 12월 월~목, 하루 한 명, 부원 전체 돌아가면서"
 → createSheet 제안 카드: 이름·종류(날짜목록)·변경 방식(당사자 교환)·기간·요일·첫 배치 미리보기
 → 확인 → 코드가 틀대로 탭 생성(A 월 표시, B "일 요일", C 이름) → 연결된 시트에 한 줄 추가
 → 화면 패널에 새 탭 (교환 요청도 그대로 동작)
```
- LLM은 설정값만 뽑음(이름, 기간, 요일, 대상). 표 모양과 첫 배치는 코드가 만듦(부원 순서대로 돌림).
- **구현 메모 (12/1 시호, T7·S7)**
  - 준비: 시스템 시트 `설정`에 `새시트파일`(생성 시트가 탭으로 들어갈 파일 ID), `연결된 시트`에 `탭` 열(빈칸 = 첫 탭). 진짜 시트에는 `scripts/setup-create-sheet.ts`로 반영함.
    타입: `ClubSettings.newSheetFileId?`, `LinkedSheet.tab?`. `read.ts`(날짜목록·타임테이블), `write.ts`(`writeDutyCell`·`writeRoomCells`의 `tab` 인자), `executeAction`(교환 수락 포함)이 탭이 있으면 그 탭을 씀.
  - 채팅 도구 `createSheet`(제안만): 입력 `name`(시트 이름 = 탭 이름), `category`(짧은 이름), `startDate`·`endDate`, `weekdays`(월~일), `members?`(없으면 부원 전체).
    규칙 함수 `lib/agent/tools/create-sheet.ts` `planCreateSheet`: 날짜 = 기간 중 고른 요일, 배치 = 대상을 순서대로 돌림.
    거절: 대표·임원 아님 / 이름·짧은 이름이 연결된 시트와 겹침 / 날짜 0일 또는 62일 초과 / 없는 부원 / 시작일이 시연기준일 연도가 아님(시트에 연도를 안 적으므로) / `새시트파일` 없음.
  - 카드: `ActionProposal`, `action.type = "createSheet"`, `action.newSheet: NewSheet`(`sheet` = 추가될 연결된 시트 줄, `items` = 날짜·이름 전부, `url` = "").
  - 확인: `POST /api/chat/confirm { proposalId, actor }` → 시트를 다시 읽어 같은 규칙으로 다시 계산 → `lib/sheets/create.ts`:
    addSheet(탭 이름 = 시트 이름) → 값(RAW, A "12월 청소 당번표" · B "1 화" · C 이름) → 서식(주마다 위 테두리, 열 너비) → `연결된 시트`에 한 줄(머리글 순서대로).
    중간에 실패하면 만든 탭을 지움. 응답 `{ action, reply }`, 성공이면 `action.newSheet.url` = `…/edit#gid=새 탭`.
  - 화면: 성공하면 스냅샷을 바로 다시 읽은 뒤 새 탭으로 전환, 답 아래 새 시트 DocRow. 만든 시트는 `당사자 교환`이라 교환 요청이 그대로 됨.
    확인 라우트가 끝에서 `/api/sheets` 캐시를 비우므로 바로 다시 읽으면 새 탭이 들어 있음(**시트를 쓰는 라우트를 새로 만들면 끝에서 `invalidateSnapshot()`을 부를 것**).
  - `npm run reset-demo`: `새시트파일`의 첫 탭 말고 다른 탭, `연결된 시트`의 처음 3줄 아래 줄을 지움.

## 4. 시연 시나리오 (완료 확인용)

시연 기준일 2026-12-08(화). seed/README.md와 같아요.

1. ✅ (11/30 확인) **시트 통합 표시**: 찬양·아침묵상·동방 탭이 진짜 시트 내용으로. 구글 시트 한 칸을 고치면 몇 초 안에 반영.
2. ✅ (11/30 확인) **찬양 빠짐** (김가람, 대표): "한별빛 12/8 찬양 못 한대" → 후보 목록(오은솔 0회, 장하늘 1회) → 오은솔 선택 → 시트 변경·강조 → 오은솔 계정 알림함에 1건, 한별빛에게는 없음.
3. ✅ (11/30 확인) **배치 알림 묶음**: "12/8 배치 알림 보내줘" → 서도담 계정에 찬양 싱어 2 + 아침묵상을 묶은 1건.
4. **교환 요청** (12/1): 강바다로 요청 → 권한결로 수락 → 아침묵상 12/10·12/14 맞바뀜 → 강바다·김가람에게 알림.
5. **문서 조회**: "입회원서 어딨어?" → 링크.
6. **시트 생성** (12/2): 운영자가 당번표 설명 → 확인 → 새 탭 생성.
7. (시간 남으면) **동방**: "목요일 3시~4시 예약" → 15:30 장하늘과 겹쳐 거절 + 빈 시간 제안.
