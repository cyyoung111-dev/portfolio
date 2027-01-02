# Issue #734 — C15 overdue NAV and compact owner view candidate (2026-12-30 KST)

Base: PR #1684, 01c024a38ef6741b5604940c69fd01db1a4421a1. Existing 32-function install manifest retained; follow-up declaration delta separate. No deployment, runtime install, approval rebind, policy change, reservation or financial write.

## Actual read-only evidence

* 07:16 owner app readback: latest saved valuation 12/28, 39 positions, no direct US holdings shown. The 05:59 regular run reported exact 12/29 F00001 and F00002 source receipts missing, NO_REVIEWED_SOURCE_JOB; no US hold.
* 07:21–07:21:26 single approved read diagnosis: active plan verified, two exact NAV collection jobs OPEN, no source receipt or replay for either, all 12/29 C-market/joint/evaluation windows begin 12/30 08:45 and end 21:45. Prior-date history window 23:10–23:55. No ack, retired slot, cooldown, pending Writer, or actual financial write. Temporary script removed and server file list reread after saved.
* This is a schedule-admission defect/delay, not evidence that the provider had published 12/29 values by 07:21. Do not manually invoke the financial Writer or mark a source receipt received. Public index search yielded no exact-date proof.

## Candidate

* Permit an explicitly reviewed exact prior-date C_MARKET_DATE NAV recovery window from 06:00 KST; two exact approved code/date jobs only, source-only collection, unchanged provider/open-day check, normal retry/401/403/429 gates, immutable slot/approval hash, unchanged publication and evaluation proofs. Same-day earlier NAV still needs the existing separately approved release path. No automatic rewriting of the live 08:45 window. New reviewed binding and successor/activation fingerprints are required before install/operation; existing route remains valid. Model 07:00 opened at 07:21; 05:59, not-yet-open, same-day, missing marker/approval, inactive plan rejected.
* Owner UI uses one existing authenticated capture, four summary cards + four columns, expand per holding for quantities/unit prices/cost/source/attribution. Stored valuation date vs source input dates explicitly distinguished; latest input dates derived from the already read verified capture, not additional provider calls or evidence of finalization. Unknown sources remain unknown. Read-only response adds optional sourceOverview734; previous clients may ignore it. No changes to holdings, valuation formulas, storage, authentication or source writer.
* Six exact declaration changes in confirmed-c15-navui-followup734.json; existing 32-function install manifest unchanged. Consumer binding review needed for route change. UI deployment separate from GAS operational selection; requires approval.
