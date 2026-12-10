import {randomBytes} from 'node:crypto';

const sha=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const origin='https://script.google.com';
const route=/^\/macros\/s\/([a-zA-Z0-9_-]{15,180})\/exec$/;
const fail=()=>{throw Error('APPDATA_LIVE_HEALTH_UNVERIFIED');};
// Called only after the protected release controller reads back the immutable
// deployment and editor pair. This is an independent execution receipt, not a
// claim based on a version label. It cannot issue a save or change the pointer.
export function createAppDataDeploymentHealth({url,deployment,token,readFenceForAudit,fetchImpl=fetch}={}){
 const base=new URL(url);
 if(base.origin!==origin||base.username||base.password||base.search||base.hash||
    route.exec(base.pathname)?.[1]!==deployment||typeof token!=='string'||token.length<12)fail();
 async function read(accessToken){
   const u=new URL(base.href);
   u.searchParams.set('action','getWriterGateStatus');
   u.searchParams.set('accessToken',accessToken);
   const opt={method:'GET',redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(12000)};
   let r=await fetchImpl(u.href,opt);
   if([301,302,303,307,308].includes(r.status)){
     const next=new URL(r.headers.get('location')||'',base);
     if(next.origin!=='https://script.googleusercontent.com'||next.pathname!=='/macros/echo'||
        next.username||next.password||next.hash||next.search.includes(encodeURIComponent(accessToken)))fail();
     r=await fetchImpl(next.href,opt);
   }
   if(!r.ok)fail();
   return r.json();
 }
 return async function health({version,expectedSource}={}){
   if(!Number.isSafeInteger(version)||version<1||!sha(expectedSource))fail();
   try{
     const denied=await read(randomBytes(24).toString('hex'));
     if(denied?.status!=='error'||denied.message!=='인증 실패'||denied.snapshotStorage)fail();
     const out=await read(token), x=out?.snapshotStorage, g=out?.writerGate;
     let baselineAuditCount=0;
     // The normal path still requires zero. A protected dormant-code stage
     // may preserve signed archival evidence without activating storage.
     if(typeof readFenceForAudit==='function'){
       const fence=await readFenceForAudit();
       if(fence?.deployment!==deployment||fence.phase!=='DRAINING'||fence.storage!=='LEGACY'||
         fence.activeAppDataPointer!==false||fence.storageActivationAuthorized!==false||fence.activeWriters!==0||
         !Number.isSafeInteger(fence.preservedAuditCount)||fence.preservedAuditCount<0||!sha(fence.witness))fail();
       baselineAuditCount=fence.preservedAuditCount;
     }
     if(out?.status!=='ok' ||g?.mode!=='DRAINING'||g.activeCount!==0||
        g.expiredUnconfirmedCount!==baselineAuditCount||g.approvalPresent!==false||x?.mode!=='LEGACY'||
        x.phase!=='SAVES_PAUSED'||x.executedSource!==expectedSource)fail();
     return {route:'LEGACY',appdataActivated:false,executedSource:x.executedSource};
   }catch{fail();}
 };
}
