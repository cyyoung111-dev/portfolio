# #734 — TWAP owner-store / scheduled adapter preflight (inactive, 2026-12-27 KST)

User scope: extend existing draft #1700, isolated tests and CI only. No GAS
installation, main/integration PR merge, policy registration/rebind, provider
request, schedule, financial original/Writer, deployment, or #1701 change.

## Already integrated inside the candidate

- Reuse `_twapCandidatePolicy734_`, exact RAW parser/replay and resume reducer.
  Regular `runPortfolioMorningKrxBackfill0845` and hourly
  `runPendingTradeSnapshotRebuild` use the same owner/policy/plan/contract
  inventory. Hourly requires a reviewed exact target and cannot query another
  date. One source observation per invocation; a separate per-RAW replay budget check
  reports deferred evidence as unverified (not corruption or completion). Uncertain earlier dates do not
  monopolize eligible later dates. No new trigger; an actual existing scheduler
  must still be explicitly connected (see below).
- Candidate requires a verified active owner fence, genuine existing event
  admission, exact source-contract and policy identity, unique effective-date
  plan, unchanged source/head, no financial pending, active legacy exclusion,
  time budget. SAVED STARTED claim and external-version/digest readback precede
  source I/O, outside the lock. Re-check before call and before pointer CAS.
  In-flight regular/hourly duplicate claim cannot start another source call.
  Normal verified control renewal between phases is allowed; source/head/plan
  drift stops that call's advancement.
- Owner-store implementation composes the actual repository owner-env shape
  (`find/create/readAppData/get/set/projectId/hash/now`) with injected
  authenticated metadata and byte codecs. It uses a separate candidate
  namespace, immutable canonical content-addressed inventory and RAW
  envelopes, exact name/id lookup, independent hash+metadata readback with
  matching real external version before/after, short owner-fenced versioned
  pointer CAS. An attempt-scoped intent is persisted before any raw create.
  Unknown create response is never blindly retried; a subsequent run can find
  exact intent/RAW and recover, without another provider call. A missing file
  or elapsed seven minutes is not proof of absence. A genuine terminal
  no-inflight witness plus exact absent lookup and cooldown is needed.
- 401/403 are held, 429 at least two hours; valid NO_ROW/transient waits at
  least one hour; malformed method/date/HTTP or ambiguous bytes held. Raw
  observed after attempt deadline or outside reviewed window cannot advance.
  Oversize envelope is an explicit held condition, not an infinite retry.
- Read-only evidence inventory exposes head pointer/digest, attempt intents,
  independently versioned retained RAW and pending RAW, unresolved and
  missing dates. This prepares the portable-backup graph integration; it is
  not an actual backup or independent external restore. Fresh adapter restart
  and byte/version corruption are exercised in the fixture. Never report
  raw candidates as confirmed financial publication.

## Exact remaining production adapter seams (not installed or simulated as real)

1. Provider-specific authenticated/free or otherwise approved official source,
   raw response format, fixing date vs effective date vs publication date,
   explicit source calendar, correct 16:00 row and official release evidence.
   The observed public FAQ documents method; no actual 2027 raw sample is
   available to these tests. Do not use fixture values or infer the mapping.
2. For the owner environment, bind the existing
   `_ownerControlRecordGasEnv1680_` and `_confirmedInstalledPorts_` only after
   separate review. Existing `readAppData` checks identity/bytes but does not
   provide Drive version: implement/review metadata before/after read
   authenticated via existing permissions (id,name,spaces,trashed,version),
   byte length/hash/codec and exact terminal attempt evidence. Existing
   `withVerifiedReadFence` + owner lock must serialize the entire CAS; do not
   reacquire a held lock. Actual Drive/AppData operations/versions, latency,
   storage quotas, crash behavior, terminal witness and permissions remain
   unverified; no actual owner port used by these tests.
3. Use the existing real scheduled route's
   `_confirmExistingSnapshotTrigger_`, `_readActiveRollingDomesticPlan734_`,
   `_jointRollingAdmittedPolicies734_`, exact reviewed policy/plan and
   `_jointUnstartedRetryAllowed734_` for hourly admission; synthesize no
   approval. A future real bridge must map actual provider contract to candidate
   request and unique policy proof, verify control/head/pending and
   source/budget, then delegate one attempt. Keep MAR route and guard unchanged.
   Current real `_kmbSourceContract734_('KMB_TWAP_2027')` remains null;
   production stays `FX_METHOD_UNVERIFIED`. No feature flag makes this live.
4. After authenticating real provider and storage, extend immutable RAW graph
   and portable backup/restore to include TWAP head+attempt+raw refs (including
   pending). Wire exact-date joint source read/replay, ordered publication,
   valuation, financial readback and approved successor window. Existing
   `_selectJointRollingKmbTarget734_`, `_verifyJointMorningKmb734_`,
   `_readJointScheduledArtifacts734_` are MAR-specific; adapt separately rather
   than relabeling MAR or replacing current verified routes prematurely. Until
   live integration and approval, no 2027 policy or financial output authorized.

## Verification

Old 19 core tests + 24 schedule/port tests + 11 owner-store tests = 54.
The final replay-budget regression first failed (verified=1 despite exhausted
budget), then passed: no raw read, deferred/unverified=1.
Run both exact #1700 original base (05719581) and current integrated #1684
(7c1b6b0), with unchanged owner env semantics as reference; all data synthetic.
No external service calls and zero finance or production mutations.
Candidate's IO ports are not proof of actual GAS functionality.
CI runner imports both new test suites. #1701 untouched.
