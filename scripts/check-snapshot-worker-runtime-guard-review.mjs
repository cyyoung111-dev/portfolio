import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {prepareSnapshotRuntimeGuardReview} from './prepare-snapshot-worker-runtime-guard-review.mjs';
import {prepareTradeSnapshotRelease} from './prepare-gas9320-trade-snapshot-release.mjs';

const exact = prepareTradeSnapshotRelease().candidate;
const {candidate:src,reader,health,manifest}=prepareSnapshotRuntimeGuardReview({baseline:exact});
assert.equal(manifest.deploymentAuthorized,false);
assert.notEqual(manifest.reviewBlob,manifest.baselineBlob);
assert.throws(()=>prepareSnapshotRuntimeGuardReview({baseline:exact+'\\n'}),/exact 9.320/);
const fn=(s,n)=>s.match(new RegExp('^function '+n+'\\([^]*?^\\}','m'))?.[0]||assert.fail(n);
const date='2026-01-06', day2='2026-01-07', ledger='a'.repeat(64);
const row=[date,'000001','Fixture',1,10,10,12,12,2,20,'KRX',''];
const book={getSheetByName:()=>({getLastRow:()=>2})};
function make({clock=0,proof,worker,fingerprint='UNCHANGED'}={}) {
 const props=new Map([['ledger',ledger]]), writes=[], events=[];
 let sourceRevision='rev1', currentLedger=ledger;
 const DateStub=class extends Date {static now(){return clock;}};
 const getProof=()=>({date,status:'VALID',duplicateKeys:[],conflictKeys:[],sourceDataErrors:[],storedRowCount:1,expectedRowCount:1,expectedRows:[row.slice()],storedRows:[row.slice()]});
 let c=vm.createContext({Date:DateStub,CONFIG:{SHEET_SNAPSHOT:'snap'},Logger:{log:()=>{}},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>events.push('unlock'),hasLock:()=>true})},
   PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k)||null,setProperty:(k,v)=>{props.set(k,v);if(k==='cursor')events.push(JSON.parse(v).from)},deleteProperty:k=>props.delete(k)})},
   Utilities:{computeDigest:(_a,raw)=>[...createHash('sha256').update(raw).digest()],DigestAlgorithm:{SHA_256:'sha'},Charset:{UTF_8:'u8'},getUuid:()=>'-'},
   TRADE_SNAPSHOT_WORKER_LAST_KEY:'status',TRADE_SNAPSHOT_REBUILD_PENDING_KEY:'cursor',TRADE_LEDGER_FINGERPRINT_KEY:'ledger',
   _peekSnapshotIntegritySourceRevisionReadonly_:()=>sourceRevision,_tradeLedgerContentFingerprint_:()=>currentLedger,
   _normalizeDate:v=>typeof v==='string'?v:'',_snapshotIntegrityKey:r=>r[1],
   _snapshotComparableSignature:r=>JSON.stringify(r.slice(0,11)),_hasSnapshotHoldingsAtDate:()=>true,
   getss:()=>book,today:()=>'2026-12-05',_tradeLedgerWriteUnverified_:()=>false,_detectExternalTradeLedgerChanges_:()=>({state:fingerprint}),
   _readPendingTradeSnapshotRebuild:()=>JSON.parse(props.get('cursor')||'null'),_readTradeSnapshotDeferredState_:()=>({dates:[],cursor:''}),
   _latestConfirmedSnapshotDate:()=>day2,_collectTradeSnapshotWorkerDates_:()=>{events.push('discovery');return {complete:true,dates:{[date]:true,[day2]:true}};},
   _dateOffset:(d)=>d===date?day2:'2026-01-08',_clearTradeSnapshotDeferredDate_:()=>{},_deferTradeSnapshotDate_:()=>{},_clearPendingTradeSnapshotRebuild:()=>props.delete('cursor'),
   _recordPortfolioSyncSnapshotCompletion_:()=>events.push('complete'),
   _diagnoseTradeSnapshotWorkerDate_:(_s,d)=>proof?proof({d,set:v=>{clock=v;},getProof}):getProof(),
   _rebuildDailySnapshotsLocked:(a,b,o)=>{writes.push([a,b]);return worker?worker(o,v=>{clock=v;},c):{skipped:0,errors:[]};},
   _snapshotRuntimeReviewEntryMs:0});
 for(const n of ['_makeSnapshotWorkerRuntimeGuard_','_snapshotWorkerVerifiedDigest_','_snapshotWorkerReplayVerified_','_snapshotWorkerFreshNoopProof_','_markTradeSnapshotWorkerResult_','_assessTradeSnapshotWorkerDate_','runPendingTradeSnapshotRebuild'])vm.runInContext(fn(src,n),c);
 return {c,props,writes,events,getProof,setClock:n=>{clock=n;},setRevision:n=>{sourceRevision=n;},setLedger:n=>{currentLedger=n;}};
}
const json=x=>JSON.parse(JSON.stringify(x));
{
 const v=make({proof:({getProof,set})=>{set(274000);return getProof();}});
 v.props.set('cursor',JSON.stringify({from:date}));
 assert.equal(v.c.runPendingTradeSnapshotRebuild().pendingReason,'WRITE_BUDGET');
 assert.equal(v.writes.length,0);assert.equal(JSON.parse(v.props.get('cursor')).from,date);
 v.setClock(0);
 assert.equal(v.c.runPendingTradeSnapshotRebuild().pendingReason,'WRITE_BUDGET_REPEATED');
 assert.deepEqual(v.events,['discovery','unlock','unlock']);
}
{
 let reads=0;
 const v=make({proof:({getProof})=>{reads++;return getProof();},worker:(o,set,c)=>{o.snapshotWorkerGuard.writtenDigest=c._snapshotWorkerVerifiedDigest_(date,[row]);set(314000);return {rebuilt:1,skipped:0,errors:[]};}});
 let b=v.c._makeSnapshotWorkerRuntimeGuard_(0,null);
 assert.equal(v.c._assessTradeSnapshotWorkerDate_(book,date,()=>{},b,true).reason,'POSTWRITE_PROOF_PENDING');
 assert.equal(reads,1);assert.equal(v.writes.length,1);assert.equal(v.events.length,0);
 v.setClock(0);b=v.c._makeSnapshotWorkerRuntimeGuard_(0,null);
 assert.equal(v.c._assessTradeSnapshotWorkerDate_(book,date,()=>{},b,true).state,'VALID');
 assert.equal(reads,2);assert.equal(v.writes.length,1);
 assert.equal(v.c._snapshotWorkerReplayVerified_(day2,v.getProof(),b.load()),false);
 for(const edit of [
   p=>p.sourceDataErrors.push('unverified'),
   p=>p.conflictKeys.push('conflict'),
   p=>p.duplicateKeys.push('duplicate'),
   p=>p.storedRows[0][8]=999,
   p=>p.expectedRows[0][4]=999,
   p=>p.storedRows[0][10]='MANUAL',
   p=>p.storedRowCount=2,
   p=>p.expectedRows[0][0]=day2
 ]) {const p=v.getProof();edit(p);assert.equal(v.c._snapshotWorkerReplayVerified_(date,p,b.load()),false);}
}
{
 const v=make({worker:()=>({errors:['forced failure'],skipped:1})});
 assert.equal(v.c._assessTradeSnapshotWorkerDate_(book,date,()=>{},v.c._makeSnapshotWorkerRuntimeGuard_(0,null),true).state,'BLOCKED');
 assert.equal(v.props.has('trade_snapshot_worker_verified_write_review_v1'),false);
}
{
 const v=make({proof:({d,getProof,set})=>{if(d===day2)set(275000);return getProof();}});
 const good=v.c._makeSnapshotWorkerRuntimeGuard_(0,null);
 good.remember(date,v.c._snapshotWorkerVerifiedDigest_(date,[row]));
 v.props.set('cursor',JSON.stringify({from:date}));
 assert.equal(v.c.runPendingTradeSnapshotRebuild().pendingReason,'WRITE_BUDGET');
 assert.equal(JSON.parse(v.props.get('cursor')).from,day2);
 assert.equal(v.writes.length,0);
 assert.equal(good.load(),null);
}
{
 const retry=make();
 retry.props.set('cursor',JSON.stringify({from:date}));
 retry.props.set('status',JSON.stringify({status:'PENDING',blockedDate:date,pendingReason:'WRITE_BUDGET'}));
 assert.equal(retry.c.runPendingTradeSnapshotRebuild().status,'PENDING');
 assert.equal(retry.writes.length,1);assert.equal(JSON.parse(retry.props.get('cursor')).from,day2);
 assert.equal(retry.events.includes('discovery'),false);
 assert.equal(retry.events.includes('complete'),false);
}
function mixedProof(getProof, d=date) {
 const p=getProof();
 p.date=d;
 const equity=[d,...row.slice(1)], fund=[d,'F00002','Fund',1,10,10,12,12,2,20,'FUND_NAV',''];
 p.expectedRows=[equity.slice(),fund.slice()];p.storedRows=[equity.slice(),fund.slice()];
 p.expectedRowCount=p.storedRowCount=2;
 p.priceIntegrity=[{code:'000001',date:d,sourceDate:d,currency:'KRW',status:'VALID',storedPrice:12,source:'KRX'}];
 p.fundNavStates=[{code:'F00002',source:'FUND_NAV',temporary:false,sourceDate:d,valueDate:d}];
 for(const key of ['missingCodes','unexpectedCodes','qtyMismatches','costAmtMismatches','evalUnitMismatches',
   'evalAmtMismatches','sourceMismatches','foreignFxStates'])p[key]=[];
 return p;
}
{
 const v=make({proof:({d,getProof,set})=>{set(274000);return mixedProof(getProof,d);}});
 v.props.set('cursor',JSON.stringify({from:date}));
 const result=v.c.runPendingTradeSnapshotRebuild();
 assert.equal(result.processed,1);assert.equal(result.pendingReason,'NEXT_DATE_BUDGET');
 assert.equal(JSON.parse(v.props.get('cursor')).from,day2);
 assert.equal(v.writes.length,0);assert.equal(v.events.includes('complete'),false);
}
{
 const v=make();
 for(const edit of [
  p=>p.storedRows[1][8]++,
  p=>p.expectedRows[1][4]++,
  p=>p.expectedRows[0][9]=p.storedRows[0][9]=null,
  p=>p.duplicateKeys.push('000001'),
  p=>p.sourceDataErrors.push('missing'),
  p=>p.foreignFxStates.push({code:'AAPL'}),
  p=>p.conflictKeys.push('F00002'),
  p=>p.missingCodes.push('000001'),
  p=>p.priceIntegrity.push({...p.priceIntegrity[0]}),
  p=>p.priceIntegrity[0].currency='USD',
  p=>p.priceIntegrity[0].status='MANUAL_PROTECTED',
  p=>p.priceIntegrity[0].source='GOOGLEFINANCE',
  p=>p.priceIntegrity[0].sourceDate='2026-01-05',
  p=>p.priceIntegrity[0].storedPrice=999,
  p=>p.fundNavStates[0].sourceDate='2026-01-05',
  p=>p.fundNavStates[0].valueDate='',
  p=>p.fundNavStates[0].temporary=true
 ]) {
   const p=mixedProof(v.getProof);edit(p);
   assert.equal(v.c._snapshotWorkerFreshNoopProof_(date,p),false);
 }
}
for (const mutate of [v=>v.setRevision('rev2'),v=>v.setLedger('b'.repeat(64)),
 v=>{v.c._tradeLedgerWriteUnverified_=()=>true;},
 v=>v.props.set('cursor',JSON.stringify({from:'2026-01-05'}))]) {
 const v=make({proof:({d,getProof})=>{mutate(v);return mixedProof(getProof,d);}});
 v.props.set('cursor',JSON.stringify({from:date}));
 assert.equal(v.c.runPendingTradeSnapshotRebuild().pendingReason,'SOURCE_RECHECK');
 assert.equal(v.writes.length,0);
 assert.equal(v.events.includes(day2),false);
 assert.equal(v.events.includes('complete'),false);
}
for (const caseName of ['corrected-nav','copied-fund','ledger-changed']) {
 const v=make({fingerprint:caseName==='ledger-changed'?'CHANGED':'UNCHANGED',proof:({d,getProof})=>{
   const p=mixedProof(getProof,d);
   if (caseName==='corrected-nav') p.expectedRows[1][8]++;
   if (caseName==='copied-fund') p.fundNavStates[0].temporary=true;
   return p;
 }});
 v.props.set('cursor',JSON.stringify({from:date}));
 assert.equal(v.c.runPendingTradeSnapshotRebuild().processed,2);
 assert.equal(v.writes.length,2);
}
// Run the real writeSnapshotRows boundary against a synthetic sheet. No
// SpreadsheetApp mutation call is reachable when the observed time is late.
{
 const wanted=row.slice();wanted[7]=15;
 let writeMutations=0, backups=0;
 const props=new Map();
 const fixtureSheet={getLastRow:()=>2,getLastColumn:()=>12,getRange:()=>({getValues:()=>[row.slice()]})};
 const c=vm.createContext({Date:class extends Date{static now(){return 274000;}},
   LockService:{getScriptLock:()=>({hasLock:()=>true})},CONFIG:{SHEET_SNAPSHOT:'snap'},
   _normalizeDate:v=>v,_dedupeSnapshotRows:r=>r,_isFundCode:()=>false,_cleanCode:x=>x,
   _snapshotIntegrityKey:r=>r[1],_classifyRawSnapshotDuplicateGroups:()=>[],
   _mergeSnapshotRowsSafely:(_a,b)=>b,_snapshotRowsSignature:r=>JSON.stringify(r),
   _backupSnapshotBeforeWrite:()=>{backups++;},_writeSnapshotDateScoped_:()=>{writeMutations++;},
   _markSnapshotBackupStatus:()=>{assert.fail('a budget stop is not a failed backup');},
   Logger:{log:()=>{}},PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k)||null})},
   getss:()=>book,today:()=>'2026-12-05',_snapshotBackupOperationId:'existing',
   Utilities:{getUuid:()=>'-'},_readFundUnits:()=>[],_currentNonTradeSnapshotHoldingNames:()=>{},
   _collectDailySnapshotDates:()=>assert.fail('the worker already discovered this exact date'),
   _buildSnapshotRowsFromTradeAndPriceHistory:()=>[wanted],_readSnapshotRowsByDate:()=>[row],
   _preserveCurrentNonTradeSnapshotRows:(_a,b)=>b,_snapshotRewritePlan:()=>({unsafe:[],needsRewrite:true}),
   _settleSnapshotBackupOperation:()=>assert.fail('no backup to settle on budget stop')});
 for(const n of ['writeSnapshotRows','_rebuildDailySnapshotsLocked'])vm.runInContext(fn(src,n),c);
 const w={canStart:()=>false};
 assert.throws(()=>c.writeSnapshotRows({getSheetByName:()=>fixtureSheet},date,[wanted],true,null,[],false,null,w),/SNAPSHOT_WORKER_WRITE_WINDOW/);
 c.getss=()=>({getSheetByName:()=>fixtureSheet});
 assert.deepEqual(json(c._rebuildDailySnapshotsLocked(date,date,{snapshotWorkerGuard:{canStart:()=>false}})),{workerBudgetPending:true});
 assert.throws(()=>c._rebuildDailySnapshotsLocked(date,day2,{snapshotWorkerGuard:{canStart:()=>false}}),/SCOPED_DATE_REQUIRED/);
 assert.equal(backups+writeMutations,0);assert.equal(c._snapshotBackupOperationId,'existing');
}
assert.match(reader,/WRITE_BUDGET_REPEATED/);
assert.match(reader,/SOURCE_RECHECK/);
assert.match(health,/SOURCE_RECHECK/);
assert.match(health,/POSTWRITE_PROOF_PENDING/);
assert.equal(fn(src,'_writeSnapshotDateScoped_'),fn(exact,'_writeSnapshotDateScoped_'));
assert.equal(fn(src,'_backupSnapshotBeforeWrite'),fn(exact,'_backupSnapshotBeforeWrite'));
console.log('Snapshot runtime review: late precheck, late backup entry, exact-date scope, guarded replay & cursor, verified mixed-source no-op and source change fallback, retained rollback and diagnostics passed');
