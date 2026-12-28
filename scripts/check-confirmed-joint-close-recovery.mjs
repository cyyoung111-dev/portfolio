import './snapshot-appdata/confirmed-joint-close-recovery.test.mjs';
import './snapshot-appdata/confirmed-source-publication.test.mjs';
import './snapshot-appdata/confirmed-exact-dec17-portable.test.mjs';

// Compare exact archived restoration through the current operating portable surfaces as well.
import './snapshot-appdata/confirmed-exact-dec17-portable.test.mjs?operatingPortable=1';

// Verify the operating-only differences and exact selected install manifest.
import './snapshot-appdata/confirmed-joint-market-archive-operating-734.test.mjs';
import './snapshot-appdata/confirmed-archive-day.test.mjs';

// Inactive TWAP transition and resume candidate; real provider stays gated.
import './snapshot-appdata/confirmed-twap-readiness-candidate734.test.mjs';

// Inactive schedule bridge and owner-style durable adapter; no runtime hooks.
import './snapshot-appdata/confirmed-twap-scheduled-adapter-candidate734.test.mjs';
import './snapshot-appdata/confirmed-twap-owner-store-candidate734.test.mjs';
