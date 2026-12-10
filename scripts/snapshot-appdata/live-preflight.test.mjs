import assert from 'node:assert/strict';
import test from 'node:test';
import {preflightOperatingAppData} from './live-preflight.mjs';
import {exactOwnerPairSha} from './owner-code-backup.mjs';

function fixture(twoEntryPoints=false,{stateOnly=false,gateMode='DRAINING',processDenied=false}={}){
 const repo='cyyoung111-dev/portfolio', scriptId='fixture-script-id', deploymentId='fixture-deploy-id';
 const url='https://script.google.com/macros/s/'+deploymentId+'/exec';
 const env={GITHUB_REPOSITORY:repo,GITHUB_REF:'refs/heads/main',GITHUB_EVENT_NAME:'workflow_dispatch',
  GITHUB_RUN_ATTEMPT:'1',GITHUB_WORKFLOW_REF:repo+'/.github/workflows/snapshot-stage-live-preflight.yml@refs/heads/main',
  GITHUB_SHA:'a'.repeat(40),GAS_SCRIPT_ID:scriptId,GAS_DEPLOYMENT_ID:deploymentId,GAS_WEB_APP_URL:url};
 const endpoint={deploymentId,deploymentConfig:{scriptId,manifestFileName:'appsscript',versionNumber:376},
  entryPoints:[{entryPointType:'WEB_APP',webApp:{url}},...(twoEntryPoints?[{entryPointType:'EXECUTION_API'}]:[])]};
 const calls=[];
 let gateReads=0;
 if(stateOnly)env.PORTFOLIO_STATUS_TOKEN='fixture-status-token';
 const run=()=>preflightOperatingAppData({env,stateOnly,verifyMain(){},exchange:()=> 'fixture-secret',
  readGate:async({url:target,token})=>{gateReads++;assert.equal(target,url);assert.equal(token,'fixture-status-token');return {status:'ok',gasVersion:'9.319',writerGate:{mode:gateMode,activeCount:0,expiredUnconfirmedCount:90,approvalPresent:false,repairAuthorized:false}};},
  build:()=>({source:'fixture-source'}),inspect:opts=>{
   assert.equal(opts.version,376);assert.equal(opts.source,'fixture-source');return {normalizedSourceSha:'c'.repeat(64)};
  },fetchImpl:async(path,opts)=>{
    assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');assert.ok(!path.includes('fixture-secret'));
    calls.push(path);
    if(path.includes('/processes:'))return processDenied?{ok:false,status:403}:{ok:true,json:()=>({processes:[{processStatus:'COMPLETED'},{processStatus:'RUNNING'}],nextPageToken:'fixture-next'})};
    return {ok:true,json:()=>path.includes('/deployments/')?endpoint:{scriptId,files:stateOnly?[{name:'SnapshotMaintenanceOps',type:'SERVER_JS',source:'function snapshotRegister() { return "UNARMED_NO_CHANGE"; }\nfunction privateSnapshot_() {}'}]:[]}};
  }});
 return {env,calls,run,gateReads:()=>gateReads};
}
test('protected AppData workflow only GETs exact release pair and never claims the writer fence',async()=>{
 const f=fixture();const r=await f.run();
 assert.equal(f.calls.length,4);
 assert.equal(r.status,'APPDATA_RELEASE_PACKAGE_VALIDATED_READ_ONLY');
 assert.equal(r.liveWriterFenceVerified,false);
 assert.equal(r.serverInstallStarted,false);
});
test('workflow from branch and execution-API deployment are refused without attempting mutation',async()=>{
 const f=fixture();f.env.GITHUB_REF='refs/heads/unreviewed';
 await assert.rejects(f.run,/APPDATA_UNTRUSTED_WORKFLOW/);assert.deepEqual(f.calls,[]);
 const x=fixture(true);
 await assert.rejects(x.run,/APPDATA_DEPLOYMENT_DRIFT/);assert.equal(x.calls.length,1);
});

test('state mode reads live gate and process visibility but never certifies exclusion',async()=>{
 const f=fixture(false,{stateOnly:true});const r=await f.run();
 assert.equal(f.calls.length,6);assert.equal(f.gateReads(),1);
 assert.equal(r.ownerState.gate.mode,'DRAINING');assert.equal(r.ownerState.gate.expiredUnconfirmedCount,90);
 assert.deepEqual(r.ownerState.ownerEntrypoints,['snapshotRegister']);assert.equal(r.ownerState.helperContainsUnarmedNoChange,true);
 assert.deepEqual(r.ownerState.processes,{status:'PROCESS_READ_AVAILABLE',visibleCount:2,visibleRunning:1,morePages:true,allOwnersVerified:false});
 assert.equal(r.ownerState.actualWriterExclusionVerified,false);assert.equal(r.liveWriterFenceVerified,false);
 assert.equal(r.serverInstallStarted,false);assert.equal(r.storageChanged,false);
});
test('state mode keeps access denial separate from gate observation',async()=>{
 const f=fixture(false,{stateOnly:true,gateMode:'OPEN',processDenied:true});const r=await f.run();
 assert.equal(r.ownerState.gate.mode,'OPEN');assert.equal(r.ownerState.processes.status,'PROCESS_ACCESS_DENIED');
 assert.equal(r.ownerState.actualWriterExclusionVerified,false);
});

test('backup mode captures the exact editor and immutable published source twice, only through GET',async()=>{
 const f=fixture();let calls=[],captured;
 const scriptId=f.env.GAS_SCRIPT_ID,deploymentId=f.env.GAS_DEPLOYMENT_ID;
 const manifest={name:'appsscript',type:'JSON',source:'{"webapp":{"access":"fixture"}}\n'};
 const server={name:'Code',type:'SERVER_JS',source:'fixture source\n'};
 const editor=[manifest,server,{name:'SnapshotMaintenanceOps',type:'SERVER_JS',source:'fixture helper\n'}];
 const published=[manifest,server];
 const common={env:f.env,verifyMain(){},exchange:()=> 'fixture-secret',build:()=>({source:'fixture-source'}),
 inspect:()=>({normalizedSourceSha:'c'.repeat(64)}),
 fetchImpl:async(path,opts)=>{
  assert.equal(opts.method,'GET');calls.push(path);
  return {ok:true,json:()=>path.includes('/deployments/')?{deploymentId,
   deploymentConfig:{scriptId,versionNumber:376,manifestFileName:'appsscript'},
   entryPoints:[{entryPointType:'WEB_APP',webApp:{url:f.env.GAS_WEB_APP_URL}}]}:
    {scriptId,files:path.includes('versionNumber')?published:editor}};
 },
 capturePair:({pair,project,deployment})=>{
  assert.equal(project,scriptId);assert.equal(deployment,deploymentId);captured=pair;
  return {pairSha:exactOwnerPairSha(pair),recipientSha:'a'.repeat(64)};
 }};
 const r=await preflightOperatingAppData(common);
 assert.equal(calls.length,7);assert.equal(calls.filter(x=>x.endsWith('/content')).length,2);
 assert.equal(calls.filter(x=>x.includes('versionNumber=376')).length,2);
 assert.equal(captured.editor.length,3);assert.equal(captured.published.length,2);
 assert.equal(r.backup.pairSha,exactOwnerPairSha(captured));
 assert.equal(r.backup.status,'SEALED_OWNER_CODE_PAIR');
 assert.equal(r.storageChanged,false);assert.equal(r.liveWriterFenceVerified,false);
 assert.ok(!JSON.stringify(r).includes('fixture source'));
 calls=[];captured=null;let headReads=0;
 await assert.rejects(preflightOperatingAppData({...common,fetchImpl:async(path,opts)=>{
  const resp=await common.fetchImpl(path,opts);
  if(path.endsWith('/content')&&++headReads===2)return {ok:true,json:()=>({scriptId,files:[...editor.slice(0,2),{...editor[2],source:'changed helper'}]})};
  return resp;
 }}),/APPDATA_BACKUP_PAIR_CHANGED/);
 assert.equal(captured,null);
});
