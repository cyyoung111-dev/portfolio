# Snapshot ordered date scan, review only

Builds on the exact #1575 GAS 9.319 review. The generated worker rejects real workbook identities. No versioned or default GAS source, deployment, workflow, API permissions, or data migration changes.

- A new scan reads only price and Snapshot date columns in at most 2,000-row chunks; other sources stay on 500. Both independent reads, checksum/revision/high-water checks and the checkpoint are retained. A scan already in progress without a plan finishes with its 500-row layout. Falling back to old code after a partial new-size scan cannot accept mixed checksums.
- The date passed by the ordered scheduled worker skips the second date search only for a same-day witness already present in the prechecked Snapshot for a historical mismatch/partial date. Deferred or absent target rows continue through the existing discovery. Backup signature equality, source revalidation, scoped write/readback, and cursor confirmation remain in place.
- Separate hosted synthetic exercises, not additive or a combined latency estimate: first discovery median 9.886 to 5.917 s (three trials per arm; two narrow columns 64 to 16 reads, identical three dates). Historical mismatch after excluding repeat search: 43.085 to 39.554 s (two trials per arm).
- This PR verifies combined behavior against the full scheduled entry and independently checks the exact scanner on resume, shape, and same-size source changes. It does not time the combined candidate on a hosted workbook and is not operational release approval.
