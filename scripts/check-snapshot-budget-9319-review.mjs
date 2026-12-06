// Evaluates the exact composed native path against in-memory Google service adapters.
import vm from 'node:vm';
import fs from 'node:fs';
import test from 'node:test';
import {prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';
import {compose,blob,BASE} from './compose-snapshot-budget-review.mjs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const d2='2026-11-26',d3='2026-11-27';
const dayshift=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+86400000*n).toISOString().slice(0,10);
const stringify=JSON.stringify;
function rig(code,{mode='',days=240,pilot=false}={}) {
  let clock=0, calculations=0, proofs=0, datesWritten=0;
  const FakeDate=class extends Date{static now(){return 1796558540000+clock;}};
  let events=[], props=new Map(), held=false, sequence=0, mutating=false, writes=0, loseCursor=false, loseReceiptRemoval=false, loseCursorReply=false, loseAdvanceReceipt=false, loseRegistryCompletion=false;
  const tabs=new Map();
  const secret={openById(){throw Error('No external workbook');},flush(){events.push(['flush']);},getActiveSpreadsheet(){throw Error('No active access');}};
  const c=vm.createContext({Date:FakeDate,Logger:{log:(s)=>{events.push(["log",String(s)]);if(process.env.DEBUG)console.log(s);}},SpreadsheetApp:secret,
    PropertiesService:{getScriptProperties:()=>({
      getProperty:k=>props.get(k)??null,setProperty(k,v){
        if((loseCursor||mode==='lostCursor')&&k==='trade_snapshot_rebuild_pending_v1'||mode==='lostReceipt'&&k==='trade_snapshot_match_recheck_review_v1')return this;
        if(loseAdvanceReceipt&&k==='trade_snapshot_match_recheck_review_v1'&&JSON.parse(v).after)return this;
        if(loseRegistryCompletion&&k==='snapshot_backup_last_status'&&JSON.parse(v).status==='COMPLETED')throw Error('registry completion interrupted');
        props.set(k,v);
        if(loseCursorReply&&k==='trade_snapshot_rebuild_pending_v1')throw Error('cursor reply lost after commit');
        return this;
      },deleteProperty(k){if(loseReceiptRemoval&&k==='trade_snapshot_match_recheck_review_v1')return this;
        props.delete(k);return this;}
    })},
    LockService:{getScriptLock:()=>({
      tryLock(){if(held)return false;held=true;return true;},hasLock(){return held;},waitLock(){if(held)throw Error('lock collision');held=true;},releaseLock(){assert(held);held=false;}
    })},
    Utilities:{DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'UTF8'},computeDigest:(a,s)=>[...createHash(a).update(s).digest()],
      formatDate:(x,_tz,f)=>f==='yyyyMMdd_HHmmss'?'20261205_230000':x.toISOString().slice(0,10),
      getUuid:()=>String(++sequence).padStart(6,'0')+'-fixture'},
    UrlFetchApp:new Proxy({},{get(){throw Error('No network');}})});
  vm.runInContext(code,c);
  const config=c.CONFIG, SNAP=config.SHEET_SNAPSHOT, KEY=c.TRADE_SNAPSHOT_REBUILD_PENDING_KEY;
  const event=pilot?{triggerUid:'9230000000000000000'}:undefined;
  const book={
    getId:()=>mode==='liveIdentity'?'otherRealWorkbookId':pilot?'VMDeploymentFixtureOwner12345':'!ISOLATED_MATCHED_PREFIX_FIXTURE!',getSheets:()=>[...tabs.values()],
    getSheetByName:n=>tabs.get(n)||null,
    insertSheet(n){if(!n.startsWith(SNAP+'_백업_'))throw Error('Unexpected sheet create '+n);events.push(['createBackup',n]);return make(n,[],1000,26);},
    deleteSheet(sh){if(!sh.getName().startsWith(SNAP+'_백업_'))throw Error('Unexpected deletion');events.push(['deleteBackup',sh.getName(),sh.snapshot()]);tabs.delete(sh.getName());}
  };
  function make(n,data,gr=Math.max(1000,data.length),gc=12){
    let rows=data.map(r=>r.slice()),form=data.map(r=>r.map(()=>'')); let id=tabs.size+1;
    const rect=(s,top,left,h,w)=>Array.from({length:h},(_,i)=>Array.from({length:w},(_,j)=>s[top+i]?.[left+j]??''));
    function paste(s,top,left,h,w,v){for(let i=0;i<h;i++){s[top+i]??=[];for(let j=0;j<w;j++)s[top+i][left+j]=v[i][j];}}
    const sheet={
      getName:()=>n,getSheetId:()=>id,getParent:()=>book,getLastRow:()=>rows.length,getLastColumn:()=>Math.max(0,...rows.map(r=>r.length)),
      getMaxRows:()=>gr,getMaxColumns:()=>gc,deleteColumns(i,n){gc-=n;},deleteRows(i,n){gr-=n;},insertRowsAfter(i,n){gr+=n;},
      snapshot:()=>structuredClone(rows), fixtureAppend(extra){rows.push(...extra);}, tamper(){rows[1][7]=-987;}, getDataRange(){return this.getRange(1,1,this.getLastRow(),this.getLastColumn());},
      getRange(top,left,h=1,w=1){
        assert(top>=1&&left>=1&&h>=1&&w>=1);
        const range={
          getValues(){events.push(['values',n,h*w]);return rect(rows,top-1,left-1,h,w);},
          getFormulas(){events.push(['formulas',n,h*w]);return rect(form,top-1,left-1,h,w);},
          setNumberFormat(){return this;},setBackground(){return this;},setFontColor(){return this;},setFontWeight(){return this;},
          absorb(vals,forms,corrupt){
            paste(rows,top-1,left-1,h,w,vals);paste(form,top-1,left-1,h,w,forms);
            if(corrupt)rows[top][7]=-7777;
          },
          copyTo(to){
            events.push(['copy',n,h*w]);
            if(mode==='copyDenied')throw Error('synthetic copy rejected');
            to.absorb(rect(rows,top-1,left-1,h,w),rect(form,top-1,left-1,h,w),mode==='copyDrift');
            if(mode==='afterBackupBudget')clock+=230000;
            if(mode==='priceChangedAfterCopy')book.getSheetByName(config.SHEET_PH).fixtureAppend([[d2,'100001','Synthetic0',121,'','KRX']]);
            if(mode==='externalAfterCopy'){
              rows[rows.length-1][7]=-1234;events.push(['externalMutation']);
            }
          },
          setValues(v){
            assert.equal(v.length,h);
            if(n!==SNAP&&!n.startsWith(SNAP+'_백업_'))throw Error('Unexpected non-Snapshot write: '+n);
            if(n===SNAP){assert(held&&mutating);writes++;events.push(['targetWrite',n,h*w,mode]);}
            paste(rows,top-1,left-1,h,w,v);paste(form,top-1,left-1,h,w,v.map(r=>r.map(x=>typeof x==='string'&&x.startsWith('=')?x:'')));
            if(n===SNAP&&mode==='lostWriteReply'&&writes===1)throw Error('synthetic post-write lost reply');
            return this;
          }
        };return range;
      }
    };
    tabs.set(n,sheet);return sheet;
  }
  const header=w=>Array(w).fill('header'), prices=[header(6)], snapshots=[header(12)], ledger=[header(11)], master=[header(6)];
  for(let i=0;i<33;i++){
    let id=String(100001+i),name='Synthetic'+i;master.push([id,name,'주식','','KRW','KRX']);
    ledger.push([dayshift(d2,-days),'buy','SyntheticAccount',name,id,2,100+i,'주식',0,0,'']);
  }
  for(let k=1;k<=305;k++){
    let i=(k-1)%33;ledger.push([dayshift(d2,-days+1+Math.floor((k-1)/33)),'buy','SyntheticAccount','Synthetic'+i,String(100001+i),0,100+i,'주식',0,0,'']);
  }
  for(let off=1-days;off<=0;off++)for(let i=0;i<33;i++){
    let d=dayshift(d2,off), id=String(100001+i),name='Synthetic'+i,px=120+i,avg=100+i;
    prices.push([d,id,name,px,'','KRX']);
    snapshots.push([d,id,name,2,avg,2*avg,px,mode!=='match'&&mode!=='duplicateDuringProof'&&d===d2&&i===0?-999:px*2,40,Number((2000/avg).toFixed(2)),'KRX','']);
  }
  const tail=snapshots.length-33, intended=snapshots.map(r=>r.slice());intended[tail][7]=240;
  make(config.SHEET_TRADES,ledger);make(config.SHEET_PH,prices);make(config.SHEET_CODES,master);make(SNAP,snapshots);
  for(const [n,w] of [[config.SHEET_HOLD,6],[c.FUND_NAV_SHEET,9],[c.FUND_UNITS_SHEET,6],[config.SHEET_ETF_DIVIDENDS,8],['환율이력',3]])make(n,[header(w)]);
  make(config.SHEET_SETTINGS,[['key','value'],['DIVDATA','{}']]);
  Object.assign(c,{_issue507GateInside_:true,getss:()=>book,today:()=> '2026-12-05'});
  props.set(c.TRADE_LEDGER_FINGERPRINT_KEY,c._tradeLedgerContentFingerprint_(book));
  props.set(KEY,stringify({from:d2,updatedAt:'fixture'}));
  if(pilot){
    const t=Date.now();
    c.ScriptApp={EventType:{CLOCK:'CLOCK'},getProjectTriggers:()=>[{getHandlerFunction:()=> 'runPendingTradeSnapshotRebuild',
      getEventType:()=> 'CLOCK',getUniqueId:()=>event.triggerUid}]};
    props.set(c.SNAPSHOT_MATCH_PILOT_KEY_,stringify({mode:'SINGLE_DATE_EXISTING_CLOCK',startsAt:t-1000,expiresAt:t+120000,
      from:d2,workbookId:book.getId(),triggerId:event.triggerUid}));
  }
  const calc=c._buildSnapshotRowsFromTradeAndPriceHistory;
  c._buildSnapshotRowsFromTradeAndPriceHistory=(...args)=>{calculations++;return calc(...args);};
  const read=c._buildSnapshotRangeReadContext;
  c._buildSnapshotRangeReadContext=(...args)=>{
    proofs++;
    if(mode==='duplicateDuringProof'&&proofs===2)book.getSheetByName(SNAP).fixtureAppend([snapshots.at(-1)]);
    if(mode==='preBudget'&&proofs===1)clock+=205000;
    if(mode==='preWriteBudget'&&proofs===2)clock+=270000;
    return read(...args);
  };
  const writer=c._writeSnapshotDateScoped_;
  c._writeSnapshotDateScoped_=(...args)=>{
    const r=writer(...args); datesWritten++;
    if(mode==='afterWriteBudget')clock+=310000;
    return r;
  };
  if(mode==='deferredBudget'){props.delete(KEY);c._deferTradeSnapshotDate_(d2);clock=0;
    c._buildSnapshotRangeReadContext=(...args)=>{clock+=205000;return read(...args);};}
  let r;mutating=true; try{r=JSON.parse(stringify(c.runPendingTradeSnapshotRebuild(event)));}finally{mutating=false;}
  let original=book.getSheetByName(SNAP).snapshot();
  const status=()=>JSON.parse(props.get('snapshot_backup_last_status')??'null');
  return {r,status,events,held,original,intended,snapshots,book,calculations,proofs,datesWritten,
    getRawCursor:()=>props.get(KEY)||null, getDeferred:()=>c._readTradeSnapshotDeferredState_(),
    receipt:()=>props.get('trade_snapshot_match_recheck_review_v1')??null,
    discardCursorWrite(){loseCursor=true;}, discardReceiptRemoval(){loseReceiptRemoval=true;},
    loseNextCursorReply(){loseCursorReply=true;}, discardAdvanceReceipt(){loseAdvanceReceipt=true;},
    interruptRegistryCompletion(){loseRegistryCompletion=true;},
    restoreMetadata(){loseCursor=loseReceiptRemoval=loseCursorReply=loseAdvanceReceipt=loseRegistryCompletion=false;},
    replaceCursorRaw(raw){props.set(KEY,raw);},
    addNextConfirmedDate(){
      const next=rows=>rows.slice(-33).map((row)=>[d3,...row.slice(1)]);
      book.getSheetByName(SNAP).fixtureAppend(next(intended));
      book.getSheetByName(config.SHEET_PH).fixtureAppend(next(prices));
    },
    runAgain:()=>{clock=0;mutating=true;try{return JSON.parse(stringify(c.runPendingTradeSnapshotRebuild(event)));}finally{mutating=false;}},readCursor:()=>JSON.parse(props.get(KEY)).from};
}

const base=process.env.GAS_9319_BASE ? fs.readFileSync(process.env.GAS_9319_BASE,'utf8') : prepareCloseQueueRelease().candidate;
const candidate=compose(base);
const events=(r,kind)=>r.events.filter(e=>e[0]===kind);
const onlyDate=(r)=>r.original.slice(-33).map(row=>row[0]);
test('review refuses a changed baseline and compiles exact candidate',()=>{
  assert.equal(blob(base),BASE);
  assert.equal(blob(candidate),'6b2375c21a0770118ce883bb9b82dc0789276fbf');
  assert.throws(()=>compose(base+'\n'),/exact approved/);
  new vm.Script(candidate);
});
test('verified identical date skips writer, backup and duplicate calculation',()=>{
  const r=rig(candidate,{mode:'match',days:30});
  assert.equal(r.r.status,'COMPLETED');
  assert.equal(r.calculations,1);
  assert.equal(events(r,'targetWrite').length,0);
  assert.equal(events(r,'createBackup').length,0);
});
test('mismatch reads twice, calculates only pre/post, writes only the date, preserves backup',()=>{
  const r=rig(candidate,{days:30});
  assert.equal(r.r.status,'COMPLETED');
  assert.equal(r.calculations,2);
  assert.equal(r.datesWritten,1);
  assert.equal(events(r,'createBackup').length,1);
  assert.equal(events(r,'deleteBackup').length,0);
  assert.deepEqual(r.original,r.intended);
  assert(onlyDate(r).every(d=>d===d2));
});
for(const mode of ['preBudget','afterBackupBudget','preWriteBudget','priceChangedAfterCopy','externalAfterCopy','duplicateDuringProof','copyDrift']){
  test(mode+' never writes and leaves exact pending cursor',()=>{
    const r=rig(candidate,{mode,days:30});
    assert.equal(r.r.status,'PENDING');
    assert.equal(r.readCursor(),d2);
    assert.equal(events(r,'targetWrite').length,0);
    assert.equal(events(r,'deleteBackup').length,0);
    if(mode==='preBudget'||mode==='duplicateDuringProof')assert.equal(events(r,'createBackup').length,0);
    else assert.equal(events(r,'createBackup').length,1);
  });
}
test('late after write retains pending; restart verifies without rewriting',()=>{
  const r=rig(candidate,{mode:'afterWriteBudget',days:30});
  assert.equal(r.r.status,'PENDING'); assert.equal(r.readCursor(),d2);
  assert.equal(r.datesWritten,1);assert.deepEqual(r.original,r.intended);
  assert.equal(r.runAgain().status,'COMPLETED');
  assert.equal(events(r,'targetWrite').length,1);
  assert.equal(events(r,'deleteBackup').length,0);
});
test('deferred work still retains date and retry pointer when time is insufficient',()=>{
  const r=rig(candidate,{mode:'deferredBudget',days:30});
  assert.equal(r.r.status,'PENDING');
  assert.deepEqual(Array.from(r.getDeferred().dates),[d2]);
  assert.equal(r.getDeferred().cursor,'');
  assert.equal(events(r,'createBackup').length,0);
});

test('review artifact cannot run the worker for a real workbook identity',()=>{
  const r=rig(candidate,{mode:'liveIdentity',days:10});
  assert.equal(r.r.status,'REVIEW_ONLY');
  assert.equal(r.calculations,0); assert.equal(events(r,'targetWrite').length,0);
  assert.equal(r.readCursor(),d2);
});

test('missing cursor receipt never clears the queue or the backup',()=>{
  const r=rig(candidate,{mode:'lostCursor',days:30});
  assert.equal(r.r.status,'PENDING'); assert.equal(r.readCursor(),d2);
  assert.deepEqual(r.original,r.intended); assert.equal(r.datesWritten,1);
  assert.equal(events(r,'deleteBackup').length,0);
});
test('representative 7,920-price-row fixture still skips revaluation on exact match',()=>{
  const r=rig(candidate,{mode:'match',days:240});
  assert.equal(r.r.status,'COMPLETED'); assert.equal(r.calculations,1);
  assert.equal(r.datesWritten,0); assert.equal(events(r,'createBackup').length,0);
});
