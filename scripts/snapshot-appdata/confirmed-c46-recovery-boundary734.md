# C4.6 정규 실행 복구 판정

이 문서는 후보 코드의 계약이다. 실제 권한을 발급하거나 운영 절차를 시작하지 않는다.

| 관측된 상태 | 다음 동작 | 중단 조건 |
|---|---|---|
| 외부 실행 표시와 동일한 내부 CLOSED | UID, epoch, 실행 ID, 토큰, 체크섬을 확인하고 바깥 표시를 CAS로 종료한다. 다음 회차가 업무 결과를 판정한다. | ACTIVE, 종료 기록 부재, 식별 불일치 |
| 원천 의도와 원본 잔존 | 원문 해시와 정확 관측 계약으로 영수증을 재구성한다. | 불완전 탐색, 충돌, 손상 |
| 새 입력, 이전 평가 사본 존재 | 이전 날짜의 금융 head를 확인하고 새 입력 세대로 교체한다. 동일 원천만 원문 재검증 후 승계한다. 이전 사본은 이전 세대에 남긴다. | 미결 시도, 해당 날짜 이상 금융 head, 교체 중 head 변경 |
| 현재 금융 head와 동일 업무 | 기존 commit과 표시 사본을 재조회하고 일별 ACK만 수렴시킨다. | 증빙 불일치, 결과 불명 |
| 접근 거절 | 아래 두 기록 및 현재 거절 상태를 일치시킨 뒤 해당 경로만 한 번 재개한다. | 증빙 부재, 만료, 재거절, 인덱스 변경 |
| 확정 후 정정 | 기존 확정값을 보존하며 영향일 이후 확정을 보류한다. | 독립 복원 및 교체 승인 없이는 승격 불가 |

## 접근 복구

기존 비공개 release가 결속한 terms.routeReceipt가 없으면 복구를 위한 별도 외부 조회가 없다. 이 입력은 개별 정규 수집 승인을 대체하지 않는다. 이미 검토된 소유자 기록만 입력할 수 있으며 후보는 생성하지 않는다.

- 요청에 scope C46_REOPEN_ONE_DENIED_ROUTE, 현재 grantSha, from, until, date, key, route, rootSha, inputStamp, planSha, denialSha, authorityGeneration을 넣는다. rootSha는 체크섬 포함 현재 인덱스 루트의 canonical 지문이다.
- providerRef는 c46-provider-restored-734 원문을 가리킨다. 동일 공급자, 계약, 경로, 거절 지문, 권한 세대에 대한 접근 회복 관측 시각이 필요하다. 관측의 실제 진위는 신뢰된 소유자 입력 경로에서 확인해야 한다.
- ownerRef는 c46-route-approval-734 원문을 가리킨다. 두 참조를 제외한 요청의 canonical 지문, providerRef 원본, 정책과 후보 지문, 실제 승인 시각 및 승인 기록이 필요하다.
- 원본 두 개의 ID, 이름, 해시, 프로젝트 결속을 검증한다. 잠금 내부에서도 루트와 입력을 확인한다. 루트가 바뀌면 재사용할 수 없다. 새 403은 새 거절로 남는다.

## 자동 인수의 한계와 전환 기준

## 불변 객체의 고정 ID 후보

별도 검토한 release에만 idBinding.schema=C46_FIXED_ID_V2과 seedSha를 넣는다. 프로젝트·epoch·외부 폴더·시드가 저장 공간을 결정한다. 이 값은 승인 갱신 때 유지한다. 최초 도입은 기존 쓰기를 모두 정지하고 진행 중인 생성 결과를 대조한 뒤에만 가능하다. _c46IdSeed734_ 입력은 소유자가 검토한 순서의 name, parent, id, sha, 외부 version 목록이다. 전체 목록 지문, 단일 이름, ID, 소유 범위, 버전 전후, 원문과 canonical 해시를 검증한다. 비어 있는 시드도 독립적인 전수 확인이 필요하다. 이 함수는 등록하지 않는다. 시드 누락·초과 시 전환하지 않는다.

변경 시 공간별 16개씩 발급하고 미사용 ID는 회차 종료 시 폐기한다. 처음 보는 부모·이름에만 원문 SHA, ID, 실행 토큰을 ScriptLock 안에서 버전 대조 후 기록하고 재조회한다. 네트워크는 잠금 밖이다. 뒤늦게 도착해도 같은 ID로만 쓴다. 충돌·응답 유실은 정확한 ID와 본문을 읽고 동일 이름 충돌도 검사한다. 권한 거절은 중단한다. 결과가 불명확하면 대체 ID를 발행하지 않는다. 원천 호출 자체에는 이 멱등성이 적용되지 않는다.

### V2 조회와 전환

월별 목록은 거래와 복원에는 유용하지만 같은 원본을 다른 달에 찾으려면 추가 색인이 필요하다. 공통 저장소는 이름과 부모를 해시한 첫 자리로 16개 루트를 나눈다. 각 루트에는 최근 최대 16행과 정렬된 범위 디렉터리의 고정 참조 하나를 둔다. 과거 키는 디렉터리와 해당 리프만 읽는다. 디렉터리는 최대 2048범위, 리프는 최대 128행이다. 최초 시드는 버킷당 최대 196608행이고 전체 용량과 별개로 단일 버킷 한도에서 전환이 중단된다. 최초 시드가 16행을 넘으면 96행씩 검토된 seedPage 입력으로 분할하며 실제 페이지의 이름, 단일 ID 및 바이트를 검증한다. 이 준비는 오프라인 작업이다. 대량 Drive 전수 읽기를 GAS 한 회차에 시도하지 않는다. 검토된 전체 시드와 페이지 준비·등록은 별도 운영 작업이다. V1 속성을 직접 개방하지 않는다.

루트는 각 8000 ASCII 바이트 이하로 유지한다. 압축 시 오래된 완료 행이 속한 범위만 합쳐 새 리프 한두 개와 디렉터리를 만든다. 페이지 ID를 먼저 예약하고 페이지 재조회 후 루트를 CAS로 교체한다. 이전 페이지와 원본은 보존한다. 시드가 손실되면 신규 파일 생성을 중지한다. 복원은 기존 외부 anchor와 정확 버전·해시를 사용하고 등록 시드를 별도로 복구한다. 최초 시드 전수 대조와 후속 단일 생성 경로 및 독립 중복 감사가 확인된 경우에만 release의 exclusiveNames를 허용한다. 이때 단건 조회는 이름 목록을 생략하므로 사후 별도 생성된 동명 파일은 별도 감사가 필요하다. 다건 조회는 기존 목록 검증을 유지한다.

압축 예약 전송 전의 짧은 ASCII capture intent만 루트 내에 한시적으로 보존한다. 아직 전송 전임이 증명되면 같은 ID와 같은 바이트로 전송한다. 전송 표시 직후 중단, 본문 미보존, 접근 거절이나 메타데이터 불명은 미생성 증거가 아니다. 404 또한 없음으로 간주하지 않는다. 실제 본문을 재조회해 검증하기 전에는 완료가 아니다. 권한 회복과 미확인 결과의 증빙 없이는 자동 재생하지 않는다.

합성 2500개 추가 시드에서 인덱스 48페이지를 사용했다. 단건 과거 키는 메타데이터 3회와 본문 3회, 새 키는 메타데이터 2회와 본문 3회, 생성 1회 및 첫 배치 발급 1회였다. 최근 키는 메타데이터·본문 각 1회였다. 유휴 시 측정한 모의 Drive 호출은 0회였다. 로컬 속성, 별도 승인 입력과 압축 회차 비용은 제외했다.

### 실행 회수

별도 검토한 revokeBackup과 revokeDispatch는 각 역할에 독립적으로 적용한다. 만료된 실행의 UID, 외부 claim, 실행 토큰, 릴리스와 고정 ID 범위, 현재 grant, 제어와 index를 대조하고 동일 잠금 아래 REVOKED로 전환한다. 완료 ACK를 만들지 않는다. BACKUP은 기존 커서와 영수증에서 재개한다. DISPATCH는 시작 시 금융 기준점을 보존하며 공급자 호출 전 내부 임대를 PROVIDER로 먼저 전환한다. 이 표시만 있는 구 실행은 인수하지 않는다. 아래 원천 격리 조건을 충족한 실행과 LOCAL 실행에 한해 금융 head와 표시 사본을 재조회한다. 시작 head와 다르면 같은 잠금에서 금융 CAS 직전에 기록한 실행 토큰·claim·기준·목표가 일치하는 단일 후속 commit만 허용한다. 실제 일별 완료는 기존 업무 검증기가 판단한다. 내부 실행 부재, 관련 지문 누락, 다중 변경, 만료 승인, 격리할 수 없는 공급자 효과가 있으면 인수하지 않는다. 원복 전 모든 실행 종료와 전송 중 생성 결과, 루트·영수증·세대 일치를 대조하고 미결이면 기존 이름 방식으로 돌아가지 않는다.

정정 승격은 독립 복원 가능한 기존 head에서 분기하고 최초 영향일 이후 거래와 후속 원천을 따라잡은 뒤, 이전·신규 세대와 원문 지문, 효력일, 실제 승인 시각을 감사 기록으로 묶어야 한다. 현재 head와 입력이 불변인 경우에만 표시 사본과 금융 포인터를 함께 교체한다. 응답 유실은 재조회로 판정한다. 원복도 새 변경이 없고 기존 권한이 유효할 때만 역방향 CAS를 허용하며 이후 거래가 있으면 재계산한다. 이 승격 방식은 전환 요건이며 현 후보에서 실행되지 않는다.

### 공급자 강제 종료 판정

기존 PROVIDER 표시만으로는 금융 효과와 공급자 통신을 구분하지 못해 다음 정규 콜백도 BUSY_OR_HELD였다. 후보는 원천 시도 목록을 일별 불변 객체에 저장한 뒤에만 그 참조, 일자, 세대, 시도 집합 지문, 승인 지문과 요청 한계를 임대에 결속한다. 다음 실행은 과거 시도와 현행 일별 포인터를 대조한다. 이전 요청이 미결이면 동일 시도 ID를 유지하고 RECONCILE로 남긴다. 기존 일별 검증기만 검증된 원문과 영수증을 채택한다. 원천 결과가 없는 채로 회수한 실행은 CLOSED 증거가 없으므로 단순 경과 시간이나 404로 재조회 자격을 얻지 못한다. 독립 원천과 백업은 진행할 수 있어도 필수 원천이 빠진 평가와 후속 금융 확정은 계속 보류된다.

* NH는 _withNhLibraryRegular734_에서 세션 시작과 종료, currentDaily 조회만 사용한다. 금융 공개는 하지 않지만 세션·토큰·쿼터에 영향을 줄 수 있다. 실제 라이브러리의 세션 회수와 중복 요청 제한을 확인하기 전에는 NH를 격리 허용 목록에 넣지 않는다.
* KOFIA 공식 수신함은 _readKofiaHanwhaDisclosureGas734_에서 두 펀드의 개별 Drive 메타데이터와 본문을 GET으로 읽는다. 공개 웹 조회를 수신함 영수증으로 대체하지 않는다. 검증 함수의 인자 순서는 명세, 승인 범위 순이다.
* KMB는 _ownerCollectKmbDatedMar734_의 결과를 메모리 콜백으로만 받는다. 외부 요청과 공표·휴장 근거를 검증한다. 이 조건은 새 환율 방식에 적용하지 않는다.

### 단일 운영 사전 검토표

기존 승인된 읽기 근거만 사용한다. 증거가 없으면 미확인으로 둔다.

- [ ] 현재 C15 코드·활성 승인·만료·consumer와 3개 UID, 물리 실행·단일 Writer·미결과 금융 head 및 표시 사본을 같은 시점에 대조한다. 복원 지점과 원복 가능한 원문도 확인한다.
- [ ] 기존 원천 포인터 38건 각각의 공급자, 일자, 상품, 상태, ID, 원본·영수증 지문과 RAW 연결을 대조한다. 백업 37건과 차집합을 확인하고 미결과 접근 불명을 그대로 유지한다.
- [ ] 기존 권한과 Advanced Drive 버전에서 appDataFolder 및 외부 폴더의 선발급 ID가 지원되는지 문서와 기존 시험 기록으로 확인한다. 읽기만으로 실제 생성 성공을 입증할 수 없다. 실증이 없다면 별도 허용된 비운영 시험 전까지 활성화를 보류한다.
- [ ] 기존 동명 충돌, 시드 전체와 인덱스 페이지 읽기, 속성 용량, 복원 가능한 외부 버전, 누락 없는 역방향 대조를 확인한다. exclusiveNames는 단일 생성과 사후 감사가 입증될 때만 사용한다.
- [ ] 릴리스와 권한 범위에서 revokeBackup, revokeDispatch 및 isolateReads에 명시한 공급자 각각의 실제 읽기 효과, 세션 종료·제한과 제어 갱신을 확인한다. 미등록 공급자는 이전처럼 보류한다. 복구 설정이 새 조회·발행 권한을 부여하지 않는다.
- [ ] 2027 FX 필요 자산, 고시일과 적용일, 방법·공급자 계약과 만료를 별도로 확인한다. 계약이 없으면 해당 필수 FX와 관련 확정은 보류한다. 무관한 원천을 추가로 요구하지 않는다.

### 후속 확장

미확인 요청의 자동 재전송과 확정 정정 자동 승격은 최초 범위에서 제외한다. 미확인 요청의 재전송에는 정확일, 유효 계약, 실제 공표, 공급자별 남은 쿼터, 세션 종료 및 원문 부재의 독립적인 증거가 필요하다. 확정 정정은 기존 계산기의 previous와 priorMonth 이력을 보존해 영향일 직전부터 별도 계산하고 신규 거래를 따라잡는다. 독립 복원 결과와 승인된 이전·신규 지문, 유효시각을 확인한 뒤 동일 잠금 아래 금융·표시 포인터를 하나의 CAS로 교체해야 한다. 현재 실행 회수는 단일 후속 날짜만 검증하므로 정정 교체에는 사용할 수 없다.

## 2027-01-01 10:19 KST 인계 — 보존 원천의 전환 전 대조

**운영 미설치.** 08:29 승인된 현장 1회 확인은 이미 종료됐다. 인계상 두 저장 공간의 고정 ID 생성·충돌·단일 파일 확인과 시험 파일 2개 삭제는 성공했다. 금융 head와 원천 16, 스냅샷 25, C15 예약 3개는 유지됐다. 242.398초 동안 38개 고유 핀 중 17건만 확인했다. 종가 9건, NAV 7건, NAV 결과만 1건이다. 344개 RAW는 그때 관측한 수치다. 뒤의 21건은 시간 부족으로 미확인이며 37건 백업과의 정확한 교집합은 모른다. 제어 핀은 변했다. 집계를 입력 영수증으로 사용하지 않는다.

### 후보에서 사용하는 증빙과 비용

1. _makeC46NativeReadConnection734_의 readCurrent가 _c46ReadRetained734_에 검토된 읽기 범위를 전달한다. 최초 검토는 정확한 jobSha, ID, 이름, SHA별 한 건이다. 동일 참조 중복은 제거하고 충돌은 거절한다. 먼저 결과 전용, RAW 연결, 독립 증빙을 분류한다.
2. 기존 체크포인트의 canonical payload 지문 및 _confirmedEvidenceProofIndex734_ 그룹을 대조한다. verifyEvidenceVersions로 외부 원본·manifest 버전을 확인한다. 단일 manifest 안의 원래 참조와 보관 ID가 일치하고 모든 RAW 연결이 검증된 경우만 적용한다. 여러 manifest에 분산된 불완전한 연결은 추측하지 않는다.
3. 로컬 appDataFolder는 지정된 정확 이름만 12개씩 조회한다. 로컬 ID, 버전, SHA-256 체크섬과 외부 증빙을 별도로 확인한다. 검증된 외부 보관만으로 로컬 자료 사용을 허용하지 않는다. 체크섬이 없거나 대조되지 않은 건은 기존 lineage 감사에서 실제 바이트를 검증하며 64건 페이지, 회차당 최대 24개 원문, 순환 커서를 쓴다. 로컬 버전 부재는 WAIT다. 메타데이터와 외부 버전의 중간 변화는 중단한다.
4. 재사용에는 소유자가 별도로 인증한 비공개 retainedAuditSha와 동일한 retainedAudit 원문이 모두 필요하다. 감사 결과를 공개하거나 한 개의 Script Property에 넣지 않는다. 이 후보는 결과와 커서를 메모리에서 반환하며 영구 저장·승인을 수행하지 않는다. 이전 인증본이 없으면 새 검토이고, 회차 간 재개에는 직전 결과의 인증된 인계가 필요하다. 180초 검사 한도는 호출 시작을 제한하며 진행 중인 원격 호출의 시간을 보장하지 않는다. 시간이나 권한이 부족하면 전환을 거절한다.
5. 원천 및 물리 버전 증빙은 retainedSha로 HISTORY에 결속한다. 매번 현재 승인과 lease를 확인한다. 금융 head 또는 archive 교체는 SOURCE_PAIR와 RECOVERY를 재검토하며 원천 자체의 불변 증거는 독립적으로 대조한다. 캡처 시점·최종 제어가 다르면 적용하지 않는다. 현재 계산·복원에 속하는 WAIT는 차단한다. 별도 보존 증거와 재개 작업이 있는 비필수 WAIT만 기존 계약에 따라 유지한다.

| 합성 조건 | 영수증 본문 | 로컬 RAW 본문 | 외부 본문 | 로컬 메타데이터 묶음 | 외부 버전 묶음 |
|---|---:|---:|---:|---:|---:|
| 기존 38 × 21 | 38 | 798 | 0 | 0 | 0 |
| 신규 38 × 21, 전건 일치 | 38 | 0 | 39 | 141 | 224 |
| 신규 38건, RAW 344개, 2개 그룹 미대응, 첫 회차 한도 4 | 38 | 4 | 37 | 65 | 118 |
| 신규 38건, RAW 344개 전건 일치 후 인증본 재사용 | 0 | 0 | 1 | 65 | 125 |

외부 버전 묶음은 기존 어댑터의 8건 단위다. 344개 전건 일치 모형은 12파일 그룹 34개, 6파일 그룹 1개, 2파일 그룹 3개의 첫 검증 72묶음과 최종 53묶음으로 합계 125묶음이다. 폴더 확인·버전 전후 조회·인증 등 내부 호출은 별도이며 실제 HTTP 합계가 아니다. 38 × 21의 한 Node 모의 측정에서 기존 11.35ms, 신규 110.86ms로 검증 CPU 비용은 증가했다. 실제 Drive 지연에 대한 단축률은 미확인이다. 344개 모형의 분포와 현장 344개는 서로 다른 자료다.

월별 독립 보관본은 전체 소실 복원과 초기 시드 구축에 유용하다. 현재 핀과 월말 이후 변경분, 로컬 버전 및 소유 권한까지 증명하지 못하므로 최초 전환은 현재 핀 중심 대조를 채택한다. 장래에 월별 시드를 사용해도 이후 변경분과 현재 포인터를 다시 결속해야 한다.

### 전환 보류 및 원복

- 별도 읽기 승인 후 정확한 38건 교집합, 버전·로컬 체크섬 조회 가능 여부, 이전 감사 원문 인증과 커서 보존, 제어 갱신 이후 최종 일치 여부를 확인한다. 실제 운영에서 새 진단을 실행하지 않았다.
- USD 평가 의무는 등록 보유자산과 실제 적용일 기준이다. rolling FX 정책 배열이 비어 있다는 인계는 신규 계약의 근거가 아니다. 2027 공급자 미확인 시 관련 평가를 보류하며 기존 승인 만료를 연장하지 않는다.
- 원복은 미설치 후보와 감사 입력만 제외하고 이전 C15를 그대로 유지한다. 별도 설치 승인이 생기면 전환 전 현행 원문·그래프·저장 증빙을 다시 대조하고 전환 후 금융 효과가 있으면 단순 이전 head 복귀를 금지한다.

## 2027-01-01 10:40 KST — retained handoff candidate, inactive

Review manifest against 6dcdafc. In confirmed-c46-native734.gs.txt change
`_c46NativeRouteStore734_`, `_c46RetainedPreflight734_` and add
`_c46RetainedHandoff734_`. In confirmed-c46-independent-lanes734.gs.txt
change `_makeC46NativeReadConnection734_` and `_makeC46GasCommonCandidate734_`.
Select together with existing native proof port, fixed-ID V2 C4 storage,
lineage verifier, canonical evidence set, owner capture and portable backup
version adapter. No public endpoint, trigger, operating mode or business grant change.

Offline verification from scripts/snapshot-appdata

    node --test --test-name-pattern='durable retained|bounded retained|C46 native compact|physical route requires' confirmed-c{4-month-runtime,46-native,46-business}734.test.mjs

1. Before any staging confirm reviewed script fingerprints, exclusive seeded AppData
   namespace, current owner and read authority, exact project, three UIDs, inactive
   LEGACY route, no claims or pending effects and complete rollback copy. A missing
   control is a stop. This package never creates its own authority. The existing
   private owner transition authorization must explicitly include permission for
   the two immutable migrationManifest writes per changed page, fixed-ID reservations
   and the route CAS. Its trusted LEGACY record must pin retainedPermit with purpose
   C46_RETAINED_CACHE_ONLY, from inclusive and until exclusive in epoch ms and scope
   SHA256(canonical(['C46_RETAINED_V1',legacy.projectId,legacy.epoch,cfg.epoch,
   cfg.candidateSha,cfg.verifierSha,cfg.idBinding])). No additional per-page grants.
   A read-only permit alone never enables this. No actual grant assumed.
2. Only in a separately authorized owner context, invoke the private candidate's
   advanceRetained() once per available maintenance slice. It reads current pins,
   prioritizes missing pages of eight, then bounded RAW backlog (24 media reads),
   then rotates rechecks. advanceRetained(i) selects a zero-based page for repair.
   Each return covers only that page. Re-enter after interruption, never submit
   caller audit bytes. The private route retainedRef points at a verified immutable
   index, not a completion flag. 128 pages maximum, 500000 canonical code units
   per document plus underlying storage limits. CAS after local property fence
   and owner reread. On conflict discard the attempted pointer, retain objects,
   reread existing route. An identical page does not advance revision.
3. Run reviewPreflight() in the existing owner flow. All current receipt identities,
   RAW metadata, checkpoint group edges and external versions are checked again.
   Only exact verified entries survive repartition. WAIT remains WAIT. Require
   current closure, archive, owner lease and all existing cutover gates independently.
   No PREPARE, cutover, automatic new schedule or production authorization here.
   Roll back only while quiescent and LEGACY, under renewed current authority
   and exact revision CAS restoring the verified prior retainedRef (or absence)
   with increasing revision. Preserve UID bindings, IDs, receipts and immutable
   history. Restore matching code together. After mode changes use existing
   controlled rollback. Never overwrite intervening claims or financial heads.

Synthetic 38 unique receipts, complete independent witnesses. Five staging
calls then one full read-only review. Numbers are transport models, not live timing.

|RAW|staging receipt / local list / external list / envelope|warm receipt / RAW media|warm local + external lists before → after|warm isolated CPU wall ms|
|---|---|---|---|---|
|798|38 / 143 / 220 / 43|0 / 0|141 + 224 → 141 + 220|149|
|344|38 / 70 / 108 / 43|0 / 0|65 + 125 → 65 + 106|24|

Cold staging adds 10 documents and five route CAS in this model. It spreads
work and is more expensive than a single uninterrupted review. Avoid staging
when a single authorized read suffices. The warm retained portion models
397 / 197 service requests respectively if every list is one request,
plus one folder open, 20 / 10 folder checks for version batches, three
checkpoint reads and 12 direct metadata/media reads for six cache documents
(all included in the totals). Extra owner capture, authentication, ID directory
pages, other closure checks, drift fallback, retries and service overhead excluded.
These are not observed HTTP counts. Reserve 30s of the 180s retained budget
for final checks. Even without overhead the remaining 150s implies under
378 / 761 ms mean per modeled request. Blocking RPCs cannot be preempted.
Do not proceed if measured budget is insufficient. No claim of live fit.
The prior 17 aggregate, 37 archived and 38 pending are not joined without
exact IDs. No 2027 FX contract inferred.

## 2027-01-01 12:27 KST — inactive commissioning from ab04281

**Not cleared for live cutover.** No live access in this review. The reported
10:57 KST 14.285s inspection identified 38 unique pending receipts, 2 exact
current matches in one group of 74 objects, 36 unknown. Source 16, snapshot
25, three C15 roles and no pending Writer were observed then. Neither that
lease nor the old aggregate counts authorize this candidate.

From scripts/snapshot-appdata, generate and compare locally only:

    node confirmed-c46-commission734.mjs | diff - confirmed-c46-commission734.manifest.json
    node confirmed-c46-commission734.mjs --source | sha256sum
    node --test --test-name-pattern='commission |durable retained|bounded retained|812 .*history|812 .*predecessor' confirmed-{c46-native734,c46-business734,regular-operations}.test.mjs

The single private OwnerC46Inactive734.gs unit embeds the common owner registry,
immutable ID transport and verifier in lexical scope. No callback replacement,
C15 global factory swap, duplicate Writer, separate backup or detached approval
database. Its SHA and exact declaration sources are in the adjacent manifest.
External references are a conservative static list, not verified server hashes.
Scheduled C46 business/terms functions and write paths in the private owner
factory are dormant and not called. Verify all reachable C15 declarations
against private server copies before installation. Do not install entire source
files. The C15 source refactor shares the history page validator in repository
tests, but updating the live C15 cycle is unnecessary for this private unit.

### Owner gates for a later separately authorized operation

1. Check actual script SHA, restore copies and consumer binding, current owner
   grant, approval expiry and role UIDs. Run private _ownerC46Inactive734_('INSPECT')
   only with new permission. CLEAN is insufficient. The real adapter's pointers,
   due digest, expiry and auditAt must agree. On C15_RECONCILE_REQUIRED let the
   existing natural dispatcher reconcile and re-read. Never synthesize a claim,
   reset due or assume why the 10:57 observation failed. Inspect a persistent
   hold under existing C15 recovery policy before proceeding.
2. Owner must independently review and pin one immutable c46-release-734 record
   via the existing c46_release_ref. No grant issuer here. Scope
   C46_INACTIVE_RETAINED_ONLY, ownerApproved, approvalReceipt, approvedAt, until
   within the current C15 limit, approvalSha/workSha/headSha, roles, config
   (distinct candidate epoch, verifier and release digests, same backup folder,
   fixed ID V2) and exhaustive owner-reviewed namespace inventory whose canonical
   digest equals idBinding.seedSha. No implicit empty inventory. For large existing
   shards requiring preassigned seedPage input, provision verified pages separately
   or stop. No fresh FX permissions or authority extension inferred.
3. SEED under explicit metadata permission only. Prevalidate the inventory and
   initialize missing identical ID buckets under the existing script lock,
   then publish the single LEGACY route last. Partial identical seed can resume.
   Changed grant needs explicit replaces matching the previous release SHA,
   same scope and newer owner approval. ADVANCE performs one retained page.
   VERIFY independently verifies the entire retained inventory and returns
   counts only. Repeat ADVANCE for outstanding slices under the same valid
   permit. This is a resumable private operation, not a new periodic task.
4. Current proof wins. Walk at most four authenticated predecessor sets and
   eight relevant groups per slice, with no name search. Persist continuation
   and exact groups only via the private route. New checkpoint invalidates
   historical links. Every review still verifies exact physical versions,
   local identity and manifest edges. Missing/ambiguous data cannot count as
   verified. The synthetic two-current-plus-36 fixture used 344 RAW, five
   staging pages, 38 receipt reads, 70 local batches, 108 external version
   batches and 48 envelope reads. Final verification used zero receipt/RAW
   media reads, 65 local and 106 external batches and one current envelope.
   Neither HTTP time nor actual 36 matches can be inferred from that model.
5. RETAINED_VERIFIED is only an input to the existing common review. A real
   owner-provided nativeOwner projection/section and restoration proofs, exact
   historical lineage, authorized policy, binding and rollback plus financial,
   control and source ports are still required by _makeC46GasCommonCandidate734_.
   No authenticated deployment inputs were supplied here. No unattended
   invocation has been installed. Do not switch on this artifact alone.
   After separate review require matching reviewPreflight, prepareVerified,
   checkCutover, frozen original roles, no claims or uncertain effects, DRAIN,
   independently verified active release pin and ACTIVATE under fresh authority.
   Otherwise stay LEGACY. Before activation revert only verified metadata by
   exact CAS, preserve all ID reservations, receipts and original back-ups,
   remove the isolated unit only after disconnection. After any candidate effect
   use the existing approved rollback and continuity proofs. Never restore a
   stale financial head or relaunch an uncertain Writer.

## 2027-01-01 12:53 KST — combined review from 3219c18 (uninstalled)

The 12:42 production observation took 48.223 seconds. Two current and four
historical exact matches were observed, 32 remained unexplored. Five groups
gave 370 version inputs before deduplication and zero positive results. No
callback diagnostics were available. Do not infer physical loss or version drift.
The observed lease is not a reusable grant.

The C15 cycle and C46 private unit now share _confirmedVersionProof734_.
Only a complete drift callback permits media repair. Verify the exact file
identity, version bracket, immutable object SHA or canonical manifest plus its
complete archived edges and receipt references, then check versions again.
Never publish a partially repaired group. At most eight changed files per pass.
A failed batch without reliable detail stays unverified. Missing or hidden,
duplicate, incomplete, identity/scope mismatch, denied and unknown are distinct
when reported by the transport. Neither 404 nor a missing list entry proves loss.
No repair writes to the external backup. The C15 source change is a repo
refactor, not a live patch. Never install the changed portable cycle alone.

All eight-receipt pages share one private indexed predecessor walk keyed by
exact inventory. Follow four authenticated links and at most eight matched
groups per call. A new directly linked checkpoint can inherit the verified chain,
with current groups first and fresh version checks. A detached checkpoint or
changed inventory starts a fresh bounded walk. A group only becomes eligible
after checking the current local receipt/RAW graph. Failed metadata never
causes blind per-group retry in the same pass. If a group spans batches,
inconclusive metadata can hold the group. Version drift after the scan
invalidates final review. Immutable pages and the cursor survive owner renewal
only under the prior exact scope and independent route anchor.

### Measured in synthetic Node transport, not GAS or HTTP

38 pins including 344 RAW, two current matches and one matching group in each
of 36 older sets. Old baseline from 3219c18 ran each page through the last
short slice. Shared traversal ran nine advances. Both then reviewed all pins.

|Metric|3219c18|Combined|
|---|---:|---:|
|History set reads|163|36|
|Original receipt + RAW reads|299|38|
|Local metadata batches|659|194|
|External list batches|650|222|
|External media reads|245|84|
|External body bytes|886755|333916|
|Cache get / ensure calls|86 / 84|43 / 27|
|Cache logical bytes read / submitted|1969917 / 1925885|855550 / 504782|
|Elapsed ms in one comparison|584|178|

Counts exclude network, authentication, Properties, directory and authority
checks. Cache submissions are not physical create counts. No runtime SLA.
Actual 74-file groups may take many slices. The 74-file all-drift case took
ten synthetic slices. Large documents, history beyond the guard, unknown
versions, incomplete closure, denied access or timeout must hold. No US or
FX authorization follows from this verification.

### Deterministic selection and rollback

    node confirmed-c46-commission734.mjs | diff - confirmed-c46-commission734.manifest.json
    node confirmed-c46-commission734.mjs --source | sha256sum
    node confirmed-c46-commission734.mjs --runtime --source | sha256sum

The manifest contains both precise source lists. Inactive contains 34 private
declarations and 14 external references. Its scoped owner factory omits the
entire business execution capability. Runtime contains 84 private declarations,
including the missing _c46NativeScheduled734_ and _c46NativeTerms734_, and 30
external references. The external list is a conservative static inventory,
not proof of installed bytes. Runtime exposes only the private factory and
callback bridge. Compare private server hashes and exact reverse transformations
for each of the three original callbacks with confirmed-c46-callbacks734.mjs.
Never overwrite another global declaration, install a source overlay wholesale
or assume that availability of the 14 names verifies the 30 references.

1. Retain the actual original route, release, code and trigger inventory in a
   verified rollback package. Confirm the current owner, UID, renewal, work,
   project, immutable head, restore and pending states. CLEAN with a valid
   digest can still point at stale inputs. The control-only hash is outside
   the C15 pointer. Changes to head, activation, approval, consumer, projection
   revision, work/registry/guard or clock pins can invalidate it. The real
   scheduled adapter must reconcile with verified work/restore under lock.
   Missing restore proof blocks that repair. No manual reset. Exact live cause
   is unknown. Never run a dispatcher to force a repair.
2. Under separate permission follow INSPECT → SEED → ADVANCE → VERIFY above.
   Only an inactive metadata grant allows the existing route CAS. No grant
   supplied here. Re-enter on approved owner maintenance calls until bounded
   work finishes. No autonomous maintenance callback has been registered.
3. Only after separate staging approval and complete deployment-specific host
   verification use _ownerC46Runtime734_().connect(legacy,cfg,host). Require the
   authenticated nativeOwner sections, source/finance/control ports, original
   archive and current policy, restored input continuity, all actual pending
   classifications, separate active release and reverse proof. Use review,
   prepareVerified and checkCutover before DRAIN, recheck claims and actual
   permissions before ACTIVATE. Preserve physical UIDs. The generated callback
   test exercises a pre-bound synthetic host. Separate transition tests use
   synthetic trust ports. They do not demonstrate an authenticated live host
   or authorize a switch. Real pin issuance, review signer, cutover execution,
   installation, external closure and recovery are unverified.
4. Before first effect reverse the matching fenced route only with verified
   unchanged authority and heads. After any possible financial effect hold
   until independent real continuity and rollback proofs are available.
   Retain historical audit objects, exact ID assignments and financial data.

## 2027-01-01 15:20 KST — stage-specific gates, supersedes 38255aa

**Candidate only.** The old due pointer is a derived scheduling view. Its
digest protects the integrity of its claim envelope, but its freshness
cannot authenticate immutable RAW. Requiring a fresh hint on every
inactive page made independent evidence review depend on the previous
scheduler. Dropping the envelope altogether would admit an outstanding
claim. The candidate keeps envelope integrity and checks projection
freshness separately. It never repairs or writes a C15 hint.

|Stage|Required now|Effect|
|---|---|---|
|INSPECT|Current owner + C15 control and source projection, verified renewal, real UID inventory, work/registry/activation, no pending effects|Report dueStatus, reconciliationRequired, preparationEligible and activationAuthorized=false. No side effects.|
|SEED, ADVANCE, VERIFY|Authenticated CLEAN envelope and independent owner permit, distinct candidate epoch, exact legacy head and roles, immutable namespace, no claims, stable live controls and provenance|Only SEED/ADVANCE may write private inactive metadata. Stale pointer or elapsed due audit/expiry is reported. Missing, DIRTY, malformed or tampered envelope blocks.|
|DRAIN|Full current C15 pointer recomputed by the installed adapter, live audit and expiry, separate real transition authority and exact prepared proof|Stop new work only. A changed pin or expiry before CAS aborts.|
|ACTIVATE|All DRAIN gates again plus no claims, exact active release, config, bound preflight/index, lease, approved terms and time remaining under the old approval cap|Use the same release verifier as the installed callback. An inactive permit never satisfies it.|
|Scheduled C46|Verified candidate authority, actual UID, single route claim and original financial/storage fences|Only physical callbacks run. No secondary tick through the connection object, no dependency on a retired C15 scheduling view.|

The two owner grants belong to different phases. Never infer a new grant from
an eligible inspection. Missing grant or route is reported separately.
Routine control renewal between slices requires a fresh live check, not a
new immutable evidence identity. A competing renewal during the short CAS
can still abort a slice. Actual data, pending, role or approval drift holds.
Retain the last valid anchor and use the next permitted slice. An expired
or invalid owner lease always blocks. The 13:19:30 KST lease from the earlier
observation is unusable. No proof of the current live condition is implied.

### One coordinated owner review and exact rollback

1. Regenerate the two units offline using the commands above. Compare the
   current JSON manifest, server SHA, same-name conflicts and authenticated
   reverse bytes for the existing callbacks. Inactive unit now has 35 scoped
   declarations and 14 static external references. Runtime has 87 and 29.
   The runtime now resolves the packaged private owner factory directly.
   Neither dependency list is a live signature check. Keep the existing
   three physical UIDs. Preserve all route, role, release and restore refs.
2. Under separate authority, use one owner inspection to verify current
   control/lease, approval cap, inventory, work and registry, actual financial
   head/projection and pending state, current checkpoint, receipt counts,
   restore anchor, candidate epoch, permission and storage namespace. Record
   both preparation and transition status without exposing any private IDs.
   No owner permit means no stage. Inactive preparation does not call the
   Writer, collect sources, issue grants, replace callbacks or reset due.
3. With approved metadata scope only, seed once and advance bounded slices.
   Verify exact results and physical reasons for unresolved originals.
   Preserve WAIT classifications. Actual 6/38 discovered, 32 unexplored
   and zero of five passing version batches remain historical observations.
   Retained verification cannot replace the full common review or required
   financial, source, migration, authority and independent recovery proofs.
4. Let existing C15 scheduled reconciliation refresh the projection. If
   stale, stop at preparation. Do not call dispatch manually. Check the
   real owner host, proof, prepared binding, policy, restored continuity
   and separately authorized active release. If they are unavailable do
   not drain. Require enough time for both gates and rollback. Never carry
   approval past expiry or assume a 2027 FX contract.
5. Before DRAIN, rollback preserves LEGACY and all immutable objects. Restore
   only reviewed metadata by exact revision CAS with no outstanding claims.
   From DRAINING, use the authorized verified rollback if activation is
   blocked. Restore the original callbacks only after verified disconnection.
   After possible effects require current reverse continuity and independent
   readback before rollback. Never replace the financial head from an old copy.


## 2027-01-01 — private owner grant proposal/issuance candidate (uninstalled)

The 15:53 KST preflight observed source 16/snapshot 25, three triggers, no pending
effect, valid owner approval/lease at that observation, CLEAN digest valid but
C15 pointer stale, all 14 previously required external function bodies matched,
no C46 private unit, no grant pin and no route. The 10.220-second observation
is **not** reusable authority and the 32 unexplored retained receipts remain
unverified. This candidate only completes the missing inactive commissioning
entry; financial state, current scheduling and production grants are unchanged.

1. Regenerate the full private unit and verify byte hashes and no collisions.
   `_ownerC46Inactive734_('PROPOSE_GRANT',{config,inventory,until,replaces:null})`
   runs only in the owner editor. It independently verifies the existing
   project/owner approval/work/registry/head/renewal and CLEAN claim envelope;
   checks active/effective identity as an additional session check, verifies
   the approved private backup folder, exact candidate namespace inventory
   across appDataFolder and that folder (bounded five pages each; no partial
   listing), verifies all existing file/identity/seed digests, and returns only
   the exact proposal SHA, scope, count and deadline. No writes. For renewal
   after LEGACY route seeding, supply the exact same config/inventory and
   explicit `replaces` matching the prior immutable grant. Do not sweep the
   post-seed namespace as though created cache objects were original seeds.
2. An actual owner must explicitly approve that exact proposal SHA and its
   metadata-only scope. The human operator must independently verify the real
   decision and record its actual Issue #734 comment receipt and approval time.
   Neither a string of the right shape nor a previous generic approval is
   evidence of this decision. No GitHub read/authentication is implemented by
   the GAS code; it trusts the verified owner editor operation, not an
   unauthenticated public caller. The supplied review tuple is
   `{proposalSha,approvalReceipt:'issue734-comment-<actual-id>',approvedAt}`.
   Never manufacture a receipt or infer grant permission from CI.
3. Under separate explicit real metadata authorization, call
   `_ownerC46Inactive734_('ISSUE_SEED',{config,inventory,until,replaces,approval})`.
   Recompute the proposal and current live fences, retain the existing immutable
   `c46-release-734` record format with its reviewed proposal digest, verify
   the grant by scoped exact-name/content/ID readback, publish only its exact pin
   under script lock and re-read it, reuse prevalidated seed heads, then publish
   the LEGACY route last through the existing seed procedure. Exact retry uses
   the same immutable object (including uncertain create recovery); changed
   approval bytes or stale state hold. If the pin succeeded but seed did not,
   the same approved ISSUE_SEED or existing SEED resumes safely. No new
   trigger, Writer, RAW, archive, public route, or operating-mode change.
4. The issuance helper is included in the generated private unit. The shared
   existing immutable record issuer is packaged, not added as an external
   unverified dependency. Inactive and active units remain separately scoped;
   DRAIN/ACTIVATE continue to require the real current C15 projection and
   independent active-release permission plus actual host, preparation,
   restoration and rollback proof. An inactive grant can never authorize
   activation. Review actual server signatures and complete actual source
   verification separately before installation.

All tests here are isolated/synthetic and not an executed owner approval.

## 2027-01-01 20:28 KST — required closure vs retained source, candidate only

Actual prior inactive checkpoint run: seven successful ADVANCE pages, 38 exact
receipt pins, final VERIFY archiveMatched=6, waiting=32, localWaiting=19,
receiptReads=0, rawReads=24, localBatches=85, versionChecks=175, externalReads=6.
Counts may overlap; versionChecks is object count, not HTTP count. Financial
head, existing three trigger UIDs, LEGACY route and grant remained unchanged.
Temporary execution-only file removal was confirmed. C15 POINTER_MISMATCH persists.

The new runtime-only dependency classifier reuses the actual immutable rooted
evidence graph with pending receipts excluded from graph expansion. It joins
the authenticated retained report by exact job/ref identity, separates required
calculation/restore ancestors from archived and retained originals, and rejects
a native HISTORY coverage proof that leaves a required receipt outside its
verified closure or silently treats an unbacked original as an active RAW
receipt. The installed inactive verifier bytes are unchanged; the updated
runtime candidate is uninstalled. This does not authorize a route transition.

The real nativeOwner/section/seed/business host and a separately authorized
legacy-to-candidate retained-evidence connection remain required. In particular,
C46 coverage WAIT currently expects an independently proved native rawReceiptSet
job in its seed; a retained historical receipt cannot be fabricated into one.
Design the common archival continuity lane or an exact validated conversion
without date/provider exceptions. Retain the existing cache under its original
scope; a changed runtime candidate never inherits activation permission.

## 2027-01-01 21:31 KST — release-independent evidence inspection (candidate)

Keep the inactive verifier unchanged. Generate the private runtime with
`node confirmed-c46-commission734.mjs --runtime --source` and compare its SHA-256
and all external dependencies with the adjacent manifest. Runtime digest
05e0e2da0d0bbb88b44bfc5dbb726a014e09e6d628c328b36ea80e227611959c.
No callback replacement, trigger edits or active migration in this review.

The private connect mode PRIOR_REVIEW_ONLY exposes inspectRetention and
reviewPreflight only. It needs a separately reviewed immutable c46-review-734
record pinned under the installed legacy prefix c46_review_ref. No pin issuer
or grant inheritance. Bind the exact config, existing approval, work, original
head, source and validity interval. Bind prior.fromSha, toSha, verifierSha,
idBinding and indexRef to the existing LEGACY route. Recheck the three real
UIDs, clean digest, pending state and unchanged route. Never move this pointer
to make a mismatch pass. The old index is opened read-only in its old namespace.
A missing or replaced pin blocks review. The grant must not outlive C15.

Inspect the required graph before preparing owner projections. The retention
anchor commits all keyed statuses and the legacy index. Pages are hints for
the original verifier's eight-pin ADVANCE under separate valid cache authority.
Reinspect after any CAS with the newly authenticated reference. No rawReceiptSet
is invented. Original-only items remain preservation debt. A required WAIT
blocks readiness. An unrelated WAIT does not prevent inventory inspection.
A new owner-reviewed currentRef, scheduleRef, control digest and five exact
section refs are needed for full review. The reviewed snapshot, original
archive and reconciliation commitments must match actual readback. A read
receipt cannot authorize PREPARE, DRAIN, ACTIVATE or release registration.

Open blockers: no installed review pin or attested section contents verified.
No active legacy archive queue consumer or reviewed conversion into the
C45 seed. No live operation, rollback or authorization inferred from a fixture.
Do not activate with outstanding unrepresented preservation debt. Keep all
legacy receipts and the original index. C15 POINTER_MISMATCH requires natural
owner reconciliation with current work, input and clock pins; the specific
changed field is unknown. Existing transition CAS still requires CURRENT.
Rollback of the offline candidate is a source revert only. After any separately
authorized release change, stop before DRAIN on drift; never restore an old
head over newer commits or recreate retired UIDs by assumption.

Isolated tests: 9 passed. Synthetic warm 38 pins / 344 RAW, seven staging
iterations, 6 index/page reads (128308 bytes), zero receipt or RAW body reads,
42.895 ms on local VM. Excludes network; does not estimate live latency.
Actual earlier partial run remains 6 archive matches / 38 and 32 waiting.

## 2027-01-01 22:42 KST — single BACKUP candidate, not installed

This supersedes the absence of a preservation consumer noted above.
Generate the single runtime from confirmed-c46-commission734.mjs with
--runtime --source. Keep the inactive verifier unchanged. In private owner
context inspectPreservation(legacy,cfg) derives the release's legacyRetention
field from the existing LEGACY index and pending tuples. Never log the raw
returned pin. It references the older namespace, not the old permit. It
does not require c46_review_ref, issue an approval, or prepare the route.
The current work/head/owner/UID fence remains mandatory. A stale CLEAN
projection is a diagnostic, and still prevents DRAIN and ACTIVATE.

Bind the derived field in the existing reviewed release config and seed
history proof. Each unrelated WAIT uses lane LEGACY, original jobSha and
receiptRef, retentionProofSha equal to the derived anchorSha, no date or
synthetic rawJobSha. Hash [key,jobSha,receiptRef,'LEGACY',anchorSha] within
retainedPendingSha. Required closure still needs exact VERIFIED evidence.
Keep the original retainedRef across the transition. Recheck all immutable
pages at activation; no copied aggregate or private review pin is a release.
A changed namespace or checkpoint requires a new inspection, never a reset.

The existing BACKUP callback admits up to four objects per preservation
slice using remaining attempt and time budget. It verifies actual C15 bytes
including job/RAW links and external versions, reuses existing private files,
and saves missing originals losslessly via fixed-ID migrationManifest objects.
External page readback precedes the existing compact index CAS. The prior page
chain is independently readable from preservation.ref; follow previous until
null and verify each page in the isolated restore reader. Preserve that latest
locator when exporting a recovery anchor. No primary head change is involved.
A missing mapped ID, ambiguous lookup, stale grant, inconsistent slot, or
untraversed standalone approval edge stops preservation. Do not infer an
unbacked or lost original from a missing prior mapping. A stopped row can
delay later preservation rows. The financial and native RAW lanes still run.

Synthetic test only: 38 receipts and 460 RAW links, 6 legacy files already
present, 492 new payloads and 148 page objects. One lost upload and CAS ACK
injection. 19 admitted ticks after interruption with zero simulated network
latency, 493 local payload reads, 498 external restorations; these are not
HTTP counts or live timing. Actual prior read measured 21.379 seconds for
seven index bodies and seven metadata reads. Cached 3 and mapped 6 are not
physical certifications. Recheck release fit (4096-byte index), private
namespace, remaining linked standalone edges, external recovery locator
export, full reviewed seed and rollback before a live decision. No automatic
grant or migration of the original LEGACY route is part of this change.
Rollback before any installation is a source revert. After a future cutover
preserve the entire page chain and updated root, stop new claims, reconcile
pending effects and use verified route rollback only; never overwrite a newer
head, delete archives or revive the inactive permit.

## 2027-01-02 00:24 KST — V2 shared preservation candidate

Only for a fresh, separately authorized cutover. Do not install V2 over an
in-progress V1 cursor. The immutable legacy index and original data stay
unchanged. The runtime manifest has 111 declarations and 27 external names.
The inactive verifier digest remains unchanged.

A private BACKUP invocation reuses a verified slot and resolves known external
IDs directly. Unmapped objects use bounded exact-name queries (up to 12 names
per Drive request). One checkpoint contains at most 32 members with a time
and payload admission threshold. Large payloads stay separately addressed.
The existing external create/readback version bracket supplies the ACK.
Linked standalone receipts use the portable dependency planner at intake
and independent restore. No provider request or new financial write.
An identified row failure persists its offset and reason in the same chain
and yields to other rows. Uncertain upload, authority loss and broken inventory
still stop that preservation pass. Native RAW errors cannot certify completion.
A completed cursor releases the reserved budget. Property checks remain.

Synthetic equivalent fixture, lost first upload response, lost CAS responses,
38 receipts, 460 RAW links, 6 pre-existing payloads. Counts through completion,
excluding subsequent restore, measured at fixture ports in the same Node VM
environment, with zero simulated network latency:

| Measure | 6847a1e | V2 |
| --- | ---: | ---: |
| Ticks after interruption | 19 | 5 |
| Checkpoint pages | 148 | 38 |
| Inventory / checkpoint reads each | 297 | 44 |
| Local index body calls | 447 | 18 |
| Lookup calls | 499 single | 39 batch |
| Original reads | 493 | 493 |
| External ensure calls including uncertain response | 641 | 40 |
| Separate external reads / prior reads | 640 / 12 | 0 / 6 |
| Body bytes, including write and readback | 11606261 | 1927406 |
| Wall time, single sample ms | 935.96 | 105.56 |

These are logical calls, not Drive request counts. Native cache, metadata,
OAuth, encoding, retries and GAS timing are not modeled. The earlier live
21.379 seconds covered only seven index bodies and metadata, not this job.
In particular, an archive mapping is not proof of physical coverage.

After a future authorized run retain the exact versioned externalAnchor from
the verified compact root in the existing independent recovery handoff.
recoverExternal(anchor) verifies a complete external-only chain with the
trusted original pin, anchorSha and exact versions. It does not write restored
data. Automated off-primary export/discovery of the locator and real GAS
restore timing remain unverified. Keep the prior recovery locator and legacy
route until separately validated. There is a conservative root capacity check
at activation and exact byte limit at CAS. Natural C15 reconciliation remains
mandatory. An old digest alone cannot identify the original changed pin.
On mismatch hold before activating. Never synthesize a CLEAN pointer or
extend an expired permit. Rollback requires quiescence, preserved anchors
and reconciliation of any later effects before using the existing route CAS.

### 2027-01-02 KST — expired C15 occurrence handoff (candidate only)

The 07:47 owner observation reported head 40/input 16/snapshot 25, no pending
input, three UIDs, CLEAN generation 36, two outstanding items and one missed
maintenance window. All 15 windows elapsed. Positions 4,1,0 and deferred
position 6 establish occurrence history only. No action in this change reads
or alters that installation.

1. Build with `node confirmed-c46-commission734.mjs --runtime --source` (stdout is the
   generated unit). Compare every declaration and
   external dependency in confirmed-c46-commission734.manifest.json against
   server readback under separate approval. Preserve the previous unit,
   route, work, approval, activation, terminal rebind receipt, clock, due, UID
   inventory, restore and evidence checkpoint, both heads and journal references.
   The inactive unit stays byte-identical. The reviewed runtime file SHA is
   distinct from the inner function digest and the LEGACY candidate identity.
   Never edit the old permit or use it to issue authority.
2. Under a fresh owner-authorized read, take one property batch. Use
   _c46LegacyBasis734_ and the runtime's private inspectOutstanding(env,
   legacy,basis,state,batch). Require CURRENT by natural C15 reconciliation,
   eligible owner, valid lease, projection and C15 work/approval, restore
   continuity, idle roles and no pending effect. This inspection does not
   dispatch or reset anything. Preserve the entire returned {body,sha} in
   the reviewed immutable release as handoff. Include requiredDates equal
   to the sorted unique preparation seed dates and runtimeBodySha equal to
   hash(_ownerC46Runtime734_.toString()) after exact server-source comparison.
   Require a new reviewed release and transition authority. No signing,
   approval registration or release-pointer writes are implemented here.
3. The proposal keeps all positions and groups only equal economic scope
   and predecessor sets. Exact historical append continuity or current joint
   publication plus matching snapshot journal and rows proves JOINT/EVALUATE.
   Other routes remain PENDING_REVIEW, including ACK-only sources. This
   queue is evidence for reconciliation, never permission to retry. Require
   exact new provider windows before any future fetch. No inferred FX contract.
   A date with verified publication cannot enter the finance seed again.
   Missing journal with rows, partial journal, independent STARTED, archive
   side effects, clock mismatch, active lease conflict or head drift means stop.
4. Reuse the owner's existing reviewed common dependency pair, independent
   restore anchor and preservation lane. Verify every necessary source and
   prepared index receipt. Keep optional archival debt independently queued.
   Only after unexpired approval, call operatingRoute.drain then activate with
   the identical prepared binding. Both recompute the reviewed handoff and
   require the current preflight date hash. Each existing fenced CAS checks
   physical inventory and the local batch. Read back each outcome before any
   retry. Keep DISPATCH and BACKUP UIDs and the attached CONTROL UID unchanged.
5. On failure before CAS leave LEGACY unchanged. After DRAIN or OPEN use
   operatingRoute.rollback only after independent reverse/unchanged-head
   verification, no claims, valid old authority and complete backup. Recheck
   the mode, head, work, clock and exact physical UIDs. If effects advanced,
   fence and reconcile instead of restoring old pointers. Keep all records.
   A different candidate identity requires a separately reviewed route
   migration and retained-index scope verification. This candidate deliberately
   refuses that mismatch. An expired C15 authority cannot be revived here.

The synthetic test runs the compiled inspector and real route store against
isolated owner ports. It does not establish native owner authorization,
absolute provider coverage, live work identity, or a verified external restore.
The existing private operatingRoute host remains mandatory. The owner must
confirm its independent verifyTransition/checkPrepared/verifyRollback and
the single Writer exclusion before installation. No GO based on CI alone.

### 2027-01-02 KST — coherent owner reads

The 09:35:33 LIVE failure overlaps a renewal. The original failing field
remains unknown. The immutable inactive verifier is unchanged. Its direct
INSPECT and a direct single legacy basis call do not provide this bracket.
Use the compiled runtime's inspectPreservation / PRIOR_REVIEW_ONLY paths
only under independently valid read authority. Preserve the old permit
without extending it. Verify the unit SHA and external declarations first.

Within one review, bracket live owner verification with local property
batches and exact UID inventory. A changed control ref or renewal receipt
allows one new observation only after matching the old and new SHA-verified
control, readiness, schedule and receipt scopes. Only expiry fields and
physical child refs are normalized in control documents. Receipt outcome
must be RENEWED or UNCHANGED_NOT_DUE and both receipts must match their
own control. Unknown changed fields, a split pair, repeated race, expired
lease, different approval/source/effects or pending claim stop the phase.
Private renewal fields not present in the fixture still require verification.
Only exact immutable content is shared inside the invocation. Synthetic
owner verifier reads four records per pass. Two stable passes cost four
body reads instead of eight, a renewal changing three records costs seven.
Local property batches and UID checks are additional. No live savings claimed.

DRAIN and ACTIVATE each acquire their own coherent snapshot and use it for
both the release and obligation gates. After admission pin the entire batch,
require exact equality again, then use the existing short locked CAS with
unchanged authority limits. A later renewal invalidates the CAS. Re-read
mode and binding before resuming. Never replay a financial action. Require
CURRENT, intact restore and journal proofs, unexpired independent release
and an owner-verified handoff. POINTER_MISMATCH or AUDIT_DUE still stops
cutover. No automatic pointer repair or transition from a read observation.
Rollback remains subject to the preceding unchanged-head/reverse proof.

### 2027-01-02 KST — missed frontier and immutable archive lineage

**NO-GO for live installation.** The 10:02 observation established stable
POINTER_MISMATCH with exact C15 restore. It did not identify the changed
pin or establish an independent C46 restore. The renewal race is separate.

Build the two artifacts from this directory. Compare their file hashes
and individual declarations with confirmed-c46-commission734.manifest.json.

    node confirmed-c46-commission734.mjs --reference --source > /tmp/reference.gs
    node confirmed-c46-commission734.mjs --runtime --source > /tmp/runtime.gs
    sha256sum /tmp/reference.gs /tmp/runtime.gs

The reference artifact adds _c15ReferenceParent734_ and replaces only
_makeConfirmedC15Adapter734_ and _runConfirmedC15Owner734_. Do not append
duplicate declarations. The reviewed source-poll consumer hashes both
replacements. Existing pinned old/new consumer rebind tables do not
authorize these new bytes. Verify the helper separately against the
manifest. Never install a partial adapter under an old consumer grant.
Keep the inactive unit unchanged. Its release cannot authorize execution.

**One separately authorized read.** From the private owner context use one
_c46ReadEpoch734_ instance, capture basis/all and the exact LEGACY route,
then the compiled inspectOutstanding(env,legacy,basis,state,all). Check the
same epoch after reading, including unchanged route, clock and index. Do
not call scheduled handlers or emit the returned private graph. Return
only dueStatus, previousClockMatches, prior scope/seed verification, permit
expiry, work/restore continuity, counts of obligations/positions/ACKs,
deferred position, claims, pending, audit and lease validity, digest of
proposal, referenceOnly, current pointer equality, external restore status
and post-read stability. Check actual approved work projection against the
stored view (including tasks, shards, frontier, audit and maintenance) with
read-only replay in isolation. A digest mismatch alone cannot recover old
component values. If the exact reversible prior clock does not authenticate
the old pointer, stop. Obtain authenticated prior property bytes from an
existing retained generation or a separately reviewed reconciliation design.
Do not guess values of the old change epoch, NAV grant, head or other pins.

**Candidate behaviour after separate installation authorization.** Only a
natural C_ONLY dispatcher with exact same verified projection, expired work,
valid authority, deferred clock on the same head/source, exact C15 restore,
no active effect or competing route and unchanged admission batch may CAS
the pointer and generation. It retains the old digest and pointer in
referenceParent. MISSED_REFERENCE_RECONCILED exits without a second wake.
Original clock, positions, deferred, work and journals remain unchanged.
A later missed hold is expected until separately authorized recovery.
Compare stored parent and current digest after a lost response. Do not
repeat a financial action. No pending obligation is an execution permit.

**Release boundary.** Preserve the old immutable inactive reference in
handoff.body.lineage.priorRef and exact priorConfig in a separately
reviewed release. Verify prior proposal, receipt, role UIDs, retained permit
scope, inventory seed, index and namespace identity. Expiry is history only.
A runtime digest is not the namespace candidateSha. An identity change
requires an explicitly reviewed migration before proceeding. Never overwrite
the old index. Read-only mismatch proposals cannot be activated. DRAIN and
ACTIVATE still require CURRENT, fresh reviewed handoff, independent external
restore/readback and unchanged existing owner gates. The current issuer
only emits inactive records and requires actual Issue comment evidence.
The Issue comment cap provides no alternate authority. No active release
issuer, new receipt transport or owner approval is supplied by this change.
Resolve these and the consumer binding before any installation.

For rollback preserve both original declarations, route and evidence first.
Before any effect, restore only independently verified matching code and
authority under the owner fence. Do not rewind a committed due generation,
erase the historical permit or revert financial state. After DRAIN/OPEN
the existing reverse proof and recovery rules above remain mandatory.

## 1월 2일 11:06 KST 근거 반영 — 현재 원본 기반 사본, 운영 전환 NO-GO

이 절이 앞의 reference adapter 설치 제안에 우선한다. 당시 40/16/25, pending=false,
UID 3개, restoreExact, lineage 9/9, 보존 슬롯 5개 대기, 이전 clock 재구성 실패,
외부 인덱스·앵커 부재를 관측했다. 그때의 읽기 결과와 만료된 허가는 현재 권한이 아니다.
기존 due와 clock을 재작성하지 않는다. 다음 명령은 저장소의 scripts/snapshot-appdata에서
후보를 검사한다. --reference 출력은 설치 대상에서 제외한다.

```sh
node confirmed-c46-commission734.mjs | diff -u confirmed-c46-commission734.manifest.json -
node confirmed-c46-commission734.mjs --runtime --source > /tmp/OwnerC46Runtime734.gs
sha256sum /tmp/OwnerC46Runtime734.gs
node --test --test-name-pattern='C46 cold|complete commissioning units' confirmed-input-authority.test.mjs confirmed-c2-owner734.test.mjs confirmed-c46-business734.test.mjs
```

1. 실제 반영 금지 상태에서 runtime.declarations 124개와 external 37개를 구분한다.
   기존 전역 C15, 비활성 verifier, 3개 UID, namespace 및 prior release를 유지한다.
   별도 소유자 승인 후에만 기존 서버 선언·원복본·의존 함수 본문 SHA 및 실제 consumerSha,
   서버 저장 후 runtimeBodySha를 각각 대조한다. 파일 SHA와 함수 본문 SHA를 혼용하지 않는다.
2. 향후 승인된 소유자 전용 환경에서만 아래 비공개 호출을 사용한다. 제안은 입력 원문,
   snapshot journal, 승인된 work·clock·ACK·deferred, 기존 참조 및 필수 증빙을 검증한다.
   기존 source 증빙이 불충분하거나 효과가 불확실하면 중단한다. 모든 PENDING_REVIEW는
   실행 권한 없이 보존한다. 과거 포인터는 history에만 기록한다.
3. 별도 사본 생성 승인을 받기 전에 proposalSha, 폴더, 기존 ID namespace,
   권한 상한, UID 및 경제적 미결을 검토한다. Session 이메일 조회가 기존 범위에서
   불가능하거나 Drive 소유자와 실제 호출자가 다르면 중단한다. 댓글 대체 발급이나
   신규 OAuth 권한을 요청하지 않는다. 아래 decision은 사람이 검토한 정확한 digest와
   밀리초 시각이어야 한다. from부터 최대 15분이며 기존 상한을 넘을 수 없다.
   ARCHIVE는 외부 파일과 기존 고정 ID 저장소에 쓰므로 현재 승인 범위 밖이다.

```js
const runtime = _ownerC46Runtime734_()
const plan = runtime.cold('PROPOSE')
// 별도 실행. approvedDigest, from, until은 명시적 승인 입력이다.
const decision = {scope:'C46_PRIVATE_ARCHIVE_ONLY',proposalSha:approvedDigest,from,until}
const copy = runtime.cold('ARCHIVE',{decision})
runtime.cold('VERIFY',{decision,locator:copy.locator})
// 별도 보관한 projectId/epoch/externalFolderId, proposal과 locator만 사용한다.
runtime.recoverCopy(readCfg, proposal, locator)
```

4. locator와 proposal은 공개 로그에 남기지 않는다. 기존 seed와 현재 금융 객체,
   필수 그래프 원문, 미결 목록을 묶은 사본에 대해 버전·SHA·독립 복원 결과를 확인한다.
   불필요한 과거 RAW 본문은 복사하지 않는다. 같은 입력 재시도는 같은 내용 주소를 사용한다.
   권한이나 원본 변경, ID 충돌, 저장 결과 불명, 88개 필수 객체 한도 초과, 시간 초과 시
   완료를 선언하지 않는다. 사본은 C45 월별 운영 index나 지속 백업 anchor가 아니다.
5. **이후 단계 차단**. 현재 저장 경로에는 복원된 bundle에서 C45_MIGRATION_V1의
   월·일별 ref, 활성 rawJobs 및 requiredDates를 생성하고 검증된 pairSha와 묶는
   생산자가 없다. _makeC45BoundCandidate734_.prepareVerified 및 checkCutover는
   C46_OWNER_PREFLIGHT_PROOF_V2와 실제 lease·preparedSha 재검증이 필수다.
   _c46FenceTransition734_와 _c46CheckOutstanding734_는 기존 CURRENT만 허용한다.
   이 상태에서 DRAIN하지 않는다. 별도 새 권한은 실제 owner가 승인한 release/terms,
   정확일·업무별 scope, 만료, 실제 consumer·runtime, 3 UID와 독립 복원 anchor에
   결속해야 한다. 사본 검토 영수증이나 Issue #734의 과거 댓글로 발급할 수 없다.
   현 후보에는 이 실행 허가 발급 및 신규 baseline용 전환 경로가 없다.
6. 개통 수용 조건은 단일 Writer에서 변경 없는 상태로 DRAIN → ACTIVATE CAS,
   중복 요청의 동일 결과, 기존 UID의 DISPATCH·BACKUP 및 CONTROL 역할 확인,
   응답 유실 후 저장 재조회, 독립 복원, 중복 발행 0건이다. 아직 통합 실증하지 않았다.
   개통 전 중단 시 기존 LEGACY를 그대로 두고 원문·허가·ID 예약·사본을 보존한다.
   코드 원복은 변경 선언만 서버 SHA 대조 후 역적용한다. 효과 발생 이후에는 해당 세대의
   역승계와 독립 복원 증거 없이는 과거 head나 경로를 복구하지 않는다.

## Owner transfer candidate after 2001c69 — no live authorization

Use only a private owner editor. Build with
`node confirmed-c46-commission734.mjs --runtime --source` and compare its exact
bytes with runtime.sha256 in confirmed-c46-commission734.manifest.json.
Check all runtime.external names and body provenance, the three callback
hooks and the installed consumer. Preserve the inactive unit and previous
configuration. No web endpoint, new trigger, service or OAuth scope.
Save the prior source, property snapshot and UID inventory privately.

1. Separately authorize a channel. Pin canonical JSON in
   `portfolio_c46_owner_channel_v1` with repo (personal login/name), repoId,
   login, ownerId, issue, issueId (numeric GitHub IDs), parent 734, projectId
   and emailSha (SHA-256 of the exact GAS owner email). Only an open owner
   issue with body `C46 owner approvals for https://github.com/LOGIN/REPO/issues/734`
   qualifies. This code creates no issue/comment. GitHub REST is anonymous
   read only. Inaccessible/private repository, absent existing scopes, redirect,
   unverifiable identity, rate limit or edited comment means STOP. Do not paste
   private proposal fields into GitHub. Review the full proposal locally and
   post only the exact returned approval body. Keep each distinct decision
   within 15 minutes and inside the existing authority ceiling. No automatic
   renewal. Pin the issue and configuration independently of operator input.
2. Set `const R=_ownerC46Runtime734_()`. Use integer epoch milliseconds.
   Call `R.cold('PROPOSE',{decision:{from,until}})`. Review the archive-only
   binding and obtain the exact approval.body from the identified owner.
   Call `R.cold('ARCHIVE',{decision:{from,until,scope:proposal.scope,proposalSha},comment})`
   using the returned proposal and proposalSha and numeric comment ID.
   Keep returned locator and proposal outside primary storage. Prove recovery
   with `R.recoverCopy(cfg,proposal,locator)`. This is separate from the
   verified exact private financial backup which must exist at the same head.
3. Assemble `q={proposal,locator,from,until,operatingUntil}`. Set only the
   requested decision times and operating ceiling inside the current verified
   owner authorization. Never provide terms, prices, route, grant, or
   calendar as caller-generated JSON. `R.transfer('PROPOSE',q)` uses the
   verified legacy active plan, existing source-only approved windows,
   restored ledger/master and calendar to produce canonical native terms with
   an exact source proof and cost allowance. The old elapsed source window
   proves a reviewed target, not present collection permission. The new
   owner release must bind the exact derived date and scope before collecting.
   The existing immutable record plus verified equivalent source replay avoids
   a new provider call; mismatched retained evidence stays explicitly held.
   Mixed CLOSED/UNVERIFIED/open states are normal; unsupported FX contracts,
   non-equivalent originals, and missing exact evidence stay held. Review the
   returned binding (only approval body goes to GitHub) and then
   `R.transfer('PREPARE',{...q,comment})`. Only inactive metadata, immutable
   candidate objects, the reconstructed initial anchor and verified monthly
   pages may be initialized. Retain seedRef. Retry the same decision only
   against unchanged data. Never clear an existing root to force retry.
4. Set `r={...q,seedRef,from,until}` with fresh decision times. Review
   `R.transfer('PROPOSE_RELEASE',r)` against restored financial source,
   pending obligations, exact terms, runtime body (distinct from file digest),
   legacy consumer, namespace and physical UIDs. A different, later GitHub
   comment is mandatory. Execute `R.transfer('DRAIN',{...r,comment})` then
   `R.transfer('ACTIVATE',{...r,comment})` only on DRAINING. Verify ACTIVE,
   immutable decision and release pin, no concurrent claims, original three
   UIDs, inert CONTROL and natural DISPATCH/BACKUP readbacks. ACK is not
   valuation. Preserve the original mismatched due, ledger, journals, RAW
   and all deferred work. Confirm real publication, valuation and independent
   recovery separately. No provider calls for acceptance testing.
5. Before an effect, obtain another owner decision via
   `R.transfer('PROPOSE_ROLLBACK',r)` and `R.transfer('ROLLBACK',{...r,comment})`
   with valid fresh times. Verify LEGACY before restoring prior code. Never
   erase candidate records. After claim/revision, lease/authority loss,
   ambiguous write, changed control or inventory, stop. Reconcile journals
   against current readback and require independently reviewed reverse
   migration before restoring any older pointer. No direct rollback after
   effects. A changed baseline during preparation requires a new review.

Synthetic coverage uses the compiled entry with substituted original capture,
restored archive and service boundaries. It cannot establish production time
budget, access to the channel, full production history reproducibility,
owner permissions or an actual external restore. Repeated archive reads and
a changing legacy route revision can invalidate a proposal. Require a
measured quiescent window and exact readback before operational GO.

### 2027-01-02: common backup interface and normal publication states (candidate only)

- The installed older owner backup object may expose only a version-bracketed
  `read(ref,true)`, not `verifyFinancialArchiveVersion`. The native and transfer
  consumers share the exact private Drive folder/file identity and version
  verifier; no compatibility bypass or new owner permission is introduced.
- PROPOSE/PREPARE independently restore the private copy and exact financial
  archive. Subsequent release/drain/activate/rollback use the exact immutable
  PREPARE binding, recheck the financial archive metadata and cold archive
  index/part versions in groups of at most 16. They do not reread large
  financial/cold-part media unless a new full preparation is requested.
  Changed or incomplete evidence fails closed. Historical approval validation
  and separate current activation authorization remain mandatory.
- Verified calendar closure is normal: a valuation date closed across all
  required markets is omitted from new daily valuation plans only with an
  exact calendar evidence digest, while the original legacy obligations are
  preserved in the projection. Mixed market closure, unpublished or unverified
  source and missing contracts are explicit immutable publication holds.
  No-demand proof requires actual zero holdings; holiday carry requires the
  exact earlier eligible raw evidence. Held days do not fabricate financial
  values or block unrelated raw capture and backup. Independent valuation may
  progress while chronological settlement remains fenced.
- Synthetic generated-entry regression uses an older backup interface with
  no extra verification method, an anchor on Dec 28, mixed Dec 29/30 open or
  unpublished, Dec 31 mixed closure, Jan 2/3 closed, Jan 4 unverified,
  38 pending receipts and the existing three role IDs; PREPARE, release,
  drain, activation, callbacks and restart preserve the baseline head and
  suppress repeated archive media reads. Cold storage fixture separately
  tests metadata-only recovery drift. Five affected suites: 381 passed,
  0 failed (13.6s local Node run). These are synthetic tests, not a live
  operation or performance measurement. Original production read evidence,
  actual owner channel, real installation and public results are unchanged.


### Common terms producer (second candidate, still not installed)

- `_c46ProduceTerms734_` is invoked by the existing owner-only
  transfer PROPOSE/PREPARE; caller-supplied terms are explicitly rejected.
  The verified current legacy plan, approval windows, and restored financial
  source bind the proposed exact source scope. A single bounded lease and
  candidate budget are derived; old windows are historical scope evidence,
  not live permissions. An independently verified new release decision is
  required before callbacks. Release and rollback load the persisted terms
  instead of reassembling them or rereading financial media.
- Existing exact NH/KOFIA receipts can be reused only via the existing
  verified legacy replay, matching original source, exact native parser,
  raw hash and physical reference. PREPARE writes content-addressed candidate
  raw packs and receipt sets; no real provider request or live financial CAS.
  Unverifiable old raw is held rather than silently re-queried. No provider
  contract is invented for an unsupported FX methodology or absent scope.
- Compiled-entry fixture verifies an expired reviewed Dec 29 NH contract
  and retained bytes under a fresh bounded owner decision, Dec 30 open
  source scope, Dec 31 mixed close/NAV, Jan 2/3 closed, Jan 4 held NAV,
  38 original receipts, the existing three role IDs, and pre-effect rollback.
  It substitutes the original verified cold-copy capture and original replay
  boundary; actual wallet data and real provider/owner actions are not tested.
  The independent cold archive test covers full and metadata-only restoration.
- The active release separates immutable source rights from publication
  evidence. Existing DISPATCH adopts a changed, independently verified
  official legacy plan under the same standing source policy and exact
  approved provider/asset/class/route, date and expiration bounds. It stores
  the calendar successor with its immutable predecessor, generation, exact
  source references and original rights digest in the existing control CAS.
  Identical input is not reread; old verified items retain their own RAW proof.
  New rights, expired rights and closed-day contradictions are not admitted.
- For an already authorized KOFIA OFFICIAL_INBOX asset, a normal unverified
  exact date may be checked against the existing private official mailbox
  under its approved bounded poll interval. A version change permits one
  media read bracketed by exact private metadata; the existing parser must
  verify the official class/date/URL, actual observation, original digest
  and three confirmed historical NAV anchors. The candidate stores an
  immutable publication evidence receipt, then adopts PUBLISHED in the same
  calendar successor mechanism. The established source bridge reads those
  verified stored bytes, not the mailbox again. Missing/unchanged/invalid
  evidence is explicitly held; no price, valuation or financial write is
  fabricated by a calendar change.
- Synthetic compiled-entry tests cover same approved NAV calendar
  successor UNVERIFIED→OPEN, official inbox UNVERIFIED→PUBLISHED with a
  single media read and two metadata observations, exact old NH reuse,
  closed and foreign-asset exclusion, immutable scope, duplicate/expired/
  wrong-policy rejection and unchanged successor reuse. Final affected five
  suites: 383 passed, 0 failed (20.31 seconds local Node). The owner channel,
  actual restored source equivalence and actual production runtime remain
  unverified. The legacy close-only successor cannot create NAV evidence;
  the existing official private mailbox requires an independently supplied
  genuine disclosure. The actual upstream mailbox supply or alternative
  KOFIA public transport, future KMB methodology, and operational autonomy
  are not proven by the candidate. Do not activate or declare normal
  operations until the real input/permission and readback stages pass.


### 2027-01-02 common historical effects / physical hook candidate (not installed)

- A historical financial journal is not a new Writer permission. The common
  read-only intake distinguishes a legacy exact joint review without
  `intent`, a joint `intent` with original immutable policy/evidence, full
  archive link/restore/consent/publish/save records, and unchanged rows and
  journal proven by an independently restored baseline. It verifies the
  actual snapshot digest, exact date/event/generation/source, payload and
  batch digests, and the schema-specific immutable review/evidence chain.
  A retained PERSISTED record may be independently proved complete as a
  historical fact; it stays PERSISTED in original storage. STARTED or
  mismatched/missing historical proof remains held; a date is not skipped
  merely because rows exist or a journal label looks terminal. Existing
  archival side references are preserved, not treated as unconditional
  errors. Immutable references and exact bytes used by the proof are copied
  into the private cold archive without duplicate bytes already present in
  its required evidence graph.
- The actual source callbacks and the current legacy consumer-hash declaration
  must be captured verbatim and checked against independently observed SHA-256
  values. `compileC46TransitionHooks(original,expected,consumer,expectedConsumerSha,runtimeSha)`
  builds a reversible bundle containing three exact existing handler wrappers,
  renamed original bodies, the exact old consumer expression adapter, and a
  digest-only support manifest. No repository guess for the installed
  control callback is allowed. Verify all original/renamed/wrapper/body SHA
  values. The legacy economic consumer hash still hashes its exact verified
  original dispatcher source, NOT a spoofed function string or a new
  authorization. This adapter and hook install requires its own explicit
  operational approval. Rebind-only legacy editor tools that pin the old
  global consumer declaration are not safe to invoke while the adapter is
  installed without a separately reviewed updated tool.
- Install the runtime, exact support and consumer adapter before replacing
  each of the existing three physical handler declarations. Partial install
  remains ordinary LEGACY: if no route exists a short lock protects only
  an unbound execution claim, then releases before the original business
  callback. The passive seed cannot race such a claim. Malformed routes,
  mismatched UIDs, DRAINING or C46 never fall back to legacy. Existing LEGACY
  claim-only CAS updates do not advance economically meaningful route
  revision, avoiding cold proposal churn on an idle wake. Do not create,
  delete or reassign any trigger.
- Cold copy approval includes the exact all-three-installed hook manifest and
  the observed hook time. PREPARE remains non-financial. DRAIN/ACTIVATE
  require the independently verified cold decision, unchanged actual hook
  fingerprints, no live legacy claim, stable old financial/source/work
  lineage, and the one-time maximum prior invocation horizon (6 minutes
  for the current bounded standard Apps Script execution quota;
  https://developers.google.com/apps-script/guides/services/quotas).
  Before actual deployment, confirm the applicable account execution limit
  and the old execution list. Any intervening source reinstall/edit
  invalidates the earlier observation: take a new cold hook observation and
  wait its applicable bounded horizon, not a heuristic elapsed timestamp.
  An account whose execution ceiling is not established must remain held.
  No ScriptLock is held across business callback execution. Reverse hooks
  only after explicitly approved and verified rollback to LEGACY.
- Later release, DRAIN, ACTIVATE and rollback reuse the immutable PREPARE
  historical projection only while the exact legacy financial/work/approval
  fingerprint is unchanged. The independently verified current authority
  and CLEAN due state are still required. A legitimate lease renewal or
  rebuilt due cache is not in itself a new economic effect; changed source,
  journal/approval/clock/other legacy pins invalidate transfer. Candidate
  runtime callback independently checks installed hooks against its released
  hook binding. The prior hooks, legacy settlement and actual old execution
  quiescence remain unverified in real operation until the approved
  readback; this package does not authorize installation or claim actual
  normalization.


### Common owner approval transport (candidate, not installed)

A single invocation shares only the successful repository and approval-issue
responses. The exact historical and new owner comments are individually
retrieved and verified; no approval, comment, credentials or cache persist
between invocations. Invalid repository/issue identity stops before downstream
requests. A transport failure, non-200 HTTP status or malformed JSON fails
closed with a classified error; no automatic retries. The same reader is used
by the cold-copy and PREPARE / release / rollback paths. This preserves the
owner, exact scope, digest, time window, original identity and fresh decision
checks; no operational or financial permissions are granted.

The compiled-entry isolated fixture counts 6 -> 4 GitHub requests for
PREPARE, DRAIN and ACTIVATE (two channel reads and two distinct comment reads).
The read-only proposal still checks its historical comment, and a blocked
repository stops after one request. A past edited comment still blocks the
next invocation. These are fixture call counts, not live GAS latency or quota
measurements. No new schedule, token, persistent cache, public endpoint, or
date-specific exception is introduced.


### Owner-authenticated Google Forms channel (candidate only)

The anonymous external approval endpoint returned HTTP 403 before any channel
pin or proposal was created. A separately approved Google channel can avoid
GitHub entirely without accepting a local assertion as owner consent. The
Google channel is explicit (provider: GOOGLE_FORM_V1); the existing GitHub
channel stays compatible, and is never an automatic fallback. No prior
approval is migrated to a new provider.

Operational prerequisites, not performed by this candidate:
- The owner creates or approves one private Google Form with the sole required
  text question titled C46 owner approval, verified account email collection,
  no quiz, no linked response spreadsheet and responder access limited to the
  owner. The owner reviews and personally submits each exact approval string.
  The runtime never submits or edits a response.
- Confirm the GAS project's existing Drive OAuth scope authorizes read-only
  Forms API requests and that the Forms API is available. Google documents
  Drive/Drive.file as accepted scopes for form and response GET. If unavailable,
  hold for separate owner approval; no automatic API enablement, scope expansion,
  added credentials or public exposure.
- Establish the new channel pin only after checking the owner, private Drive
  form metadata, verified email collection, required question ID, exact form
  revision and responder URI. Pin contains provider, parent 734, projectId,
  emailSha, formId, questionId, revisionId and responderUri. Require the actual
  form revision to remain stable across an owner submission; if it changes or
  access/identity cannot be verified, stop and require a fresh review rather
  than migrating old approval evidence.
- Submit only the exact APPROVE C46 ... proposal body on the private form.
  The existing decision schema retains the verified response ID, exact binding,
  digest, owner email hash, creation timestamp and direct read URL. FORM_FIND
  resolves only one matching owner response in the exact window with a bounded
  16-response page, then verifies its exact response ID. Ambiguous, edited,
  deleted, wrong-account, wrong-form, expired or stale revision records hold.
  Historical approvals always use the exact stored response ID.
- Archive, PREPARE, DRAIN/ACTIVATE and ROLLBACK remain separate scoped decisions,
  and retain all financial head, restore, lock, UID, lease and write guards.
  An absent approval ID fails before the financial archive scan; the form
  metadata check is performed first and reused only within that invocation.
  No reservation, active route, financial source, credential, or permission is
  changed by this candidate.

Official API: https://developers.google.com/workspace/forms/api/reference/rest/v1/forms/get
and https://developers.google.com/workspace/forms/api/reference/rest/v1/forms.responses/get .
Isolated compiled-entry tests exercise both pinned providers and failure/rollback,
not live Google Forms OAuth, responder restrictions, or revision stability.
