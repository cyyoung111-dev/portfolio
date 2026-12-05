// Offline review composer only; deliberately excluded from release selection.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {gitBlob} from './prepare-gas9319-close-queue-release.mjs';
import {prepareTradeSnapshotRelease,CANDIDATE_BLOB} from './prepare-gas9320-trade-snapshot-release.mjs';

const nativeAdapter=String.raw`
// Review callable only inside the isolated harness. No trigger, HTTP action,
// menu, release composer or runtime entry point is connected to this function.
function _snapshotSplitGasAdapterReview_(ss) {
  var ckKey='trade_snapshot_split_review_v1', permitKey='trade_snapshot_split_review_permit_v1';
  var begun=Date.now(), activeProof=null, preparationRead=null, stagedWrite=null;
  if(typeof _issue507GateInside_==='undefined'||_issue507GateInside_!==true)
    return {status:'PENDING',reason:'ADMITTED_MAINTENANCE_CONTEXT_REQUIRED',advanced:false};
  var props=PropertiesService.getScriptProperties();
  var fail=function(){throw new Error('SNAPSHOT_SPLIT_ADAPTER_UNVERIFIED');};
  var js=function(x){return JSON.stringify(x);};
  var hh=function(x){
    return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,js(x),Utilities.Charset.UTF_8)
      .map(function(b){return ('0'+((b+256)%256).toString(16)).slice(-2);}).join('');
  };
  var parse=function(key){var s=props.getProperty(key);return s===null?null:JSON.parse(s);};
  var stableRead=function(date,withSnapshot){
    var names=[CONFIG.SHEET_TRADES,CONFIG.SHEET_HOLD,CONFIG.SHEET_PH,CONFIG.SHEET_CODES,
      FUND_NAV_SHEET,FUND_UNITS_SHEET,'환율이력'];
    if(new Set(names).size!==names.length || names.indexOf(CONFIG.SHEET_SNAPSHOT)!==-1)fail();
    var before=_peekSnapshotIntegritySourceRevisionReadonly_();
    var ctx=_buildSnapshotRangeReadContext(ss,{historyOnly:!withSnapshot});
    var named=names.map(function(n){if(!Array.isArray(ctx.valuesByName[n]))fail(); return [n,ctx.valuesByName[n]];});
    if(_peekSnapshotIntegritySourceRevisionReadonly_()!==before)fail();
    // Each read includes raw source values; no revision counter alone can
    // authorize use of an old computation. Snapshot values are fenced separately.
    return {date:date,scope:'ONE_DATE',ctx:ctx,revision:before,
      ledgerHash:hh(named[0]),sourceHash:hh(named.slice(1)),readVerified:true};
  };
  function rowsDigest(rows,date){
    if(!Array.isArray(rows)||!rows.length||rows.length>120)fail();
    var seen={},pairs=rows.map(function(r){
      var code=_snapshotIntegrityKey(r);
      if(!Array.isArray(r)||r.length!==12||_normalizeDate(r[0])!==date||
         !code||seen[code]||!r[10]||/MANUAL|ESTIMAT|CARRY|TEMP/i.test(String(r[10])))fail();
      seen[code]=true;
      return [code,r.map(function(v,i){return i===0?_normalizeDate(v):v;})];
    }).sort(function(a,b){return a[0].localeCompare(b[0]);});
    return hh(pairs);
  }
  function checkFixedKeysAndCells(prior,desired,date){
    var map=new Map(prior.map(function(r){return [_snapshotIntegrityKey(r),r];}));
    if(prior.length!==desired.length || map.size!==prior.length)fail();
    var fixed=[0,1,2,6,10,11], amounts=[3,4,5,7,8,9];
    desired.forEach(function(r){
      var old=map.get(_snapshotIntegrityKey(r));
      if(!old||fixed.some(function(i){return i===0?_normalizeDate(old[i])!==date:old[i]!==r[i];})||
         amounts.some(function(i){return typeof r[i]!=='number'||!Number.isFinite(r[i]);}))fail();
    });
  }
  function officialProof(proof,date){
    if(!proof||['VALID','MISMATCH','PARTIAL'].indexOf(proof.status)===-1||
       ['duplicateKeys','conflictKeys','sourceDataErrors','missingCodes','unexpectedCodes','foreignFxStates']
       .some(function(k){return !Array.isArray(proof[k])||proof[k].length!==0;})||
       !Array.isArray(proof.priceIntegrity)||!Array.isArray(proof.fundNavStates))fail();
    var confirmed=proof.expectedRows.every(function(row){
      var code=_snapshotIntegrityKey(row), source=String(row[10]);
      if(/^F[0-9]{5}$/.test(code)){
        var f=proof.fundNavStates.filter(function(x){return x.code===code;});
        return source==='FUND_NAV'&&f.length===1&&f[0].temporary===false&&
          f[0].source==='FUND_NAV'&&f[0].sourceDate===date&&f[0].valueDate===date;
      }
      var p=proof.priceIntegrity.filter(function(x){return x.code===code;});
      return /^(KRX|KRX_OTP|KRX_CONFIRMED_CLOSE|NH_REGULAR_CLOSE)$/.test(source)&&
        p.length===1&&p[0].status==='VALID'&&p[0].date===date&&p[0].sourceDate===date&&
        p[0].currency==='KRW'&&p[0].source===source&&Number(p[0].storedPrice)>0;
    });
    if(!confirmed)fail();
    return {officialSourcesVerified:true,protectedRowsClear:true,noDuplicateKeys:true,noSourceErrors:true};
  }
  function locked(l){if(!l.native.hasLock()||_tradeLedgerWriteUnverified_())fail();}
  function composite(l,date,proof){
    locked(l);
    var live=stableRead(date,false), sheet=ss.getSheetByName(CONFIG.SHEET_SNAPSHOT);
    if(!sheet||sheet.getLastColumn()!==12)fail();
    var stored=_snapshotDateValues_(sheet,date).filter(function(row){return _normalizeDate(row[0])===date;});
    if(_peekSnapshotIntegritySourceRevisionReadonly_()!==live.revision)fail();
    return Object.assign(live,{snapshotHash:rowsDigest(stored,date),expectedHash:proof.expectedHash,stored:stored});
  }
  function verifyTargetFormulas(date){
    var sheet=ss.getSheetByName(CONFIG.SHEET_SNAPSHOT);
    if(!sheet||sheet.getLastRow()<2||sheet.getLastColumn()!==12)fail();
    var dates=sheet.getRange(2,1,sheet.getLastRow()-1,1).getValues();
    var slots=[];dates.forEach(function(r,i){if(_normalizeDate(r[0])===date)slots.push(i+2);});
    if(!slots.length||slots.length>120)fail();
    for(var pos=0;pos<slots.length;){
      var start=slots[pos],end=pos;
      while(end+1<slots.length&&slots[end+1]===slots[end]+1)end++;
      var forms=sheet.getRange(start,1,end-pos+1,12).getFormulas();
      if(forms.some(function(row){return row.some(Boolean);}))fail();
      pos=end+1;
    }
  }
  var io={
    withExclusive:function(fn){
      var native=LockService.getScriptLock();
      if(!native.tryLock(1000))return {status:'PENDING',reason:'LOCK_BUSY',advanced:false};
      try{return fn({verified:native.hasLock(),native:native});}finally{native.releaseLock();}
    },
    readFrontier:function(l){
      locked(l);var c=_readPendingTradeSnapshotRebuild();
      return {verified:!!c&&typeof c.from==='string'&&c.from<today(),date:c&&c.from,ledgerWriteUnverified:false};
    },
    readCheckpoint:function(l){locked(l);return parse(ckKey);},
    inspectDate:function(l,date){
      locked(l);var read=stableRead(date,true);
      var p=diagnoseSnapshotIntegrity(read.ctx.ss,date);
      var physical=read.ctx.valuesByName[CONFIG.SHEET_SNAPSHOT].slice(1).filter(function(row){return _normalizeDate(row[0])===date;});
      if(physical.length!==p.storedRowCount)fail();
      var preimageHash=rowsDigest(physical,date),expectedHash=rowsDigest(p.expectedRows,date);
      checkFixedKeysAndCells(physical,p.expectedRows,date);
      activeProof=Object.assign(read,officialProof(p,date),{preimageHash:preimageHash,expectedHash:expectedHash});
      return activeProof;
    },
    readFence:function(l,date){
      var state=parse(ckKey)||activeProof;if(!state)fail();
      var fence=composite(l,date,state);
      // For a PREPARED checkpoint this read can feed the same invocation's
      // index. Do not carry it to another lock, date, or verification phase.
      if(state.phase==='PREPARED')preparationRead={lock:l,state:js(state),fence:fence};
      return fence;
    },
    saveCheckpointCas:function(l,previous,next){
      locked(l);
      if(js(parse(ckKey))!==js(previous))return false;
      if(next===null)props.deleteProperty(ckKey);
      else props.setProperty(ckKey,js(next));
      return js(parse(ckKey))===js(next);
    },
    prepareWrite:function(l,date,state){
      locked(l);
      var prepared=preparationRead;
      preparationRead=null;
      if(!prepared||prepared.lock!==l||prepared.state!==js(state)||
         prepared.fence.date!==date||_peekSnapshotIntegritySourceRevisionReadonly_()!==prepared.fence.revision)fail();
      var fence=prepared.fence;
      if(fence.snapshotHash!==state.preimageHash||fence.sourceHash!==state.sourceHash||fence.ledgerHash!==state.ledgerHash)fail();
      // Short route for write phase: no full single-day diagnostic and no
      // caching raw rows between invocations. Exact legacy planned digest
      // must match the independently built indexed row payload.
      var idx=_buildSnapshotRangeIndexes(fence.ctx,[date]);
      var desired=_buildIndexedSnapshotRows(idx,date);
      if(rowsDigest(desired,date)!==state.expectedHash)fail();
      checkFixedKeysAndCells(fence.stored,desired,date);
      verifyTargetFormulas(date);
      return Object.assign(fence,{desired:desired,officialSourcesVerified:true,protectedRowsClear:true,noDuplicateKeys:true,noSourceErrors:true});
    },
    stageWriteBeforeSend:function(l,date,state,plan){
      locked(l);
      var gate=_issue507AssertDrain_(), permit=parse(permitKey);
      var intent=hh([ss.getId(),date,state.ledgerHash,state.sourceHash,state.preimageHash,state.expectedHash]);
      if(!gate||gate.proof!=='ADMISSION_BARRIER_AND_COMPLETION_RECEIPTS'||gate.activeCount!==0||
         !permit||permit.workbookId!==ss.getId()||permit.intent!==intent||permit.ownerEditingPaused!==true||
         !(permit.expiresAt>Date.now()+120000)||permit.expiresAt>Date.now()+900000||
         js(parse(ckKey))!==js(state)||_readPendingTradeSnapshotRebuild()?.from!==date)fail();
      var tab=ss.getSheetByName(CONFIG.SHEET_SNAPSHOT);
      if(!tab||tab.getLastColumn()!==12)fail();
      if(tab.getLastRow()>20001)return {ready:false,reason:'SNAPSHOT_BACKUP_ROW_LIMIT'};
      // Independently read authoritative values on both sides of the backup.
      var current=composite(l,date,state);
      if(current.ledgerHash!==state.ledgerHash||current.sourceHash!==state.sourceHash||
         current.snapshotHash!==state.preimageHash||rowsDigest(plan.desired,date)!==state.expectedHash)fail();
      if(Date.now()-begun>=210000)return {ready:false,reason:'WRITE_PRE_BACKUP_WINDOW_EXPIRED'};
      verifyTargetFormulas(date);
      if(Date.now()-begun>=210000)return {ready:false,reason:'WRITE_PRE_BACKUP_WINDOW_EXPIRED'};
      if(tab.getLastRow()>20001)return {ready:false,reason:'SNAPSHOT_BACKUP_ROW_LIMIT'};
      var backup=_backupSnapshotBeforeWrite(ss,tab,true);
      if(!backup||!backup.name||!backup.signature||backup.signature!==backup.sourceSignature||
         backup.copySignatureDrift!==false||!ss.getSheetByName(backup.name)||
         _sheetContentSignature(ss.getSheetByName(backup.name))!==backup.signature)fail();
      if(Date.now()-begun>=235000)return {ready:false,reason:'WRITE_POST_BACKUP_WINDOW_EXPIRED'};
      var afterBackup=composite(l,date,state);
      if(afterBackup.ledgerHash!==state.ledgerHash||afterBackup.sourceHash!==state.sourceHash||
         afterBackup.snapshotHash!==state.preimageHash)fail();
      if(Date.now()-begun>=235000)return {ready:false,reason:'WRITE_POST_BACKUP_WINDOW_EXPIRED'};
      verifyTargetFormulas(date);
      var rowCount=tab.getLastRow();
      if(rowCount>20001)return {ready:false,reason:'SNAPSHOT_BACKUP_ROW_LIMIT'};
      var existing=tab.getRange(2,1,rowCount-1,12).getValues();
      var sameDate=existing.filter(function(row){return _normalizeDate(row[0])===date;});
      gate=_issue507AssertDrain_();
      if(rowsDigest(sameDate,date)!==state.preimageHash||
         !gate||gate.proof!=='ADMISSION_BARRIER_AND_COMPLETION_RECEIPTS'||gate.activeCount!==0||
         js(parse(ckKey))!==js(state)||_readPendingTradeSnapshotRebuild()?.from!==date||
         js(parse(permitKey))!==js(permit)||permit.expiresAt<=Date.now()+95000)fail();
      if(Date.now()-begun>=235000)return {ready:false,reason:'WRITE_POST_BACKUP_WINDOW_EXPIRED'};
      // Consume the capability only after complete staging. If the following
      // journal cannot be confirmed, no write is sent and a new permit is needed.
      props.deleteProperty(permitKey);
      if(props.getProperty(permitKey)!==null)fail();
      var receipt={ready:true,sendBefore:Math.min(begun+235000,permit.expiresAt-95000)};
      stagedWrite={receipt:receipt,lock:l,date:date,applying:js(Object.assign({},state,{phase:'APPLYING'})),
        tab:tab,existing:existing,desired:plan.desired};
      return receipt;
    },
    sendStagedWriteCas:function(l,date,state,receipt){
      var ready=stagedWrite;
      stagedWrite=null;
      if(!ready||ready.receipt!==receipt||ready.lock!==l||ready.date!==date||ready.applying!==js(state))fail();
      // Immediately enter the native date-scoped writer. A lost reply retains
      // APPLYING; only independent readback may advance, never replay a write.
      _writeSnapshotDateScoped_(ss,ready.tab,date,ready.existing,ready.desired,12);
      _touchSnapshotIntegritySourceRevision({date:date});
    },
    readbackIndependent:function(l,date){
      var proof=io.inspectDate(l,date);
      return Object.assign(proof,{snapshotHash:proof.preimageHash});
    },
    advanceCas:function(l,state,date,following,receipt){
      locked(l);
      var frontier=_readPendingTradeSnapshotRebuild();
      if(!frontier||frontier.from!==date||js(parse(ckKey))!==js(state)||
         receipt.snapshotHash!==state.expectedHash||receipt.ledgerHash!==state.ledgerHash||
         receipt.sourceHash!==state.sourceHash)return false;
      // Retain a visible journal if interrupted; never clear the remaining
      // queue or infer completion. Unknown journals need operator review.
      var marker=Object.assign({},state,{phase:'CURSOR_COMMIT',following:following});
      if(!io.saveCheckpointCas(l,state,marker))return false;
      props.setProperty(TRADE_SNAPSHOT_REBUILD_PENDING_KEY,js({from:following,updatedAt:new Date().toISOString()}));
      if(_readPendingTradeSnapshotRebuild()?.from!==following)return false;
      return io.saveCheckpointCas(l,marker,null);
    }
  };
  return _reviewSnapshotSplitStepNative_({io:io,startedAt:begun});
}
`;
const splitBlob='4a0bcbcc9a922fa53df9fa86b7eaa6b8adb9504f';
export function prepareSnapshotSplitGasAdapterReview({
 baseline=prepareTradeSnapshotRelease().candidate,
 coordinator=readFileSync(new URL('./review-snapshot-rebuild-split-step.mjs',import.meta.url),'utf8'),
}={}){
 assert.equal(gitBlob(baseline),CANDIDATE_BLOB,'exact 9.320 source required');
 assert.equal(gitBlob(coordinator),splitBlob,'exact #1548 coordinator required');
 for(const name of ['_issue507AssertDrain_','_backupSnapshotBeforeWrite','_writeSnapshotDateScoped_',
  '_buildSnapshotRangeReadContext','_buildSnapshotRangeIndexes','_buildIndexedSnapshotRows','diagnoseSnapshotIntegrity']){
   assert.match(baseline,new RegExp('^function '+name+'\\(','m'));
 }
 const synchronous=coordinator.replace('export async function reviewSplitSnapshotStep','function _reviewSnapshotSplitStepNative_')
   .replace(/\basync (?=lock=>)|\bawait /g,'');
 const fragment='var _reviewSnapshotSplitStepNative_ = (function(){\n'+synchronous+'\nreturn _reviewSnapshotSplitStepNative_;\n})();\n'+nativeAdapter;
 const candidate=baseline+'\n'+fragment;
 new vm.Script(candidate,{filename:'snapshot-split-gas-adapter-review.gs'});
 return {candidate,fragment,manifest:{sourceOnly:true,mounted:false,deploymentAuthorized:false,
   liveCalls:0,baseBlob:CANDIDATE_BLOB,candidateBlob:gitBlob(candidate),scope:'EXISTING_ONE_DATE_ONLY'}};
}
