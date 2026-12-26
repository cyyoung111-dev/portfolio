# #734 MUSE 후속 통합 검수 및 운영 읽기 진단 (KST 2026-12-26)

범위: 운영 읽기 진단, 후보 통합 및 PR/CI 승인. 원본 금융자료·GAS 운영코드·Writer·예약·병합·배포는 변경하지 않는다. main 기준 d9b13e97c30a94280808a4de211c412e46a3d546. #1684 보존본 후보는 main과 동일하지 않아 아래 디렉터리를 별도 격리하고 직접 운영 파일로 대체하지 않는다.

## 실제 운영 읽기 진단
- GitHub Actions run **51886908696**, main GET-only inventory, 11:55:42 KST. `verify_9310=false`; 배포/금융 사전검증 단계 skipped.
- 결과 `VERSIONED_SOURCE_UNVERIFIED` / `UNREVIEWED_SOURCE`, deployment 2, head 1, 검증 test head 1, 추가 routable 0. 상세 2/2·버전 소스 1/1 GET 성공. 알려진 검토 소스 지문과 불일치하는 버전 1개. 이는 배포 인벤토리 검증 보류이지 현재 금융 처리 실패의 증거가 아니다.
- 글로벌 모든 actor 종료, 외부 Sheet Writer 배제, editor session 배제는 미확인. 운영 코드 동일성으로 판정을 승격하지 않는다. `gasWrites=0, financeWrites=0, telegramSends=0`.
- 이 workflow는 기존 legacy GAS 프로젝트의 인벤토리이다. 별도 독립 owner project 서버의 실제 설치 판본/UID/승인 증빙은 별도 읽기 확인 필요. allowlist에 확인되지 않은 지문을 추가하지 않는다.

## 결속 범위 및 신규 검증
- 직전 MUSE P0/P1 후보 UI/계산/읽기 전용 보호 및 후속 소수점·정산·분할·예산 보강을 그대로 포함.
- #1684 보존본의 authority/계좌 projection/등록 clock binder를 `scripts/snapshot-appdata/muse-owner-candidate/`로 독립 구성. 기존 pinned historical source, 설치 구성, 기존 운영 branch는 수정하지 않는다.
- `exactPendingResume734` 기본 OFF. manifest 검증과 기존 등록 clock UID/inventory 확인, owner lease/control, 단계 예산, 새 형식 pending의 정확한 prior pointer·name·SHA·seq, 현재 승인된 재생 증빙을 통과하면 같은 논리 요청만 재연결. 이미 pointer 저장된 경우 영수증을 독립 재검증하여 pending만 정리하고 Writer 재실행하지 않음. 복구 성공 시 이번 clock 종료 후 다음 정상 clock 재개.
- 승인된 요청을 공급하는 실제 owner resolver/manifest adapter 부재는 HELD. 미확인 legacy pending과 다른 request, 객체 누락·중복·손상, 승인 만료, 제어 갱신, 잘못된 UID, budget 부족에서는 새 객체 및 금융 변경 없음. 공개 HTTP는 복구 경로 없음.
- 실제 #1684 mock GAS/Drive adapter, candidate clock entry + source authority 통합: **40/40**(직전 36 + 등록 clock 경유 복구/다음 예약 재개·commit ack 유실·승인/UID/예산 거절·다른 replay 거절 4). 원래 실제 운영 request 아님. CI coverage 424개 check-*.mjs 연결 확인.
- 실제 production 설치, 기존 #1684 PR 병합, 계좌 원장 저장·서버 함수 실행, 스케줄 수정 없음. 현재 실제 owner resolver/생성 시각 witness/Sheets CAS 및 순번 14열 계약 등 7개 결속의 외부 증거 필요는 유지한다.

## 상태 구분
- MUSE 후보 모듈 통합·격리 검증 완료. actual owner config 및 외부 접근 권위 결속은 미완료.
- PR draft는 **미배포 검토용**. 자동 병합 또는 deployment 금지. 실서비스 버전·캐시 변경 및 운영 Writer 실행과 분리.
- 오늘 22:35 RAW 자연 실행 및 별도 12/28 NAV/NH, 2027 TWAP 확인 일정은 변경 없음.

## CI 진행 중 추가 재현 및 개선 (12:02 KST)
- 첫 PR web-check의 실제 브라우저 아이콘 fixture가 새 공통 평가 검증/종목키 helper를 로드하지 않아 `_portfolioRowVerified734_ is not defined` 발생. 운영 코드를 우회하거나 검사를 무시하지 않고 실제 helper와 그룹 계산기를 fixture에 연결해 로컬 markup 준비를 실행 확인. 로컬 Chromium 실행파일 부재로 실제 레이아웃은 GitHub web-check 재실행으로 검증한다.
- 11:55 운영 진단 보류를 구현과 대조한 결과, 기존 정확 소스 승인 함수에는 v9.320 전체 source blob pin이 있지만 inventory 자체의 중복 version allowlist에는 9.320이 빠져 있음. 정확히 승인된 9.320 합성 GET 응답으로 동일 `BLOCKED` 재현. 새 후보는 정확한 전체 소스 pin 검증을 먼저 통과한 9.283+ full releases만 분류하도록 단일화. 변조 v9.320은 여전히 미확인으로 차단. 기존 계약 검사 통과. 실제 run의 소스가 정확한 9.320인지 로그는 밝히지 않으므로 운영 결과를 소급 승격하지 않는다. 실제 원본 수정/재진단 없음.
- 두 번째 CI에서 실제 아이콘/레이아웃 단계는 통과했으나 거래편집 재열기 Chrome 검사가 기존 격리 종목에 통화 근거를 제공하지 않아 미확인 평가 원가 880원을 확정 시세 1120원으로 기대했다. 격리 ETF의 명시적 KRW/KRX 기초정보를 저장 fixture에 넣고, 미확인 통화는 여전히 차단하는 별도 브라우저 검증을 추가했다. 기존 합성 계좌 추가가 동일 거래 ID를 복사하던 부분도 실제 독립 거래별 합성 ID를 유일화하였으며 기대 수량·원가·수익률 자체는 그대로 검증한다.
- 세 번째 브라우저 CI에서는 명시 통화 master를 넣으니 이전 종목명이 같은 코드로 자동 등록되어 코드 master의 이름·통화를 덮어쓰는 실제 부작용이 노출됨. 공통 보유 동기화가 코드 일치 시 별도 alias master를 만들지 않도록 수정하고 표시용 보유명을 검증된 master로 연결했다(원장 자체 이름 변경 없음). 실제 reducer에 구 종목명과 동일 코드 master를 주입해 수정 전 master 2개/실패, 수정 후 1개·KRW 확인 평가·원장 원래 이름 보존 재현. 후속 경계시험 13/13, 기존 보유/거래 계좌 검사 통과. 실제 브라우저 CI로 재검증 예정.
