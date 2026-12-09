import {createHash,randomUUID} from 'node:crypto';
import {isPortfolioPublisherFence} from './portfolio-publisher-fence.mjs';
import {isDeepStrictEqual as same} from 'node:util';
import {planMaintenanceStatusCutover,verifyMaintenanceStatusCutover} from './compose-portfolio-maintenance-status-review.mjs';

const prior=376;
const candidate='b2581890c30a6822c69aeab7cbd83136e24b9dc994ef4adff655c1a7caa74979';
const identifier=/^[a-zA-Z0-9_-]{15,180}$/;
const sha=s=>createHash('sha256').update(s).digest('hex');
const pack=files=>files.map(({name,type,source})=>({name,type,source})).sort((a,b)=>a.name.localeCompare(b.name));
const check=(ok,code)=>{if(!ok)throw Error(code);};

// No CLI or auto-dispatch: the production caller must hold the real editor/HEAD
// exclusion continuously, not merely supply a point-in-time status or approval.
// Neither this publisher nor its fence operation may edit financial data.
export async function publishPortfolioMaintenanceStatus({
  scriptId,webUrl,oauth,fetchImpl=fetch,fence,bindMain,probe,checkpoint,recovery
}={}) {
  let step='binding',sent=false,version=null;
  const result=(status)=>({status,step,version,financialWrites:0});
  try{
    const m=webUrl?.match(/^https:\/\/script\.google\.com\/macros\/s\/([a-zA-Z0-9_-]{15,180})\/exec$/);
    check(identifier.test(scriptId??'')&&m&&typeof oauth==='string'&&oauth&&
      typeof bindMain==='function'&&typeof probe==='function'&&
      typeof checkpoint==='function','BINDING_REQUIRED');
    const dep=m[1];
    check(isPortfolioPublisherFence(fence,{scriptId,deploymentId:dep}),'REAL_FENCE_REQUIRED');
    check(typeof recovery?.persist==='function'&&typeof recovery?.read==='function','RECOVERY_PORT_REQUIRED');
    const attemptId=randomUUID();
    const root='https://script.googleapis.com/v1/projects/'+scriptId+'/';
    const pathname='deployments/'+dep;
    async function api(path,method='GET',body){
      const reply=await fetchImpl(root+path,{method,redirect:'error',signal:AbortSignal.timeout(25000),
        headers:{authorization:'Bearer '+oauth,accept:'application/json',
          ...(body===undefined?{}:{'content-type':'application/json'})},
        ...(body===undefined?{}:{body:JSON.stringify(body)})});
      check(reply.ok,'HTTP_UNVERIFIED');
      return reply.json();
    }
    const content=async suffix=>{
      const data=await api('content'+suffix);
      check(data.scriptId===scriptId,'PROJECT_CHANGED');
      return data.files;
    };
    const routing=r=>r?.entryPoints?.filter(e=>e?.entryPointType==='WEB_APP').map(e=>e.webApp);
    const initial=await api(pathname);
    const cfg=initial?.deploymentConfig;
    check(initial.deploymentId===dep&&cfg?.scriptId===scriptId&&cfg?.manifestFileName==='appsscript'&&
      cfg.versionNumber===prior&&routing(initial)?.length===1&&routing(initial)[0]?.url===webUrl,
      'DEPLOYMENT_CHANGED');
    const config=number=>({scriptId,manifestFileName:cfg.manifestFileName,
      ...(typeof cfg.description==='string'?{description:cfg.description}:{}),versionNumber:number});
    const pointer=async number=>{
      const d=await api(pathname);
      check(d.deploymentId===dep&&same(d.deploymentConfig,{...cfg,versionNumber:number})&&
        same(routing(d),routing(initial)),'POINTER_OR_ACCESS_CHANGED');
    };
    const baseline=await content('?versionNumber='+prior);
    const editor=await content('');
    const plan=planMaintenanceStatusCutover({published:baseline,editor,previousVersion:prior});
    check(sha(plan.stage.find(f=>f.type==='SERVER_JS').source)===candidate,'CANDIDATE_CHANGED');
    const atEditor=async files=>check(same(pack(await content('')),pack(files)),'EDITOR_CHANGED');
    let baselineSha=null;
    const set=async (name,expectedEditor,expectedPointer,path,method,body)=>{
      step=name;
      return fence.guard(async ()=>{
        check(await bindMain()===true,'RELEASE_REF_CHANGED');
        await pointer(expectedPointer);
        await atEditor(expectedEditor);
        // Durable checkpoint precedes every mutation. An ambiguous response is
        // never retried and never treated as proof that an operation settled.
        check(await checkpoint({step,attemptId,baselineSha,version,previousVersion:prior,sourceSha256:candidate})===true,'CHECKPOINT_UNVERIFIED');
        sent=true;
        return api(path,method,body);
      },{operation:name,minimumRemainingMs:90000});
    };
    step='fence';
    check(await fence.guard(async ()=>{
      await pointer(prior);await atEditor(plan.restore);
      return true;
    },{operation:'initial',minimumRemainingMs:240000})===true,'FENCE_REQUIRED');
    step='verify-recovery-copy';
    const backup={attemptId,scriptId,deploymentId:dep,deploymentConfig:cfg,webApp:routing(initial)[0],
      published:pack(baseline),editor:pack(plan.restore)};
    baselineSha=sha(JSON.stringify(backup));
    check(await fence.guard(async ()=>{
      check(await bindMain()===true,'RELEASE_REF_CHANGED');
      await pointer(prior);await atEditor(plan.restore);
      await recovery.persist(structuredClone(backup));
      const readback=await recovery.read(attemptId);
      return same(readback,backup);
    },{operation:'verify-recovery-copy',minimumRemainingMs:240000})===true,'RECOVERY_COPY_UNVERIFIED');
    await set('stage-editor',plan.restore,prior,'content','PUT',{files:plan.stage});
    // Return editor to its exact baseline even if immutable creation is
    // known to have returned unexpected metadata or verified unexpected bytes.
    const created=await set('capture-version',plan.stage,prior,'versions','POST',{description:'Portfolio save status '+attemptId});
    if(created.scriptId===scriptId&&Number.isSafeInteger(created.versionNumber)&&created.versionNumber>prior)
      version=created.versionNumber;
    step='verify-capture';
    let captured=null;
    if(version!==null)try{captured=await content('?versionNumber='+version);}catch{}
    await set('restore-editor',plan.stage,prior,'content','PUT',{files:plan.restore});
    step='verify-restored-editor';
    await pointer(prior);
    const restored=await content('');
    check(same(pack(restored),pack(plan.restore)),'EDITOR_NOT_RESTORED');
    if(!verifyMaintenanceStatusCutover(plan,{newVersion:version,captured,editorAfter:restored,
      publishedVersion:prior}))return result('ABORTED_EDITOR_RESTORED');
    await set('activate',plan.restore,prior,pathname,'PUT',{deploymentConfig:config(version)});
    step='verify-live-read';
    await pointer(version);await atEditor(plan.restore);
    const status=await fence.guard(()=>probe({webUrl,version,candidateSha256:candidate}),
      {operation:'verify-live-read',minimumRemainingMs:90000});
    if(status==='UNHEALTHY_SETTLED'){
      await set('rollback-pointer',plan.restore,version,pathname,'PUT',{deploymentConfig:config(prior)});
      await pointer(prior);await atEditor(plan.restore);
      return result('ROLLED_BACK_VERIFIED');
    }
    check(status==='AUTHENTICATED_READ_ONLY_VERIFIED','LIVE_READ_UNVERIFIED');
    await pointer(version);await atEditor(plan.restore);
    return result('PUBLISH_VERIFIED');
  }catch{
    // Gate-opening and version deletion are intentionally outside this
    // publisher. A transport failure leaves the lease held for readback.
    return result(sent?'HOLD_FOR_RECONCILIATION':'NO_CHANGE');
  }
}

// Google ContentService uses a one-time redirect for the response. The
// authenticated form is sent only to the exact deployment, never to the
// redirect and never as a query string. No authorization header is forwarded.
export async function probePortfolioMaintenanceStatus({webUrl,accessToken,fetchImpl=fetch}={}){
  if(!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{15,180}\/exec$/.test(webUrl??'')||
     typeof accessToken!=='string'||!accessToken||accessToken.length>512)return 'UNVERIFIED';
  async function once(token){
    const first=await fetchImpl(webUrl,{method:'POST',redirect:'manual',signal:AbortSignal.timeout(15000),
      body:new URLSearchParams({action:'getWriterGateStatus',accessToken:token})});
    let reply=first;
    if([302,303].includes(first.status)){
      const redirect=new URL(first.headers.get('location'));
      check(redirect.origin==='https://script.googleusercontent.com'&&
        redirect.pathname==='/macros/echo'&&!redirect.username&&!redirect.password&&!redirect.hash,
        'RESPONSE_LOCATION_UNVERIFIED');
      reply=await fetchImpl(redirect.href,{method:'GET',redirect:'error',signal:AbortSignal.timeout(15000)});
    }
    check(reply.ok,'LIVE_READ_UNVERIFIED');
    return reply.json();
  }
  try{
    const denied=await once('invalid_probe_'+sha(accessToken).slice(0,16));
    if(denied?.status!=='error'||denied.message!=='인증 실패')return 'UNVERIFIED';
    const valid=await once(accessToken);
    if(valid?.status==='ok'&&valid?.writerGate?.mode==='DRAINING'&&valid.writerGate.activeCount===0&&
       valid.writerGate.repairAuthorized===false)return 'AUTHENTICATED_READ_ONLY_VERIFIED';
    // Explicit web-app denial with correct token is a settled response.
    return valid?.status==='error'&&valid.message==='인증 실패'?'UNHEALTHY_SETTLED':'UNVERIFIED';
  }catch{return 'UNVERIFIED';}
}
