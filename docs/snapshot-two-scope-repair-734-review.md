# Snapshot two-batch review (local only)

Pinned base: main 037cc4f541fa2e8ab880f9ed98b039b626f279da, runtime fragment Git
blob bfac3e8f595a31b4713bb88d7ce63b4c27e6665d. No operational source or
maintainer branch was modified.

- Start with KODEX: 18 Snapshot changes and 17 absent price keys in one
  atomic 35-request batch. Require the unique already-present 2/23 key.
- Then amounts: 283 Snapshot A:L preimages over 64 dates, changing only
  scoped financial cells (566 update requests). No reads/reservation for the
  price-history tail in this scope; its source digest still binds underlying
  evidence via the separate authority.
- Each scope needs a distinct operation, exact approval digest, source
  digest, archive/preimage and journal. The original 301/17 schema cannot
  enter this candidate. The common unresolved-active barrier prevents a
  second scope operating while the first is unsettled.
- Retain #1611 terminal receipt check, fail-closed authorization, independent
  immutable archive, exact parallel-writer exclusion, read-back after a
  missing write acknowledgement, and scoped rollback only on definite failure.
- This is not an authority implementation, protected archive, or actual
  Google Sheets timing on the new scope. Previous synthetic Sheets 601
  request demonstration is reusable API evidence, not execution of these
  two new scopes. Ready only for review, not publish/run.

The trade-close source policy for this review now accepts verified NH/KRX only.
See [domestic NH/KRX review](domestic-nh-krx-close-review.md) for the request
contract and the separate authenticated readback requirement. Retained issuer
files are historical evidence, not approved production trade-price sources.
