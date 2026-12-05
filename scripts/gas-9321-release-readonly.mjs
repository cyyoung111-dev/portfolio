// 9.321 candidate evidence only. No change to the publisher, triggers or write gates.
import {pathToFileURL} from 'node:url';
import {inspect1551Project} from './gas-1551-release-preflight-readonly.mjs';
import {fetchGoogleAuditToken} from './audit-published-gas-gate-readonly.mjs';
import {deploymentIdFromWebAppUrl} from './deploy-gas.mjs';
import {validateWebAppUrl} from './diagnose-krx-operational.mjs';
import {runBackfillStatus} from './diagnose-backfill-status.mjs';
import {classifyReleaseAutomationStatus} from './issue734-gas9295-release-readonly.mjs';
import {assertReleaseVersionGateAfterHash,readReleaseVersionGate,verifyGas9298ReleaseReadOnly} from './gas9298-release-readonly.mjs';

const VERSION='9.321', LIVE='9.319';
const SOURCE='abe5d9968bc20f359eebf03b238befad0e22dd0f';
const ROLLBACK='bb3034c4689379bb8c035fe8287e8de76fe6a829';
const REPO='cyyoung111-dev/portfolio', WORKFLOW=REPO+'/.github/workflows/gas-9321-release-readonly.yml@refs/heads/main';
const limits=Object.freeze({publishAuthorized:false,activationAuthorized:false,
 releaseReady:false,financeWrites:0,gasWrites:0,triggerChanges:0});
const metadataOk=x=>x?.status==='OBSERVED'&&x.reason==='PINNED_SETTINGS_DIFFER_BY_SHEETS_V4_REVIEW_ONLY'&&
 x.productionVersion===LIVE&&x.settingsVerifiedReadOnly===true&&x.exactCandidate===SOURCE&&
 x.exactRollback===ROLLBACK&&x.publishAuthorized===false&&x.activationAuthorized===false&&x.gasWrites===0&&x.financeWrites===0;
const runtimeOk=x=>x?.status==='VERIFIED'&&x.mode==='pre'&&x.version===LIVE&&x.tradeV2HashVerified===true&&
 x.writerGateMode==='OPEN'&&x.activeCount===0&&x.pendingCount===0&&x.tradeSnapshotDeferredCount===0&&
 x.financeWrites===0&&x.gasDeployments===0&&Number.isSafeInteger(x.tradeRows)&&x.tradeRows>=0;
const denied=reason=>({status:'BLOCKED',reason,reviewVersion:VERSION,...limits});
const fixedReasons=new Map([
 ['GAS9295_READONLY_WRITER_ACTIVE','WRITER_ACTIVE'],['GAS9298_LEDGER_VERSION_UNVERIFIED_ACTIVE_WRITER','WRITER_ACTIVE'],
 ['GAS9298_LEDGER_VERSION_UNVERIFIED_RETIREMENT_STATE','WRITER_RECONCILIATION_PENDING'],
 ['GAS9295_READONLY_AUTOMATION_STATUS_UNVERIFIED','AUTOMATION_OR_QUEUE_UNVERIFIED'],
 ['GAS9295_READONLY_PENDING_FINANCIAL_RECOVERY','SNAPSHOT_QUEUE_PENDING'],
 ['GAS9295_READONLY_CLOSE_OR_WORKER_ACTIVE','CLOSE_OR_WORKER_ACTIVE'],
 ['GAS9295_READONLY_WRITER_RECONCILIATION_PENDING','WRITER_RECONCILIATION_PENDING'],
 ['GAS9321_NO_READ_RETRY','READ_INCOMPLETE_NO_RETRY'],
]);

export function assert9321Dispatch(env) {
 if(env?.GITHUB_REPOSITORY!==REPO||env.GITHUB_REF!=='refs/heads/main'||env.GITHUB_WORKFLOW_REF!==WORKFLOW||
    env.GITHUB_EVENT_NAME!=='workflow_dispatch'||env.GITHUB_RUN_ATTEMPT!=='1'||env.GAS_PREFLIGHT_OPERATION!=='read-only')
  throw Error('GAS9321_READ_ONLY_DISPATCH_REQUIRED');
}

// Some established environments register only the canonical /exec URL.
// Derive only its exact ID when the separate variable is unset, and send the
// same resolved ID to both the project metadata check and the runtime reader.
export function resolve9321Endpoint({url,deploymentId}={}) {
 let endpoint;
 try {endpoint=new URL(validateWebAppUrl(url));}
 catch {throw Error('GAS9321_ENDPOINT_UNVERIFIED');}
 const fromUrl=deploymentIdFromWebAppUrl(endpoint.href);
 if(endpoint.origin!=='https://script.google.com'||!/^[A-Za-z0-9_-]{15,160}$/.test(fromUrl))
  throw Error('GAS9321_ENDPOINT_UNVERIFIED');
 if(deploymentId!==undefined&&deploymentId!==null&&typeof deploymentId!=='string')
  throw Error('GAS9321_ENDPOINT_UNVERIFIED');
 const configured=deploymentId?.trim()||'';
 if(configured&&configured!==fromUrl)throw Error('GAS9321_ENDPOINT_UNVERIFIED');
 return {url:endpoint.href,deploymentId:fromUrl};
}

// Restrict the inherited read-only verifier to this exact deployment and action set.
// Never run getSettings (it can settle a pending deletion), or send write actions.
export function bind9321RuntimeRead({url,deploymentId,fetchImpl=fetch}={}) {
 const base=new URL(validateWebAppUrl(url));
 if(!deploymentId||deploymentIdFromWebAppUrl(base.href)!==deploymentId||
    !base.pathname.endsWith('/exec')||base.search||base.hash)throw Error('GAS9321_ENDPOINT_UNVERIFIED');
 return async (input,options={})=>{
  const u=new URL(input);
  const method=options.method;
  const same=u.origin===base.origin&&u.pathname===base.pathname&&!u.username&&!u.password&&!u.hash;
  const queryAction=u.searchParams.get('action');
  const getOk=method==='GET'&&queryAction==='getWriterGateStatus'&&!options.body&&
    u.searchParams.getAll('action').length===1&&u.searchParams.getAll('accessToken').length===1&&u.searchParams.size===2;
  const postOk=method==='POST'&&!u.search&&options.body instanceof URLSearchParams&&
    ['getTrades','getAutomationStatus','previewTradeLedgerV2Migration'].includes(options.body.get('action'))&&
    options.body.getAll('action').length===1&&options.body.getAll('accessToken').length===1&&options.body.size===2;
  if(!same||(!getOk&&!postOk))throw Error('GAS9321_READ_ACTION_DENIED');
  return fetchImpl(input,options);
 };
}

const queueReasons=new Set(['MODE_NOT_READ_ONLY','GAS_VERSION_NOT_READY','TRIGGER_NOT_READY',
 'LEDGER_WRITE_NOT_VERIFIED','SNAPSHOT_REBUILD_PENDING','SNAPSHOT_REBUILD_CURSOR_UNVERIFIED',
 'SNAPSHOT_DEFERRED_COUNT_UNVERIFIED','PENDING_COUNT_UNVERIFIED','CLOSE_STATUS_UNVERIFIED',
 'SNAPSHOT_DEFERRED_PENDING','PENDING_BACKFILL']);
const writerClasses=new Set(['doGet','doPost','runDailyPortfolioClose1900','runDailyFundValuations',
 'runPortfolioCloseWatchdog2030','runPendingTradeSnapshotRebuild','runPortfolioHistoricalBackfill2240',
 'runDeferredFundAfterPortfolioCloseFailure','refreshEtfDividends','OTHER']);
const writerStates=new Set(['TERMINAL_RECEIPT_RECORDED','EVIDENCE_INCOMPLETE',
 'RECENT_WITHOUT_RECEIPT','AGED_WITHOUT_RECEIPT']);
const count=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max?n:null;
function exactDay(day){
 if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day))return null;
 const d=new Date(day+'T00:00:00Z');
 return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===day?day:null;
}
function sanitizeConcurrentQueue(row) {
 if(row?.kind!=='GAS_RELEASE_AUTOMATION_STATUS_SECONDARY_READONLY'||row.version!==LIVE||
    !Array.isArray(row.reasons)||row.reasons.length>queueReasons.size||row.reasons.some(v=>!queueReasons.has(v)))return null;
 return {rebuildFrom:exactDay(row.pendingSince),deferredCount:count(row.deferredCount,600),
  pendingCount:count(row.pendingCount,600),reasons:[...new Set(row.reasons)]};
}
function sanitizeActiveWriter(error){
 const entries=error?.writerOwnerEvidence,n=count(error?.activeCount,24);
 if(n===null||!Array.isArray(entries)||entries.length!==n)return null;
 return {activeCount:n,owners:entries.map(o=>({
  writerClass:writerClasses.has(o?.writerClass)?o.writerClass:'OTHER',
  ageMinutes:count(o?.ageMinutes,525600),
  terminalReceiptPresent:typeof o?.terminalReceiptPresent==='boolean'?o.terminalReceiptPresent:null,
  state:writerStates.has(o?.state)?o.state:'EVIDENCE_INCOMPLETE'
 })),currentExecutionProven:false};
}

export async function assess9321ReadOnly({readMetadata,readRuntime,readStatus,readGate,clock=Date.now}={}) {
 let concurrentQueue=null;
 const reportBlockedAutomation=row=>{const queue=sanitizeConcurrentQueue(row);if(queue)concurrentQueue=queue;};
 const start=clock();
 const fresh=()=>{const at=clock();return Number.isSafeInteger(start)&&Number.isSafeInteger(at)&&at>=start&&at-start<=120000;};
 try {
  if(!metadataOk(await readMetadata()))return denied('PINNED_SETTINGS_OR_SOURCE_UNVERIFIED');
  if(!fresh())return denied('EVIDENCE_EXPIRED');
  if(!runtimeOk(await readRuntime({reportBlockedAutomation})))return denied('RUNTIME_INTEGRITY_UNVERIFIED');
  if(!fresh())return denied('EVIDENCE_EXPIRED');
  if(!metadataOk(await readMetadata()))return denied('PINNED_SETTINGS_CHANGED_DURING_READ');
  if(!fresh())return denied('EVIDENCE_EXPIRED');
  const status=await readStatus();
  if(status?.gasVersion!==LIVE)return denied('RUNTIME_VERSION_UNVERIFIED');
  if(classifyReleaseAutomationStatus(status).reasons.length||
    status.tradeSnapshotDeferredCount!==0||status.pendingCount!==0)
   return denied('AUTOMATION_OR_QUEUE_UNVERIFIED');
  if(!['NORMAL','WARNING'].includes(status.overallStatus)||
    status.close.stage!=='COMPLETE'||status.close.fundState==='IN_PROGRESS'||
    status.tradeSnapshotWorkerRuntimeAssessment!=='NOT_RUNNING')
   return denied('CLOSE_OR_WORKER_UNVERIFIED');
  if(!fresh())return denied('EVIDENCE_EXPIRED');
  assertReleaseVersionGateAfterHash(await readGate(),LIVE);
  if(!fresh())return denied('EVIDENCE_EXPIRED');
  return {status:'EVIDENCE_VERIFIED',reason:'READ_ONLY_NOT_DEPLOY_PERMISSION',reviewVersion:VERSION,
   productionVersion:LIVE,exactCandidate:SOURCE,exactRollback:ROLLBACK,
   settingsVerifiedReadOnly:true,writerIdleObserved:true,emptyQueueObserved:true,ledgerMatchObserved:true,
   allTriggerOwnersVerified:false,...limits};
 }catch(e){
  const reason=fixedReasons.get(e?.message)??'PREFLIGHT_EVIDENCE_UNVERIFIED';
  const result=denied(reason);
  if(['WRITER_ACTIVE','WRITER_RECONCILIATION_PENDING','READ_INCOMPLETE_NO_RETRY'].includes(reason)){
   if(concurrentQueue)result.snapshotQueueObserved=concurrentQueue;
   const writer=sanitizeActiveWriter(e);
   if(writer)result.writerGateObserved=writer;
  }
  return result;
 }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try {
  assert9321Dispatch(process.env);
  const {url,deploymentId}=resolve9321Endpoint({url:process.env.GAS_WEB_APP_URL,
   deploymentId:process.env.GAS_DEPLOYMENT_ID});
  const fetchImpl=bind9321RuntimeRead({url,deploymentId});
  const token=process.env.GAS_ACCESS_TOKEN;
  if(typeof token!=='string'||token.length<12)throw Error('GAS9321_AUTH_MISSING');
  const accessToken=await fetchGoogleAuditToken({clasprc:process.env.CLASPRC_JSON});
  const readMetadata=()=>inspect1551Project({scriptId:process.env.GAS_SCRIPT_ID,deploymentId,
   serverName:process.env.GAS_SERVER_FILE_NAME,accessToken});
  // The existing 9.320 pre-mode verifies its predecessor, exactly 9.319.
  // This reuses only that production baseline proof, not any 9.320 candidate permission.
  const readRuntime=({reportBlockedAutomation})=>verifyGas9298ReleaseReadOnly({url,token,fetchImpl,mode:'pre',candidateVersion:'9.320',reportBlockedAutomation,
   delay:async()=>{throw Error('GAS9321_NO_READ_RETRY');}});
  const out=await assess9321ReadOnly({readMetadata,readRuntime,
   readStatus:()=>runBackfillStatus({url,token,fetchImpl}),readGate:()=>readReleaseVersionGate({url,token,fetchImpl})});
  console.log(JSON.stringify(out));
  if(out.status!=='EVIDENCE_VERIFIED')process.exitCode=2;
 }catch(e) {
  console.log(JSON.stringify(denied(e?.message==='GAS9321_ENDPOINT_UNVERIFIED'?
   'OPERATING_ENDPOINT_UNVERIFIED':'READ_ONLY_ENTRY_UNVERIFIED')));
  process.exitCode=2;
 }
}
