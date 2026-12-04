// Issue #507: inventory ALL deployments of one GAS project, using REST GET only.
// This intentionally does NOT prove that old deployments, processes or other
// project accounts have stopped. No deployment/content/run/Sheet mutation.
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {fetchGoogleAuditToken} from './audit-published-gas-gate-readonly.mjs';
import {deploymentIdFromWebAppUrl,assertGasReleaseReady} from './deploy-gas.mjs';
import {classifyPublishedGateSource} from './audit-published-gas-gate-readonly.mjs';
import {scanDeploymentReferences,loadTrackedRuntimeSources} from './issue507-deployment-reference-analysis.mjs';

const ROOT='https://script.googleapis.com/v1/projects/';
const ERROR=/^ISSUE507_DEPLOYMENT_INVENTORY_[A-Z_]+$/;
const ID=/^[-A-Za-z0-9_]{8,160}$/;
// Apps Script creates one special HEAD deployment, which does not refer
// to an immutable positive versionNumber. It is not a release approval.
const HEAD_ID='HEAD';
// Owner-confirmed by matching the Google API deployment and Test deployments UI.
// SHA-256(scriptId + '/' + deploymentId) pins one test-only HEAD identity;
// arbitrary versionless/epoch deployments remain quarantined.
const VERIFIED_TEST_HEAD_FINGERPRINT='9bff55d4bbdcc13bc68404c2ff76f294677ae3f5df44b341d223f32376dc0635';
function matchesVerifiedTestHead(d,scriptId,expectedId,approvedFingerprint){
 const id=d?.deploymentId,config=d?.deploymentConfig,points=d?.entryPoints;
 if(typeof id!=='string'||id===expectedId||
    typeof approvedFingerprint!=='string'||!/^[0-9a-f]{64}$/.test(approvedFingerprint))
  return false;
 if(!config||config.scriptId!==scriptId||
    Object.prototype.hasOwnProperty.call(config,'versionNumber')||
    config.manifestFileName!=='appsscript'||
    (config.description!==undefined&&config.description!=='')||
    d.updateTime!=='1970-01-01T00:00:00Z'||
    !Array.isArray(points)||points.length!==1||
    points[0]?.entryPointType!=='WEB_APP'||
    points[0]?.webApp?.url!=='https://script.google.com/macros/s/'+id+'/exec'||
    points[0]?.webApp?.entryPointConfig?.access!=='ANYONE_ANONYMOUS'||
    points[0]?.webApp?.entryPointConfig?.executeAs!=='USER_DEPLOYING')
  return false;
 return createHash('sha256').update(scriptId+'/'+id).digest('hex')===approvedFingerprint;
}
// Archived v335 description observed in the owner's UI. A matching label is
// only a triage hint; it NEVER establishes deployment identity or release safety.
const UI_ARCHIVED_V335_DESCRIPTION='GitHub 878709c0731d';
const MAX_PAGES=10;
const PAGE_SIZE=50;
const KNOWN_TYPES=new Set(['WEB_APP','EXECUTION_API','ADD_ON']);
const WEB_ACCESS=new Set(['MYSELF','DOMAIN','ANYONE','ANYONE_ANONYMOUS']);
const WEB_EXECUTE_AS=new Set(['USER_ACCESSING','USER_DEPLOYING']);
const validId=value=>typeof value==='string'&&ID.test(value);
function fail(reason){throw Error('ISSUE507_DEPLOYMENT_INVENTORY_'+reason);}
// Lexical signals only. Source may be dynamic/minified, and text may be in
// comments/strings. Positive matches are TRIAGE HINTS, not reachable paths;
// negative matches NEVER establish a read-only/safe script.
export function inspectUnreviewedGasSourceSignals(source){
 if(typeof source!=='string'||source.length<1000||source.length>1400000)
  fail('SOURCE_SIGNAL_INPUT_UNVERIFIED');
 const patterns={
  webGet:/\b(?:function\s+doGet\s*\(|(?:var|const|let)\s+doGet\s*=|doGet\s*:\s*function)/,
  webPost:/\b(?:function\s+doPost\s*\(|(?:var|const|let)\s+doPost\s*=|doPost\s*:\s*function)/,
  sheetWrite:/\.(?:setValues?|appendRow|clearContent|deleteRows?|insertRows?|copyTo)\s*\(/,
  propertyWrite:/\.(?:setProperties|setProperty|deleteProperty|deleteAllProperties)\s*\(/,
  triggerMutation:/\bScriptApp\s*\.\s*(?:newTrigger|deleteTrigger)\s*\(/,
  outboundFetch:/\bUrlFetchApp\s*\.\s*fetch(?:All)?\s*\(/
 };
 return Object.fromEntries(Object.entries(patterns).map(([k,re])=>[k,re.test(source)]));
}
function classify(entry){
 const type=entry?.entryPointType;
 return typeof type==='string'&&KNOWN_TYPES.has(type)?type:'OTHER';
}
async function fetchPage(url,token,fetchImpl,maxChars=250000){
 let res;
 try{res=await fetchImpl(url,{method:'GET',headers:{
  Authorization:'Bearer '+token,Accept:'application/json'
 },redirect:'error',signal:AbortSignal.timeout(16000)});}
 catch{fail('NETWORK_UNVERIFIED');}
 if(res?.status===401||res?.status===403)fail('PERMISSION_UNVERIFIED');
 if(!res?.ok)fail('HTTP_UNVERIFIED');
 let raw;
 try{raw=await res.text();}catch{fail('RESPONSE_UNVERIFIED');}
 if(typeof raw!=='string'||raw.length>maxChars)fail('RESPONSE_UNVERIFIED');
 try{return JSON.parse(raw);}catch{fail('SCHEMA_UNVERIFIED');}
}
export async function inspectGasDeploymentsReadOnly({
 scriptId,expectedDeploymentId,googleAccessToken,fetchImpl=fetch,
 verifyDetails=false,verifySource=false,referenceFiles=null,
 delay=ms=>new Promise(resolve=>setTimeout(resolve,ms)),report=()=>{},
 verifiedHeadFingerprint=VERIFIED_TEST_HEAD_FINGERPRINT
}={}){
 if(!validId(scriptId)||!validId(expectedDeploymentId)||
  typeof googleAccessToken!=='string'||googleAccessToken.length<20)
  fail('CONFIG_UNVERIFIED');
 // One retry across the entire inventory, only for a transport failure.
 // No authentication, permission, HTTP, JSON or metadata retry.
 let retryUsed=false;
 async function readPage(stage,url,maxChars){
  try{return await fetchPage(url,googleAccessToken,fetchImpl,maxChars);}
  catch(error){
   if(retryUsed||error?.message!=='ISSUE507_DEPLOYMENT_INVENTORY_NETWORK_UNVERIFIED')throw error;
   retryUsed=true;
   report({kind:'GAS_INVENTORY_TRANSIENT_READ_RETRY',stage,gasWrites:0,financeWrites:0});
   await delay(2000);
   return fetchPage(url,googleAccessToken,fetchImpl,maxChars);
  }
 }
 const found=new Set(),tokens=new Set(),entries=[];
 let next='',complete=false,pages=0;
 while(pages<MAX_PAGES){
  const url=new URL(ROOT+encodeURIComponent(scriptId)+'/deployments');
  url.searchParams.set('pageSize',String(PAGE_SIZE));
  if(next)url.searchParams.set('pageToken',next);
  const payload=await readPage('LIST',url.toString());
  if(!payload||typeof payload!=='object'||Array.isArray(payload))
   fail('SCHEMA_RESPONSE_UNVERIFIED');
  // The REST API can omit a repeated field when it is empty. This must
  // still end BLOCKED when the expected deployment is missing.
  const deployments=payload.deployments===undefined?[]:payload.deployments;
  if(!Array.isArray(deployments)||deployments.length>PAGE_SIZE)
   fail('SCHEMA_LIST_UNVERIFIED');
  for(const d of deployments){
   const id=d?.deploymentId,config=d?.deploymentConfig;
   if((id!==HEAD_ID&&!validId(id))||typeof id!=='string')
    fail('SCHEMA_ID_UNVERIFIED');
   if(found.has(id))fail('SCHEMA_DUPLICATE_ID_UNVERIFIED');
   const head=id===HEAD_ID;
   const testHeadListCandidate=!head&&matchesVerifiedTestHead(
    d,scriptId,expectedDeploymentId,verifiedHeadFingerprint);
   // Google may omit a non-HEAD versionNumber in list metadata (e.g.
   // an archived/legacy deployment). Count it, but NEVER treat it as a
   // verified immutable version or as permission for a writer cutover.
   const versionVerified=head||(
    Number.isSafeInteger(config?.versionNumber)&&config.versionNumber>=1);
   if(head&&config?.versionNumber!==undefined&&
      (!Number.isSafeInteger(config.versionNumber)||config.versionNumber<0))
    fail('SCHEMA_HEAD_VERSION_UNVERIFIED');
   // HEAD may have no public entry points and no version number.
   const points=head&&d?.entryPoints===undefined?[]:d?.entryPoints;
   if(!Array.isArray(points)||points.length>10)
    fail('SCHEMA_ENTRY_POINTS_UNVERIFIED');
   found.add(id);
   const types=points.map(classify);
   // IDs and versions remain private in-memory; never return or log them.
   entries.push({id,expected:id===expectedDeploymentId,head,types,
    versionVerified,versionNumber:versionVerified&&!head?config.versionNumber:null,
    testHeadListCandidate,testHeadVerified:false,
    listDescription:typeof config?.description==='string'?config.description:null});
  }
  pages++;
  if(payload.nextPageToken===undefined||payload.nextPageToken===''){
   complete=true;break;
  }
  if(typeof payload.nextPageToken!=='string'||payload.nextPageToken.length>256||
    tokens.has(payload.nextPageToken))fail('PAGINATION_UNVERIFIED');
  tokens.add(payload.nextPageToken);next=payload.nextPageToken;
 }
 if(!complete)fail('PAGINATION_UNVERIFIED');
 // Independent metadata-only GET for each versioned deployment. The list
 // remains authoritative for quarantine: a GET can never erase its blockers.
 // Never log IDs, URLs, config description or the upstream body/errors.
 const detail={requested:0,checked:0,lookupUnverified:0,
  recoveredVersion:0,stillUnversioned:0,versionConflict:0,
  entryPointMismatch:0};
 // Only anonymous aggregate counts appear in logs. No deployment ID, URL,
 // principal, configuration source or per-deployment details are returned.
 const exposure={observed:0,restricted:0,domain:0,
  signedIn:0,anonymous:0,unknownAccess:0,
  executingAsDeployer:0,executingAsAccessing:0,unknownExecuteAs:0,
  additionalAnonymous:0,additionalSignedIn:0,
  additionalRunsAsDeployer:0,additionalAnonymousDeployer:0,
  additionalUnknownSecurity:0};
 if(verifyDetails){
  for(const entry of entries.filter(e=>!e.head)){
   detail.requested++;
   let record;
   try{
    record=await readPage('DETAIL',
     ROOT+encodeURIComponent(scriptId)+'/deployments/'+encodeURIComponent(entry.id));
   }catch{
    detail.lookupUnverified++;continue;
   }
   if(!record||typeof record!=='object'||Array.isArray(record)||
     record.deploymentId!==entry.id||!Array.isArray(record.entryPoints)||
     record.entryPoints.length>10){
    detail.lookupUnverified++;continue;
   }
   detail.checked++;
   entry.detailChecked=true;
   // Both LIST and independent DETAIL must match the pinned test HEAD.
   // Any metadata drift keeps the deployment in the blocking population.
   entry.testHeadVerified=entry.testHeadListCandidate&&matchesVerifiedTestHead(
    record,scriptId,expectedDeploymentId,verifiedHeadFingerprint);
   entry.detailDescription=typeof record.deploymentConfig?.description==='string'
    ?record.deploymentConfig.description:null;
   const types=record.entryPoints.map(classify);
   entry.detailEntryPointMismatch=JSON.stringify([...types].sort())!==
    JSON.stringify([...entry.types].sort());
   if(entry.detailEntryPointMismatch)detail.entryPointMismatch++;
   for(const point of record.entryPoints.filter(p=>classify(p)==='WEB_APP')){
    const config=point.webApp?.entryPointConfig;
    const access=WEB_ACCESS.has(config?.access)?config.access:null;
    const as=WEB_EXECUTE_AS.has(config?.executeAs)?config.executeAs:null;
    exposure.observed++;
    if(access==='MYSELF')exposure.restricted++;
    else if(access==='DOMAIN')exposure.domain++;
    else if(access==='ANYONE')exposure.signedIn++;
    else if(access==='ANYONE_ANONYMOUS')exposure.anonymous++;
    else exposure.unknownAccess++;
    if(as==='USER_DEPLOYING')exposure.executingAsDeployer++;
    else if(as==='USER_ACCESSING')exposure.executingAsAccessing++;
    else exposure.unknownExecuteAs++;
    if(!entry.expected&&!entry.testHeadVerified){
     if(access==='ANYONE_ANONYMOUS')exposure.additionalAnonymous++;
     if(access==='ANYONE')exposure.additionalSignedIn++;
     if(as==='USER_DEPLOYING')exposure.additionalRunsAsDeployer++;
     if(access==='ANYONE_ANONYMOUS'&&as==='USER_DEPLOYING')
      exposure.additionalAnonymousDeployer++;
     if(!access||!as)exposure.additionalUnknownSecurity++;
    }
   }
   const version=record.deploymentConfig?.versionNumber;
   entry.detailVersionVerified=Number.isSafeInteger(version)&&version>=1;
   entry.detailVersionConflict=entry.versionVerified&&
    entry.detailVersionVerified&&entry.versionNumber!==version;
   if(!entry.testHeadVerified){
    if(!entry.detailVersionVerified)detail.stillUnversioned++;
    else if(!entry.versionVerified)detail.recoveredVersion++;
    else if(entry.detailVersionConflict)detail.versionConflict++;
   }
  }
 }
 // Immutable version source is inspected only in memory. Never print source,
 // manifest, author, version number, deployment IDs, or response JSON.
 // This is a fingerprint comparison, NOT a penetration test or proof of
 // complete writer isolation. HEAD/unknown version is never fetched as source.
 const sourceAudit={attempted:false,distinctVersions:0,successful:0,
  failed:0,skippedUnversioned:0,skippedOverLimit:0,
  knownLegacy9281:0,knownReviewedGate9282:0,knownReviewedRelease:0,
  unreviewedSource:0};
 // Version-to-classification mapping stays private in memory. Aggregate
 // classification by deployment role (expected vs additional), not by URL.
 const sourceByVersion=new Map();
 // Counters refer to distinct UNREVIEWED immutable source versions, not
 // to individual deployed URLs. A marker absence is never a clearance.
 const hints={scanned:0,webGet:0,webPost:0,sheetWrite:0,
  propertyWrite:0,triggerMutation:0,outboundFetch:0,
  noRecognizedMarkers:0};
 if(verifySource){
  if(!verifyDetails)fail('SOURCE_REQUIRES_DETAILS');
  sourceAudit.attempted=true;
  const uniq=new Set();
  for(const entry of entries.filter(e=>!e.head&&!e.testHeadVerified)){
   if(!entry.versionVerified){sourceAudit.skippedUnversioned++;continue;}
   uniq.add(entry.versionNumber);
  }
  const LIMIT=12;
  sourceAudit.distinctVersions=uniq.size;
  for(const version of uniq){
   if(sourceAudit.successful+sourceAudit.failed>=LIMIT){
    sourceAudit.skippedOverLimit++;
    sourceByVersion.set(version,'SOURCE_LIMIT_UNVERIFIED');continue;
   }
   try{
    const u=new URL(ROOT+encodeURIComponent(scriptId)+'/content');
    u.searchParams.set('versionNumber',String(version));
    const payload=await readPage('SOURCE',u.toString(),1600000);
    if(payload?.scriptId!==scriptId||!Array.isArray(payload.files)||
      payload.files.filter(x=>x?.type==='JSON'&&x.name==='appsscript').length!==1)
     throw Error('schema');
    const code=payload.files.filter(x=>x?.type==='SERVER_JS');
    if(code.length!==1||typeof code[0].source!=='string'||
      code[0].source.length<1000||code[0].source.length>1400000)
     throw Error('source');
    const classified=classifyPublishedGateSource(code[0].source);
    // The historical gate-only detector intentionally recognizes <=9.282.
    // An exact pinned full GAS release (including 9.291/9.292) is reviewed only if
    // it matches the SAME exact full-file Git blob as production deployment.
    // This never authorizes running an endpoint or proves writer inactivity.
    let exactReviewedRelease=false;
    try{
      const approvedVersion=assertGasReleaseReady(code[0].source.replace(/\r\n/g,'\n'));
      // Source pin verification above is the authority: this list only
       // classifies independently approved full releases (not legacy gate-only).
       // Keep exact approved 9.295/9.296 pins synchronized with deploy-gas.mjs.
       // Never accept a header/version string alone.
       exactReviewedRelease=['9.283','9.284','9.285','9.287','9.288','9.289',
         '9.291','9.292','9.293','9.294','9.295','9.296','9.297','9.298','9.300','9.301','9.302','9.303','9.304','9.305','9.306','9.307','9.308','9.309','9.310','9.311','9.312','9.313','9.314','9.315','9.316','9.317','9.318','9.319'].includes(approvedVersion);
    }catch{}
    sourceAudit.successful++;
    if(classified.knownLegacyBaseline){
     sourceAudit.knownLegacy9281++;
     sourceByVersion.set(version,'APPROVED_LEGACY_V9281');
    }else if(classified.gateReadAllowed){
     sourceAudit.knownReviewedGate9282++;
     sourceByVersion.set(version,'REVIEWED_GATE_V9282');
    }else if(exactReviewedRelease){
     sourceAudit.knownReviewedRelease++;
     sourceByVersion.set(version,'REVIEWED_FULL_RELEASE_SOURCE');
    }else{
     sourceAudit.unreviewedSource++;
     sourceByVersion.set(version,'UNREVIEWED_SOURCE');
     const found=inspectUnreviewedGasSourceSignals(code[0].source);
     hints.scanned++;
     for(const [key,has] of Object.entries(found))if(has)hints[key]++;
     if(!Object.values(found).some(Boolean))hints.noRecognizedMarkers++;
    }
   }catch{
    sourceAudit.failed++;
    sourceByVersion.set(version,'SOURCE_GET_UNVERIFIED');
   }
  }
 }
 // A checkout reference scan observes only committed source literals.
 // It cannot see saved browser settings, other repositories or call traffic.
 // Never let it override VERSION_METADATA_UNVERIFIED / old writers blockers.
 const referenceAudit=referenceFiles === null ? null : scanDeploymentReferences({
   entries,expectedDeploymentId,files:referenceFiles
 });
 const getRole=e=>{
  if(!verifySource)return 'NOT_INSPECTED';
  if(!e.versionVerified)return 'VERSION_METADATA_UNVERIFIED';
  // LIST may race with a deployment update. Even if the old LIST source
  // blob is approved, it cannot be attributed to a deployment whose
  // DETAIL version/entry points are missing or have changed.
  if(!e.detailChecked||!e.detailVersionVerified||
    e.detailVersionConflict||e.detailEntryPointMismatch)
   return 'DETAIL_METADATA_UNVERIFIED';
  return sourceByVersion.get(e.versionNumber)||'SOURCE_GET_UNVERIFIED';
 };
 const expectedRow=entries.find(e=>e.expected);
 const expectedSourceClassification=expectedRow?getRole(expectedRow):'EXPECTED_NOT_FOUND';
 const additionalRoleCounts={
  knownLegacy9281:0,reviewedGate9282:0,reviewedFullRelease:0,unreviewed:0,
  versionUnverified:0,getUnverified:0,limitUnverified:0,notInspected:0};
 for(const e of entries.filter(x=>!x.expected&&!x.testHeadVerified&&x.types.length>0)){
  const role=getRole(e);
  if(role==='APPROVED_LEGACY_V9281')additionalRoleCounts.knownLegacy9281++;
  else if(role==='REVIEWED_GATE_V9282')additionalRoleCounts.reviewedGate9282++;
  else if(role==='REVIEWED_FULL_RELEASE_SOURCE')additionalRoleCounts.reviewedFullRelease++;
  else if(role==='UNREVIEWED_SOURCE')additionalRoleCounts.unreviewed++;
  else if(role==='VERSION_METADATA_UNVERIFIED')additionalRoleCounts.versionUnverified++;
  else if(role==='SOURCE_LIMIT_UNVERIFIED')additionalRoleCounts.limitUnverified++;
  else if(role==='NOT_INSPECTED')additionalRoleCounts.notInspected++;
  else additionalRoleCounts.getUnverified++;
 }
 const counts={WEB_APP:0,EXECUTION_API:0,ADD_ON:0,OTHER:0};
 for(const e of entries)for(const type of e.types)counts[type]++;
 const expectedRows=entries.filter(e=>e.expected);
 const unknown=entries.some(e=>(!e.head&&e.types.length===0)||e.types.includes('OTHER'));
 const extraRoutable=entries.filter(e=>!e.expected&&!e.testHeadVerified&&e.types.length>0).length;
 const unverifiedVersions=entries.filter(e=>!e.versionVerified&&!e.testHeadVerified).length;
 const headCount=entries.filter(e=>e.head||e.testHeadVerified).length;
 // Exact LIST/DETAIL description agreement for the archived v335 UI label.
 // Do NOT reclassify the deployment as HEAD or exclude it from quarantine.
 const archivedV335LabelMatches=entries.filter(e=>!e.expected&&!e.head&&
  !e.versionVerified&&e.detailChecked&&!e.detailEntryPointMismatch&&
  typeof e.listDescription==='string'&&
  e.listDescription.startsWith(UI_ARCHIVED_V335_DESCRIPTION)&&
  e.detailDescription===e.listDescription).length;
 const sourceProblems=verifySource&&(sourceAudit.failed>0||
  sourceAudit.skippedUnversioned>0||sourceAudit.skippedOverLimit>0||
  sourceAudit.unreviewedSource>0||sourceAudit.knownLegacy9281>0);
 const detailProblems=verifyDetails&&(
  detail.lookupUnverified>0||detail.versionConflict>0||detail.entryPointMismatch>0||
  detail.stillUnversioned>0||detail.recoveredVersion>0||
  exposure.unknownAccess>0||exposure.unknownExecuteAs>0);
 const status=expectedRows.length!==1||headCount>1||unverifiedVersions>0||unknown||extraRoutable>0||detailProblems||sourceProblems
  ?'BLOCKED':'INVENTORY_ONLY';
 const reason=expectedRows.length!==1?'EXPECTED_DEPLOYMENT_NOT_PROVEN':
  headCount>1?'HEAD_IDENTITY_CONFLICT':
  unverifiedVersions>0?'VERSION_METADATA_UNVERIFIED':
  unknown?'UNKNOWN_ENTRY_POINTS':
  extraRoutable>0?'ADDITIONAL_DEPLOYMENTS_REQUIRE_ISOLATION':
  detailProblems?'DETAIL_METADATA_UNVERIFIED':
  sourceProblems?'VERSIONED_SOURCE_UNVERIFIED':
  'LEGACY_EXECUTION_AND_EXTERNAL_WRITER_ISOLATION_UNVERIFIED';
 // No deployment IDs, source, URL, principal or token may enter logs.
 return {mode:'GAS_DEPLOYMENT_INVENTORY_READ_ONLY',status,reason,
  deploymentCount:entries.length,headDeploymentCount:headCount,
  verifiedTestHeadCount:entries.filter(e=>e.testHeadVerified).length,
  unverifiedVersionedDeploymentCount:unverifiedVersions,
  archivedV335DescriptionHintCount:archivedV335LabelMatches,
  archivedV335IdentityVerified:false,
  webAppEntryCount:counts.WEB_APP,
  executionApiEntryCount:counts.EXECUTION_API,
  addonEntryCount:counts.ADD_ON,unknownEntryCount:counts.OTHER,
  additionalRoutableDeploymentCount:extraRoutable,
  detailVerificationAttempted:verifyDetails===true,
  detailGetRequestedCount:detail.requested,
  detailGetCheckedCount:detail.checked,
  detailGetUnverifiedCount:detail.lookupUnverified,
  detailVersionRecoveredCount:detail.recoveredVersion,
  detailVersionStillUnverifiedCount:detail.stillUnversioned,
  detailVersionConflictCount:detail.versionConflict,
  detailEntryPointMismatchCount:detail.entryPointMismatch,
  webAppSecurityInspectedCount:exposure.observed,
  webAppAccessMyselfCount:exposure.restricted,
  webAppAccessDomainCount:exposure.domain,
  webAppAccessSignedInCount:exposure.signedIn,
  webAppAccessAnonymousCount:exposure.anonymous,
  webAppUnknownAccessCount:exposure.unknownAccess,
  webAppExecuteAsDeployerCount:exposure.executingAsDeployer,
  webAppExecuteAsAccessingCount:exposure.executingAsAccessing,
  webAppUnknownExecuteAsCount:exposure.unknownExecuteAs,
  additionalWebAppAnonymousCount:exposure.additionalAnonymous,
  additionalWebAppSignedInCount:exposure.additionalSignedIn,
  additionalWebAppExecuteAsDeployerCount:exposure.additionalRunsAsDeployer,
  additionalWebAppAnonymousDeployerCount:exposure.additionalAnonymousDeployer,
  additionalWebAppUnknownSecurityCount:exposure.additionalUnknownSecurity,
  sourceAuditAttempted:sourceAudit.attempted,
  sourceDistinctVersionCount:sourceAudit.distinctVersions,
  sourceGetCheckedCount:sourceAudit.successful,
  sourceGetUnverifiedCount:sourceAudit.failed,
  sourceGetSkippedUnversionedCount:sourceAudit.skippedUnversioned,
  sourceGetSkippedOverLimitCount:sourceAudit.skippedOverLimit,
  sourceKnownLegacy9281Count:sourceAudit.knownLegacy9281,
  sourceKnownReviewedGate9282Count:sourceAudit.knownReviewedGate9282,
  sourceKnownReviewedFullReleaseCount:sourceAudit.knownReviewedRelease,
  sourceUnreviewedCount:sourceAudit.unreviewedSource,
  unreviewedSourceStaticScanMethod:'LEXICAL_HINTS_ONLY',
  unreviewedSourceStaticVersionsScanned:hints.scanned,
  unreviewedSourceWithWebGetMarkerCount:hints.webGet,
  unreviewedSourceWithWebPostMarkerCount:hints.webPost,
  unreviewedSourceWithSheetWriteMarkerCount:hints.sheetWrite,
  unreviewedSourceWithPropertyWriteMarkerCount:hints.propertyWrite,
  unreviewedSourceWithTriggerMutationMarkerCount:hints.triggerMutation,
  unreviewedSourceWithOutboundFetchMarkerCount:hints.outboundFetch,
  unreviewedSourceWithNoRecognizedMarkersCount:hints.noRecognizedMarkers,
  expectedDeploymentSourceClassification:expectedSourceClassification,
  additionalDeploymentKnownLegacy9281Count:additionalRoleCounts.knownLegacy9281,
  additionalDeploymentReviewedGate9282Count:additionalRoleCounts.reviewedGate9282,
  additionalDeploymentReviewedFullReleaseCount:additionalRoleCounts.reviewedFullRelease,
  additionalDeploymentUnreviewedSourceCount:additionalRoleCounts.unreviewed,
  additionalDeploymentVersionUnverifiedCount:additionalRoleCounts.versionUnverified,
  additionalDeploymentSourceGetUnverifiedCount:additionalRoleCounts.getUnverified,
  additionalDeploymentSourceLimitUnverifiedCount:additionalRoleCounts.limitUnverified,
  additionalDeploymentSourceNotInspectedCount:additionalRoleCounts.notInspected,
  expectedDeploymentFound:expectedRows.length===1,
  pagesRead:pages,inventoryComplete:true,transientReadRetries:retryUsed?1:0,
  allActorsAndVersionsTerminatedVerified:false,
  externalSheetsWritersExcludedVerified:false,
  editorSessionsExcludedVerified:false,
  repositoryReferenceAuditAttempted:referenceAudit!==null,
  ...(referenceAudit ? referenceAudit : {}),
  releaseAuthorized:false,gasWrites:0,financeWrites:0,telegramSends:0};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const token=await fetchGoogleAuditToken({clasprc:process.env.CLASPRC_JSON});
  const expected=process.env.GAS_DEPLOYMENT_ID||
   deploymentIdFromWebAppUrl(process.env.GAS_WEB_APP_URL||'');
  const result=await inspectGasDeploymentsReadOnly({
   scriptId:process.env.GAS_SCRIPT_ID,expectedDeploymentId:expected,
   googleAccessToken:token,verifyDetails:true,verifySource:true,
   referenceFiles:loadTrackedRuntimeSources(),report:row=>console.log(JSON.stringify(row))
  });
  console.log(JSON.stringify(result));
  if(result.status==='BLOCKED')process.exitCode=2;
 }catch(error){
  console.log(JSON.stringify({mode:'GAS_DEPLOYMENT_INVENTORY_READ_ONLY',
   status:'UNVERIFIED',reason:ERROR.test(error?.message||'')
    ?error.message:'ISSUE507_DEPLOYMENT_INVENTORY_UNVERIFIED',
   releaseAuthorized:false,gasWrites:0,financeWrites:0,telegramSends:0}));
  process.exitCode=2;
 }
}
