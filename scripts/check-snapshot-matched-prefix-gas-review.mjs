import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {prepareSnapshotMatchedPrefixGasReview as prepare} from './prepare-snapshot-matched-prefix-gas-review.mjs';
import {prepareSnapshotSplitScheduledCandidate as prepareExisting} from './prepare-snapshot-split-scheduled-candidate.mjs';

const review=prepare(), isolated=prepare({isolatedFixture:true});
assert.equal(review.manifest.deployable,false);
assert.equal(review.manifest.activeByDefault,false);
assert.match(review.candidate,/if \(false && ss\.getId\(\)/);
assert.match(isolated.candidate,/if \(true && ss\.getId\(\)/);
assert.doesNotMatch(prepareExisting().candidate,/_snapshotMatchedPrefixGasReview_/);
assert.throws(()=>prepare({baseline:'wrong'}),/exact scheduled observer/);

const today='2026-12-05', d1='2026-01-08', d2='2026-01-09', d3='2026-01-10';
const row=(d,src='KRX')=>[d,'000001','fixture',2,10,20,12,24,4,20,src,''];
const instant=Date.parse('2026-12-05T12:50Z');
function rig(o={}){
  let now=instant, owned=false, reads=0, plans=0, gateCalls=0, legacyCalls=0, revision=17;
  const proved=[], cursorWrites=[], deletes=[];
  const ctx=vm.createContext({Date:class extends Date{static now(){return now;}},
    Utilities:{DigestAlgorithm:{SHA_256:'SHA256'},computeDigest:(_a,s)=>[...createHash('sha256').update(s).digest()]},
    Logger:{log:()=>{}}
  });
  vm.runInContext((o.disabled?review:isolated).candidate,ctx);
  const conf=vm.runInContext('CONFIG',ctx);
  const key=vm.runInContext('TRADE_SNAPSHOT_REBUILD_PENDING_KEY',ctx);
  const fp=vm.runInContext('TRADE_LEDGER_FINGERPRINT_KEY',ctx);
  const props=new Map([[key,o.raw??JSON.stringify({from:o.from??d1})]]);
  if(o.journal)props.set(o.journal,'fixture checkpoint');
  let snapshot=[Array(12).fill('header'),row(d1),row(d2)];
  if(o.mismatch===d1)snapshot[1][11]='different';
  if(o.mismatch===d2)snapshot[2][11]='different';
  if(o.duplicate)snapshot.push(row(d1));
  if(o.empty)snapshot=[snapshot[0],row(d2)];
  let source=[[d1,12],[d2,12],[d3,12]];
  let settings=[['key','value'],['DIVDATA','{}']];
  let dividends=[Array(5).fill('header'),['000001','','',d3,'']];
  let ledger=[Array(11).fill('header'),[d1,1,2,3,'000001',5,6,7,8,9,10]];
  let all={
    [conf.SHEET_TRADES]:()=>ledger,[conf.SHEET_SNAPSHOT]:()=>snapshot,[conf.SHEET_PH]:()=>source,
    [conf.SHEET_SETTINGS]:()=>settings,[conf.SHEET_ETF_DIVIDENDS]:()=>dividends
  };
  for(const n of [conf.SHEET_HOLD,conf.SHEET_CODES,ctx.FUND_NAV_SHEET,ctx.FUND_UNITS_SHEET,'환율이력'])
    all[n]=()=>[['header']];
  if(o.missingTab)delete all[conf.SHEET_SETTINGS];
  const book={getId:()=>o.realId?'real_sheet_ID':'!ISOLATED_MATCHED_PREFIX_FIXTURE!',getSheetByName:n=>{
    const grid=all[n];if(!grid)return null;
    return {getLastRow:()=>grid().length,getLastColumn:()=>Math.max(...grid().map(r=>r.length)),
      getRange:(start,col,height,width)=>({
        getValues:()=>grid().slice(start-1,start-1+height).map(r=>Array.from({length:width},(_,i)=>r[col-1+i]??'')),
        getFormulas:()=>Array.from({length:o.shortFormulaRead?height-1:height},(_,i)=>
          Array.from({length:width},(_,j)=>n===conf.SHEET_SNAPSHOT&&start+i===2&&j===11&&o.formula?'=1':'')),
        setValues:()=>assert.fail('financial sheet write attempted')
      })};
  }};
  const functions={
    _issue507GateInside_:false,_issue507GateInvoke_:(_name,fn,self,args)=>{
      gateCalls++;ctx._issue507GateInside_=true;try{return fn.apply(self,args);}finally{ctx._issue507GateInside_=false;}
    },
    LockService:{getScriptLock:()=>({tryLock:()=>{if(o.busy||owned)return false;owned=true;return true;},
      hasLock:()=>owned&&!o.lockLost,releaseLock:()=>{assert(owned);owned=false;}})},
    PropertiesService:{getScriptProperties:()=>({
      getProperty:k=>props.get(k)??null,
      setProperty:(k,v)=>{
        if(k===key){cursorWrites.push(v);if(o.writeError)throw Error('lost write reply');if(o.noReadback)return;}
        else assert(['trade_snapshot_date_scan_v1','trade_snapshot_worker_busy_v1'].includes(k),'unexpected property write '+k);
        props.set(k,v);
      },
      deleteProperty:k=>{deletes.push(k);assert.equal(k,'trade_snapshot_date_scan_v1');props.delete(k);}
    })},
    getss:()=>book,today:()=>today,
    _tradeLedgerWriteUnverified_:()=>!!o.dirty,
    _detectExternalTradeLedgerChanges_:()=>({state:'UNCHANGED'}),
    _getSnapshotIntegritySourceRevision:()=>revision,
    _peekSnapshotIntegritySourceRevisionReadonly_:()=>revision,
    _readTradeSnapshotDeferredState_:()=>({dates:[],cursor:''}),
    _markTradeSnapshotWorkerResult_:value=>value,
    _buildSnapshotRangeIndexes:()=>{assert(owned);plans++;return {};},
    diagnoseSnapshotIntegrity:(_fake,date)=>{
      assert(owned);proved.push(date);if(o.slow)now+=181000;
      let expected=row(date,o.foreign?'FX_USD':o.manual?'MANUAL':'KRX');
      return {status:o.bad===date?'MISMATCH':'VALID',expectedRows:[expected],expectedRowCount:1,
        storedRowCount:snapshot.slice(1).filter(r=>r[0]===date).length,
        duplicateKeys:o.duplicate?['fixture']:[],conflictKeys:[],sourceDataErrors:[],missingCodes:[],unexpectedCodes:[],
        foreignFxStates:o.foreign?[{}]:[],fundNavStates:[],
        priceIntegrity:[{code:'000001',status:'VALID',date,sourceDate:date,currency:'KRW',source:'KRX',storedPrice:12}]};
    },
    _assessTradeSnapshotWorkerDate_:()=>{legacyCalls++;return {state:'BLOCKED',reason:'FIXTURE_LEGACY'};},
    _writeSnapshotDateScoped_:()=>assert.fail('financial writer attempted'),
    _rebuildDailySnapshotsLocked:()=>assert.fail('legacy rebuild attempted'),
    _backupSnapshotBeforeWrite:()=>assert.fail('backup writer attempted')
  };
  Object.assign(ctx,functions);
  // Native fingerprint is computed from the fixture's initial frozen ledger.
  ctx._issue507GateInside_=true;props.set(fp,ctx._tradeLedgerRowsFingerprint_(ledger.slice(1)));ctx._issue507GateInside_=false;
  const nativeRead=ctx._buildTradeBacklogReadContext_;
  ctx._buildTradeBacklogReadContext_=ss=>{
    assert(owned);reads++;
    if(reads===2){
      if(o.priceChanged)source[0][1]=13;
      if(o.divdataChanged)settings[1][1]='{"000001":{"events":[]}}';
      if(o.etfChanged)dividends[1][4]=d2;
      if(o.ledgerChanged)ledger[1][1]=77;
      if(o.revisionChanged)revision++;
      if(o.targetChanged)snapshot[1][7]=999;
      if(o.cursorChanged)props.set(key,JSON.stringify({from:d1,updatedAt:'changed'}));
    }
    return nativeRead(ss);
  };
  if(o.discovery)ctx._collectTradeSnapshotWorkerDates_=()=>o.discovery;
  return {run:()=>JSON.parse(JSON.stringify(ctx.runPendingTradeSnapshotRebuild())),stats:()=>({reads,plans,legacyCalls,
    gateCalls,owned,proved,cursorWrites,deletes,raw:props.get(key)})};
}

let checks=0;
function check(o,reason,n,next){
  const fixture=rig(o), r=fixture.run(), s=fixture.stats();
  assert.equal(r.reason??r.status,reason,JSON.stringify(o));
  assert.equal(r.processed,n);
  assert.equal(s.owned,false);
  assert.equal(s.gateCalls,1);
  if(o.disabled||o.realId){assert.equal(s.legacyCalls,1);assert.equal(s.reads,0);}
  else assert.equal(s.legacyCalls,0);
  assert.equal(s.cursorWrites.length,n||o.writeError||o.noReadback?1:0);
  if(n){
    assert.equal(JSON.parse(s.raw).from,next);assert.equal(r.nextCursor,next);
    assert.equal(s.reads,2);assert.equal(s.plans,1);assert.equal(r.financeWrites,0);
  }
  if(o.bad===d1||o.mismatch===d1)assert.deepEqual(s.proved,[d1]);
  if(reason==='MATCH_PREFIX_COMMIT_UNKNOWN')assert.equal(r.processed,0);
  checks++;
}

check({},'MATCH_PREFIX_ADVANCED',2,d3);
check({bad:d2},'MATCH_PREFIX_ADVANCED',1,d2);
check({mismatch:d2},'MATCH_PREFIX_ADVANCED',1,d2);
check({discovery:{complete:true,dates:{[d1]:true,[d3]:true}}},'MATCH_PREFIX_ADVANCED',1,d2);
for(const o of [{bad:d1},{mismatch:d1},{duplicate:true},{empty:true},{foreign:true},{manual:true}])
  check(o,'MATCH_PREFIX_FIRST_DATE_NOT_PROVEN',0);
for(const o of [{priceChanged:true},{divdataChanged:true},{etfChanged:true},{targetChanged:true}])
  check(o,'MATCH_PREFIX_SOURCE_OR_QUEUE_CHANGED',0);
for(const o of [{cursorChanged:true},{ledgerChanged:true}])
  check(o,'MATCH_PREFIX_PROOF_UNVERIFIED',0);
check({revisionChanged:true},'MATCH_PREFIX_PROOF_UNVERIFIED',0);
for(const o of [{formula:true},{shortFormulaRead:true}])check(o,'MATCH_PREFIX_FORMULA_OR_READ_GAP',0);
for(const o of [{missingTab:true}])check(o,'MATCH_PREFIX_SOURCE_SCOPE_UNVERIFIED',0);
for(const o of [{journal:'trade_snapshot_split_review_v1'},{journal:'trade_snapshot_split_review_permit_v1'},
  {lockLost:true},{raw:JSON.stringify({from:d1,untrusted:'x'})},
  {discovery:{complete:true,dates:{[d2]:true,[d3]:true}}}])
  check(o,'MATCH_PREFIX_ANCHOR_UNVERIFIED',0);
for(const o of [{writeError:true},{noReadback:true}])check(o,'MATCH_PREFIX_COMMIT_UNKNOWN',0);
check({slow:true},'MATCH_PREFIX_STOPPED',0);
check({disabled:true},'BLOCKED',0);
check({realId:true},'BLOCKED',0);
check({busy:true},'BUSY',0);
check({dirty:true},'LEDGER_WRITE_UNVERIFIED',0);
check({discovery:{complete:false}},'PENDING',0);
console.log('Snapshot matched-prefix GAS worker: '+checks+' isolated cases passed (no live calls or financial writes).');
