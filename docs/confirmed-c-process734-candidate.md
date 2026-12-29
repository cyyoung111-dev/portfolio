# #734 C-form process redesign candidate (not installed)

This candidate is a read-only, isolated orchestration contract. It is **not** a new GAS deployment, live admission, financial publisher, scheduler, or replacement continuity proof. Existing #1684 and #1701 production surfaces are unchanged by these additions. It is intentionally excluded from the installation package; no public RPC, real trigger, Drive or Sheets calls are included. All fixture records are synthetic.

## Root of the problem

The old control heartbeat checks every five minutes; a 45-minute lease with a 26-minute refresh threshold creates renewed fence/exclusion and dependent approval graph records even when owner approval and finance data are unchanged. Backup captures the current schedule/root/control and therefore may replan after a purely temporal change. The ordinary joint finalization additionally requires a verified closeout capture after 22:00 KST and a continuity chain through midnight. These are distinct from an exact-source evaluation.

## Candidate separation

* Queue: exact date/provider/plan identity, local due state, bounded two-job ordering, 20/30/60 minute not-published backoff, 60 minute temporary and 120 minute rate-limit backoff; 401/403 held. A claim suppresses recollection until independent receipt readback. A retained receipt with a new source generation is replayed, not recollected. The pure transitions are intended to be persisted by an independently verified compare-and-swap adapter, not by concurrent caller writes.
* Durable reviewed policy and live execution admission: one immutable policy body read per evaluation, exact ref/version pin checks within that execution, current owner expiry cap, route/UID, external exclusion/fence, source/head/pending checks, repeated precommit checks. A positive shadow outcome is **never** financial-write authorization. The production adapter must prove external exclusion, actual lock ownership, exact policy receipt and source replay; a hash or local flag alone is insufficient.
* Evaluation: actual existing six-component manifest, work key and financial calculator; exact independently replayed source evidence per reviewed date/provider/plan and non-future observation/replay time, mandatory domestic/FX/NAV coverage and US coverage when actual inputs require it. Existing snapshot readback can prevent duplicate calculation only with verified rows/hash/source/work key/receipt. Early source-confirmed preview, independent readback, and EOD archive restoration remain separate statuses. Existing midnight proof is not replaced.
* RAW: immutable store scope/object SHA, target watermark and sealed inventory digest, version/readback validation, independent object reuse; unresolved version/readback requires verification. Later objects belong to a future watermark. This is a planner/receipt validator, not a copy writer or replacement restore routine. Never promote object coverage to backup completion without the real independent restore+graph check.

## Required before any live selection
1. Bind actual schedule/route/UID, policy and publication consumer SHA by reviewed new approval instead of simulating route or weakening existing checks. Supply durable policy and legacy exclusion proof with an approved expiry; no implicit extension.
2. Establish equivalent midnight/late-edit/financial receipt recovery: immutable daily inputs, real provider date and journal coverage, independently restored archive, source/legacy exclusion continuity. Keep existing rolling renewal and EOD rule until the replacement is proven.
3. Implement and test real owner/ScriptLock transaction, exact pointer CAS and pending journal recovery through existing authority; no shadow output authorizes a write. Verify whether the actual approval and existing read-only APIs can be split from the short lease without losing access controls. A failure here means C must not replace B/current operations.
4. Run isolated differential comparison with existing archive/valuation paths, measure provider/Drive/property calls and runtime including producer/consumer overhead, prove missed-trigger recovery, date/calendar and policy expiry, and maintain a reviewed, reversible single-writer transition. No new trigger or installation without distinct approval.

The added tests execute the existing financial calculator and manifest with synthetic holdings; source and authority proof adapters are fixtures. They do not establish real provider availability, end-of-day continuity, live archive restore, real GAS execution or production runtime savings.

## 2nd-stage read-only bridge candidate

`confirmed-c-process734-shadow-bridge.gs.txt` connects actual existing owner-
control reader, trigger binding, fresh source lock observation, immutable input
authority and confirmed snapshot receipt lookup. Within one invocation, the
verified input/snapshot are captured under the actual authority lock and later
uses recheck the head and pending pointer under that lock without re-reading the
same immutable media. Only a current journal receipt with exact batch digest
and source is reusable; a historical receipt is not current proof.

The comparator validates the existing rolling control. A separate
`DURABLE_SHADOW_ONLY` fixture namespace tests a new exact-duration reviewed
policy/fence/exclusion proof independently of the rolling control pointer.
This namespace is **synthetic only**; no real owner approval or trigger
transition has been issued. Real existing trigger identity, fresh lock proof,
manifest and receipt checks still run. It deliberately never reports EOD proof
in durable mode: existing midnight witness is tied to the old control and
cannot authorize a new proof scheme.

For the existing comparator, the real portable financial backup reader and
existing midnight reducer/readback prove an exact EOD shadow result only when
the matching archive/head/source/rows and original 22:00+ cutoff are verified.
RAW shadow coverage independently invokes the actual portable evidence-set
restore and checks the sealed watermark is included in the restored member
manifests; an absent member, corrupt bytes, changed source/receipt graph or
incomplete object proof cannot become a completed backup. Neither restore
shadow authorizes real data or checkpoint writes.

The bridge's current source-evidence and new durable approval providers remain
fixture-bound. It is not an installable adapter: real provider/receipt replay
projection, exact approved policy and trigger route migration, atomic write
admission and durable-mode EOD/legacy exclusion equivalence must still be
proved. No operating or financial-write entrypoint is added.

## 3rd-stage exact-source early evaluation preview

`confirmed-c-process734-early-preview.gs.txt` explicitly distinguishes an
unpublished next input from a current committed evaluation. It projects the
existing reviewed rolling domestic reader and existing retained FX reader;
both retain their original approval, RAW, date, replay and pointer checks.
The candidate is excluded from the installation allowlist and cannot publish.

* Source-only KRX/NAV extracts must match the reviewed date, provider, plan,
  raw, replay and row digests. Append exact rows only; an existing row conflict,
  unresolved replay or partial domestic population holds. Prior US source
  requires separate exact reviewed date/evidence and each actually held US
  code must have an exact official row for that market date, not an older
  carry. FX must have the original exact retained receipt, policy, raw proof,
  and preserve all historical rows. Origin transition stays on its original
  separate review path.
* Only the existing FX reader's explicit missing-closeout ledger/fund/reference
  statuses are irrelevant to a **preview**. FX failure or changed closeout
  baseline holds. Ledger/fund/reference bytes stay those of the independently
  captured immutable master, not proof of daily completeness. A later snapshot
  or newer source baseline requires historical review, not a one-date shortcut.
* Build a new candidate manifest through the original
  _prepareConfirmedSourcePublication_ and existing calculator. The output is
  SOURCE_CONFIRMED_UNPUBLISHED_PREVIEW, with a separate shadow key, candidate
  generation and rows digest; it is never a saved job/receipt, final snapshot,
  financial publication or EOD seal. If no source bytes change, the next
  action is current exact readback or calculation, not a false complete.
* Recheck the existing policy, provider receipt/replay refs and FX pin before
  and after calculation; no extra provider collection. Existing authority
  and head/pending checks still apply. No operational source reader or policy
  verification is edited.

Tests include the real KMB dated envelope, BIFF8 workbook decoder, approved
rolling KMB policy and original RAW pin through the actual retained FX reader;
no nightly archive is needed for the read-only preview. The combined domestic
extract inputs in these tests are synthetic verified-reader projections; the
existing domestic reader's original integration tests still run unchanged.
Actual live provider/US proof adapters, durable-policy equivalent midnight
proof, atomic publication permission, trigger migration and measured runtime
remain unverified. The early preview is not an expedited publication permit.

## 4th-stage resumable dispatch and existing display materialization

`confirmed-c-process734-dispatch-display.gs.txt` adds an isolated CAS queue
adapter around the existing C job state core. Only a sealed reviewed set of
job identities may be persisted; a lost queue write acknowledgment is
accepted only after exact readback. Claim persisted before any provider work,
no network within queue lock, uncertain source reply held until independent
receipt lookup, proof-of-absence bounded retry, 403 hold, 429 delay, per-lane
cooldown and budget limit. No-work/closed/future states return a due hint
without policy or provider calls; missing or expired claims cannot silently
be cloned into new jobs. A stale input generation replays retained evidence
without another provider request. Synthetic queue only; actual source/receipt
adapters and CAS storage adapter remain to be verified before live migration.

The queue's reviewed exact target keys generate an advisory preview-ready
fingerprint. The combined shadow cycle waits for exact replay of required
sources, computes an unpublished preview, proposes the existing display-copy
shape and reuses an unchanged materialized preview only as historical display
with freshlyVerified=false (current input/head/policy hint fixed). Never
publishes financial state. Existing independently stored RAW/restore scheme is
unchanged; no alternative RAW database is introduced.

The proposed overlay uses the existing PROVISIONAL_DISPLAY_ONLY734 contract,
with optional exact-source stage, fingerprint and market dates. The candidate
web adapter accepts only a valid exact-stage shape and clearly labels it
"원천 확인 · 일마감 대기"; legacy mixed provisional label remains unchanged,
and position list/graphs continue to indicate stored final-date values.
The C display proposal is not a deployed owner display-copy writer and is
never used to overwrite final valuation history. The actual live bridge,
durable policy/EOD proof, source-only route migration and secure atomic
publication remain the next system gates. No production trigger or policy
changed. Physical device/full browser execution not counted as tested.

## 5th-stage compact date checkpoint (isolated)

The GAS limit is 9 KB per property, 500 KB per property store
(https://developers.google.com/apps-script/guides/services/quotas).
A global queue of 30+ jobs is not a valid single property. The new
`confirmed-c-process734-compact-queue.gs.txt` encodes one reviewed target
date, at most five lanes, in one canonical sealed value (8,192-byte guard).
No extra mutable index: a missing/corrupt checkpoint stops dispatch rather
than creating an empty queue. Explicit seed/import is restricted to the
isolated adapter. Existing immutable job definitions are supplied
separately and pinned including notBefore/expiresAt; they are not copied
into every checkpoint. The same exact replay-source digest is stored once
within the date shard. All raw/receipt/replay hashes and distinct old
generations are preserved; no RAW bytes, financial rows or credentials
are replicated. Dispatch's original CAS under the same lock and exact
readback is reused, including failed/lost acknowledgement, process restart,
in-flight claim and independent receipt recovery.

Synthetic 70-date, 350 fully-replayed jobs, identical input generation
per shard: full-state per-date representation 302,820 bytes; compact
163,380 bytes (-46.0%), max date 2,334 bytes, plus 4,550 bytes keys.
These are measured serialized fixture sizes, not existing live store
occupancy or API savings. Mixed generations are separately round-tripped.
No production store scan/creation or changes to existing RAW.
Before installation: establish real store headroom and exact-key
adapter; use one reviewed source job identity across dates, especially
US prior-date reuse (no duplicate pending claims for one shared source).
The current date-scoped adapter does not choose dates globally or perform
authoritative cross-date receipt reconciliation. The real scheduler,
existing receipt binding, actual source adapter, atomic financial
admission, independent final audit and installation approval are still
required. No attempt to install the shadow adapter as a live service.

## 6th-stage existing domestic source receipt bridge (isolated)

`confirmed-c-process734-existing-receipt.gs.txt` opens only the original,
active reviewed rolling domestic plan using the actual original
`_readActiveRollingDomesticPlan734_`, then builds the exact original
CLOSE or NAV spec, including the position-code population and reviewed
session/contract for KRX. The stable source ID is the original
`hash(canonical(spec))`, not the C queue's plan-bound ID. Receipt/replay
and original immutable date extract are verified using the original
read-only record/issuer/reader, including provider/class, exact date,
coverage, current source generation, original plan, activation and expiry.
Immutable media in the same probe is reused; pointer drift and the
minimum active approval expiry are rechecked before adoption.

A positive exact replay can be adopted by the existing compact dispatch
without a new provider request, replay request, raw/receipt creation or
provider-attempt increment. An old plan or source, negative receipt
(including denied access), missing replay, mismatch or uncertainty is
held with a bounded retry; the bridge never authorizes a collection from
a missing pointer. In an isolated end-to-end test the real original reader
and receipt are connected to the C compact checkpoint and dispatch:
one probe/adoption, zero provider/Writer calls; restart exits idle with no
new policy read. Tests exercise actual original reader functions against
synthetic immutable objects, not production credentials/RAW bytes.

This is deliberately a read-only adoption bridge for NH regular domestic
close and both NAV providers. Existing alternative KRX official proof,
US and FX, actual retained source replay across policy generations,
negative receipt scheduling under the original reviewed routes, globally
shared source identity claims, durable owner approval and final archive
still require separate integration. Do not replace existing collection
provider or Writer with shadow code. No production install or schedule
change.

## 7th-stage exact KMB FX adoption and US source gap audit (isolated)

`confirmed-c-process734-fx-us.gs.txt` connects the existing exact date
`joint_auto_kmb_<date>` pointer and independently pinned KMB RAW to the
same C compact dispatch. The real `_readJointScheduledArtifacts734_`
validates the immutable envelope, reviewed original KMB policy/calendar,
BIFF8/dated table, hash and standalone RAW pin against the captured
financial source. An explicit FX-only projection deliberately does not
read the unrelated closeout key or backup; it **does not report actual
closeout status**. The real end-of-day reader stays unchanged. Raw
media is read once within the probe (immutable in-probe cache), proof
is exact-date and appended/unchanged only, and all observed mutable
pins are checked again. Old approval/source, origin transitions, 2027
TWAP, absent/malformed/carry evidence hold without collecting or
modifying an existing original. The KMB raw receipt is the existing
rawRef; the C replay hash is a deterministic read-only replay witness,
not a newly stored market-source-replay receipt. The queue can adopt
it and idle after restart with no new provider/Writer call. Domestic
bridge additionally freezes the captured source baseline.

Source audit found that the current independent scheduled collection
and original immutable extract reader are limited to domestic CLOSE and
NAV; the existing domestic delta explicitly rejects advancing
marketDates.US (FOREIGN_COVERAGE_REQUIRES_SEPARATE_SOURCE). Legacy
`src/gas/apps_script.gs` has NH/Yahoo regular-close and exchange-calendar
logic but uses the legacy writer path, not the independently approved
RAW receipt/replay path. US exact source-day rows in the committed
component are **not proof of an original provider observation**.
The new US audit distinguishes stored-day mismatch and missing exact
rows from original proof still required; it does not mark US covered,
authorize collection, or use a carry. The diagnostic traded code set
includes historical buys up to valuation date, not necessarily holdings;
real calculator still verifies actual required holdings. No live data
or credentials were read. A new approved source-only US port must reuse
the existing provider/calendar source, capture exact-date RAW and
verified readback, and admit an independent US component update through
the existing source authority. Source receipt may be shared across
Korean valuation dates; do not re-fetch it per date. Existing US gaps
are explicit blockers to replacing the current automation, not a reason
to weaken financial validation or use a legacy Writer.

The optional invocation-local immutable-media cache allows both the C
FX queue probe and original preview reader to consume the same verified
blob in one tick (3 underlying original raw envelope reads → 1 in the
isolated combined test); exact live pointer and independent validation
checks still execute. It is not a time-based or cross-tick cache. No
production call-count savings are asserted.

A candidate-only US NH RAW parser now also binds the legacy
`/gbstock/quote/v1/period` request (unadjusted regular-session flags,
exact end date), approved ticker mapping, USD, separately reviewed
session-close boundary and contract SHA; verifies the supplied original
response bytes' SHA and exact Output_0 identity / Output_1 trade date /
positive close price. Missing exact day, ambiguous duplicate, 401/403,
429, bad hash and wrong request stay held. No API request or raw
storage was performed. Actual independent US calendar/endpoint contract,
source-only transport and immutable receipt/pin, source-change impact
and live approval still need connection; parser output is not an
existing raw proof or permission to advance US market date.

## 8th-stage US source-only library, immutable RAW and independent restore

The existing shared NH regular owner library was structurally restricted
to the domestic currentDaily endpoint. The repository candidate adds a
typed `nhUsDailyClose734` capability to the **same** regular owner lease,
token, rate and cooldown mechanism. It is disabled unless an explicit
reviewed US endpoint scope with matching consumer, contract, approval
and expiry is present in the private library configuration. The caller
must supply the exact reviewed NY session and symbol binding. Strict
legacy period request flags/identity; no arbitrary URL, reader access,
bearer export or direct fallback credentials. Existing domestic and
indicative reader routes are retained unchanged. Library is not installed.

`confirmed-c-process734-us-source.gs.txt` is an isolated owner-side
source-only adapter, not part of the live installation package.
It uses the typed capability and actual US exact RAW parser. A single
stable original source ID (USD ticker + US session date) is used even
across Korean valuation days and revised plan. Claim under the existing
owner-lock interface; provider outside that lock, within original
library lease. Exact immutable capture address persisted before
creation; lost create acknowledgement recovered by independent original
readback. Missing uncertain object is HELD, not blindly recollected.
Explicit access denial latches the US endpoint across ticker/plan
instead of attempting another symbol; 429 is held for two hours across
the endpoint, known unpublished or temporary error has bounded retry.
Original evidence from a changed financial source/plan is identified
as requiring source replay, never granted financial publication.

The source object is a new typed standalone
`us-nh-close-source-734` in the **existing private AppData and independent
evidence backup scheme**, with one raw base64 body, exact observation,
request/session/contract, original source/plan SHA and replay proof.
No independent storage service or duplicate RAW database. The candidate
backup allowlist/binding/body validation accepts the new exact type
without pretending it is domestic CLOSE or NAV; existing external
planner/serializer/read-only restore were used against synthetic
storage, after removing its original. All previous evidence kinds
unchanged. The US receipt extension to the backup and NH library must
be separately approved before operating installation. An actual approved
US calendar/contract/owner plan and its checked live source/activation,
whole-US population coverage/financial component and impact transition,
real trigger/approval policy and actual independent RAW/restore still
require validation. No provider, Writer, live RAW, approval or trigger
was altered by this candidate.

## 9th-stage US held population, exact source group and evaluation preview

The existing calculator gets a read-only holdings-only mode using the
same validated ledger rows and `_buildHoldingsByRequestedDate` reducer,
not a duplicate trade model or full price calculation. It uses Korean
valuation date for holdings (including new buys that day and excluding
fully sold positions); captured ledger date is explicit and does not
certify final end-of-day completeness.

The existing US source store exposes a read-only batch of the exact
original, independently pinned receipts. It replays original bytes
against the current reviewed spec and source, preserving the original
plan/source and binding the current source in a separate witness.
No provider fetch or source write. Complete exact population is
mandatory; a missing spec/receipt, wrong date/symbol, changed pin,
conflicting legacy row, unreviewed later US price or origin drift
holds. No silently overwritten source row or old US carry is accepted.
The US group bridge supplies a deterministic in-memory group witness
to the existing C queue, not a new backed-up raw or group receipt.
The original receipts remain the authorities. The same exact proof is
shared with the current invocation's preview while pins are unchanged.
Domestic/NAV/FX held paths do not read US RAW merely to calculate an
incomplete preview.

One important root issue: the US exchange date is not the Korean
availability date. For newly proposed US rows use an additive explicit
`NH_US_CLOSE734` source tag and actual reviewed session-close KST
timestamp. The existing calculator checks the tag, USD market, next
KST date, duplicate/colliding rows and filters it when calculating a
prior KST day. Existing legacy price rows and their selection are not
rewritten. The new preview binds each actually held position's price
and evaluation amount to its exact source and exact FX arithmetic.
A synthetic US 12/28 16:00 NY close at 12/29 06:00 KST yields the 12/29
value, while recomputing 12/28 still yields the preceding known price.
A newly read current exact row matching an existing legacy NH_CLOSE can
be verified without editing that historical row; any historical legacy
lookahead remains outside this additive candidate and needs separate
review before real financial migration.

Actual original calculator + original US source adapter + synthetic
other-source proof projections exercised the complete unpublished
preview, including US held amount, source generation, old source
unchanged, partial-proof hold, shifted previous day, pointer drift and
shared in-tick original read. The new tag/future historical behavior is
a calculator candidate change, not an installed calculator or published
financial source. The actual source/authority approval, deployment version
and consumers (including source/price read/display), historical-impact
admission, full end-of-day independent boundary, automatic scheduler
migration and production readback remain required. No financial Writer
or live records are changed by this work.

Independent calculator regression caught an attempted direct modification
of the checksum-pinned legacy _historySourceRows body. That approach was
replaced with a per-date read-only eligibility projection at its wrapper:
the pinned reducer and complete legacy calculation bodies remain exact.
Only newly tagged US rows not yet known on that KST date are excluded;
unaltered original index is reused when no such row exists. Existing
calculator parity tests were rerun after this correction.

## 10th-stage existing Writer/versioned evaluation and exact recoveries

`confirmed-c-process734-finalization.gs.txt` is an explicitly isolated
rehearsal using the original input authority, original reviewed source
publisher, original joint outcome state machine, original snapshot writer
and original calculation coordinator. The candidate preview grants **no
authority**. A separate synthetic immutable approval models an explicitly
reviewed VERSIONED_EVALUATION_NOT_EOD scope, exact original source/head,
candidate source, exact preview/data/evidence and ordered batch and
canonical stored-row digests, receipt and expiry. The trusted owner seam
must supply its independently verified linked publication record; a
matching current manifest alone cannot infer a financial receipt.
No production approval or policy is issued.

Actual source publisher still runs the real pinned calculator and its
existing two reviewed-publication reads. A narrow isolated opt-in
validated-calculation callback permits an additional exact ordered and
canonical row check / invocation-local result reuse only after the
source publisher returns verified readback. Existing coordinator
captures the current source and expected checkpoint, verifies actual
receipt and writes once. Reuse when the exact manifest/date/version
matches, otherwise recompute; never reuse across ticks. Source commit
can finish before evaluation; the original joint journal persists its
stage and next tick resumes only the unfinished valuation after current
approval. Completed prior receipts become historical on a newer source
rather than falsely satisfying current evaluation.

Key root-cause fix in the supplemental isolated recovery adapter over the original input authority's locked verified reads:
if a source or snapshot write has a lost acknowledgement after the head
was committed, independently hash/read the precise already-linked
input/snapshot and pending marker under the same authority lock.
Only an exact, separately approved recovery clears the committed marker
without a new object or a second head publication. If create succeeded
but the head was not yet committed, verify the original immutable
object by exact pending name/hash, old head/source, candidate source,
for snapshots exact one-date journal and unchanged other-date rows;
then authorized recovery reconnects that precise object once and reads
back. Missing/ambiguous object, expired approval, changed head/source,
or mismatched receipt remains held, not guessed or recreated. Real
exclusive owner fence/linked approval must be provided before live use.
No original journal reset, no second Writer, no external operation.

The rehearsal uses actual existing source and snapshot persistence on
synthetic immutable storage, shows two intended head updates (source
then snapshot), exact preserved old date rows and current receipt,
one publisher verification calculation reused by the coordinator in
the same invocation (no additional coordinator calculation); next
invocation without cache computes only once. Simulated lost source and
snapshot head/create acknowledgements converge with no duplicate
original creation, actual independent portable financial backup restore
matches. The input and snapshot generation, source digest, receipt
and original verified rows remain distinct from the EOD archive.
The EOD independent closeout/continuity and final approval are **not**
inferred from successful versioned save. Existing EOD and live
financial writer policy remain unchanged; actual C owner activation,
source-only approval, linked publication and schedule/lease transition,
the existing independent boundary/readback and live operational
verification are still necessary and no installation is authorized.

Independent archive-compatibility tests rejected a direct edit of the
checksum-pinned original input authority. The direct edit was removed
byte-for-byte and the recovery is instead an excluded C adapter over
its original locked reads. Legacy archive fingerprints remain exact;
no change to the original authority module or historical readback gate.

## 11th-stage schedule migration and shared budget
The isolated migration preflight calls the actual existing 8-regular-clock
inventory checker, then requires the separate owner renewal registry/UID.
It retains the *same* hourly dispatcher UID, independent backup UID, and
control renewal UID. Six overlapping regular clocks are proposed for retirement,
not removed. The planned 8+1 -> 2+1 change does not claim the 5-minute control
clock can be removed. It records exact old/new inventory/config digests and
original schedule definitions. A deleted GAS trigger cannot be recreated with
its old UID; rollback means pause the writer, create only missing old schedule
definitions, read back their new UIDs and rebind reviewed policy/control before
resuming. Never pretend to restore its prior UID or reuse expired approvals.

Important integration gate: original _ownerCheckScheduleInventory1680_ accepts
only seven/eight regular schedules; actual renewal baseline additionally hashes
the complete inventory and schedule plan. Current owner activation readiness
also binds all original routes. Therefore deleting six triggers first would
disable the old authority. The isolated new gate requires exact new registry
and actual event identity using _confirmExistingSnapshotTrigger_, separate
reviewed activation and exact schedule, owner-control, readiness, renewal,
source-consumer and closeout bindings. None are issued here. The hourly typed
existing source route has special exact retry-target/early-close/inbox limits;
do not spoof the deleted 19:00/08:45 UIDs. The actual adapter for each reviewed
source lane (including any new US collection) and the replacement renewal
inventory gate still need to be connected and approved before real migration.

A common isolated dispatcher checks bounded local due hints (max70 target dates)
and the local authoritative pending pointer; only one due shard per wake,
priority by next due then exact date, max two source actions via the existing
queue contract. When pending is known or unknown, or work is due, validate
the actual current approval/exclusion and authority before invoking recovery
or queue. Actual pending takes precedence, no source collection in that tick.
A genuinely idle tick checks the unchanged registry and actual trigger event
but does not load the financial object or policy graph. In a 12-idle-wake
synthetic trial: 12 trigger-list calls, zero financial authority reads, zero
policy/exclusion reads, zero source or recovery actions. This is *not* an
operating measurement or a guarantee that idle work never arrives. Production
must read the authoritative local pending pointer and use the persisted due
state from the reviewed date shards, not an arbitrary/stale cache; index
repair and actual dispatch adapters still need integration. The existing queue
must return its persisted next-due state; future scheduling must not reuse
stale hints and starve another date. No EOD or operational status inferred.

The follow-up integration exposes a read-only `scheduleHint` directly on
the actual existing C queue. The date registry adapter reads the approved
date set and each persisted queue under its existing lock, checks the local
source/pending pointer before/after, and passes the bound consumer/route/UID
into the original queue admission. The actual existing two-lane queue
collects twice, replays twice, then has no due hint; no separate sticky date
hint survives to monopolize the dispatcher. The production local pointer
adapter and one bulk property snapshot remain prerequisites, not simulated
live quota measurements. Completed source readiness must wake the separate
versioned evaluation lane before the independent EOD seal; the source
dispatcher alone is not an automatic financial close.

## 12th-stage transition boundary: versioned evaluation, old-control final seal, approved successor
The unified schedule now recognizes a separate due versioned-evaluation
lane (one Writer rehearsal per wake, not fan-out); pending recovery remains
first. The test invokes the actual stage-10 Writer rather than counting a
simulated result, and independently restores the stored financial archive.
The due evaluation hint itself does not confer permission; the original
stage-10 reviewed exact input/output approval, current fence and linked
receipt are still required. The live local evaluation-index adapter,
automatic rescheduling following exact completed source replay, and actual
new reviewed publication authority are not installed.

The C read-only seal comparator runs the original portable archive restore
and the actual _advanceJointCloseoutContinuity734_ /
_readJointCloseoutContinuity734_ on the exact saved version. It verifies
the existing independent archive ref, source/input/head, exact saved
evaluation work key, journal batch/row hashes, snapshot digest, original
continuous lease past midnight, current nonexpired exclusive control, and
mutable head/approval/closeout pin after restore. A key bug found during
rehearsal: the original work key has prefix job-, and the durable storage
head is an object pointer, not the Writer snapshot digest/generation.
Use actual restored snapshot digest/generation, not nonexistent head fields.
The positive test verifies the original continuous-control regime only;
durable C mode cannot borrow that proof. No production EOD or real backup
is written. Changed source/approval or a gap in the existing lease holds.

Approval succession uses the actual existing rolling queue and its original
provider/calendar/plan verification instead of issuing or extending an
approval. Explicit read-only date preflight reports missing, expired,
closed, current/future reviewed window or provider/plan unverified. Reuses
each validated policy window once per invocation. Existing approved
windows may auto-select by time; 2027 TWAP must remain unverified until an
actual separately reviewed supplier/method/calendar. This is not a new
approved window and cannot rebind new consumer SHA by itself. Existing
policy validator fixes the route set to the original morning + hourly
names; narrowing actual triggers alone is unsafe because provider jobs
still bind their original approved handler.

### Production cutover gate (do not skip)
Static inspection of the actual entry confirms the 6 clock removals affect
more than finance-object reads. A single C dispatcher must retain these
existing functional responsibilities:
- 08:45: NAV original receipt/replay + morning KMB + joint publication.
- 19:00: domestic CLOSE fallback and source-linked evaluation/display.
- 20:30: existing watchdog/repair status and authorized recovery.
- 22:10: exact-date KMB / source recovery, including prior pending impact.
- 23:10 and 00:30: historical exact-target recovery and retained archive.
- hourly retained: transaction impact recalculation, independent NAV inbox,
  early CLOSE and FX, NH token maintenance, display copy, plan succession,
  joint pending recovery, Seibro dividend (5th/10th 10–16).
- independent 22:30: financial archive + RAW external backup and read-only
  restore/resume. Retain the existing UID; do not combine with Writer.
- existing five-minute control: actual lease coverage and inventory binding,
  retained until a separately proven equivalent continuous authority.

Actual sources remain in existing modules/allowlisted production; the C
rehearsal modules are excluded from GAS installation. A direct replacement
today would drop owner runtime adapters, not simply optimize them. Before
a single transactional cutover: (1) connect real reviewed source route
and current local pending/due state; (2) verify all original recurring
responsibilities, source policy/consumer and renewal inventory with exact
new registry while the old operation remains active; (3) bind versioned
publication + original archive/seal without duplicating financial writes;
(4) check 2027 reviewed policy/provider availability; (5) compare actual
server code/UIDs, obtain exact scope approval, save immutable rollback
code/config, pause old Writer, verify no pending work, replace routing
and only then retire duplicate triggers under the new authorization.
On failure no dual writers; restore prior code/registry (fresh UIDs for
deleted clock recreation) and independently rebind before resuming.
Actual original GAS, approval, reservation and data remain unchanged.

## 13th-stage actual server preflight (2026-12-29 17:26–17:33 KST)
Real GAS editor and natural execution history inspected without edits:
17:24:45 control confirmed, source15, regular8, trigger verified.
17:02:11 hourly summary on 12/28 pending evaluation: close/Hanwha
SOURCE_OR_PLAN_REPLAY_REQUIRED; KB SOURCE_RECEIPT_MISSING; FX no retained
receipt and KMB 12/25 provider carry calendar conflict; no reviewed
hourly NAV job. 16:59:08 run 183.774s. Actual 9 trigger entries including
separate renewal. This is the current operational defect, not a C result.

Actual Code.gs copy measured 1,144,263 UTF-8 bytes, CRLF browser clipboard
SHA256 0adf14d31df9e0e9b543f24fe64a9aedd7fbb2223eb19f5ee4610908b2ef2bf0.
C dispatcher and isolated publisher callback absent. Exact function-level
CRLF comparison against d5da8653: 11 of 13 selected unique functions
match, including original active consumer digest function, owner renewal/
plan maintenance, scheduler inventory, source collector, joint executor,
continuity reader, calculator factory and installed port. Two differ:
_confirmedInstalledTrigger_ (server b18c331e... vs candidate 4b997148...)
and _publishConfirmedReviewedInputs_ (server a6a8c09f... vs candidate
f8e5107b...). The latter deliberately changed in stage10 and is part of
_rollingPublicationConsumerSha734_; therefore actual activation must be
rebound to new consumer before collection. The former server-only drift
must be merged at exact function granularity, never overwrite Code.gs from
this PR. Browser line endings normalized on both sides for comparison.
No live function was edited or manually run.

Prepared an owner-only one-shot actual read-only diagnostic
confirmed-c-process734-live-preflight.gs.txt. It uses the original
_control env, input authority, owner ports, trigger inventory, active
plan verifier and active/staged immutable approvals. Restricts write
ports, one existing UserLock, reads actual current source/head and
pending before/after, matching control/registry/plan/policy pointers,
outputs only hashes, counts, statuses and expiry (no raw values or
credentials). It checks future approved close and exact opted-in hourly
NAV jobs. 2027 rolling queue metadata only, not provider proof.
This file is intentionally not included in normal GAS install package or
registered as a trigger. One temporary diagnostic add/run/delete requires
explicit owner approval; no financial/RAW Writer, registration, policy
rebind or data publication. Verify actual original server after removal.
Only then derive minimal new mixed consumer fingerprint, successor scope,
and exact approved rebind action. Current runtime adapter still not
connected; preflight does not authorize activation.

### 14th-stage correction of diagnostic (2026-12-29 18:03–18:08 KST)
Actual one-shot diagnostic ran at 18:03:04, failed 18:03:14 with
CONFIRMED_PORT_SCHEDULE_APPROVAL at actual Code.gs:8152–8157: the existing
readScheduleApproval() is STAGED-only. This was a diagnostic interface
mismatch, not evidence of invalid operating authorization. The temporary
file was removed; persisted original Code.gs SHA256 was identical before
and after, and 15 existing files remained. No second execution, financial
write, policy rebind, or reservation change. At 17:59:08 the hourly clock
completed in 62.452s, but 12/28 close/Hanwha replay required, KB receipt
missing, FX no retained exact-date receipt, and KMB 12/25 carry/calendar
conflict continued; no financial publication was asserted.

The amended temporary diagnostic reuses the real verified owner fence
and CONFIRMED renewal's immutable-control/schedule record identity,
digest, fence, active-mode, expiry and exact inventory checks. The old
STAGED-only verifier stays unchanged. Exact 12/28 NAV receipt/replay
pointer presence, receipt source/plan/digest comparison, FX/closeout/journal
pointer presence are metadata only, not inferred raw replay or permission
to publish. No provider calls and no finance writes. Tests now exercise
the real installed owner port in CONFIRMED mode, reproduce the original
failure, and fail closed for expiry, digest, wrong fence, non-CONFIRMED
and unapproved schedules. Actual 12/28 publication requires valid
source proofs, current approved plan, single Writer and verified saved
readback; no arbitrary time delay is required once those hold. A new
explicit one-shot read-only execution and cleanup approval is required.


## C15 — exact two-fund inbox and first cutover pack (2026-12-29 evening)
The actual 12/28 Hanwha + KB observation grant is a two-member exact-date
group, not a singleton (owner evidence Issue #734 comment 8183675080).
Reproduction with the old C15 route rejected both even though the source
adapter already supports two jobs. The revised C15 route requires an exact
reviewed batch, one independently verified release per member, no duplicate
code, no mixed date and no extra admitted/witness job. An empty or negative
returned source result is not an occurrence acknowledgement. A returned
incomplete batch retains the claim as a verified deferral; only exact
current RAW replay/date-extract proof for every member permits ACK. Reuse
the invocation result first; independently re-read an omitted previously
completed member only when needed, with creation forbidden. This is source
readback, not a valuation confirmation. The new C15 route/ack and migration
logic participates in candidate consumer binding.

The pure first-cutover proposal requires the actual nine old UIDs plus one
observed inert dispatcher UID, confirmed old configuration/readbacks, current
single Writer/no pending, matching active plan/activation/policy, exact
audited window-set hash with all seven logical regular duties, and independently
restored source/head/RAW baseline. It produces a target of dispatcher +
independent 22:30 backup + existing control renewal (nine to three),
seven precise retirement UIDs, old config/control/schedule/readiness rollback
payload, unapproved work/restore and approval templates. It does not
create any trigger, issue authorization, mutate configuration or claim
that replay, archival coverage, or financial publication completed.
An actual first-cutover owner transition operation remains required:
read back the immutable rollback object, rebind the candidate consumer
without widening the old active grant, install the exact target control/
schedule/readiness under a fenced single writer and verify the new physical
UID set; never reuse deleted UIDs. The 2027 provider/approval successor is
still a separate gate. No manual legacy recovery, operational installation,
reservation deletion or financial writes were performed for this candidate.


### C15 shadow and source budget continuation (2026-12-29 20:55 KST)
The actual C callback previously threw C15_UID when a new dispatcher was
registered before the configuration switch. The callback is now inert on
the exact original eight-handler registry, with no owner/financial/network
read, and rejects arbitrary mixed configurations and wrong active UIDs.
This permits a separately authorized inert shadow stage but does not create
or retire a physical trigger. Do not install the candidate consumer-digest
function during shadow: the original live activation binds the previous
consumer. The new consumer and target config must be rebound in a fenced
transition, not gradually mixed into the live execution path.

The bounded source collector returns SOURCE_COLLECTION_PARTIAL_UNVERIFIED or
SCHEDULED_BUDGET_DEFERRED with failureStage EXECUTION_BUDGET even without the
regular callback's automaticResumeRequired flag. C previously left that
known result permanently DIRTY. C now distinguishes exact structured budget
stops from ambiguous provider, receipt-write, in-flight and readback errors.
The real owner entry retains a verified deferred claim under the same head/
source checks; the next wake resumes and only exact proof ACKs it. The new
entry and deferred-result gate are included in the new consumer digest.
Focused source/owner entry and owner-port tests 199/199 passed. The standalone
source-publication suite could not run locally because a repository fixture
was absent from the isolated local copy; full repository CI is required.

Remaining structural cutover gates: actual immutable owner records and
fenced 9-to-3 trigger replacement, approval and provider policy successor,
and conversion from full legacy logical role execution to operation-specific
C tasks. Reusing verified provider/calculator/Writer/backup modules does not
mean retaining old physical clocks or the repeated whole-role workflow.
No financial operation or live installation was performed.

### Exact inventory/fence correction (2026-12-29 20:58 KST)
The actual old _ownerCheckScheduleInventory1680_ rejects a ninth regular
physical trigger even if the new handler is inert. Therefore do NOT add
an inert shadow while the original owner control remains open; that can
break the old renewal before the replacement is ready. Reproduced using the
actual legacy inventory admission with original 8 regular UIDs plus shadow.
The C first-cutover proposal now requires recent independent proof that the
old immutable control ref was archived/read back and the current control
pointer closed, no in-flight Writer or pending head, same head/source, and
exact baseline control ref. Rejection covers open/changed/expired fence and
missing readback. The fence is bound into rollback proposal digest. Only
then may separately authorized cutover code create the inert clock, prepare
the exact new UID registry, bind new consumer/control and remove seven old
UIDs. This is a strict proposal gate, not an actual pointer closure or
installation. Focused 199/199 pass; full CI pending.

### 2026-12-29 21:08 KST — C exact direct financial tasks
C15 now has separately reviewed C_JOINT_DATE and C_EVALUATE_DATE operation
windows; the old aggregate wrapper is not invoked by either. The original
handler name remains only for exact existing owner-policy compatibility; the
physical UID remains the C15 UID. A privately held event binding carries the
exact target date and operation. The real joint entry compares its actual
selected/journal target under the same UserLock before staging/commit;
the actual operating entry compares the pending impact/readiness date before
calculation, refuses unrelated targets, and never publishes linked inputs
via a different regular handler. The C-only mode refuses REGULAR whole-role
calls. Unknown responses are not immediately re-executed. For C evaluation,
exact same-source/date event ID, receipt, saved rows/batch digest and live
HEAD/pending are independently checked before acknowledgment, including a
lost returned acknowledgement. Joint completion requires existing verified
joint-receipt and saved-row readback. Known nonwriting/date waits are deferred.
The new C entry, binding, real shared joint and evaluation consumer functions
participate in the C consumer digest. Source/owner entry/financial calculator
261/261; joint recovery 30/30, including actual wrong-date no write and exact
linked recovery once. These are isolated tests, not a production install.
Still incomplete: other direct C operation contracts (normal provider collection,
control/plan successor, read-only display/token/dividend, history and closeout),
C-only work issuer and complete actual fenced transition, 2027 supplier/admission.
Do not activate just because the old regular-clock bridge still passes tests.

### 2026-12-29 21:15 KST — C typed source and maintenance operations
C_MARKET_DATE restricts normal market source selection under the existing
signed plan to exact date and explicitly approved fund members (1–2); no
synthetic plan, no broad rotation, and no repeated provider request for an
already checked receipt, denied route or unpublished cooldown. The private
physical event binds the source target; an incomplete match is a safe wait.
C_FX_DATE admits only the still-reviewed exact MAR source-only policy.
C_NH_SESSION, C_DISPLAY, C_DIVIDEND and C_HISTORY_DATE invoke the specific
existing protected core functions, not the aggregate legacy wrapper.
A source-only receipt does not represent a valuation. Normal NAV requires
all exact replay/date-extract proofs; close requires the one matching replay.
Known returned C deferrals persist per-task bounded cooldowns without changing
approved dates/windows. A second due operation may run while the first waits;
unknown Writer outcome still holds. Real C owner-entry fixture demonstrates
partial NAV budget stop, independent display completion, idle no remote,
then source resume/ACK. 2027 C evaluation/history can only use an exact,
immutable reviewed stored-input/no-provider successor grant tied to plan,
activation, policy, consumer, window and expiry; absent proof or FX/provider
work remains held. No actual such grant, 2027 TWAP contract or successor
activation was issued. Isolated 314/314 across C scheduler, NAV rotation,
owner ports, financial calculator, joint recovery; prior full CI 3/3.
Remaining blockers: exact C-only work/approval issuer, explicit active plan
and C grant successor transition/rebinding, actual fenced 9→3 switch. The
old seven-duty REGULAR proposal remains a rehearsal only, not a production
C-only authorization. No real operation, original data, or triggers changed.

### 21:17 KST additional C maintenance proof review
The actual dividend attempt marker is claimed BEFORE provider access;
ALREADY_ATTEMPTED is not durable completion. C acknowledgement now rejects
that outcome and checks the retained independent evidence pin for returned
monthly evidence. FX normal exact source-only result also requires current
exact-day joint RAW pointer, matching reviewed policy and original date
proof/source identity, standalone backup pin, immutable RAW record and bytes
hash readback. No real action or original write. Focused 161/161 passed;
full CI pending. Do not activate without the C-only actual cutover issuer.

### 2026-12-29 21:24 KST — actual private fenced transition candidate
Added `confirmed-c-process734-cutover-owner.gs.txt` (excluded from ordinary
legacy install; owner editor only). First stage independently verifies the
old exact 9 UIDs, current immutable authorized control, head/source, backup
restore baseline, and exact owner grant. Archives and closes old control
before inert new UID creation. A persistent attempt marker rejects an unknown
creation response without blindly creating a second clock. Exact shadow
inventory and immutable fence evidence must read back. Second stage requires
separately issued C_ONLY target work, all operation coverage including
successor, current re-bound consumer, immutable control/readiness/registry
and approval, original policy/expiry bounds. Prospective read-only owner
validation precedes deletion; removes only seven exact UIDs while fenced,
keeps independent backup and renewal, stages exact new pins, opens one
control pointer last and reads back. Lost deletion/control acknowledgement
reconciles the exact observed inventory/reference; no old UID recreated.
Isolated 317/317 (two new transition scenarios include lost create/delete ACK,
no deletion before target verification, preserved two reserve clocks).
Actual GAS adapter is coded but unexecuted; no new owner grant or fence issued,
no trigger created/deleted, no production source/writer changed. Still need
actual independent baseline/restore/coverage, exact grant issuer and approved
new policy/consumer rebind (especially 2027 provider) before live transition.
Do not execute stage in isolation or leave an unintended paused writer.


### 2026-12-29 21:54 KST — C15 failure recovery and exact metadata preparation
Independent review of 43ba074d reproduced: provider failure before shadow
creation strands the fenced old control; expiry after the first retirement
holds a partial registry; a successful cutover followed by ordinary HEAD
advance could not reconcile lost acknowledgement. The revised candidate
records an exact durable intent before retirement. Read-only completion
reconciliation uses the actually opened target control and exact physical
registry, not the obsolete financial HEAD; an expired grant is never used
for a mutation. Unknown shadow creation is not blindly retried; a fresh
owner-approved immutable recovery record binds the preceding attempt and
current sealed snapshot, allowing a retry or adoption of the exact existing
UID. Partial retirement resumes remaining UIDs only under a valid exact
grant; if the prior grant expired, a fresh independently reviewed binding
to the same surviving inventory and original approval expiry is necessary.
Explicit abort before ANY old UID retirement preserves the nine original
UIDs, checks current original consumer authorization and restores only the
original control; after a retired UID, no blind legacy restoration.
Actual pre-retirement validation now checks all proposed pins, original
activation/expiry, full C-only work graph, restore identity and current
source/head, independent duty evidence readback, and stored-only 2027
window grants before deletion. Immutable metadata preparation accepts an
independently approved exact recipe and sealed snapshot, creates/reuses
only named metadata objects and reads each back. It cannot create finance,
RAW, independently verified restore/duty proof, issue its own permit,
open a control, register or remove a trigger. The C-only proposal no longer
requires REGULAR full-clock work. The actual 2027 new-provider contract,
successor activation/complete duty proof and operational 16-generation
restore baseline are still unverified; stored-only windows are not new
provider authority. Do not claim automatic plan succession beyond the
current authorized limit. No GAS invocation, grant creation, source/HEAD,
policy pointer, trigger or Writer change. Isolated 322/322 pass across
the schedule, source rotation, owner ports, financial calculator and joint
recovery, including the three reproduced failures, metadata idempotency
and exact abort. The actual GAS adapter has not been executed; full CI
and separate real operational consent/readback remain necessary.


### 2026-12-29 22:02 KST — C15 staged stored-input successor
Added a C-only metadata successor on the existing dispatcher, not an
additional physical clock or a regular aggregate role. Its separate
immutable owner grant binds next plan/policy/activation/work/approval,
current control and the sealed backup/source anchor. Initial cutover
stages the reviewed successor and local due hint before opening the C
control pointer. Ordinary idle wakes make no successor remote call.
At the approved overlap the existing dispatcher verifies the exact next
graph and independently reviewed stored-only windows, records a durable
intent, fences the single control pointer, stages and reads back only
the six permitted metadata pins, and opens the verified new control
last. A lost response resumes the exact intent, and confirmed completion
clears its local hint. An expressly authorized continuity rebase can
verify immutable append-only source/snapshot/journal lineage from the
approved backup anchor, derive new schedule/readiness/control records
from the latest independently verified live control while retaining
current publication, seed, backup, fence and exclusion, and preserve the
exact next policy/approval/work; unknown lineage or unrelated pointer
changes hold. Partial expiry requires fresh immutable exact recovery
and a still-valid next approval, never an expiry bypass. No new provider
is admitted: 2027 provider collection remains held pending actual
supplier/TWAP contract and separately approved policy. The successor
graph, owner permit, independent duty proof, and actual source restore
anchor have not been issued or verified against production, and there
is no actual cutover. Local 324/324 pass; tests include stale baseline,
unknown staged response, lost acknowledgement and preservation of live
financial references in derived control. Actual Apps Script successor
and cutover adapters remain unexecuted; CI required. This is preparation,
not proof of production or of new-provider/renewal continuity.


### 2026-12-29 22:04 KST — recovery binding review
Fresh cutover recovery must keep the previously approved prior metadata
pins; a successor recovery after continuity rebase binds the effective
prior intent and the original immutable backup anchor, not a substituted
new anchor. Exact recovery rejects changed pins, changed anchor and
changed continuity scope. Isolated 325/325 pass; latest CI required.
No actual owner approval, runtime metadata, provider operation or trigger
mutation. Cutover/normalization remains unverified in production.


### 2026-12-29 22:08 KST — actual authority interface and persisted joint continuation
Independent integration review found two real adapter mismatches hidden by
earlier mocks. The actual authority.inspect returns only head/source/
snapshotGeneration/pending, not snapshotDigest/journalSha; and the actual
authority.io has no getHead/getPending. Exact restore now uses the actual
inspectRollback(seed,head) lineage proof; exact evaluation reads verified
journal/rows under the real authority lock and checks the actual raw port
head/pending and optional returned checkpoint digest. A real authority
fixture with synthetic persisted rows reproduces and verifies this path,
including wrong digest rejection and independent continuity from a newer
source without creating any records during readback.
The actual 12/28 joint source was already PERSISTED_EVALUATION_REQUIRED in
the 20:59 legacy execution. C previously treated PERSISTED as invalid and
could strand all C work, even though the existing joint core has exact
read-before-write recovery. C now distinguishes valid STARTED/PERSISTED
from malformed journal, independently checks same-source durable
PERSISTED progress, retains it as a bounded pending evaluation rather
than an ACK, recognizes the exact dirty claim after an unknown returned
response, and resumes through the existing exact joint core without
republishing. Terminal all-date readback remains separate. Isolated
353/353 pass across actual authority, schedule, NAV rotation, owner
ports, calculator and joint close recovery. No live tests or writes,
new grants, trigger operations, plan changes or installation occurred.
The candidate remains dependent on actual independent current backup/
RAW restore proof, owner metadata permit, prospective all-duty coverage,
consumer rebinding and separately approved operating switch. Retain
the C cutover/restore helper as a private installed module for successor
runtime; do not include credentials/control/config in the raw external
evidence archive. Actual 2027 provider authorization still unverified.


### 2026-12-29 22:26 KST — retained restored anchor, no backup-window dependency
22:20 actual read-only preflight verified current HEAD40/source16/snapshot25,
24 journal entries with no pending and 12/28 39 saved rows. External 12/28
archive restored HEAD36/source14; RAW checkpoint source14 byte hash verified,
but full RAW restore is not verified. The C candidate can alternatively use
an independently reviewed retained-anchor grant, without creating a new
backup or pretending RAW is complete. The private anchor issuer independently
re-opens the existing external archive, validates its actual seed/current
proof and exact existing checkpoint hash, and verifies append-only financial
input, snapshot and journal continuity to the current live HEAD. It issues
only an immutable owner restore-anchor metadata record under separate exact
approval, not a financial or RAW write. First fence/commit require the same
baseline, exact checkpoint readback, existing backup policy, approved mode
and live verified lineage; original backup clock/RAW objects remain in place.
A changed pointer, non-append-only delta, incomplete grant or failed archive
hash remains held. Runtime and successor accept this explicit retained mode
only with source continuity and owner approval; rawVerified=false,
rawCoverageComplete=false are preserved. It does not reduce or waive actual
RAW backup/restore work, does not assert the current HEAD is externally
backed up, does not authorize deletion or a new provider contract.
Actual-authority fixture verifies prior restored archive + newer source
without adding finance/RAW objects, rejects modified checkpoint, corrupt
bytes, and missing explicit retained approval. Isolated 354/354 pass.
No live approval/restore anchor issuance, installation, policy change, or
trigger mutation. Latest full CI and actual conditional operating approval
remain required. This directly decouples C cutover preparation from an
arbitrary 22:30 backup clock while preserving real backup integrity.


### 2026-12-29 22:46 KST — decouple first C cutover from unapproved successor
Actual read-only baseline: current financial archive restored HEAD40/source16/snapshot25;
retained RAW checkpoint source14 independently verified by canonical payload hash.
Existing stage pointer equals active plan (33 jobs, approval through 2027-01-05
00:00 KST); there is no C work/approval/successor graph. No additional backup wait.
The C commit now allows exactly one of a separately reviewed successor or an
independently owner-reviewed, immutable finite existing approval expiry hold.
Hold evidence binds exact current plan, policy, activation, C target, work,
approval, consumer and original expiry; no new provider or Writer after expiry.
All other duty evidence and exact C-only work validations are unchanged.
Post-2026 provider tasks remain inadmissible; stored-input windows still
require independent stored successor proof. A local expiry hint suppresses
idle remote reads after the same approval expires, granting no authority;
a distinct staged successor follows its original verified path. This does not
assert future approval or continuity beyond expiry. New provider authorization
requires its own verified review. No live code, approval, control, source,
trigger or financial changes. 247/247 focused schedule, real authority and
owner-port checks passed. Actual C-only work/registry/duty/approval records,
prospective mixed install/readback and authorized transition remain required.
Actual natural RAW 22:28:35 ROOT_COPY COMPONENT_DIGEST failure: five-record
read-only check confirmed 12/16 and 12/28 component hashes include sourceRebinding
omitted by old verifier; 12/28 anchor/replay match 3/3, 12/16 requires separate
historical schema validation. Preserve retained verified checkpoint and backup,
never treat incomplete RAW as restored. No new backup required before C.
