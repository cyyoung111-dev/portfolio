# 포트폴리오 뮤즈 P0·P1 검수 후보 — 수정·검증 보고

- 기준: main `d9b13e97c30a94280808a4de211c412e46a3d546`, 운영 PR #1684 별도 대조 `ae58d3b7a44eb89cf62ec62cac74dd7cbc8ef90d`.
- 승인 범위: 미배포 수정 및 격리 테스트. GitHub main/기존 PR, 실제 거래원장·NAV·Snapshot·RAW·백업·예약·GAS·Writer 변경 0. 새 PR 생성/병합/배포 0. 실제 운영 코드 해시·manifest 값 확정 안 함.
- 기존 GAS 9.285 소스 및 과거 릴리스 생성기의 고정 원본과 해시는 보존. 새 GAS 후보는 별도 파일로 분리하여 독립 계산기로 실제 합성 입력을 실행했다. 실제 선택 설치, 버전 확정 및 등록은 별도 승인/증빙 필요.
- 분류: **후보 해결** 18건 / **부분 해결** 7건 / **기존 구조 재검증** 1건. 모든 항목의 실제 운영 적용 여부는 이번 승인의 범위 밖이다.

| 항목 | 판정 | 발견 및 수정/검증 | 변경 파일(핵심) | 남은 위험·실증 |
|---|---|---|---|---|
| P0 운영 동일성 | 부분 | 현 main과 #1684 운영 혼합 설치는 동일하지 않음. HEAD·코드 SHA·배포 ID·writer 세대·웹/파일 버전·UID 연결 manifest 검증 및 불일치 시 시작 차단, 실제 readback 없으면 완료 차단. 합성 불일치·미등록 handler 검증. | muse-review-control.gs.txt, operating-manifest.unbound.json | 실제 owner server readback/배포 식별자/전체 trigger 증빙 미확정. 이번 작업에서는 확정하지 않는다. |
| P1-1 전환 fence | 후보 해결 | 새로고침 없이 연결 전환 직후 본래 URL 고정 fence. 상위 액션·하위 실제 전송 action/폼 재검사. 합성 직접 요청·실제 버튼 및 연결 전환 차단. | settings_net.js | 실제 금융 요청 미실행. 과거 transport 원본 역복원 검증 유지. |
| P1-2 aux 부분응답 | 후보 해결 | 기존 property/loan/schedule/taxTypes를 구성별 병합, 받은 항목만 새 readAt, 누락값은 stale. 이전 부동산/대출 설정·계좌 분류 상태 표시. | operating_display734.js | 실제 설정값/상환잔액은 확인 대상이 아님. |
| P1-3 손익 세대 | 후보 해결 | target/generation 확인, 이전 그래프·상세 상태 제거, await 이후 값 폐기. 지연 benchmark 합성 race와 새 날짜 상세 접근 검증. | views_history_pipeline.js, settings_net.js | 서버 운영 자연 응답은 미실증. |
| P1-4 배당 필터 | 후보 해결 | 계좌별 확인 권리수량 양수 행만 집계. 미확인 행을 별도 표시. 합성 1 확인/1 미확인 및 UI 필터 클릭. | operating_display734.js | 실제 결제일·실입금은 여전히 별도 증빙 필요. |
| P1-5 단일 Writer | 부분 | 기존 동일 authority의 입력+Snapshot CAS 구현 확인, 테스트 11/11. 새 manifest-bound entry는 불일치 및 구 Writer 미배제 상태에서 호출 금지. | muse-review-control.gs.txt, 기존 confirmed-input-authority | 구 배포/외부 Writer의 실제 배제 인프라·owner 증빙 필요. 실제 권위를 테스트만으로 주장하지 않음. |
| P1-6 Sheets TOCTOU | 부분 | 현재 read→write는 외부 편집의 원자 CAS를 보장 못함. 별도 후보에서 전체 이미지 비교/조건부 커밋, CAS 지원 port 부재는 시작 전 HOLD, 경쟁 편집 주입 시 자체 수정 0, 응답 유실 시 재시도 금지. | muse-fund-derived-atomic-v2.gs.txt, muse-review-control.gs.txt | 실제 Sheets에 셀 CAS가 검증되지 않음. 기존 함수 설치/실행 금지. 별도 통제 권위 필요. |
| P1-7 예약 spec | 부분 | handler 이름만 검사하면 시간대/스케줄 판정 불가. UID+owner schedule 증빙, lock, 일치 중복 제거/재조회, 잘못된 spec HOLD. 합성 등록/중복/오류 테스트. | muse-review-control.gs.txt | Google Trigger 객체가 실제 시·분·시간대를 직접 반환하지 않으므로 생성 영수증과 owner 증빙 필요. 예약 실제 변경 0. |
| P1-8 하드킬 gate | 부분 | exact execution correlation, release/handler/start/end, terminal proof, 독립 commit journal, 원자 retirement 검증. 증빙 미확보 시 유지, 재Writer 없음. | muse-review-control.gs.txt | Process API의 이름/시각만으로 실행 ID를 단정하지 않음. 실제 owner correlation/연결 필요. |
| P1-9 RAW 재개 | 기존 재검증 | main에 없는 #1684 별도 후보에 RAW 커서, checkpoint, version readback, 분할 및 재개 이미 존재. 최신 #1684 파일 직접 격리 실행 65/65 성공(중단→재개→복원, 실제 어댑터, 갱신 레이스 등). 중복 구현 안 함. | 기존 #1684 confirmed-regular-operations.test.mjs | 실제 무인 정규 RAW 실행 증거 별도. 금융 익일 NAV 공표와 구분. |
| P1-10 실행예산 | 부분 | 기존 #1684 RAW 잔여시간/I/O guard 확인. 후보 stage별 최대 소요시간 preflight, elapsed receipt, 예산 미달시 재개 위치 반환, 정상 대기는 성공으로 표시 안 함. | muse-review-control.gs.txt | 실제 금융 archive entry adapter 결속과 자연 실행 측정 필요. |
| P1-11 중복 | 후보 해결 | 동일 ID 매수 10×2 → 기존 20, 수정 후 10 1회 계산; 내용 충돌 ID HOLD. 원장 저장/동기화 보류. GAS v2 후보 중복 ID 거부. | portfolio_service.js, data.js, muse-trade-reducer-v2.gs.txt | 조회본에 ID가 없는 동일 거래를 임의 삭제하지 않음. |
| P1-12 순서·날짜 | 부분 | 동일일 순서 반전: 기존 실현 0/200, seq 1/2 부여 후 배열 순서 무관 200/200. 불가능 날짜/혼합 거래 순서 미확인 HOLD. GAS v2는 explicit seq 지원, 기존 검증된 물리적 원장 순서 유지. | portfolio_service.js, muse-trade-reducer-v2.gs.txt | 운영 원장의 순번 입력·저장·readback 계약 및 구 자료 매핑은 별도 승인/이행 필요. 실제 순서를 임의로 부여하지 않음. |
| P1-13 초과·음수 | 후보 해결 | 과매도·음수·비수치 검증, 부분 clamp로 손실 숨김 제거. 보유 10, 매도 15는 확정 P/L 계산/저장 보류. 편집 오류시 성공 toast 금지. | portfolio_service.js, data.js, views_trades.js, mgmt_trade.js, GAS v2 후보 | 실제 사용자 원장 수정 없음. |
| P1-14 비USD FX | 후보 해결 | JPY 미환산 기존 10,000/−80,000 확정 표기 → 미확인, 원가 참고만. 통화/시장/일자/연결 검증 증빙 없는 외화 미평가, USD 기존 분리 유지. | portfolio_service.js, views_tradegroup.js | 실제 비USD 일자별 정규 공급자 증빙은 별도 연결 필요. |
| P1-15 NAV | 후보 해결 | NAV 미확보시 기존 행 사라짐 → 보유 행·참고 원가 유지, 좌수/단가 미확인, 확인 평가 합계 제외. | portfolio_service.js, views_portfolio.js, views_table.js | 실제 계좌 직접평가 및 공표일 검증 별도. |
| P1-16 그룹 reducer | 후보 해결 | 10주×100 → 2:1 → 20주×60 = 실현 200. 공통 reducer, 코드+통화 도메인 키, 계좌단위 비용 및 감사, 동일 이름 링크 코드 연결. 외화 근거 없으면 미확인. | portfolio_service.js, views_tradegroup.js, views_trades.js | 관리 조회본은 원래 저장 기준이며 재계산하지 않음. |
| P1-17 GAS 계좌 | 후보 해결 | A 10×100, B 10×200, B 전량매도 후 A 원가 1,500이 아니라 1,000. 동일 코드라도 계좌 단위 이동평균 후 잔여원가 합산. 실제 captured-input v2 격리 시험. | muse-trade-reducer-v2.gs.txt, muse-confirmed-financial-calculator-v2.gs.txt | 이전 역사적 릴리스 원본은 보존. 신규 계산 버전 결속/설치 전 필수 승인. |
| P1-18 권리수량 | 후보 해결 | 무보유 매도 후 매수 10주의 음수 이월 방지. 기준일 참고 포함/배당락일 경계 별도 API. 합성 10/0. | data.js | 실제 권리 확정·결제일·실입금은 별도. |
| P1-19 세후 | 후보 해결 | 사용자가 제공한 기존 계산 규칙 기준 40,000,000 전액 특례 적용시 세후 33,840,000 → 32,520,000, 동일 reference 식. 법령 신규 판단 아님. | plan_calculations.js | 실제 과세적격 및 세액신고 미검증. |
| P1-20 기간수익률 | 후보 해결 | 음수/0 분모 구간이 지수 100에 동결 → 미확인 구간 및 재시작, 전체 기간 수익률·MDD 보류. 동일일 같은 값 dedup, 충돌 불연속. | views_history_utils.js, views_history.js | 실제 현금흐름/누락 구간 원본 검증 별도. |
| P1-21 합계/키 | 후보 해결 | 원가 참고를 확인 평가·손익·비중에서 제외, 미확인 비용 분리. 코드+통화 키, 평균단가 가중, 상이한 가격 미확인, 도넛 확인 대상만. | views_portfolio.js, views_system.js, views_table.js | 기존 관리 모드의 확정 저장 합계는 유지. |
| P1-22 빈 카드 | 후보 해결 | 빈 상태 평가/원가/P&L/%/순자산 5개 모두 ‘—’, 0과 구분. PC·390px 실제 앱 진입 검증. | views_system.js | 실제 계좌 연결 없음. |
| P1-23 대출 | 후보 해결 | 입력 후 강제 재렌더. 실제 상환 일정은 상환 방식·금융기관 CSV 필요함을 입력 전에 명시, 임의 스케줄 생성하지 않음. 합성 80,000,000원 카드·부동산 화면 일치. | views_asset_loan.js | 실제 금융기관 일정 별도. |
| P1-24 Excel | 후보 해결 | 빈 상태 버튼 실제 클릭 시 파일 대신 “내보낼 자산 데이터가 없습니다” 상시 상태 명시. 라이브러리 오류도 명시. | views_plan_export.js, views_plan.js | 실제 사용자 파일/금융 원본 내보내기 재실행 안 함. |
| P1-25 은퇴 | 후보 해결 | 직전 저장값과 입력 변경 미반영 상태 구분. 관리 모드의 가정 결과는 입력 변경 즉시 무효화. PC/390px 실제 저장·재계산·가정 버튼 클릭. | views_plan_retirement.js, views_plan.js, operating_display734.js | 실제 자산 기반 은퇴 판단이 아니라 합성/가정 계산. |

## 자기 재검토에서 추가 발견 및 개선

- 상위 API fence를 우회할 수 있는 실제 URL/POST body override까지 검증하도록 강화.
- 손익 그래프뿐 아니라 날짜 상세 요청의 이전 연결 응답 폐기.
- 종목별 거래 감사에서 분할·코드+통화 기준 및 계좌 집계 일치, 그룹별 정확 코드 링크/거래 추가.
- 부분 저장 또는 검증 보류 후 성공 toast 방지, 불확실한 CAS 결과는 자동 재시도 금지. 정상 대기는 완료로 변환하지 않음.
- 과거 고정 배포 후보 생성기가 최신 UI 변경으로 깨지지 않게 역사적 원본과 보호 tail 정확 해시 유지. 기존 테스트를 면제하지 않고 실제 공통 reducer와 실제 네트워크 helper를 테스트 fixture에 연결.

## 실제 운영 전 필요한 조건

1. 승인된 owner-side 읽기 증빙으로 정확한 실제 서버 코드 구성 및 배포·UID·스케줄·세대 연결 확인.
2. 외부 Sheet Writer를 배제하거나 검증된 조건부 쓰기 권위 사용. 실제 Process API와 실행 증빙 correlation 채널 검증. 
3. 저장된 기존 거래의 동시일 순서/계좌별 매핑의 승인된 읽기 검증 및 신규 순번 계약 결정. 이전 기록을 추정 순번으로 덮어쓰지 않는다.
4. 변경 파일들의 신규 배포 판본·캐시 및 실제 server readback 조건을 확정한 뒤, 별도 승인된 PR/CI/선택 설치/배포에서 진행. 이번 리뷰는 버전과 실제 배포를 확정하지 않았다.
5. 예정된 정규 RAW, NAV/NH 개장일, 연초 환율 전환 실증은 별도 기존 일정을 유지하고 수동 중복 기동하지 않는다.

## 기술 근거

- Google Apps Script Trigger API: https://developers.google.com/apps-script/reference/script/trigger — handler, event type, UID 등을 읽을 수 있으나 시/분/시간대 getter 미제공.
- Google Apps Script Processes: https://developers.google.com/apps-script/api/reference/rest/v1/processes — Process 응답의 이름/시각/상태만으로 exact own execution ID 확정 불가.
- Sheets batchUpdate: https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets/batchUpdate — 요청 묶음의 원자 적용과 별개로 동시 편집 후 상태를 보장하지 않음. 일반 read-then-write를 CAS로 간주하지 않음.

## 시험 결과 (격리, KST 12/26 11:03 기준)

| 시험 | 결과 | 증빙 |
|---|---|---|
| 전체 CI 정의의 검사 명령 중 고유 명령 | 최초 417/422, 5건 실패 후 각각 원인 수정/환경 통일 재시험 5/5, 최종 422/422 | check-inventory.json, verification-summary.json. 고유 명령별 실행이며 GitHub Actions 실행 또는 전체 fail-fast 단일 CI 성공으로 표기하지 않음. |
| 기존 웹 전체 CI 체인 | 통과 | 로컬 npm run check:web:ci (TZ=UTC/격리 Chromium/임시 GITHUB_OUTPUT). |
| 신규 MUSE 시험 | 통과 | check-muse-portfolio-candidate.mjs, 제어·CAS·manifest·계산 후보 합성 시험 포함. |
| 신버전 독립 계산기 | 3/3 | 국내·USD·NAV 기존 결과 보존, 계좌별 원가, 오류 입력 차단. |
| 기존 단일 권위 시험 | 11/11 | confirmed-input-authority.test.mjs |
| 최신 #1684 RAW | 65/65 | confirmed-regular-operations.test.mjs, 운영 호출 0. |
| 마지막 자체 재리뷰 실제 버튼·메뉴 | **40/40 (1280px 20, 390px 20)** | verify-muse-candidate-browser.cjs, 실제 11개 메뉴 각각 확인, JS 오류 0. 사용자 프로필 및 원본 접근 0. |
| GitHub CI/PR/운영 설치·배포 | 미실행 | 승인 범위 외. |

5건 재시험 원인: 역사적 테스트가 공통 reducer 함수가 포함되지 않은 VM fixture를 사용한 점, 고정된 과거 receipt 조합 입력과 새로운 히스토리 차트 변경을 혼합한 두 검사, 실제 새 network fence 의존성 누락 fixture, KRX 시험의 runner 기본 시간대 차이. 역사적 고정 해시는 유지하고 실제 기능을 실행하도록 보완했다.

정규 운영은 변경하지 않았으므로 표시 앱 최신 운영 버전은 20261226-4 그대로이다. 운영 자동화 정상화 완료 또는 신규 코드 배포 완료로 판단하지 않는다.
