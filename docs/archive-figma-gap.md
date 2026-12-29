# 연구 아카이브 구현 체크리스트

2026-12-29 · LABA 0.2.13 · `des-hs`의 미커밋 변경 포함 · [Figma 03 연구 아카이브](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=401-2)

## 구현 결과

[사업·연구 생성에서 검토 완료까지의 화면 테스트](../supabase/tests/archive-ui.test.mjs)를 추가했다. 아래는 소스에 반영한 범위다. 기존 서버와 배포용 실행 파일에는 별도 업데이트가 필요하다.

| 순서 | 구현한 동작 | 확인할 코드 |
| --- | --- | --- |
| 1. 사업과 연구 | 사업을 단독으로 만든 뒤 사업 멤버 중 연구 참여자와 담당자를 선택한다. 연도 → 사업 → 연구 → 자료를 탐색하고 기간·상태·이름·멤버를 변경한다. 홈과 일정에서 연구 ID로 연결을 유지한다. | [사업·연구 편집](../src/ArchiveFolders.tsx) · [탐색](../src/ArchiveBrowser.tsx) · [연구 연결](../src/archiveNavigation.ts) |
| 2. 검토와 버전 | 앱 내 알림에서 검토 요청을 열고 완료하거나 수정을 요청한다. 파일 등록자는 수정본과 변경 내용을 올려 재검토를 요청한다. 이전 버전 원본과 검토 이력, 버전·페이지별 의견, 답글, 해결 여부를 확인한다. | [상세](../src/ArchiveDetail.tsx) · [미리보기](../src/ArchivePreview.tsx) · [검토 이력](../supabase/migrations/20261229010000_archive_reviews.sql) |
| 3. 파일 등록과 이동 | 파일 선택 즉시 전송하고 진행률·취소·재시도를 제공한다. 저장 후 등록 위치를 연다. 본인 업로드 자료를 메뉴 또는 드래그로 다른 참여 연구에 옮기고 실행 취소할 수 있다. 검토 중에는 이동을 막는다. | [파일 전송](../src/useArchiveUpload.ts) · [저장 및 이동](../src/archive.ts) |
| 4. 검색과 복구 | 최근 열람 100건은 PC·연구실·계정별로 기록한다. 개별 필터 해제, 등록일·삭제일 정렬, 번호로 페이지 이동, 다운로드 재시도, 삭제자·복구 기한 표시를 추가했다. | [목록](../src/ArchiveBrowser.tsx) · [다운로드](../supabase/functions/archive-download/index.ts) · [휴지통](../supabase/migrations/20261229020000_archive_moves_trash.sql) |

## 적용한 기준과 남은 확인 사항

- **권한** — 사업 책임자와 연구실 대표자·관리자가 사업과 하위 연구를 관리한다. 연구 담당자는 자신의 연구를 변경할 수 있다. 참여자 공개 자료는 현재 참여 기준으로 열람한다. 연구실에 소속된 등록자는 본인이 올린 자료를 계속 볼 수 있다. 자료를 옮기면 이전 버전과 댓글도 새 위치의 열람 범위를 따른다.
- **검토** — 한 번에 한 명에게 요청한다. 검토자가 연구실을 나가거나 참여자 전용 자료의 열람 권한을 잃으면 진행 중인 요청을 취소하고 이력은 보존한다. 알림은 자료별 최신 요청과 응답을 앱에서 갱신해 표시한다. @이름은 텍스트 입력을 지원한다. 개별 멘션 알림과 외부 푸시는 지원하지 않는다.
- **파일** — 기존 50MB 제한과 등록자 PC·계정 전용 NAS 경로 정책을 유지했다. 새 자료에는 시안 댓글의 8개 분류를 적용하고 기존 분류는 보존한다. PDF는 페이지별로, DOCX는 본문 텍스트로 표시한다. 이미지 외 다른 미지원 형식은 내려받아 확인한다.
- **휴지통** — 새로 삭제한 본인 자료만 30일 기한을 적용한다. 만료되면 DB에서 복구를 차단하고 등록자가 다음에 목록을 갱신할 때 정리한다. 기존 삭제 자료에는 기한이 없다. 등록자가 접속하지 않아도 정해진 시각에 원본을 삭제하려면 별도 서버 예약 작업이 필요하다.
- **배포** — [서버 업데이트 순서](../supabase/README.md#연구-아카이브)에 따라 `archive-download` 함수와 마이그레이션 3개를 적용한 다음 새 앱을 배포한다. 운영 데이터와 기존 로컬 자료는 이번 작업에서 변경하지 않았다.
- **검증** — `npm run build`, `npm test`, `npm --prefix supabase run check`, `npm --prefix supabase test`를 통과했다. React 동작은 jsdom, DB는 PGlite, 파일 전송은 모의 저장소로 검사했다. 예시 데이터와 모의 서버를 사용한 Electron 화면에서 1440×900 연구 목록과 자료 표를 확인했다. 760×560과 1366×622에서는 표의 너비와 높이를 측정했고, 예시 PDF 한 페이지의 캔버스 렌더링을 확인했다. 실제 Supabase·NAS, 여러 PC 간 동작, 실제 연구 문서와 배포용 실행 파일 검증은 남아 있다.

<details>
<summary>구현 전 Figma 대조 기록과 화면별 링크 보기</summary>

**다음 작업은 사업을 단독으로 만들고, 그 사업 안에서 연구를 추가할 수 있게 하는 것이다.** 현재는 ‘사업 추가’에서 연구명까지 입력해야 하고, 같은 사업에 연구를 더할 때 연도와 사업명을 다시 입력한다. 사업을 먼저 선택할 수 있으면 연구 참여자 선택, 자료 탐색, 다른 연구로 이동할 때 같은 경로를 쓸 수 있다.

| 추천 순서 | 작업 | 완료를 확인할 동작 |
| --- | --- | --- |
| 1 | 사업·연구 관리와 단계별 탐색 | 빈 사업부터 첫 자료까지 만들고, 연구명을 바꿔도 연결이 유지된다. |
| 2 | 자료 상세·검토 응답·버전 관리 | 두 계정이 수정 요청과 재검토를 끝내고 이전 원본과 의견을 다시 연다. |
| 3 | 등록·이동·다운로드·휴지통 | 취소·실패·복구 후에 저장 위치, 권한, 자료 수와 원본 상태가 일치한다. |

검색·정렬과 화면 표시 오류는 위 순서와 별개로 바로 수정할 수 있다.

## 첫 구현 단위

아래 순서는 기능 간 의존성을 고려한 제안이다. 첫 세 항목을 마치면 자료가 하나도 없는 연구실에서 **사업 생성 → 사업 선택 → 연구 생성 → 참여자 계정으로 첫 자료 등록**까지 확인할 수 있다.

- **빈 사업도 조회한다.** [DB](../supabase/migrations/20261224000000_archive_schema.sql)에는 사업·연구 UUID와 각각의 멤버 테이블이 있다. [앱이 쓰는 조회 함수](../supabase/migrations/20261228000000_archive_sync.sql)는 연구를 기준으로 사업명을 가져와 연구가 없는 사업을 반환하지 못한다. 사업 ID, 기간, 상태, 책임자, 멤버를 독립적으로 가져오고 연구에 사업 ID를 연결한다. [기존 사업 조회 API](../supabase/functions/api/app.ts)도 참고한다.
- **[사업 추가](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=434-5469)를 분리한다.** 사업명·연도·시작일·종료일을 검증하고 진행 상태, 멤버 검색, 책임자 지정을 지원한다. 연구명 없이 저장하고 다시 열어도 연도별 표에 연구 0개로 남아야 한다.
- **[연구 추가](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=404-44627)는 선택한 사업에서 시작한다.** 지금은 [연구를 생성할 때](../supabase/migrations/20261228000000_archive_sync.sql) 선택한 랩 구성원을 사업 멤버로도 자동 추가한다. 사업 멤버 안에서 참여자와 담당자를 고르고 서버에서도 검사한다. 같은 사업의 중복 이름은 기존 연구와 자료 수를 보여 주고 수정을 유도한다. 다른 사업에서는 같은 연구명을 허용한다.
- **[연구 이름 변경](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=404-45057)과 참여자 변경을 연결한다.** [탐색 경로](../src/App.tsx), [홈 진행률](../src/HomeCards.tsx), [일정의 관련 연구](../src/ScheduleEditor.tsx)는 아직 이름을 사용한다. 기존 값을 ID에 연결하고 이름 변경 뒤에도 자료·진행률·마감·일정 연결을 확인한다. 참여자 변경 후에는 목록, 다운로드, 검토 후보, GO·로봇 검색을 다시 검사한다.

## Figma 11개 구역별 대조

| 구역 | 현재 동작 | 남은 작업과 완료 기준 |
| --- | --- | --- |
| [01 탐색](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=745-5496) | 전체 자료로 시작한다. 연도와 연구는 자료를 필터링하고 사업명은 제목으로만 표시된다. | [첫 화면](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=406-602)에 개인별 최근 열람 자료·시각을 표시한다. [연도](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=434-3869)는 사업 표, [사업](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=434-4803)은 연구 표, [연구](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=404-43761)는 자료 표를 연다. 트리 접기·펼치기, 선택 경로, 상단 추가·관리 버튼을 단계에 맞춘다. |
| [02 자료 상세](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=745-5497) | PDF·이미지 미리보기, 일반 댓글, 정보 탭과 현재 버전 한 건이 있다. | DOCX 등 지원 문서의 페이지 이동·배율·전체 화면, 자료 분류와 최신 버전 표시, 버전·페이지별 댓글, 답글·해결·@언급을 추가한다. 이전 버전도 미리보기·다운로드할 수 있어야 한다. |
| [03 검토 요청](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=745-5498) | 등록자가 열람 가능한 한 명을 선택해 기한과 메모를 기록한다. 다시 요청하면 기존 요청 정보가 바뀐다. | 이름 검색, 요청 알림, 검토자 전용 응답, 결과 알림, 완료 인원, 수정본 등록·재검토를 연결한다. NAS는 아래 별도 결정이 필요하다. |
| [04 자료 추가](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=745-5499) | 업로드·링크·NAS, 선택 연구 자동 지정, 열람·AI 범위 확인이 있다. 최종 저장 시 파일 전송이 시작된다. | [파일 선택 직후 전송](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=404-44091), 전송량·진행률·중단·취소, 전송 완료 후 저장 활성화를 구현한다. 취소 시 임시 파일을 정리하고 [저장 후](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=404-44474) 대상 연구에서 새 행과 집계를 보여 준다. 현재는 선택이 초기화된다. |
| [05 메뉴 이동](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=745-5500) | 행 메뉴에서 자료 열기, 다운로드·경로 복사·링크 열기, 휴지통 이동을 지원한다. | [위치 선택 창](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=404-46216)에 업로드 자료의 기존 위치와 연도·사업·연구별 목적지를 보여 준다. 이동 후 양쪽 자료 수와 각 연구 참여자의 접근 범위를 확인한다. |
| [06 드래그 이동](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=745-5501) | 연구 폴더로 끌어 옮기는 동작이 없다. | 메뉴와 동일한 이동 처리를 사용한다. 드래그 중 대상 폴더 강조, 완료 안내, [실행 취소](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=743-3951)로 원래 위치와 건수를 복원한다. |
| [07 다운로드](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=745-5502) | 서버가 요청마다 권한을 확인한다. 시작·오류 메시지가 표시된다. | [실패 창](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=404-46539)에 자료명·유형·크기·위치와 닫기·다시 시도를 제공한다. 재시도 때도 현재 권한을 확인한다. |
| [08 휴지통](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=745-5503) | 본인 자료의 개별·선택 복구, 건수·용량 확인, 비우기, 중단된 삭제 재시도가 있다. | [삭제일순·남은 일수](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=597-2967)와 30일 만료 처리를 연결한다. [이미 저장하는 삭제자](../supabase/migrations/20261228000000_archive_sync.sql)를 조회해 표시한다. 실패 시 삭제 전·일부 처리·복구 잠금을 구분한다. |
| [09 검색·필터](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=745-5504) | 검색, 확장자·보관 위치·AI 필터, 건수, 정렬과 초기화가 있다. | 필터별 해제, 분류 바로가기, [결과 없음](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=404-45463)의 검색어 수정·필터 초기화·전체 자료 보기를 구분한다. 필터만 지울 때 현재 연구와 검색어를 유지한다. |
| [10 사업 추가](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=745-5505) | 사업과 연구를 함께 만들며 생성자가 책임자가 된다. | 첫 구현 단위의 독립 생성과 멤버·책임자 지정, 필수값 오류, 생성 결과를 연결한다. 사업 표에 연구·멤버 수, 기간, 상태, 최근 수정일과 시작일순 정렬을 제공한다. |
| [11 연구 추가·변경](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=745-5506) | 생성 시 참여자 지정, 생성자 자동 참여, 같은 사업 내 중복명 차단이 있다. | 사업별 추가, 담당자 지정, 이름 변경, 참여자 편집을 연결한다. 연구 표에 담당자·참여 인원, 자료 수, 기간, 상태, 최근 수정일을 표시한다. |

## 검토를 끝까지 연결하는 순서

1. **요청과 응답을 버전에 연결한다.** [현재 요청 함수](../supabase/migrations/20261228000000_archive_sync.sql)는 자료 한 행에 검토자·기한·메모만 쓴다. [앱](../src/archive.ts)도 검토자의 유무로 상태를 정한다. 요청별로 대상 버전, 요청자, 검토자, 상태, 사유와 응답 시각을 보관한다. [알림](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=597-3799)에서 해당 버전을 열고 지정된 검토자만 [수정 사유를 입력](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=530-1335)하거나 [검토 완료](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=530-1106)를 선택할 수 있게 한다.
2. **원본을 보존하면서 수정본을 올린다.** [버전 테이블과 댓글의 버전 ID](../supabase/migrations/20261224000000_archive_schema.sql)는 있다. 현재 등록은 1번 버전만 생성하고 조회는 최신 한 건만 반환한다. 버전별 저장 경로를 도입할 때 [경로 검증 SQL](../supabase/migrations/20261228010000_archive_download.sql), [다운로드 함수](../supabase/functions/archive-download/index.ts), 삭제 정책도 함께 맞춘다. 기존 파일은 계속 열려야 한다.
3. **두 계정으로 재검토를 확인한다.** 요청자가 [수정 요청 알림](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=638-1605)에서 사유를 확인하고 [변경 내용과 새 파일](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=597-3368)을 올린다. 같은 검토자에게 재검토 알림이 간다. [이전 버전의 의견·결과](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=638-2118)는 유지되고 새 버전에서 완료하면 요청자에게 결과가 표시된다. 이전 알림으로 최신 버전의 상태를 바꿀 수 없어야 한다.

## 바로 고칠 수 있는 항목

- **등록순과 삭제순 구분** — [현재 정렬](../src/App.tsx)은 `updatedAt`을 쓴다. 예시 데이터에서 11월 6일에 댓글이 달린 11월 4일 자료가 11월 5일 등록 자료보다 먼저 나왔다. 일반 목록은 `createdAt`, 휴지통은 `deletedAt`을 써서 댓글·검토 요청이 등록 순서를 바꾸지 않게 한다.
- **검색 상태 유지** — [필터 초기화와 전체 초기화](../src/App.tsx)가 같은 함수를 호출한다. 개별 필터 해제와 검색어 지우기, 필터 초기화, 전체 초기화의 적용 범위를 나누고 결과가 바뀌면 첫 페이지로 이동한다.
- **등록 후 위치 유지** — [저장 성공 처리](../src/App.tsx)에서 선택한 경로까지 초기화한다. 등록 폼에서 최종 선택한 연구로 돌아가 새 자료를 보여 준다. 공통 자료도 계속 등록할 수 있어야 한다.
- **1440×900에서 표와 탐색 확인** — 시안은 연구·휴지통 표에 파일 크기가 보인다. [CSS](../src/styles.css)는 너비 1500px 이하에서 해당 열을 숨긴다. [창 배율](../desktop/main.cjs)을 적용한 뒤에도 필요한 열이 보이는지 확인한다. 시안의 번호별 페이지 이동과 [현재 이전·다음 방식](../src/App.tsx)도 맞춘다. 작은 창에서도 사업 선택과 메뉴 이동 경로를 제공한다.

## 정책을 정한 뒤 적용할 항목

| 쟁점 | 시안과 현재 구현의 차이 | 결정할 내용 |
| --- | --- | --- |
| 참여 종료 후 열람 | [Figma 댓글](https://www.figma.com/file/Mf8I9yQW5EmP1guF8tEoZc#2036276866)은 과거·현재 참여 연구를 언급한다. 현재 연구 목록에는 랩 내 연구가 보이고, 참여자 공개 자료는 등록자와 현재 사업·연구 참여자가 열람한다. [GO·로봇](../src/meetingRecords.ts)은 허용 범위 내 키워드 검색을 한다. | 탐색에 보이는 연구와 원본 열람 권한을 각각 정한다. 참여 종료·자료 이동 시 기존 검토자의 열람과 응답 가능 여부도 정한다. |
| 사업·연구 관리 | 시안에 관리 버튼이 있고 연구명 변경 화면이 있다. 사업 기간·상태·책임자 필드는 DB에 있지만 상태값은 `active`와 `done`뿐이다. 시안에는 ‘예정’도 보인다. | 편집 가능한 역할, ‘예정’의 계산 또는 저장 방식, 연구 기간과 상태의 출처를 정한다. |
| 자료 분류 | [현재 6종](../src/App.tsx), 탐색 바로가기와 [시안 댓글의 8종](https://www.figma.com/file/Mf8I9yQW5EmP1guF8tEoZc#1991884288)이 다르다. 댓글에는 기획·설계, 회의록, 세미나·발표, 연구·실험, 개발·테스트, 행정, 인수인계, 기타가 있다. | 기존 ‘원본 데이터’ 등과 새 분류의 대응을 정한다. 자료 분류와 확장자 필터를 구분한다. |
| 파일 용량 | [시안](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=404-43894)은 100MB, [앱](../src/archive.ts)과 [DB·Storage](../supabase/migrations/20261224000000_archive_schema.sql)는 50MB다. | 허용량을 정하면 입력 안내, 업로드 검사, DB 제약, 버킷, 경계값 테스트를 함께 맞춘다. |
| NAS 공동 검토 | [시안](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=638-2318)은 검토자도 경로를 복사하고 파일·폴더명을 지정한다. [현재 정책](../supabase/README.md)은 등록자 PC·계정에만 경로를 두며 설명, 댓글, 검토, AI 검색을 막는다. | 공유 가능한 정보와 대상을 먼저 정한다. 시안대로 지원할 경우 경로 복사, 내부망 안내, 이름·설명만 검색, NAS 전용 검토를 함께 반영한다. |
| 휴지통 범위 | [시안](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=597-2967)은 여러 삭제자를 표시한다. 현재는 본인이 등록해 삭제한 자료만 보인다. | 개인·공동 휴지통 범위와 비우기 권한, 30일 기준 시각을 정한다. 자동 삭제 전에 기존 자료의 적용 범위와 백업·복구 절차를 확인한다. |

## 확인 범위

- [Figma 원본](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=401-2)의 11개 구역에 있는 1440×900 프레임 57개의 구조와 표시 문구, 대표 화면 이미지와 댓글 4개를 확인했다. 같은 동작의 진행·완료·실패 화면은 한 작업으로 묶었다.
- `npm test` 27개와 `npm --prefix supabase test` 36개가 통과했다. [아카이브 클라이언트 테스트](../supabase/tests/archive-client.test.mjs)는 임시 DB와 모의 파일 저장소로 참여자와 비참여자의 열람, 검토 요청 기록, 삭제·복구를 검사한다.
- 예시 데이터로 목록·등록·검토·버전·NAS·휴지통의 React 출력과 정렬을 별도 확인했다. 브라우저 연결이 끊겨 실행 화면의 픽셀과 클릭 동작은 검증하지 못했다. 실제 Supabase 배포 환경, NAS, 여러 PC 간 동작도 확인 범위에서 제외했다.

</details>
