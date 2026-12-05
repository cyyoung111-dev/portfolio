// This is not registered as a publisher or a runtime trigger. Google project
// evidence is gathered via GET only; no web-app actions or Sheets are called.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {inspectManifestPair} from './gas-manifest-pair-readonly.mjs';
import {prepareCloseQueueRelease,gitBlob} from './prepare-gas9319-close-queue-release.mjs';
import {prepareSnapshotSplitScheduledCandidate} from './prepare-snapshot-split-scheduled-candidate.mjs';
import {assertGasReleaseReady,deploymentIdFromWebAppUrl} from './deploy-gas.mjs';
import {fetchGoogleAuditToken} from './audit-published-gas-gate-readonly.mjs';
import {supportsPublishedFundNavGasVersion} from './issue860-fund-nav-release-compat.mjs';

const REPO='cyyoung111-dev/portfolio';
const WORKFLOW=REPO+'/.github/workflows/gas-1551-release-preflight-readonly.yml@refs/heads/main';
const VERSION='9.321';
const PREVIEW='abe5d9968bc20f359eebf03b238befad0e22dd0f';
const BASE='bb3034c4689379bb8c035fe8287e8de76fe6a829';
const sha=s=>createHash('sha256').update(s.replace(/\r\n/g,'\n')).digest('hex');
const projectPin='67636eb91defa17f135369d565820bd2dae92d3e3495edbc70645e6f2f770d76';
const publishedManifestSha256='d3e1a7ae563a44104a2ad3ee1c67495f50b82bebc5be1e2365bed5eb65241242';
const headManifestSha256='f0b8e6f169658e55e134b38c4d7567cb58fb7a5e9835856427e18996be4e33ed';
const fences={publishAuthorized:false,activationAuthorized:false,triggerChanges:0,gasWrites:0,financeWrites:0};
const navFunctions=['doPost','handlePreviewFundNavImport','_inspectFundNavImport','_applyFundNavImport',
 'handleImportFundNav','handleCollectKbFundNav','_fetchFundNav','_parseHanwhaNavDate'];
const get=(source,name)=>{
 const match=source.match(new RegExp('^function '+name+'\\([^]*?^\\}','m'));
 assert.ok(match,'missing reviewed NAV source anchor');return match[0].replace(/9\.31[9]|9\.32[01]/g,'NAV_RUNTIME_VERSION');
};
export function prepare1551ReadOnlyEvidence({observer=prepareSnapshotSplitScheduledCandidate().candidate,
 baseline=prepareCloseQueueRelease().candidate}={}){
 assert.equal(gitBlob(baseline),BASE);
 assert.equal([...observer.matchAll(/9\.320/g)].length,15);
 const preview=observer.replaceAll('9.320',VERSION);
 assert.equal(gitBlob(preview),PREVIEW);
 new vm.Script(preview,{filename:'snapshot-1551-release-preview.gs'});
 assert.throws(()=>assertGasReleaseReady(preview),/GAS_RELEASE_UNREVIEWED_VERSION/);
 for(const name of navFunctions) assert.equal(get(preview,name),get(baseline,name),name);
 const navPolicy={kb:supportsPublishedFundNavGasVersion('KB',VERSION),hanwha:supportsPublishedFundNavGasVersion('HANWHA',VERSION)};
 // The allowlist is a static compatibility fact, not permission to deploy or run NAV.
 assert.deepEqual(navPolicy,{kb:true,hanwha:true},'KB and Hanwha must both recognize the exact reviewed version');
 return {baseline,report:{kind:'SNAPSHOT_1551_SOURCE_EVIDENCE',reviewVersion:VERSION,
   exactCandidate:PREVIEW,exactRollback:BASE,navSourceContractsUnchanged:true,navContractsChecked:navFunctions.length,
   navPolicy,navNetworkRequests:0,liveNavBehaviorVerified:false,releaseReady:false,...fences}};
}
export function assertReadOnlyDispatch(env){
 if(env.GITHUB_REPOSITORY!==REPO||env.GITHUB_REF!=='refs/heads/main'||env.GITHUB_WORKFLOW_REF!==WORKFLOW||
    env.GITHUB_EVENT_NAME!=='workflow_dispatch'||env.GITHUB_RUN_ATTEMPT!=='1')throw Error('READ_ONLY_DISPATCH_REQUIRED');
}
export async function inspect1551Project({scriptId,deploymentId,serverName,accessToken,fetchImpl=fetch,inspect=inspectManifestPair}={}){
 const {baseline,report}=prepare1551ReadOnlyEvidence();
 if(typeof scriptId!=='string'||sha(scriptId)!==projectPin||(serverName!==undefined&&typeof serverName!=='string')||
   typeof deploymentId!=='string'||!/^[A-Za-z0-9_-]{15,160}$/.test(deploymentId))return {...report,status:'BLOCKED',reason:'PROJECT_IDENTITY_UNVERIFIED'};
 const result=await inspect({scriptId,deploymentId,accessToken,fetchImpl,expectedPair:{
   publishedVersion:376,serverName,serverSha256:sha(baseline),publishedManifestSha256,headManifestSha256
 }});
 const verified=result?.mode==='READ_ONLY'&&result?.deployAuthorized===false&&result?.publishedVersion===376&&
     result?.verifiedStablePair===true&&result?.status==='EXACT_SHEETS_V4_ADDITION_REVIEW_ONLY';
 const reason=String(result?.reason??'');
 return {...report,status:verified?'OBSERVED':'BLOCKED',
  reason:verified?'PINNED_SETTINGS_DIFFER_BY_SHEETS_V4_REVIEW_ONLY':/^(?:MANIFEST_[A-Z_]+|PUBLISHED_[A-Z_]+|SERVER_SOURCE_[A-Z_]+|PROJECT_FILE_SCOPE_UNVERIFIED|SOURCE_MOVED_DURING_READ|READ_ONLY_INPUT_UNVERIFIED)$/.test(reason)?reason:'PROJECT_EVIDENCE_UNVERIFIED',
  productionVersion:verified?'9.319':'UNVERIFIED',settingsVerifiedReadOnly:verified,liveNavBehaviorVerified:false,
  writerIdleVerified:false,allTriggerOwnersVerified:false,...fences};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  if(process.argv[2]!=='--read-project') console.log(JSON.stringify(prepare1551ReadOnlyEvidence().report));
  else{
   assertReadOnlyDispatch(process.env);
   const token=await fetchGoogleAuditToken({clasprc:process.env.CLASPRC_JSON});
   const out=await inspect1551Project({scriptId:process.env.GAS_SCRIPT_ID,deploymentId:process.env.GAS_DEPLOYMENT_ID||deploymentIdFromWebAppUrl(process.env.GAS_WEB_APP_URL||''),
    serverName:process.env.GAS_SERVER_FILE_NAME,accessToken:token});
   console.log(JSON.stringify(out));
   if(out.status!=='OBSERVED')process.exitCode=2;
  }
 }catch{
  console.log(JSON.stringify({status:'BLOCKED',reason:'GAS_1551_PREFLIGHT_UNVERIFIED',...fences}));
  process.exitCode=2;
 }
}
