import assert from 'node:assert/strict';
import vm from 'node:vm';
import {verifySnapshotMatchedPrefixReleaseStorage} from './snapshot-matched-prefix-legacy-writer-fixture.mjs';
import {prepareSnapshotMatchedPrefixReleaseReview as prepare} from './prepare-snapshot-matched-prefix-release-review.mjs';

const {candidate,manifest}=prepare();
const now=Date.parse('2026-12-06T00:00:00Z'), from='2026-01-22', yesterday='2026-01-21', next='2026-01-23';
const currentBook='isolatedFixtureTestOnly12345', triggerId='9230000000000000000';
let checks=0;
function rig(o={}){
 let time=now, owned=false, calls=[], stored=new Map(), terminal=[], bookId=o.book??currentBook;
 const ctx=vm.createContext({Date:class extends Date{static now(){return time;}},
   Logger:{log(){}}, LockService:{getScriptLock:()=>({tryLock(){if(o.busy)return false;owned=true;return true;},hasLock:()=>owned,releaseLock(){owned=false;}})},
   ScriptApp:{EventType:{CLOCK:'CLOCK'},getProjectTriggers:()=>{calls.push('triggerInventory');
     return Array.from({length:o.count??1},()=>({getHandlerFunction:()=> 'runPendingTradeSnapshotRebuild',getEventType:()=>o.type??'CLOCK',getUniqueId:()=>o.uid??triggerId}));}},
   PropertiesService:{getScriptProperties:()=>({getProperty:k=>stored.get(k)??null,setProperty(k,v){stored.set(k,v);}})}
 });
 vm.runInContext(candidate,ctx);
 const key=ctx.TRADE_SNAPSHOT_REBUILD_PENDING_KEY, receipt=ctx.SNAPSHOT_MATCH_RECEIPT_, pilot=ctx.SNAPSHOT_MATCH_PILOT_KEY_;
 let a={mode:'SINGLE_DATE_EXISTING_CLOCK',startsAt:now-1000,expiresAt:now+10000,from,workbookId:currentBook,triggerId,...o.arm};
 if(!o.passive)stored.set(pilot,o.raw??JSON.stringify(a));
 stored.set(key,JSON.stringify({from:o.cursor??from}));
 if(!o.noLedger)stored.set(ctx.TRADE_LEDGER_FINGERPRINT_KEY,'a'.repeat(64));
 if(o.receipt)stored.set(receipt,JSON.stringify(o.receipt));
 if(o.observer)stored.set('trade_snapshot_split_scheduled_observe_v1','not inspected');
 if(o.split)stored.set('trade_snapshot_split_review_v1','present');
 const book={getId:()=>bookId,getSheetByName:()=>({getLastRow:()=>o.missing?0:2})};
 Object.assign(ctx,{_issue507GateInside_:true,getss:()=>book,today:()=> '2026-12-06',
   _markTradeSnapshotWorkerResult_(record){terminal.push({...record});return record;},
   _tradeLedgerWriteUnverified_:()=>false,
   _tradeLedgerContentFingerprint_(){calls.push('readOnlyLedger');if(o.cursorChanged)stored.set(key,JSON.stringify({from:yesterday}));return (o.ledgerDrift?'b':'a').repeat(64);},
   _detectExternalTradeLedgerChanges_(){calls.push('legacyFingerprint');return {state:'UNCHANGED'};},
   _readPendingTradeSnapshotRebuild(){return JSON.parse(stored.get(key));},_readTradeSnapshotDeferredState_:()=>({dates:[]}),
   _latestConfirmedSnapshotDate:()=>from,
   _collectTradeSnapshotWorkerDates_:()=>({complete:true,dates:{[from]:true,[next]:true}}),
   _snapshotMatchResumeAfterCursor_(_b,_l,_d,permit){calls.push('resume');assert(permit());return o.recovered?{status:'PENDING',reason:'MATCH_BACKUP_RESUMED'}:null;},
   _snapshotMatchedPrefixGasReview_(_b,_l,q,dates,_d,_w,_p,permit){
     calls.push('exactPath');assert.equal(q.from,from);assert.equal(dates.join(','),from);
     assert(permit());if(o.revoke)stored.delete(pilot);if(o.expire)time=now+12000;
     return {status:'PENDING',reason:permit()?'MATCH_PREFIX_ADVANCED':'FIXTURE_PERMIT_REVOKED',financeWrites:0};
   },
   _assessTradeSnapshotWorkerDate_(){calls.push('legacy');return {state:'BLOCKED'};},
   _clearPendingTradeSnapshotRebuild(){throw Error('no cursor clear in pilot');},
   _snapshotSplitScheduledObserve_(){calls.push('observer');return {status:'OBSERVED'};}
 });
 return {calls,terminal,run:()=>{
  const event=o.event===undefined?{triggerUid:triggerId}:o.event;let out=ctx.runPendingTradeSnapshotRebuild(event);
  assert.equal(owned,false);return out;
 }};
}
function test(o,want,{includes=[],excludes=['legacy']}={}){
 const h=rig(o),out=h.run();
 assert.equal(out.reason??out.status,want);
 for(const x of includes)assert(h.calls.includes(x),x);
 for(const x of excludes)assert(!h.calls.includes(x),x);
 if(h.calls.includes('exactPath')||h.calls.includes('resume'))
   assert.equal(h.terminal.at(-1).phase,'MATCH_PILOT_TERMINAL');
 checks++;
}
assert.equal(manifest.publishAuthorized,false);assert.equal(manifest.activationAuthorized,false);checks++;
assert.throws(()=>prepare({base:'not a reviewed blob'}));checks++;
test({},'MATCH_PREFIX_ADVANCED',{includes:['resume','exactPath','readOnlyLedger'],excludes:['legacy','legacyFingerprint']});
test({passive:true},'BLOCKED',{includes:['legacy'],excludes:['exactPath','triggerInventory']});
test({observer:true,passive:true},'OBSERVED',{includes:['observer'],excludes:['legacy','exactPath']});
test({observer:true},'MATCH_PILOT_OBSERVER_CONFLICT',{excludes:['observer','legacy','exactPath']});
test({passive:true,receipt:{date:from}},'MATCH_PILOT_JOURNAL_HELD',{excludes:['legacy','legacyFingerprint']});
for(const o of [{raw:'x'},{arm:{extra:1}},{arm:{from:'2026-02-30'}},{arm:{expiresAt:now}},
 {arm:{startsAt:now+1}},{arm:{expiresAt:now+10801000}},{book:'wrong'},{split:true},
 {event:null},{event:{triggerUid:Number(triggerId)}},{event:{triggerUid:'1'}},{receipt:{date:yesterday}}])
 test(o,'MATCH_PILOT_SCOPE_UNVERIFIED',{excludes:['legacy','legacyFingerprint']});
for(const o of [{count:0},{count:2},{type:'OTHER'},{uid:'1'}])
 test(o,'MATCH_PILOT_TRIGGER_UNVERIFIED',{excludes:['legacy','legacyFingerprint']});
test({cursor:next},'MATCH_PILOT_DATE_OUTSIDE_SCOPE');
test({cursorChanged:true},'MATCH_PILOT_DATE_OUTSIDE_SCOPE');
test({noLedger:true},'MATCH_PILOT_LEDGER_UNVERIFIED',{excludes:['legacy','legacyFingerprint','exactPath']});
test({ledgerDrift:true},'MATCH_PILOT_LEDGER_UNVERIFIED',{excludes:['legacy','legacyFingerprint','exactPath']});
test({missing:true},'MATCH_PILOT_SNAPSHOT_UNVERIFIED');
test({revoke:true},'FIXTURE_PERMIT_REVOKED');
test({expire:true},'FIXTURE_PERMIT_REVOKED');
test({busy:true},'BUSY',{excludes:['legacy','legacyFingerprint']});
const before=JSON.stringify({from}),after=JSON.stringify({from:next,updatedAt:'2026-12-06T00:00:00Z'});
test({cursor:next,recovered:true,receipt:{date:from,name:'스냅샷_백업_fixture',signature:'a'.repeat(64),
 operationId:'rebuildDailySnapshots|'+from+'|'+from+'|fixture',before,after}},'MATCH_BACKUP_RESUMED',{includes:['resume'],excludes:['legacy','exactPath']});
verifySnapshotMatchedPrefixReleaseStorage(candidate);checks++;
console.log(`Snapshot release review: ${checks} isolated tests (no live calls, deployment, activation or writes).`);
