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
 readFence,readDeploymentHealth,journal,fetchImpl=fetch,clock=Date.now,plan=planOperatingAppDataStage}={}){
 ensure(id(project)&&id(deployment)&&typeof token==='string'&&token&&typeof source==='string'&&
   typeof readFence==='function'&&typeof approval==='function'&&typeof readDeploymentHealth==='function'&&
   typeof journal?.read==='function'&&typeof journal?.cas==='function','APPDATA_STAGE_PROVIDER_UNBOUND');
 const root='https://script.googleapis.com/v1/projects/'+project+'/';
 async function api(path,method='GET',body){
  const r=await fetchImpl(root+path,{method,redirect:'error',signal:AbortSignal.timeout(15000),
    headers:{authorization:'Bearer '+token,accept:'application/json',...(body?{'content-type':'application/json'}:{})},
    ...(body?{body:JSON.stringify(body)}:{})});
  ensure(r.ok,'APPDATA_STAGE_API_FAILED_'+r.status);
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
  return api(path,method,payload);
 }
 await verifyFence();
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
