import {createHash,randomUUID} from 'node:crypto';
import {constants as fc} from 'node:fs';
import {link,lstat,mkdir,open,readdir,unlink} from 'node:fs/promises';
import {isAbsolute,join} from 'node:path';

const sha=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const keyOk=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{15,180}$/.test(v);
const stageOk=v=>['PAUSE','STAGE','PROMOTE','REOPEN','ROLLBACK_STAGE','RECOVER_LEGACY'].includes(v);
const stagePhases=['STAGE_PUBLISHED_WAIT_ACK','CAPTURE_WAIT_ACK','STAGE_EDITOR_WAIT_ACK','POINT_WEB_WAIT_ACK',
 'STAGED_LEGACY_CONFIRMED','ROLLBACK_WEB_WAIT_ACK','ROLLBACK_EDITOR_WAIT_ACK','ROLLBACK_LEGACY_CONFIRMED'];
const dormantTransitions=new Map([
 ['', ['WEB_CODE_WAIT_ACK']],
 ['WEB_CODE_WAIT_ACK',['VERSION_WAIT_ACK','WEB_CODE_REJECTED']],
 ['VERSION_WAIT_ACK',['EDITOR_CODE_WAIT_ACK','VERSION_REJECTED']],
 ['EDITOR_CODE_WAIT_ACK',['DEPLOYMENT_WAIT_ACK','EDITOR_CODE_REJECTED']],
 ['DEPLOYMENT_WAIT_ACK',['STAGED_LEGACY_CONFIRMED','ROLLBACK_DEPLOYMENT_WAIT_ACK','DEPLOYMENT_REJECTED']],
 ...['WEB_CODE_REJECTED','VERSION_REJECTED','EDITOR_CODE_REJECTED','DEPLOYMENT_REJECTED'].map(phase=>[phase,['PARTIAL_EDITOR_RESTORE_WAIT_ACK']]),
 ['PARTIAL_EDITOR_RESTORE_WAIT_ACK',['PARTIAL_EDITOR_RESTORED']],
 ['STAGED_LEGACY_CONFIRMED',['ROLLBACK_DEPLOYMENT_WAIT_ACK']],
 ['ROLLBACK_DEPLOYMENT_WAIT_ACK',['ROLLBACK_EDITOR_WAIT_ACK']],
 ['ROLLBACK_EDITOR_WAIT_ACK',['ROLLED_BACK_LEGACY_CONFIRMED']],
]);
const dormantPhases=new Set([...dormantTransitions.values()].flat());
const reopenSteps=new Set(['REOPEN','RECOVER_LEGACY']);
const maxRevision=256;
const maxSize=2048;
const digest=s=>createHash('sha256').update(s).digest('hex');
const filename=r=>String(r).padStart(4,'0')+'.json';

function parse(s,revision){
 const r=JSON.parse(s);
 const keys=allowed=>Object.keys(r).every(k=>allowed.includes(k));
 let valid=r&&r.rev===revision&&sha(r.binding);
 if(valid&&r.type==='releaseMarker'){
  valid=revision===1&&keys(['type','rev','binding','version','op','sourceSha'])&&
    Number.isSafeInteger(r.version)&&r.version>0&&sha(r.op)&&sha(r.sourceSha);
 }else if(valid&&r.type==='unlockChallenge'){
  valid=[1,2].includes(revision)&&keys(['type','rev','binding','window','step','nonce','preparedAt','actionAt','actionDigest'])&&
   keyOk(r.window)&&reopenSteps.has(r.step)&&sha(r.nonce)&&Number.isSafeInteger(r.preparedAt)&&
   (revision===1?(r.actionAt===null&&r.actionDigest===null):
    Number.isSafeInteger(r.actionAt)&&r.actionAt>=r.preparedAt&&r.actionAt-r.preparedAt<=30000&&sha(r.actionDigest));
 }else if(valid&&r.type==='appDataCheckpoint'){
  valid=keys(['type','rev','binding','phase','v','release','permit'])&&
    dormantPhases.has(r.phase)&&Number.isSafeInteger(r.v)&&r.v>0&&sha(r.release)&&sha(r.permit);
 }else if(valid&&r.type==='deployCheckpoint'){
  const i=stagePhases.indexOf(r.phase),withVersion=i>=4;
  valid=i>=0&&revision===i+1&&keys(['type','rev','binding','phase','sourceSha','window','baseDigest','stageVersion'])&&
   keyOk(r.window)&&sha(r.sourceSha)&&(withVersion?
    sha(r.baseDigest)&&Number.isSafeInteger(r.stageVersion)&&r.stageVersion>0:
    r.baseDigest===undefined&&r.stageVersion===undefined);
 }else if(valid){
  valid=keys(['binding','rev','stepIndex','done','outcome','pending','aborting','lastOp'])&&
   Number.isSafeInteger(r.stepIndex)&&r.stepIndex>=0&&r.stepIndex<=5&&
   typeof r.done==='boolean'&&typeof r.aborting==='boolean'&&
   (r.lastOp===null||sha(r.lastOp))&&
   ((r.done&&r.pending===null&&['OPERATING_VERIFIED','ABORTED_LEGACY_RESUMED'].includes(r.outcome))||
    (!r.done&&r.outcome===null&&(r.pending===null||(stageOk(r.pending?.stage)&&sha(r.pending?.op)&&
     Object.keys(r.pending).every(k=>['stage','op','claimRev'].includes(k))&&
     (r.pending.claimRev===undefined||(Number.isSafeInteger(r.pending.claimRev)&&r.pending.claimRev>=1&&r.pending.claimRev<=revision))))));
 }
 if(!valid)throw Error('SNAPSHOT_PRIVATE_JOURNAL_SCHEMA');
 return r;
}

// The owner runner must supply an existing private directory on durable local
// POSIX storage shared by every writer for this exact operation. Never use a
// temporary checkout or a per-job Actions runner disk. No network or credentials.
export async function openSnapshotOwnerJournals(directory){
 if(process.platform==='win32'||typeof directory!=='string'||!isAbsolute(directory))
  throw Error('SNAPSHOT_PRIVATE_JOURNAL_STORAGE');
 async function privateDirectory(dir){
  const st=await lstat(dir);
  if(!st.isDirectory()||(st.mode&0o077)!==0||st.uid!==process.getuid())
   throw Error('SNAPSHOT_PRIVATE_JOURNAL_PERMISSION');
 }
 await privateDirectory(directory);
 async function syncDir(dir){
  const fd=await open(dir,fc.O_RDONLY|fc.O_DIRECTORY|fc.O_NOFOLLOW);
  try{await fd.sync();}finally{await fd.close();}
 }
 const dirFor=(ns,k)=>join(directory,digest(ns+'\0'+k));
 async function current(dir){
  let entries;
  try{await privateDirectory(dir);entries=await readdir(dir);}
  catch(e){if(e.code==='ENOENT')return null;throw e;}
  const revs=entries.filter(n=>/^\d{4}\.json$/.test(n)).map(n=>Number(n.slice(0,4))).sort((a,b)=>a-b);
  if(revs.length>maxRevision||revs.some((r,i)=>r!==i+1))throw Error('SNAPSHOT_PRIVATE_JOURNAL_GAP');
  if(!revs.length)return null;
  const rev=revs.at(-1);
  const fd=await open(join(dir,filename(rev)),fc.O_RDONLY|fc.O_NOFOLLOW|fc.O_NONBLOCK);
  try{
   const st=await fd.stat();
   if(!st.isFile()||st.size>maxSize||st.uid!==process.getuid()||(st.mode&0o077)!==0)
    throw Error('SNAPSHOT_PRIVATE_JOURNAL_PERMISSION');
   return parse(await fd.readFile('utf8'),rev);
  }finally{await fd.close();}
 }
 async function commit(dir,expected,next){
  if(!Number.isSafeInteger(expected)||expected<0||expected>=maxRevision)
   throw Error('SNAPSHOT_PRIVATE_JOURNAL_REV');
  const text=JSON.stringify(next);
  if(typeof text!=='string'||Buffer.byteLength(text)>maxSize)throw Error('SNAPSHOT_PRIVATE_JOURNAL_SIZE');
  parse(text,expected+1);
  try{await mkdir(dir,{mode:0o700});}
  catch(e){if(e.code!=='EEXIST')throw e;}
  await privateDirectory(dir);
  const prior=await current(dir);
  if((prior?.rev??0)!==expected)return false;
  if(prior&&(prior.binding!==next.binding||prior.done===true))
   throw Error('SNAPSHOT_PRIVATE_JOURNAL_BINDING');
  // Write/flush before publication. Hard link is create-if-absent across
  // processes. Exactly one revision is admitted; a lost ack is read back.
  const tmp=join(dir,'.pending-'+randomUUID());
  try{
   const f=await open(tmp,fc.O_CREAT|fc.O_EXCL|fc.O_WRONLY|fc.O_NOFOLLOW,0o600);
   try{await f.writeFile(text,'utf8');await f.sync();}finally{await f.close();}
   try{await link(tmp,join(dir,filename(expected+1)));}
   catch(e){if(e.code==='EEXIST')return false;throw e;}
   await syncDir(dir);
   await syncDir(directory);
   return true;
  }finally{await unlink(tmp).catch(e=>{if(e.code!=='ENOENT')throw e;});}
 }
 const sessionDir=w=>{if(!keyOk(w))throw Error('SNAPSHOT_PRIVATE_JOURNAL_KEY');return dirFor('session',w);};
 const markerDir=k=>{if(typeof k!=='string'||!/^[a-f0-9]{64}:(STAGE|ROLLBACK_STAGE)$/.test(k))
   throw Error('SNAPSHOT_PRIVATE_JOURNAL_KEY');return dirFor('release-marker',k);};
 function publicMarker(r){
  if(!r)return null;
  if(r.type!=='releaseMarker')throw Error('SNAPSHOT_PRIVATE_JOURNAL_TYPE');
  return {op:r.op,version:r.version,sourceSha:r.sourceSha};
 }
 function deploymentDir(k){
  if(!sha(k))throw Error('SNAPSHOT_PRIVATE_JOURNAL_KEY');
  return dirFor('deploy-checkpoint',k);
 }
 function publicCheckpoint(r){
  if(!r)return null;
  if(r.type!=='deployCheckpoint')throw Error('SNAPSHOT_PRIVATE_JOURNAL_TYPE');
  const {phase,sourceSha,window,baseDigest,stageVersion}=r;
  return {phase,sourceSha,window,...(baseDigest===undefined?{}:{baseDigest,stageVersion})};
 }
 async function operateCheckpoint(k,value,expected=null,rollback=false){
  const root=deploymentDir(k),prior=await current(root);
  const nextPhase=stagePhases[prior?.rev??0];
  const snap=publicCheckpoint(prior);
  if(!nextPhase||value?.phase!==nextPhase||rollback!==(stagePhases.indexOf(nextPhase)>=5)||
   (prior&&(prior.sourceSha!==value.sourceSha||prior.window!==value.window))||
   (rollback&&(!expected||!Object.keys(snap).every(x=>snap[x]===expected[x])||
     Object.keys(expected).length!==Object.keys(snap).length||
     value.baseDigest!==prior.baseDigest||value.stageVersion!==prior.stageVersion)))
   return false;
  const next={phase:value.phase,sourceSha:value.sourceSha,window:value.window,
   ...(value.baseDigest===undefined?{}:{baseDigest:value.baseDigest,stageVersion:value.stageVersion}),
   type:'deployCheckpoint',binding:k,rev:(prior?.rev??0)+1};
  return commit(root,prior?.rev??0,next);
 }
 const appDataDir=k=>{
  if(!sha(k))throw Error('SNAPSHOT_PRIVATE_JOURNAL_KEY');
  return dirFor('appdata-code-checkpoint',k);
 };
 function appDataPublic(r){
  if(!r)return null;
  if(r.type!=='appDataCheckpoint')throw Error('SNAPSHOT_PRIVATE_JOURNAL_TYPE');
  return {key:r.binding,phase:r.phase,v:r.v,release:r.release,permit:r.permit};
 }
 async function appDataCas(k,expected,next){
  const root=appDataDir(k),prior=await current(root), old=appDataPublic(prior);
  const same=(a,b)=>JSON.stringify(a??null)===JSON.stringify(b??null);
  if(!same(old,expected)||next?.key!==k||Object.keys(next).some(x=>!['key','phase','v','release','permit'].includes(x))||
     !dormantTransitions.get(old?.phase??'')?.includes(next.phase))return false;
  if(old){
    if(next.release!==old.release)return false;
    const partialRestore=next.phase==='PARTIAL_EDITOR_RESTORE_WAIT_ACK';
    const changePermit=next.phase==='ROLLBACK_DEPLOYMENT_WAIT_ACK'||partialRestore;
    if(changePermit?(next.permit===old.permit):(next.permit!==old.permit))return false;
    if(next.phase==='EDITOR_CODE_WAIT_ACK'?(next.v<=old.v):
      next.phase==='ROLLED_BACK_LEGACY_CONFIRMED'?(next.v>=old.v):partialRestore?(next.v>old.v):next.v!==old.v)return false;
    if(next.phase==='ROLLED_BACK_LEGACY_CONFIRMED'||partialRestore){
      // The restored version must equal the initial pinned baseline, not just
      // any older version. Read the same verified local revision schema.
      const fd=await open(join(root,filename(1)),fc.O_RDONLY|fc.O_NOFOLLOW|fc.O_NONBLOCK);
      try{
        const st=await fd.stat();
        if(!st.isFile()||st.size>maxSize||st.uid!==process.getuid()||(st.mode&0o077)!==0)
          throw Error('SNAPSHOT_PRIVATE_JOURNAL_PERMISSION');
        const base=parse(await fd.readFile('utf8'),1);
        if(base.type!=='appDataCheckpoint'||base.binding!==k||base.v!==next.v)return false;
      }finally{await fd.close();}
    }
  }
  return commit(root,prior?.rev??0,{type:'appDataCheckpoint',rev:(prior?.rev??0)+1,binding:k,
    phase:next.phase,v:next.v,release:next.release,permit:next.permit});
 }
 // Keep the exact code preimage beside the owner's persistent checkpoint,
 // not in GitHub or a disposable checkout. Store only Apps Script file fields.
 const backupLimit=32*1024*1024;
 const backupDir=k=>{
  if(!sha(k))throw Error('SNAPSHOT_PRIVATE_JOURNAL_KEY');
  return dirFor('appdata-code-backup',k);
 };
 function backupShape(k,value){
  if(!Number.isSafeInteger(value?.version)||value.version<=0)
   throw Error('APPDATA_CODE_BACKUP_VERSION');
  function files(list){
   if(!Array.isArray(list)||!list.length||
     list.some(f=>!f||typeof f.name!=='string'||!f.name||typeof f.type!=='string'||typeof f.source!=='string')||
     new Set(list.map(f=>f.name)).size!==list.length)throw Error('APPDATA_CODE_BACKUP_FILES');
   return list.map(({name,type,source})=>({name,type,source})).sort((a,b)=>a.name.localeCompare(b.name));
  }
  return {key:k,version:value.version,editor:files(value.editor),published:files(value.published)};
 }
 async function readBackup(k){
  const dir=backupDir(k);
  let fd;
  try{
   await privateDirectory(dir);
   fd=await open(join(dir,'baseline.json'),fc.O_RDONLY|fc.O_NOFOLLOW|fc.O_NONBLOCK);
  }catch(e){if(e.code==='ENOENT')return null;throw e;}
  try{
   const st=await fd.stat();
   if(!st.isFile()||st.size>backupLimit||st.uid!==process.getuid()||(st.mode&0o077)!==0)
    throw Error('APPDATA_CODE_BACKUP_PERMISSION');
   const raw=JSON.parse(await fd.readFile('utf8')),record=backupShape(k,raw);
   if(JSON.stringify(raw)!==JSON.stringify(record))throw Error('APPDATA_CODE_BACKUP_SCHEMA');
   const {version,editor,published}=record;
   return {version,editor,published};
  }finally{await fd.close();}
 }
 async function putBackup(k,value){
  const dir=backupDir(k),record=backupShape(k,value),serialized=JSON.stringify(record);
  if(Buffer.byteLength(serialized)>backupLimit)throw Error('APPDATA_CODE_BACKUP_SIZE');
  try{await mkdir(dir,{mode:0o700});}catch(e){if(e.code!=='EEXIST')throw e;}
  await privateDirectory(dir);
  const tmp=join(dir,'.pending-'+randomUUID());
  try{
   const f=await open(tmp,fc.O_CREAT|fc.O_EXCL|fc.O_WRONLY|fc.O_NOFOLLOW,0o600);
   try{await f.writeFile(serialized,'utf8');await f.sync();}finally{await f.close();}
   try{await link(tmp,join(dir,'baseline.json'));}
   catch(e){if(e.code!=='EEXIST')throw e;}
   await syncDir(dir);await syncDir(directory);
   const actual=await readBackup(k);
   if(!actual||JSON.stringify(backupShape(k,actual))!==serialized)throw Error('APPDATA_CODE_BACKUP_DRIFT');
   return actual;
  }finally{await unlink(tmp).catch(e=>{if(e.code!=='ENOENT')throw e;});}
 }
 const challengeDir=({window,step,binding}={})=>{
  if(!reopenSteps.has(step)||!sha(binding))throw Error('SNAPSHOT_PRIVATE_JOURNAL_CHALLENGE');
  sessionDir(window);
  return dirFor('unlock-challenge',window+':'+step+':'+binding);
 };
 async function currentChallenge(request){
  const r=await current(challengeDir(request));
  if(r&&(r.type!=='unlockChallenge'||r.window!==request.window||r.binding!==request.binding||r.step!==request.step))
   throw Error('SNAPSHOT_PRIVATE_JOURNAL_CHALLENGE');
  return r;
 }
 return {
  appDataStage:{
   async read(k){return appDataPublic(await current(appDataDir(k)));},
   cas:appDataCas,
  },
  appDataBackup:{read:readBackup,put:putBackup},
  unlockChallenge:{
   async prepare({window,step,binding,nonce,preparedAt}){
    const input={window,step,binding};
    const control=await current(sessionDir(window));
    // Only the known paused/promotion path can register an unlock. This
    // reads the state but never performs or acknowledges an unlock action.
    if(!control||control.binding!==binding||control.done||control.pending||
      control.stepIndex!==(step==='REOPEN'?3:1))
     throw Error('SNAPSHOT_PRIVATE_JOURNAL_CHALLENGE_SESSION');
    return commit(challengeDir(input),0,{type:'unlockChallenge',rev:1,...input,nonce,preparedAt,actionAt:null,actionDigest:null});
   },
   async observeAction({window,step,binding,nonce,actionAt,actionDigest}){
    const input={window,step,binding};
    const p=await currentChallenge(input);
    if(!p||p.rev!==1||p.nonce!==nonce)return false;
    const control=await current(sessionDir(window));
    if(!control||control.binding!==binding||control.done||control.pending||
      control.stepIndex!==(step==='REOPEN'?3:1))
     throw Error('SNAPSHOT_PRIVATE_JOURNAL_CHALLENGE_SESSION');
    return commit(challengeDir(input),1,{...p,rev:2,actionAt,actionDigest});
   },
   async read(input){
    const p=await currentChallenge(input);
    return p?.rev===2?{nonce:p.nonce,actionAt:p.actionAt,actionDigest:p.actionDigest}:null;
   },
  },
  deploymentJournal:{
   async read(k){return publicCheckpoint(await current(deploymentDir(k)));},
   async put(k,value){if(!await operateCheckpoint(k,value))throw Error('SNAPSHOT_PRIVATE_JOURNAL_DEPLOY_CONFLICT');},
   compareAndSet(k,expected,value){return operateCheckpoint(k,value,expected,true);},
  },
  journal:{async read(w){const r=await current(sessionDir(w));if(r?.type)throw Error('SNAPSHOT_PRIVATE_JOURNAL_TYPE');return r;},
   compareAndSet(w,prev,next){if(next?.type)throw Error('SNAPSHOT_PRIVATE_JOURNAL_TYPE');return commit(sessionDir(w),prev,next);}},
  statusMarker:{
   async read(k){return publicMarker(await current(markerDir(k)));},
   async put(k,{op,version,sourceSha}){
    const root=markerDir(k);
    const next={type:'releaseMarker',binding:k.split(':')[0],rev:1,op,version,sourceSha};
    if(!await commit(root,0,next))throw Error('SNAPSHOT_PRIVATE_JOURNAL_MARKER_EXISTS');
   },
  },
 };
}
