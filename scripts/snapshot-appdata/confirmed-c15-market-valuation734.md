# C15 market valuation / source continuity candidate — 2026-12-30 KST

**Candidate only.** No GAS install, policy registration, manual financial run,
financial write, new trigger, merge, or deployment. Existing dependency
frontier overlay remains separately pinned in the same PR.

## Verified actual facts

Issue #734 [19:48 read-only evidence](https://github.com/cyyoung111-dev/portfolio/issues/734#issuecomment-8218568350):
12/29 exact close collection receipt and replay already exist for 37 registered
domestic codes, observed 19:41:55 KST. Both bound source generation 15. Current
source generation 16 and 12/28 joint terminal VERIFIED_READBACK establish exactly
15 -> 16. The 12/29 closeout archive is already generation 16 and midnight
verified. The existing cross-generation bridge assumes the old receipt AND the
archive have the same predecessor generation; it returns no bridge when the
archive already matches live source. Retained original input generation 15 has
not been checked in production. Temporary read-only diagnostic deleted; 18
original GAS files re-read.

## Redesign

- Independent source observation -> exact immutable receipt/replay -> verified
  predecessor lineage -> current-anchor RAW replay -> six-component valuation
  candidate -> single Writer -> saved readback. Reuse prior collected RAW rather
  than resubmit provider requests. Scope one predecessor generation, bounded
  appData lookup, exact object name/digest/manifest, no creation or write.
- Separate market point-in-time valuation from accounting midnight completion.
  Only explicit owner approval EXACT_SAME_DAY_DOMESTIC_MARKET_734, the exact
  C15 bound date, verified no-US-required population, exact receipt plans and
  supplier windows, exact current nonmarket inputs independently recoverable
  from the prior or current archive. Current archive requires live control
  TRACKING; completed prior archive requires verified midnight seal. Do not
  manufacture a midnight witness. The same three physical triggers remain.
- Keep immutable financial proof identity independent of renewed control lease;
  recheck control/source/pending/journal and archive identity before write.
  Exact STARTED market-point journal can resume with its own retained archive
  after midnight, but a new past-date request cannot enter this path.
- Historical backup/restore checks remain; point proof has separate mode and
  exact policy graph, archive/source/components and immutable proof digest.
  No independent backup/restore requirement is removed.
- Synthetic 37-body NH RAW parser run: 37 exact reads, zero provider calls in
  one replay phase. No assertion of production Drive API savings/latency.
  Existing active replay remains separately mandatory before actual writing.

## Remaining actual admission

The old 12/30 NAV/joint/evaluation windows start 12/31 08:45; source/FX
observations do not by themselves grant publication authority. 22:10 FX is
the existing regular window. The new market-point route is gated OFF unless
an explicit prospective same-day policy is admitted with matching exact
source plans, supplier calendar, C15 date and slots. Existing policies must
not be mutated or backdated; the current queue forbids overlapping reviewed
target dates. A distinct reviewed replacement/supersession strategy preserving
old references and journal history is required for any already-admitted date.
Do not turn synthetic success into an operating completion or bypass existing
policy boundaries. A new policy/slot change and selected installation/rebind
require separate owner approval and actual preflight including live hashes,
writer idle, pending state and rollback. If no current independently
recoverable archive or exact source proof, hold; do not trigger redundant
manual backup or financial run. 2027 TWAP not installed.
