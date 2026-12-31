# C4 비공개 소유자 연결 후보

운영 전환 보류. 이 브랜치는 C4_ISOLATED734 전용이며 기존 C2/C15 실행기, 승인을 읽어 권한을 만들거나 기존 금융 쓰기를 호출하지 않는다. 비교용 component 런타임은 구성에서 제외한다.

## 계약과 검증 경계

- 새 confirmed-c4-owner734.gs.txt의 _makeC4PrivateGas734_는 기존 소유자 프로젝트, 별도 candidate_ namespace, 단일 ScriptLock, 3개 승인 UID 중 실제 이벤트, 소유자 검증과 grant 재조회, 미결 없음, 만료와 시각, 8,000바이트 상한을 요구한다. 프로퍼티와 Drive는 서로 원자적이지 않다. 객체 저장 후 readback, 단일 control CAS, 응답 유실 시 동일 head 재조회 순서다. 실제 소유자 host의 verifyOwnerGrant가 프로젝트·역할별 실제 UID·원천/계산/백업 권한·달력·계약·원장·planSha·만료를 전부 확인하고 recheckFence가 동시 변경/구 Writer를 막아야 한다. 현재 이 배선과 유효 grant는 제공되지 않았다. 예시 입력을 실제 grant로 등록하지 않는다.
- _makeC4Owner734_는 storage, backup, control, source, raw-pack, packed-runtime, checkpoint-calculator, dispatch, budget, display, replay, migration의 734 모듈과 기존 정규화·날짜·원장·독립 아카이브 읽기 함수를 사용한다. 정확한 변경 파일과 원복 전후 SHA는 이 커밋의 Git 트리 기준이다. 운영 설치 목록을 대신하지 않는다. 보유자산 산출은 동일 계산기의 매매·펀드 좌수 종료·전월 기초 상태를 재사용한다. 지원 범위는 원화 국내와 두 공시 펀드 및 계획상 필요한 기존 MAR이다. 실제 보유 외화 자산, 2027 FX, 미확인 계약은 보류한다.
- 시장 자료는 confirmed-source-publication의 _collectIndependentNhClose734_, _parseKofiaHanwhaDisclosure734_, confirmed-owner-kmb-collector의 _decodeKmbFinancialHtml734_만 쓴다. 실제 receive는 사전 승인된 읽기 전용 공급자/수신함에서 정확한 원문 바이트, 계약과 자산, 공표·관측 시각 및 NH 비수정주가 근거를 제출해야 한다. 204는 미공표가 확인된 어댑터 응답으로만 사용한다. KOFIA는 이전 3개 기준가와 클래스 확인, KMB는 정확일 HTML MAR만 지원한다. XLS, 기타 인코딩·지연 정정·공표시각 불명은 임의 변환 금지. 401/403은 차단하며 별도 검토 없이 재개하지 않는다. 429·일시 장애는 다음 허용 회차로 넘긴다.
- 128개 의무 상한과 회차당 최대 32개 요청, 헤드당 RAW 참조 32개 상한은 다르다. 초과 시 중단한다. 공급자별 원문 SHA, 물리 ID, 조각·영수증 결속을 재검증하고 하나의 월별 금융 commit을 만든다. 금융 승인 전 원천은 기본 저장소에 남으며 독립 백업은 확정 세대의 참조만 대상으로 한다. 원천 수신 직후부터 금융 확정 전까지의 별도 외부 보관은 미구현이다. RAW 생성 응답 유실 시 원천을 다시 읽을 수 있다. 동일 금융 효과는 head 재조회로 중복을 막는다.
- 22시대 독립 백업 역할은 backupOnly로 원천 계획 없이도 현재 미보관 세대를 처리한다. 실물 예약 시각/역할은 바꾸지 않는다. 독립 복원에는 최신 신뢰 영수증 또는 별도 보존한 정확한 영수증 참조가 필요하다. 외부 버전·세대·구성원·재계산 결과를 검증하며 과거 전체 기록을 복원했다는 뜻은 아니다.
- _c4ArchiveIndex734_는 읽기 승인된 기존 archive를 복원하고 원본 왕복·전체 거래 ID/순서 확인 후 연 단위 원장과 월별 기간 자료를 반환한다. 실제 이관 시 매월 말 opening과 현재 월을 순차 대조해야 한다. 기존 전체 스냅샷 자동 변환·승격은 제공하지 않는다. 새 거래는 이전 전체 ID와 현재 원장의 원자적으로 갱신된 색인을 별도로 검증해야 한다. 임의 genesis, 미검증 과거 가격·누락 원장, 축약한 거래 이력을 승인하지 않는다. 과거 정정은 다른 epoch의 검토된 packed shadow 런타임과 정확 영향일 목록·기준 head·복원 검증이 필요하다. 승격 경로 없음.
- 조회는 기존 인증을 거친 LATEST/MONTH만 허용한다. 기존 view의 미실현 손익·원가 대비 수익률, 계좌 배분, 월별 원장 현금흐름을 확인한다. _c4DistributionRead734_는 기존 SEIBro 요청 생성기와 읽기 파서로 확정된 분배 내역만 재생한다. 실제 입금·세금·입출금·배당 재투자 포함 누적 수익률과 같다고 간주하지 않는다. 실제 display.readDividendsMonth와 정확한 월별 인덱스, PC/Android 고정 URL의 모든 기능 동등성은 미검증이다.

## 격리 측정과 운영 전 조건

신규 시험은 node --test --test-name-pattern='C4 owner' scripts/snapshot-appdata/confirmed-c4-month-runtime734.test.mjs 로 재현한다. 기존 116/43/35 및 RAW 283/55는 다른 비교군이다. 신규 최초 일자 20종 모의는 공급자 20회, Drive형 49회(메타 13, 본문 12, 목록 12, 생성 12), 별도 최신 및 월별 조회 포함 57회다. 인증과 권한 판독, 시계, 원장 인덱스, 공급자 응답, 저장소는 모의다. 유휴 12회 Drive 및 공급자 호출 0은 로컬 권한/프로퍼티 판독을 제외한다. 실측 비용 절감이나 할당량 충족 근거가 아니다.

1. 별도 읽기 승인 후 현장 제어·예약 UID와 소유자, 만료, pending/잠금, 원본·snapshot 세대와 저널, archive 참조·버전·해시, RAW 미완료 목록, 달력·공급자 원문 형식과 수신함 권한만 비공개 대조한다. 신규 OAuth 권한 요청이나 재수집 없이 중단 조건부터 확인한다.
2. 소유자 host와 독립 shadow의 실제 판독기를 검증하고 12/29·30 원천·최신 평가, 월·연 경계, 비용 상한과 무변경 회차, 기존 PC/Android 표시·월별/누적 합계·거래·배당 및 외부 단독 복원을 대조한다. 실물 근거가 부족하면 전환하지 않는다.
3. 별도 전환 승인 전에는 기존 라우터·코드·3예약과 금융 원본을 그대로 둔다. 전환은 두 Writer 모두 멈춘 상태에서 검증된 단일 포인터만 열도록 별도 검토한다. 첫 금융 효과 전에는 동일 세대와 미결 없음 확인 후 이전 코드·포인터를 복원한다. 효과 발생 또는 미확인 시 양쪽 쓰기를 차단하고 양쪽 head·저널·영수증과 백업을 보존해 재조회·대조한다. 이전 세대로 임의 회귀하거나 과거 승인을 재사용하지 않는다.

## 후속 수명주기 검수 (a74d616 이후 변경 우선)

- GAS는 원천과 백업을 별도 고정 claim으로 선점한다. ScriptLock은 대기 없이 선점·포인터 비교 교체·해제에만 쓴다. host.recheckFence는 로컬 전용이어야 한다. 승인 원문 검증은 회차 입구에서 수행하며 공급자 호출 전 compact grant와 claim, 저장 직전 실제 제어·세대·만료를 다시 확인한다. 동일 역할 재진입은 거절한다. 백업 역할은 금융 head를 이동할 수 없다. 중단된 claim은 최대 300초, 승인 만료 이내다.
- 계획별 Properties를 만들지 않는다. 단일 index에 최근 상태와 미결 색인 및 RAW 꼬리만 유지한다. 변경 전 상태와 미결 목록은 월 표시가 있는 불변 페이지로 연결하고 완료 확인분만 미결에서 제외한다. 동일 plan의 승인 갱신에는 영수증을 유지한다. 동시 미결 128개 초과는 보류한다. 오래된 날짜 재선택은 소유자 계획 어댑터가 맡아야 한다.
- 원천 상태와 RAW 보관 의무는 한 포인터로 공개한다. 금융 미확정 상태에서도 기존 독립 백업 역할이 고정한 상한까지 역순으로 회차당 최대 6개 객체를 복사하고 외부 영수증을 재조회한다. restoreRaw에는 확인된 set 참조를 제공한다. 보관 전 중단된 생성은 재조회가 필요할 수 있다. 금융 세대 복원은 기존 버전·영수증 검사를 유지한다. 금융 RAW 참조 상한 512개, 백업 증빙 상한 552개로 변경했다. 전체 목록은 여전히 금융 확정과 복원 시 조회하므로 무제한 확장이나 최악 실행시간은 보장하지 않는다.
- KOFIA 수신함을 사용하는 경우 기존 비공개 파일 검증기에 정확한 파일과 대상일을 전달하고 수신 SHA 및 독립 공표시각을 요구한다. 빈 수신함은 공표 여부를 입증하지 않는다. KRX 휴장과 NAV·환율 달력은 별개다. KMB는 승인된 MAR 적용 시작일 이상 종료일 미만에서만 허용한다. 고시일과 평가일 매핑을 실물 계약으로 확인하기 전에는 해당 범위를 등록하면 안 된다. TWAP 미지원. 혼합 휴장일 자동 이월, 동일일 정정의 자동 shadow 계획 생성, 실제 승인·원장 인덱스·계좌 및 배당 포함 누적 성과 동등성은 미완료다.
- 이전 실측과 비교할 때 신규 외부 보관 및 색인 비용을 포함해야 한다. 별도 승인 전 기존 금융 데이터·예약·코드에는 적용하지 않는다. 기존 후보의 slot 키를 읽거나 삭제하지 않는다. 실제 이관 시 기존 미결 목록을 대조하고 원복 시 두 색인과 외부 증빙을 모두 보존한다.

## C4.2 후속 운영 연결 후보 (2026-12-31 KST, 미설치)

- `confirmed-c42-release-connection734.gs.txt`는 기존 독립 input authority의 실제 객체 검증기를 재사용한다. 하나의 잠금에서 immutable input/snapshot을 각각 한 번 읽고 원본 head와 pending을 대조한다. 기존 원본 변경 API는 명시적으로 차단한다. 기존 private GAS read-only adapter 및 external archive exact version read 포트가 있으나 실제 읽기 permit을 발급하거나 운영 출처를 수동 조회하지 않는다.
- 기존 portable archive를 정확 복원하고 이후 append-only 원장/원천/스냅샷·저널만 별도 delta로 결속, 재조립 비교한다. 이미 기록된 과거 날짜 변경, 다른 epoch, 동일 generation 변경, source ahead는 별도 shadow 검토/자동 재개 대상이지 덮어쓰기가 아니다. 월별 마지막 valuation 및 최신 외부 restore를 원본 snapshot과 정확 비교하며 전체 역사 archive roundtrip도 필수. 실제 inactive 저장소 materialization과 원본 archive 선택·검증은 여전히 실행되지 않았다.
- 기존 NH, KOFIA, KMB retained exact bytes 읽기 adapter: 구형 immutable plan/job/result/replay 및 actual scope에 결속; NH 다종목 영수증을 한 번 재생하고 원문은 한 번씩 읽는다. KMB 구형 period XLS+HTML envelope 무손실 재생. 실제 공표시각 불명은 publishedAt=null, availableBy=observedAt으로 구분. 기존 NH_CLOSE 및 MAR_2026 정상화 행 의미 보존. 구형 KMB 관측 정책 검증기 재사용, 만료된 승인으로 새 수집하지 않음. 새 날짜의 실제 NH/KOFIA/KMB source-only transport 및 실제 승인은 미연결이다. 누락 retained receipt는 503/retry, 미공표(204)로 오인 금지.
- 정확한 기존 archive/read-only source와 별도 inactive release seed/role/plan digest를 검증하고 explicit candidate approval을 바인딩한다. dispatch/backup/control 역할 분리, control UID의 finance 거절, backup UID 직접 source 요청 차단, 기존 live authority를 candidate grant로 전용하지 않는다. 실제 grant 발급, fresh source collection, production route/trigger cutover, 배당/누적/PC·Android 실제 전체 parity와 복원 경계는 별도 승인 및 실물 검증 필요.
- 월 read projection은 immutable commit의 digest를 독립 복원에서 다시 계산한다. 소형(1800B 이하) projection은 기존 compact CAS 내 파생 값, 6800B 제어 안전한도 접근 시 생략 및 정확 fallback. 큰 projection은 기존 display object에 한정해 저장하거나 old path 유지. LATEST에는 월 거래 세부내용 전송하지 않음. 현재월 최대 delta 7세대 조회 16→2 mock Drive-like calls. 외부 backup page의 정확 anchor/coverage/end를 compact CAS에 인라인, 중간 local pointer 중복 생성 제거(18 source fragment 경로 276→266, local cursor 2→0; 7일 3회차 모두 full window인 경우 153→153). 이전 pointer format 및 drift/derived cursor 손상 시 정확 외부 증빙/금융 head 유지.
- 85/85 Node 격리·혼합 시험 통과. 실제 GAS, 실제 공급자, 원본, 예약 및 Writer는 변경/실행하지 않은 합성 포트 시험이다. 기존 f87cadb fallback 유지. 새 후보는 실제 설치·반영 승인 아님.

## C4.2 후속: 신규일자·지연·호출 구조 (2026-12-31 16:46 KST, 미설치)

- 고정된 최초 legacy migration 의무와 매일의 native checkpoint 의무를 분리한다. `_makeC42NativeNextPlan734_`는 현재 exact head + immutable master/period + 승인된 append delta + 전역 trade-ID 증빙 + 소스별 다음 평가일/달력 증빙으로만 후속 계획을 계산한다. 달력상 말일 휴장 seal 및 다음달 첫 영업일 격리 재현 완료. 기존 전체 역사 read 없음, head 2회/immutable object 2회(각 계획, fixture); 과거 원장 변경, 중복 ID, head drift, 승인 누락 거절. 실제 native delta/global-ID index/calendar verifier 및 계획 자동 발급기는 아직 운영에 연결되지 않았다.
- 신규 source-only 후보는 기존 NH shared library 한 세션, KOFIA exact private receipt inbox, KMB dated MAR collector를 사용하는 adapter를 연결한다. 기존 retained 증빙 우선, 누락분만 별도 현재 명시 승인 scope에서 읽도록 제한. release/plan/grant/source/date/contract/calendar/earliestObservation 정확 결속. 공표시각 모르는 새 공식 관측도 publishedAt=null, availableBy=observedAt; raw hash+scope digest와 exact parser를 통해 기존 immutable RAW 저장·재조회·금융 확정, 외부 독립 복원. KMB 2027 실제 계약·KOFIA 공시 inbox 자동 공급·fresh approval verifier 및 실제 scheduler hookup 미검증.
- 한 NH 세션에서 due 자산 묶음 처리, 429/401/403 시 같은 세션 나머지 호출 중단, 정상 취득 증빙 보존, 이후 미확보분만 처리. 예외 시 이전 검증 성공 증빙 먼저 저장 후 오류 전파(잘못된 증빙으로 확정하지 않음). 누락 mailbox는 미공표(204)가 아니라 503/transient. 정확한 승인된 조기 관측 시각을 이후 예약 시각과 분리해 이미 확보한 원천 자료를 늦은 예약으로 인해 폐기하지 않음. 지연 때 자동 재시도 기준 및 기존 정상 값/보안 보호 유지.
- 같은 합성 12종목 A/B: 공유세션 이전 모형(종목별 세션) begin 12/quote 12/finish 12 = 36 호출, 공유세션 begin 1/quote 12/finish 1 = 14(61.1% 감소); scope 검증 12→1, 현재 범위 확인 24→13. 실제 시세 조회 자체는 12→12, 병합 endpoint를 가정하지 않는다. 실제 Node 실행 12.1→13.8ms(네트워크 없음, 개선 시간으로 환산 금지). 6종목 429 중단 시 1회차 quote3, 2회차 누락분만 quote4; 정합한 정상분 2종목 재호출 없음. 12회 idle은 외부 Drive/provider 0. 현재월 16→2, 276→266 (기존 fixture), 실제 GAS 호출·시각 미확인.
- 95/95 격리/혼합시험, 기존 후보 8dfcd63 CI 3/3. 이번 HEAD CI 별도. 실제 운영 grant/plan issuer, native input/ledger identity persistence, 실제 NAV 공급원·2027 FX, physical shadow, fixed URL/배당/누적 parity, 원본/단일 writer/예약 전환 및 원복의 실제 운영 검증 필요. 기존 C15 및 운영 대상은 변경하지 않았다. 이 후보를 실제 운영 정상화로 보지 않는다.

## C4.2 지연 재검토 (2026-12-31 17:00 KST, 미설치)

동일 5eb7e1f 코드/격리 fixture에서 아래 구조적 지연·정합성 결함을 재현 후 수정. 실제 GAS·금융 원본은 조회/수정/실행하지 않음.

- 경제적 업무 증빙과 단기 승인 영수증을 분리. 정확 plan SHA, epoch, 작업 역할/권한, audit 정책, 금융/backup head·receipt에만 경제 gate를 결속. 매 실행 현재 grant/만료/role/fence와 read-only preview의 실제 grant/slot/control 일치 검증 유지. 데이터·권한·audit 정책·head 변경이면 검증 경로 진입. 별도 backup lane이 있는 경우 정규 금융 dispatch는 백업 미결 때문에 이미 확정한 plan을 다시 열지 않음; backupPending=true로 별도 표시, 기존 backup lane이 정확 독립 복원까지 처리. 12회 승인 갱신 동일 fixture의 property reads 264→72, property writes 36→0, Drive-like calls 24→0, provider 0→0, current approval checks 12→12. scope 미허용 상태는 AUTHORITY_HELD, 승인 변경에만 재개, 이미 확보한 영수증 재사용, 미승인 금융 실행 없음.
- 복원 audit 다음 예정일은 audit 간격과 실제 검증 완료로 결정, 단기 승인 만료 시각이 아님. 12회 짧은 갱신에서 restore audit 13→1, 본래 15분 시점 2회째 정상. audit proof는 실제 복원한 head 및 exact backed receipt digest를 보존한다. 같은 실행에서 뒤이어 새 backup이 만들어져도 그 새 head를 검증 완료로 오인하지 않음. 기존 slot 구조는 checksum 호환; 새 pin과 receipt proof 없으면 보수적 재검증.
- 실행 예산에서 오래 걸리는 첫 source 하나가 모든 다음 작업을 막는 구조 제거. 동일 3종목 조건에서 첫 회차 0→2개 저비용 원천 확보, 두 번째 회차 잔여1개만 조회 및 확정. 예산에 들어오지 않는 의무는 RESUME, 시세/원천 위조 없음. 과거 backed restore audit이 오래 대기했더라도 신규 정확 원천·금융 완료가 가능한 경우 먼저 처리, 기 처리 후 audit 예정 유지. 동일 2 phase 제한에서 audit→source/PENDING을 source→finance/READ_BACK으로 변경, 다음 회차 audit 정상. 별도 backup 정합성·원복은 그대로.
- 103/103 전체 격리·혼합 시험 통과. 기존 95개 회귀와 위 8개 추가. 절감 수치는 모의 포트 A/B로 실제 GAS 시간이나 provider 네트워크 지연이 아님. 이전 5eb7e1f CI 3/3; 신규 candidate CI 별도 진행. Fresh approval/current scope issuer, native delta/index/calendar 자동 plan 발급, 실제 shadow 물리 staging, 고정 URL·배당·누적 비교, 실운영 cutover/rollback, 운영 GAS 지연 실측은 여전히 확인 필요. 기존 C15/예약/원본/운영 보안 정책 미변경.


## C4.2 일일 계획·승인·입력변경 통합 (2026-12-31 17:29 KST, 미설치)

- 신규 `confirmed-c42-rolling-control734.gs.txt`: 최초 이관 증빙과 별도 명시 승인된 유한한 inactive rolling policy 분리, 실제 운영 승인이나 만료된 과거 승인 재사용 금지. 승인된 3 UID(제어/수집·평가/백업) 분리, 현재 역할·정확 policy/plan SHA·권한 범위/만료·후보 격리 fence 검증. 실제 private GAS와 동일 compact grant property 및 ScriptLock CAS 구현, active claim/동시 head/policy/input pointer 변동 시 거절, 정확한 ACK 손실 재조회. 기존 grant의 경제적 계획은 변경 없으면 재사용. 동일 12회 제어 tick/dispatcher 합성 시 계획 재생성0, 계획 object 재조회0/저장0, 신규 시세0, 갱신3; policy check 24(각 제어·dispatcher) 유지. 실제 승인 및 실행 주기는 미변경. 12/30 확정→12/31 휴장 seal→2027/1/4 평가 자동 계획 연결·독립 복원 재현.
- 신규 `confirmed-c42-changed-input734.gs.txt`: 최초 coherent migration receipt 및 기존 수동 거래/마스터 변경의 exact immutable input pointer를 이용해 정상 일자는 전체 과거 원장 다운로드하지 않는다. 실제 pointer 변경 때 승인된 기존 input authority를 정확 1회 읽고 기존 prefix/전역 ID root·unit root·master/유효한 새 suffix를 검사. 변경 없음0→실제 변경1→다음날0 full old-input reads. future suffix는 별도 bounded receipt에 보존, 과거 수정/삭제·중복·정합성 불일치는 correction/replay held. 후보의 실제 판정·월 데이터·RAW·수동 입력 authority 분리, 기존 금융 시장 Writer/예약은 이관 전에 반드시 차단 검증. 현재 pointer 검증은 compact double read; final finance CAS는 공통 ScriptLock 내부 fast pointer 재확인. 승인된 입력 source 범위 및 실제 수동 endpoint 연결은 배포 전 검증 필요.
- 현재 계획과 inputStamp 불일치 시 stale finance commit 금지. 한 날짜 미확정 중 실제 원장 변경이 오면 동일 날짜 계획만 재생성, 이미 만족된 동일 source 증빙 재사용. source key의 정확 date/class/contract/calendar 뿐 아니라 새 earliestObservation 및 mailbox pin을 재검증; 달라진 자산/관측범위만 다시 수집. 이후 이미 확정된 과거 날짜 변경은 새 데이터로 덮지 않고 REPLAY_REQUIRED. Input receipt를 native commit `inputProofRef`와 기존 sourceRefs 외부 backup closure에 포함, primary data 삭제 격리 복원 및 연도 경계 수치 일치 확인. 예전 compact 7항목 및 신규 8항목 observation state 호환.
- 날짜 선택 뒤 실제 승인된 delta를 반영한 demand-only 공식 계산기로 보유종목을 다시 산출, 필요한 source 달력만 정확 생성. 기존 stale 보유 목록이면 grant/receipt 발급 없이 HOLD, 신규 등록종목 포함 또는 청산 제외. `C42CalendarBinder`는 명시 검증된 공식 날짜/클래스/계약 evidence에서만 KRX·NAV·FX의 OPEN/CLOSED/UNKNOWN/early observation을 정하며, 휴장 달력으로 NAV/FX를 추정하지 않음. 실제 provider별 날짜/공표 자료·2027 FX 계약·KOFIA 수신함 자동 공급·NH 공유 library 계약과 승인 stamped resolver는 실제 미연결.
- 114/114 전체 격리·혼합시험. 실제 GAS composition을 mock private GAS slot/control/RAW/restore 포트에서 테스트. 현재 이전 a344a1d CI3/3, 신규 HEAD CI 별도. 원본·실운영·보안·예약 미변경. 원천 미확보 이전 일자와 다음 일자의 금융 확정은 순서를 지켜야 하며 이전 미확정 중 새 일자 source-only 선확보/정정 shadow 자동 재개 및 실제 발급 달력·공표 계약을 추가 확인해야 함. 단일 Writer cutover/실물 shadow materialization/seed receipt 승인·복원/고정 URL PC·Android 및 배당·누적 parity/실제 시간·외부 호출량을 확인하지 않았으므로 운영 정상화 NO-GO.


## Source-only NAV 직접 연결·기존 GitHub 지연 실측 (2026-12-31 17:36 KST, 미설치)

실제 최신 main의 `.github/workflows/kb-fund-nav-collect.yml` workflow state=active, KST 09:30/18:10/19:17 세 cron. Public source job은 경과시간을 승인 gate로 사용하고, 별도 KB/Hanwha protected writer job은 다시 시간창을 검증하고 통과 시 원천을 독립적으로 재조회한다. 최신 4 scheduled runs 모두 기존 시간창을 놓쳐 public 3 source steps skipped, KB/Hanwha protected admission failure (각 gasCalls=0, financialWrites=0):

| 예정(KST) | 실제 admission 검사(KST) | 지연 | run |
|---|---|---:|---|
| 12/30 09:30 | 12/30 15:59 | 6h29m | 52699115567 |
| 12/30 18:10 | 12/31 01:58 | 7h48m | 52797106075 |
| 12/30 19:17 | 12/31 02:40 | 7h23m | 52804631832 |
| 12/31 09:30 | 12/31 16:04 | 6h34m | 52920547811 |

결론: 정확한 시간창에 의존하는 기존 scheduled NAV writer를 계속 유지하는 안은 불필요한 지연/중복 실패. C4 전환 후 실제 원천 연결/복원·single Writer 승인 확인을 조건으로 기존 NAV workflow schedule 3개를 더 이상 사용하지 않고, 기존 C4 dispatcher의 source-only 작업으로 통합하는 안을 우선. 직접 공개 source가 실제 GAS에서 허용되지 않는 경우에만 기존 외부 실행을 source-only artifact/기존 허용된 receipt 전달로 축소하는 별도 승인 후보를 검토. 실패한 GitHub 시간을 넓혀 protected writer를 다시 시작하는 방식은 채택하지 않는다. 실제 workflow state·cron·Writer를 변경하지 않았다.

- `confirmed-c42-public-nav734.gs.txt` 후보는 기존 repo `collect-hanwha-public-nav.mjs`와 `collect-kb-fund-nav.mjs`가 사용한 exact class endpoints(Hanwha primary 008942, FunETF KB KR5223AQ0185)를 기존 source-only GAS 흐름에 연결. 별도 인증 정보/예약/Writer 없음. 정확 이전 KST 공표 기준일만 허용; same-day 단순 quote는 final NAV 근거가 아니므로 다음 관측 가능 시각까지 보류. 공식 KOFIA rendered exact same-day 증빙은 기존 독립 경로 유지. 원천 HTTP refuse/401/403 시 차단, provider 변경·우회 없음. RAW는 원문 JSON, 정확 request URL/클래스/날짜/계약/관측 SHA, 기존 3일 anchor 대사 및 exact parser, 독립 backup 복원. 동일 prior-date 두 펀드 격리 source calls2; 기존 public+private 각각 동일 원천 재조회 구조는 정상 admission 가정 시 4 source invocations, 실제 4회 stale runs는 0이다. 기존 직접 fetch 가능성은 아직 실제 GAS 미검증, 절감 시간 미제시.
- Hanwha 대상 펀드 [신탁계약서 제30조](https://www.hanwhafund.co.kr/webapp/upload/fund/J260410838%EC%8B%A0%ED%83%81%EA%B3%84%EC%95%BD%EC%84%9C-%ED%95%9C%ED%99%94%20LIFEPLUS%20%EC%A0%81%EA%B2%A9TDF%202045%20%EC%A6%9D%EA%B6%8C%20%ED%88%AC%EC%9E%90%EC%8B%A0%ED%83%81%28%EC%A3%BC%EC%8B%9D%ED%98%BC%ED%95%A9-%EC%9E%AC%EA%B0%84%EC%A0%91%ED%98%95%29-008930-20260401.pdf#page=14) 공개 원문상 당일 공고 기준가격과 전일 재무상태를 구분한다. 공식적으로 공고된 기준일과 내부 평가일/관측 시각을 혼동 금지. 이것이 direct API의 same-day final flag/정확 공표 시각 확인을 대체하지 않는다. KOFIA 공식 지원 OpenAPI same-day final feed는 공개 문서 검색으로 확인되지 않았음. [펀드상품기본정보 API](https://www.data.go.kr/data/15094792/openapi.do)는 상품 기본 정보이며 당일 NAV 공표 feed로 간주하지 않음.
- 116/116 전체 격리·혼합 시험. 이전 4070320 CI3/3. 직접 출처 채널은 정확 계약/plan/source permit에 명시, 같은 source/date라도 승인된 endpoint/earliest 범위 변경 시 불일치 증빙 재사용 금지. 실제 source endpoint GAS access, published same-day proof supply, 공식 공표일 resolver/2027 FX contract, native input-only route·seed/shadow materialization·실 운영 route/예약·PC/Android/배당/누적·원복 및 실제 무인 실행은 여전히 미검증. 기존 C15, 원본, 예약, 보안의 실제 변경 없음.

