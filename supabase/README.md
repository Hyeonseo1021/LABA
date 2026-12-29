# LABA 백엔드

연구 아카이브의 DB 구조, 열람 권한, API입니다. Supabase 무료 요금제를 기준으로 합니다.

- `migrations/`: 테이블과 열람 권한
- `functions/api/`: 앱이 호출하는 API
- `tests/`: 인터넷이나 Supabase 계정 없이 실행하는 테스트

## 현재 범위

계정, 연구실, 초대, 프로필은 앱과 연결되어 있습니다. 연구 아카이브는 로그인 세션으로 Supabase RPC와 비공개 Storage를 호출합니다. 아래 Edge Function의 기존 조회 경로도 유지합니다. 앱 사용자는 테이블에 직접 쓸 수 없고, 규칙을 검사하는 DB 함수로만 저장합니다.

| 요청 | 내용 |
| --- | --- |
| `GET /api/me` | 내 연구실과 구성원 |
| `POST /api/labs` | 연구실 만들기 |
| `PUT /api/labs/{labId}/profile` | 내 프로필 저장 |
| `POST /api/labs/{labId}/invites` | 초대 코드 발급. 권한은 `member` 또는 `admin` |
| `POST /api/invites/accept` | `code`로 연구실 참여 |
| `GET /api/labs` | 내가 속한 연구실 |
| `GET /api/labs/{labId}/projects` | 사업과 연구 |
| `GET /api/labs/{labId}/items` | 볼 수 있는 자료 목록. `studyId`, `page` 지정 가능 |
| `GET /api/labs/{labId}/items/{itemId}` | 자료 상세 |

내부 문서는 제목과 분류, 소속 연구, 등록자, 날짜, 열람 대상만 저장합니다. 설명, 경로, 파일 정보, 댓글은 DB가 거부합니다.

## 초대 코드

신규 설치 시 전체 마이그레이션을 적용합니다. 기존 서버에서는 먼저 `api` 함수를 배포하고 `20261228020000_code_only_invites.sql`을 적용합니다. 이전 앱이 로그인할 수 있도록 `GET /api/me`는 `invites: []`를 유지합니다. 기존 이메일 초대 기록은 보존하며 조회·등록·수락·거절 기능은 종료했습니다.

대표자와 관리자는 구성원용 코드를 만들 수 있고, 관리자용 코드는 대표자만 만들 수 있습니다. 코드는 연구실과 권한별로 1개씩 발급하며 7일 후 만료됩니다. 새 코드는 같은 권한의 이전 코드만 교체합니다. 구성원용은 여러 계정이 사용할 수 있으며 관리자용은 첫 참여가 성공하면 소진됩니다. 사용 중인 구성원용 코드를 포함해 변경 전 코드의 원래 만료일은 유지됩니다.

## 연구 아카이브

기존 프로젝트에서는 새 버전 경로를 읽을 수 있도록 `archive-download` 함수를 먼저 업데이트합니다. 이어서 아래 마이그레이션을 순서대로 적용하고 앱을 업데이트합니다. 첫 번째 파일이 추가하는 `planned` 상태를 사용할 때는 해당 마이그레이션이 커밋된 뒤여야 합니다.

1. `20261229000000_archive_folders.sql` — 사업·연구별 생성과 편집, 책임자와 멤버 검증
2. `20261229010000_archive_reviews.sql` — 기존 검토 요청을 이력으로 옮기고 응답·수정본·댓글 지원
3. `20261229020000_archive_moves_trash.sql` — 위치 이동, 삭제 만료일, 새 목록 응답

세 파일과 함수를 한 묶음으로 배포하세요. 최초 버전은 기존 저장 경로를 유지합니다. 수정본만 자료 UUID 아래에 버전 UUID를 추가합니다. 과거 버전도 매번 현재 열람 범위를 검사합니다. 만료 시각부터 DB가 복구를 거절하고, 등록자 계정의 다음 목록 갱신에서 원본과 행을 정리합니다. 별도 예약 작업은 없습니다.

원본 다운로드와 미리보기는 `archive-download` Edge Function에 POST로 요청합니다. 기존 프로젝트를 업데이트할 때는 이 함수를 배포한 뒤 `20261228010000_archive_download.sql`을 적용하고 앱도 업데이트하세요. 이전 앱의 Storage 직접 다운로드는 차단됩니다.

| RPC | 역할 |
| --- | --- |
| `archive_workspace` | 현재 계정의 RLS로 구성원, 연구 참여자, 자료, 댓글, 최신 파일 정보와 내 휴지통 조회 |
| `archive_save_project` / `archive_save_study` | 사업과 연구 생성·변경, 기간·참여자·담당자 검증 |
| `archive_add_study` | 구버전 호환용 사업·연구 등록 |
| `archive_add_item` | 자료와 업로드한 파일의 첫 버전을 한 트랜잭션에서 등록 |
| `archive_feedback` / `archive_comment` | 버전별 의견·답글·해결 처리와 구버전 댓글 |
| `archive_review` / `archive_respond` / `archive_revise` | 검토 요청, 대상자 응답, 수정본 저장과 재검토 |
| `archive_move` | 현재 위치와 참여 권한을 확인하고 연구 간 이동 |
| `archive_trash` | 등록자에 한해 이동, 복구, 영구 삭제 준비와 완료 |
| `archive_download_key` | 사용자 RLS와 자료·버전·삭제 상태를 확인하고 원본 위치를 반환 |

원본은 `archive/{연구실 UUID}/{등록자 UUID}/{자료 UUID}`에 최대 50MB로 저장합니다. 서버는 매 요청마다 사용자 세션으로 자료 권한을 확인하고, 승인된 경로의 원본만 관리자 클라이언트로 읽어 캐시 금지 응답으로 전송합니다. 파일 경로를 입력받거나 서명 URL을 발급하지 않습니다.

Storage에서 앱의 SELECT 권한은 `storage.object.delete_many`에만 적용됩니다. 업로드가 실패한 원본이나 영구 삭제를 시작한 본인 원본만 제거할 수 있습니다. 영구 삭제는 복구를 먼저 잠그고 Storage API로 파일을 제거한 뒤 DB에서 원본이 사라졌는지 확인합니다. 중단된 삭제는 휴지통 비우기로 재시도합니다.

## 테스트

React 화면 테스트는 저장소 루트의 Vite와 jsdom을 함께 사용합니다. 루트에서도 먼저 `npm install`을 실행하세요.

```bash
cd supabase
npm install
npm run check
npm test
```

## Supabase 프로젝트에 적용

저장소의 맨 위 폴더에서 실행합니다. `<프로젝트 ID>`는 Supabase 프로젝트 설정에 있습니다.

```bash
npx supabase@3 login
npx supabase@3 link --project-ref <프로젝트 ID>
npx supabase@3 functions deploy archive-download --use-api
npx supabase@3 db push --remote --dry-run
npx supabase@3 db push --remote
npx supabase@3 config diff
npx supabase@3 config push
npx supabase@3 functions deploy api --use-api
```

## 인증번호 메일 설정 (관리자 PC에서 한 번)

Supabase 기본 메일은 팀원 주소에만 발송됩니다. 일반 사용자가 가입하려면 [외부 SMTP](https://supabase.com/docs/guides/auth/auth-smtp)를 먼저 연결하세요. 발신자는 무료 Gmail 계정을 쓰고, 수신자는 평소 쓰던 이메일을 사용합니다. 인증 메일에 발신 주소가 보이므로 LABA 전용 Gmail을 권장합니다.

1. 발신 계정에서 [Google 2단계 인증](https://myaccount.google.com/signinoptions/two-step-verification)을 설정하고 [앱 비밀번호](https://myaccount.google.com/apppasswords)를 `LABA` 이름으로 하나 만듭니다.
2. 위의 Supabase 로그인과 프로젝트 연결을 마친 PC에서 `supabase/setup-gmail.cmd`를 실행합니다. 새로 받은 저장소라면 루트에서 `npm.cmd --prefix supabase ci`를 먼저 실행합니다.
3. Gmail 주소와 **16자리 앱 비밀번호**를 입력합니다. 비밀번호는 화면에 표시되지 않습니다. Google 계정 로그인 비밀번호는 입력하지 마세요. Gmail 로그인 확인에 성공하면 도구가 Lab Assistant 프로젝트의 인증 메일 설정을 저장합니다. 설정만으로 메일이 발송되지는 않습니다.
4. LABA의 **계정 만들기**에서 프로젝트 팀원 외의 본인 테스트 주소로 메일을 요청해 6자리 번호가 도착하고 확인되는지 점검합니다. 가입 완료 후 **비밀번호 재설정**도 점검합니다. 전송이 안 되면 Supabase의 Authentication → Logs 및 발신 Google 계정의 보안 알림을 확인합니다.

`node supabase/scripts/setup-gmail.mjs --check`는 예시 주소로 설정 차이만 조회합니다. 이때 비밀번호와 본문은 비교되지 않습니다. 실제 설정 시에는 `gmail.toml`과 `templates/code.html`을 함께 적용합니다. 앱은 `signInWithOtp`를 사용하므로 새 주소에는 `confirmation`, 기존 계정에는 `magic_link` 서식이 쓰입니다. 인증번호는 10분간 유효하며, 같은 주소는 1분마다, 프로젝트 전체는 시간당 15통까지 요청할 수 있습니다.

앱 비밀번호는 Gmail 로그인 확인과 Supabase SMTP 설정에만 사용합니다. Google 계정 비밀번호를 바꾸거나 앱 비밀번호를 취소했다면 [새로 발급](https://support.google.com/accounts/answer/185833?hl=ko)해 설정 도구를 다시 실행하세요. 앱을 다시 빌드할 필요는 없습니다.

비밀번호, 액세스 토큰, 비밀 키(`sb_secret_...`)는 코드와 GitHub에 넣지 않습니다. 권한 테스트와 백업 준비가 끝나기 전에는 가짜 자료만 올립니다.
