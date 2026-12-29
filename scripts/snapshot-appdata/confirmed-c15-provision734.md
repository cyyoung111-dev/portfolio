# C15 소유자 전환 후보

미설치. 현장 9개 유지. 기존 3개 모듈 중 Cutover와 Dispatcher의 갱신 검증만 추가 변경한다.
confirmed-c15-install734.json 행은 [후보 파일, 선언, 운영 SHA256 또는 신규 null, 목표 SHA256]이다.
UTF-8 함수 선언 원문 전체를 대조한다. 누락, 중복, 부분 일치, 원복본 불일치 시 중단한다.
#1701은 blob bd6428b454bb43d490f9a3e788b236c8142b1c08에
confirmed-c-process734-c15-renewal.patch를 적용한 후 단일 선언만 사용한다.
운영 Code의 두 함수는 6fece1e에서 지문 확인. 두 교체에는 역사 영수증 확인 경로와 그 의존성이 함께 들어간다.
OwnerCutover1680의 구버전 seed 선언은 현장 보고 SHA만 사용했다. 원문 전체 역변환과 새 fence 검사는 현장 확인 필수.
운영 파일 전체를 교체하지 않는다.

## 승인 전 읽기와 외부 입력

기존 검증된 활성 계획, 동일 대기 계획, 실제 제어 및 복원 참조, 금융 head/source와 독립된 소유자 검토가 필요하다.
기존 복원 anchor를 유지한다. 과거 발급 grant를 재사용하지 않는다.
소유자 전용 _confirmedC15CompileWindows734_가 exact slots에서 작업 창과 보류 사유를 산출한다.
검토자가 지정한 name/date/runDay/lane/earliest/deadline/costMs 및 NAV navCodes,
필요 시 supersedesSlotSha만 받는다. 시각은 KST 기준 epoch ms이다.
공식 공표나 수신 완료를 추정하지 않는다. 미래 공급자 호출은 차단한다.
저장 전용 2027 작업은 별도 검증된 storedSuccessorRef가 필요하며 activation이 변경되면 먼저 재검토한다.
기존 공동 발행의 현재 원천·행 재조회가 일치해야 완료 대상을 생략한다.
원천별 단독 영수증은 실행 시 기존 어댑터가 확인한다.

소유자가 별도 검토한 c15-provision-review-734 및 업무별 c15-duty-review-734 13개가 필요하다.
필드와 순서는 _confirmedC15Provision734_와 schedule.test의 provisioning 예시를 따른다.
실제 참조는 AppData 원문 SHA, 종류, epoch, project, cloudApp, package가 일치해야 한다.
업무별 검토는 실제 승인 달력·계획·정책·원천·head·제어·복원·신규 consumer에 결속하고
각 업무별 windowShas 및 holds 전체를 검토한다. 빈 일반 업무는 검증된 보류 근거가 필요하다.
이 후보는 사용자 승인, 독립 검토, permit을 발급하지 않는다. 해당 입력 부재 시 중단한다.

## 승인된 소유자만 수행할 순서

1. 원복본과 UID, fence, 단일 Writer 유휴·미결 없음, 제어 및 승인 잔여 시간 확인.
   선택 교체 직후 서버 함수 재조회와 consumer 재계산. 기존 consumer와 다르면 허용된 계획에만 재결속한다.
2. _ownerPrepareC15ProvisionGas734_(reviewRef, refs)에서 처음 refs는 빈 객체이다.
   각 응답의 permitRequest는 승인 요청 자료이다. 별도 소유자 검토가 완료된
   C15_EXACT_METADATA_ISSUANCE_734 scope, ownerApproved 및 정확한 요청 필드의
   c15-metadata-permit-734 참조가 있어야 _ownerIssueC15CutoverMetadataGas734_(permitRef, recipe)를 호출한다.
   승인한 graphSha, snapshotSha, recipeSha, operationSha 및 참조를 대조한다. 응답 refs를 누적하여 같은 준비 함수를 다시 호출한다.
   실제 파일 ID가 필요하므로 다음 단계까지 단일 사전 해시로 승인할 수 없다.
3. FENCE는 실제 영수증·13업무·기존 복원·원복 입력 검증 후에만 제안한다.
   _ownerFenceConfirmedC15ShadowGas734_(refs.fenceGrant)가 제어를 보관·차단하고 신규 UID 하나를 관측한다.
   기존 9개와 새 UID를 대조한다. BIND → APPROVAL → CONTROL_INPUTS → INDEPENDENT_READBACK
   → COVERAGE → COMMIT 순서로 메타데이터만 발급하고 단계마다 실제 참조로 재검증한다.
   운영 제어 만료보다 짧은 기간에 완료할 수 있다는 별도 실측이 없으면 시작하지 않는다.
4. _ownerCommitConfirmedC15CutoverGas734_(refs.commit)에서 실제 target 검사 후 기존 전용 6개와
   시간당 UID만 제거한다. 새 15분 UID, 기존 백업·제어 유지. 핀 재조회 후 제어 포인터를 마지막에 연다.
   신규 활성 참조는 동일 계획 키와 기존 만료 상한에만 결속한다. 후속 정책이 없으면 만료 후 보류한다.
5. fence 전에는 원문 사본을 역순 복구한다. 첫 삭제 전에는 별도 유효한 abort 승인과 기존 control/consumer
   일치 확인 후 _ownerAbortConfirmedC15BeforeRetirementGas734_를 사용한다. 승인·제어 불일치 시 닫힌 상태를 유지한다.
   부분 삭제 후 구 UID 복제나 구 포인터 복구 금지. 실제 잔여 UID, intent와 핀을 재조회하고
   같은 유효한 승인 또는 검증된 새 recovery 승인으로만 이어간다. 응답 유실 시 먼저 재조회한다.
   금융·RAW·백업은 복원 대상으로 덮어쓰지 않는다.

정책 발행 readiness는 ownerReviewed=false를 그대로 보존한다. 이 경우 기존 소유자가
reviewedReadinessPolicies에 정확한 기존 origin 및 policyRef 한 쌍을 별도로 검토해야 한다.
원문 publication-review와 readiness의 기존 정책 검증을 모두 요구한다. 미등록 정책으로 변경되면 보류한다.

## 전환 전 사전 검토 묶음 및 발급 조회 경량화

기존 금융/원천, 제어 및 9개 trigger를 그대로 유지한 상태에서 `_ownerPrepareC15ProvisionGas734_(null, {}, draft)`를 호출할 수 있다. 
draft의 scope는 C15_DRAFT_REVIEW_ONLY_734이며, 실제 승인 결속용 필드와 slots, 기존 복원 참조, 정확한 readiness 정책을 제공하되 ownerApproved, approvedAt, approvalReceipt, evidence는 넣지 않는다. 이 읽기 전용 preview는 현재 동일 head/source/control/plan 및 잔여 의무를 검증하여 13개의 dutyDrafts, graph와 남은 시간을 산출한다. 승인·permit·참조를 발급하지 않는다. 
독립 검토와 실제 사용자 승인 이후에만 해당 승인 기록의 시각과 Issue 댓글을 `{approvedAt, approvalReceipt}`로 별도 전달하면 unsigned reviewRecipe와 reviewPermitRequest를 반환한다. 이 역시 발급이 아니다. 기존 유효한 승인 범위에서 별도 정확 소유자 permit으로 _ownerIssueC15CutoverMetadataGas734_에 전달하면 13개 c15-duty-review-734 및 이를 참조하는 c15-provision-review-734를 한 immutable 배치로 등록하고 모두 재조회한다. 동일 recipe 재시도는 기존 파일을 재사용하며, 변경된 draft/graph/recipe/approval은 거절한다. 기존 control/trigger/금융 pointer에는 쓰지 않는다. 실제 사용자 승인과 독립 검토 없이 ownerReviewed를 생성하지 않는다. 
기존 7단계 exact permit은 유지한다. 승인된 provision/review metadata 발급 중 매 행의 전체 금융 객체 조회를 head/pending/config/control/trigger/active/staged/activation의 정확 pin 비교로 대체한다. 시작 및 끝 전체 권한 객체·원문 hash 재조회와 기존 승인 재확인은 유지하고, 어떤 불일치라도 실패 처리한다. 메타데이터 자체는 매 행 원문 재조회한다. 일반/복구 permit에는 기존 전체 검사 경로를 유지한다. 합성 13개 행: 전체 권한 조회 15→2, 경량 pin 비교 14, 원문 재조회 13→13; 이는 실운영 절감률이 아니다. 실제 fence 이전 각 단계의 시간 예산·원복 가능성을 실측해야 하며, preview 및 사전 발급 성공만으로 실제 9→3 성공을 선언하지 않는다.

## 전환 전 시장 의무 누락 검사

검토 슬롯과 별도로 활성 계획에서 KST 잔여 실행일과 공급자별 관측 가능일을 펼친다.
종가 및 NAV 각 펀드의 실행일·대상일·승인 경로를 obligations에 기록한다.
현재 원천과 같은 검증된 공동 발행 또는 정확일 영수증·재생·추출 자료가 있는 경우만
해당 항목을 작업에서 제외한다. 복수 펀드 중 미완료 항목만 남긴다.
시장과 공급자 휴일, 미검증 달력, 2027 미승인 공급자는 holds에서 따로 확인한다.
실행 가능한 항목의 창 누락은 C15_PACKAGE_UNCOVERED로 중단한다.
미래 실행일을 놓치거나 승인되지 않은 앞당김을 허용하지 않는다.
이전 그래프·승인 요청을 재사용하지 않고 현재 원문과 실제 자료로 다시 산출한다.
FX는 별도 기존 KMB 정책 및 승인된 슬롯을 검사한다. 시장 계획으로 FX 의무를 생성하지 않는다.

## 이전 원천 세대의 완료 확인

현재 원천의 신규 저장 조건은 유지한다. VERIFIED_READBACK의 nextSource가 이전 세대라면
복원 기준점부터 현재 HEAD까지 검증한 동일 회차 스냅샷으로만 과거 완료를 대조한다.
날짜별 원래 publication-review와 joint evidence, 당시 정책, 세 공급자, 정확한 DAILY_CLOSE
이벤트와 배치·payload·전후 행 해시를 확인한다. 이후 모든 세대가 다음 날짜의 단일 공동 발행으로
연속 추가되어 현재 원천과 스냅샷 끝에 도달해야 한다. 전환 준비와 실행 중 재조정에 같은 검사를 쓴다.
원래 publicationSha, originalGeneration과 현재 검증 세대 verifiedGeneration을 구분한다.
과거 완료는 현재 세대의 신규 평가·수집·발행 권한으로 사용할 수 없다.
중간 세대가 거래 수정이나 다중 날짜 재계산이면 자동 승계 범위 밖이므로 보류한다.
최신 명세 32개 선언(기존 27개 교체 및 신규 5개)을 적용 전 원문과 대조한다.
이전 consumer·graph·작업 승인 요청은 재사용하지 않는다. 과거 이력 확인을 위한 신규 RAW 백업은 필요 없다.

### 2026-12-30: current scheduled authority vs finite DEVICE review
The 06:08 KST owner read-only observation had six usable scheduled lanes
and an expired 12/28 DEVICE review (expired at 00:01:47.809 KST).
Provisioning still validates the complete immutable readiness catalog and
all six scheduled lanes through the cutover deadline. It preserves the past
DEVICE record exactly; the existing per-route resolver still rejects a
request whose finite approval expired. No historical approval is extended.
The dividend cadence (5th/10th, 10:00–16:00 KST) is tested against the active
approval horizon. The next due window starts on January 5 at 10:00, after
the January 5 00:00 expiry. A deterministic no-due hold replaces the fake
January 1 test slot. Incorrect calendar slots and uncovered actual due
windows fail closed. New-year supplier authority is not granted.
Isolated tests do not establish live cutover readiness or installation.
