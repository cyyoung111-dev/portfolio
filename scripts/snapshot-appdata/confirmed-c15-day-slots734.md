# C15 당일 보충 창 후보

기준 커밋 27ad41c, Issue #734의 #8218804890. 비공개 선언 3개만 추가한 격리 후보다. 서버 설치·예약·승인 발급·금융 실행 기능은 포함하지 않는다. 함수·의존성 지문은 같은 이름의 JSON에 있다. 의존성 파일 지문은 PR 원문 대조용이며 전체 파일 교체 목록으로 사용하지 않는다.

## 선택 이유와 한계

- 현행 12/30 NAV·공동발행·평가의 최초 시각은 12/31 08:45이고 FX는 12/30 22:10이다. 20:05 기준 각각 12시간 40분, 2시간 5분 차이다. 원천 시각이나 절감 실측을 뜻하지 않는다.
- 같은 날짜 정책을 추가하면 기존 queue와 batch가 기간 중복으로 거절한다. 기존 다일 정책을 삭제·분할하면 시작된 날짜, 과거 영수증 및 복구 참조를 옮겨야 한다. 원래 정책과 작업은 그대로 두고 이미 당일 권한이 있는 미착수 의무에만 별도 승인으로 보충 창을 제안한다. 기존 정책이 당일 권한을 주지 않으면 SAME_DAY_POLICY_REQUIRED 또는 SAME_DAY_NAV_REQUIRED로 보류한다. 이 경우 이번 후보만으로 오늘 처리할 수 없다. 향후 기간의 최초 창을 승인할 때 당일 계약과 정확일 작업을 함께 준비해야 한다. PROSPECTIVE_FIRST_CLOSE_734의 19시 전 제한과 08:45 NAV 계획 적합성은 유지된다.
- 당일 보충 승인은 기존 소유자 검토 경로에서 별도로 제공하는 c15-day-supplement-734 불변 참조다. 승인 범위, 날짜, approvedAt/notBefore/expiresAt, 새 approvalReceipt, 원래 순서의 originalWindows SHA, policyRef, fxPolicySha, basis를 포함한다. 같은 날짜·계획·원천·대상·기존 정책에 묶인다. 제어 갱신·관측 결과는 별도 실행 지문에 결속한다. 공식 공표별 재승인을 생성하지 않는다. 공표 자료는 독립 검토한 c15-release-734의 code, provider, rawSha, observedAt, date, planSha, jobSha를 대조한다. jobSha는 [date, 원래 obligationSha, code, planSha]의 canonical SHA다. 실제 동일한 계약의 공표 증빙이 없으면 보류한다.
- 입력 s는 기존 owner 검증에서 얻은 현재 승인·활성·C15 work·물리 inventory·ledger 및 원천·HEAD·복원·pending·단일 Writer·백업·날짜별 선행 상태를 담는 **격리 스냅샷**이다. s.clock은 검증된 ACK, s.due는 검증 후 본문, s.attempts는 해당 보충 창의 실행 상태다. claim, journal, independent, archive는 미착수 확인 때만 null이다. 임의의 입력을 운영 증빙으로 신뢰하면 안 된다.

## 정규 경로와 결합 조건

1. 기존 15분 dispatcher의 변경·기한·미결 신호가 있을 때만 검토한다. 미결, 독립 저장 및 보관 consent/publish/save, 다른 Writer, 백업 창은 차단한다. 기존 STARTED/PERSISTED/VERIFIED_READBACK은 원래 저널에서만 복구·재조회한다. 과거 보류·확정·영수증을 새 승인에 귀속하지 않는다.
2. _prepareC15DaySlots734_는 기존 queue, 원천 계획, 실제 MAR 정책, 공급자별 공개일, sameDayObservation, 정확일·미국시장 적용 여부를 확인한다. NAV는 공표가 확인된 미수신 펀드만 C_MARKET_DATE로 제안한다. 종가는 기존 정확일 경로만 이용한다. FX는 공식 증빙과 16:00 이상 22:00 미만 EARLY_KMB를 사용한다. 원래 22:10은 보존한다. 기존 영수증은 원본 결속과 재조회로 확인하며 불확실하면 다시 수집하지 않는다.
3. 종가·두 NAV·FX 및 독립 복원 가능한 평가 기준과 선행일이 확인되면 JOINT와 EVAL을 함께 제안한다. 기존 dependency index에서 JOINT가 먼저다. 화면 공개는 원래 단일 Writer의 실제 저장과 독립 재조회 후에만 가능하다. 회계 자정 마감과 백업은 독립이다. TWAP 2027은 열지 않는다.
4. _c15DaySlotCas734_는 불변 입력에서 STAGE, READBACK, ROLLBACK을 모의한다. 실제 잠금 획득이나 쓰기는 하지 않는다. 새 상태를 한 번에 채택하는 비교 교체 모델이며 READBACK은 재계산 후 STAGED_ONLY로 끝난다. 응답 유실 시 동일 지문을 먼저 읽는다. 시작 전 원복은 제안만 철회하고 revision을 증가시킨다. 시작 후에는 원래 승인·저널을 보존하고 강제 원복하지 않는다.
5. 실제 연결 전 별도 승인이 필요하다. _confirmedC15CompileWindows734_의 정확 의무·중복 검사, _confirmedC15OwnerState734_의 work/approval/consumer와 제어·만료 결속, _runConfirmedC15Owner734_의 ACK/시도 이력 및 _confirmedC15Index734_의 전체 작업 순서를 함께 확인한다. 기존 consumer와 새 메타데이터가 섞인 동안 실행하지 않는다. EARLY_KMB의 일반 반환만으로 준비 완료로 세지 말고 실제 독립 RAW와 FX 조회를 확인한다. 원래 예정 시각에도 저장된 같은 의무는 재조회하고 미완료만 복구한다. 새 물리 예약은 필요 없다. 이 PR에서 해당 기존 선언 및 운영 연결은 변경하지 않았다. 설치 전 취소는 별도 파일만 제외한다.

## 격리 검증

node --test scripts/snapshot-appdata/confirmed-c15-day-slots734.test.mjs

실제 PR의 queue·정책·달력·원천 필터·C15 라우팅·평가 기준·의존성 index를 실행한다. 합성 AppData와 원천 추출·보관 검증 대역을 사용했다. 공표 전 0개, 공표 후 두 NAV 및 FX 3개, 한 펀드 기수신 시 2개, 전부 수신 시 JOINT와 EVAL 후보 2개 중 최초 JOINT 1개다. 제안 수이며 API·실행시간 절감 실측이 아니다. 실제 운영 적합성, lock 지연 및 공급자 응답은 미검증이다.
