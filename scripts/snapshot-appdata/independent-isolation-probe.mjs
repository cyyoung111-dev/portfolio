// Owner-local, synthetic-only direct AppData isolation probe. No live source
// identifiers, ledger rows, deployment URLs, or financial credentials in logs.
// This is not a cutover fence or a replacement for the existing writer gate.
import {randomUUID,createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const API='https://www.googleapis.com';
const hash=s=>createHash('sha256').update(s).digest('hex');
const require=(ok,code)=>{if(!ok)throw Error('APPDATA_ISOLATION_'+code);};
const validId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{15,180}$/.test(x);
const allowedDenials=new Set(['notFound','insufficientFilePermissions','appNotAuthorizedToFile','forbidden']);
function denial(r){
 return (r.status===403||r.status===404)&&Array.isArray(r.error?.errors)&&r.error.errors.length>0&&
  r.error.errors.every(e=>allowedDenials.has(e.reason));
}
export async function probeAppDataIsolation({oldToken,newToken,syntheticOnly=false,fetchImpl=fetch}={}){
 require(syntheticOnly===true,'EXPLICIT_SYNTHETIC_APPROVAL_REQUIRED');
 require(typeof oldToken==='string'&&typeof newToken==='string'&&oldToken.length>=20&&newToken.length>=20&&oldToken!==newToken,'DISTINCT_CREDENTIALS_REQUIRED');
 const nonce=randomUUID(), created=[];
 const payload=(side,revision)=>JSON.stringify({schema:'snapshot-isolation-probe-v1',nonce,side,revision});
 async function request(token,method,path,body,type){
  const url=new URL(path,API);
  require(url.origin===API&&/^\/(?:upload\/)?drive\/v3\/files(?:\/[A-Za-z0-9_-]+)?$/.test(url.pathname),'ENDPOINT');
  let r;
  try{r=await fetchImpl(url.href,{method,redirect:'error',signal:AbortSignal.timeout(15000),
    headers:{authorization:'Bearer '+token,...(type?{'content-type':type}:{})},...(body===undefined?{}:{body})});}
  catch{throw Error('APPDATA_ISOLATION_REQUEST_UNCERTAIN');}
  const text=await r.text();
  if(r.ok)return {ok:true,status:r.status,text};
  let error;try{error=JSON.parse(text).error;}catch{}
  return {ok:false,status:r.status,error};
 }
 async function create(token,side){
  const name='portfolio-isolation-probe-'+nonce+'-'+side+'.json', boundary='probe_'+nonce;
  const body=['--'+boundary,'Content-Type: application/json; charset=UTF-8','',
    JSON.stringify({name,parents:['appDataFolder'],mimeType:'application/json'}),
    '--'+boundary,'Content-Type: application/json','',payload(side,0),'--'+boundary+'--',''].join('\r\n');
  const r=await request(token,'POST','/upload/drive/v3/files?uploadType=multipart&fields=id,name,spaces',body,'multipart/related; boundary='+boundary);
  require(r.ok,'CREATE_UNVERIFIED');
  let f;try{f=JSON.parse(r.text);}catch{}
  require(validId(f?.id)&&f.name===name&&f.spaces?.includes('appDataFolder'),'CREATED_OBJECT_UNVERIFIED');
  require(!created.some(x=>x.id===f.id),'DUPLICATE_ID');
  const ref={id:f.id,token,side};created.push(ref);return ref;
 }
 const get=(token,ref)=>request(token,'GET','/drive/v3/files/'+ref.id+'?alt=media');
 const put=(token,ref,raw)=>request(token,'PATCH','/upload/drive/v3/files/'+ref.id+'?uploadType=media&fields=id',raw,'application/json');
 async function expectContent(ref,revision){
  const r=await get(ref.token,ref);
  require(r.ok&&r.text===payload(ref.side,revision),'READBACK_MISMATCH');return hash(r.text);
 }
 async function advance(ref,revision){
  const r=await put(ref.token,ref,payload(ref.side,revision));require(r.ok,'CONTROL_WRITE_FAILED');
  return expectContent(ref,revision);
 }
 let result, failure, cleanup=[];
 try{
  const old=await create(oldToken,'old'), next=await create(newToken,'new');
  await expectContent(old,0);await expectContent(next,0);
  await advance(old,1);const before=await advance(next,1);
  const oldRead=await get(oldToken,next);
  require(denial(oldRead),'OLD_READ_NOT_DENIED');
  const oldWrite=await put(oldToken,next,payload('new',99));
  require(denial(oldWrite),'OLD_WRITE_NOT_DENIED');
  const after=await expectContent(next,1);
  require(before===after,'TARGET_CHANGED');
  await advance(old,2);const final=await advance(next,2);
  result={status:'DIRECT_SYNTHETIC_ISOLATION_OBSERVED',oldReadStatus:oldRead.status,oldWriteStatus:oldWrite.status,
   oldPositiveControl:true,newPositiveControl:true,deniedWritePreservedHash:before===after,beforeSha:before,afterSha:after,
   finalSha:final,providerProxyExclusionVerified:false,sharedLedgerNavExclusionVerified:false,
   productionCutoverAuthorized:false,financialWrites:0};
 }catch(e){failure=e;}
 // Only IDs minted by this invocation are eligible for removal. No supplied
 // file IDs, discovery sweeps, or deletion of existing portfolio objects.
 for(const ref of created.reverse()){
  try{
   const r=await request(ref.token,'DELETE','/drive/v3/files/'+ref.id);
   cleanup.push({side:ref.side,removed:r.ok&&r.status===204});
  }catch{cleanup.push({side:ref.side,removed:false});}
 }
 require(cleanup.every(x=>x.removed),'SYNTHETIC_CLEANUP_UNVERIFIED');
 if(failure)throw Error(/^APPDATA_ISOLATION_[A-Z_]+$/.test(failure?.message??'')?failure.message:'APPDATA_ISOLATION_UNVERIFIED');
 require(cleanup.length===2&&cleanup.every(x=>x.removed),'SYNTHETIC_CLEANUP_UNVERIFIED');
 return {...result,syntheticObjectsCreated:2,syntheticObjectsRemoved:2};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  console.log(JSON.stringify(await probeAppDataIsolation({
   oldToken:process.env.ISOLATION_OLD_RUNTIME_TOKEN,newToken:process.env.ISOLATION_NEW_RUNTIME_TOKEN,
   syntheticOnly:process.argv.includes('--synthetic-only')
  })));
 }catch(e){console.error(/^APPDATA_ISOLATION_[A-Z_]+$/.test(e?.message??'')?e.message:'APPDATA_ISOLATION_UNVERIFIED');process.exitCode=1;}
}
