# Confirmed initial owner bootstrap candidate

This is not an installation or deployment. The coordinator is owner-only and deliberately has no HTTP entrypoint. Existing main authority is used by the tests; PR #1675 initial pending recovery remains a separate unmerged dependency for operating use.

The actual independent app identity, owner-only execution, complete source and quarantine evidence, exclusion/fence receipts and expiring approval must come from trusted owner-side adapters. A boolean from a public client, a mock or the same legacy project is not evidence. Preview returns a digest binding the source manifest, ordered snapshot, physical baseline, quarantine, source receipts, app identity and exact package. Initialize requires the separately approved binding, checks it again under the external source fence, and delegates one first-generation commit to the authority. It never activates routing, changes source Sheets or installs triggers. Pending failures must be inspected, not retried blindly.

The production package still needs the real owner adapter, independent app/OAuth identity, source evidence and verified exclusion, actual REST storage/readback, exact final seed, approved release and device/trigger wiring. The B2/B3 synthetic app is not an operating target. Do not use this candidate to authorize actual financial publication.
