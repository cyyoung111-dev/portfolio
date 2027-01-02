# Issue 734: budgeted RAW supplemental backup continuation

Actual 2026-12-23 KST: 22:27:46 verified independent financial archive, 22:32:02 supplemental HELD/UNCLASSIFIED. 22:48:06 read-only diagnosis: gen13/snapshot22, 16 mandatory objects missing0, 22 pending receipts, no continuation checkpoint, 3-receipt bounded sample required 76 reads/60.124 s (cap hit, not evidence of lost original). See #7995017992. User approved bounded code/CI/conditional install 23:08:34 KST.

The existing 22:30 financial backup remains unchanged. The optional supplement now takes its deadline from the beginning of the same real invocation. It independently seals and checkpoints the mandatory graph first, then up to two small groups of two exact pending receipts if remaining time is sufficient. Each completed group is restored/read-back verified and publishes one exact immutable set and predecessor chain. If a group is interrupted, its predecessor checkpoint survives; no retry of an uncertain write or manual execution. The next natural run reuses exact external version witnesses, rotates pending receipts and never suppresses unchecked data. Unprocessed receipts are distinguished from unverified ones; a partial result is never final RAW coverage. Fresh verified control may bind an unchanged source/head and identical roots, receipts, prior checkpoint after a routine renewal, not a changed financial state. Cache is ephemeral, exact ref/SHA guarded; no provider recollection, schedule change, Writer, financial dataset mutation, or deletion. No speed or coverage guarantee until the natural production run confirms it.

Focused existing + new regression suite 36/36 passed. Exact CI and actual mixed operational source/rollback/dependency verification required before selective installation; full PR merge prohibited.

## 2026-12-27 KST · #734 정규 RAW 승계 수정 후보

운영 관측은 22:27:21 시작, +12초 금융 백업 검증, +175초 제어 갱신, +271.46초 RAW 2/27, 이전 승계 0, 재계획 보류다. 원천 누락 지표는 0이다. 전일 포인터, 동일 inventory 여부, 외부 버전별 응답이 없으므로 운영에서 5건이 제외된 직접 원인은 미확정이다.

격리 재현에서는 5건이 공유하는 외부 객체 한 개의 버전만 바꿨다. 기존 일괄 검사는 한 버전 불일치로 해당 그룹 전체를 제외했다. 제어 변경은 늦은 CAS에서 감지돼 남은 58.54초로 최소 90초를 확보하지 못했다. 330초 상한, 재계획 최대 2회, max(90초, 직전 시도 시간 × 1.25 + 35초), 최종 35초 여유를 유지한다. 관측 peak 28.283초에 대한 선택 그룹 기준도 max(90초, peak × 1.5 + 35초)다.

동일 합성 시계의 첫 두 저장 시점을 +145초와 +173.283초로 가정했다. 첫 회차 이후에는 세 번째 CAS 뒤 +260초로 시간을 이동해 재개를 시험했다. 아래 시간은 운영 성능 예측에 사용할 수 없다.

|합성 회차|전체|확정|미확정|이전 재검증 성공|신규|재검증 대기|CAS 성공|다음 동작|
|---|---:|---:|---:|---:|---:|---:|---:|---|
|기존 1|27|2|25|0|2|0|2|최종 CAS 보류|
|수정 1|27|9|18|5|4|0|3|다음 정규 회차|
|2|27|13|14|9|4|0|3|다음 정규 회차|
|3|27|17|10|13|4|0|3|다음 정규 회차|
|4|27|21|6|17|4|0|3|다음 정규 회차|
|5|27|25|2|21|4|0|3|다음 정규 회차|
|6|27|27|0|25|2|0|2|RAW 26 + 결과 전용 1|

첫 회차 양쪽 모두 외부 set 저장 3회. 수정 후 복사 전 재계획 1회, 변경 객체 1개 본문 재검증 및 버전 재조회. 버전 보정은 실행당 최대 8개로 제한한다. 소유권·위치·이름·ID·버전 안정성·내용 SHA를 확인한 객체만 승계한다. 확인이 지연된 항목은 인덱스에 보존하고 확정에서 제외한다. priorAudit의 포인터 유무, INDEX/WITNESSES, 대상 제외, 버전 변경, 메타데이터 거절, 보정 수, 검증·대기를 다음 정규 결과에서 구분한다. 최종 검사 직전 갱신 또는 응답 유실은 여전히 보류 가능하다.

외부 복사는 잠금 밖에서 수행한다. 그룹 진입 및 복사 직전 제어 참조가 바뀌면 검증된 재캡처를 요청한다. 마지막 잠금에서 만료·미결·금융 head·원천·이전 포인터·그래프를 다시 검사한다. OWNER_STAGE_BUSY는 잠금 경합으로 분류하며 후속 실행 회복 여부를 확인한다. 반복 경합, 만료, 실제 데이터 변경은 정상 완료 처리하지 않는다. #1701 제어 분기와 시간당 거래, 연말·연초 정책, 미설치 #1700 TWAP은 변경하지 않는다.

선택 반영 후보는 confirmed-installed-owner-ports의 _makeConfirmedInstalledOwnerPorts_, _confirmedInstalledOwnerGasEnv734_, confirmed-portable-backup의 _runConfirmedPortableEvidenceCycle734_, _runConfirmedPortableEvidenceBudgetedCycle734_, confirmed-regular-operations의 _confirmedBackupEvidenceHeld734_ 변경부다. 승인 전에 운영 원문·호출 의존성 차이와 원복 사본을 확인한다. 유휴 시에만 함께 반영하고 서버 원문을 재조회한다. 실패 시 유휴 확인 후 위 역순으로 원래 선언을 복구하고 지문을 재확인한다. 기존 체크포인트와 외부 증빙은 유지한다. 운영 확인은 다음 자연 실행으로 한정한다.

## 2026-12-27 23:15–23:25 KST: actual prior manifest drift and lost-witness recovery

Authorized production read-only audit (#734 comment 8122422787), no operational installation:
current set 2/27, previous set's five witnesses all applicable to current inventory.
81 distinct previous witness files: 73 exact Drive versions, 8 version mismatches
(4 objects, 4 manifests). All four object bodies SHA matched; four manifest bodies
were not read in this diagnostic. No missing/ambiguous or ownership/identity mismatch.
Head36/source14/snapshot23, pending=false, control verified; diagnostic file deleted
and operating Code.gs SHA-256 unchanged.

The first candidate only permitted object version rebind; a changed member manifest
was rejected even if its original authenticated payload was unchanged. Amend only
the cycle and budgeted cycle:
- Recover the exact member manifest only if its archive.sha, canonical(payload)
  hash, namespace, epoch, readOnly, schema, bounded refs and corresponding witness
  file and receipt identities all agree. Manifest body SHA is not the payload SHA.
  Recheck all metadata after stable-version media read. Neither a new version nor
  the filename alone is proof. Failed/changed bodies remain unverified.
- A previous runtime already dropped witnesses from the live checkpoint. Follow
  authenticated previousSetRef links only for previously seen, still-missing applicable
  receipts, at most four sets and eight groups once per natural invocation; never
  enumerate Drive. Successful witnesses remain bound to exact versions across
  prepublication recapture. Budget holds carry authenticated witness as revalidation
  due, not durable; preserve guard/Writer/CAS and actual currency of source head.
- New synthetic exact distribution 81/73/8 (4 object, 4 manifest) rebinds all 8 and
  preserves all 5 receipts. In a synthetic 2-only current checkpoint with one
  overlapping old receipt, recovery adds 4, verified union 6 (not 7 by assumption),
  subsequent cycles 27/27 (RAW26/outcome-only1). Negative tests: altered manifest
  payload/digest/ref, version race, invalid predecessor, control replan and
  budget defer/resume. These are **not** production success; actual prior/current
  receipt overlap and manifest body equality remain unverified.
- Existing #1701 installation, #1700 not installed, eight operating triggers,
  financial/source/RAW/backup originals and 12/17 historical archive protected.
  New candidate installation only after separate approval; no manual RAW or Writer.

## 2026-12-29 KST — process boundary / object work journal candidate (not installed)

Issue #734 [read-only process review](https://github.com/cyyoung111-dev/portfolio/issues/734#issuecomment-8165073697).
The 620f195 root reserve/phase timing candidate is retained. The unresolved
structural case is interruption before the first root manifest/set pointer:
the next run reopens the same expensive, already byte-verified external objects.
Repeated identical synthetic slow I/O (215 s hard deadline, 45 s per external
object byte-read/create, 3 s for exact version verification) leaves the previous
code path with no new pointer after two identical wakes, despite immutable
objects existing in the external store. This is not measured production timing.

- A work-only journal persists exact external object SHA, ID and version after
  acknowledged byte readback, in groups of two. Existing owner UserLock, exact
  control reference, backup policy SHA/expiry, epoch, and bounded SHA-verified
  property shards (16 × 16 entries, 8,000 ASCII chars per shard) are required.
  No additional financial Writer, provider call, trigger, RAW source write, or
  deletion. These are new **advisory metadata properties**, not final backup.
- On a later capture, only exact currently planned source SHA and exact fresh
  external file/version verification qualify for reuse. Corrupt marker,
  missing/ambiguous file or changed version falls back to exact byte readback.
  Metadata is never interpreted as receipt coverage; existing complete
  manifest/set restore, stable source/head, current control/backup policy,
  inventory/roots and prior pointer CAS still decide durable completion.
  A changed backup policy cannot publish a set opened in the preceding scope.
- Advisory write uncertainty disables advisory writes for that invocation;
  independently restored final sets can still follow their original full CAS.
  This prevents an advisory quota/lock failure from indefinitely blocking an
  otherwise successful backup. Work-in-progress counters are separate from
  inventory/durable/unbacked. Stale entries are advisory and bounded; their
  eviction cannot delete any external object, manifest or final checkpoint.
- Under the same synthetic slow timing after enabling the journal, the root
  independently restores and publishes once at the third capture; 8 objects
  revalidated; one or more interrupted object groups are still uncommitted.
  Version drift, marker digest damage, approval/clock drift, expiry, quota and
  uncertain acknowledgement are separately exercised. Actual operational
  property quota/headroom, latency, policy and simultaneous renewals remain
  unknown. If metadata version listing itself is persistently slow or graph
  capture exceeds its budget, no convergence guarantee can yet be made.
- Read-only scheduled joint inspection now exposes per-date exact-source
  lanes and existing STARTED/PERSISTED/VERIFIED_READBACK journal stage with
  explicit next readback/hold action. Preview calculation and historical
  journal do not imply fresh storage, device or independent backup proof.
  Source collection/early inbox sidecar and ordered financial publication
  logic from 79f1849 are unchanged. No retry limit, admission, policy or
  consumer authorization is widened. Uncertain journal remains read-only.
- Candidate only: no operation installation, policy rebind, full merge,
  deployment, manual financial/RAW execution or financial data change.
  A separate approval must cover exact mixed-source dependency review and
  new advisory property scope; rollback restores changed original functions
  without deleting any existing or newly copied evidence. Inspect property
  quota and actual owner approval expiry before any application.

## 2026-12-29 07시 KST — actual supplemental ROOT_COPY version drift follow-up (not installed)

Existing scheduled execution on 12/28 22:27:21 KST ran 202.56 s.
Independent financial backup VERIFIED at 22:28:06.974 KST (source14,
snapshot23, head36, backupReadback/restoreReadOnly true). The RAW supplement
was separately HELD, stage ROOT_COPY, failureCode CONFIRMED_BACKUP_VERSION_DRIFT.
Actual operations Code.gs server readback SHA-256
5683f638f51ca0665ee88b9662d07bbae3ef2f7565cb8e5711f29ef97aaa7a44 (LF-normalized).
Installed _confirmedInstalledOwnerGasEnv734_ function source matched af4b9e5;
the observed failure code is emitted by its before/after exact Drive-version
comparison around media retrieval. This establishes a version change during
readback, not which external file or actor changed it, nor that the bytes were lost.

- Existing approved private Drive path, strict ownership, exact ID/name,
  parent folder, unshared/untrashed identity and stable pre/post numeric
  version are unchanged. Only the scheduled versioned immutable-object /
  manifest write readback path, with exact expected source SHA / canonical
  manifest payload SHA and exact expected body already available, may
  attempt one additional SAME-ID byte read per entire natural invocation.
  Both old and new bytes must equal the exact expected body. A valid second
  pre/post version must be the same; metadata alone never proves bytes.
  No re-list/create, provider retry or financial/RAW overwrite. A failed or
  uncertain initial Create/POST is not retried.
- Existing invocation deadline reserves max(60 s, first read elapsed × 1.25
  + 35 s) before the recheck, and maintains 35 s guard before each new I/O.
  Sustained drift, changed body, missing/invalid identity or version, and
  budget/limit refusal remain held. Distinct bounded reason codes and
  counters report measured first read/recheck time, attempted/stable/held,
  deferred/limited, with no external ID, object name or data. Next existing
  scheduled capture may revalidate; no additional trigger or manual run.
- Direct mock GAS Drive adapter: actual old path reproduced one media read
  and hold (versions 1→2). New same-ID stable pair 2→2 returns exact bytes,
  media2/metadata4/folder4/lookup1/POST0 for existing object; unchanged version
  still media1. Acknowledged new object POST1, uncertain POST never repeated.
  Persistent 1→2→2→3, invalid version, changed contents or identity, SHA
  mismatch, folder/file sharing, and budget/limit/inside-recheck guard all
  rejected. Exact manifest also validated. Scheduled wrapper tests exercise
  bounded reserve/one recheck/diagnostic and independent final set restore
  versus no pointer on hold. This is synthetic, not measured production latency.
- The separate af4b9e5 work journal remains advisory only. No existing
  collection, NAV route, financial Writer, approval, manifest format, policy,
  external evidence or trigger is changed. Consumer checksum does not use
  these changed functions; actual installed mixed-source verification and
  separate approval still needed before any selective installation.
