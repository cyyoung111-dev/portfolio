# Read-only quote preparation (review fragment, not a release)
 
Observed mobile symptom: current quote and close-history requests both exhausted
their browser deadlines after connection and restore. Neither deadline proves
which server stage took the time. The fixed v9.319/v376 implementation calls
scheduled-trigger maintenance even with persist=0 and rereads prior-date price
history per returned code only to build a write plan it then never uses.
 
This candidate removes those two calls from persist=0 only. It does not alter
provider selection, returned quotes or FX, recent dated history fallback,
write admission, persistent synchronization, or saved portfolio rows. The
quoted read path still has FX temporary worksheet activity and NH token/cache
behavior; this is not a certification of a strictly side-effect-free endpoint.
Do not deploy this detached fragment, run a live quote, or change financial
records using this PR. The legacy release source and automatic triggers are
unchanged.
 
The synthetic tests exercise the exact hashed function before and after the
three changes in both KRW and mixed-currency cases, including writer and cached
writer parity. Real response-time gains and resolution of the operating
timeout are not yet validated.
