import {createHash} from 'node:crypto';
import {planOperatingAppDataStage} from './production-stage-plan.mjs';
const id=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{15,180}$/.test(s);
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const ensure=(ok,c)=>{if(!ok)throw Error(c);};
const canonical=a=>a.map(({name,type,source})=>({name,type,source})).sort((a,b)=>a.name.localeCompare(b.name));
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const fhash=a=>hash(canonical(a));

/** Publish only the inactive compatible release; no pointer or financial mutations.
 * The owner and rollout observers intentionally must be supplied by production. */
export async function stageProtectedAppData({project,deployment,token,source,approval,
 readFence,readDeploymentHealth,journal,savePrevious,fetchImpl=fetch,clock=Date.now,plan=planOperatingAppDataStage}={}){
 ensure(id(project)&&id(deployment)&&typeof token==='string'&&token&&typeof source==='string'&&
   typeof readFence==='function'&&typeof approval==='function'&&typeof readDeploymentHealth==='function'&&typeof savePrevious==='function'&&
   typeof journal?.read==='function'&&typeof journal?.cas==='function','APPDATA_STAGE_PROVIDER_UNBOUND');
 const root='https://script.googleapis.com/v1/projects/'+project+'/';
 async function api(path,method='GET',body){
  const r=await fetchImpl(root+path,{method,redirect:'error',signal:AbortSignal.timeout(15000),
    headers:{authorization:'Bearer '+token,accept:'application/json',...(body?{'content-type':'application/json'}:{})},
    ...(body?{body:JSON.stringify(body)}:{})});
  if(!r.ok){
    const e=Error('APPDATA_STAGE_API_FAILED_'+r.status);
    // A transport error, timeout, 429, or 5xx is never a terminal rejection.
    if([400,403,404,412].includes(r.status))e.providerRejected=r.status;
    throw e;
  }
  return r.json();
 }
 const dep='deployments/'+deployment;
 async function deploymentAt(expectedVersion){
  const result=await api(dep),c=result?.deploymentConfig;
  ensure(result?.deploymentId===deployment&&c?.scriptId===project&&c.manifestFileName==='appsscript'&&
    result.entryPoints?.length===1&&result.entryPoints[0].entryPointType==='WEB_APP'&&
    (expectedVersion===undefined||c.versionNumber===expectedVersion),'APPDATA_STAGE_DEPLOYMENT_DRIFT');
  return c;
 }
 async function contents(v){
  const o=await api('content'+(v===undefined?'':'?versionNumber='+v));
  ensure(o?.scriptId===project&&Array.isArray(o.files),'APPDATA_STAGE_SOURCE_UNVERIFIED');
  return o.files;
 }
 const before=await deploymentAt(),version=before.versionNumber;
 const [editor,published]=await Promise.all([contents(),contents(version)]);
 const initialFence=await readFence();
 const release=plan({version,editor,published,source,activeAppDataPointer:initialFence?.activeAppDataPointer,activeLegacyMode:initialFence?.storage});
 const key=hash([project,deployment,version,fhash(editor),fhash(published),release.exactSourceSha]);
 const permit=await approval(key);
 ensure(permit?.key===key&&permit?.project===project&&permit?.deployment===deployment&&
   permit?.sourceSha===release.exactSourceSha&&hex(permit?.id)&&permit?.scope==='PUBLISH_DORMANT_APPDATA_RELEASE'&&
   Number.isSafeInteger(permit.expiresAt)&&clock()<permit.expiresAt,'APPDATA_STAGE_APPROVAL_UNVERIFIED');
 let prior=await journal.read(key);
 ensure(!prior,'APPDATA_STAGE_PRIOR_ATTEMPT_REQUIRES_READBACK');
 async function verifyFence(){
   const f=await readFence(),now=clock();
   ensure(f?.project===project&&f?.deployment===deployment&&f?.phase==='DRAINING'&&f?.storage==='LEGACY'&&
     f.activeAppDataPointer===false&&f.activeWriters===0&&f.externalWriterExclusion===true&&
     f.rollbackReady===true&&f.sourceSha===release.exactSourceSha&&f.witness===initialFence?.witness&&hex(f.witness)&&
     Number.isSafeInteger(f.checkedAt)&&now-f.checkedAt>=0&&now-f.checkedAt<=12000&&f.validUntil>now&&
     now<permit.expiresAt,'APPDATA_STAGE_WRITER_FENCE_UNVERIFIED');
 }
 async function record(phase,v=version){
  const next={key,phase,v,release:release.exactSourceSha,permit:permit.id};
  ensure(await journal.cas(key,prior,next)===true,'APPDATA_STAGE_JOURNAL_CAS');
  ensure(JSON.stringify(await journal.read(key))===JSON.stringify(next),'APPDATA_STAGE_JOURNAL_READBACK_FAILED');
  prior=next;
 }
 async function mutate(phase,path,method,payload,v){
  await verifyFence();await record(phase+'_WAIT_ACK',v);await verifyFence();
  try{return await api(path,method,payload);}
  catch(e){
   if(e.providerRejected)await record(phase+'_REJECTED',v);
   throw e;
  }
 }
 await verifyFence();
 await deploymentAt(version);
 ensure(fhash(await contents())===fhash(editor)&&fhash(await contents(version))===fhash(published),'APPDATA_STAGE_BASELINE_CHANGED');
 const saved=await savePrevious({version,editor:canonical(editor),published:canonical(published)});
 ensure(saved?.version===version&&Array.isArray(saved.editor)&&Array.isArray(saved.published)&&
   fhash(saved.editor)===fhash(editor)&&fhash(saved.published)===fhash(published),'APPDATA_STAGE_BACKUP_UNVERIFIED');
 await deploymentAt(version);
 ensure(fhash(await contents())===fhash(editor)&&fhash(await contents(version))===fhash(published),'APPDATA_STAGE_BASELINE_CHANGED');
 await mutate('WEB_CODE','content','PUT',{files:release.forVersioned});
 ensure(fhash(await contents())===fhash(release.forVersioned),'APPDATA_STAGE_WEB_CODE_READBACK');
 const made=await mutate('VERSION','versions','POST',{description:'Inactive snapshot runtime '+release.normalizedSourceSha.slice(0,12)});
 ensure(made?.scriptId===project&&Number.isSafeInteger(made.versionNumber)&&made.versionNumber>version,'APPDATA_STAGE_CREATED_VERSION_UNVERIFIED');
 const v=made.versionNumber;
 ensure(fhash(await contents(v))===fhash(release.forVersioned),'APPDATA_STAGE_IMMUTABLE_VERSION_DRIFT');
 await mutate('EDITOR_CODE','content','PUT',{files:release.forEditor},v);
 ensure(fhash(await contents())===fhash(release.forEditor),'APPDATA_STAGE_EDITOR_READBACK');
 await deploymentAt(version);
 const moved=await mutate('DEPLOYMENT',dep,'PUT',{deploymentConfig:{scriptId:project,manifestFileName:before.manifestFileName,
   versionNumber:v,description:before.description??''}},v);
 ensure(moved?.deploymentId===deployment,'APPDATA_STAGE_DEPLOYMENT_ACK_UNVERIFIED');
 await deploymentAt(v);
 ensure(fhash(await contents())===fhash(release.forEditor)&&
   fhash(await contents(v))===fhash(release.forVersioned),'APPDATA_STAGE_FINAL_PAIR_UNVERIFIED');
 const h=await readDeploymentHealth({version:v,expectedSource:release.normalizedSourceSha});
 ensure(h?.route==='LEGACY'&&h?.appdataActivated===false&&h?.executedSource===release.normalizedSourceSha,
   'APPDATA_STAGE_RUNTIME_UNVERIFIED');
 await record('STAGED_LEGACY_CONFIRMED',v);
 return {published:true,version:v,storageChanged:false,financialWrites:0,automaticSaveVerified:false};
}

// Restore code only, never the storage pointer or writer gate. The backup
// pair is re-pinned to the release key and confirmed against the immutable
// baseline. A lost publish response requires independent readback of the exact
// staged pair. No uncertain mutation is replayed.
export async function rollbackProtectedAppData({project,deployment,token,source,previous,stagedVersion,
 approval,readFence,journal,fetchImpl=fetch,clock=Date.now,plan=planOperatingAppDataStage}={}){
 ensure(id(project)&&id(deployment)&&typeof token==='string'&&token&&typeof source==='string'&&
   typeof readFence==='function'&&typeof approval==='function'&&typeof journal?.read==='function'&&
   typeof journal?.cas==='function'&&Number.isSafeInteger(previous?.version)&&
   Number.isSafeInteger(stagedVersion)&&stagedVersion>previous.version,'APPDATA_ROLLBACK_UNBOUND');
 const root='https://script.googleapis.com/v1/projects/'+project+'/';
 const d='deployments/'+deployment,v=previous.version;
 async function api(path,method='GET',body){
   const r=await fetchImpl(root+path,{method,redirect:'error',signal:AbortSignal.timeout(15000),
     headers:{authorization:'Bearer '+token,accept:'application/json',...(body?{'content-type':'application/json'}:{})},
     ...(body?{body:JSON.stringify(body)}:{})});
   ensure(r.ok,'APPDATA_ROLLBACK_API_FAILED');return r.json();
 }
 async function contents(version){
   const x=await api('content'+(version===undefined?'':'?versionNumber='+version));
   ensure(x?.scriptId===project&&Array.isArray(x.files),'APPDATA_ROLLBACK_CONTENT_UNVERIFIED');return x.files;
 }
 async function pointer(version){
   const x=await api(d),c=x?.deploymentConfig;
   ensure(x?.deploymentId===deployment&&c?.scriptId===project&&c.versionNumber===version&&
     c.manifestFileName==='appsscript'&&x.entryPoints?.length===1&&x.entryPoints[0].entryPointType==='WEB_APP',
     'APPDATA_ROLLBACK_POINTER_DRIFT');
   return c;
 }
 const initial=await readFence();
 const release=plan({version:v,editor:previous.editor,published:previous.published,source,
   activeAppDataPointer:initial?.activeAppDataPointer,activeLegacyMode:initial?.storage});
 const key=hash([project,deployment,v,fhash(previous.editor),fhash(previous.published),release.exactSourceSha]);
 const p=await approval(key);
 ensure(p?.key===key&&p?.project===project&&p?.deployment===deployment&&p?.sourceSha===release.exactSourceSha&&
   p.scope==='ROLLBACK_DORMANT_APPDATA_RELEASE'&&hex(p.id)&&Number.isSafeInteger(p.expiresAt)&&p.expiresAt>clock(),
   'APPDATA_ROLLBACK_APPROVAL_UNVERIFIED');
 let prior=await journal.read(key);
 ensure(prior?.key===key&&['STAGED_LEGACY_CONFIRMED','DEPLOYMENT_WAIT_ACK'].includes(prior?.phase)&&prior?.v===stagedVersion&&
   prior?.release===release.exactSourceSha&&hex(prior.permit),'APPDATA_ROLLBACK_STAGE_UNSETTLED');
 async function fence(){
   const f=await readFence(),now=clock();
   ensure(f?.project===project&&f?.deployment===deployment&&f?.phase==='DRAINING'&&f?.storage==='LEGACY'&&
     f.activeAppDataPointer===false&&f.activeWriters===0&&f.externalWriterExclusion===true&&f.rollbackReady===true&&
     f.sourceSha===release.exactSourceSha&&f.witness===initial?.witness&&hex(f.witness)&&
     Number.isSafeInteger(f.checkedAt)&&now-f.checkedAt>=0&&now-f.checkedAt<=12000&&f.validUntil>now&&now<p.expiresAt,
     'APPDATA_ROLLBACK_FENCE_UNVERIFIED');
 }
 async function record(phase,w){
   const next={key,phase,v:w,release:release.exactSourceSha,permit:p.id};
   ensure(await journal.cas(key,prior,next)===true,'APPDATA_ROLLBACK_JOURNAL_RACE');
   ensure(JSON.stringify(await journal.read(key))===JSON.stringify(next),'APPDATA_ROLLBACK_JOURNAL_UNVERIFIED');
   prior=next;
 }
 const current=await pointer(stagedVersion);
 const [actual,immutable,base]=await Promise.all([contents(),contents(stagedVersion),contents(v)]);
 ensure(fhash(actual)===fhash(release.forEditor)&&fhash(immutable)===fhash(release.forVersioned)&&
   fhash(base)===fhash(previous.published),'APPDATA_ROLLBACK_BASELINE_DRIFT');
 await fence();await record('ROLLBACK_DEPLOYMENT_WAIT_ACK',stagedVersion);await fence();
 const restored=await api(d,'PUT',{deploymentConfig:{scriptId:project,manifestFileName:current.manifestFileName,
   versionNumber:v,description:current.description??''}});
 ensure(restored?.deploymentId===deployment,'APPDATA_ROLLBACK_DEPLOYMENT_ACK_UNVERIFIED');
 await pointer(v);
 ensure(fhash(await contents())===fhash(release.forEditor),'APPDATA_ROLLBACK_EDITOR_DRIFT');
 await fence();await record('ROLLBACK_EDITOR_WAIT_ACK',stagedVersion);await fence();
 await api('content','PUT',{files:previous.editor});
 await pointer(v);
 ensure(fhash(await contents())===fhash(previous.editor)&&fhash(await contents(v))===fhash(previous.published),
   'APPDATA_ROLLBACK_FINAL_PAIR_UNVERIFIED');
 await fence();await record('ROLLED_BACK_LEGACY_CONFIRMED',v);
 return {restored:true,version:v,storageChanged:false,resumed:false,financialWrites:0};
}


// Editor may be changed while the published deployment is still the verified
// baseline (e.g. Google explicitly rejected creation of the immutable version).
// Only provider-rejected phases qualify. Do not infer terminality from a lost
// response, an aged journal, a zero process count, or an unchanged pointer.
export async function restoreUnpublishedAppDataEditor({project,deployment,token,source,
 previous,approval,readFence,journal,fetchImpl=fetch,clock=Date.now,plan=planOperatingAppDataStage}={}){
 ensure(id(project)&&id(deployment)&&typeof token==='string'&&token&&typeof source==='string'&&
   typeof approval==='function'&&typeof readFence==='function'&&typeof journal?.read==='function'&&
   typeof journal?.cas==='function'&&Number.isSafeInteger(previous?.version),'APPDATA_PARTIAL_RESTORE_UNBOUND');
 const v=previous.version, initial=await readFence();
 const release=plan({version:v,editor:previous.editor,published:previous.published,source,
   activeAppDataPointer:initial?.activeAppDataPointer,activeLegacyMode:initial?.storage});
 const key=hash([project,deployment,v,fhash(previous.editor),fhash(previous.published),release.exactSourceSha]);
 const p=await approval(key),prior=await journal.read(key);
 ensure(p?.key===key&&p.project===project&&p.deployment===deployment&&p.sourceSha===release.exactSourceSha&&
   p.scope==='ROLLBACK_DORMANT_APPDATA_RELEASE'&&hex(p.id)&&Number.isSafeInteger(p.expiresAt)&&clock()<p.expiresAt,
   'APPDATA_PARTIAL_RESTORE_APPROVAL');
 const atBase=['WEB_CODE_REJECTED','VERSION_REJECTED'];
 const afterVersion=['EDITOR_CODE_REJECTED','DEPLOYMENT_REJECTED'];
 ensure(prior?.key===key&&prior.release===release.exactSourceSha&&hex(prior.permit)&&
   ((atBase.includes(prior.phase)&&prior.v===v)||(afterVersion.includes(prior.phase)&&
     Number.isSafeInteger(prior.v)&&prior.v>v)),'APPDATA_PARTIAL_RESTORE_REJECTION_UNVERIFIED');
 const root='https://script.googleapis.com/v1/projects/'+project+'/';
 const route='deployments/'+deployment;
 async function req(path,method='GET',body){
   const r=await fetchImpl(root+path,{method,redirect:'error',signal:AbortSignal.timeout(15000),
     headers:{authorization:'Bearer '+token,accept:'application/json',...(body?{'content-type':'application/json'}:{})},
     ...(body?{body:JSON.stringify(body)}:{})});
   ensure(r.ok,'APPDATA_PARTIAL_RESTORE_HTTP_'+r.status);
   return r.json();
 }
 async function src(path){
   const a=await req(path);ensure(a?.scriptId===project&&Array.isArray(a.files),'APPDATA_PARTIAL_RESTORE_FILE_SCOPE');
   return fhash(a.files);
 }
 async function fence(){
   const f=await readFence(),now=clock();
   ensure(f?.project===project&&f.deployment===deployment&&f.phase==='DRAINING'&&f.storage==='LEGACY'&&
     f.activeAppDataPointer===false&&f.activeWriters===0&&f.externalWriterExclusion===true&&f.rollbackReady===true&&
     f.sourceSha===release.exactSourceSha&&hex(f.witness)&&f.witness===initial.witness&&
     Number.isSafeInteger(f.checkedAt)&&now>=f.checkedAt&&now-f.checkedAt<=12000&&now<f.validUntil&&now<p.expiresAt,
     'APPDATA_PARTIAL_RESTORE_FENCE');
 }
 const orig=fhash(previous.editor), expected=prior.phase==='WEB_CODE_REJECTED'?orig:
   fhash(prior.phase==='DEPLOYMENT_REJECTED'?release.forEditor:release.forVersioned);
 async function verifyBase(){
   const d=await req(route),c=d?.deploymentConfig;
   ensure(d?.deploymentId===deployment&&c?.scriptId===project&&c.versionNumber===v&&
     c.manifestFileName==='appsscript'&&d.entryPoints?.length===1&&d.entryPoints[0].entryPointType==='WEB_APP'&&
     await src('content?versionNumber='+v)===fhash(previous.published),'APPDATA_PARTIAL_RESTORE_BASELINE_DRIFT');
   if(afterVersion.includes(prior.phase))ensure(await src('content?versionNumber='+prior.v)===fhash(release.forVersioned),
     'APPDATA_PARTIAL_RESTORE_STAGED_IMMUTABLE_DRIFT');
 }
 await fence();await verifyBase();
 ensure(await src('content')===expected,'APPDATA_PARTIAL_RESTORE_EDITOR_DRIFT');
 const pending={key,phase:'PARTIAL_EDITOR_RESTORE_WAIT_ACK',v,release:release.exactSourceSha,permit:p.id};
 ensure(await journal.cas(key,prior,pending)===true,'APPDATA_PARTIAL_RESTORE_JOURNAL_RACE');
 ensure(JSON.stringify(await journal.read(key))===JSON.stringify(pending),'APPDATA_PARTIAL_RESTORE_JOURNAL_UNVERIFIED');
 await verifyBase();await fence();
 ensure(await src('content')===expected,'APPDATA_PARTIAL_RESTORE_EDITOR_DRIFT');
 if(orig!==expected)await req('content','PUT',{files:previous.editor});
 await verifyBase();
 ensure(await src('content')===orig,'APPDATA_PARTIAL_RESTORE_READBACK');
 await fence();
 const done={...pending,phase:'PARTIAL_EDITOR_RESTORED'};
 ensure(await journal.cas(key,pending,done)===true&&JSON.stringify(await journal.read(key))===JSON.stringify(done),
   'APPDATA_PARTIAL_RESTORE_JOURNAL_UNVERIFIED');
 return {restored:true,version:v,storageChanged:false,resumed:false,financialWrites:0};
}
