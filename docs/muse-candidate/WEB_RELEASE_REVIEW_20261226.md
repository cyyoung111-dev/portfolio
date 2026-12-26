# PR #1699 배포 전 최종 리뷰 (2026-12-26 KST)

J의 12:16 KST 조건부 병합·배포 승인: 검토상 문제가 없고 CI 통과 시 웹 공개본 배포. 새 owner GAS 모듈, Writer, 금융 원본 및 기존 정규 예약은 운영 반영하지 않는다. 해당 모듈은 아직 실제 서버/owner resolver/등록시각/단일권위 결속 7개 증빙이 남으므로 격리된 후보 파일로 유지한다.

## 배포 전 재현·수정
- 배포를 위해 PWA release namespace와 service-worker registration을 20261226-5로 맞추고 변경된 19개 JS 및 버전 계약상 settings_fetch 1개(내용 미변경)의 HTML 및 precache URL을 일치시켰다. 기존 버전 운영 앱에서 구/신 스크립트 혼입 방지. 다른 GitHub Pages 앱 캐시까지 삭제하던 worker activate를 portfolio-cache-* 이전 namespace만 삭제하도록 범위를 제한. SW 쓰기·외부 API 캐싱 금지 유지. synthetic cache 검사 20/20 및 기존 maintenance version gate 통과.
- 원장 편집, 삭제, 날짜 정정, 계좌 변경 시 기존 후보는 정합성 검사 실패 이후 메모리 배열이 바뀔 수 있었다. 전체 제안 원장을 미리 검사하고 통과한 경우에만 반영한다. 검증 실패 시 원장 유지, commit 0. localStorage 실제 저장 실패는 성공으로 반환하지 않는다. 기존 원장에 대한 실제 쓰기 작업 없음.
- 일괄 입력은 유효한 행을 구성한 뒤 일괄 전체 preflight. 기존 parseInt 수량 절삭 제거, 양수 수치 및 일자 검증, 무보유 매도 차단, 실패 시 가짜 완료 알림/중복 재시도 방지. 테스트에서 0.125주 보존, 오입력/무보유 매도 원장 변경 0.
- 실제 서버 연결 전 제어용 모듈은 이번 웹/PWA 배포에 활성화하지 않으며, src/gas/apps_script.gs 무변경. GAS 9.285 기존 main 소스는 자동 배포 manual-only gate에 의해 CI 성공만으로 실행되지 않는다. owner 실제 설치와 기존 PR #1684는 별도 승인/검증 대상.

## 승인 게이트
- 최신 head review + 동일 head CI 3종 통과, 실제 PC/narrow Chrome 조작 검사, 최신 main과 병합 충돌 여부 확인 후에만 병합. 병합 성공 후 Pages 공개본 release 확인 및 데이터 읽기·메뉴 동작은 별도 확인. 운영 사용자 거래 편집/Writer 수동 실행 금지.
- 기존 운영 legacy 인벤토리 run 51886908696에서 VERSIONED_SOURCE_UNVERIFIED: 추가 routable 0, source GET 1/1, pin 분류 결함 후보 수정. 실제 source 동일성은 미확인. 기존 독립 owner RAW 22:35 및 NAV/NH/TWAP 예정 유지.
- 12:24 KST 첫 배포 후보 GitHub web-check/거래 후보 CI 통과(Chrome 12/12), quality-check는 KRX test의 20261012-1 고정 URL assertion에서 보류. 해당 검사를 최초 검토 판본 이상 및 HTML–SW 실제 동일 버전 확인으로 변경. KRX 휴장·거래일 회귀 시험과 release 20/20 재통과. 테스트 완화 대신 배포마다 새 버전을 검증하도록 수정했으며 최신 전체 CI 재실행 필수.
