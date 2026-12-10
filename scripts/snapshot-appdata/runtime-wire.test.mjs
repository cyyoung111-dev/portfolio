import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {buildRuntimeWire,triggerHandlers} from './runtime-wire.mjs';
const release='a'.repeat(64), hash=x=>createHash('sha256').update(x).digest('hex');
const date='2026-12-09';
const row=[date,'000123','A',1,1,1,2,2,1,100,'KRX',''];
function fixture(mode){
 const props={}, files={};
 let id=1, tick=Date.now()-300;
 const source=triggerHandlers.map((handler,i)=>({
   handler,uid:'u'+i,eventType:i<8?'CLOCK':i===8?'ON_EDIT':'ON_CHANGE',source:i<8?'':'sheet'}));
 const triggers=Object.fromEntries(source.map(r=>[r.handler,r]));
 Object.assign(props,{SNAPSHOT_INSTALLED_BINDINGS_V1:JSON.stringify({release,identity:'owner',source:'sheet',triggers}),access_token:'fixture'});
 const raw=JSON.stringify({schema:1,rows:[row]});
 files.baseline=raw;
 if(mode==='APP_DATA')props.PRIVATE_SNAPSHOT_STORAGE_V1=JSON.stringify({schema:1,release,state:mode,
    generation:1,active:{id:'baseline',digest:hash(raw),rows:1},activation:'first',openedAt:tick-1});
 const ss={getSheetByName:n=>({legacy:n})};
 const api={
  CONFIG:{SHEET_SNAPSHOT:'SNAPSHOT'},PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k],setProperty:(k,v)=>props[k]=v})},
  Drive:{Files:{get:k=>files[k],create:(_meta,body)=>{const k='persisted_'+(id++);files[k]=body;return{id:k};}}},
  Utilities:{getUuid:()=>String(++tick), DigestAlgorithm:{},Charset:{},computeDigest:(_alg,s)=>Array.from(Buffer.from(hash(s),'hex')),newBlob:s=>s},
  LockService:{getScriptLock:()=>({hasLock:()=>false,tryLock:()=>true,releaseLock(){}})},
  ScriptApp:{getProjectTriggers:()=>source.map(r=>({getUniqueId:()=>r.uid,getHandlerFunction:()=>r.handler,getEventType:()=>r.eventType,getTriggerSourceId:()=>r.source}))},
  _issue507GateRead_:()=>JSON.parse(props.writerGate||'null'),
  _isAuthorizedRequest:p=>!props.access_token||p.accessToken===props.access_token,ss
 };
 const ctx=vm.createContext(api);
 const lib=['adapter','execution-provider','trigger-binding','runtime-wire'].map(n=>readFileSync(new URL(n+'.gs.txt',import.meta.url),'utf8')).join('\n').replace('@SNAPSHOT_WIRED_RELEASE@',release);
 vm.runInContext(lib,ctx);
 return {run:s=>vm.runInContext(s,ctx),props,files};
}
test('exact deployed base composes a pinned package with ten existing triggers and authenticated web dispatch',()=>{
 const {source,release}=buildRuntimeWire();
 assert.equal(hash(source.replace(release,'@SNAPSHOT_WIRED_RELEASE@')),release);
 for(const handler of triggerHandlers)assert.ok(source.includes('_enterBoundSnapshotTrigger_("'+handler+'",e);'));
 assert.ok(source.includes("_snapshotOperationalStorageStatus_(s.mode)"));
 assert.equal((source.match(/if \(!_authorizeBoundSnapshotWeb_\(params\)\)/g)||[]).length,2);
});
test('dormant package preserves legacy behavior without scope or registry access',()=>{
 const f=fixture('LEGACY');delete f.props.SNAPSHOT_INSTALLED_BINDINGS_V1;
 assert.equal(f.run('_openAppDataSnapshotWriterForExecution_().mode'),'LEGACY');
 assert.equal(f.run('_readBoundSnapshotSheetForExecution_(ss,"handleGetHistory").legacy'),'SNAPSHOT');
});
test('app-data views support actual KRX display-value API and immutable preimage',()=>{
 const f=fixture('APP_DATA');
 assert.equal(f.run('_readBoundSnapshotSheetForExecution_(ss,"_verifyCompletedKrxPendingDate_").getRange(2,1,1,4).getDisplayValues()[0].join("/")'),'2026-12-09/000123/A/1');
 assert.throws(()=>f.run('_pinAppDataSnapshotRecoveryPredecessor_(_readAppDataExecutionBinding_())'),/IDENTITY_UNVERIFIED/);
 f.run('_enterBoundSnapshotTrigger_("runPendingTradeSnapshotRebuild",{triggerUid:"u0"})');
 assert.equal(f.run('_pinAppDataSnapshotRecoveryPredecessor_(_readAppDataExecutionBinding_()).readback'),true);
});
test('manual web save requires configured matching token and is not a scheduled save',()=>{
 const f=fixture('APP_DATA');const params='{action:"saveSnapshot",accessToken:"fixture"}';
 delete f.props.access_token;
 assert.equal(f.run('_authorizeBoundSnapshotWeb_('+params+')'),false);
 assert.throws(()=>f.run('_openAppDataSnapshotWriterForExecution_()'),/IDENTITY_UNVERIFIED/);
 f.props.access_token='fixture';
 assert.equal(f.run('_authorizeBoundSnapshotWeb_('+params+')'),true);
 const next=row.slice();next[6]=3;
 assert.equal(f.run('_openAppDataSnapshotWriterForExecution_().persist('+JSON.stringify({date,rows:[next],confirmed:true})+').trigger'),'AUTHENTICATED_APP');
 const m=JSON.parse(f.props.PRIVATE_SNAPSHOT_STORAGE_V1);
 assert.equal(m.firstScheduledSave,null);
 assert.equal(JSON.parse(f.files[m.active.id]).rows[0][6],3);
});
test('foreign trigger is rejected, verified normal CLOCK records a separate receipt',()=>{
 const f=fixture('APP_DATA');
 assert.throws(()=>f.run('_enterBoundSnapshotTrigger_("runPendingTradeSnapshotRebuild",{triggerUid:"u1"})'),/NOT_REGISTERED/);
 f.run('_enterBoundSnapshotTrigger_("runPendingTradeSnapshotRebuild",{triggerUid:"u0"})');
 const next=row.slice();next[6]=4;
 const batch=JSON.stringify({date,rows:[next],confirmed:true});
 assert.equal(f.run('_openAppDataSnapshotWriterForExecution_().persist('+batch+').trigger'),'TIME_DRIVEN_NORMAL_WRITER');
 assert.equal(JSON.parse(f.props.PRIVATE_SNAPSHOT_STORAGE_V1).firstScheduledSave.generation,2);
 assert.equal(f.run('_readBoundSnapshotSheetForExecution_(ss,"handleGetHistory").getRange(2,7,1,1).getValues()[0][0]'),4);
});

test('dormant runtime proves its own source while showing the real save gate',()=>{
 const f=fixture('LEGACY');
 const status=()=>JSON.parse(f.run('JSON.stringify(_snapshotOperationalStorageStatus_())'));
 assert.deepEqual(status(),{mode:'LEGACY',phase:'SAVING_STATE_UNVERIFIED',executedSource:release});
 f.props.writerGate='{"mode":"DRAINING"}';
 assert.deepEqual(status(),{mode:'LEGACY',phase:'SAVES_PAUSED',executedSource:release});
 delete f.props.access_token;
 f.props.writerGate='{"mode":"OPEN"}';
 assert.deepEqual(status(),{mode:'LEGACY',phase:'LEGACY_OPEN'});
});
test('paused saves take precedence over an old scheduled receipt',()=>{
 const f=fixture('APP_DATA');
 f.props.writerGate='{"mode":"DRAINING"}';
 const status=JSON.parse(f.run('JSON.stringify(_snapshotOperationalStorageStatus_())'));
 assert.deepEqual(status,{mode:'APP_DATA',phase:'SAVES_PAUSED',generation:1,executedSource:release});
});
