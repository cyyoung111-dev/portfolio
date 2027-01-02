# C15 소비자 지문 교체 후보 · 운영 미실행

기준은 #734의 8205769414와 confirmed-c15-rebind734.json이다. 각 행은 파일, 선언명, 이전 SHA256(null이면 부재), 다음 SHA256 순이다. 선언은 함수 전체 문자열의 CRLF만 LF로 변환한 UTF-8이다. 고정 URL·배포·UI·Runtime과 3개 실물 UID를 보존한다. 기존 cutover 재실행, 새 창 생성, 만료 연장, 이전 승인 재사용은 허용하지 않는다.

## 승인 전 확인

1. 기존 원복본과 서버 파일 전체를 대조한다. bootstrap 두 선언이 모두 없고 core 8개 일치·3개 부재, 구 Runtime 지문 일치, 다른 편집·물리 실행·백업·미결 없음, 다음 실제 시계까지 준비/편집/개방/원복 여유가 있어야 한다. 등록 시각만으로 유휴를 판단하지 않는다. 혼합본에서 11개만 반영한 실제 전체 consumerSha를 별도 산출하고 역변환 후 모든 파일 SHA를 확인한다.
2. 소유자의 별도 승인으로 전용 비공개 모듈 두 선언만 추가하고 서버 SHA를 대조한다. 공용 진입점과 트리거는 추가하지 않는다. _ownerRebindC15ConsumerGas734_('PREVIEW')는 기존 지문·승인·복원·계획·작업·만료 보류·실물 UID를 확인한다. 결과와 참조는 비공개로만 다룬다. 검증되지 않은 NAV 보충 승인, 후속 계획/intent/stored successor, 미확인 DIRTY/CLAIMED, 오래된 projection, 불일치는 중단한다. 임의로 지우지 않는다.
3. 기존 신뢰된 소유자 발급 절차로만 다음 AppData 불변 기록을 준비한다. 발급 권한이나 실측 근거가 없으면 중단한다. 이 모듈은 소유자 동의나 유휴 증명을 발급하지 않는다. 기존 _readJointCashRecord734_ 명명·신원·바이트 검증을 적용한다.
   - c15-consumer-rebind-734에는 PREVIEW 반환값 전체, scope=C15_CONSUMER_ONLY_734, ownerApproved=true, 새 issue734-comment-번호 형식 approvalReceipt, 실제 approvedAt, consumerSha(혼합본), expiresAt(승인 후 15분과 until 중 이른 시각 이내)을 결속한다. 모든 시간은 Unix ms다. 작업 허가 시간과 기존 업무 만료를 구분한다.
   - 각 변경 직전 실행 목록을 새로 대조한 c15-owner-idle-734에는 ownerReviewed, grantRef, phase, activeExecutions(자기 호출 제외 0), inventorySha, observedAt(승인 이후 120초 이내 관찰), safeUntil(다음 호출 전 안전 종료 한계), OPEN/ROLLBACK에는 FENCE가 반환한 정확한 intentRef가 필요하다. 실제 호출 목록과 안전 여유는 GAS 트리거 목록에서 알 수 없어 소유자의 독립 관측이 필수다.

## 실행과 원복

- 비공개 함수에 phase, grantRef, idleRef 순으로 전달한다. FENCE가 기존 승인으로 재검증하고 activation, 기존 NAV 보충 승인이 있으면 해당 관측 승인, approval, hold, schedule, readiness, control과 전환 intent를 새로 저장·재조회한다. 이 단계에서 새 발행 권한은 열리지 않는다. UserLock 내 ScriptLock으로 intent 기록 후 control_ref를 닫는다. FENCED와 intent, 제어 부재를 서버에서 확인한 뒤에만 11개 선언을 선택 편집한다. 중단이나 응답 유실 시 기존/신규 제어와 intent를 먼저 읽는다.
- 11개 및 비대상 전체 파일 서버 SHA, 전체 consumerSha, 새 물리 유휴 증빙을 확인한 후 OPEN한다. 불변 기록 재구성 대조, 실제 새 consumer의 기존 owner/renewal/hold 검증, 동일 HEAD·UID·pending CAS 후 plan-keyed activation과 승인·보류·projection을 먼저 바꾸고 control_ref를 마지막에 연다. 원래 작업·복원·예약·ACK·만료는 유지한다. 구 갱신 영수증을 복제하지 않는다. C15_REBOUND_READBACK 후 실제 기존 자연 갱신이 새 controlSha를 확인하고 다음 정규 호출이 정상인지 별도 확인한다. 수동 Writer 호출 금지.
- 제어가 닫혀 있을 때만 원본 8개 복귀 및 신규 3개 제거, 전체 지문과 이전 consumer 재확인 후 같은 유효 grant 및 새 ROLLBACK 유휴 증명으로 ROLLBACK한다. 부분 적용은 이전/새 값만 허용한다. 제어 개방 응답 유실은 실물 포인터 확인 후 같은 방향만 재조회한다. 이미 열린 새 제어, 이질 포인터, 시간 부족/만료, 승인·HEAD 변경 시 강제 복구 금지. 별도 소유자 복구 검토가 필요하다. intent 기록 후 기존 제어가 그대로 남으면 기존 코드를 유지한다. 감사 intent는 일회용으로 보존한다. 개방 검증 후 별도 승인 범위 내에서 비공개 임시 모듈만 제거하고 서버 원문 재확인한다.
- 격리시험은 가상 시계·메모리 AppData·소유자/활성계획/복원 입력 대역과 실제 C15 owner·inventory·hold·불변 레코드 함수를 연결한다. 실물 GAS 잠금·Drive·승인·실행 지연은 증명하지 않는다.

## 기존 NAV 관측 승인과 반환된 공동발행 보류의 승계

1. PREVIEW와 FENCE에서 동일한 실제 자료를 읽는다. 현재 유효한 NAV 포인터가 있으면 현재 plan, policy, activation, consumer 및 두 기존 경로를 _readReviewedEarlyNavInboxScope734_로 검증한다. 정확일·펀드·공식 출처·달력 지문·공표 가능일·당일 관측 제한·만료는 그대로 둔다. 승인 범위에 기존 관측 승인의 지문 교체가 명시되어야 한다. 새 영수증은 이전 관측 참조를 보존하고 새 activation과 consumer에 결속한다. 새 승인 시각 이전으로 소급하지 않는다. 유효한 기존 NAV 승인 만료를 넘는 작업 grant는 거절한다. CAS 대상에 이 포인터를 포함하고 부분 실패 시 원래 참조로 되돌린다. 포인터 삭제나 관측의 발행 권한 전환은 없다.
2. DIRTY이면 단순 유휴·pending=false·일부 NAV ACK로는 부족하다. C_JOINT_DATE 당일 유효한 원래 작업과 claim, 이전 제어 갱신 영수증, 원래 work의 clock.deferred 위치 및 claimSha, 현재 HEAD/source 및 세대, 아직 ACK되지 않은 위치와 cooldown, 대상일 joint_market734_ 저널 부재를 검증한다. 일반 ACK, 불명확한 결과, 다른 업무, 미결, 이미 발행·부분 기록이 있는 경우 보류한다. 기존 ACK와 보류 기록은 편집하지 않는다.
3. 실행 전 실제 pointerSha를 기존 adapter로 다시 계산한다. 단일 보류 기록 추가분만 제거해 일치하지 않는 경우 임의 생성 금지. 같은 실행 직전 보관된 기존 c15_clock_ack 원문이 있는 경우에만 PREVIEW 네 번째 인자 priorClockRaw로 제공한다. 이때도 보관본의 자체 지문·위치 보존과 전체 실행 전 포인터 일치가 필요하다. 비공개 PREVIEW 결과의 claimSha·priorClockRaw까지 별도 grant에 그대로 결속한다. 증거 부족은 기존 정규 회차의 독립 재조회로 해소될 때까지 중단한다.
4. FENCE 전에 유휴·안전 시간과 원복 여유를 별도로 확인한다. 기존 DIRTY와 ACK는 변경 없이 고정하고 저널 부재 등은 제어 개방 직전까지 대조한다. OPEN 또는 닫힌 상태의 ROLLBACK 후 실제 자연 갱신과 정규 reconciliation에만 맡긴다. 재결속은 완료·재실행을 선언하지 않으며, 기존 재개 시각과 마감·수집 권한은 유지한다. 기한을 넘길 위험이 있으면 시작하지 않는다. 12/30 작업창의 당일 확정 가능성은 별도 검토 대상이다.

## 11:03 진단 이후의 단일 읽기와 보류 기준

기존 11개 중 Route 선언이 변경되었다. 이전 0c25a1a1… 혼합 지문과 grant를 재사용할 수 없다. 신규 혼합 파일과 전체 소비자 SHA를 반드시 현장에서 산출한다.

* 구 원문을 둔 상태에서 별도 승인받은 비공개 모듈의 _ownerRebindC15ConsumerGas734_('INSPECT') 한 번만 사용한다. 항상 eligible=false이며 승인 발급·포인터 쓰기·원천 호출을 하지 않는다. pending이면 즉시 보류한다. 기존 owner/제어/복원 근거 검증 실패는 예외로 중단한다. 운영 로그나 공개 댓글에는 식별자·참조 원문을 남기지 않는다.
* navSha는 #8183675080 등록 원본 SHA와 비공개 대조한다. 원본 해시, 만료, 당시 승인과 결속된 plan·policy·activation·consumer의 역사 검증을 구분한다. 이전 활성 시각의 읽기는 감사 전용이다. 현재 유효한 보충 승인만 새 지문에 결속한다. 만료된 경우 등록 증빙 일치 및 별도 보존 승인 후에만 PREVIEW의 retiredObservationRef를 그대로 사용하고 grant에 retainExpiredObservationOnly=true를 명시한다. 원래 포인터와 원본은 바꾸지 않는다. C15 승인에 만료 참조만 남기고 Route는 그 정확한 참조의 만료를 재확인해 보충 작업을 0개로 처리한다. 원래 달력과 공식 release가 허용한 작업만 남는다. 과거 승인 검증 실패·시각 불명·포인터 변경은 차단한다.
* claimAt, route, matchingPosition, matchingDeferred, clockDigestMatches, deferredRoute, deferredCooldown, currentPointerMatchesClaim, headMatchesDeferred, sourceCurrent 및 journal을 대조한다. 원천 result/replay, FX, saved 포인터는 존재만 표시한다. closePins=null은 미판정이다. 동일 실행의 claim 진입·종료·Writer 시도 여부는 실물 실행 기록과 별도로 대조한다. 현재 포인터 일치는 이전 실행의 부재를 증명하지 않는다. 보류 ACK가 있으면 포인터가 달라질 수 있으므로 기존 실행 전 지문 대조를 유지한다.
* 원천 부재는 다음 정책상 허용된 원천 창에서 처리한다. 공동발행 저널 STARTED, 미결, 모호한 반환, 다른 claim의 보류는 HOLD다. 저널 부재도 단독으로 미집행 증명이 되지 않는다. 기존 동일 claim 보류 반환과 지문·소스·기한 검증이 모두 맞을 때만 DIRTY를 그대로 승계한다. PERSISTED는 원래 발행을 재시도하지 않고 기존 검증 경로에서 영향일 평가와 독립 재조회를 확인해야 한다. VERIFIED_READBACK은 재처리하지 않는다. 재결속 모듈은 어떠한 상태도 CLEAN으로 바꾸지 않는다.
* 작업 grant 최대 15분과 물리 정비 시간은 독립이다. idle 기록에는 실측에 근거한 remainingMs의 fence, editReadback, open, rollback, margin을 각각 양의 정수 ms로 제출한다. rollback은 4파일 복귀 및 제어 재개까지 포함한다. safeUntil은 관측 시각에서 최대 5분이며 실제 다음 갱신·dispatcher·백업 중 가장 이른 호출과 지터를 반영해 앞당긴다. FENCE 직전 잔여 합계, OPEN 직전 개방+복귀+여유, ROLLBACK 직전 복귀+여유가 실제 잔여 시간보다 작아야 한다. 120초 이내 관측 조건도 유지한다. 실측 누락·시간 부족이면 전환을 시작하지 않는다. 11:03 PREVIEW 및 4파일 역변환만으로 총 소요를 추정하지 않는다.

## 미해결 공동발행의 저장 결과 대조

동일 보류 ACK가 없는 C_JOINT_DATE에 한해 아래 절차가 일반 보류 승계를 대체한다. 과거 실행 부재에 관한 진술이나 별도 증명 발급을 요구하지 않는다. 2d25731의 BASIS와 미진입 인증은 폐기한다.

1. 별도 허가된 소유자 환경에서 비공개 진입점의 다섯째 인자에 SAVED_RESULT를 지정한다. 처음 세 참조 인자는 null로 둔다. PREVIEW는 기존 제어·복원·현재 창과 청구 당시 포인터를 대조하고 실제 authority.io.lock에서 해당 HEAD의 확정 입력과 검증된 스냅샷을 각 1회 읽는다. 결과를 분류할 때만 INSPECT를 쓴다. 기존 복원 검증의 읽기 비용은 별도다. 실제 원천의 공식 공표·가격·RAW 검증은 기존 정규 경로에 남긴다.
2. VERIFY_EXISTING은 동일 날짜·원천·결속의 기존 완료 후보이며 기존 정규 독립 재조회로만 채택한다. RECOVER_EXISTING은 PERSISTED에 대한 기존 영향일 확인·평가만 허용한다. 이 두 경우에 새 발행을 위한 전환은 금지한다. STARTED, 보관 동의·발행·저장, 독립 영수증만 존재, 원천 변경, 더 늦은 저장일, 스냅샷 지연, pending 또는 불일치는 재조정 보류다. 진단 문자열만으로 ACK를 기록하지 않는다.
3. UNSAVED와 기존 승인·정합 조건이 모두 충족될 때만 원래 청구·시계·정확일 DAILY_CLOSE 키와 검증 결과를 새 소유자 재결속 grant의 recovery에 그대로 포함한다. 만료 관측 포인터와 원문은 이력으로만 유지한다. STAGE는 실제 유휴 확인 및 remainingMs.stage와 margin 아래 재검증하고 불변 자료만 준비한다. STAGED_NOT_FENCED의 intent를 FENCE 유휴 증빙의 intentRef로 사용한다. 이후 기존 FENCE, 선택 교체, 서버 대조, OPEN 또는 원복 순서다. 본 창에서는 동일 HEAD·기존 승인·핀과 불변 자료를 대조하고 새로 발급하지 않는다. 준비 시점 이후 변경, 제어 갱신 충돌, 실측 최악 원복을 포함한 5분 안전창 부족 시 중단한다.
4. 개방 뒤 자연 실행에서 스냅샷·원래 청구·저널·부수 포인터를 재검사한다. 정상 인덱스 재구성 CAS 후 예산과 시간이 허용하면 같은 호출에서 새 청구 CAS와 현재 제어 확인을 거쳐 기존 경로로만 진행한다. 새 청구에는 이전 결정을 재사용하지 않는다. 응답 유실 시 기존 저널과 실제 영향일 재조회가 우선이다. 불확실한 공동발행은 원본 DIRTY를 유지하고 별도 승인된 비금융 조회·세션만 기존 독립 상태로 진행할 수 있다. 미확정 금융 선행일을 건너뛰지 않는다. 12/30 공표나 신규 작업창을 가정하지 않는다.

## 12:30 이후 정비 준비 경량화 (SAVED_RESULT 전용)

제어가 열려 있는 동안 PREVIEW와 STAGE를 연속 실행할 수 있다. PREVIEW 결과 및 승인 범위·승인 시각·혼합 지문을 그대로 결속한 불변 grant만 허용한다. STAGE에는 별도 유휴 증빙이 필요하지 않다. 금융 원본·제어·예약·큐·ACK 포인터를 전혀 쓰지 않으며 동일 grant, HEAD, 저장 결과, 기존 핀과 물리 UID를 시작/종료 때 대조한다. 이때 기존 저장 결과와 현재 원문을 독립 검증하므로 중간 변경 발생 시 준비 결과를 폐기한다. 기존 일반(비 SAVED_RESULT) 경로는 그대로다.

STAGE에서만 승인·activation·hold·schedule·readiness·control·intent 불변 객체를 생성한다. intent는 정확한 grant 참조, 모듈 지문, baseline·기존 전체 핀 해시·새 전체 핀 해시, 검증 유효 상한을 포함한다. 소유자는 실행 결과로 직접 재조회된 intent만 FENCE 증빙에 넣어야 한다. 임의로 만든 intent나 이전 grant/모듈의 intent는 사용할 수 없다. FENCE는 기존 권한·정합·시간과 exact receipt를 다시 검증하고 제어를 마지막에 닫는다. OPEN은 같은 intent의 대상 그래프를 새 실제 consumer 및 기존 통제 조건과 재검증한 뒤 제어를 마지막에 연다. FENCE/OPEN에는 STAGE 객체의 재생성·반복 검색(이름으로 찾기)이 없다. 불변 참조의 해시·바이트 검증과 target 검증은 유지한다. ROLLBACK도 같은 봉인과 원래 전체 핀을 사용한다.

단계: PREVIEW→승인된 grant 발급→STAGE(같은 운영 호출에서 가능, 제어 정상 유지)→물리 실행창 확인→FENCE→4파일 11함수 한 번에 저장·재조회→OPEN/원복→기존 정규 회차 확인. 기존 3개 예약 유지. 15분 승인/5분 물리창과 최악 원복 실측 조건은 아직 유지한다. 실제 운영 실행의 측정이 없으면 닫지 않는다. 실제 시간 절감률로 환산하지 않는다. 기존 후보에 비해 불변 자료 생성 조회를 한 번으로 줄인 경량화이며 향후 운영 변경은 별도 승인한다. 동일 승인으로 PREVIEW와 STAGE를 묶은 private wrapper를 준비하되 공식 저장 결과 및 승인 범위 검사를 생략하지 않는다.

격리 대역에서 동일한 저장 결과/동일 grant를 사용한 이름 검색 계측: 유효 NAV에는 FENCE 8 + OPEN 8 → 0 + 0, 만료 관측에는 7 + 7 → 0 + 0. 유휴 증빙 발급 검색은 별도이며 이 측정에서 제외했다. STAGE 결과에는 verificationMs/graphMs/totalMs 실측을 반환한다. 실제 GAS 지연 및 브라우저 편집·원복 시간은 이 계측으로 대신하지 않는다.

## 12:44 추가 실물 경로 확인 및 조건부 단계별 물리창 (미설치)

12:42 KST 실제 GAS 서버 원문의 제어 폐쇄 경로를 대조했다. 갱신은 control_ref 부재 시 NO_CONTROL로 원격 확인·갱신 이전 중단한다. C15 dispatcher의 adapter는 control_ref 부재로 renewalVerified=false이면 AUTHORITY_HELD, projection 재구성도 기존 owner control을 읽기 전제한다. 예약 백업은 controlSnapshot의 control_ref가 없으면 외부 백업을 열기 이전 중단한다. 기존 실제 Code/dispatcher/schedule 지문도 이전 값 그대로이다. 실제 제어 폐쇄 실행 시험은 하지 않았다.

이 관측에 따라 비공개 모듈에 명시적 clockHoldApproved=true인 SAVED_RESULT grant 한정 방식을 추가했다. 실제 그대로인 7개 진입/제어 선언 지문과 기존 core 11개 old/new 지문을 비교하여 clockFence가 일치할 때만 허용한다. PREVIEW의 maintenanceUntil은 원래 승인, 현재 control, 모든 미래 작업 deadline 및 22:09~22:51 백업 우선 구간 중 앞선 제한이다. grant 종료는 이 상한과 실제 신규 승인 후 15분 중 이른 값. Stage intent에 clockFence와 maintenanceUntil을 함께 봉인한다. 다른 지문, 누락, 만료, backup window, pending, successor, HEAD/포인터 drift, 현재 실행 중이면 중단.

FENCE는 별도 신선한 실물 idle(관측 120초 내, safeUntil 최대 5분)과 fence+margin을 요구한다. 실제 편집/검증/개방/최악원복 전체 실측 예산은 grant의 남은 시간 내에 반드시 포함해야 한다. 제어를 닫은 후에만 승인된 11선언을 편집하며, 기존 예약은 변경/삭제하지 않는다. 닫힌 상태에 자연 호출이 발생하면 해당 호출은 보류/오류로 남을 수 있지만 금융 Write/신규 원천 수집을 허가하지 않는다. 백업 시간에 걸치는 전환은 금지한다. OPEN은 또 다른 실물 idle 및 open+margin, grant 내 원복 여유, 새 정확한 코드/전체 핀/검증된 대상 그래프가 필요하다. ROLLBACK은 기존 승인과 실물 idle, 원복 여유 전체를 유지한다. 시간 초과 후 강제 개방·재사용·확장 금지. 기존 승인에서 이 모드를 명시하지 않으면 5분 내 전체 예산 조건 그대로다. 새 운영 승인이 필수다.

5분을 넘는 435초의 합성 예산에서 최초 15초 물리창 FENCE, 제어 폐쇄 상태의 기존 호출 AUTHORITY_HELD, 330초 경과 후 별도 물리창 OPEN, 금융 claim/ACK 보존을 확인했다. 이는 실제 운영 경과 시간이 아니라 합성 시계이다. 실제 원문 지문 확인과 회귀시험을 바탕으로 물리창과 승인 수명을 분리한 후보이며 실제 GAS 실행시간·실물 잠금/원복 실측은 계속 요구한다.
