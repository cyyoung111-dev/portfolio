import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createHash,randomUUID} from 'node:crypto';
import {prepareSnapshotSplitScheduledCandidate as prepare} from './prepare-snapshot-split-scheduled-candidate.mjs';
import {prepareTradeSnapshotRelease} from './prepare-gas9320-trade-snapshot-release.mjs';

const {candidate,manifest}=prepare();
const release=prepareTradeSnapshotRelease().candidate;
assert(!release.includes('_snapshotSplitScheduledObserve_'));
assert.equal(manifest.deploymentAuthorized,false);
assert.equal(manifest.automaticActivation,false);
assert.equal(manifest.scheduledWrites,false);
assert.throws(()=>prepare({review:candidate}),/exact merged #1548/);
assert.throws(()=>prepare({adapterSource:'altered'}),/exact reviewed adapter/);
const grab=name=>candidate.match(new RegExp('^function '+name+'\\([^]*?^\\}','m'))?.[0]||assert.fail(name);
const handler='runPendingTradeSnapshotRebuild';
const core=[handler,'_snapshotSplitGasAdapterReview_','_snapshotSplitScheduledOutcome_',
 '_snapshotSplitScheduleContract_','_snapshotSplitScheduledObserve_'].map(grab).join('\n');
assert.equal((candidate.match(/function runPendingTradeSnapshotRebuild\(/g)||[]).length,1);
assert.equal((candidate.match(/newTrigger\('runPendingTradeSnapshotRebuild'\)/g)||[]).length,1);
assert.doesNotMatch(grab('_snapshotSplitScheduledObserve_'),/newTrigger|deleteTrigger|setProperty|setValues|_issue507AssertDrain_/);
assert.match(grab(handler),/if\(splitArm!==null\)[\s\S]+return splitResult;/);

const flag='trade_snapshot_split_scheduled_observe_v1', ck='trade_snapshot_split_review_v1',
 approval='trade_snapshot_split_review_permit_v1', date='2026-01-07', uid='4034124084959907503',
 book='fixture-workbook-safe-01';
const expected=[date,'000001','fixture',2,10,20,12,24,4,20,'KRX',''];
const baselineTime=Date.parse('2026-12-05T08:42:00Z');
const clock={startsAt:baselineTime-5000,expiresAt:baselineTime+2*60*60*1000};
const baseArm={mode:'OBSERVE_ONE_DATE',date,triggerId:uid,workbookId:book,...clock};
const legacyBusy='legacy-worker-busy';
function rig(o={}) {
 let hold=false, reads=0, legacyCalls=0, gateCalls=0, time=baselineTime, formulas=0;
 let stored=(o.mismatch?[...expected.slice(0,3),1,...expected.slice(4)]:expected.slice());
 const counts={propertyWrites:0,sheetWrites:0,backups:0};const logs=[];
 const props=new Map([['cursor',JSON.stringify({from:o.from??date})],['raw-finance-guard','untouched']]);
 if(!o.unarmed)props.set(flag,o.raw??JSON.stringify({...baseArm,...o.arm}));
 if(o.maintenance)props.set(o.maintenance,'fixture');
 const columns=['trade','hold','price','codes','fundNav','fundUnits','환율이력'];
 const row1=Array(12).fill('header');
 const sheet={getLastRow:()=>2,getLastColumn:()=>12,getRange:()=>({
   getValues:()=>[[date]],getFormulas:()=>{formulas++;return [[o.formula?'=1+1':'']];},
   setValues:()=>{counts.sheetWrites++;assert.fail('scheduled sheet write');}
 })};
 const ss={getId:()=>o.workbookId??book,getSheetByName:()=>sheet};
 const p={getProperty:k=>props.get(k)??null,setProperty:(k,v)=>{
   if(o.unarmed&&k===legacyBusy){legacyCalls++;return;}
   counts.propertyWrites++;props.set(k,v);
 },deleteProperty:k=>{counts.propertyWrites++;props.delete(k);}};
 class DateFixture extends Date{static now(){return time;}}
 const c=vm.createContext({Date:DateFixture,_issue507GateInside_:false,TRADE_SNAPSHOT_WORKER_BUSY_KEY:legacyBusy,
   _issue507GateInvoke_:(_name,fn,self,args)=>{gateCalls++;c._issue507GateInside_=true;try{return fn.apply(self,args);}finally{c._issue507GateInside_=false;}},
   TRADE_SNAPSHOT_REBUILD_PENDING_KEY:'cursor',CONFIG:{SHEET_TRADES:'trade',SHEET_HOLD:'hold',SHEET_PH:'price',SHEET_CODES:'codes',SHEET_SNAPSHOT:'snapshot'},
   FUND_NAV_SHEET:'fundNav',FUND_UNITS_SHEET:'fundUnits',getss:()=>ss,today:()=>o.today??'2026-12-05',
   _tradeLedgerWriteUnverified_:()=>!!o.ledgerDirty,_normalizeDate:x=>x,_snapshotDateValues_:()=>[stored.slice()],
   _snapshotIntegrityKey:r=>r[1],_peekSnapshotIntegritySourceRevisionReadonly_:()=>17,
   _readPendingTradeSnapshotRebuild:()=>JSON.parse(props.get('cursor')),
   _buildSnapshotRangeReadContext:(_s,op)=>{
     assert.equal(hold,true);reads++;time+=o.readMs??7000;
     if(o.armChanged&&reads===2)props.set(flag,'changed-by-fixture');
     if(o.cellChanged&&reads===2)stored[11]='human edit';
     const data=Object.fromEntries(columns.map(n=>[n,[['header'],[n==='price'&&o.editedSource&&reads===2?13:12]]]));
     if(!op.historyOnly)data.snapshot=[row1,stored.slice()];
     return {ss:{fake:true},valuesByName:data};
   },
   diagnoseSnapshotIntegrity:()=>{time+=o.diagnoseMs??28000;if(o.interrupted)throw Error('test abort');
     return {status:'VALID',expectedRows:[expected.slice()],storedRowCount:1,
      duplicateKeys:[],conflictKeys:[],sourceDataErrors:[],missingCodes:[],unexpectedCodes:[],foreignFxStates:[],fundNavStates:[],
      priceIntegrity:[{code:'000001',status:o.badSource?'SUSPICIOUS':'VALID',date,sourceDate:date,currency:'KRW',source:'KRX',storedPrice:12}]};
   },
   ScriptApp:{EventType:{CLOCK:'CLOCK'},getProjectTriggers:()=>Array.from({length:o.triggerCount??1},()=>({
     getHandlerFunction:()=>handler,getEventType:()=>o.eventType??'CLOCK',getUniqueId:()=>o.actualId??uid
   })),newTrigger:()=>assert.fail('trigger creation')},
   PropertiesService:{getScriptProperties:()=>p},
   LockService:{getScriptLock:()=>({tryLock:()=>{if(o.unarmed||o.busy||hold)return false;hold=true;return true;},
      hasLock:()=>hold,releaseLock:()=>{assert.ok(hold);hold=false;}})},
   Logger:{log:s=>logs.push(s)},
   Utilities:{DigestAlgorithm:{SHA_256:'SHA256'},Charset:{UTF_8:'UTF8'},computeDigest:(_a,s)=>[...createHash('sha256').update(s).digest()]},
   _issue507AssertDrain_:()=>assert.fail('scheduled admission cannot prove maintenance drain'),
   _backupSnapshotBeforeWrite:()=>{counts.backups++;assert.fail('backup attempted by scheduler');},
   _writeSnapshotDateScoped_:()=>{counts.sheetWrites++;assert.fail('write attempted by scheduler');}
 });
 vm.runInContext(core,c);
 return {o,run(event={triggerUid:uid}){time=baselineTime;return JSON.parse(JSON.stringify(c[handler](event)));},
  logs,stats:()=>({reads,legacyCalls,gateCalls,hold,formulas,elapsed:time-baselineTime,...counts}),
  raw:()=>props.get('raw-finance-guard'),cursor:()=>JSON.parse(props.get('cursor')).from};
}
let checks=0;
function verify(q,reason,expectedReads){
 const result=q.run();
 assert.equal(result.reason,reason);
 if(reason!=='LOCK_BUSY')assert.equal(result.cursorWrites,0);
 assert.equal(result.advanced,false);
 const s=q.stats();
 assert.equal(s.reads,expectedReads);assert.equal(s.legacyCalls,0);
 assert.equal(s.gateCalls,1);assert.equal(s.hold,false);
 for(const x of ['propertyWrites','sheetWrites','backups'])assert.equal(s[x],0);
 assert.equal(q.cursor(),q.o.from??date);assert.equal(q.raw(),'untouched');
 assert(!q.logs.join(' ').includes(uid));assert(!q.logs.join(' ').includes(book));
 checks++;
}
verify(rig(),'SCHEDULE_EXISTING_ROWS_MATCH',2);
verify(rig({mismatch:true}),'SCHEDULE_MISMATCH_MAINTENANCE_REQUIRED',2);
for(const [options,reason,reads] of [
 [{triggerCount:2},'SCHEDULE_TRIGGER_UNVERIFIED',0],
 [{triggerCount:0},'SCHEDULE_TRIGGER_UNVERIFIED',0],
 [{eventType:'CHANGE'},'SCHEDULE_TRIGGER_UNVERIFIED',0],
 [{actualId:'777'},'SCHEDULE_TRIGGER_UNVERIFIED',0],
 [{workbookId:'wrong-workbook-000'},'SCHEDULE_WORKBOOK_UNVERIFIED',0],
 [{raw:'garbled'},'SCHEDULE_APPROVAL_INVALID_OR_EXPIRED',0],
 [{arm:{date:'2026-02-31'}},'SCHEDULE_APPROVAL_INVALID_OR_EXPIRED',0],
 [{arm:{mode:'WRITE'}},'SCHEDULE_APPROVAL_INVALID_OR_EXPIRED',0],
 [{arm:{expiresAt:baselineTime}},'SCHEDULE_APPROVAL_INVALID_OR_EXPIRED',0],
 [{arm:{expiresAt:baselineTime+4*60*60*1000}},'SCHEDULE_APPROVAL_INVALID_OR_EXPIRED',0],
 [{from:'2026-01-08'},'SCHEDULE_SCOPE_UNVERIFIED',0],
 [{maintenance:ck},'SCHEDULE_SCOPE_UNVERIFIED',0],
 [{maintenance:approval},'SCHEDULE_SCOPE_UNVERIFIED',0],
 [{busy:true},'LOCK_BUSY',0],
 [{badSource:true},'SCHEDULE_OBSERVATION_UNVERIFIED',1],
 [{ledgerDirty:true},'SCHEDULE_OBSERVATION_UNVERIFIED',0],
 [{interrupted:true},'SCHEDULE_OBSERVATION_UNVERIFIED',1],
 [{formula:true},'SCHEDULE_OBSERVATION_UNVERIFIED',2],
 [{editedSource:true},'SCHEDULE_SOURCE_CHANGED',2],
 [{cellChanged:true},'SCHEDULE_SOURCE_CHANGED',2],
 [{armChanged:true},'SCHEDULE_SOURCE_CHANGED',2],
 [{diagnoseMs:230000},'SCHEDULE_PROOF_TIME_LIMIT',1],
 [{readMs:70000,diagnoseMs:139000},'SCHEDULE_PROOF_TIME_LIMIT',2],
 ])verify(rig(options),reason,reads);
{
 const q=rig();
 assert.equal(q.run({triggerUid:Number(uid)}).reason,'SCHEDULE_TRIGGER_UNVERIFIED');
 assert.equal(q.run({}).reason,'SCHEDULE_TRIGGER_UNVERIFIED');assert.equal(q.stats().reads,0);checks++;
}
{
 const q=rig({unarmed:true});
 assert.equal(q.run().status,'BUSY');assert.equal(q.stats().legacyCalls,1);assert.equal(q.stats().reads,0);checks++;
}
{
 const q=rig({diagnoseMs:230000});
 assert.equal(q.run().reason,'SCHEDULE_PROOF_TIME_LIMIT');q.o.diagnoseMs=56000;q.o.readMs=14000;
 const retried=q.run();
 assert.equal(retried.reason,'SCHEDULE_EXISTING_ROWS_MATCH');assert.equal(q.stats().elapsed,84000);
 assert.equal(q.stats().propertyWrites,0);assert.equal(q.stats().legacyCalls,0);assert.equal(q.stats().sheetWrites,0);
 assert.equal(q.cursor(),date);checks++;
}
// Run the complete composed source with simulated Google services;
// use the real admission gate, calculator, price proof, and date reader.
{
 const id='fixture-workbook-safe-01',uid='4034124084959907503',date='2026-01-07';
 const flag='trade_snapshot_split_scheduled_observe_v1',key='trade_snapshot_rebuild_pending_v1';
 const logs=[], props=new Map(), working=new Map();let writes=0;
 const guard={getProperty:k=>props.get(k)??null,setProperty:(k,v)=>props.set(k,v),deleteProperty:k=>props.delete(k),getProperties:()=>Object.fromEntries(props)};
 const lock={hasLock(){return this.busy===true;},waitLock(){if(!this.tryLock())throw Error('test lock');},tryLock(){if(this.busy)return false;this.busy=true;return true;},releaseLock(){this.busy=false;}};
 function deny(){writes++;throw Error('unexpected Sheet write');}
 const mk=(data)=>({getLastRow:()=>data.length,getLastColumn:()=>Math.max(...data.map(r=>r.length)),
  getRange:(r,c,h,w)=>({getValues:()=>Array.from({length:h},(_,i)=>Array.from({length:w},(_,j)=>data[r-1+i]?.[c-1+j]??'')),getFormulas:()=>Array.from({length:h},()=>Array(w).fill('')),setValues:deny,setValue:deny}),insertRowAfter:deny,deleteRows:deny,copyTo:deny});
 const ss={getId:()=>id,getSheetByName:k=>working.get(k)??null,insertSheet:deny,deleteSheet:deny};
 function formatDate(value,_tz,format){const iso=new Date(value).toISOString();return format.includes('HH')?iso.replace('T',' ').slice(0,19):iso.slice(0,10);}
 const ctx=vm.createContext({SpreadsheetApp:{getActiveSpreadsheet:()=>ss,openById:()=>assert.fail('no outside id'),flush:deny},
  PropertiesService:{getScriptProperties:()=>guard},LockService:{getScriptLock:()=>lock},
  UrlFetchApp:{fetch:()=>assert.fail('no network')},CacheService:{getScriptCache:()=>({get:()=>null,put:()=>{},remove:()=>{}})},
  ScriptApp:{EventType:{CLOCK:'CLOCK'},getProjectTriggers:()=>[{getHandlerFunction:()=> 'runPendingTradeSnapshotRebuild',getEventType:()=> 'CLOCK',getUniqueId:()=>uid}],newTrigger:deny},
  Utilities:{formatDate,getUuid:randomUUID,DigestAlgorithm:{SHA_256:'SHA256'},Charset:{UTF_8:'UTF8'},computeDigest:(_a,s)=>[...createHash('sha256').update(String(s)).digest()]}, Logger:{log:x=>logs.push(x)}});
 vm.runInContext(candidate,ctx);
 const cfg=vm.runInContext('CONFIG',ctx);
 working.set(cfg.SHEET_TRADES,mk([Array(11).fill('H'),[date,'buy','','Fixture','000001',2,10,'주식','','','']]));
 working.set(cfg.SHEET_CODES,mk([Array(6).fill('H'),['000001','Fixture','주식','','KRW','KRX']]));
 working.set(cfg.SHEET_PH,mk([Array(6).fill('H'),[date,'000001','Fixture',12,'','KRX']]));
 const stored=[date,'000001','Fixture',2,10,20,12,24,4,20,'KRX',''];working.set(cfg.SHEET_SNAPSHOT,mk([Array(12).fill('H'),stored]));
 props.set(key,JSON.stringify({from:date}));props.set('snapshot_integrity_source_revision_v1',JSON.stringify({revision:10,all:10,dates:{},ranges:[]}));
 props.set(flag,JSON.stringify({mode:'OBSERVE_ONE_DATE',date,workbookId:id,triggerId:uid,startsAt:Date.now()-1000,expiresAt:Date.now()+60000}));
 const result=JSON.parse(JSON.stringify(ctx.runPendingTradeSnapshotRebuild({triggerUid:uid})));
 assert.equal(result.reason,'SCHEDULE_EXISTING_ROWS_MATCH');checks++;
 stored[3]=1;assert.equal(ctx.runPendingTradeSnapshotRebuild({triggerUid:uid}).reason,'SCHEDULE_MISMATCH_MAINTENANCE_REQUIRED');
 assert.equal(props.get(key),JSON.stringify({from:date}));assert.equal(writes,0);assert.equal(lock.hasLock(),false);checks++;
}
console.log(JSON.stringify({scheduledCandidateChecks:checks,releaseModified:false,oneExistingHandler:true,liveCalls:0}));
