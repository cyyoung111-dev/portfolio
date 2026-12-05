import {createHash} from 'node:crypto';
import {assessSheetsDependencyOnly, fingerprintCanonicalManifest} from './gas-manifest-settings-review.mjs';

const workflow = 'cyyoung111-dev/portfolio/.github/workflows/gas-9320-trade-snapshot-release.yml@refs/heads/main';
const sha = value => createHash('sha256').update(value).digest('hex');
// Canonical JSON fingerprints from the read-only Apps Script project-history
// comparison of the 9.319 deployment (version 376) and the editor after adding Sheets v4.
// Never log the manifests or their project identifiers.
const reviewPin = Object.freeze({
  project: '67636eb91defa17f135369d565820bd2dae92d3e3495edbc70645e6f2f770d76',
  published: 'd3e1a7ae563a44104a2ad3ee1c67495f50b82bebc5be1e2365bed5eb65241242',
  head: 'f0b8e6f169658e55e134b38c4d7567cb58fb7a5e9835856427e18996be4e33ed',
  version: 376,
});

export function matchesSheetsV4Preflight({
  dryRun, releaseVersion, workflowRef, event, runAttempt, releaseApproval,
  scriptId, deploymentId, deployment, publishedSource, headSource,
}, pin = reviewPin) {
  if (dryRun !== true || releaseVersion !== '9.320' || workflowRef !== workflow ||
      event !== 'workflow_dispatch' || runAttempt !== '1' || releaseApproval !== 'false') return false;
  const config = deployment?.deploymentConfig;
  if (typeof scriptId !== 'string' || sha(scriptId) !== pin.project ||
      typeof deploymentId !== 'string' || !deploymentId || deployment?.deploymentId !== deploymentId ||
      config?.scriptId !== scriptId || config?.manifestFileName !== 'appsscript' ||
      config?.versionNumber !== pin.version) return false;
  try {
    if (fingerprintCanonicalManifest(publishedSource) !== pin.published ||
        fingerprintCanonicalManifest(headSource) !== pin.head) return false;
    return assessSheetsDependencyOnly({
      publishedSource, headSource,
      expectedPublishedSha: sha(publishedSource.replace(/\r\n/g, '\n')),
      expectedHeadSha: sha(headSource.replace(/\r\n/g, '\n')),
    }).status === 'EXACT_SHEETS_V4_ADDITION_REVIEW_ONLY';
  } catch {
    return false;
  }
}
