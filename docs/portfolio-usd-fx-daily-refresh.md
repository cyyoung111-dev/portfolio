# USD 환율이력 일일 보충: 운영 연결 전 점검

한국자금중개 [외환환율](https://www.kmbco.com/kor/rate/exchange_rate.do)의 USD 일자별 [엑셀 예시](https://www.kmbco.com/kor/rate/exchange_rate_excel.do?dType=USD&sDate=2026-12-01&eDate=2026-12-04)에서 정확한 일자와 **매매기준율**만 사용한다. XLS 열 `종가` 또는 재정환율/현찰/장중 값으로 대체하지 않는다. 날짜는 KST. 2026년 MAR만 허용한다. [서울외국환중개 2027년 TWAP 변경 공지](https://www.smbs.co.kr/ExRate/Twap.jsp)에 따라 2027년은 공식 원천·공표 기준 검증 후 별도 적용한다.

`python scripts/preview-usd-fx-daily.py --target YYYY-MM-DD --sheet-json private-range.json [--closed-json independently-verified-closures.json]`은 운영 접근 없이 검증된 A:C 전체 값 사본만 읽는다. A1:C1은 `날짜 | 통화 | 환율`, 날짜는 ISO 텍스트, 환율은 KRW/1 USD 숫자다. 엑셀 판독은 `xlrd` 사용. 기존 USD 키가 같은 값이면 변경 없음, 다르면 중단. 중복·누락 날짜·기존 통화 오염에는 쓰지 않는다. 현재 날짜 확정값이 없으면 공표 미확인으로 남긴다. 토·일과 검증한 2025-12-31/2026-01-01은 휴장 규칙에 포함된다. 그 밖의 평일 휴장은 별도로 증명된 날짜만 명시하고, 누락만으로 휴장 처리하지 않는다. 휴장일에 공식 원천이나 저장 행이 있으면 충돌로 멈춘다. 확인된 휴장도 행을 만들지 않는다. 미확인 중간일이 있으면 오늘 값만 덧붙여 과거의 구멍을 가리지 않는다. 테스트: `python scripts/check-usd-fx-daily.py`.

## 연결 후보와 쓰기 선행 조건

- 기존 22:30 KST 포트폴리오 통합 점검 안에 독립 항목으로 도입하는 편이 중복 예약이 없다. 다만 22:30은 같은 날 저녁 평가 전에 필요한 환율을 보장하지 못한다. 먼저 공식 행의 실제 게시 시각과 사용 경로를 기존 일일 점검 1~2회에서 확인한 뒤 평가 전에 필요하면 기존 승인된 읽기 점검 슬롯의 재사용을 검토한다. NAV 자동 실행에 쓰기 범위를 묵시적으로 추가하지 않는다.
- 자동화가 컴퓨터/쉘 또는 공식 XLS 응답을 읽을 수 있고, 표의 동일 문서·동일 탭을 제한된 쓰기 도구로 취급할 수 있어야 한다. 연결 계정의 권한을 확인해도 개별 예약 실행에서 접근 성공이나 대화 컨텍스트의 자동 승인을 보장하지 않는다. 자동화에서 필요한 도구·승인·첨부 검증값이 없으면 수동 대체 쓰기가 아닌 운영 점검 항목의 미확인으로 남긴다.
- 승인 후에도 실행 직전 전체 A:C 키와 정확한 다음 행을 다시 읽고, 원천·기존 파일이 바뀌었거나 동시 실행이 있으면 중단한다. 확인된 **맨 끝 한 행** 외 수정·정렬·삭제·다른 탭 접근은 금지. 일반적인 Google Sheets 행 추가는 사전 읽기와 같은 트랜잭션이 아니므로, 전용 단일 실행자/Lock과 멱등성 대사를 먼저 검증해야 한다. 추가 후 한 행/키만 재조회하여 적재 1건 또는 변경 없음으로 기록하고 검증 실패 시 재시도하지 않는다. 이 변경에는 쓰기 구현·예약 변경·배포가 없다.

Operational transition on 2026-12-04 KST: the existing weekday 22:30 consolidated check now contains a narrowly authorized read/append/re-read step for the verified FX tab only. This configuration is not proof of its first unattended run. The locally verified historical export through 12/3 lacked a 12/4 row when inspected; no substitute was inserted. The 2025-12-30 USD MAR 1433.90 is a single verified boundary row for 12/31–1/1 carry; the planner accepts this exact seed and never writes a pre-2026 row. The reader candidate in this review is review/test code only, not deployed.
