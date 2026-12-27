# #734 — maintenance renewal lightweight candidate (not installed)

**Approved scope:** isolated candidate + CI only. No deployment, merge, runtime
installation, schedule/trigger modification, financial write, Writer execution,
permission change or actual source request.

## Measured problem / exact baseline

Read-only Apps Script execution inventory, 2026-12-25 23:44:26 through
2026-12-26 23:44:26 KST, 319 time-based executions: 167.15 displayed elapsed
minutes; ownerRefreshSingleWriterClock734 288 invocations / 132.85 minutes
(79.5%); other 31 invocations / 34.30 minutes. The one UI status UNKNOWN had
a confirmed renewal log. This is **elapsed time, not verified quota debit**.
[Official Apps Script limits](https://developers.google.com/apps-script/guides/services/quotas)
document consumer 90 min/day versus Workspace 6 hrs/day; account-specific
metering and effective quota are unverified. Do not infer an actual quota
failure or promise that the candidate will bring it under a limit.

The owner-side renewal source was read from the existing GAS editor without
changes: OwnerWriterRenewal734.gs, LF-normalized 6674 UTF-16 code units,
FNV32 9a9f00df, preserved here as a test-only baseline. Existing Code.gs
not modified. The baseline performs archive/readiness and full source/snapshot
inspection before its not-due check on every five-minute tick.

## Candidate behavior

- Keep trigger identity, owner inventory, actual control record/digest,
  direct external lock/fence, exclusion and pre-expiry checks on every tick.
- Full renewal/verification still uses the same existing implementation.
  No change to 45-minute lease target, 26-minute renewal threshold,
  owner-reviewed readiness/backup/approved publication, trigger IDs, or
  finance gates. In the 21:55–01:05 KST guard window all ticks stay full
  (also preserve the exact production continuity reducer). Manual calls
  stay full.
- A lightweight tick only **defers a maintenance full check**: prior full
  verification <=12 minutes old, ALL lease/fence/exclusion expiries >31
  minutes away, exact config, inventory, trigger UID, control reference,
  backup folder, last full receipt and unchanged financial head/pending
  under the original port lock. No cross-run provider content cache. The
  optimization marker contains hashes/identity only and is not a permit,
  an authority, or consumption/publication proof. Never renew, advance
  continuity, or replace the last verified receipt on a light tick;
  emit NOT_DUE_LIGHTWEIGHT with fullVerificationPerformed=false.
- A full attempt invalidates the old scheduling hint before expensive
  checks. Failed/missing/malformed hints, read failures, pointer/receipt/
  configuration drift or pending source return to the original full path.
  A full not-due receipt is now written only under owner and authority
  locks after head/pending/control recheck, with exact readback. A stale
  receipt cannot claim verified success. Optional marker failure does not
  transform full renewal into failure or mint proof.
- No new authority from skip: scheduled financial paths MUST still perform
  their own verified fences and actual proof readback. A lightweight
  outcome is not a fresh all-dependency health attestation and must not be
  used as a continuity witness.

## Isolated results

23 focused tests against exact operating baseline and candidate, using
actual repository canonical/exclusion and continuity reducer; all passes.
Synthetic 288-tick day, no drift: full archive/dependency checks 288 → 164;
124 lightweight ticks; full source/snapshot inspect calls 359 → 235;
candidate's direct AppData read count 1728 → 1356. Both retained 288
actual-fence and inventory checks, 71 renewals, equal per-tick lease expiry.
The extra 342 lightweight head reads and 250 marker writes are disclosed;
receipt writes 288 → 164. Counts are simulated call counts, **not measured
GAS duration or actual quota savings**. Source/pending/control drift, malformed
memo, lock removal, invalid event, full failure, near due, manual calls,
and original midnight chain (including renewal across midnight) tested.

## Before separate installation approval

Recheck live baseline fingerprint and all consumer ports. Candidate is not a
production deployment. Verify real marker size and persistence (a separate
maintenance property, no authority), actual no-op outcome reporting and
restore/rollback. Under further approval select only OwnerWriterRenewal734.gs,
leave existing schedules/other files untouched; verify server round trip and
natural renewals, no-write light ticks and full midnight continuity. Measure
actual 24h run durations and account quota diagnostics before reporting
savings/normality. If evidence or a required consumer differs, hold rather
than force a skip. Existing RAW financial backup, NAV/NH and 2027 TWAP
qualification stay separate.

CI: imported from scripts/check-confirmed-joint-close-recovery.mjs.
### 12/27 추가 회귀 검증

백업 폴더가 검사 도중 바뀌면 갱신과 미갱신 영수증 기록을 중단한다.
힌트에는 검증한 정책의 폴더 지문만 사용한다. 수동 전체 검사도 기존 힌트 무효화를 시도한다.
잠금 해제 후 12분을 초과하면 전체 검사를 수행한다. 설정 복구 후 재시도와 즉시 중복 호출에서 갱신은 한 번이다.
운영 미설치 상태이며 속도와 할당량 절감은 운영 실측 전이다.
