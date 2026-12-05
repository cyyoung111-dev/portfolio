// Read-only candidate; no CLI, token minting, deployment or project writes.
import {createHash} from 'node:crypto';
import {assessSheetsDependencyOnly} from './gas-manifest-settings-review.mjs';
const ROOT='https://script.googleapis.com/v1/projects/';
const isId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{15,160}$/.test(x);
const hash=s=>createHash('sha256').update(s.replace(/\r\n/g,'\n')).digest('hex');
const bad=reason=>({status:'BLOCKED',reason,mode:'READ_ONLY',deployAuthorized:false});
export async function inspectManifestPair({scriptId, deploymentId, accessToken, fetchImpl=fetch}={}){
 if(!isId(scriptId)||!isId(deploymentId)||typeof accessToken!=='string'||!accessToken.trim())return bad('READ_ONLY_INPUT_UNVERIFIED');
 const base=ROOT+scriptId;
 async function get(path){
  const url=new URL(base+path);
  if(url.origin!=='https://script.googleapis.com'||!url.pathname.startsWith('/v1/projects/'+scriptId+'/'))throw Error('ENDPOINT_UNVERIFIED');
  let r;try{r=await fetchImpl(url.toString(),{method:'GET',redirect:'error',headers:{authorization:'Bearer '+accessToken},signal:AbortSignal.timeout(12000)});}
  catch{throw Error('MANIFEST_READ_UNAVAILABLE');}
  if(!r?.ok)throw Error(r?.status===401||r?.status===403?'MANIFEST_READ_ACCESS_REQUIRED':'MANIFEST_READ_UNAVAILABLE');
  try{return await r.json();}catch{throw Error('MANIFEST_RESPONSE_UNVERIFIED');}
 }
 function version(d){
  const conf=d?.deploymentConfig, v=conf?.versionNumber;
  if(d?.deploymentId!==deploymentId||conf?.scriptId!==scriptId||conf?.manifestFileName!=='appsscript'||
     !Number.isSafeInteger(v)||v<1)throw Error('PUBLISHED_VERSION_UNVERIFIED');
  return v;
 }
 function paired(c){
  if(c?.scriptId!==scriptId||!Array.isArray(c.files)||c.files.length!==2)throw Error('PROJECT_FILE_SCOPE_UNVERIFIED');
  const a=c.files.filter(x=>x?.name==='appsscript'&&x?.type==='JSON');
  const b=c.files.filter(x=>x?.type==='SERVER_JS');
  if(a.length!==1||b.length!==1||typeof a[0].source!=='string'||typeof b[0].source!=='string'||typeof b[0].name!=='string')
    throw Error('PROJECT_FILE_SCOPE_UNVERIFIED');
  return {manifest:a[0].source,manifestSha:hash(a[0].source),serverName:b[0].name,serverSha:hash(b[0].source)};
 }
 try{
  const before=version(await get('/deployments/'+deploymentId));
  const [published,head]=await Promise.all([get('/content?versionNumber='+before).then(paired),get('/content').then(paired)]);
  const [stableVersion,stableHead]=await Promise.all([get('/deployments/'+deploymentId).then(version),get('/content').then(paired)]);
  if(before!==stableVersion||head.manifestSha!==stableHead.manifestSha||head.serverName!==stableHead.serverName||
    head.serverSha!==stableHead.serverSha)return bad('SOURCE_MOVED_DURING_READ');
  if(published.serverName!==head.serverName||published.serverSha!==head.serverSha)
    return bad('SERVER_SOURCE_DIFF_REQUIRES_SEPARATE_REVIEW');
  const result=assessSheetsDependencyOnly({publishedSource:published.manifest,headSource:head.manifest,
    expectedPublishedSha:published.manifestSha,expectedHeadSha:head.manifestSha});
  return {...result,mode:'READ_ONLY',publishedVersion:before,verifiedStablePair:true};
 }catch(e){
  const allowed=['ENDPOINT_UNVERIFIED','MANIFEST_READ_UNAVAILABLE','MANIFEST_READ_ACCESS_REQUIRED',
    'MANIFEST_RESPONSE_UNVERIFIED','PUBLISHED_VERSION_UNVERIFIED','PROJECT_FILE_SCOPE_UNVERIFIED'];
  return bad(allowed.includes(e.message)?e.message:'MANIFEST_REVIEW_UNVERIFIED');
 }
}

