# Snapshot worker: exact match, time budget and read-only progress

Review baseline: main 98f4e35134f5595a4ed3133e19bcdd9eaa527f32 and the independently
pinned 9.319 v376 source (Git blob bb3034c4689379bb8c035fe8287e8de76fe6a829).
The scheduled worker review retains a fixture-only gate before opening a writer
lease. No deployment assets, scheduled jobs, live permissions or financial data
are changed. The separate owner-only repair and terminal receipt checks from
#1610/#1611 are unchanged.

A valid exact date/code match for non-fund rows bypasses the rebuild and second
diagnostic. Comparison covers the unrounded financial columns and provenance
and rejects repeated/malformed identities, conflicting or incomplete evidence.
A trading-day stale domestic-market carry remains deferred even if both rows
match. Fund lifecycle and actual mismatches retain their existing handling.

Active and deferred attempts share the deadline. The worker yields before a
new expensive step when insufficient time remains; a budget yield does not
advance a cursor. The monitor records only a whitelisted last phase and reports
the active cursor independently of any deferred dates. A missing or empty queue
still cannot establish financial integrity.

This does not interrupt a Sheets RPC that is already running. The source already
under review in #1609 also guards immediately before starting an expensive
backup; compare that path rather than launching an independent competing
release. Release exit criteria: exact version/route proven, isolated real Sheets
timing with matched and mismatched dates, held work resumed without losing a date
on the next tick, and read-back of the exact target date/code for resolved rows.
Manual historical repair remains separately gated by verified writer exclusion
and retained preimage evidence.

Local validation: 36 node:test cases across scheduled review and existing
owner-only recovery; the existing read-only health and worker transport checks;
CI coverage registration (408 checks discovered). These are not GitHub
workflow, deployment, or live read-back results.
