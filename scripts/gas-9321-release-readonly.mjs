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
 if(!['GAS_RELEASE_AUTOMATION_STATUS_SECONDARY_READONLY','GAS_RELEASE_AUTOMATION_STATUS_BLOCKER_READONLY',
    'GAS_RELEASE_AUTOMATION_STATUS_FINAL_READONLY'].includes(row?.kind)||row.version!==LIVE||
    !Array.isArray(row.reasons)||row.reasons.length>queueReasons.size||row.reasons.some(v=>!queueReasons.has(v)))return null;
 const trusted=row.kind==='GAS_RELEASE_AUTOMATION_STATUS_SECONDARY_READONLY'||row.readOnlyModeVerified===true;
 return {rebuildFrom:trusted?exactDay(row.pendingSince):null,deferredCount:trusted?count(row.deferredCount,600):null,
  pendingCount:trusted?count(row.pendingCount,600):null,reasons:[...new Set(row.reasons)]};
}
function summarizeFinalAutomation(status,{reasons,pendingSince}) {
 const deferred=count(status.tradeSnapshotDeferredCount,600), pending=count(status.pendingCount,600);
 return sanitizeConcurrentQueue({kind:'GAS_RELEASE_AUTOMATION_STATUS_FINAL_READONLY',version:LIVE,
  readOnlyModeVerified:status.mode==='READ_ONLY',pendingSince,deferredCount:deferred,pendingCount:pending,
  reasons:[...reasons,...(deferred>0?['SNAPSHOT_DEFERRED_PENDING']:[]),...(pending>0?['PENDING_BACKFILL']:[])]});
}
function summarizeCloseState(status) {
 const pick=(value,allowed)=>allowed.includes(value)?value:'UNKNOWN';
 return {overallStatus:pick(status?.overallStatus,['NORMAL','WARNING','ERROR','INCOMPLETE','NEVER_RUN']),
  closeStage:pick(status?.close?.stage,['PRICE','FUND','FUND_PENDING','COMPLETE','ERROR']),
  fundState:pick(status?.close?.fundState,['DONE','ERROR','UNKNOWN_LEGACY','TIMEOUT_SUSPECTED','IN_PROGRESS']),
  workerAssessment:pick(status?.tradeSnapshotWorkerRuntimeAssessment,
   ['NOT_RUNNING','RUNNING_RECENT_UNCONFIRMED','RUNNING_START_UNAVAILABLE',
    'FUTURE_START_UNVERIFIED','STALE_RUNNING_TIMEOUT_SUSPECTED','NO_CHECKPOINT'])};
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
 let concurrentQueue=null, initialWriter=null, stage='METADATA_INITIAL';
 const reportBlockedAutomation=row=>{
  const queue=sanitizeConcurrentQueue(row);
  if(!queue)return;
  concurrentQueue=queue;
  if(row.kind==='GAS_RELEASE_AUTOMATION_STATUS_BLOCKER_READONLY'&&row.initialWriterCount===0)
   initialWriter={activeCount:0,owners:[],currentExecutionProven:false};
 };
 const blocked=(reason,{queue=concurrentQueue,writer=initialWriter,close=null}={})=>{
  const out={...denied(reason),diagnosticStage:stage};
  if(queue)out.snapshotQueueObserved=queue;
  if(writer){
   out.writerGateObserved=writer;
   out.writerObservationStage=stage==='WRITER_GATE_RECHECK'?'WRITER_GATE_RECHECK':'RUNTIME_INITIAL';
  }
  if(close)out.closeStateObserved=close;
  return out;
 };
 const start=clock();
 const fresh=()=>{const at=clock();return Number.isSafeInteger(start)&&Number.isSafeInteger(at)&&at>=start&&at-start<=120000;};
 try {
  if(!metadataOk(await readMetadata()))return denied('PINNED_SETTINGS_OR_SOURCE_UNVERIFIED');
  if(!fresh())return denied('EVIDENCE_EXPIRED');
  stage='RUNTIME_INITIAL';
  if(!runtimeOk(await readRuntime({reportBlockedAutomation})))return blocked('RUNTIME_INTEGRITY_UNVERIFIED');
  initialWriter={activeCount:0,owners:[],currentExecutionProven:false};
  if(!fresh())return denied('EVIDENCE_EXPIRED');
  stage='METADATA_RECHECK';
  if(!metadataOk(await readMetadata()))return denied('PINNED_SETTINGS_CHANGED_DURING_READ');
  if(!fresh())return denied('EVIDENCE_EXPIRED');
  stage='AUTOMATION_RECHECK';
  const status=await readStatus();
  if(status?.gasVersion!==LIVE)return denied('RUNTIME_VERSION_UNVERIFIED');
  const classification=classifyReleaseAutomationStatus(status);
  concurrentQueue=summarizeFinalAutomation(status,classification);
  if(classification.reasons.length||status.tradeSnapshotDeferredCount!==0||status.pendingCount!==0)
   return blocked('AUTOMATION_OR_QUEUE_UNVERIFIED');
  if(!['NORMAL','WARNING'].includes(status.overallStatus)||
    status.close.stage!=='COMPLETE'||status.close.fundState==='IN_PROGRESS'||
    status.tradeSnapshotWorkerRuntimeAssessment!=='NOT_RUNNING')
   return blocked('CLOSE_OR_WORKER_UNVERIFIED',{close:summarizeCloseState(status)});
  if(!fresh())return denied('EVIDENCE_EXPIRED');
  stage='WRITER_GATE_RECHECK';
  assertReleaseVersionGateAfterHash(await readGate(),LIVE);
  if(!fresh())return denied('EVIDENCE_EXPIRED');
  return {status:'EVIDENCE_VERIFIED',reason:'READ_ONLY_NOT_DEPLOY_PERMISSION',reviewVersion:VERSION,
   productionVersion:LIVE,exactCandidate:SOURCE,exactRollback:ROLLBACK,
   settingsVerifiedReadOnly:true,writerIdleObserved:true,emptyQueueObserved:true,ledgerMatchObserved:true,
   allTriggerOwnersVerified:false,...limits};
 }catch(e){
  const reason=fixedReasons.get(e?.message)??'PREFLIGHT_EVIDENCE_UNVERIFIED';
  if(['WRITER_ACTIVE','WRITER_RECONCILIATION_PENDING','READ_INCOMPLETE_NO_RETRY',
      'AUTOMATION_OR_QUEUE_UNVERIFIED','SNAPSHOT_QUEUE_PENDING','CLOSE_OR_WORKER_ACTIVE'].includes(reason)){
   const writer=sanitizeActiveWriter(e)??(stage==='WRITER_GATE_RECHECK'?null:initialWriter);
   return blocked(reason,{writer});
  }
  return denied(reason);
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
  const readRuntime=({reportBlockedAutomation})=>verifyGas9298ReleaseReadOnly({url,token,fetchImpl,mode:'pre',candidateVersion:'9.320',reportBlockedAutomation,detailedAutomationBlockers:true,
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
