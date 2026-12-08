# Domestic equity trade-close source review (no NAV changes)

- Existing v376 prioritizes NH for the regular daily runner; its domestic
  adapter uses recent currentDaily bars and the separate historical KRX
  replay is not evidence of having checked an NH period range.
- Use the provider's domestic period request with the exact code,
  KRX venue, regular session, daily frequency, and last historical date.
  The N2 official schema defines edate, bsop_date and per-bar stck_prpr.
- Accept only the same code and exact open date in unadjusted
  regular-session data. Check independently verified KRX evidence
  rather than disturbing a correct saved close.
- During coverage gaps ask only KRX for the missing code/date.
  Shut off the issuance website/NAV source for ETF trade prices.
  Unverified day, duplicate or disagreement is deferred, never carried
  forward. No change to the mutual-fund NAV, distribution, US or FX flows.
- The #1612 repair candidate previously hard-coded ISSUER_PUBLISHED_CLOSE.
  This review uses verified NH/KRX labels only; bind identical provenance
  to both the correction and its price-history append. It retains the
  terminal-writer interlock, independent archive, and per-scope journals.
- Scope: a locally exercised review adapter and repair candidate.
  No authenticated NH calls, no deployment or original data writes.
  A production integration must confirm the NH response's unadjusted
  daily-candle prices and exact-date semantics; avoid silently trusting
  "current price" in the header or relaxing the proof for a real write.
