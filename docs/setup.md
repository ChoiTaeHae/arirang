# 개발 환경 세팅 (최초 1회)

## 0. 계정 준비 — codev 공용 구글 계정
제출 계획서의 "동아리 공용 계정에 시트와 서비스를 연결" 시나리오와 맞추고, 키·시트 소유권이 개인에게 묶이지 않도록 **팀 공용 구글 계정 1개**를 새로 만듭니다.
- 가짜 데이터 시트, Google Cloud 프로젝트(서비스 계정)는 이 공용 계정으로 만듭니다.
- 비밀번호는 Bitwarden 등 비밀번호 관리자로 둘이 공유하고 카톡 등에 평문으로 보내지 않습니다.

## 1. 프로젝트 생성 (태해, 저장소 첫 커밋)
```bash
npx create-next-app@latest arirang --typescript --tailwind --eslint --app --no-src-dir --import-alias "@/*"
# 추가 질문(Turbopack 등)이 나오면 기본값으로 진행
cd arirang
npx shadcn@latest init
npm install ai @ai-sdk/google @ai-sdk/groq googleapis zod
```
- 생성 후 `CLAUDE.md`, `docs/`, `.env.example`을 루트에 넣고 첫 커밋
- `.gitignore`에 `.env*`가 포함되어 있는지 확인 (`.env.example`만 예외로 커밋)

## 2. Google Sheets API — 서비스 계정 (태해)
1. 공용 계정으로 Google Cloud Console 접속 → 새 프로젝트 `arirang`
2. "API 및 서비스" → **Google Sheets API** 사용 설정 (회차 새 탭 생성까지 시트 API로 처리. 새 '파일'을 만들 일이 생기면 Drive API도 추가)
3. "사용자 인증 정보" → **서비스 계정** 생성 → 키 추가 → JSON 다운로드
4. JSON의 `client_email`, `private_key`를 `.env.local`에 입력
5. 가짜 데이터 시트마다 **공유 → 서비스 계정 이메일을 '편집자'로 추가**
6. JSON 파일은 저장소 밖에 보관, 시호에게는 비밀번호 관리자로 전달

## 3. LLM API 키 (둘 다 각자)
- **Gemini(기본)**: Google AI Studio → API 키 발급 → 무료 한도가 있는 **Flash 계열** 모델 ID 확인 → `LLM_MODEL`에 입력
- **Groq(예비)**: console.groq.com → API 키 발급 → 도구 호출 지원 모델 확인
- 각자 자기 키를 쓰면 한도가 따로라 개발 중 서로 한도를 소진하지 않음
- 시연 날 Gemini가 막히면 `LLM_PROVIDER=groq`로 바꿔 즉시 전환 → **12/1에 한 번 전환 테스트 필수**

## 4. Vercel 배포 (완료 — https://arirang-mocha.vercel.app)
1. vercel.com에서 GitHub 저장소 Import (빌드 설정 기본값)
2. Project Settings → Environment Variables에 `.env.local` 값 입력
   - `NEXT_PUBLIC_USE_MOCK`은 넣지 않음
   - `GOOGLE_PRIVATE_KEY`는 줄바꿈(`\n`) 포함 그대로
   - 값을 바꾼 뒤에는 Redeploy
3. `main`에 합칠 때마다 자동 배포
4. 시트 구조를 바꿀 때는 코드 합치기·배포 완료 → 시트 변경 순서 (옛 코드가 새 구조를 읽으면 화면이 깨짐)

## 5. 시연 대비 3중 백업
- 배포 URL (기본) / 노트북 로컬 실행 `npm run dev` (예비) / 시연 영상 (공고상 장비·네트워크 문제 시 작동 확인 수단)
