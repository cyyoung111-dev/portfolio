import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {chmod,mkdir,mkdtemp,readdir,readFile,rm,symlink,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {openSnapshotOwnerJournals as open} from './snapshot-session-journal.mjs';

const window='local-snapshot-fixture-window',binding='a'.repeat(64),op='b'.repeat(64),sourceSha='c'.repeat(64);
const record={binding,rev:1,stepIndex:0,done:false,outcome:null,aborting:false,lastOp:null,pending:{stage:'PAUSE',op}};
if(process.argv[2]==='claim'){
 const {journal}=await open(process.argv[3]);
 console.log(String(await journal.compareAndSet(window,0,record)));
}else if(process.platform==='win32'){
 await assert.rejects(open(process.cwd()),/SNAPSHOT_PRIVATE_JOURNAL_STORAGE/);
}else{
 const root=await mkdtemp(join(tmpdir(),'snapshot-owner-journal-'));
 try{
  const contenders=Array.from({length:8},()=>new Promise((resolve,reject)=>{
   const c=spawn(process.execPath,[fileURLToPath(import.meta.url),'claim',root]);
   let out='',err='';
   c.stdout.on('data',d=>out+=d);
   c.stderr.on('data',d=>err+=d);
   c.on('error',reject);
   c.on('close',n=>n===0?resolve(out.trim()):reject(Error(err)));
  }));
  const claims=await Promise.all(contenders);
  assert.equal(claims.filter(x=>x==='true').length,1);
  assert.equal(claims.filter(x=>x==='false').length,7);
  const {journal,statusMarker,deploymentJournal,unlockChallenge}=await open(root);
  assert.deepEqual(await journal.read(window),record);
  const challenge={window,binding,step:'RECOVER_LEGACY',nonce:'d'.repeat(64),preparedAt:1000};
  await assert.rejects(unlockChallenge.prepare(challenge),/CHALLENGE_SESSION/);
  const next={...record,rev:2,stepIndex:1,pending:null,lastOp:op};
  assert.equal(await journal.compareAndSet(window,1,next),true);
  assert.deepEqual(await (await open(root)).journal.read(window),next);
  assert.equal(await journal.compareAndSet(window,1,next),false);
  await assert.rejects(journal.compareAndSet(window,2,{...next,rev:3,binding:'f'.repeat(64)}),/BINDING/);
  await assert.rejects(journal.compareAndSet(window,2,{...next,rev:3,token:'must-not-persist'}),/SCHEMA/);
  await assert.rejects(journal.read('../escape'),/KEY/);
  const same=await Promise.all([unlockChallenge.prepare(challenge),unlockChallenge.prepare(challenge)]);
  assert.equal(same.filter(Boolean).length,1);
  assert.equal(await unlockChallenge.read(challenge),null);
  const receipt={...challenge,actionAt:2130,actionDigest:'e'.repeat(64)};
  assert.equal(await unlockChallenge.observeAction({...receipt,nonce:'f'.repeat(64)}),false);
  await assert.rejects(unlockChallenge.observeAction({...receipt,actionAt:999}),/SCHEMA/);
  assert.equal(await unlockChallenge.observeAction(receipt),true);
  assert.equal(await unlockChallenge.observeAction(receipt),false);
  assert.deepEqual(await (await open(root)).unlockChallenge.read(challenge),
   {nonce:challenge.nonce,actionAt:receipt.actionAt,actionDigest:receipt.actionDigest});
  assert.equal(await unlockChallenge.read({...challenge,step:'REOPEN'}),null);
  const {appDataStage}=await open(root);
  const aKey='e'.repeat(64), aPermit='8'.repeat(64), rPermit='9'.repeat(64);
  const shape=(phase,v=376,permit=aPermit)=>({key:aKey,phase,v,release:sourceSha,permit});
  assert.equal(await appDataStage.cas(aKey,null,shape('VERSION_WAIT_ACK')),false);
  let a=shape('WEB_CODE_WAIT_ACK');
  let appDataClaims=await Promise.all([appDataStage.cas(aKey,null,a),appDataStage.cas(aKey,null,a)]);
  assert.equal(appDataClaims.filter(Boolean).length,1);
  assert.deepEqual(await (await open(root)).appDataStage.read(aKey),a);
  for(const y of [shape('VERSION_WAIT_ACK'),shape('EDITOR_CODE_WAIT_ACK',377),shape('DEPLOYMENT_WAIT_ACK',377)]){
    assert.equal(await appDataStage.cas(aKey,a,y),true);a=y;
  }
  assert.equal(await appDataStage.cas(aKey,a,shape('ROLLBACK_DEPLOYMENT_WAIT_ACK',377)),false);
  // The replay-free rollback can adopt an already-landed web pointer
  // only after the protected stage runner independently reads it back.
  for(const y of [shape('ROLLBACK_DEPLOYMENT_WAIT_ACK',377,rPermit),shape('ROLLBACK_EDITOR_WAIT_ACK',377,rPermit)]){
    assert.equal(await appDataStage.cas(aKey,a,y),true);a=y;
  }
  assert.equal(await appDataStage.cas(aKey,a,shape('ROLLED_BACK_LEGACY_CONFIRMED',375,rPermit)),false);
  const appDataDone=shape('ROLLED_BACK_LEGACY_CONFIRMED',376,rPermit);
  assert.equal(await appDataStage.cas(aKey,a,appDataDone),true);
  assert.deepEqual(await (await open(root)).appDataStage.read(aKey),appDataDone);
  assert.equal(await appDataStage.cas(aKey,appDataDone,shape('WEB_CODE_WAIT_ACK')),false);
  // Exercise the real persistent journal, not the in-memory stage test double.
  const rejectSteps=['WEB_CODE','VERSION','EDITOR_CODE','DEPLOYMENT'];
  for(const [i,step] of rejectSteps.entries()){
    const key=String(i+2).repeat(64);
    const entry=(phase,v,permit=aPermit)=>({key,phase,v,release:sourceSha,permit});
    let old=null;
    for(let j=0;j<=i;j++){
      const pending=entry(rejectSteps[j]+'_WAIT_ACK',j<2?376:377);
      assert.equal(await appDataStage.cas(key,old,pending),true);old=pending;
    }
    const denied=entry(step+'_REJECTED',old.v);
    assert.equal(await appDataStage.cas(key,old,{...denied,v:old.v+1}),false);
    assert.equal(await appDataStage.cas(key,old,{...denied,permit:rPermit}),false);
    assert.equal(await appDataStage.cas(key,old,denied),true);
    const reopened=(await open(root)).appDataStage;
    assert.deepEqual(await reopened.read(key),denied);
    const restore=entry('PARTIAL_EDITOR_RESTORE_WAIT_ACK',376,rPermit);
    assert.equal(await reopened.cas(key,denied,{...restore,permit:aPermit}),false);
    assert.equal(await reopened.cas(key,denied,{...restore,v:375}),false);
    assert.equal(await reopened.cas(key,denied,restore),true);
    assert.equal(await reopened.cas(key,restore,{...restore,phase:'PARTIAL_EDITOR_RESTORED',v:375}),false);
    const restored=entry('PARTIAL_EDITOR_RESTORED',376,rPermit);
    assert.equal(await reopened.cas(key,restore,restored),true);
    assert.deepEqual(await (await open(root)).appDataStage.read(key),restored);
    assert.equal(await reopened.cas(key,restored,entry('WEB_CODE_WAIT_ACK',376)),false);
  }
  const backupKey='6'.repeat(64),preimage={version:376,editor:[{name:'Code',type:'SERVER_JS',source:'old editor'}],published:[{name:'Code',type:'SERVER_JS',source:'old published'}]};
  const backup=(await open(root)).appDataBackup;
  assert.equal(await backup.read(backupKey),null);
  assert.deepEqual(await backup.put(backupKey,preimage),preimage);
  assert.deepEqual(await (await open(root)).appDataBackup.read(backupKey),preimage);
  assert.deepEqual(await backup.put(backupKey,preimage),preimage);
  await assert.rejects(backup.put(backupKey,{...preimage,version:377}),/BACKUP_DRIFT/);
  assert.deepEqual(await backup.read(backupKey),preimage);
  const marker={op,version:377,sourceSha},markerKey=binding+':STAGE';
  await statusMarker.put(markerKey,marker);
  assert.deepEqual(await (await open(root)).statusMarker.read(markerKey),marker);
  assert.equal(await statusMarker.read(binding+':ROLLBACK_STAGE'),null);
  await assert.rejects(statusMarker.put(markerKey,{...marker,version:378}),/MARKER_EXISTS/);
  const dk='1'.repeat(64), stageValue={sourceSha,window};
  await assert.rejects(deploymentJournal.put(dk,{...stageValue,phase:'CAPTURE_WAIT_ACK'}),/DEPLOY_CONFLICT/);
  const start={...stageValue,phase:'STAGE_PUBLISHED_WAIT_ACK'};
  const twin=await Promise.allSettled([deploymentJournal.put(dk,start),deploymentJournal.put(dk,start)]);
  assert.equal(twin.filter(r=>r.status==='fulfilled').length,1);
  assert.deepEqual(await (await open(root)).deploymentJournal.read(dk),start);
  for(const phase of ['CAPTURE_WAIT_ACK','STAGE_EDITOR_WAIT_ACK','POINT_WEB_WAIT_ACK'])
   await deploymentJournal.put(dk,{...stageValue,phase});
  const staged={...stageValue,phase:'STAGED_LEGACY_CONFIRMED',baseDigest:'2'.repeat(64),stageVersion:377};
  await deploymentJournal.put(dk,staged);
  const web={...staged,phase:'ROLLBACK_WEB_WAIT_ACK'};
  assert.equal(await deploymentJournal.compareAndSet(dk,{...staged,stageVersion:378},web),false);
  assert.equal(await deploymentJournal.compareAndSet(dk,staged,web),true);
  const editor={...web,phase:'ROLLBACK_EDITOR_WAIT_ACK'};
  await assert.rejects(deploymentJournal.put(dk,editor),/DEPLOY_CONFLICT/);
  assert.equal(await deploymentJournal.compareAndSet(dk,web,{...editor,baseDigest:'3'.repeat(64)}),false);
  assert.equal(await deploymentJournal.compareAndSet(dk,web,editor),true);
  const restored={...editor,phase:'ROLLBACK_LEGACY_CONFIRMED'};
  assert.equal(await deploymentJournal.compareAndSet(dk,editor,restored),true);
  assert.deepEqual(await (await open(root)).deploymentJournal.read(dk),restored);
  const markers=await readdir(root);
  const found=(await Promise.all(markers.map(async d=>{
   const files=await readdir(join(root,d));
   return files.includes('0002.json')?[d,JSON.parse(await readFile(join(root,d,'0002.json'),'utf8'))]:[d,null];
  }))).find(([,v])=>v&&v.pending===null&&v.stepIndex===1);
  assert.ok(found);
  const sessionDir=join(root,found[0]);
  // Incomplete temporary revisions must not count as claims.
  await writeFile(join(sessionDir,'.pending-crashed'),'{partial', {mode:0o600});
  assert.deepEqual(await journal.read(window),next);
  await writeFile(join(sessionDir,'0004.json'),JSON.stringify({...next,rev:4}),{mode:0o600});
  await assert.rejects(journal.read(window),/GAP/);
  await rm(join(sessionDir,'0004.json'));
  await symlink(join(sessionDir,'0001.json'),join(sessionDir,'0003.json'));
  await assert.rejects(journal.read(window),e=>e.code==='ELOOP');
  await rm(join(sessionDir,'0003.json'));
  const done={...next,rev:3,stepIndex:5,done:true,outcome:'OPERATING_VERIFIED'};
  assert.equal(await journal.compareAndSet(window,2,done),true);
  await assert.rejects(journal.compareAndSet(window,3,{...next,rev:4}),/BINDING/);
  const denied=join(root,'open-directory');
  await mkdir(denied,{mode:0o700}); await chmod(denied,0o755);
  await assert.rejects(open(denied),/PERMISSION/);
  const evidence=await readFile(join(sessionDir,'0003.json'),'utf8');
  assert.ok(!evidence.includes('must-not-persist'));
  console.log('Snapshot journal passed: one of eight independent processes admitted, exact crash recovery, immutable release marker, permission and integrity denials. No production access.');
 }finally{await rm(root,{recursive:true,force:true});}
}
