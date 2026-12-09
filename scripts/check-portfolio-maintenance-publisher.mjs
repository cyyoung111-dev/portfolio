import {createHash} from 'node:crypto';
import {createPortfolioPublisherFence} from './portfolio-publisher-fence.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';
import {publishPortfolioMaintenanceStatus as publish,probePortfolioMaintenanceStatus as probe} from './publish-portfolio-maintenance-status.mjs';

const {candidate:source}=prepareCloseQueueRelease();
const scriptId='fixture-project-00001',dep='fixture-deployment-00001',
  webUrl='https://script.google.com/macros/s/'+dep+'/exec',oauth='fixture-oauth';
const manifest={timeZone:'Asia/Seoul',dependencies:{},exceptionLogging:'STACKDRIVER',runtimeVersion:'V8',
  webapp:{executeAs:'USER_DEPLOYING',access:'ANYONE_ANONYMOUS'}};
const files=m=>[{name:'appsscript',type:'JSON',source:JSON.stringify(m)},{name:'Code',type:'SERVER_JS',source}];
const published=files(manifest),editorBase=files({...manifest,dependencies:{
  enabledAdvancedServices:[{userSymbol:'Sheets',version:'v4',serviceId:'sheets'}]}});
const fixtureOwner=process.env.SNAPSHOT_OWNER_EDITOR_FIXTURE;
const exactOwner=fixtureOwner?{name:'SnapshotMaintenanceOps',type:'SERVER_JS',
  source:readFileSync(fixtureOwner,'utf8')}:null;
const editor=exactOwner?[...editorBase,exactOwner]:editorBase;
const cfg={scriptId,versionNumber:376,manifestFileName:'appsscript',description:'fixture'};
function fixture(fault){
  let version=376,head=structuredClone(editor),captured,guarded=false;
  const drift={name:'SnapshotMaintenanceOps',type:'SERVER_JS',source:'// not the pinned editor helper'};
  if(fault==='editor-owner-drift')head=[...structuredClone(editorBase),drift];
  if(fault==='unexpected-extra-editor-file')head.push({...drift,name:'UnexpectedEditorFile'});
  const mutations=[],journal=[];
  let stored;
  const reply=x=>({ok:true,json:async()=>structuredClone(x)});
  const bindMain=async()=>fault!=='stale-main';
  const checkpoint=async x=>{
    assert.equal(x.attemptId,stored.attemptId);assert.match(x.baselineSha,/^[a-f0-9]{64}$/);
    journal.push(x.step);return fault!=='journal';
  };
  const recovery={
    persist:async data=>{assert.equal(guarded,true);stored=structuredClone(data);},
    read:async id=>{
      assert.equal(guarded,true);assert.equal(id,stored.attemptId);
      return fault==='missing-recovery'?null:fault==='drifted-recovery'?{...stored,editor:published}:structuredClone(stored);
    }
  };
  const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
  const now=1000000,projectDigest=sha(scriptId),deploymentDigest=sha(dep),ownerDigest=sha('owner'),
    triggerDigests=[sha('known trigger')];
  const b={observedAt:now,projectDigest};
  const binding={projectDigest,deploymentDigest,ownerDigest,runDigest:sha('run'),
    mainSha:'a'.repeat(40),inventoryDigest:sha([triggerDigests,[ownerDigest]])};
  const fence=fault==='dummy-fence'?{guard:async fn=>fn()}:createPortfolioPublisherFence({binding,clock:()=>now,
    readBarrier:async()=>({...b,deploymentDigest,mode:'DRAINING',activeCount:0,barrierAt:now-430000,
      coveredTriggerDigests:triggerDigests,proof:'ADMISSION_BARRIER_AND_COMPLETION_RECEIPTS'}),
    readInventory:async()=>({...b,editorAclReceipt:sha('acl'),terminalExecutionReceipt:sha('terminal'),
      triggerDigests,editorDigests:[ownerDigest],unsettledExecutionDigests:[]}),
    readExecutionLease:async()=>{
      if(fault==='unfenced'||(fault==='expired'&&mutations.length===1&&guarded===false))throw Error('lease');
      guarded=!guarded;
      return {...b,...binding,state:'HELD',id:sha('lease'),expiresAt:now+280000,
        editorExclusionReceipt:sha('exclusive editor'),releaseLockReceipt:sha('protected runner lock')};
    }
  });
  const fetchImpl=async(url,{method,body,headers,redirect})=>{
    assert.ok(url.startsWith('https://script.googleapis.com/v1/projects/'+scriptId+'/'));
    assert.equal(headers.authorization,'Bearer '+oauth);assert.equal(redirect,'error');
    const p=url.split('/v1/projects/'+scriptId+'/')[1];
    if(method==='GET'){
      if(p==='content')return reply({scriptId,files:head});
      if(p==='content?versionNumber=376')return reply({scriptId,files:fault==='unexpected-published-helper'?
        [...published,exactOwner??drift]:published});
      if(p==='content?versionNumber=377')return reply({scriptId,files:captured});
      assert.equal(p,'deployments/'+dep);
      return reply({deploymentId:dep,deploymentConfig:{...cfg,versionNumber:version},
        entryPoints:[{entryPointType:'WEB_APP',webApp:{url:webUrl,entryPointConfig:manifest.webapp}}]});
    }
    assert.equal(guarded,true);
    assert.equal(journal.length,mutations.length+1);
    mutations.push(journal.at(-1));
    const data=JSON.parse(body);
    if(p==='content'){
      assert.equal(method,'PUT');
      head=data.files;
      if(fault==='lost-stage'&&mutations.length===1)throw Error('lost response after commit');
      return reply({scriptId,files:head});
    }
    if(p==='versions'){
      assert.equal(method,'POST');assert.ok(data.description.endsWith(stored.attemptId));
      assert.equal(head.some(f=>f.name==='SnapshotMaintenanceOps'),false);
      captured=structuredClone(fault==='wrong-capture'?published:head);
      return reply({scriptId,versionNumber:377});
    }
    assert.equal(p,'deployments/'+dep);assert.equal(method,'PUT');assert.deepEqual(head,editor);
    assert.deepEqual(data.deploymentConfig,{...cfg,versionNumber:data.deploymentConfig.versionNumber});
    version=data.deploymentConfig.versionNumber;return reply({});
  };
  const verify=async()=>{
    assert.equal(guarded,true);assert.equal(version,377);assert.deepEqual(head,editor);
    return fault==='settled-health'?'UNHEALTHY_SETTLED':fault==='unknown-health'?'UNVERIFIED':'AUTHENTICATED_READ_ONLY_VERIFIED';
  };
  return {args:{scriptId,webUrl,oauth,fetchImpl,fence,bindMain,checkpoint,recovery,probe:verify},mutations,
    current:()=>({head,version})};
}
const named=['stage-editor','capture-version','restore-editor','activate'];
for(const [fault,status,writes,version] of [
  [null,'PUBLISH_VERIFIED',named,377],
  ['editor-owner-drift','NO_CHANGE',[],376],
  ['unexpected-extra-editor-file','NO_CHANGE',[],376],
  ['unexpected-published-helper','NO_CHANGE',[],376],
  ['unfenced','NO_CHANGE',[],376],
  ['dummy-fence','NO_CHANGE',[],376],
  ['stale-main','NO_CHANGE',[],376],
  ['journal','NO_CHANGE',[],376],
  ['missing-recovery','NO_CHANGE',[],376],
  ['drifted-recovery','NO_CHANGE',[],376],
  ['lost-stage','HOLD_FOR_RECONCILIATION',named.slice(0,1),376],
  ['expired','HOLD_FOR_RECONCILIATION',named.slice(0,1),376],
  ['wrong-capture','ABORTED_EDITOR_RESTORED',named.slice(0,3),376],
  ['settled-health','ROLLED_BACK_VERIFIED',[...named,'rollback-pointer'],376],
  ['unknown-health','HOLD_FOR_RECONCILIATION',named,377],
]){
  const f=fixture(fault);
  const r=await publish(f.args);
  assert.equal(r.status,status,fault??'nominal');assert.equal(r.financialWrites,0);
  assert.deepEqual(f.mutations,writes);
  assert.equal(f.current().version,version);
  if(!['expired','lost-stage','editor-owner-drift','unexpected-extra-editor-file'].includes(fault))
    assert.deepEqual(f.current().head,editor);
}
const secret='fixture-no-log-access-token';
for(const [fault,expected] of [[null,'AUTHENTICATED_READ_ONLY_VERIFIED'],['alien','UNVERIFIED'],
  ['owner-still-writing','UNVERIFIED'],['denied','UNHEALTHY_SETTLED'],['bad-denial','UNVERIFIED']]){
  let post=0,get=0;
  const r=await probe({webUrl,accessToken:secret,fetchImpl:async (url,args)=>{
    assert.ok(!url.includes(secret));
    if(args.method==='POST'){
      assert.equal(url,webUrl);assert.equal(args.body.get('action'),'getWriterGateStatus');
      assert.equal(++post===2,args.body.get('accessToken')===secret);
      return {status:302,headers:new Headers({location:fault==='alien'?'https://example.invalid/macros/echo':
        'https://script.googleusercontent.com/macros/echo?fixture='+post})};
    }
    assert.equal(args.body,undefined);assert.equal(args.headers,undefined);++get;
    return {ok:true,json:async()=>get===1&&fault!=='bad-denial'||fault==='denied'?{status:'error',message:'인증 실패'}:
      {status:'ok',writerGate:{mode:'DRAINING',activeCount:fault==='owner-still-writing'?1:0,repairAuthorized:false}}};
  }});
  assert.equal(r,expected,fault??'nominal');
  assert.equal(get,fault==='alien'?0:fault==='bad-denial'?1:2);
}
console.log('Maintenance publisher: 20 fault and transport cases passed; isolated substitute only.');
