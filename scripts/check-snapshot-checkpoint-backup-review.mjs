import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import vm from 'node:vm';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const root = fs.mkdtempSync(path.join(os.tmpdir(),'snapshot-fixture-'));
process.on('exit',()=>fs.rmSync(root,{recursive:true,force:true}));
import {prepareSnapshotCheckpointBackupReview as prepare} from './prepare-snapshot-checkpoint-backup-review.mjs';

const composed=prepare();
const s=new vm.Script(composed.candidate);
const sourceId='!SNAPSHOT_CHECKPOINT_BACKUP_SOURCE_FIXTURE!',copyId='!SNAPSHOT_CHECKPOINT_BACKUP_PRIVATE_COPY_FIXTURE!';
const keys=['trade_snapshot_rebuild_pending_v1','trade_snapshot_rebuild_deferred_v1','trade_snapshot_date_scan_v1',
  'snapshot_integrity_source_revision_v1'];
const names=['가격이력','스냅샷','펀드기준가격','ETF분배금이력','환율이력','거래이력','설정'];
const snapRows=3,snapCols=12;
const ts='2026-12-08T00:00:00.000Z';
const lease=()=>({fixtureLease:'fixture:case',sameUserEditorsExcluded:true,
  externalClientsExcluded:true,legacyAndHeadWritersExcluded:true,ownerOnly:true,expiresAt:Date.parse(ts)+60000});
const gate=()=>({releaseId:'257c26d1ad789d8f036e74d56418644385e8860dab8c5551fb8c2f493e9626b5',
  active:{},mode:'DRAINING',completed:[],finished:18,barrierAt:Date.parse(ts)-10000});
const val=(i)=> i===0?{from:'2026-01-22',updatedAt:ts}
  :i===1?{dates:['2026-01-12','2026-01-16'],cursor:'2026-01-12'}
  :i===2?{identity:JSON.stringify(['2026-01-22','2026-12-07','2026-12-08','52',
    names.map(n=>[n,n==='스냅샷'?snapRows:0,n==='스냅샷'?snapCols:0])]),
    pass:0,sheet:0,row:2,hash:'',expected:'',dates:['2026-01-22','2026-01-23'],settingsDates:[]}
  :{revision:52,all:0,dates:{'2026-01-23':49},ranges:[{from:'2026-01-22',revision:52}]};
const fixtureData=()=>[
 ['날짜','종목코드','종목명','수량','매입단가','매입원금','평가단가','평가금액','손익','수익률','소스','저장일시'],
 // Same financial value can occur as either a typed number or formula.
 [new Date('2026-12-07T00:00:00Z'),'SYNTHETIC-SECRET-CODE','private-fixture',1,1,1,2,2,1,1,'TEST',''],
 ['2026-12-08','001','name',2,1,2,3,6,4,2,'TEST',false]];
const fixtureFormula=()=>Array.from({length:snapRows},(_,i)=>Array.from({length:snapCols},(_,j)=>
  i===1&&j===7?'=D2*G2':''));
function rig(opt={}) {
  const ops=[],readKeys=[],copyReadKeys=[];
  let dataReads=0, copyReads=0, leaseReads=0, gateReads=0, sourceQueueReads=0, copyQueueReads=0, tick=0;
  class MockDate extends Date {
    static now(){return Date.parse(ts)+(opt.budget?tick++*4100:0);}
  }
  const noWrites=(name)=>()=>{ops.push(name);throw Error('WRITE_ATTEMPT');};
  function dataSheet(copy) {
    return {
      getLastRow(){if(!copy&&opt.beyondLimit)return 50001;return snapRows;},
      getLastColumn(){return snapCols;},getRange(row,col,n,w){
        assert.deepEqual([row,col,n,w],[1,1,snapRows,snapCols]);
        return { getValues(){
          copy?copyReads++:dataReads++;
          const v=fixtureData();v[1][0]=new MockDate(v[1][0]); // Date recognized by actual helper
          if(!copy&&opt.sourceDrift&&dataReads===2)v[1][7]=200;
          if(copy&&opt.copyDrift&&copyReads===2)v[1][7]=200;
          if(copy&&opt.copyValueMismatch)v[1][7]=200;
          if(copy&&opt.copyTypeMismatch)v[1][7]='2';
          if(!copy&&opt.shortRead)return v.slice(0,-1);
          if(!copy&&opt.badHeader)v[0][0]='bad';
          return v;
        },getFormulas(){
          const f=fixtureFormula();
          if(copy&&opt.copyFormulaMismatch)f[1][7]='';
          return f;
        },setValues:noWrites('setValues')};
      }
    };
  }
  function wb(copy){
    return {getId:()=>copy?(opt.sameFile?sourceId:copyId):(opt.notFixture?'production-id':sourceId),
      getSpreadsheetTimeZone:()=>opt.badZone?'UTC':'Asia/Seoul',
      getSheetByName(name){
        assert.ok(names.includes(name));
        if(!copy&&opt.geometryDrift&&name==='가격이력')return {getLastRow:()=>10,getLastColumn:()=>20};
        return name==='스냅샷'&&!opt.noSheet?dataSheet(copy):null;
      },insertSheet:noWrites('insert')};
  }
  const c=vm.createContext({
    Date:MockDate,
    PropertiesService:{getScriptProperties(){return {
      getProperty(k){
        readKeys.push(k);
        if(k==='issue507_writer_gate_v1'){
          gateReads++;
          const v=gate();if(opt.open)v.mode='OPEN';
          if(opt.active)v.active['active-fixture']={name:'worker',startedAt:Date.parse(ts)-500};
          if(opt.gateDrift&&gateReads===2)v.finished++;
          if(opt.badGate)return '{';
          return JSON.stringify(v);
        }
        const i=keys.indexOf(k);assert.ok(i>=0,'unexpected property access '+k);
        const value=val(i);
        if(i===0){
          sourceQueueReads++;
          if(opt.queueDrift&&sourceQueueReads===2)value.updatedAt='2026-12-08T00:00:01.000Z';
          if(opt.duplicates)return '{"from":"2026-01-20","from":"2026-01-22","updatedAt":"'+ts+'"}';
          if(opt.noPending)return null;
        }
        if(i===1&&opt.invalidDeferred)value.dates.reverse();
        if(i===1&&opt.noDeferred)return null;
        if(i===2&&opt.noCheckpoint)return null;
        if(i===2&&opt.badCheckpoint)value.row=0;
        if(i===2&&opt.nonCanonicalIdentity)value.identity=value.identity+' ';
        if(i===3&&opt.noRevision)return null;
        if(i===3&&opt.oldRevision)value.revision=53;
        if(i===3&&opt.scriptError)throw Error('private detail must not be output');
        return JSON.stringify(value);
      },
      getProperties:noWrites('getAllProperties'),
      setProperty:noWrites('setProperty'),deleteProperty:noWrites('deleteProperty')
    };}},
    LockService:{getScriptLock(){return {tryLock(ms){assert.equal(ms,150);ops.push('tryLock');return !opt.lockBusy;},
      releaseLock(){ops.push('releaseLock');},waitLock:noWrites('waitLock')};}},
    Utilities:{DigestAlgorithm:{SHA_256:'SHA_256'},Charset:{UTF_8:'UTF_8'},computeDigest(alg,v,encoding){
      assert.equal(alg,'SHA_256');assert.equal(encoding,'UTF_8');
      return [...crypto.createHash('sha256').update(v).digest()].map(b=>b>127?b-256:b);
    }}
  });
  s.runInContext(c);
  assert.deepEqual(readKeys.splice(0),['SS_ID'],'inherited 376 initialization, not fixture entry');
  function call(stage,preCopyDigest,extra={}){
    return c.inspectSnapshotCheckpointBackupFixture_({
      stage,book:wb(false),copy:wb(true),preCopyDigest,...extra,
      fixtureReadExclusion(){
        leaseReads++;
        const x=lease();
        if(opt.leaseDrift&&leaseReads===2)x.fixtureLease='fixture:shift';
        if(opt.brokenExclusion)x[opt.brokenExclusion]=false;
        if(opt.expired)x.expiresAt=Date.parse(ts);
        return x;
      },
      fixtureReadPrivateQueue(k){
        copyReadKeys.push(k);
        const i=keys.indexOf(k);assert.ok(i>=0);
        const v=val(i);
        if(i===0){
          copyQueueReads++;
          if(opt.copyQueueDrift&&copyQueueReads===2)v.updatedAt='2026-12-08T00:00:01.000Z';
          if(opt.copyQueueMismatch)v.updatedAt='2026-12-08T00:00:01.000Z';
          if(opt.noPending)return null;
        }
        if(i===1&&opt.noDeferred)return null;
        if(i===2&&opt.noCheckpoint)return null;
        return JSON.stringify(v);
      }});
  }
  function evidence(){
    assert.ok(ops.every(o=>o==='tryLock'||o==='releaseLock'),'unexpected operation: '+ops);
    assert.ok(readKeys.every(k=>keys.includes(k)||k==='issue507_writer_gate_v1'),JSON.stringify(readKeys));
    assert.ok(copyReadKeys.every(k=>keys.includes(k)));
    return {ops,readKeys,copyReadKeys};
  }
  return {call,evidence,wb};
}
let cases=0;
function check(opts,state,method='PRE_COPY',prior){
  const r=rig(opts);
  const x=r.call(method,prior);
  assert.equal(x.status,state,JSON.stringify(opts));
  assert.deepEqual(Object.keys(x).sort(),('digest'in x?
    ['digest','recoveryClaim','reviewOnly','status']:['recoveryClaim','reviewOnly','status']).sort());
  assert.equal(x.recoveryClaim,false);
  assert.equal(x.reviewOnly,true);
  assert.doesNotMatch(JSON.stringify(x),/2026-|SYNTHETIC-SECRET-CODE|private detail|fixture:case/);
  r.evidence();
  cases++;
  return x;
}
const prior=check({},'FIXTURE_PRE_COPY_CAPTURED').digest;
assert.match(prior,/^[0-9a-f]{64}$/);
check({},'FIXTURE_COPY_READBACK_MATCH','POST_COPY',prior);
for(const [scope,status] of [
 [{notFixture:true},'FIXTURE_ONLY'],[{lockBusy:true},'LOCK_BUSY'],[{open:true},'WRITER_NOT_EXCLUDED'],
 [{active:true},'WRITER_NOT_EXCLUDED'],[{badGate:true},'WRITER_NOT_EXCLUDED'],
 [{noRevision:true},'QUEUE_UNVERIFIED'],[{scriptError:true},'QUEUE_UNVERIFIED'],
 [{duplicates:true},'QUEUE_UNVERIFIED'],[{invalidDeferred:true},'QUEUE_UNVERIFIED'],
 [{badCheckpoint:true},'CHECKPOINT_UNVERIFIED'],[{oldRevision:true},'CHECKPOINT_UNVERIFIED'],
 [{geometryDrift:true},'CHECKPOINT_UNVERIFIED'],[{nonCanonicalIdentity:true},'CHECKPOINT_UNVERIFIED'],
 [{noPending:true},'CHECKPOINT_UNVERIFIED'],[{sourceDrift:true},'SOURCE_CHANGED'],
 [{queueDrift:true},'SOURCE_CHANGED'],[{gateDrift:true},'SOURCE_CHANGED'],[{leaseDrift:true},'SOURCE_CHANGED'],
 [{noSheet:true},'CHECKPOINT_UNVERIFIED'],[{shortRead:true},'SNAPSHOT_UNVERIFIED'],[{badHeader:true},'SNAPSHOT_UNVERIFIED'],
 [{badZone:true},'SNAPSHOT_UNVERIFIED'],[{beyondLimit:true},'CHECKPOINT_UNVERIFIED'],
 [{noCheckpoint:true,beyondLimit:true},'SNAPSHOT_UNVERIFIED'],[{budget:true},'BUDGET_EXCEEDED'],
 [{expired:true},'EXCLUSION_UNVERIFIED'],
])check(scope,status);
for(const k of ['ownerOnly','sameUserEditorsExcluded','externalClientsExcluded','legacyAndHeadWritersExcluded'])
  check({brokenExclusion:k},'EXCLUSION_UNVERIFIED');
for(const [scope,status] of [
  [{sameFile:true},'PRIVATE_COPY_UNVERIFIED'],[{copyValueMismatch:true},'PRIVATE_COPY_MISMATCH'],
  [{copyTypeMismatch:true},'PRIVATE_COPY_MISMATCH'],[{copyFormulaMismatch:true},'PRIVATE_COPY_MISMATCH'],
  [{copyDrift:true},'PRIVATE_COPY_CHANGED'],[{copyQueueDrift:true},'PRIVATE_COPY_CHANGED'],
  [{copyQueueMismatch:true},'PRIVATE_COPY_MISMATCH'],
])check(scope,status,'POST_COPY',prior);
check({},'PRIVATE_COPY_UNVERIFIED','POST_COPY','raw secret not digest');
check({},'PRE_COPY_SOURCE_CHANGED','POST_COPY','a'.repeat(64));
const empty={noPending:true,noDeferred:true,noCheckpoint:true};
const emptyDigest=check(empty,'FIXTURE_PRE_COPY_CAPTURED').digest;
check(empty,'FIXTURE_COPY_READBACK_MATCH','POST_COPY',emptyDigest);

const restoreId='!SNAPSHOT_CHECKPOINT_RESTORE_TARGET_FIXTURE!';
const objectId='fixture:private-snapshot-v2';
function vault(opt={}) {
  const file=path.join(fs.mkdtempSync(path.join(root,'vault-')),'bundle.json');
  const calls=[];
  const client=()=>({
    readMetadata(id){
      return {objectId:id,ownerId:'fixture:owner',scope:opt.public==='both'||opt.public===id?'ANYONE':'RESTRICTED',
        reviewers:opt.reviewers||[],folderId:'fixture:owner-only-vault',trashed:false,sharedDrive:!!opt.sharedDrive};
    },
    createExclusive(id,wire){calls.push(id);assert.equal(id,objectId);
      if(!opt.dropWrite){try{fs.writeFileSync(file,wire,{flag:'wx',mode:0o600});}
        catch(e){if(e.code==='EEXIST')return false;throw e;}
        assert.equal(fs.statSync(file).mode&0o777,0o600);
      }
      if(opt.raiseOnCreate)throw Error('private detail must not be output');
      return true;
    },
    read(id){assert.equal(id,objectId);return fs.existsSync(file)?fs.readFileSync(file,'utf8'):undefined;},
  });
  const tamper=()=>fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace('revision','Revision'));
  return {client,calls,tamper};
}
function sealAndRestore(options={},expectSeal='FIXTURE_PRIVATE_BUNDLE_SEALED',expectRestore='FIXTURE_INDEPENDENT_RESTORE_MATCH'){
  const a=rig(options.rig);
  const baseline=a.call('PRE_COPY');
  const v=vault(options.vault), backupStore=v.client();
  const sealed=a.call('SEAL_COPY',baseline.digest,{backupStore});
  assert.equal(sealed.status,expectSeal,JSON.stringify(options));
  assert.doesNotMatch(JSON.stringify(sealed),/2026-|SYNTHETIC-SECRET-CODE|private detail/);
  a.evidence();
  cases++;
  if(!sealed.seal) { assert.equal(v.calls.length,options.expectCreates||0);return; }
  assert.match(sealed.seal,/^[a-f0-9]{64}$/);
  assert.equal(a.call('SEAL_COPY',baseline.digest,{backupStore}).status,'PRIVATE_BUNDLE_NOT_CREATED');
  cases++;
  if(options.tamper)v.tamper();
  const b=rig(options.restoreRig); // separate VM and store reader
  const vals=new Map(keys.map(k=>[k,'stale']));
  let restored=false;
  const inputCopy=b.wb(true);
  const copySheet=inputCopy.getSheetByName('스냅샷');
  let rows,formulas;
  const restoreTarget={...inputCopy,getId:()=>options.wrongTarget?sourceId:restoreId,
    getSheetByName(n){
      assert.ok(restored);
      if(n!=='스냅샷')return null;
      return {getLastRow:()=>rows.length,getLastColumn:()=>rows[0].length,
        getRange:(row,col,n,w)=>({getValues:()=>rows.slice(row-1,row+n-1).map(r=>r.slice(col-1,col+w-1)),
          getFormulas:()=>formulas.slice(row-1,row+n-1).map(r=>r.slice(col-1,col+w-1))})};
    }};
  const restoreStore={
    copySnapshotFrom(from,to){assert.equal(from,copyId);assert.equal(to,restoreId);
      const copied=copySheet.getRange(1,1,snapRows,snapCols);
      rows=copied.getValues();formulas=copied.getFormulas();
      if(options.corruptRestoredSheet)rows[1][7]=888;
      restored=true;},
    applyExact(id,k,value){assert.equal(id,restoreId);assert.ok(keys.includes(k));if(options.dropKey===k)return;
      if(value===null)vals.delete(k);else vals.set(k,value);},
    readExact(id,k){assert.equal(id,restoreId);return vals.has(k)?vals.get(k):null;},
  };
  const out=b.call('PROVE_RESTORE',null,{copy:inputCopy,backupStore:v.client(),expectedSeal:sealed.seal,restoreTarget,restoreStore});
  assert.equal(out.status,expectRestore,JSON.stringify(options));
  assert.equal(out.recoveryClaim,false);
  assert.doesNotMatch(JSON.stringify(out),/2026-|SYNTHETIC-SECRET-CODE|private detail/);
  b.evidence();
  if(expectRestore==='FIXTURE_INDEPENDENT_RESTORE_MATCH'&&options.rig?.noPending)
    assert.deepEqual([...vals.keys()],[keys[3]],'absence restored as absence');
  cases++;
}
sealAndRestore();
sealAndRestore({rig:empty});
sealAndRestore({corruptRestoredSheet:true},undefined,'RESTORE_READBACK_MISMATCH');
sealAndRestore({wrongTarget:true},undefined,'RESTORE_FIXTURE_ONLY');
sealAndRestore({tamper:true},undefined,'PRIVATE_BUNDLE_UNVERIFIED');
sealAndRestore({vault:{public:copyId}},'PRIVATE_STORAGE_UNVERIFIED');
sealAndRestore({vault:{public:objectId}},'PRIVATE_STORAGE_UNVERIFIED');
sealAndRestore({vault:{sharedDrive:true}},'PRIVATE_STORAGE_UNVERIFIED');
sealAndRestore({vault:{reviewers:['another']}},'PRIVATE_STORAGE_UNVERIFIED');
sealAndRestore({vault:{dropWrite:true},expectCreates:1},'PRIVATE_BUNDLE_UNVERIFIED');
sealAndRestore({vault:{raiseOnCreate:true},expectCreates:1},'PRIVATE_STORAGE_UNVERIFIED');
sealAndRestore({restoreRig:{copyTypeMismatch:true}},undefined,'PRIVATE_COPY_MISMATCH');
sealAndRestore({rig:empty,dropKey:keys[0]},undefined,'RESTORE_FIXTURE_FAILED');
console.log('SNAPSHOT_PRIVATE_VAULT_RESTORE_FIXTURE_PASS cases='+cases+' liveCalls=0 liveWrites=0 candidate='+composed.candidateBlob);
