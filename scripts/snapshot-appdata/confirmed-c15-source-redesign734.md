# C15: source-first, exact-date publication redesign (candidate only)
2026-12-30 KST. Baseline deployed a538b86 evidence sweep; 57ebc7c source-frontier candidate CI 3/3. At 22:05 real dispatcher reported MISSED_WINDOW_HELD: expired 12/29 publication held 12/30 independent source. No production change here.

## Destination design (not merely time changes)
```
Approved provider contract + applicable date/calendar + current held assets
  -> independent exact-date source requirements (close / each NAV / FX)
  -> reuse verified RAW/receipts; ask only missing due sources
  -> exact-date evidence readiness (normal closed/no-publication != outage)
  -> chronological joint publication / valuation, single Writer, CAS
  -> terminal readback -> UI confirmed date
                          \-> independent RAW backup/restore
Expired publication -> separate retained obligation -> fresh exact recovery window
                     (never blocks already-authorized independent source intake)
```
No new triggers. No published value inferred from a price display, a date label, or synthetic test.
- NAV: an explicitly reviewed same-day source-only window can begin at 06:00 or later, before 08:45, **only** for exact approved plan jobs & provider-open dates; no guessed NAV, no publication authority. Existing provider-denial, 20m no-publication, 1h temporary failure, 2h 429 protections remain; exact RAW reuse remains.
- Domestic close: already reviewed early-close release route may advance its source-only receipt even when an older publication has missed; no early close without existing release proof. The established 19:00 fallback remains. Actual early-close evidence per date remains required.
- FX: existing exact MAR dates/method and verified early release route retained; no assumption that a morning applied fixing is today's trade-date MAR. Existing MAR contract ends 2026-12-31; 2027 TWAP transport/provider contract remains unverified/uninstalled. A new method needs independent contract verification and explicit approval.
- Existing approved multi-day plan can contain exact prospective source windows for all **verified open** dates; one reviewed scope, not daily manual issuance. New early same-day NAV flag is part of immutable reviewed slot, no change in an existing user's approval scope until separately reviewed/registered.
- Current authorization and old unknown DIRTY/pending Journal/Writer/backup priority are unchanged. An expired old obligation is not terminal: if new source arrives, source-only receipt remains independent. Any later financial publish/evaluate still respects exact predecessor and source proof.
- Review-only recovery compiler builds an append-only prospective same-obligation successor for expired JOINT/EVALUATE from matching immutable approval/work/clock, using actual owner route + successor graph. Old windows unchanged; output expressly is proposal only, no authority issued. Actual proof flags must come from verified owner reads, not user-supplied booleans. New scope/permission, live source+head, rebind transaction and readback needed before execution; unknown/started journals need existing recovery.
- Earlier date-readiness compiler remains review-only. Actual exact source/date/contract and authenticated receipt adapter linkage still needed before using its output to drive publication, and provider calendars cannot be guessed. No partial final confirmation.
- Combined install manifest is six declarations from a538b86, not five added to four independently. Check actual GAS origin SHA, unchanged dependencies, complete mixed runtime, binding fingerprint, backup-safe window, and inverse rollback; if any actual declaration differs or editor-only compiler absent, stop and replan. Do not install the detached recovery/date-readiness helpers. Prior candidate tests are retained.
- Stop condition: actual 12/29 and 12/30 financial publication/evaluation terminal readback, latest PC/Android values match, subsequent regular run excludes unchanged work, RAW restore/backup independent. Candidate testing is not actual operations success.
