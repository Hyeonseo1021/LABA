# LABA 피그마 대조 및 남은 작업

2026-12-21 기준 · Windows 시연판 0.2.10 · `des-hs` · `6728e61` · [GoLab 학부생 공동연구 원본](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=542-1196)

> **연구 아카이브**의 최신 구현 상태와 작업 순서는 [0.2.13 아카이브 대조표](archive-figma-gap.md)에서 확인하세요. 아래 내용은 당시 기록으로 남겨 둡니다.

> 이 문서는 2026-12-21 시점의 대조 기록입니다. 이후 Supabase 인증과 아카이브 저장, 연구 생성 시 참여자 지정, 열람 범위 및 검토자 필터를 연결했습니다. 현재 동작은 [README](../README.md)를 참고하세요.

**당시 다음 작업은 사업·연구별 참여자 지정과 자료 열람 범위 연결을 권장한다.** 지금은 새 자료의 기본 열람 대상이 ‘이 연구 참여자’여도 등록자만 볼 수 있다. 반면 검토자는 같은 연구실의 다른 구성원 중에서 고를 수 있다. 이 상태에서는 검토 요청을 기록해도 지정된 사람이 자료를 열지 못할 수 있다.

화면에서 가장 크게 보이는 차이는 **홈 카드 4개의 상세 화면**이다. 공지사항, 진행중인 연구, To-Do, 멤버 모두 간단한 대화상자로 열리며, 시안의 목록·검색·상세·통계 화면이 남아 있다. 시연 화면을 먼저 보완할 때는 공지 목록과 상세부터 시작할 수 있다.

## 화면별 현황

| 피그마 페이지 | 현재 동작 | 남은 작업 |
| --- | --- | --- |
| [00 계정 및 연구실](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=776-465) | 로고, 가입·로그인, 연구실 선택·개설, 이메일 초대 수락·거절, 코드 참여, 프로필 입력 | 인증번호가 화면에 표시되고 초대는 같은 PC에서만 확인된다. 비밀번호 찾기는 안내만 제공한다. [프로필의 학과·부서](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=808-195)는 시안의 선택 방식과 달리 [직접 입력](../src/AccountUI.tsx)한다. |
| [01 메인 대시보드](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=542-1196) | 요약 카드 4개, 연월 선택, 날짜별 목록, 일정 등록·변경·삭제·반복·확인 | 카드별 상세 화면, 월간 지표, 공지와 일정 연결, 멤버 공개 일정과 회의 시간 추천 |
| [02 세미나 및 미팅](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=607-48) | 일정 → 수동 발언 기록 → 종료 점검 → 회의록 수정·후속 업무·다음 회의 예약 | 대화에서 결정 사항·업무·일정 자동 추출, 음성 기록·자료 질의 연동, 모바일 지원 여부 결정 |
| [03 연구 아카이브](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=401-2) | 연도·연구별 자료 필터, 파일·NAS 경로·링크 등록, 저장 전 확인, 댓글·검토 요청 기록, 다운로드, 복구·비우기 | 사업·연구 관리와 참여자 권한, 검토자 응답과 버전 이력, 자료 이동, 전송·실패 상태, 휴지통 보관 기간 |
| [04 랩 AI 및 로봇](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=312-2507) | 복수 기기 등록·선택·수정·해제. 모드·음량·알림음·연결 실패는 미리보기에서 조작 가능 | 실기기 상태 수신, 설정 적용 응답·재연결, 회의 기록·비서 질의 연동 |
| [05 설정](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=542-7008) | 프로필, 연구실 전환·초대, 시작할 때 연구실 선택, 로그아웃 | 테마, 창 크기 기억, 데스크톱·마감·소리 알림, 버전 표시 |
| [06 관리자 페이지](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=565-2939) | 별도 메뉴 없음. 초대·공지·로봇 관리 등 일부 동작에 역할 구분이 있다. | 피그마 페이지에 하위 노드가 없다. 관리 대상과 역할별 작업을 정한 뒤 설계할 항목으로 분류한다. |

## 1. 아카이브에서 검토를 끝까지 진행할 수 있게 만들기

아래 순서는 기능 간 의존성을 기준으로 제안했다. 각 항목의 마지막 열을 완료 기준으로 쓴다.

| 순서 | 시안 및 작업 | 완료 기준 |
| --- | --- | --- |
| 1 | [사업 추가](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=434-5469)와 [연구 추가·변경](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=745-5506) 분리 | 사업만 먼저 만들고 기간·상태·참여 멤버·책임자를 지정한다. 사업 멤버 중 연구 참여자와 담당자를 지정한다. 같은 사업 내 중복 이름을 막고 이름을 바꿔도 자료·진행률·일정 연결이 유지된다. |
| 2 | [열람과 AI 검색 범위](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=766-3767) 적용 | 등록자·참여자·비참여자로 같은 자료를 확인한다. 목록, 상세, 다운로드, 검토자 후보, 휴지통에서 열람 범위가 일치한다. GO와 로봇 검색에는 열람과 AI 검색이 모두 허용된 자료만 나온다. |
| 3 | [검토 요청과 응답](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=745-5498) 연결 | 검토자가 알림에서 대상 버전을 열고 검토 완료 또는 사유를 입력한 수정 요청을 보낸다. 요청자는 결과와 완료 인원을 확인한다. NAS는 경로 복사와 파일·폴더 지정으로 검토한다. |
| 4 | [수정본 등록](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=597-3368)과 [버전별 이력](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=638-2118) 연결 | 변경 내용을 적어 새 버전을 올리면 같은 검토자에게 재검토 알림이 간다. 이전 파일을 다시 열거나 내려받을 수 있고 이전 의견·결과가 새 버전과 구분된다. |

**현재 코드에서 확인한 제약**

- [데이터 구조](../src/data.ts#L34)와 [사업 추가](../src/App.tsx#L236)는 연도·사업명·연구명으로 묶는다. [진행률](../src/HomeCards.tsx#L53)도 이름 조합을 키로 쓴다. 이름 변경 전에 고정 식별자와 기존 자료 연결 방법을 정해야 한다.
- [열람 필터](../src/App.tsx#L99), [검토자 후보](../src/App.tsx#L121), [GO·로봇 공용 검색](../src/meetingRecords.ts#L57)은 참여자 명단을 사용하지 않는다. 피그마의 아카이브 댓글에는 과거·현재 참여 연구를 기준으로 한다는 의견이 있다. 참여 종료 후 접근 기간은 별도로 확정해야 한다.
- [검토 요청](../src/App.tsx#L345)은 현재 자료의 검토자·기한·메모를 기록한다. [자료 상세](../src/App.tsx#L431)에 상태명과 버전 기록 탭은 있지만 검토자 응답 동작과 과거 버전 저장은 없다.

## 2. 홈 카드에서 상세 화면으로 연결하기

현재 [홈 카드](../src/HomeCards.tsx#L100)는 모두 같은 대화상자 안에서 열린다. 아래 작업은 카드에서 진입하고 홈으로 돌아오는 흐름까지 포함한다.

- [ ] **[공지 목록](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=741-2012)과 [상세](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=542-3387)** — 제목·본문 작성과 읽음 처리를 유지한다. 검색·분류·정렬·고정·페이지 이동, 주간 요약, 첨부 다운로드, 댓글, 조회 수와 읽은 인원을 추가한다.
- [ ] **[공지 작성·수정·삭제](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=542-2761)** — 중요도·대상·본문 서식·첨부·임시저장·미리보기·예약 게시·알림을 지원한다. 삭제 시 연결된 일정도 지울지 선택하고 실행 취소할 수 있게 한다. AI 본문 초안은 서비스 연동 작업으로 분리한다.
- [ ] **[공지에서 일정 추가](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=542-3462)** — 게시 시 자동 등록과 상세에서 직접 추가를 구분한다. 일정 확인 후 해당 날짜로 이동하고, 등록된 일정에서 원본 공지로 돌아올 수 있게 한다.
- [ ] **[월별 일정](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=542-1660)** — 현재 [전체 보기](../src/Home.tsx#L112)는 달력 영역을 넓힌다. 월간 일정·주간 회의·세미나·마감 임박 집계와 전월 비교, 오늘 To-Do 전환, 일별 합계·시간대 표시, [참석자 이름 검색](../src/ScheduleEditor.tsx#L92)을 추가한다.
- [ ] **[오늘 To-Do](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=542-2231)** — 날짜별 추가·완료·삭제에 마감 시각, 우선순위 정렬, 상태별 필터, 주간 마감 목록과 최근 7일 달성률을 더한다.
- [ ] **[진행중인 연구](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=542-3826)** — 진행률·마감일 입력에 책임자, 기간·예산·기술별 진행률, 진행중·검토중·지연 필터, 마감순 정렬과 월별 지표를 연결한다.
- [ ] **[멤버 정보](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=727-2317)와 [공개 일정](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=542-4502)** — 명단·초대에서 이름·연구 분야 검색, 직위 필터, 상세 프로필·활동 요약으로 확장한다. 여러 명의 공개 일정에서 공통 가능 시간 3개를 추천하고 회의 등록으로 연결한다. 주소·계좌·서명 등의 열람·수정 권한은 구현 전에 정한다.

## 3. 아카이브 사용성과 설정 보완하기

- [ ] **[탐색](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=745-5496)** — 전체 자료 대신 최근 열어본 자료와 열람 시각을 제공한다. 연도 선택 시 사업 표, 사업 선택 시 연구 표, 연구 선택 시 자료 표와 관리 동작을 표시한다. 현재 [사업명](../src/App.tsx#L471)은 클릭할 수 없는 제목이다.
- [ ] **[검색·필터](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=745-5504)** — 적용 필터를 개별 해제하고 결과 없음 화면에서 검색어 수정·필터 초기화·전체 보기를 구분한다. ‘최근 등록한 순’은 현재 [수정일 기준](../src/App.tsx#L175)이므로 댓글이 달려도 순서가 바뀐다. 등록일 기준으로 정렬한다.
- [ ] **[자료 추가](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=404-44091)** — 선택한 연구 자동 지정과 100MB 제한은 구현돼 있다. 파일 선택 후 전송량·진행률·중단·저장 가능 상태를 추가한다. [시안 댓글](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=404-43894)의 분류 8종과 [등록 양식](../src/App.tsx#L509)의 6종이 다르다. 기획·설계, 개발·테스트, 행정, 인수인계 등의 분류와 기존 자료 매핑을 확정한다.
- [ ] **[자료 상세](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=518-588)** — PDF·이미지 외 문서 미리보기, 페이지 이동·배율 조절, 버전·페이지별 댓글, 답글·해결·멤버 언급을 추가한다. NAS는 위치와 설명을 저장하고 경로를 복사하는 현재 방식을 유지하며 이름·설명만 검색됨을 표시한다.
- [ ] **[메뉴 이동](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=404-46216)과 [드래그 이동](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=745-5501)** — 다른 연구로 옮길 때 대상 폴더를 표시하고 양쪽 자료 수를 갱신한다. 이동 직후 실행 취소로 원래 위치를 복구한다.
- [ ] **[다운로드 실패](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=404-46539)와 [휴지통](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=597-2967)** — 실패 시 재시도 동작을 제공한다. 삭제자를 등록자와 분리해 기록하고 남은 일수와 30일 만료 처리를 맞춘다. 비우기 도중 일부 파일 삭제에 실패했을 때도 복구 가능 여부를 정확히 표시한다.
- [ ] **[앱 설정](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=813-166)** — [설정 화면](../src/Settings.tsx#L65)에 시스템·밝게·어둡게, 창 크기 기억, 데스크톱·마감·소리 알림과 실제 앱 버전을 추가한다. 저장 후 재실행해도 선택이 유지되어야 한다. [Electron 시작 코드](../desktop/main.cjs#L43)는 현재 항상 창을 최대화한다.

## 4. 실사용 전 필요한 연동과 범위 결정

| 항목 | 확인할 결과 |
| --- | --- |
| [계정과 연구실별 데이터 분리](auth-and-tenancy.md) | 실제 메일로 인증·초대·비밀번호 재설정을 완료한다. 다른 PC에서도 같은 연구실의 자료와 일정을 공유하고, 다른 연구실의 자료에는 접근할 수 없어야 한다. 중앙 API·파일 저장·백업은 저장소의 별도 개발 계획이다. |
| [알림](../src/schedule.ts#L48)과 접속 상태 | 지금은 앱을 열어 둔 작성자의 일정 알림과 현재 계정의 접속만 반영한다. 공지·검토 요청·수정 요청·결과를 대상자에게 보내고 알림에서 원문을 연다. |
| [회의 중 GO](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=608-115) | [현재 구현](../src/MeetingLive.tsx#L46)은 발언을 직접 입력하고, 질문에 포함된 키워드와 날짜 표현으로 자료를 찾거나 다음 일정을 제안한다. 실제 대화에서 추출한 초안을 사람이 확인·수정한 뒤 기존 체크리스트와 예약 흐름에 넘긴다. |
| [로봇 기능 정의](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=605-413) | [미리보기](../src/WorkspacePages.tsx#L164) 동작을 선택한 실기기에 연결한다. 전원·연결·배터리·충전·펌웨어·마지막 수신을 갱신하고, 응답 후 설정을 반영한다. 실패 시 이전 값 유지·재시도, 재연결 시 상태 동기화를 확인한다. |
| [모바일 회의 4개 화면](https://www.figma.com/design/Mf8I9yQW5EmP1guF8tEoZc/GoLab?node-id=750-342) | 440×850 시안은 일정·GO·체크리스트·저장 회의록으로 구성된다. [좁은 화면용 CSS](../src/meetings.css#L272)는 있지만 Windows 창 최소 너비는 680px이다. 모바일 제공 여부를 정한 뒤 별도로 검증한다. |

## 확인 범위

번호가 붙은 00~06 페이지에서 안내·팝업·상태 변형을 포함한 프레임 119개를 확인했다. 템플릿, ‘세미나 및 미팅(이전)’, ‘메인 대시보드_가연’은 제외했다. 같은 기능의 변형은 하나로 묶었으며 프레임 수로 완성률을 계산하지 않았다.

실행 앱에서는 홈·공지 팝업, 회의 일정, 사업 추가 양식, 로봇 미리보기, 프로필·앱 설정을 확인했다. 나머지는 피그마의 화면 문구·대표 이미지·댓글과 소스 코드를 대조했다. 기존 `npm test` 27개가 통과했다. 신규 계정·자료를 만드는 다중 사용자 시나리오, 실기기 연결, 전 화면의 픽셀 단위 일치 여부는 검증하지 않았다.
