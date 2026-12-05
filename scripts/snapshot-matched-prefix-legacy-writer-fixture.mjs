// Evaluates the exact composed native path against in-memory Google service adapters.
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const d2='2026-11-26',d3='2026-11-27';
const dayshift=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+86400000*n).toISOString().slice(0,10);
const stringify=JSON.stringify;
function rig(code,{mode='',days=240,pilot=false}={}) {
  let events=[], props=new Map(), held=false, sequence=0, mutating=false, writes=0, loseCursor=false, loseReceiptRemoval=false, loseCursorReply=false, loseAdvanceReceipt=false, loseRegistryCompletion=false;
  const tabs=new Map();
  const secret={openById(){throw Error('No external workbook');},flush(){events.push(['flush']);},getActiveSpreadsheet(){throw Error('No active access');}};
  const c=vm.createContext({Logger:{log:()=>{}},SpreadsheetApp:secret,
    PropertiesService:{getScriptProperties:()=>({
      getProperty:k=>props.get(k)??null,setProperty(k,v){
        if(loseCursor&&k==='trade_snapshot_rebuild_pending_v1'||mode==='lostReceipt'&&k==='trade_snapshot_match_recheck_review_v1')return this;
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
    getId:()=>pilot?'VMDeploymentFixtureOwner12345':'!ISOLATED_MATCHED_PREFIX_FIXTURE!',getSheets:()=>[...tabs.values()],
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
    snapshots.push([d,id,name,2,avg,2*avg,px,d===d2&&i===0?-999:px*2,40,Number((2000/avg).toFixed(2)),'KRX','']);
  }
  const tail=snapshots.length-33, intended=snapshots.map(r=>r.slice());intended[tail][7]=240;
  make(config.SHEET_TRADES,ledger);make(config.SHEET_PH,prices);make(config.SHEET_CODES,master);make(SNAP,snapshots);
  for(const [n,w] of [[config.SHEET_HOLD,6],[c.FUND_NAV_SHEET,9],[c.FUND_UNITS_SHEET,6],[config.SHEET_ETF_DIVIDENDS,8],['환율이력',3]])make(n,[header(w)]);
  make(config.SHEET_SETTINGS,[['key','value'],['DIVDATA','{}']]);
  Object.assign(c,{_issue507GateInside_:true,getss:()=>book,today:()=> '2026-12-05'});
  props.set(c.TRADE_LEDGER_FINGERPRINT_KEY,c._tradeLedgerRowsFingerprint_(ledger.slice(1)));
  props.set(KEY,stringify({from:d2,updatedAt:'fixture'}));
  if(pilot){
    const t=Date.now();
    c.ScriptApp={EventType:{CLOCK:'CLOCK'},getProjectTriggers:()=>[{getHandlerFunction:()=> 'runPendingTradeSnapshotRebuild',
      getEventType:()=> 'CLOCK',getUniqueId:()=>event.triggerUid}]};
    props.set(c.SNAPSHOT_MATCH_PILOT_KEY_,stringify({mode:'SINGLE_DATE_EXISTING_CLOCK',startsAt:t-1000,expiresAt:t+120000,
      from:d2,workbookId:book.getId(),triggerId:event.triggerUid}));
  }
  let r;mutating=true; try{r=JSON.parse(stringify(c.runPendingTradeSnapshotRebuild(event)));}finally{mutating=false;}
  let original=book.getSheetByName(SNAP).snapshot();
  const status=()=>JSON.parse(props.get('snapshot_backup_last_status')??'null');
  return {r,status,events,held,original,intended,snapshots,book,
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
    runAgain:()=>JSON.parse(stringify(c.runPendingTradeSnapshotRebuild(event))),readCursor:()=>JSON.parse(props.get(KEY)).from};
}

export function verifySnapshotMatchedPrefixStorage(candidate){
  let checks=0;
  const writes=f=>f.events.filter(e=>e[0]==='targetWrite');
  const deleted=f=>f.events.filter(e=>e[0]==='deleteBackup');
  for(const mode of ['', 'copyDenied','copyDrift','externalAfterCopy','lostWriteReply','lostReceipt']){
    const f=rig(candidate,{mode});
    assert.equal(f.held,false);assert.equal(f.readCursor(),d2);assert.equal(deleted(f).length,0);
    if(!mode){
      assert.equal(f.r.reason,'MATCH_PREFIX_RECALC_RECHECK_REQUIRED');
      assert.equal(writes(f).length,1);assert(f.receipt());
      assert.equal(f.status().status,'AWAITING_RECHECK');
      assert.equal(stringify(f.original),stringify(f.intended),'Only the one wrong target cell is changed');
      assert.equal(stringify(f.book.getSheetByName(f.status().name).snapshot()),stringify(f.snapshots));
      assert.equal(f.runAgain().reason,'MATCH_PREFIX_ADVANCED');
      assert.equal(f.readCursor(),d3);assert.equal(f.status().status,'COMPLETED');
      assert.equal(f.receipt(),null);assert.equal(deleted(f).length,0,'Recheck does not delete the backup');
    }else{
      assert.equal(f.r.reason,'MATCH_PREFIX_RECALC_UNRESOLVED');assert.equal(writes(f).length,mode==='lostWriteReply'?2:0);
      if(mode!=='externalAfterCopy')assert.equal(stringify(f.original),stringify(f.snapshots));
      else assert.equal(f.original.at(-1)[7],-1234);
      if(mode==='lostWriteReply'){
        assert(f.receipt());assert.equal(f.status().status,'WRITE_FAILED');
        assert.equal(f.runAgain().reason,'MATCH_BACKUP_RECHECK_REQUIRED');
        assert.equal(writes(f).length,2,'No blind replay after a lost write reply');
      }
    }
    checks++;
  }
  const tampered=rig(candidate);
  tampered.book.getSheetByName(tampered.status().name).tamper();
  assert.equal(tampered.runAgain().reason,'MATCH_BACKUP_RECHECK_UNVERIFIED');
  assert.equal(tampered.readCursor(),d2);assert(tampered.receipt());
  assert.equal(tampered.status().status,'AWAITING_RECHECK');assert.equal(deleted(tampered).length,0);
  checks++;
  const lostCursor=rig(candidate);
  lostCursor.discardCursorWrite();
  assert.equal(lostCursor.runAgain().reason,'MATCH_PREFIX_COMMIT_UNKNOWN');
  assert.equal(lostCursor.readCursor(),d2);assert(lostCursor.receipt());
  assert.equal(lostCursor.status().status,'AWAITING_RECHECK');assert.equal(deleted(lostCursor).length,0);
  lostCursor.restoreMetadata();
  assert.equal(lostCursor.runAgain().reason,'MATCH_PREFIX_ADVANCED');
  assert.equal(lostCursor.readCursor(),d3);assert.equal(lostCursor.receipt(),null);
  assert.equal(writes(lostCursor).length,1);
  checks++;
  const lostRelease=rig(candidate);
  lostRelease.discardReceiptRemoval();
  assert.equal(lostRelease.runAgain().reason,'MATCH_PREFIX_ADVANCED_BACKUP_HELD');
  assert.equal(lostRelease.readCursor(),d3);assert(lostRelease.receipt());
  assert.equal(lostRelease.status().status,'AWAITING_RECHECK');
  assert.equal(lostRelease.runAgain().reason,'MATCH_PREFIX_ADVANCED_BACKUP_HELD');
  lostRelease.restoreMetadata();
  const resumed=lostRelease.runAgain();
  assert.equal(resumed.reason,'MATCH_BACKUP_RESUMED');
  assert.equal(resumed.processed,0);assert.equal(resumed.financeWrites,0);
  assert.equal(lostRelease.readCursor(),d3);assert.equal(lostRelease.receipt(),null);
  assert.equal(lostRelease.status().status,'COMPLETED');
  assert.equal(writes(lostRelease).length,1);assert.equal(deleted(lostRelease).length,0);
  checks++;
  const committed=rig(candidate);
  committed.loseNextCursorReply();
  assert.equal(committed.runAgain().reason,'MATCH_PREFIX_COMMIT_UNKNOWN');
  assert.equal(committed.readCursor(),d3);assert(committed.receipt());
  committed.restoreMetadata();
  assert.equal(committed.runAgain().reason,'MATCH_BACKUP_RESUMED');
  assert.equal(committed.receipt(),null);assert.equal(writes(committed).length,1);
  assert.equal(deleted(committed).length,0);
  checks++;
  const lostStage=rig(candidate);
  lostStage.discardAdvanceReceipt();
  assert.equal(lostStage.runAgain().reason,'MATCH_BACKUP_ADVANCE_UNVERIFIED');
  assert.equal(lostStage.readCursor(),d2);assert(!JSON.parse(lostStage.receipt()).after);
  lostStage.restoreMetadata();
  assert.equal(lostStage.runAgain().reason,'MATCH_PREFIX_ADVANCED');
  assert.equal(lostStage.readCursor(),d3);assert.equal(lostStage.receipt(),null);
  assert.equal(writes(lostStage).length,1);
  checks++;
  const replaced=rig(candidate);
  replaced.loseNextCursorReply();
  assert.equal(replaced.runAgain().reason,'MATCH_PREFIX_COMMIT_UNKNOWN');
  replaced.restoreMetadata();
  replaced.replaceCursorRaw(stringify({from:d3,updatedAt:'other operation'}));
  assert.equal(replaced.runAgain().reason,'MATCH_BACKUP_RECEIPT_UNVERIFIED');
  assert(replaced.receipt());assert.equal(writes(replaced).length,1);assert.equal(deleted(replaced).length,0);
  checks++;
  const archived=rig(candidate);
  archived.loseNextCursorReply();
  assert.equal(archived.runAgain().reason,'MATCH_PREFIX_COMMIT_UNKNOWN');
  archived.restoreMetadata();
  archived.book.getSheetByName(archived.status().name).tamper();
  assert.equal(archived.runAgain().reason,'MATCH_PREFIX_ADVANCED_BACKUP_HELD');
  assert(archived.receipt());assert.equal(archived.status().status,'AWAITING_RECHECK');
  assert.equal(writes(archived).length,1);assert.equal(deleted(archived).length,0);
  checks++;
  const registry=rig(candidate);
  registry.interruptRegistryCompletion();
  assert.equal(registry.runAgain().reason,'MATCH_PREFIX_ADVANCED');
  assert.equal(registry.readCursor(),d3);assert.equal(registry.receipt(),null);
  assert.equal(registry.status().status,'AWAITING_RECHECK');
  assert.notEqual(registry.runAgain().reason,'MATCH_BACKUP_RECEIPT_UNVERIFIED');
  assert.equal(writes(registry).length,1);assert.equal(deleted(registry).length,0);
  checks++;
  const progressing=rig(candidate);
  progressing.loseNextCursorReply();
  assert.equal(progressing.runAgain().reason,'MATCH_PREFIX_COMMIT_UNKNOWN');
  assert.equal(progressing.readCursor(),d3);
  progressing.restoreMetadata();
  assert.equal(progressing.runAgain().reason,'MATCH_BACKUP_RESUMED');
  progressing.addNextConfirmedDate();
  assert.equal(progressing.runAgain().reason,'MATCH_PREFIX_ADVANCED');
  assert.equal(progressing.readCursor(),dayshift(d3,1));
  assert.equal(progressing.receipt(),null);assert.equal(writes(progressing).length,1);
  checks++;
  return checks;
}

export function verifySnapshotMatchedPrefixReleaseStorage(candidate){
  const f=rig(candidate,{pilot:true});
  assert.equal(f.r.reason,'MATCH_PREFIX_RECALC_RECHECK_REQUIRED');
  assert.equal(f.r.phase,'MATCH_PILOT_TERMINAL');
  assert.equal(f.readCursor(),d2);assert.equal(f.status().status,'AWAITING_RECHECK');
  f.loseNextCursorReply();
  assert.equal(f.runAgain().reason,'MATCH_PREFIX_COMMIT_UNKNOWN');
  assert.equal(f.readCursor(),d3);assert(f.receipt());
  f.restoreMetadata();
  assert.equal(f.runAgain().reason,'MATCH_BACKUP_RESUMED');
  assert.equal(f.status().status,'COMPLETED');assert.equal(f.receipt(),null);
  assert.equal(f.runAgain().reason,'MATCH_PILOT_DATE_OUTSIDE_SCOPE');
  assert.equal(f.events.filter(e=>e[0]==='targetWrite').length,1);
  assert.equal(f.events.filter(e=>e[0]==='deleteBackup').length,0);
}
