# DESIGN.md — 아리랑 화면 규칙

> 화면을 만들거나 고칠 때 **이 문서가 기준**이에요. Claude Code는 UI 작업 전에 반드시 이 파일을 읽고 따르세요.
> 토큰 값은 `app/globals.css`에 있고, 이 문서의 표와 같아야 해요. 둘 중 하나를 바꾸면 다른 쪽도 같이 고치세요.
> 원본: 「아리랑 디자인 시스템」, 화면 시안: 「아리랑 화면 시안」(동아리 메인, 첫 화면) — 시호의 Claude 아티팩트.

## 1. 원칙

1. **장식이 아니라 정보로 보여준다.** 숫자 카드, 아이콘 타일, 색 블록 대신 실제 일정과 이름을 보여준다. 시트에 없는 것(사진, 의미 없는 색)은 만들지 않는다.
2. **흰 바탕, 짧은 그림자, 작은 모서리.** 카드 = `bg-canvas shadow-card rounded-lg`(10px). 미색 바탕·큰 모서리·넓은 그림자 금지.
3. **색 하나에 뜻 하나.** 비취 = 아리에게 맡기거나 아리가 실행하는 버튼, 새로 들어오는 사람. `jade-50` = 방금 바뀐 칸. 시트 색(cat-1~3) = 글자·선택 탭 밑줄·사이드바 막대에만. 빨강 = 오류·읽지 않은 알림 숫자.
4. **강조는 색보다 굵기.** 내 차례, 오늘, 이번 주는 `text-ink` + 굵기(650~700)로.
5. **에이전트는 말로 설명하고, 사람이 확정한다.** 한 일은 한 줄 요약(과정은 펼쳐야 보임), 바뀌는 사람은 이름 칩 전 → 후, 확정은 사람이 누른다.

## 2. 색 (Tailwind 클래스)

| 역할 | 클래스 | 값 | 규칙 |
|---|---|---|---|
| 본문 바탕, 카드 | `bg-canvas` | #ffffff | |
| 사이드바 | `bg-sidebar-bg` | #f6f6f7 | 오른쪽 `border-r border-line` |
| 요약 줄, 표 머리글, 말풍선 | `bg-surface-muted` | #f4f4f5 | |
| hover, 선택된 사이드바 항목 | `bg-hover` | #ececee | 선택 항목 글자는 `text-ink font-[650]` |
| 선 | `border-line` / `border-line-strong` | #e6e6e9 / #d4d4d8 | 입력창·칩 외곽은 strong |
| 글자 | `text-ink` / `text-ink-secondary` / `text-ink-muted` | #1c1c1e / #5b5b61 / #6b6b71 | 투명도로 회색 만들지 않기 |
| 일반 주요 버튼 | `bg-fill-primary text-on-primary shadow-press` | #1c1c1e | 로그인, 저장. 화면당 1개 |
| 아리 버튼 | `bg-jade-600 hover:bg-jade-800 text-on-primary shadow-press` | #386652 | **아리에게 맡기거나 아리가 실행하는 버튼(전송·실행) 전용**: 채팅 전송, 변경하고 알림 보내기, 시트 만들기, 수락하고 바꾸기 |
| 방금 바뀐 칸 | `bg-jade-50 text-jade-800 font-bold` + `ring-[1.5px] ring-inset ring-jade-600` | #eef8f3 | 3초 뒤 0.6초에 걸쳐 원래대로(6장 DutyTable). 다른 뜻으로 쓰지 않기 |
| 포커스 | (전역) `outline 2px jade-400` | #76a48f | globals.css에 이미 적용 |
| 시트 색 | `text-cat-1` · `text-cat-2` · `text-cat-3` (시트) · `text-notice` 알림 | #7c2d4c / #6f430b / #164a7a | 시트 이름이 아니라 **연결된 시트 순서**로 배정(1번째 시트 cat-1 …, 4번째부터 다시 cat-1). `sheetTone()`/`categoryTone()`(`lib/linked-sheets.ts`)으로만 고른다. 쓰는 곳은 셋뿐: 섞인 목록의 카테고리 글자, 시트 패널 **선택된 탭의 글자·2px 밑줄**(`border-cat-N`), 사이드바 "연결된 시트" 줄 앞 **3px×12px 둥근 막대**(`bg-cat-N`). **바탕색으로 깔지 않고 다른 곳에 쓰지 않기** |
| 오류 | `text-danger` = `text-danger-fg` / `bg-danger-bg` | #b42318 / #fdecea | 동기화 끊김 글자, 실행 실패 사유 |
| 읽지 않은 알림 숫자 | `bg-danger-fg text-white` | #b42318 | 사이드바 알림함 숫자 동그라미에만 (6장 Sidebar) |

## 3. 글꼴

- **SUIT Variable** 하나(`app/fonts`, `next/font/local`). 다른 글꼴(Pretendard, Inter, Geist, 명조체) 추가 금지.
- 크기: 인사말 30/38 800 · 제목 20/28 750 · 카드 질문 17/24 700 · **본문 15/23 450** · 이름·라벨·버튼 14~15 650 · 캡션 13/18 450.
- **12px 이하 금지.** SUIT는 `tabular-nums`를 쓰지 않는다(숫자 1이 벌어짐). 제목 `tracking-[-0.02em]`.

## 4. 줄바꿈 (모든 화면 공통, 반드시)

- 전역 `word-break: keep-all`은 globals.css에 이미 있음. 끄지 말 것.
- 사람 이름, 시간, 버튼 문구, 이름 칩, 표 칸, "싱어 1" 같은 역할: `whitespace-nowrap`.
- 여러 칸 묶음은 고정 개수 대신 `grid-cols-[repeat(auto-fit,minmax(300px,1fr))]`.
- 표는 `<div class="overflow-x-auto">`로 감싸고 표에 `min-w-[520px]`.

## 5. 레이아웃

- **사이드바** 240px: 동아리 전환 → 검색 → 홈 · 알림함 · 문서함 → "연결된 시트" 목록 → 맨 아래 내 이름·권한.
- **상단 바** 56px: 제목(20 750) + 오른쪽 "N초 전 동기화"(캡션 `text-ink-muted`) + "구글 시트에서 열기"(텍스트 버튼).
  - `/api/sheets` 읽기가 실패하면 그 자리에 `text-danger-fg` "연결이 끊겼어요 · N초 전 데이터"(N = 마지막으로 받은 때, 사유는 `title`). 다시 성공하면 원래대로. 따로 빨간 띠를 깔지 않는다.
  - 처음 불러오는 동안은 화면 틀(사이드바·상단 바·채팅 자리)을 두고 시트 패널 자리에 "시트를 불러오는 중"(`text-ink-muted`).
- **브라우저 탭**: 아이콘 `app/icon.png`(512px)·`app/apple-icon.png`(180px) = 캐릭터 아이콘. 제목은 첫 화면 "아리랑", 동아리 메인 "아리랑 · {동아리 이름}".
- **캐릭터 '아리'**: 청자색 아기 도깨비(뿔 하나). 서비스 이름은 '아리랑'(= '아리'랑 함께), 에이전트·캐릭터 이름은 '아리'. 화면 문구에서 에이전트를 부를 때는 '아리'(예: "아리에게 부탁하기"), 서비스·브라우저 탭 제목은 '아리랑'. 파일은 그림 그대로 쓰는 PNG 하나뿐이다 — `public/mascot/ari.png`(576px, 둥근 사각형 바깥 투명, 외곽선 없는 시안), 작게 쓸 때 `public/mascot/ari-96.png`. 색을 바꾸거나 다시 그리지 않고, 테두리·그림자를 덧대지 않는다. 쓰는 곳: 브라우저 탭, 첫 화면(계정 선택) 로고(72px), 채팅에서 아리 말풍선 앞 프로필(28px, 연속된 아리 메시지는 첫 메시지에만 — 뒤 메시지는 같은 폭을 비워 줄 맞춤), 사이드바 동아리 이름 앞 작은 로고(22px), 발표자료 표지. 시안은 Google Gemini로 생성(결과물 설명서에 명시).
- **동아리 메인**: 왼쪽 채팅 440px + 오른쪽 시트 패널(탭: 연결된 시트 순서대로 배치표·날짜목록 다음 타임테이블, 이름은 시트 짧은 이름 — 빛소리 예: 찬양 · 아침묵상 · 동방. 선택 탭은 그 시트 색 글자 650 + 아래 2px 그 시트 색 밑줄. 탭이 넘치면 한 줄 가로 스크롤(스크롤바 숨김), 선택된 탭이 보이게 탭 줄만 옮긴다). 좁으면 위아래로 쌓임.
- **스크롤**: 브라우저 자체 스크롤은 없다. 바깥 틀 = `relative flex h-dvh overflow-hidden`, 그 안의 flex 자식은 세로로 나뉘면 `min-h-0`, 가로로 나뉘면 `min-w-0`. 스크롤은 채팅 메시지 목록·시트 패널(`data-scroll-panel`)·알림함·문서함·사이드바·탭 줄 안에서만이고, **스크롤 상자에는 `relative`를 붙인다**(안의 `sr-only`가 `position:absolute`라 위치 잡힌 조상이 없으면 페이지 기준으로 잡혀 문서 높이를 늘림 → 화면 전체가 올라감). 확인: 어느 화면에서든 `document.scrollingElement.scrollHeight - innerHeight === 0`. 코드로 스크롤할 때 `scrollIntoView`를 쓰지 않고 그 상자만 `scrollTo`(`components/club/scroll-panel.ts`) — `scrollIntoView`는 바깥 화면까지 밀어 올린다.
- **첫 화면**: 날짜 → 인사말 → 한 줄 요약 → 이번 주 일정표 → (최근 알림 | 내 동아리) 두 열.
- 본문 최대 폭 980px(첫 화면), 좌우 여백 32px.

## 6. 컴포넌트

**Button**
- 채워진 버튼 = 단색 + `shadow-press`(아래 2px). 높이 38~44px, `rounded-md`, 14px 650. **그라데이션·광택 금지.**
- 보조 동작(다른 사람 고르기, 취소) = 테두리·배경 없는 텍스트 버튼 `text-ink-secondary`, hover 때만 `bg-hover`.
- 비활성 버튼은 투명도(opacity)로 흐리게 하지 않는다. 배경 없이 `text-ink-muted`.
- 채팅 전송 = 아리 버튼(`bg-jade-600 hover:bg-jade-800 text-white shadow-press`). 입력이 비면(또는 답을 기다리는 중) 배경 없이 `text-ink-muted`.
- 빠른 명령(채팅 입력창 위) = 흰 바탕 + `ring-1 ring-line-strong` 알약, 13px 650. 한 줄(`flex-nowrap`), 넘치면 가로 스크롤(스크롤바 숨김).

**Sidebar**
- 메뉴 줄 h-9 14px. 선택 = `bg-hover text-ink font-[650]`.
- **알림함**: 읽지 않은 알림이 있으면 선택되지 않아도 "알림함" 글자 `font-[650] text-ink`, 오른쪽에 숫자 빨간 동그라미(`bg-danger-fg text-white` 13px 700, 높이·최소 폭 20px, `rounded-full`). 없으면 숫자 없음.
- **연결된 시트** 줄: 앞에 시트 색 3px×12px 둥근 막대 + 시트 이름. 누르면 그 시트 탭이 열린다(문서함·알림함을 보던 중이어도 홈으로). 시트 패널에 열린 시트 줄은 `bg-hover text-ink font-[650]`.

**로그인 알림 안내** (채팅 맨 위, `components/club/login-notice.tsx`)
- 로그인·계정 전환 때 읽지 않은 알림이 있으면 그 계정 대화 맨 위에 아리 메시지 한 번: "**{이름}님, 새 알림 N건이 있어요.**"(N = 읽지 않은 알림 전체) + 가장 최근 알림 한 줄(`text-ink-secondary`; 교환 요청이면 "{요청자}가 {날짜} 교환을 요청했어요.") + 아래 "알림 안내 버튼" "알림함 열기".
- **알림 안내 버튼**: 채운 일반 버튼의 작은 크기 — `bg-fill-primary hover:bg-fill-primary-hover text-white shadow-press h-8 px-3 rounded-md text-sm font-[650]`, 왼쪽 정렬. 아리에게 맡기는 일이 아니라 화면 이동이라 비취를 쓰지 않는다. 이 안내 메시지에만 쓴다.
- LLM을 부르지 않는 화면 코드. 안내한 알림 id는 계정별로 기억(sessionStorage)해서 같은 알림으로 다시 안내하지 않는다.

**NameChip** (사람 표시. 아바타 만들지 않기)
- 기본: `h-[30px] px-3 rounded-full ring-1 ring-inset ring-line-strong text-ink text-sm font-[650]`
- 빠짐: `text-ink-muted line-through ring-line` / 들어옴: `ring-[1.5px] ring-jade-600 text-jade-800`
- 전 → 후 사이 선 화살표 아이콘 16px `text-ink-muted`.

**AgentActionCard** (에이전트가 시트를 바꾸기 전 확인)
- `bg-canvas shadow-card rounded-lg overflow-hidden`. **연한 색 채움 + 색 테두리 금지.**
- 맨 위 요약 줄 `bg-surface-muted px-5 py-2.5 text-[13px] text-ink-secondary`: "찬양 시트에서 **바꿀 수 있는 2명**을 찾았어요" + 오른쪽 "과정 보기 ⌄"(펼치면 단계 목록).
- 질문 17px 700 → 맥락 한 줄 → NameChip 전 → 후 → 근거 문장(핵심만 `text-ink font-[650]`) → 버튼 줄(텍스트 버튼 + 비취 실행 버튼, 오른쪽 정렬, 넘치면 줄바꿈).
- 데이터: `lib/types.ts`의 `AgentAction`(`summary`, `reason`, `changedCells`).
- **알림만 보내는 카드**(배치 알림·신청 받기, `changedCells`가 비어 있음): 칩 줄 없음, 버튼 줄은 "취소" + "알림 보내기"(비취), 끝나면 "알림을 보냈어요."
- 실행 중에는 실행 버튼이 "처리 중…"(`bg-jade-400`, 누를 수 없음). 서버가 실행하지 않으면(`action.ok = false`) 카드에 "실행하지 못했어요.", 사유는 아리 답으로.
- **후보 중에서 고르기** (`lib/chat.ts` `ActionProposal.candidates`가 있을 때, tasks.md 3.3):
  - 요약 줄·과정 보기·질문("…을 누구로 바꿀까요?")·맥락은 같다. 칩 줄은 빠지는 사람(취소선) → 고른 사람. 고르기 전에는 화살표 오른쪽에 "고르세요"(`text-ink-muted`)만.
  - 후보 목록: 카드 안에 가로선으로 나뉜 줄(`divide-y divide-line border-y border-line`). 한 줄 = 이름 15px 650 + 오른쪽 "N회"(`text-ink-secondary`). 순서는 도구가 준 그대로(배치 횟수 적은 순).
  - 줄 전체가 버튼(`role="radio"`, 묶음은 `radiogroup`, ↑↓로 옮기며 고름). hover `bg-hover`. 고른 줄은 `ring-[1.5px] ring-inset ring-jade-600` 상자(`rounded-md`, 좌우를 카드 안쪽으로 4px 들임, 가로선은 줄 끝까지) + 글자 색만 `text-jade-800`(이름은 그대로 650, NameChip 들어옴과 같은 표현). **줄마다 색 바탕·카드 만들지 않기.**
  - **처음엔 아무도 선택하지 않는다**(미리 선택 = 추천). 1순위 표시·"추천" 문구 없음. 고르기 전 실행 버튼은 배경 없이 `text-ink-muted`.
  - 버튼 줄: "취소"(텍스트 버튼) + "변경하고 알림 보내기"(비취). "다른 사람 고르기"는 이 모양에서 쓰지 않는다. 고른 이름은 확인 요청에 같이 보낸다.
- **교환 요청 카드** (`action.type === "swap"`, `candidates` 없음, tasks.md 3.5): 날짜목록(당사자 교환) 시트에서 요청자가 상대에게 보내는 요청.
  - 칩 줄 = "요청자 날짜 ⇄ 상대 날짜": 기본 NameChip + 날짜 "12/10 (목)"(14px `text-ink-secondary`), 가운데 `ArrowLeftRight` 16px `text-ink-muted`. 아직 바뀌지 않았으므로 취소선·비취 칩을 쓰지 않는다.
  - 버튼 줄: "취소"(텍스트 버튼) + "교환 요청 보내기"(비취). 보낸 뒤 버튼 자리에 "{상대}의 답을 기다리는 중"(`text-ink-muted`) → 스냅샷 `swaps`의 상태가 바뀌면 "{상대}이 수락해서 바뀌었어요." / "{상대}이 거절했어요." / "답이 없어 만료됐어요."로 바꾼다.

- **시트 생성 카드** (`action.type === "createSheet"`, `action.newSheet`, tasks.md 3.6): 날짜목록형 시트를 새로 만들기 전 확인.
  - 요약 줄 "**12월 월~목 19일**, 하루 한 명씩 돌아가며 배치해요", 질문 "{시트 이름} 시트를 만들까요?", 맥락 "종류: 날짜목록 · 바꾸는 방식: 당사자 교환".
  - 칩 줄 대신 **첫 두 주 미리보기**: DateList 줄 모양(날짜 "12/1 (화)" 14px `text-ink-secondary` | 이름 15px 650), 가로선만(`divide-y divide-line border-y border-line`). 카드 안이라 주마다 카드로 나누지 않는다. 나머지는 아래 "+ N일 더"(14px `text-ink-muted`).
  - 버튼 줄: "취소"(텍스트 버튼) + "시트 만들기"(비취). 끝나면 "시트를 만들었어요." / 취소하면 "만들지 않기로 했어요."
  - 만들면: 스냅샷을 바로 다시 읽고 새 탭으로 전환(새 탭이 들어온 뒤에 전환해서 첫 탭이 잠깐 보이지 않게). 아리 답 아래에 새 시트 **DocRow**(링크 = 새 탭 주소 `…/edit#gid=`, 가짜 모드는 링크 없음).

- **동방 예약 카드** (`action.type === "reserve"`, 타임테이블): 빈 시간에 예약하기 전 확인. 겹치면 카드 없이 아리 답으로 거절 + 같은 날 빈 시간 제안.
  - 칩 줄 대신 **한 줄 미리보기**: "{요일} {첫 칸 시각}~{끝 시각}"(14px `text-ink-secondary`) + 예약자 NameChip 들어옴 하나. 끝 시각 = 마지막 칸 + 30분. 30분 칸마다 칩을 반복하지 않는다.
  - 버튼 줄: "취소"(텍스트 버튼) + "예약하기"(비취). 끝나면 "예약했어요." / 취소하면 "예약하지 않기로 했어요."

**DutyTable** (배치표: 역할 × 날짜)
- 외곽 `shadow-card rounded-lg`, 머리글 `bg-surface-muted text-[13px] font-[650] text-ink-secondary`, 이번 주 열 머리글만 `text-ink font-bold`.
- 가로선만. 세로선·줄무늬 없음. 역할 14px `text-ink-secondary`, 이름 15px 650, 빈칸 "미배치" `text-ink-muted`.
- **바뀐 칸** (동방 타임테이블 블록도 같은 규칙, 칸 높이는 바뀌지 않게 `overflow-hidden`):
  1. 이름 바뀜 약 0.75초: 이전 이름 취소선 + `text-ink-muted` → 0.4초 뒤 이전 이름은 위로 18px 올라가며 사라지고, 새 이름은 아래 18px에서 올라옴(0.35초 ease-out, `animate-cell-out` / `animate-cell-in`).
  2. 강조 3초: `bg-jade-50 text-jade-800 font-bold` + `ring-[1.5px] ring-inset ring-jade-600`(NameChip "들어옴"과 같은 표현). 이후 0.6초에 걸쳐 원래대로.
  3. 바뀐 시트 탭으로 자동 전환하고 바뀐 칸이 보이게 스크롤.
  4. `prefers-reduced-motion`이면 움직임 없이 색 강조만.

- **동방 행사명**: 부원 이름이 아닌 칸(행사명, 예: 기도회)도 같은 `bg-surface-muted` 블록. 글자만 `font-normal text-ink-secondary`(사람 예약은 650 `text-ink`). 다른 색·아이콘으로 구분하지 않기.

**DateList** (날짜목록형 시트: 아침묵상, `sheet.kind === "날짜목록"`)
- 세로 목록. **주(월요일 시작)마다 묶음**, 묶음 제목 "12월 2주차" 13px 650 `text-ink-muted`(주의 목요일이 속한 달로 셈 = 동방 G1과 같음).
- **주마다 별도 카드로 묶는다**(`shadow-card rounded-lg` 목록 하나씩). 8장 금지 목록의 "같은 크기 블록 카드 나열"의 예외: 주 단위 구분이 시트 원본의 주별 테두리와 같은 뜻이라서.
- 줄 = 날짜 "12/8 (화)"(14px) | 이름(15px), 가로선만. 빈칸 "미배치" `text-ink-muted`.
- **이번 주 묶음만** `text-ink` + 이름 650. 다른 주는 `text-ink-secondary`, 이름 450. 탭을 열면 이번 주 묶음이 보이게 스크롤.
- 바뀐 칸 애니메이션·강조는 DutyTable과 같은 규칙(위 1~4, 이름 칸에만).

**WeekAgenda** (첫 화면 이번 주 일정)
- 흰 패널 `shadow-card rounded-lg p-6`. 날짜 머리줄 13px 700(오늘만 `text-ink` + "오늘").
- 행 `grid-cols-[52px_minmax(0,1fr)_auto]`: 시간 · 카테고리 색 글자 + 내용 · 사람.
- **내 차례는 색이 아니라 굵기**: 행 전체 `text-ink`, 내용 650, "나" 700. 남의 일정은 `text-ink-secondary`.
- 날짜 묶음은 `auto-fit minmax(300px,1fr)`. 일정 없는 주: "이번 주에는 맡은 일이 없어요."

**Category** (카테고리 표시는 두 방식뿐)
- 섞인 목록(일정표, 최근 알림): 줄 맨 앞 색 글자 13px 700 `categoryTone(snapshot, category)`(= `text-cat-1` 등), 바탕 없음. 글자는 시트 짧은 이름(`관련`).
- 문서함: 분류별 묶음 제목 13px 650 `text-ink-muted`(순서는 `DOC_KINDS`: 서류 · 시트 · 공지), 항목엔 태그 없음. 항목은 아래 **DocRow**, 줄 아래 글자는 분류 대신 설명. 문서가 없으면 "문서함에 등록된 문서가 없어요."

**DocRow** (문서 한 줄: 문서함 화면, 채팅 searchDocs 결과)
- 한 줄 = 제목 15px 650 `text-ink` + 아래 분류 13px `text-ink-muted` · 오른쪽 "열기" 14px 650 `text-ink-secondary` + `ExternalLink` 16px.
- **줄 전체가 새 탭 링크**(`target="_blank" rel="noopener noreferrer"`, 전체 주소는 `title`). hover `bg-hover rounded-md`.
- 링크가 비면 "열기" 자리에 "아직 링크가 없어요"(13px `text-ink-muted`), 누를 수 없음(링크로 만들지 않음).
- 목록은 가로선으로만 나눈다(`divide-y divide-line border-y border-line`). **줄마다 색 바탕·카드 만들지 않기.**
- 채팅: `tool-searchDocs`가 `ok`면 아리 답("**입회원서**를 찾았어요." 한 문장, 주소 없음) 아래에 DocRow 목록. `ok: false`면 `reason`과 문서함 목록(`suggestions` 제목)을 글자로.
- 시트 생성 뒤: 아리 답 아래에 만든 시트 한 줄(분류 "시트").

**링크** (아리 답 글자 속 주소, `rich-text.tsx`)
- http(s) 주소는 자동으로 링크: `text-ink underline decoration-line-strong hover:decoration-ink`, 새 탭(`target="_blank" rel="noopener noreferrer"`).
- 화면에는 `https://`·`www.`을 뗀 도메인 + 앞부분만, 32자를 넘으면 …로 줄임. 전체 주소는 `title`. 주소 끝 문장부호(마침표·쉼표)는 링크에 넣지 않는다.
- 비취·파란 글자로 링크를 칠하지 않는다(비취는 아리 버튼 전용).
- 알림함: **담당 날짜별 묶음**(제목 "12/8 (화)" 13px 650 `text-ink-muted`), 항목엔 태그 없음. 같은 날 여러 역할이 알림 1건으로 묶여 오기 때문. 항목 = 알림 문구 + 보낸 시각(캡션), 읽지 않은 알림은 문구를 `font-[650]`. 알림이 없으면 "아직 받은 알림이 없어요."
  - **교환 요청 알림** (`requestId`가 있음): 스냅샷 `swaps`에서 그 요청이 `대기`일 때만 문구 아래 오른쪽 정렬로 "거절"(텍스트 버튼) + "수락하고 바꾸기"(비취). 누른 버튼은 "처리 중…"(수락은 `bg-jade-400`), 그동안 다른 버튼은 막는다. 실행하지 못하면 사유를 버튼 아래 13px `text-danger`.
  - `대기`가 아니면 버튼 대신 "수락함 · 바뀌었어요" / "거절함" / "만료됨" / "취소됨"(13px `text-ink-muted`). **색 배지·바탕을 쓰지 않는다.** 생성 후 24시간이 지난 `대기`는 시트에 적히기 전이라도 "만료됨"으로 본다(`lib/swaps.ts`).
  - 수락하면 바뀐 시트 탭으로 전환해 두 칸에 바뀐 칸 애니메이션(DutyTable 1~4)을 보여 주고 스냅샷을 바로 다시 읽는다.

## 7. 문구

- 해요체, 짧게. 느낌표·이모지 없음.
- 실행 버튼은 결과까지: "변경하고 알림 보내기".
- **아리는 추천하지 않는다(후보는 사실만).** "가장 적은", "추천", "1순위" 같은 말로 사람을 고르지 않고, 신청 여부·그날 자리·배치 횟수 같은 사실만 보여 준다. 고르는 건 대표(또는 당사자).
- 사실 중 핵심은 문장 속 굵게: "찬양 시트에서 **바꿀 수 있는 2명**을 찾았어요."
- 아이콘은 `lucide-react` 선 아이콘 16px, 꼭 필요한 곳에만.

## 8. 금지 목록 (AI 티)

- 보라·남색 그라데이션, 광택 그라데이션 버튼, 유리 효과, 넓게 퍼지는 그림자
- 그라데이션 원 안의 이니셜 아바타
- 같은 크기 색 블록 카드 나열, "아이콘 타일 + 큰 숫자 + 캡션" 카드
- 연한 색 바탕 알약 태그, 연한 채움 + 같은 색 테두리 카드, 한쪽만 두꺼운 테두리
- 상태 앞 장식용 점, 체크 아이콘이 줄지은 진행 단계 띠
- 미색 바탕, 일반 카드 모서리 12px 초과
- Tailwind 기본 `teal`·`emerald`·`indigo`·`violet` 팔레트 직접 사용 (`bg-teal-600` 등) — 반드시 위 토큰 클래스만
- 12px 이하 글씨, 단어 중간 줄바꿈
