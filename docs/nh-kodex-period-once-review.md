# One-shot KODEX exchange-price readback

The workflow is manual only, on trusted main and its first attempt. Exact
18 historical target dates and code 102970 are bound before any provider
authentication. Existing NH access is checked through the already deployed
read-only GAS status response. A valid cached token stops this workflow
rather than issuing a duplicate; unknown or mismatched status fails closed.
If definitely missing, and separately authorized, the market environment may
issue one ephemeral NH token and one KRX regular-session historical daily
request. The bearer is not stored, revoked, printed, or uploaded.

This adds no GAS source, spreadsheet access, funds/ledger job, trade/order
endpoint, push/schedule/PR execution, or writer. A known KRX close is
cross-checked. Even 18 provider observations do not prove unadjusted basis by
themselves or authorize historical edits. Keep whole repair gating independent.
