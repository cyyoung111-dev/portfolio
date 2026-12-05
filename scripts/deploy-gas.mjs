import {matchesSheetsV4Preflight} from './gas-sheets-v4-preflight.mjs';
import {prepareCloseQueueRelease,CANDIDATE_BLOB as TRADE9320_BASE_BLOB} from './prepare-gas9319-close-queue-release.mjs';
import {prepareTradeSnapshotRelease,CANDIDATE_BLOB as TRADE9320_CANDIDATE_BLOB} from './prepare-gas9320-trade-snapshot-release.mjs';
import {composeGas9318EsClockFormat} from './compose-gas9318-es-clock-format.mjs';
import {composeGas9317EsClockEvidence} from './compose-gas9317-es-clock-evidence.mjs';
import {composeGas9315EsPilot,composeGas9316EsResponse} from './compose-es-hours-pilot.mjs';
import {composeGas9314Nh} from './compose-gas9314-nh.mjs';
import {composeGas9310Operations} from './compose-gas9310-operations.mjs';
import {composeGas9309FundSnapshotPreview} from './compose-gas9309-fund-snapshot-preview.mjs';
import {composeGas9308Cme} from './compose-gas9308-cme.mjs';
import {composeGas9307Portfolio} from './compose-gas9307-portfolio.mjs';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import {assertCurrentMainRelease} from './gas-release-gate.mjs';
import {runBackfillStatus} from './diagnose-backfill-status.mjs';
import {composeFundSnapshot9287SourcePreview} from './compose-fund-snapshot-9287-source-preview.mjs';
import {composeGas9288TradeV2From9287Preview} from './compose-gas9288-trade-v2-from-9287-preview.mjs';
import {composeIssue860Gas9289PerfCandidate} from './compose-issue860-gas9289-perf-candidate.mjs';
import {composeIssue860Gas9290Preview} from './compose-issue860-gas9290-preview.mjs';
import {composeIssue860Gas9291Preview} from './compose-issue860-gas9291-preview.mjs';
import {composeIssue860Gas9292CloseStatePreview} from './compose-issue860-gas9292-close-state-preview.mjs';
import {composeIssue734Gas9293OrphanedClosePreview} from './compose-issue734-gas9293-orphaned-close-preview.mjs';
import {composeIssue734Gas9294OwnerNavPreview} from './compose-issue734-gas9294-owner-nav-preview.mjs';
import {composeGas9296TradeUtf8Preview} from './compose-gas9296-trade-utf8-preview.mjs';
import {composeGas9304NhContinuationPreview} from './compose-gas9304-nh-continuation-preview.mjs';
import {composeGas9305NhAccountScopePreview} from './compose-gas9305-nh-account-scope-preview.mjs';
import {composeGas9306NavRefreshPreview} from './compose-gas9306-nav-refresh-preview.mjs';
import {composeGas9303NhCoveragePreview} from './compose-gas9303-nh-coverage-preview.mjs';
import {composeGas9302NhStatusPreview} from './compose-gas9302-nh-status-preview.mjs';
import {composeGas9301NhDiagnosticPreview} from './compose-gas9301-nh-diagnostic-preview.mjs';
import {composeGas9300TaxScenarioSyncPreview} from './compose-gas9300-tax-scenario-sync-preview.mjs';
import {composeGas9298NhFinancialIncomePreview} from './compose-gas9298-nh-financial-income-preview.mjs';
import {verifyGas9298ReleaseReadOnly} from './gas9298-release-readonly.mjs';
import {composeGas9297NavCollectorTwoStagePreview} from './compose-gas9297-nav-collector-two-stage-preview.mjs';
import {verifyGas9297PostDeploy,verifyGas9297WithRetry} from './issue734-gas9297-release-readonly.mjs';
import {verifyGas9296PostDeploy,verifyGas9296WithRetry} from './issue734-gas9296-release-readonly.mjs';
import {composeGas9295CodeMasterReusePreview} from './compose-gas9295-code-master-reuse-preview.mjs';
import {verifyGas9295ReleaseReadOnly,verifyGas9295PostdeployWithRetry} from './issue734-gas9295-release-readonly.mjs';
import {verifyGas9293PostDeploy,verifyGas9293PostDeployWithRetry} from './issue734-gas9293-postdeploy-readonly.mjs';
import {verifyGas9294PostDeploy,verifyGas9294PostDeployWithRetry} from './issue734-gas9294-postdeploy-readonly.mjs';
import {verifyGas9292PostDeploy} from './issue860-gas9292-postdeploy-readonly.mjs';
import {assertPublishedReleaseFundNavSupport} from './issue860-fund-nav-release-compat.mjs';
import {verifyGas9291PostDeploy} from './issue860-gas9291-postdeploy-readonly.mjs';

const SCRIPT_API = 'https://script.googleapis.com/v1';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SOURCE_PATH = 'src/gas/apps_script.gs';

function env(name, { required = true } = {}) {
  const value = String(process.env[name] || '').trim();
  if (required && !value) throw new Error(`필수 환경변수 누락: ${name}`);
  return value;
}

export function extractExpectedGasVersion(source) {
  const header = String(source || '').match(/Google Apps Script\s+v(\d+\.\d+)/);
  if (!header) throw new Error('GAS 소스 헤더에서 버전을 찾지 못했습니다.');
  const version = header[1];
  const refs = [...String(source).matchAll(/gasVersion:\s*['"](\d+\.\d+)['"]/g)].map(match => match[1]);
  if (!refs.length) throw new Error('GAS 응답의 gasVersion 값을 찾지 못했습니다.');
  const mismatched = refs.filter(value => value !== version);
  if (mismatched.length) throw new Error(`GAS 버전 불일치: header=${version}, response=${[...new Set(refs)].join(',')}`);
  return version;
}

// A production GAS release must match an explicitly reviewed, complete
// source blob. A function name, comment, or version string is not evidence
// that the stacked KRX/NAV/Snapshot implementations are present.
//
// Pinned Git blob IDs refer to exact reviewed full-file GAS source content.
// The 9.278 auth-cache rollout preserves both the prior deployed source and
// the new PR #727 source, so strict pre-deploy drift checks can transition.
// Do not allow other SHA variants without explicit full-source review.
// Unknown future versions fail closed rather than bypassing this contract.
const REVIEWED_GAS_SOURCE_BLOBS = Object.freeze({
  // #860 guarded one-time successor: 9.290 Snapshot performance plus
  // no duplicate PRICE on async FUND_PENDING / timeout RAW recovery.
  // Explicit manual release only, exact source and live gate mandatory.
  // Writer Gate self-reconciliation + independent PRICE/NAV finality,
  // exactly composed from the previously reviewed 9.291 production source.
  // Never deploy automatically; require operator dispatch and live preflight.
  // #734 independent manual-only review of the complete 9.292 successor.
  // #734 9.294 T-1 CLOSE owner/NAV handoff; explicit manual release only.
  // Full-source successor to verified 9.294; only a separately approved
  // manual dispatch with a same-run independent read-only idle gate may publish.
  '9.305': 'ed000678f26f1c3018880b7a556d5fb033328342',
  '9.318': '7e75f060439978de1f63a91cf867b6cdd57a0a04',
  '9.319': 'bb3034c4689379bb8c035fe8287e8de76fe6a829',
  '9.320': TRADE9320_CANDIDATE_BLOB,
  '9.317': 'fd489e834792df9e98474382c09dd2bae1157cae',
  '9.316': 'df53c0ab7b9587df53992bfc462f319c06307e19',
  '9.315': '4ab40d65bc22152d9b3bf08a085da2f0fc44e177',
  '9.314': 'f4c117f9903d70d50cfeada9fb50735ca386c703',
  '9.313': '6a51337063d6510968da7a0c95c188be08432f0f',
  '9.312': 'df7719fa245199b0d2c6edd0c079dbe2fa76f3da',
  '9.311': 'd47588d9fc1d4f89310e006cc4c938caa68ff132',
  '9.310': '899d8a2df52bbb7831cf7795f1f272f12453468f',
  '9.309': 'e0e495d2fb5c00e5c628c6610d7b08d3408067fe',
  '9.308': '3dc41e34e7d75536ff5ae1a53e455f80de99f242',
  '9.307': '038b8ac9164b11abce73b2853ece3dafde9a2920',
  '9.306': 'ec9f5894fdfede9130eebfde9c064996228112bc',
  '9.304': '5b69d6b96f6ec26edc0772b561cc12125af4ebc3',
  '9.303': 'fb0810c39f332d739214d31fbfe3876713a40c80',
  '9.302': '3ce5accf9289e5a156342f6a8ca4a89fae3c128d',
  '9.301': 'd82ddb8fdf5893c61129ee533217de3c7637717a',
  '9.300': '984f8e6db408b8803827205682610b457f1e82ca',
  '9.298': '0674f15661314131e4bd16ea4c161d03227839bf',
  '9.297': '7d303bedb019150798ffdd21bab43849d28d63a8',
  '9.296': 'e7dfcc8a1ad194e4a0ef586b83b7df66a83dd2c6',
  '9.295': 'a360a32a2d459d1f28dee94365a28d8c3ca24367',
  '9.294': 'f5e31eeb2255539a021546d8b90a71d5cc7ca33d',
  '9.293': 'f6f9d2b03410a01bb1fbede81ed9b70b52688507',
  '9.292': 'a1fc71cd26616be250b4e07cceacbc73995be98e',
  '9.291': 'e9311667d513c1e43a8ed1af326a3ecdb9d1ca70',
  // #860 full-source-only CI reviewed successor. Never deploy automatically.
  '9.290': 'fa12c26b6b6d5f85d6d0e9f17d650a8824d0316c',
  // Review-only #1076 artifact (exact source). Future 9.289 production
  // requires separate manual approval AND an already migrated live v2 ledger.
  '9.289': 'e6c0d8eba5eba8012ae761de7f436e86601b63d9',
  // Reviewed immutable 9.288 trade v2 candidate; only manual dispatch with separate approval.
  '9.288': '9e8584032daf896c5cffedb02041b604ee82ed07',
  // Explicitly reviewed fund/Snapshot only hotfix; the 14-column trade v2 is excluded.
  '9.287': 'e2f5239746598754305eb603bc33651f5c36d914',
  '9.285': '954fd4aeae767ddac0cb161d3a81003b5b699d1c',
  '9.284': 'b5b1c7fd5a27454419ddd6d12ecb20751c207c63',
  '9.283': '327f48785550a012eaf1ed533c24bf6289c01a71',
  // Exact canonical source and its Issue860 editor-only resume alias profile.
  // Bootstrap maintenance remains excluded from the ordinary release route.
  '9.282': Object.freeze(['9c1a5f31d1abc4b44f7da9af7a50fe3f15967134','edd6e79c885600767b8cfe9ab9c81576ec15fa69']),
  '9.281': 'ebe697563e94cf49e514037353260fce70ae1d57',
  '9.280': 'abea936330401d5418817367f9f046d9db90e800',
  '9.279': '0eef172226b95bf32c05036955c9a1fa432b636f',
  '9.278': Object.freeze(['e383b7c3809ce6426aa3d502bb6c22a6bb175dbf','c77c539568f2dc3b2af4bcb729e8e38bbf6cee82','dca53650aae621c3d9efb97d677dfb763f48b84d','85e5a73565344b24007e81acd80db2b3a1067e46','df680956105a1184a9fdacfc41725626f7b74d72']),
  '9.277': 'e8d762248ca0e33d3a9031b16dd3f7b7d6d260e6',
  '9.276': '3c39d3689c84671ddd42265e5c7e84c5d20f90f5',
  '9.275': '59266e9dfa486c049634310b7f0fbea2320f4d08',
  '9.274': '723ad4db070858d1f879c733db68aec6d1a6a709',
  '9.273': '6a47e4b1e23fa18f59a5e71fb027219f57c2c0c0',
  '9.272': '72143c4490565a686ec04ec01353686ee8a36d85',
  '9.271': 'f6c99ff27a5f5289f2a19e8a8a8dfd6c27e1a85d',
  '9.270': '291a05d20f4bbc92275dbb804856ce72b5446bbe',
  '9.269': '09bfae99349d66412d22b96206137534e61f2b7e',
  '9.268': '990df4a7da174da8ceb36065487c205d4314c7c0',
  '9.267': 'a23139e617b50c72645e0adf35809a6c282d1226',
  '9.266': '9b9fe7cb50b55d841ff83295962ffdc5957ee606',
  '9.265': 'c5da19150fd0beae6b50e5aa230b576592506ae9',
  '9.264': 'e9ddeed5029420d1758375689c0c41014364ad0c',
  '9.256': 'ec9a8f7d10fc5af768355c350f532e8072a81ef6',
  '9.257': '8ae1913bc04946c49fa0ee686c05c77f9fc8d965',
  '9.258': 'ae155c0b45dadeb2f55bc3442fdf371baac0fe37',
  '9.263': '7b9863f8b861ae0bac7cf3d45d6f490bfa36e65d',
  '9.262': 'bd711ae112404e626439db4cc07d54407aebb8d7',
  '9.261': 'c3ac85786ce987aeb6ec895baa82754dcfabee42',
  '9.260': '6fc3a09b27f9d2e8bede794a762b2f3c53eacdb4',
  '9.259': 'f6e2161aec5cc9813d3300be0181661e5267ad24',
  '9.255': 'd74f4b7fdbef6952bbd2ce77e42a5c3db63e0ad2',
  '9.193': '811ef56ede77cd040819941e73e4729826de935b',
  '9.194': '8082cf7b1f988b008799f8be1439cf4d54a3b51e',
  '9.195': '3ec29f63058b7f12eacb2de32303e65c2584b4ac',
  '9.196': '820e28103cf5b871dcccf4d03f5ab768bec6dcda',
  '9.197': '0d7eec10b1e1ff848b302e84db908196f4ef62eb',
  '9.198': 'e74b4450aa3b8bc48264c8aa6ce24337d88687f2',
  '9.199': '852c26bbaf5312f8aa447f5f1d03a8932a85b3f8',
  '9.200': '3eb6b4ad640b85f0648f16e3571099e5c374368a',
  '9.201': 'd3d4ce4a9f7db4096f99b8b214dad959736ecb5f',
  '9.202': '23dd4fa2c455c315d6925d57f3bdfe5baec40aeb',
  '9.203': '7e673bbb7349931935c3db6510cb9ddee1adbb6e',
  '9.204': 'b4a81fafcd87dd101c625087c6df5323ab0df069',
  '9.205': '120593344d2b9da89f3e603bdb2349fc3ef571f9',
  '9.206': 'f096c726eac791fc49f6bf19e0533ed58a4ed69a',
  '9.207': '23d04044aff5e9390855bdc219eda6aa03b04291',
  '9.208': '2cee1e67fd0283f4c5fd7119424f1b82b4159ec5',
  '9.209': '2eeaa55461a8f9f69e017655be402a83d859faad',
  '9.210': '86cbc5e7a140b66b3f4c5543a73c90b573479b9c',
  '9.211': '1985fbbe0a351074ac9ee9bfabbdc787ec99a672',
  '9.212': 'b2f2f94e1f6790a31988c2931fb124aff891da05',
  '9.213': '09f660249362cde7726a7a4c9a8cb32e3fcafb95',
  '9.214': '1a70dc5bf7b3c24e2812f154b4d997e92a557d5d',
  '9.215': '6ddf0ea51184002277c25a4231e5618008beeb0e',
  '9.216': 'dc83f340fa21545cde53cbbe0aefca4213543dda',
  '9.217': 'a034df2b2a47128e6972734803edf5cb9c9e910f',
  '9.218': 'd04ceccdd022acb0b41be544e1861eb4b59b7f8c',
  '9.219': 'ee9c730597db65860590ea2f3ddaafb733762a5d',
  '9.220': '2d5c54a6900ad0935f4d0e226e8cfe207c91506c',
  '9.221': '8db187d38a9195de241ee9dae3b3f8ed1632f062',
  '9.222': '976dfda019d4238515428951482499caf5002c7f',
  '9.223': '1a63bbec340754a6e93f3d1531732b9d0fb9acb8',
  '9.224': '1eddb8c3ac348751742ebf1617ca20295ee3a2a9',
  '9.225': '755977e5b21a8a97f2a67e0ded27b90a988dbb1d',
  '9.226': 'e420e6b0b71135206d379b89fadfc01df2fe6c85',
  '9.227': 'd203cc71b9766594ea0b82fa75a2d69e4126b030',
  '9.228': 'c326fc480dca53de86f72938f9585dc61f995422',
  '9.229': '36f4ba41d67b9a82594b2c46584fa1d67990b253',
  '9.254': '1f44d05f179cd20b27e12130003d1d1fd25197f2',
  '9.253': '89bd4a6a7c13dde9f758bb110c0cdfd94e98a530',
  '9.252': '6b7596a1f202e98f9f9d6ccee7196d835eceebc5',
  '9.251': '9c5d0bd6be276682e63bab691d0d4adbf165d229',
  '9.250': 'e300760560e763503439eb8a827891694baeaddb',
  '9.249': 'f250e9474447a73877f4fee3ad23b7a0fd6f2363',
  '9.248': '17ab235f10940f6020fd421f9afceae573e7a685',
  '9.247': '6c1114ecad634f05a6d84912e3b5d44bb5ed40e5',
  '9.246': '0ba7d0d30de93fcd0ec4528fadf25816a9ffccf9',
  '9.245': '940998491bd1f8261e20d887285b269b526a9f21',
  '9.244': '758e5e4da5d32252af3472e248ca023004cf4e4b',
  '9.243': 'a28be0795b820e96c2659a2d96e030fecaba4f94',
  '9.242': 'b530a305c6b3056b5e75cc8da47dbe1b078ce4c4',
  '9.241': '761db12b1b35e3212774cdeaf4485f6ae181cc0f',
  '9.240': '98c20f52807530933a74827476c86b5713f3254f',
  '9.239': 'ed555bd181c57ab2e8bf2102938c0089d6df2937',
  '9.238': '134ae6e83b28f8b8772a411b2685e228f3af2388',
  '9.237': 'd68e38126a2905ebcd6b90931489624a65d9d272',
  '9.236': '54840112e1ffa3292edda154d07e0a8b22747933',
  '9.235': '720cfac39781a85d4578e11b21bff2b9b3ec3db3',
  '9.234': '7a4986700e3d9c2285f185f4f724902cb151ee9f',
  '9.233': '3f7d34c3680c737b4f21c09540fa46d2a17eadb4',
  '9.232': 'e2d6094e78c5c8867d7219f038e5f3b6f440d554',
  '9.231': '815c0b60e4d54ef04c05dd2d618e6bce052d41d6',
  '9.230': '66d2cdc9c29ea8040e95487f9b39bbe39e38eb27',
});

export function gasSourceBlobSha(source) {
  const bytes = Buffer.from(String(source ?? ''), 'utf8');
  return createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
}

export function assertGasReleaseReady(source) {
  const version = extractExpectedGasVersion(source);
  // Older and newer versions alike require an explicit reviewed source pin.
  // Rollbacks must also be approved rather than bypassing release integrity.
  const reviewed = REVIEWED_GAS_SOURCE_BLOBS[version];
  if (!reviewed) throw new Error(`GAS_RELEASE_UNREVIEWED_VERSION: ${version}`);
  const actual = gasSourceBlobSha(source);
  const approvedBlobs = Array.isArray(reviewed) ? reviewed : [reviewed];
  if (!approvedBlobs.includes(actual)) {
    throw new Error(`GAS_RELEASE_SOURCE_NOT_APPROVED: version=${version} actualBlob=${actual} reviewedBlobs=${approvedBlobs.join(',')}`);
  }
  // Any new v9.291+ source must certify BOTH private NAV collectors in
  // the same release. Prevent successful GAS updates from silently stopping
  // KB/Hanwha scheduled NAV imports due to stale version allowlists.
  const [major,minor]=version.split('.').map(Number);
  if(major>9 || (major===9&&minor>=291))
    assertPublishedReleaseFundNavSupport(version);
  return version;
}

export function deploymentIdFromWebAppUrl(value) {
  if (!value) return '';
  let url;
  try { url = new URL(value); }
  catch { throw new Error('GAS_WEB_APP_URL이 올바른 URL이 아닙니다.'); }
  const match = url.pathname.match(/\/macros\/s\/([^/]+)\/(?:exec|dev)\/?$/);
  if (!match) throw new Error('GAS_WEB_APP_URL에서 deployment ID를 찾지 못했습니다.');
  return match[1];
}

export function selectServerFile(files, preferredName = '') {
  const serverFiles = (files || []).filter(file => file && file.type === 'SERVER_JS');
  if (preferredName) {
    const selected = serverFiles.find(file => file.name === preferredName);
    if (!selected) throw new Error(`GAS_SERVER_FILE_NAME=${preferredName}에 해당하는 SERVER_JS 파일이 없습니다. 현재: ${serverFiles.map(file => file.name).join(', ') || '없음'}`);
    return selected;
  }
  const conventional = serverFiles.find(file => file.name === 'apps_script');
  if (conventional) return conventional;
  if (serverFiles.length === 1) return serverFiles[0];
  throw new Error(`배포 대상 SERVER_JS 파일을 하나로 결정할 수 없습니다. GAS_SERVER_FILE_NAME을 설정하세요. 현재: ${serverFiles.map(file => file.name).join(', ') || '없음'}`);
}

export function sanitizeFiles(files) {
  return (files || []).map(file => ({
    name: file.name,
    type: file.type,
    source: String(file.source ?? ''),
  }));
}

// Fail closed on unreviewed executable files. Apps Script compiles every
// SERVER_JS and HTML file within a version, not just the replaced target.
// The manifest is data, but it must match the currently deployed manifest;
// HEAD-only changes to scopes, webApp access or runtime are not approved.
export function assertGasProjectFileSet(files, targetName, deployedFiles) {
  const clean = sanitizeFiles(files);
  const deployed = sanitizeFiles(deployedFiles);
  const expectedNames = new Set(['appsscript', targetName]);
  const valid = list => list.length === 2
    && list.every(f => expectedNames.has(f.name))
    && list.filter(f => f.name === 'appsscript' && f.type === 'JSON').length === 1
    && list.filter(f => f.name === targetName && f.type === 'SERVER_JS').length === 1;
  if (!valid(clean) || !valid(deployed))
    throw new Error('GAS_PROJECT_UNREVIEWED_FILES: expected one manifest JSON and one approved SERVER_JS');
  const manifest = clean.find(f => f.name === 'appsscript').source;
  const published = deployed.find(f => f.name === 'appsscript').source;
  if (!sameSource(manifest, published))
    throw new Error('GAS_PROJECT_MANIFEST_DRIFT: HEAD manifest differs from deployed manifest');
  try {
    if (!JSON.parse(manifest) || Array.isArray(JSON.parse(manifest))) throw new Error('not an object');
  } catch (_) {
    throw new Error('GAS_PROJECT_MANIFEST_INVALID: appsscript JSON is invalid');
  }
  return true;
}

// Google Apps Script versions are minted from the mutable project HEAD.
// Validate the *created version*, not only the project state observed before
// the write. This closes a concurrent-edit window before moving /exec.
export function assertGasCreatedVersionReady(createdFiles, targetName, reviewedSource, deployedFiles) {
  assertGasProjectFileSet(createdFiles, targetName, deployedFiles);
  const versionFile = selectServerFile(createdFiles, targetName);
  if (!sameSource(versionFile.source, reviewedSource))
    throw new Error('GAS_CREATED_VERSION_SOURCE_DRIFT: created version differs from approved source');
  return true;
}

export function buildUpdatedFiles(files, targetName, source) {
  const clean = sanitizeFiles(files);
  if (!clean.some(file => file.name === 'appsscript' && file.type === 'JSON')) {
    throw new Error('Apps Script manifest(appsscript / JSON)가 없어 updateContent를 중단합니다.');
  }
  let replaced = 0;
  const updated = clean.map(file => {
    if (file.name !== targetName || file.type !== 'SERVER_JS') return file;
    replaced += 1;
    return { ...file, source };
  });
  if (replaced !== 1) throw new Error(`SERVER_JS 교체 대상 수가 ${replaced}개입니다.`);
  return updated;
}

async function requestJson(url, { method = 'GET', token, body, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  } else if (form) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    payload = new URLSearchParams(form).toString();
  }
  const response = await fetch(url, { method, headers, body: payload, redirect: 'follow', signal:AbortSignal.timeout(60000) });
  const responseText = await response.text();
  let parsed = null;
  try { parsed = responseText ? JSON.parse(responseText) : {}; }
  catch { parsed = null; }
  if (!response.ok) {
    const detail = parsed?.error?.message || parsed?.message || responseText.slice(0, 500) || `HTTP ${response.status}`;
    const error = new Error(`${method} ${new URL(url).pathname} 실패: HTTP ${response.status} · ${detail}`);
    error.httpStatus = response.status;
    error.providerStatus = parsed?.error?.status;
    error.providerReason = /syntax error/i.test(detail) ? 'SOURCE_SYNTAX' : /too many versions|maximum.*versions|version.*limit/i.test(detail) ? 'VERSION_LIMIT' : /quota|too many requests/i.test(detail) ? 'QUOTA' : /permission|not authorized/i.test(detail) ? 'PERMISSION' : /temporar|try again|service unavailable/i.test(detail) ? 'TRANSIENT' : 'UNKNOWN';
    error.syntaxLine = /syntax/i.test(detail) ? Number(detail.match(/line[: ]+(\d+)/i)?.[1] || 0) : 0;
    throw error;
  }
  if (parsed === null) throw new Error(`${method} ${new URL(url).pathname} 응답 JSON 파싱 실패`);
  return parsed;
}

export function parseClaspCredentials(value) {
  const raw = String(value || '').trim();
  if (!raw) throw new Error('필수 환경변수 누락: CLASPRC_JSON');

  let parsed;
  try { parsed = JSON.parse(raw); }
  catch { throw new Error('CLASPRC_JSON이 올바른 JSON이 아닙니다. 최신 clasp login으로 만든 .clasprc.json 전체 내용을 저장하세요.'); }

  const normalize = credential => {
    if (!credential || typeof credential !== 'object') return null;
    const clientId = String(credential.client_id || '').trim();
    const clientSecret = String(credential.client_secret || '').trim();
    const refreshToken = String(credential.refresh_token || '').trim();
    if (!clientId || !clientSecret || !refreshToken) return null;
    return { clientId, clientSecret, refreshToken };
  };

  const v3Default = normalize(parsed?.tokens?.default);
  if (v3Default) return v3Default;

  const v3Candidates = Object.values(parsed?.tokens || {}).map(normalize).filter(Boolean);
  if (v3Candidates.length === 1) return v3Candidates[0];
  if (v3Candidates.length > 1) {
    throw new Error('CLASPRC_JSON에 여러 clasp 사용자 토큰이 있습니다. default 사용자로 clasp login하거나 default 항목만 포함해 저장하세요.');
  }

  if (parsed?.token && parsed?.oauth2ClientSettings) {
    const legacy = normalize({
      refresh_token: parsed.token.refresh_token,
      client_id: parsed.oauth2ClientSettings.clientId,
      client_secret: parsed.oauth2ClientSettings.clientSecret,
    });
    if (legacy) return legacy;
  }

  const direct = normalize(parsed);
  if (direct) return direct;

  throw new Error('CLASPRC_JSON에서 client_id/client_secret/refresh_token을 찾지 못했습니다. 최신 @google/clasp로 다시 로그인하세요.');
}

export async function exchangeClaspAccessToken(value, fetchImpl = fetch) {
  const { clientId, clientSecret, refreshToken } = parseClaspCredentials(value);
  let response;
  try {
    response = await fetchImpl(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(60000),
    });
  } catch {
    throw new Error('GAS_OAUTH_REFRESH_NETWORK_UNVERIFIED');
  }
  let payload = null;
  try { payload = JSON.parse(await response.text()); }
  catch { /* Classify rejected and malformed responses using fixed messages. */ }
  if (!response.ok) {
    const status = Number.isInteger(response.status) ? response.status : 'UNKNOWN';
    if (status === 400 && payload?.error === 'invalid_grant') {
      throw new Error('GAS_OAUTH_REAUTH_REQUIRED (HTTP 400): Google 계정으로 다시 승인하고 portfolio-production-gas 환경의 CLASPRC_JSON을 갱신한 뒤 진단만 실행하세요.');
    }
    if ([400, 401].includes(status) && ['invalid_client', 'unauthorized_client'].includes(payload?.error)) {
      throw new Error('GAS_OAUTH_CLIENT_REJECTED: CLASPRC_JSON의 OAuth 클라이언트 설정과 Google 계정 승인을 확인하세요.');
    }
    throw new Error('GAS_OAUTH_REFRESH_REJECTED_HTTP_' + status);
  }
  if (typeof payload?.access_token !== 'string' || !payload.access_token.trim())
    throw new Error('GAS_OAUTH_ACCESS_TOKEN_UNVERIFIED');
  return payload.access_token;
}

async function getAccessToken() {
  return exchangeClaspAccessToken(env('CLASPRC_JSON'));
}

function sameSource(a, b) {
  return String(a ?? '').replace(/\r\n/g, '\n') === String(b ?? '').replace(/\r\n/g, '\n');
}

async function sleep(ms) {
  await new Promise(resolve => setTimeout(resolve, ms));
}

export async function verifyPortfolioReceiptReadOnly(url, accessToken, fetchImpl = fetch) {
  const operationId = 'release_probe_' + Date.now().toString(36);
  const response = await fetchImpl(url, {
    method:'POST', headers:{'Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({action:'getPortfolioSyncReceipt',kind:'syncHoldings',operationId,data:'[]',
      ...(accessToken ? {accessToken} : {})}).toString(),
    redirect:'follow',signal:AbortSignal.timeout(30000),
  });
  const data = await response.json();
  if (!response.ok || data?.status !== 'ok'
      || !['NOT_FOUND','BUSY'].includes(data.receiptState)
      || (data.receiptState === 'NOT_FOUND' && (data.operationId !== operationId || data.kind !== 'syncHoldings')))
    throw new Error('SYNC_RECEIPT_READONLY_VERIFY_FAILED');
  return {checked:true,state:data.receiptState,dataWrites:0};
}

async function verifyWebApp(url, accessToken, expectedVersion) {
  if(['9.300','9.301','9.302','9.303','9.304','9.305','9.306','9.307','9.308','9.309','9.310','9.311','9.312','9.313','9.314','9.315','9.316','9.317','9.318','9.319','9.320'].includes(expectedVersion)){
    const integrityReadback=await verifyGas9298ReleaseReadOnly({url,token:accessToken,mode:'post',candidateVersion:expectedVersion,
      reportBlockedAutomation:report=>console.log(JSON.stringify(report))});
    return {checked:true,ok:true,gasVersion:expectedVersion,integrityReadback};
  }
  if(expectedVersion==='9.298'){
    const integrityReadback=await verifyGas9298ReleaseReadOnly({url,token:accessToken,mode:'post'});
    return {checked:true,ok:true,gasVersion:expectedVersion,integrityReadback};
  }
  if(expectedVersion==='9.297'){
    const navReadback=await verifyGas9297WithRetry({verify:()=>verifyGas9297PostDeploy({url,token:accessToken})});
    return {checked:true,ok:true,gasVersion:expectedVersion,navReadback};
  }
  if(expectedVersion==='9.296'){
    const utf8Readback=await verifyGas9296WithRetry({verify:()=>verifyGas9296PostDeploy({url,token:accessToken})});
    return {checked:true,ok:true,gasVersion:expectedVersion,utf8Readback};
  }
  let last = '';
  for (let attempt = 1; attempt <= 12; attempt += 1) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          action: 'getSettings',
          ...(accessToken ? { accessToken } : {}),
        }).toString(),
        redirect: 'follow',
        signal:AbortSignal.timeout(30000),
      });
      const responseText = await response.text();
      if (response.ok) {
        const data = JSON.parse(responseText);
        if (String(data?.gasVersion || '') === expectedVersion) {
          if (expectedVersion === '9.275') {
            if (data.portfolioSyncReceipts !== true) throw new Error('SYNC_RECEIPT_CAPABILITY_MISSING');
            const receiptCheck = await verifyPortfolioReceiptReadOnly(url, accessToken);
            console.log(JSON.stringify({portfolioReceiptReadOnly:receiptCheck}));
            return { checked:true,ok:true,attempt,gasVersion:data.gasVersion,receiptCheck };
          }
          return { checked: true, ok: true, attempt, gasVersion: data.gasVersion };
        }
        last = `gasVersion=${data?.gasVersion || '없음'}`;
      } else {
        last = `HTTP ${response.status}`;
      }
    } catch (error) {
      last = error.message;
    }
    if (attempt < 12) await sleep(5000);
  }
  throw new Error(`배포 후 웹앱 버전 확인 실패: 기대 ${expectedVersion}, 마지막 결과 ${last}`);
}

// The 2026-11-09 v9.287 production PUT was followed by five stale
// deployment GET reads (~15s), then a verified rollback. Give Apps Script
// propagation a bounded ~68s across ten GET checks before treating old
// metadata as a failure. This NEVER repeats the version POST or deployment PUT.
export async function verifyDeploymentVersionWithRetry({
  readDeployment, expectedVersion, previousVersion = null,
  pause = sleep, maxChecks = 10,
}) {
  if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1
      || !Number.isSafeInteger(maxChecks) || maxChecks < 1 || maxChecks > 10
      || (previousVersion !== null
        && (!Number.isSafeInteger(previousVersion) || previousVersion < 1
          || previousVersion === expectedVersion))
      || typeof readDeployment !== 'function' || typeof pause !== 'function') {
    throw new Error('GAS_DEPLOYMENT_READBACK_INVALID');
  }
  let lastVersion = 0;
  for (let check = 0; check < maxChecks; check++) {
    const result = await readDeployment();
    lastVersion = Number(result?.deploymentConfig?.versionNumber || 0);
    if (lastVersion === expectedVersion) return result;
    // A third-party deployment change is not an eventual-consistency case.
    // Stop before any further polling or overwriting someone else's version.
    if (previousVersion !== null && lastVersion !== previousVersion)
      throw new Error('GAS_DEPLOYMENT_CONCURRENT_VERSION_UNVERIFIED');
    if (check < maxChecks - 1) {
      console.log(JSON.stringify({kind:'GAS_DEPLOYMENT_READBACK_PENDING',
        check:check+1,maxChecks,expectedVersionSeen:false}));
      await pause((check + 1) * 1500);
    }
  }
  throw new Error(`deployment version 검증 실패: expected=${expectedVersion}, observed=${lastVersion}`);
}

// Versioned /exec traffic may reach an older warm Apps Script instance even
// after the deployment API and one getSettings call have observed the candidate.
// Require agreement from the heavier getAutomationStatus AND a fresh getSettings.
// Retry READS only; never rerun a fund writer or publish a second version.
export async function verifyAutomationVersionConvergence({
  readAutomation,readSettings,expectedVersion,previousVersion,
  pause=sleep,maxChecks=3
}) {
  if(typeof readAutomation!=='function'||typeof readSettings!=='function'
    ||typeof pause!=='function'||!/^[0-9]+\.[0-9]+$/.test(String(expectedVersion))
    ||typeof previousVersion!=='string'
    ||previousVersion===expectedVersion
    ||!Number.isSafeInteger(maxChecks)||maxChecks<1||maxChecks>4)
    throw Error('GAS_AUTOMATION_CONVERGENCE_INVALID');
  // #860: Apps Script may cold-start a newly published version after
  // getSettings already confirms the deployment. The heavy authenticated
  // getAutomationStatus is a READ and can time out once at 60s. Do not
  // roll back a healthy release on a single transient network response.
  // Retry only explicitly classified transport/HTTP/non-JSON failures.
  // Unknown versions, failed auth and data-integrity errors fail immediately.
  const transientCodes=new Set([
    'AUTOMATION_DIAG_NETWORK_FAILED',
    'AUTOMATION_DIAG_HTTP_FAILED',
    'AUTOMATION_DIAG_NON_JSON'
  ]);
  for(let check=0;check<maxChecks;check++){
    let automation;
    try { automation=await readAutomation(); }
    catch(error) {
      const code=String(error?.message||'');
      if(!transientCodes.has(code)||check===maxChecks-1)throw error;
      console.log(JSON.stringify({
        kind:'GAS_AUTOMATION_READ_TRANSIENT',
        errorCode:code,check:check+1,maxChecks,
        financialWrites:0,deploymentWrites:0
      }));
      await pause((check+1)*4000);
      continue;
    }
    const actual=String(automation?.gasVersion||'');
    if(actual!==expectedVersion&&actual!==previousVersion)
      throw Error('GAS_AUTOMATION_UNEXPECTED_VERSION');
    let settingsOldVersionObserved=null;
    if(actual===expectedVersion){
      const settings=await readSettings();
      const current=String(settings?.gasVersion||'');
      if(current!==expectedVersion&&current!==previousVersion)
        throw Error('GAS_AUTOMATION_UNEXPECTED_VERSION');
      if(current===expectedVersion)return {automation,settings,attempts:check+1};
      settingsOldVersionObserved=current===previousVersion;
    }
    if(check<maxChecks-1){
      console.log(JSON.stringify({kind:'GAS_AUTOMATION_VERSION_PENDING',
        check:check+1,maxChecks,automationOldVersionObserved:actual===previousVersion,
        settingsOldVersionObserved}));
      await pause((check+1)*4000);
    }
  }
  throw Error('GAS_AUTOMATION_VERSION_MISMATCH');
}

// GAS 9.291: the heavy getAutomationStatus call reads many Sheets/trigger
// states and timed out immediately after publish (2026-11-11 run #42961887690).
// The same workflow already audited RAW Snapshot, v2 ledger and Writer before
// deployment, and verifyWebApp checked the new published getSettings version.
// Postpublish use independent lightweight getSettings + v2 trades + Writer,
// while daily close/fund finality explicitly remains unverified. Transient
// read-time network failures may retry; a wrong version, ledger or busy Writer
// is terminal and still rolls back.
export async function verifyGas9291LightweightConvergence({
  verify,pause=sleep,maxChecks=3
}={}) {
 if(typeof verify!=='function'||typeof pause!=='function'||
   !Number.isInteger(maxChecks)||maxChecks<1||maxChecks>4)
  throw Error('GAS_9291_CONVERGENCE_INVALID');
 for(let attempt=1;attempt<=maxChecks;attempt++){
  try{
   const result=await verify();
   if(result?.status!=='VERIFIED'||result.deployedVersion!=='9.291'||
      result.tradeLedgerVersion!==2||result.writerGate!=='OPEN'||
      result.recordedActive!==0)throw Error('GAS_9291_POSTDEPLOY_UNVERIFIED');
   return {result,attempts:attempt};
  }catch(error){
   const code=String(error?.message||'');
   if(!['ISSUE860_9291_POSTDEPLOY_NETWORK_OR_TIMEOUT',
        'ISSUE860_9291_POSTDEPLOY_HTTP_UNVERIFIED',
        'ISSUE860_9291_POSTDEPLOY_PREVIOUS_VERSION_WARM'].includes(code)||
       attempt===maxChecks)throw error;
   console.log(JSON.stringify({kind:'GAS_9291_POSTDEPLOY_TRANSIENT_READ_RETRY',
     attempt,maxChecks,financialWrites:0}));
   await pause(2000*attempt);
  }
 }
 throw Error('GAS_9291_POSTDEPLOY_UNVERIFIED');
}

// Roll back only our exact candidate. A third-party edit/version must never
// be overwritten by automatic recovery. Financial data is never restored here.
export async function rollbackGasCode({beforeFiles,candidateFiles,beforeDeployment,beforePublishedFiles,newVersion,
  readFiles,writeFiles,readDeployment,writeDeployment,pause=sleep,maxChecks=6}){
  const canonical=files=>JSON.stringify(sanitizeFiles(files).map(f=>({...f,
    source:f.source.replace(/\r\n/g,'\n')})).sort((a,b)=>(a.name+a.type).localeCompare(b.name+b.type)));
  // Two different rollback surfaces exist: HEAD and the immutable deployed
  // version. A previous failed attempt can leave HEAD already instrumented
  // while its web-app deployment still points at uninstrumented v9.281.
  // Never roll the deployment back to that old version (or a gate with a
  // different releaseId): stateful execution receipts could be bypassed.
  // The previous published files are read by versionNumber before mutation.
  const gateReleaseIds=files=>{
    if(!Array.isArray(files))return [];
    return sanitizeFiles(files).filter(f=>f.type==='SERVER_JS')
      .flatMap(f=>[...f.source.matchAll(/\bvar\s+ISSUE507_GATE_RELEASE_ID\s*=\s*['"]([^'"]+)['"]\s*;/g)]
        .map(m=>m[1]));
  };
  const candidateIds=gateReleaseIds(candidateFiles);
  if(candidateIds.length){
    const headIds=gateReleaseIds(beforeFiles);
    const publishedIds=gateReleaseIds(beforePublishedFiles);
    if(candidateIds.length!==1 || headIds.length!==1 || publishedIds.length!==1 ||
      headIds[0]!==candidateIds[0] || publishedIds[0]!==candidateIds[0])
      throw Error('GAS_GATE_REMOVAL_ROLLBACK_BLOCKED');
  }
  const current=await readFiles(),deployment=await readDeployment();
  const version=deployment?.deploymentConfig?.versionNumber;
  const oldVersion=beforeDeployment?.deploymentConfig?.versionNumber;
  if(!oldVersion||![oldVersion,newVersion].includes(version)
    ||![canonical(beforeFiles),canonical(candidateFiles)].includes(canonical(current)))
    throw Error('GAS_ROLLBACK_CONCURRENT_CHANGE');
  if(canonical(current)!==canonical(beforeFiles))await writeFiles(sanitizeFiles(beforeFiles));
  // A publish PUT may have committed even when its response was lost and
  // the first GET is stale. Reassert the known previous version in that case.
  if(newVersion || version!==oldVersion)await writeDeployment(beforeDeployment.deploymentConfig);
  if(typeof pause!=='function'||!Number.isSafeInteger(maxChecks)
    ||maxChecks<1||maxChecks>8)throw Error('GAS_ROLLBACK_READBACK_INVALID');
  const oldHead=canonical(beforeFiles),newHead=canonical(candidateFiles);
  // Only poll GETs after the one compensating HEAD/Deployment PUT.
  // Immediate GETs may remain stale after rollback; unrelated edits fail closed.
  for(let check=0;check<maxChecks;check++){
    const head=canonical(await readFiles());
    const observed=Number((await readDeployment())?.deploymentConfig?.versionNumber||0);
    if(head===oldHead&&observed===oldVersion)
      return {headRestored:true,deploymentRestored:true,dataWrites:0};
    if(![oldHead,newHead].includes(head)||![oldVersion,newVersion].includes(observed))
      throw Error('GAS_ROLLBACK_CONCURRENT_CHANGE');
    if(check<maxChecks-1){
      console.log(JSON.stringify({kind:'GAS_ROLLBACK_READBACK_PENDING',
        check:check+1,maxChecks,restorationVerified:false}));
      await pause((check+1)*2000);
    }
  }
  throw Error('GAS_ROLLBACK_UNVERIFIED');
}

// Bounded operational facts only; source text, identifiers and provider messages never leave this report.
// Independent read-only idle/ledger proof is not replaced by a version string.
export function assertTradeSnapshot9320LivePrerequisites({publishedSource,headSource,liveVerified}={}){
  const blob=source=>gasSourceBlobSha(String(source??'').replace(/\r\n/g,'\n'));
  if(liveVerified!==true||blob(publishedSource)!==TRADE9320_BASE_BLOB||
      blob(headSource)!==TRADE9320_BASE_BLOB)
    throw Error('GAS_9320_PUBLISHED_SOURCE_OR_IDLE_GATE_UNVERIFIED');
}
export function inspectGasReleaseState({headSource,publishedSource}) {
  function inspect(source) {
    try { return { version: assertGasReleaseReady(String(source).replace(/\r\n/g,'\n')), approved:true }; }
    catch { return { version:'UNKNOWN', approved:false }; }
  }
  return {mode:'READ_ONLY_GAS_RELEASE_STATE',head:inspect(headSource),published:inspect(publishedSource),dataWrites:0};
}
export function summarizeGasReleaseFailure(error,stage) {
  const stages=['CONTENT_WRITE','VERSION_CREATE','VERSION_READBACK','DEPLOYMENT_WRITE','DEPLOYMENT_READBACK','WEBAPP_VERIFY','AUTOMATION_VERIFY'];
  const statuses=['INVALID_ARGUMENT','PERMISSION_DENIED','UNAUTHENTICATED','RESOURCE_EXHAUSTED','FAILED_PRECONDITION','INTERNAL','UNAVAILABLE','NOT_FOUND'];
  // Emit only fixed classifications; never expose a provider response or error text.
  const diagnosticCodes=['AUTOMATION_DIAG_NETWORK_FAILED','AUTOMATION_DIAG_HTTP_FAILED',
    'AUTOMATION_DIAG_NON_JSON','AUTOMATION_DIAG_AUTH_DISABLED','AUTOMATION_DIAG_TOKEN_MISSING',
    'AUTOMATION_DIAG_BAD_DATE','AUTOMATION_DIAG_BAD_CHECKPOINT','AUTOMATION_DIAG_BAD_TRIGGER',
    'AUTOMATION_DIAG_BAD_QUEUE','AUTOMATION_DIAG_BAD_RESPONSE','AUTOMATION_DIAG_BAD_LEDGER_WORKER_CHECKPOINT',
    'AUTOMATION_DIAG_BAD_LEDGER_WORKER_BUSY','AUTOMATION_DIAG_BAD_WORKER_TRIGGER_AUDIT',
    'AUTOMATION_DIAG_BAD_LEDGER_WRITE','AUTOMATION_DIAG_BAD_LEDGER_PENDING',
    'AUTOMATION_DIAG_BAD_DEFERRED_COUNT','AUTOMATION_DIAG_BAD_DEFERRED_DATE',
    'AUTOMATION_DIAG_BAD_HISTORICAL_CHECKPOINT','AUTOMATION_DIAG_BAD_OBSERVATION_TIME',
    'GAS_AUTOMATION_VERSION_MISMATCH','GAS_AUTOMATION_UNEXPECTED_VERSION',
    'GAS_AUTOMATION_CONVERGENCE_INVALID','GAS_ROLLBACK_READBACK_INVALID',
    'GAS_DEPLOYMENT_READBACK_INVALID',
    'GAS9295_READONLY_VERSION_MISMATCH','GAS9295_READONLY_WRITER_ACTIVE',
    'GAS9295_READONLY_JSON_UNVERIFIED','GAS9295_READONLY_NETWORK_UNVERIFIED',
    'GAS9295_READONLY_AUTOMATION_STATUS_UNVERIFIED','GAS9295_READONLY_AUTOMATION_NOT_STABLE',
    'GAS9295_READONLY_PENDING_FINANCIAL_RECOVERY','GAS9295_READONLY_CLOSE_OR_WORKER_ACTIVE',
    'GAS9295_READONLY_LEDGER_UNVERIFIED','GAS9295_READONLY_LEDGER_IDS_UNVERIFIED',
    'GAS9295_READONLY_WRITER_GATE_UNVERIFIED','GAS9295_READONLY_WRITER_RECONCILIATION_PENDING',
    'GAS9295_READONLY_HTTP_UNVERIFIED','READBACK_JSON_UNVERIFIED','READBACK_HTTP_UNVERIFIED',
    'READBACK_SCHEMA_UNVERIFIED','READBACK_ID_UNVERIFIED','PREVIEW_HTTP_UNVERIFIED',
    'GAS9297_READONLY_FINANCIAL_INTEGRITY_UNVERIFIED','GAS9298_LEDGER_INTEGRITY_UNVERIFIED',
    'GAS9298_LEDGER_VERSION_UNVERIFIED_VERSION_MISMATCH','GAS9298_LEDGER_VERSION_UNVERIFIED_ACTIVE_WRITER',
    'GAS9298_LEDGER_VERSION_UNVERIFIED_JSON','READBACK_NETWORK_UNVERIFIED',
    'GAS_DEPLOYMENT_CONCURRENT_VERSION_UNVERIFIED'];
  const message=typeof error?.message==='string'?error.message:'';
  const failureCode=diagnosticCodes.includes(message)?message:
    /^deployment version 검증 실패: expected=\d+, observed=\d+$/.test(message)
      ?'DEPLOYMENT_VERSION_MISMATCH':'UNKNOWN';
  return {mode:'GAS_RELEASE_FAILURE',stage:stages.includes(stage)?stage:'UNKNOWN',
    failureCode,
    httpStatus:Number.isInteger(error?.httpStatus)&&error.httpStatus>=100&&error.httpStatus<=599?error.httpStatus:null,
    providerStatus:statuses.includes(error?.providerStatus)?error.providerStatus:'UNKNOWN',
    providerReason:['SOURCE_SYNTAX','VERSION_LIMIT','QUOTA','PERMISSION','TRANSIENT'].includes(error?.providerReason)?error.providerReason:'UNKNOWN',
    syntaxLine:Number.isInteger(error?.syntaxLine)&&error.syntaxLine>0&&error.syntaxLine<100000?error.syntaxLine:null};
}

// Deployment approval for first stateful gate release is separate from merge.
export function assertIssue507ManualReleasePermission({version,eventName,approved=false,approved9283=false,approved9284=false,approved9285=false,approved9286=false,approved9287=false,approved9288=false,approved9289=false,approved9290=false,approved9291=false,approved9292=false,approved9293=false,approved9294=false,approved9295=false,approved9296=false,approved9297=false,approved9298=false,approved9300=false,approved9301=false,approved9302=false,approved9303=false,approved9304=false,approved9305=false,approved9306=false,approved9307=false,approved9308=false,approved9309=false,approved9310=false,approved9311=false,approved9312=false,approved9313=false,approved9314=false,approved9315=false,approved9316=false,approved9317=false,approved9318=false,approved9319=false,approved9320=false,runAttempt='',workflowRef='',dryRun=false,diagnosticOnly=false}={}) {
  if(version==='9.319'&&(eventName!=='workflow_dispatch'||String(runAttempt)!=='1'||workflowRef!=='cyyoung111-dev/portfolio/.github/workflows/gas-9319-close-release.yml@refs/heads/main'||(!dryRun&&!diagnosticOnly&&approved9319!==true)))
    throw Error('GAS_9319_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  if(version==='9.320'&&(eventName!=='workflow_dispatch'||String(runAttempt)!=='1'||
    workflowRef!=='cyyoung111-dev/portfolio/.github/workflows/gas-9320-trade-snapshot-release.yml@refs/heads/main'||
    diagnosticOnly||(!dryRun&&approved9320!==true)))
    throw Error('GAS_9320_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  if(dryRun||diagnosticOnly)return;
  if(version==='9.282'&&(eventName!=='workflow_dispatch'||approved!==true))
    throw Error('GAS_9282_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  if(version==='9.283'&&(eventName!=='workflow_dispatch'||approved9283!==true))
    throw Error('GAS_9283_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  if(version==='9.284'&&(eventName!=='workflow_dispatch'||approved9284!==true))
    throw Error('GAS_9284_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  if(version==='9.285'&&(eventName!=='workflow_dispatch'||approved9285!==true))
    throw Error('GAS_9285_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  if(version==='9.286'&&(eventName!=='workflow_dispatch'||approved9286!==true))
    throw Error('GAS_9286_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  if(version==='9.287'&&(eventName!=='workflow_dispatch'||approved9287!==true))
    throw Error('GAS_9287_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  if(version==='9.288'&&(eventName!=='workflow_dispatch'||approved9288!==true))
    throw Error('GAS_9288_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  if(version==='9.289'&&(eventName!=='workflow_dispatch'||approved9289!==true))
    throw Error('GAS_9289_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  if(version==='9.290'&&(eventName!=='workflow_dispatch'||approved9290!==true))
    throw Error('GAS_9290_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  if(version==='9.291'&&(eventName!=='workflow_dispatch'||approved9291!==true))
    throw Error('GAS_9291_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  if(version==='9.292'&&(eventName!=='workflow_dispatch'||approved9292!==true))
    throw Error('GAS_9292_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  if(version==='9.293'&&(eventName!=='workflow_dispatch'||approved9293!==true))
    throw Error('GAS_9293_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  if(version==='9.294'&&(eventName!=='workflow_dispatch'||approved9294!==true))
    throw Error('GAS_9294_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  if(version==='9.309'&&(eventName!=='workflow_dispatch'||approved9309!==true))throw Error('GAS_9309_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  if(version==='9.310'&&(eventName!=='workflow_dispatch'||approved9310!==true))throw Error('GAS_9310_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  if(version==='9.318'&&(eventName!=='workflow_dispatch'||approved9318!==true))throw Error('GAS_9318_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  if(version==='9.317'&&(eventName!=='workflow_dispatch'||approved9317!==true))throw Error('GAS_9317_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  if(version==='9.316'&&(eventName!=='workflow_dispatch'||approved9316!==true))throw Error('GAS_9316_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  if(version==='9.315'&&(eventName!=='workflow_dispatch'||approved9315!==true))throw Error('GAS_9315_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  if(version==='9.314'&&(eventName!=='workflow_dispatch'||approved9314!==true))throw Error('GAS_9314_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  if(version==='9.313'&&(eventName!=='workflow_dispatch'||approved9313!==true))throw Error('GAS_9313_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  if(version==='9.312'&&(eventName!=='workflow_dispatch'||approved9312!==true))throw Error('GAS_9312_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  if(version==='9.311'&&(eventName!=='workflow_dispatch'||approved9311!==true))throw Error('GAS_9311_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  if(version==='9.308'&&(eventName!=='workflow_dispatch'||approved9308!==true))throw Error('GAS_9308_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  if(version==='9.307'&&(eventName!=='workflow_dispatch'||approved9307!==true))
    throw Error('GAS_9307_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  if(version==='9.306'&&(eventName!=='workflow_dispatch'||approved9306!==true))
    throw Error('GAS_9306_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  if(version==='9.305'&&(eventName!=='workflow_dispatch'||approved9305!==true))
    throw Error('GAS_9305_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  if(version==='9.304'&&(eventName!=='workflow_dispatch'||approved9304!==true))
    throw Error('GAS_9304_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  if(version==='9.303'&&(eventName!=='workflow_dispatch'||approved9303!==true))
    throw Error('GAS_9303_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  if(version==='9.302'&&(eventName!=='workflow_dispatch'||approved9302!==true))
    throw Error('GAS_9302_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  if(version==='9.301'&&(eventName!=='workflow_dispatch'||approved9301!==true))
    throw Error('GAS_9301_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  if(version==='9.300'&&(eventName!=='workflow_dispatch'||approved9300!==true))
    throw Error('GAS_9300_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  if(version==='9.298'&&(eventName!=='workflow_dispatch'||approved9298!==true))
    throw Error('GAS_9298_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  if(version==='9.297'&&(eventName!=='workflow_dispatch'||approved9297!==true))
    throw Error('GAS_9297_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  if(version==='9.296'&&(eventName!=='workflow_dispatch'||approved9296!==true))
    throw Error('GAS_9296_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  if(version==='9.295'&&(eventName!=='workflow_dispatch'||approved9295!==true))
    throw Error('GAS_9295_EXPLICIT_MANUAL_RELEASE_REQUIRED');
}
// A future 9.289 MUST not bypass the separate 9.288 trade migration.
// The verified live GET is performed by a protected workflow step before deploy;
// the independent operator attestation cannot replace that evidence.
export function assertIssue8609289Prerequisites({
 version,publishedVersion,confirmedMigrated=false,dryRun=false,diagnosticOnly=false
}={}) {
 if(version!=='9.289'||dryRun||diagnosticOnly)return;
 if(publishedVersion!=='9.288')
  throw Error('GAS_9289_REQUIRES_PUBLISHED_9288');
 if(confirmedMigrated!==true)
  throw Error('GAS_9289_REQUIRES_VERIFIED_TRADE_V2');
}
// #860 v9.290 may follow only the actual deployed v9.289 and a separate,
// same-workflow, credentialed read-only idle + v2 ledger verification.
export function assertIssue8609290Prerequisites({
 version,publishedVersion,liveGateVerified=false,dryRun=false,diagnosticOnly=false
}={}) {
 if(version!=='9.290'||dryRun||diagnosticOnly)return;
 if(publishedVersion!=='9.289')
   throw Error('GAS_9290_REQUIRES_PUBLISHED_9289');
 if(liveGateVerified!==true)
   throw Error('GAS_9290_REQUIRES_LIVE_IDLE_AND_TRADE_V2_PROOF');
}
// v9.291 is the combined version directly above deployed v9.289: the
// unshipped v9.290 was source reviewed, not a required intermediate rollout.
export function assertIssue8609291Prerequisites({
 version,publishedVersion,liveGateVerified=false,dryRun=false,diagnosticOnly=false
}={}) {
 if(version!=='9.291'||dryRun||diagnosticOnly)return;
 if(publishedVersion!=='9.289')
  throw Error('GAS_9291_REQUIRES_PUBLISHED_9289');
 if(liveGateVerified!==true)
  throw Error('GAS_9291_REQUIRES_LIVE_IDLE_LEDGER_AND_RAW_SNAPSHOT_PROOF');
}
// 9.292 repairs the long-lived Writer lease without replaying completed
// financial rows. Requiring idle=0 would block the exact fix for leaked leases.
// Instead independently verify a *settled* v9.291 CLOSE and v2 ledger, a
// bounded existing Gate (0/1 active) and that no new financial writer changes.
export function assertIssue8609292Prerequisites({
 version,publishedVersion,liveCloseGateVerified=false,dryRun=false,diagnosticOnly=false
}={}) {
 if(version!=='9.292'||dryRun||diagnosticOnly)return;
 if(publishedVersion!=='9.291')throw Error('GAS_9292_REQUIRES_PUBLISHED_9291');
 if(liveCloseGateVerified!==true)
   throw Error('GAS_9292_REQUIRES_SETTLED_CLOSE_AND_BOUNDED_GATE_PROOF');
}
// The repair release must never be deployed on an unknown GAS baseline.
// This independently confirmed live gate proof is mandatory even if CI passes.
export function assertIssue7349293Prerequisites({
 version,publishedVersion,liveOrphanedCloseVerified=false,dryRun=false,diagnosticOnly=false
}={}) {
 if(version!=='9.293'||dryRun||diagnosticOnly)return;
 if(publishedVersion!=='9.292')throw Error('GAS_9293_REQUIRES_PUBLISHED_9292');
 if(liveOrphanedCloseVerified!==true)
  throw Error('GAS_9293_REQUIRES_LIVE_READONLY_ORPHANED_CLOSE_PROOF');
}
// 9.300 is the combined successor to the published 9.297, not an intermediate rollout.
export function assertGas9300Prerequisites({version,publishedVersion,liveIdleVerified=false,diagnosticOnly=false}={}) {
 if(version!=='9.300'||diagnosticOnly)return;
 if(publishedVersion!=='9.297')throw Error('GAS_9300_REQUIRES_PUBLISHED_9297');
 if(liveIdleVerified!==true)throw Error('GAS_9300_REQUIRES_SAME_RUN_READONLY_WRITER_GATE');
}
export function assertGas9307Prerequisites({version,publishedVersion,liveIdleVerified=false,diagnosticOnly=false}={}) {
 if(version!=='9.307'||diagnosticOnly)return;
 if(publishedVersion!=='9.306')throw Error('GAS_9307_REQUIRES_PUBLISHED_9306');
 if(liveIdleVerified!==true)throw Error('GAS_9307_REQUIRES_SAME_RUN_READONLY_WRITER_GATE');
}
export function assertGas9306Prerequisites({version,publishedVersion,liveIdleVerified=false,diagnosticOnly=false}={}) {
 if(version!=='9.306'||diagnosticOnly)return;
 if(publishedVersion!=='9.305')throw Error('GAS_9306_REQUIRES_PUBLISHED_9305');
 if(liveIdleVerified!==true)throw Error('GAS_9306_REQUIRES_SAME_RUN_READONLY_WRITER_GATE');
}
export function assertGas9305Prerequisites({version,publishedVersion,liveIdleVerified=false,diagnosticOnly=false}={}) {
 if(version!=='9.305'||diagnosticOnly)return;
 if(publishedVersion!=='9.304')throw Error('GAS_9305_REQUIRES_PUBLISHED_9304');
 if(liveIdleVerified!==true)throw Error('GAS_9305_REQUIRES_SAME_RUN_READONLY_WRITER_GATE');
}
export function assertGas9304Prerequisites({version,publishedVersion,liveIdleVerified=false,diagnosticOnly=false}={}) {
 if(version!=='9.304'||diagnosticOnly)return;
 if(publishedVersion!=='9.303')throw Error('GAS_9304_REQUIRES_PUBLISHED_9303');
 if(liveIdleVerified!==true)throw Error('GAS_9304_REQUIRES_SAME_RUN_READONLY_WRITER_GATE');
}
export function assertGas9303Prerequisites({version,publishedVersion,liveIdleVerified=false,diagnosticOnly=false}={}) {
 if(version!=='9.303'||diagnosticOnly)return;
 if(publishedVersion!=='9.302')throw Error('GAS_9303_REQUIRES_PUBLISHED_9302');
 if(liveIdleVerified!==true)throw Error('GAS_9303_REQUIRES_SAME_RUN_READONLY_WRITER_GATE');
}
export function assertGas9302Prerequisites({version,publishedVersion,liveIdleVerified=false,diagnosticOnly=false}={}) {
 if(version!=='9.302'||diagnosticOnly)return;
 if(publishedVersion!=='9.301')throw Error('GAS_9302_REQUIRES_PUBLISHED_9301');
 if(liveIdleVerified!==true)throw Error('GAS_9302_REQUIRES_SAME_RUN_READONLY_WRITER_GATE');
}
export function assertGas9301Prerequisites({version,publishedVersion,liveIdleVerified=false,diagnosticOnly=false}={}) {
 if(version!=='9.301'||diagnosticOnly)return;
 if(publishedVersion!=='9.300')throw Error('GAS_9301_REQUIRES_PUBLISHED_9300');
 if(liveIdleVerified!==true)throw Error('GAS_9301_REQUIRES_SAME_RUN_READONLY_WRITER_GATE');
}
export function assertGas9298Prerequisites({version,publishedVersion,liveIdleVerified=false,diagnosticOnly=false}={}) {
 if(version!=='9.298'||diagnosticOnly)return;
 if(publishedVersion!=='9.297')throw Error('GAS_9298_REQUIRES_PUBLISHED_9297');
 if(liveIdleVerified!==true)throw Error('GAS_9298_REQUIRES_SAME_RUN_READONLY_WRITER_GATE');
}
export function assertIssue7349297Prerequisites({version,publishedVersion,liveIdleVerified=false,diagnosticOnly=false}={}) {
 if(version!=='9.297'||diagnosticOnly)return;
 if(publishedVersion!=='9.296')throw Error('GAS_9297_REQUIRES_PUBLISHED_9296');
 if(liveIdleVerified!==true)throw Error('GAS_9297_REQUIRES_SAME_RUN_READONLY_WRITER_GATE');
}
export function assertIssue7349296Prerequisites({version,publishedVersion,liveIdleVerified=false,diagnosticOnly=false}={}) {
 if(version!=='9.296'||diagnosticOnly)return;
 if(!['9.295','9.296'].includes(publishedVersion))throw Error('GAS_9296_REQUIRES_PUBLISHED_9295');
 if(liveIdleVerified!==true)throw Error('GAS_9296_REQUIRES_SAME_RUN_READONLY_WRITER_GATE');
}
export function assertIssue7349295Prerequisites({
 version,publishedVersion,liveIdleVerified=false,dryRun=false,diagnosticOnly=false
}={}) {
 if(version!=='9.295'||dryRun||diagnosticOnly)return;
 if(publishedVersion!=='9.294')
  throw Error('GAS_9295_REQUIRES_PUBLISHED_9294');
 if(liveIdleVerified!==true)
  throw Error('GAS_9295_REQUIRES_SAME_RUN_READONLY_WRITER_GATE');
}
export function assertIssue7349294Prerequisites({
 version,publishedVersion,liveCloseOwnerVerified=false,dryRun=false,diagnosticOnly=false
}={}) {
 if(version!=='9.294'||dryRun||diagnosticOnly)return;
 if(publishedVersion!=='9.293')throw Error('GAS_9294_REQUIRES_PUBLISHED_9293');
 if(liveCloseOwnerVerified!==true)
  throw Error('GAS_9294_REQUIRES_LIVE_READONLY_CLOSE_OWNER_PROOF');
}
export function assertWriterGateReleaseTransition(publishedSource,candidateSource) {
  if(publishedSource.includes('var ISSUE507_GATE_RELEASE_ID=') &&
     !candidateSource.includes('var ISSUE507_GATE_RELEASE_ID='))throw Error('GAS_GATE_REMOVAL_ROLLBACK_BLOCKED');
}
// First-ever installation of the stateful writer gate is a separate operational
// cutover, not implied by the v9.282 release checkbox or by a green dry-run.
// Until an independently reviewed maintenance/legacy-writer isolation procedure
// is integrated, refuse all production writes from an ungated deployment to
// a gated candidate. Read-only diagnostic and dry-run remain available.
export function assertFirstWriterGateCutoverSafe(publishedSource,candidateSource) {
  if(typeof publishedSource!=='string'||typeof candidateSource!=='string')
    throw Error('GAS_FIRST_GATE_SOURCE_UNVERIFIED');
  if(!publishedSource.includes('var ISSUE507_GATE_RELEASE_ID=')
     &&candidateSource.includes('var ISSUE507_GATE_RELEASE_ID='))
    throw Error('GAS_FIRST_GATE_CUTOVER_UNVERIFIED');
}


export async function deploy() {
  const dryRun = String(process.env.GAS_DEPLOY_DRY_RUN || '').toLowerCase() === 'true';
  const scriptId = env('GAS_SCRIPT_ID');
  const webAppUrl = env('GAS_WEB_APP_URL');
  const deploymentId = env('GAS_DEPLOYMENT_ID', { required: false }) || deploymentIdFromWebAppUrl(webAppUrl);
  const preferredFile = env('GAS_SERVER_FILE_NAME', { required: false });
  // Fund-only 9.287 is synthesized from the reviewed immutable 9.285 parent.
  // The normal source remains pinned at 9.285; only a manual dispatch can
  // select this candidate. Production deployment needs its own approval gate.
  const fund9287 = process.env.GAS_9287_FUND_HOTFIX === 'true';
  if (fund9287 && !dryRun && process.env.GITHUB_EVENT_NAME !== 'workflow_dispatch')
    throw Error('GAS_9287_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  const trade9288 = process.env.GAS_9288_TRADE_V2 === 'true';
  const perf9289 = process.env.GAS_9289_CLOSE_PERF === 'true';
  const perf9290 = process.env.GAS_9290_CLOSE_PERF === 'true';
  const perf9291 = process.env.GAS_9291_WATCHDOG_RECOVERY === 'true';
  const perf9292 = process.env.GAS_9292_GATE_SELFHEAL === 'true';
  const perf9293 = process.env.GAS_9293_ORPHANED_CLOSE === 'true';
  const perf9294 = process.env.GAS_9294_CLOSE_OWNER_NAV === 'true';
  const perf9296 = process.env.GAS_9296_TRADE_UTF8 === 'true';
  const snapshot9309 = process.env.GAS_9309_FUND_SNAPSHOT === 'true';
  const close9319 = process.env.GAS_9319_CLOSE === 'true';
  const trade9320 = process.env.GAS_9320_TRADE_SNAPSHOT === 'true';
  const es9318 = process.env.GAS_9318_ES === 'true';
  const es9317 = process.env.GAS_9317_ES === 'true';
  const es9316 = process.env.GAS_9316_ES === 'true';
  const es9315 = process.env.GAS_9315_ES === 'true';
  const nh9314 = process.env.GAS_9314_NH === 'true';
  const operations9310 = process.env.GAS_9310_OPERATIONS === 'true';
  const cme9308 = process.env.GAS_9308_CME === 'true';
  const portfolio9307 = process.env.GAS_9307_PORTFOLIO === 'true';
  const nav9306 = process.env.GAS_9306_NAV_REFRESH === 'true';
  const diagnostic9305 = process.env.GAS_9305_ACCOUNT_SCOPE === 'true';
  const diagnostic9304 = process.env.GAS_9304_NH_DIAGNOSTIC === 'true';
  const diagnostic9303 = process.env.GAS_9303_NH_DIAGNOSTIC === 'true';
  const diagnostic9302 = process.env.GAS_9302_NH_DIAGNOSTIC === 'true';
  const diagnostic9301 = process.env.GAS_9301_NH_DIAGNOSTIC === 'true';
  const integrated9300 = process.env.GAS_9300_INTEGRATED === 'true';
  const finance9298 = process.env.GAS_9298_NH_FINANCIAL_INCOME === 'true';
  const perf9297 = process.env.GAS_9297_NAV_TWO_STAGE === 'true';
  const perf9295 = process.env.GAS_9295_PRICE_MASTER_REUSE === 'true';
  if (Number(fund9287)+Number(trade9288)+Number(perf9289)+Number(perf9290)+Number(perf9291)+Number(perf9292)+Number(perf9293)+Number(perf9294)+Number(perf9295)+Number(perf9296)+Number(perf9297)+Number(finance9298)+Number(integrated9300)+Number(diagnostic9301)+Number(diagnostic9302)+Number(diagnostic9303)+Number(diagnostic9304)+Number(diagnostic9305)+Number(nav9306)+Number(portfolio9307)+Number(cme9308)+Number(snapshot9309)+Number(operations9310)+Number(nh9314)+Number(es9315)+Number(es9316)+Number(es9317)+Number(es9318)+Number(close9319)+Number(trade9320)>1)
    throw Error('GAS_RELEASE_CANDIDATES_MUTUALLY_EXCLUSIVE');
  if (trade9288 && !dryRun && process.env.GITHUB_EVENT_NAME !== 'workflow_dispatch')
    throw Error('GAS_9288_EXPLICIT_MANUAL_RELEASE_REQUIRED');
  const source = trade9320 ? prepareTradeSnapshotRelease().candidate : close9319 ? prepareCloseQueueRelease().candidate : es9318 ? composeGas9318EsClockFormat() : es9317 ? composeGas9317EsClockEvidence() : es9316 ? composeGas9316EsResponse() : es9315 ? composeGas9315EsPilot() : nh9314 ? composeGas9314Nh() : operations9310 ? composeGas9310Operations() : snapshot9309 ? composeGas9309FundSnapshotPreview().candidate : cme9308 ? composeGas9308Cme() : portfolio9307 ? composeGas9307Portfolio() : nav9306
    ? composeGas9306NavRefreshPreview().candidate
    : diagnostic9305
    ? composeGas9305NhAccountScopePreview().candidate
    : diagnostic9304
    ? composeGas9304NhContinuationPreview().candidate
    : diagnostic9303
    ? composeGas9303NhCoveragePreview().candidate
    : diagnostic9302
    ? composeGas9302NhStatusPreview().candidate
    : diagnostic9301
    ? composeGas9301NhDiagnosticPreview().candidate
    : integrated9300
    ? composeGas9300TaxScenarioSyncPreview().candidate
    : finance9298
    ? composeGas9298NhFinancialIncomePreview().candidate
    : perf9297
    ? composeGas9297NavCollectorTwoStagePreview().candidate
    : perf9296
    ? composeGas9296TradeUtf8Preview().candidate
    : perf9295
    ? composeGas9295CodeMasterReusePreview().candidate
    : perf9294
    ? composeIssue734Gas9294OwnerNavPreview().source
    : perf9293
    ? composeIssue734Gas9293OrphanedClosePreview().source
    : perf9292
    ? composeIssue860Gas9292CloseStatePreview().source
    : perf9291
    ? composeIssue860Gas9291Preview().source
    : perf9290
    ? composeIssue860Gas9290Preview().candidate
    : perf9289
    ? composeIssue860Gas9289PerfCandidate().candidate
    : trade9288
      ? composeGas9288TradeV2From9287Preview().candidate
    : fund9287
      ? composeFundSnapshot9287SourcePreview().candidate
      : fs.readFileSync(SOURCE_PATH, 'utf8');
  if (fund9287 || trade9288 || perf9289 || perf9290 || perf9291 || perf9292 || perf9293 || perf9294 || perf9295 || perf9296 || perf9297 || finance9298 || integrated9300 || diagnostic9301 || diagnostic9302 || diagnostic9303 || diagnostic9304 || diagnostic9305 || nav9306 || portfolio9307 || cme9308 || snapshot9309 || operations9310 || nh9314 || es9315 || es9316 || es9317 || es9318 || close9319 || trade9320) assertGasReleaseReady(source); // exact candidate blob even in dry-run
  // Do not publish a partial or unpinned GAS version, including on automatic main-push deploy.
  // Dry runs remain available for investigating deployment credentials.
  const expectedVersion = dryRun ? extractExpectedGasVersion(source) : assertGasReleaseReady(source);
  assertIssue507ManualReleasePermission({
    version:expectedVersion,eventName:process.env.GITHUB_EVENT_NAME,
    approved:process.env.GAS_9282_RELEASE_APPROVAL==='true',
    approved9283:process.env.GAS_9283_RELEASE_APPROVAL==='true',
    approved9284:process.env.GAS_9284_RELEASE_APPROVAL==='true',
    approved9285:process.env.GAS_9285_RELEASE_APPROVAL==='true',
    approved9286:process.env.GAS_9286_RELEASE_APPROVAL==='true',
    approved9287:process.env.GAS_9287_RELEASE_APPROVAL==='true',
    approved9288:process.env.GAS_9288_RELEASE_APPROVAL==='true',
    approved9289:process.env.GAS_9289_RELEASE_APPROVAL==='true',
    approved9290:process.env.GAS_9290_RELEASE_APPROVAL==='true',
    approved9291:process.env.GAS_9291_RELEASE_APPROVAL==='true',
    approved9292:process.env.GAS_9292_RELEASE_APPROVAL==='true',
     approved9293:process.env.GAS_9293_RELEASE_APPROVAL==='true',
    approved9294:process.env.GAS_9294_RELEASE_APPROVAL==='true',
    approved9295:process.env.GAS_9295_RELEASE_APPROVAL==='true',
    approved9296:process.env.GAS_9296_RELEASE_APPROVAL==='true',
    approved9297:process.env.GAS_9297_RELEASE_APPROVAL==='true',
    approved9298:process.env.GAS_9298_RELEASE_APPROVAL==='true',
    approved9300:process.env.GAS_9300_RELEASE_APPROVAL==='true',
    approved9301:process.env.GAS_9301_RELEASE_APPROVAL==='true',
    approved9302:process.env.GAS_9302_RELEASE_APPROVAL==='true',
    approved9303:process.env.GAS_9303_RELEASE_APPROVAL==='true',
    approved9304:process.env.GAS_9304_RELEASE_APPROVAL==='true',
    approved9305:process.env.GAS_9305_RELEASE_APPROVAL==='true',
    approved9309:process.env.GAS_9309_RELEASE_APPROVAL==='true',
    approved9318:process.env.GAS_9318_RELEASE_APPROVAL==='true',
    approved9320:process.env.GAS_9320_RELEASE_APPROVAL==='true',
    approved9319:process.env.GAS_9319_RELEASE_APPROVAL==='true',
    runAttempt:process.env.GITHUB_RUN_ATTEMPT,workflowRef:process.env.GITHUB_WORKFLOW_REF,
    approved9317:process.env.GAS_9317_RELEASE_APPROVAL==='true',
    approved9316:process.env.GAS_9316_RELEASE_APPROVAL==='true',
    approved9315:process.env.GAS_9315_RELEASE_APPROVAL==='true',
    approved9314:process.env.GAS_9314_RELEASE_APPROVAL==='true',
    approved9310:process.env.GAS_9310_RELEASE_APPROVAL==='true',
    approved9308:process.env.GAS_9308_RELEASE_APPROVAL==='true',
    approved9307:process.env.GAS_9307_RELEASE_APPROVAL==='true',
    approved9306:process.env.GAS_9306_RELEASE_APPROVAL==='true',dryRun,
    diagnosticOnly:process.env.GAS_DEPLOY_DIAGNOSTIC_ONLY==='true'
  });
  const sha = String(process.env.GITHUB_SHA || 'local').slice(0, 12);
  const checkCurrentMain=async()=>{
    const expected=process.env.GAS_EXPECTED_MAIN_SHA;
    if(process.env.GITHUB_ACTIONS==='true'&&!expected)throw Error('GAS_RELEASE_SHA_INVALID');
    if(expected)await assertCurrentMainRelease({sha:expected,repository:process.env.GITHUB_REPOSITORY,
      token:process.env.GITHUB_TOKEN});
  };
  await checkCurrentMain();
  const accessToken = await getAccessToken();

  const currentContent = await requestJson(`${SCRIPT_API}/projects/${encodeURIComponent(scriptId)}/content`, { token: accessToken });
  const deployment = await requestJson(`${SCRIPT_API}/projects/${encodeURIComponent(scriptId)}/deployments/${encodeURIComponent(deploymentId)}`, { token: accessToken });
  const target = selectServerFile(currentContent.files, preferredFile);
  const manifestFileName = String(deployment?.deploymentConfig?.manifestFileName || 'appsscript');
  const currentVersionNumber = Number(deployment?.deploymentConfig?.versionNumber || 0);
  if (!currentVersionNumber) throw new Error('현재 deployment의 versionNumber를 확인하지 못했습니다.');
  const isWebApp = (deployment.entryPoints || []).some(entry => entry?.webApp || entry?.entryPointType === 'WEB_APP');
  if (!isWebApp) throw new Error('지정한 deployment가 웹앱 배포가 아닙니다.');

  const deployedContent = await requestJson(
    `${SCRIPT_API}/projects/${encodeURIComponent(scriptId)}/content?versionNumber=${currentVersionNumber}`,
    { token: accessToken },
  );
  const deployedTarget = selectServerFile(deployedContent.files, target.name);
  // Validate *all* files before checking alreadyDeployed or starting any write.
  // A malicious extra SERVER_JS cannot ride along with a pinned apps_script.gs.
  if (!dryRun||expectedVersion==='9.320') {
    try {
      assertGasProjectFileSet(currentContent.files, target.name, deployedContent.files);
    } catch (error) {
      // This read-only result cannot enter the content/version/deployment write paths.
      if (!dryRun || !String(error?.message).startsWith('GAS_PROJECT_MANIFEST_DRIFT:') ||
          !matchesSheetsV4Preflight({
            dryRun, releaseVersion: expectedVersion, workflowRef: process.env.GITHUB_WORKFLOW_REF,
            event: process.env.GITHUB_EVENT_NAME, runAttempt: process.env.GITHUB_RUN_ATTEMPT,
            releaseApproval: process.env.GAS_9320_RELEASE_APPROVAL,
            scriptId, deploymentId, deployment,
            publishedSource: deployedContent.files.find(file => file.name === 'appsscript')?.source,
            headSource: currentContent.files.find(file => file.name === 'appsscript')?.source,
          })) throw error;
      console.log('GAS_SHEETS_V4_PINNED_MANIFEST_VERIFIED_READ_ONLY');
    }
  }
  if(!dryRun||expectedVersion==='9.320'){
    // A partially failed release can leave gated project HEAD with an
    // uninstrumented web-app deployment. Verify BOTH, not just /exec.
    assertWriterGateReleaseTransition(deployedTarget.source,source);
    assertWriterGateReleaseTransition(target.source,source);
  }
  if(expectedVersion==='9.320')assertTradeSnapshot9320LivePrerequisites({
    publishedSource:deployedTarget.source,headSource:target.source,
    liveVerified:process.env.GAS_9320_LIVE_PREFLIGHT_VERIFIED==='true'
  });
  const releaseState=inspectGasReleaseState({headSource:target.source,publishedSource:deployedTarget.source});
  console.log(JSON.stringify(releaseState));
  // Runs before any content/version/deployment write, even when HEAD is already
  // the candidate. Full inventory/GET ledger checks are independent workflow gates.
  assertIssue8609289Prerequisites({
    version:expectedVersion,publishedVersion:releaseState.published.version,
    confirmedMigrated:process.env.GAS_9289_TRADE_V2_VERIFIED==='true',
    dryRun,diagnosticOnly:process.env.GAS_DEPLOY_DIAGNOSTIC_ONLY==='true'
  });
  assertIssue8609290Prerequisites({
    version:expectedVersion,publishedVersion:releaseState.published.version,
    liveGateVerified:process.env.GAS_9290_LIVE_GATE_VERIFIED==='true',
    dryRun,diagnosticOnly:process.env.GAS_DEPLOY_DIAGNOSTIC_ONLY==='true'
  });
  assertIssue8609291Prerequisites({
    version:expectedVersion,publishedVersion:releaseState.published.version,
    liveGateVerified:process.env.GAS_9291_LIVE_GATE_VERIFIED==='true',
    dryRun,diagnosticOnly:process.env.GAS_DEPLOY_DIAGNOSTIC_ONLY==='true'
  });
  assertIssue8609292Prerequisites({
    version:expectedVersion,publishedVersion:releaseState.published.version,
    liveCloseGateVerified:process.env.GAS_9292_LIVE_PREFLIGHT_VERIFIED==='true',
    dryRun,diagnosticOnly:process.env.GAS_DEPLOY_DIAGNOSTIC_ONLY==='true'
  });
  assertIssue7349293Prerequisites({
    version:expectedVersion,publishedVersion:releaseState.published.version,
    liveOrphanedCloseVerified:process.env.GAS_9293_LIVE_PREFLIGHT_VERIFIED==='true',
    dryRun,diagnosticOnly:process.env.GAS_DEPLOY_DIAGNOSTIC_ONLY==='true'
  });
  assertIssue7349294Prerequisites({
    version:expectedVersion,publishedVersion:releaseState.published.version,
    liveCloseOwnerVerified:process.env.GAS_9294_LIVE_PREFLIGHT_VERIFIED==='true',
    dryRun,diagnosticOnly:process.env.GAS_DEPLOY_DIAGNOSTIC_ONLY==='true'
  });
  if(expectedVersion==='9.309' && process.env.GAS_DEPLOY_DIAGNOSTIC_ONLY!=='true' && (releaseState.published.version!=='9.308'||process.env.GAS_9309_LIVE_PREFLIGHT_VERIFIED!=='true'))throw Error('GAS_9309_PUBLISHED_VERSION_OR_IDLE_GATE_UNVERIFIED');
  if(expectedVersion==='9.310' && process.env.GAS_DEPLOY_DIAGNOSTIC_ONLY!=='true' && (releaseState.published.version!=='9.309'||process.env.GAS_9310_LIVE_PREFLIGHT_VERIFIED!=='true'))throw Error('GAS_9310_PUBLISHED_VERSION_OR_IDLE_GATE_UNVERIFIED');
  if(expectedVersion==='9.319' && (releaseState.published.version!=='9.318'||process.env.GAS_9319_LIVE_PREFLIGHT_VERIFIED!=='true'))throw Error('GAS_9319_PUBLISHED_VERSION_OR_IDLE_GATE_UNVERIFIED');
  if(expectedVersion==='9.318' && process.env.GAS_DEPLOY_DIAGNOSTIC_ONLY!=='true' && (releaseState.published.version!=='9.317'||process.env.GAS_9318_LIVE_PREFLIGHT_VERIFIED!=='true'))throw Error('GAS_9318_PUBLISHED_VERSION_OR_IDLE_GATE_UNVERIFIED');
  if(expectedVersion==='9.317' && process.env.GAS_DEPLOY_DIAGNOSTIC_ONLY!=='true' && (releaseState.published.version!=='9.316'||process.env.GAS_9317_LIVE_PREFLIGHT_VERIFIED!=='true'))throw Error('GAS_9317_PUBLISHED_VERSION_OR_IDLE_GATE_UNVERIFIED');
  if(expectedVersion==='9.316' && process.env.GAS_DEPLOY_DIAGNOSTIC_ONLY!=='true' && (releaseState.published.version!=='9.315'||process.env.GAS_9316_LIVE_PREFLIGHT_VERIFIED!=='true'))throw Error('GAS_9316_PUBLISHED_VERSION_OR_IDLE_GATE_UNVERIFIED');
  if(expectedVersion==='9.315' && process.env.GAS_DEPLOY_DIAGNOSTIC_ONLY!=='true' && (releaseState.published.version!=='9.314'||process.env.GAS_9315_LIVE_PREFLIGHT_VERIFIED!=='true'))throw Error('GAS_9315_PUBLISHED_VERSION_OR_IDLE_GATE_UNVERIFIED');
  if(expectedVersion==='9.314' && process.env.GAS_DEPLOY_DIAGNOSTIC_ONLY!=='true' && (releaseState.published.version!=='9.313'||process.env.GAS_9314_LIVE_PREFLIGHT_VERIFIED!=='true'))throw Error('GAS_9314_PUBLISHED_VERSION_OR_IDLE_GATE_UNVERIFIED');
  if(expectedVersion==='9.308' && process.env.GAS_DEPLOY_DIAGNOSTIC_ONLY!=='true' && (releaseState.published.version!=='9.307'||process.env.GAS_9308_LIVE_PREFLIGHT_VERIFIED!=='true'))throw Error('GAS_9308_PUBLISHED_VERSION_OR_IDLE_GATE_UNVERIFIED');
  assertGas9307Prerequisites({version:expectedVersion,publishedVersion:releaseState.published.version,
    liveIdleVerified:process.env.GAS_9307_LIVE_PREFLIGHT_VERIFIED==='true',diagnosticOnly:process.env.GAS_DEPLOY_DIAGNOSTIC_ONLY==='true'});
  assertGas9306Prerequisites({version:expectedVersion,publishedVersion:releaseState.published.version,
    liveIdleVerified:process.env.GAS_9306_LIVE_PREFLIGHT_VERIFIED==='true',diagnosticOnly:process.env.GAS_DEPLOY_DIAGNOSTIC_ONLY==='true'});
  assertGas9305Prerequisites({version:expectedVersion,publishedVersion:releaseState.published.version,
    liveIdleVerified:process.env.GAS_9305_LIVE_PREFLIGHT_VERIFIED==='true',
    diagnosticOnly:process.env.GAS_DEPLOY_DIAGNOSTIC_ONLY==='true'});
  assertGas9304Prerequisites({version:expectedVersion,publishedVersion:releaseState.published.version,
    liveIdleVerified:process.env.GAS_9304_LIVE_PREFLIGHT_VERIFIED==='true',
    diagnosticOnly:process.env.GAS_DEPLOY_DIAGNOSTIC_ONLY==='true'});
  assertGas9303Prerequisites({version:expectedVersion,publishedVersion:releaseState.published.version,
    liveIdleVerified:process.env.GAS_9303_LIVE_PREFLIGHT_VERIFIED==='true',
    diagnosticOnly:process.env.GAS_DEPLOY_DIAGNOSTIC_ONLY==='true'});
  assertGas9302Prerequisites({version:expectedVersion,publishedVersion:releaseState.published.version,
    liveIdleVerified:process.env.GAS_9302_LIVE_PREFLIGHT_VERIFIED==='true',
    diagnosticOnly:process.env.GAS_DEPLOY_DIAGNOSTIC_ONLY==='true'});
  assertGas9301Prerequisites({version:expectedVersion,publishedVersion:releaseState.published.version,
    liveIdleVerified:process.env.GAS_9301_LIVE_PREFLIGHT_VERIFIED==='true',
    diagnosticOnly:process.env.GAS_DEPLOY_DIAGNOSTIC_ONLY==='true'});
  assertGas9300Prerequisites({version:expectedVersion,publishedVersion:releaseState.published.version,
    liveIdleVerified:process.env.GAS_9300_LIVE_PREFLIGHT_VERIFIED==='true',
    diagnosticOnly:process.env.GAS_DEPLOY_DIAGNOSTIC_ONLY==='true'});
  assertGas9298Prerequisites({version:expectedVersion,publishedVersion:releaseState.published.version,
    liveIdleVerified:process.env.GAS_9298_LIVE_PREFLIGHT_VERIFIED==='true',
    diagnosticOnly:process.env.GAS_DEPLOY_DIAGNOSTIC_ONLY==='true'});
  assertIssue7349297Prerequisites({version:expectedVersion,publishedVersion:releaseState.published.version,
    liveIdleVerified:process.env.GAS_9297_LIVE_PREFLIGHT_VERIFIED==='true',
    diagnosticOnly:process.env.GAS_DEPLOY_DIAGNOSTIC_ONLY==='true'});
  assertIssue7349296Prerequisites({version:expectedVersion,publishedVersion:releaseState.published.version,
    liveIdleVerified:process.env.GAS_9296_LIVE_PREFLIGHT_VERIFIED==='true',
    diagnosticOnly:process.env.GAS_DEPLOY_DIAGNOSTIC_ONLY==='true'});
  assertIssue7349295Prerequisites({
    version:expectedVersion,publishedVersion:releaseState.published.version,
    liveIdleVerified:process.env.GAS_9295_LIVE_PREFLIGHT_VERIFIED==='true',
    dryRun,diagnosticOnly:process.env.GAS_DEPLOY_DIAGNOSTIC_ONLY==='true'
  });
  if(!dryRun && (!releaseState.head.approved || !releaseState.published.approved))throw Error('GAS_RELEASE_STATE_UNAPPROVED');
  if(!dryRun && process.env.GAS_DEPLOY_DIAGNOSTIC_ONLY!=='true')
    assertFirstWriterGateCutoverSafe(deployedTarget.source,source);
  if(process.env.GAS_DEPLOY_DIAGNOSTIC_ONLY==='true')return releaseState;
  const alreadyDeployed = sameSource(deployedTarget.source, source) && sameSource(target.source, source);

  console.log(`GAS 자동배포 사전확인 · version=${expectedVersion} · file=${target.name} · currentDeploymentVersion=${currentVersionNumber} · dryRun=${dryRun}`);
  if (alreadyDeployed) {
    const webAppCheck = await verifyWebApp(webAppUrl, env('GAS_ACCESS_TOKEN', { required: false }), expectedVersion);
    const automation=await runBackfillStatus({url:webAppUrl,token:env('GAS_ACCESS_TOKEN')});
    if(automation.gasVersion!==expectedVersion)throw Error('GAS_AUTOMATION_VERSION_MISMATCH');
    console.log(`배포 생략 · 현재 웹앱 deployment가 이미 GAS v${expectedVersion} 소스와 일치하며 운영 endpoint 검증도 통과했습니다.`);
    return { deployed: false, alreadyDeployed: true, version: expectedVersion, deploymentVersion: currentVersionNumber, webAppCheck };
  }
  if (dryRun) {
    console.log('dry-run 완료 · 실제 프로젝트/버전/deployment는 변경하지 않았습니다.');
    return { deployed: false, dryRun: true, version: expectedVersion, deploymentVersion: currentVersionNumber };
  }

  const candidateFiles=buildUpdatedFiles(currentContent.files,target.name,source);
  let newVersionNumber=0,mutationStarted=false,stage='CONTENT_WRITE';
  try {
  await checkCurrentMain();
  mutationStarted=true;
  if (!sameSource(target.source, source)) {
    const files = buildUpdatedFiles(currentContent.files, target.name, source);
    await requestJson(`${SCRIPT_API}/projects/${encodeURIComponent(scriptId)}/content`, {
      method: 'PUT',
      token: accessToken,
      body: { files },
    });
    console.log(`HEAD 코드 갱신 완료 · ${target.name}`);
  } else {
    console.log('Apps Script HEAD는 이미 저장소 소스와 일치 · updateContent 생략');
  }

  stage='VERSION_CREATE';
  const version = await requestJson(`${SCRIPT_API}/projects/${encodeURIComponent(scriptId)}/versions`, {
    method: 'POST',
    token: accessToken,
    body: { description: `GitHub ${sha} · GAS v${expectedVersion}` },
  });
  newVersionNumber = Number(version.versionNumber || 0);
  if (!newVersionNumber) throw new Error('새 Apps Script versionNumber를 확인하지 못했습니다.');

  // Never publish a version we did not inspect. Another GAS editor may
  // alter HEAD between our content GET/PUT and versions POST.
  stage='VERSION_READBACK';
  const createdVersionContent = await requestJson(
    `${SCRIPT_API}/projects/${encodeURIComponent(scriptId)}/content?versionNumber=${newVersionNumber}`,
    { token: accessToken },
  );
  assertGasCreatedVersionReady(createdVersionContent.files, target.name, source, deployedContent.files);
  await checkCurrentMain();

  stage='DEPLOYMENT_WRITE';
  await requestJson(`${SCRIPT_API}/projects/${encodeURIComponent(scriptId)}/deployments/${encodeURIComponent(deploymentId)}`, {
    method: 'PUT',
    token: accessToken,
    body: {
      deploymentConfig: {
        scriptId,
        versionNumber: newVersionNumber,
        manifestFileName,
        description: `GitHub ${sha} · GAS v${expectedVersion}`,
      },
    },
  });

  stage='DEPLOYMENT_READBACK';
  await verifyDeploymentVersionWithRetry({
    readDeployment: () => requestJson(
      `${SCRIPT_API}/projects/${encodeURIComponent(scriptId)}/deployments/${encodeURIComponent(deploymentId)}`,
      { token: accessToken }),
    expectedVersion: newVersionNumber,
    previousVersion: currentVersionNumber,
  });

  stage='WEBAPP_VERIFY';
  const webAppCheck = await verifyWebApp(webAppUrl, env('GAS_ACCESS_TOKEN', { required: false }), expectedVersion);
  stage='AUTOMATION_VERIFY';
  if(['9.298','9.300','9.301','9.302','9.303','9.304','9.305','9.306','9.307','9.308','9.309','9.310','9.311','9.312','9.313','9.314','9.315','9.316','9.317','9.318','9.319','9.320'].includes(expectedVersion)){
   console.log(JSON.stringify(webAppCheck.integrityReadback));
  }else if(expectedVersion==='9.297'){
   console.log(JSON.stringify(webAppCheck.navReadback));
  }else if(expectedVersion==='9.296'){
   console.log(JSON.stringify(webAppCheck.utf8Readback));
  }else if(expectedVersion==='9.295'){
   const fresh=await verifyGas9295PostdeployWithRetry({
     verify:()=>verifyGas9295ReleaseReadOnly({
       url:webAppUrl,token:env('GAS_ACCESS_TOKEN'),expectedVersion:'9.295'
     })
   });
   console.log(JSON.stringify(fresh));
  }else if(expectedVersion==='9.294'){
   const fresh=await verifyGas9294PostDeployWithRetry({
     verify:()=>verifyGas9294PostDeploy({url:webAppUrl,token:env('GAS_ACCESS_TOKEN')})
   });
   console.log(JSON.stringify(fresh));
  }else if(expectedVersion==='9.293'){
   const fresh=await verifyGas9293PostDeployWithRetry({
     verify:()=>verifyGas9293PostDeploy({
       url:webAppUrl,token:env('GAS_ACCESS_TOKEN')
     })
   });
   console.log(JSON.stringify(fresh));
  }else if(expectedVersion==='9.292'){
   const fresh=await verifyGas9292PostDeploy({
     url:webAppUrl,token:env('GAS_ACCESS_TOKEN')
   });
   console.log(JSON.stringify(fresh));
  }else if(expectedVersion==='9.291'){
   const stable=await verifyGas9291LightweightConvergence({
     verify:()=>verifyGas9291PostDeploy({
       url:webAppUrl,token:env('GAS_ACCESS_TOKEN')
     })
   });
   console.log(JSON.stringify({kind:'GAS_9291_LIGHTWEIGHT_ENDPOINT_CONVERGED',
     publishedSettingsVersionConfirmed:true,ledgerV2Confirmed:true,
     writerGateIdleConfirmed:true,heavyAutomationStatusDeferred:true,
     fullSnapshotIntegrityVerifiedPredeployOnly:true,
     attempts:stable.attempts}));
  }else{
   const stable=await verifyAutomationVersionConvergence({
     readAutomation:()=>runBackfillStatus({url:webAppUrl,token:env('GAS_ACCESS_TOKEN')}),
     readSettings:()=>verifyWebApp(webAppUrl,env('GAS_ACCESS_TOKEN',{required:false}),expectedVersion),
     expectedVersion,previousVersion:releaseState.published.version
   });
   console.log(JSON.stringify({kind:'GAS_RELEASE_ENDPOINT_CONVERGED',
     automationVersionConfirmed:true,settingsVersionConfirmed:true,
     attempts:stable.attempts}));
  }
  console.log(`GAS 자동배포 완료 · GAS v${expectedVersion} · Apps Script version=${newVersionNumber} · webApp=verified`);
  return { deployed: true, version: expectedVersion, deploymentVersion: newVersionNumber, webAppCheck };
  } catch(error) {
    console.log(JSON.stringify(summarizeGasReleaseFailure(error,stage)));
    if(!mutationStarted)throw error;
    try{
      await rollbackGasCode({beforeFiles:currentContent.files,candidateFiles,beforeDeployment:deployment,
        beforePublishedFiles:deployedContent.files,newVersion:newVersionNumber,
        readFiles:async()=> (await requestJson(`${SCRIPT_API}/projects/${encodeURIComponent(scriptId)}/content`,{token:accessToken})).files,
        writeFiles:files=>requestJson(`${SCRIPT_API}/projects/${encodeURIComponent(scriptId)}/content`,{method:'PUT',token:accessToken,body:{files}}),
        readDeployment:()=>requestJson(`${SCRIPT_API}/projects/${encodeURIComponent(scriptId)}/deployments/${encodeURIComponent(deploymentId)}`,{token:accessToken}),
        writeDeployment:deploymentConfig=>requestJson(`${SCRIPT_API}/projects/${encodeURIComponent(scriptId)}/deployments/${encodeURIComponent(deploymentId)}`,{method:'PUT',token:accessToken,body:{deploymentConfig}})});
    }catch(rollbackError){
      const reason=String(rollbackError?.message||'');
      console.log(JSON.stringify({kind:'GAS_ROLLBACK_VERIFICATION_FAILURE',
        reason:['GAS_ROLLBACK_CONCURRENT_CHANGE','GAS_ROLLBACK_UNVERIFIED',
          'GAS_ROLLBACK_READBACK_INVALID','GAS_GATE_REMOVAL_ROLLBACK_BLOCKED']
          .includes(reason)?reason:'OTHER_UNVERIFIED'}));
      throw Error('GAS_RELEASE_FAILED_ROLLBACK_UNVERIFIED');
    }
    throw Error('GAS_RELEASE_FAILED_ROLLBACK_VERIFIED');
  }
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  deploy().catch(error => {
    console.error(`❌ GAS 자동배포 실패: ${error.message}`);
    process.exitCode = 1;
  });
}
