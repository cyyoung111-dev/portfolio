// Offline only. Not a deployment input. The standard generated source has its
// branch disabled. The enabled source exists only in the fixture process.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {gitBlob} from './prepare-gas9319-close-queue-release.mjs';
import {prepareSnapshotSplitScheduledCandidate} from './prepare-snapshot-split-scheduled-candidate.mjs';

const BASE='decc1b6cb2a03b37f029b2c2160caaad0089997a';
const hook='    var ordered = Object.keys(dates).sort(), batch = ordered.slice(0,2);';
const native=String.raw`
// Review-only guard exists only in the fixture-composed GAS source. A single
// durable receipt prevents blind replays when a write/reply was interrupted.
var _snapshotMatchBackupScope_=null;
var SNAPSHOT_MATCH_RECEIPT_='trade_snapshot_match_recheck_review_v1';
function _snapshotMatchProtectedBackupBeforeWrite_(ss, source, record, date) {
  var active=_snapshotMatchBackupScope_;
  if(!active)return;
  var props=PropertiesService.getScriptProperties();
  var lock=LockService.getScriptLock();
  var validHash=function(x){return typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);};
  if(!lock.hasLock()||active.date!==date||active.ss!==ss||!record||
     record.source!==CONFIG.SHEET_SNAPSHOT||record.systemGenerated!==true||
     !record.operationId||record.operationId!==_snapshotBackupOperationId||
     !validHash(record.signature)||record.signature!==record.sourceSignature||record.copySignatureDrift!==false||
     props.getProperty(SNAPSHOT_MATCH_RECEIPT_)!==null||Date.now()>=active.deadline)
    throw Error('MATCH_BACKUP_PREIMAGE_UNVERIFIED');
  var copy=ss.getSheetByName(record.name);
  if(!copy||_sheetContentSignature(copy)!==record.signature||_sheetContentSignature(source)!==record.sourceSignature||
     props.getProperty(SNAPSHOT_MATCH_RECEIPT_)!==null||Date.now()>=active.deadline||
     !active.fence())
    throw Error('MATCH_BACKUP_PREIMAGE_UNVERIFIED');
  var receipt=JSON.stringify({date:date,name:record.name,signature:record.signature,operationId:record.operationId});
  // Persist before the first Snapshot cell write, not after it.
  props.setProperty(SNAPSHOT_MATCH_RECEIPT_,receipt);
  if(props.getProperty(SNAPSHOT_MATCH_RECEIPT_)!==receipt)throw Error('MATCH_BACKUP_RECEIPT_UNVERIFIED');
  active.receipt=receipt;
}
function _snapshotMatchSettleProtectedBackup_(ss, operationId, succeeded, message) {
  var active=_snapshotMatchBackupScope_;
  if(!active)return null;
  if(active.ss!==ss)return [];
  _readSystemBackupRegistry().filter(function(r){
    return r.source===CONFIG.SHEET_SNAPSHOT&&r.operationId===operationId&&r.systemGenerated===true;
  }).forEach(function(r){
    _markSnapshotBackupStatus(r,succeeded?'AWAITING_RECHECK':'WRITE_FAILED',message);
  });
  return []; // periodic cleanup skips non-COMPLETED; no direct delete
}
function _snapshotMatchRealDate_(d) {
  if(typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d))return false;
  var ms=Date.parse(d+'T00:00:00Z');
  return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===d;
}
function _snapshotMatchCursorRecord_(raw) {
  var r=JSON.parse(raw||'null');
  return r&&!Array.isArray(r)&&['from','from,updatedAt'].includes(Object.keys(r).sort().join(','))&&
    _snapshotMatchRealDate_(r.from)&&(!('updatedAt' in r)||typeof r.updatedAt==='string')?r:null;
}
function _snapshotMatchReadBackupReceipt_(raw) {
  if(typeof raw!=='string'||raw.length>1200)throw Error('receipt shape');
  var r=JSON.parse(raw), shape=r&&Object.keys(r).sort().join(',');
  if(!['date,name,operationId,signature','after,before,date,name,operationId,signature'].includes(shape)||
     !_snapshotMatchRealDate_(r.date)||typeof r.name!=='string'||r.name.indexOf(CONFIG.SHEET_SNAPSHOT+'_백업_')!==0||
     !/^[a-f0-9]{64}$/.test(r.signature||'')||typeof r.operationId!=='string'||
     r.operationId.indexOf('rebuildDailySnapshots|'+r.date+'|'+r.date+'|')!==0)throw Error('receipt identity');
  if(shape.indexOf('after,')===0){
    if(typeof r.before!=='string'||typeof r.after!=='string')throw Error('receipt cursor shape');
    var before=_snapshotMatchCursorRecord_(r.before), after=_snapshotMatchCursorRecord_(r.after);
    if(!before||!after||before.from!==r.date||typeof after.updatedAt!=='string'||
       !Number.isFinite(Date.parse(after.updatedAt))||
       ![_dateOffset(r.date,1),_dateOffset(r.date,2)].includes(after.from))throw Error('receipt cursor scope');
  }
  return r;
}
function _snapshotMatchExactPreservedBackup_(ss, r) {
  var records=_readSystemBackupRegistry().filter(function(item){return item.name===r.name;});
  var item=records[0], copy=ss.getSheetByName(r.name);
  return records.length===1&&item.operationId===r.operationId&&item.source===CONFIG.SHEET_SNAPSHOT&&
    item.systemGenerated===true&&item.signature===r.signature&&item.sourceSignature===r.signature&&
    item.copySignatureDrift===false&&['CREATED','AWAITING_RECHECK'].includes(item.status)&&copy&&
    _sheetContentSignature(copy)===r.signature?item:null;
}
function _snapshotMatchFinalizeAfterCursor_(ss, lock, props, raw, r, proofDeadline) {
  var key=TRADE_SNAPSHOT_REBUILD_PENDING_KEY;
  var safe=function(){
    return _issue507GateInside_===true&&lock.hasLock()&&Date.now()<proofDeadline&&
      props.getProperty(key)===r.after&&props.getProperty(SNAPSHOT_MATCH_RECEIPT_)===raw&&
      !_tradeLedgerWriteUnverified_()&&props.getProperty('trade_snapshot_split_review_v1')===null&&
      props.getProperty('trade_snapshot_split_review_permit_v1')===null;
  };
  try {
    if(!safe())return false;
    var item=_snapshotMatchExactPreservedBackup_(ss,r);
    if(!item||!safe())return false;
    // Clear and read back the exact journal before permitting backup cleanup.
    // A crash after clear but before registry settlement leaves a harmless held
    // backup, rather than making a still-referenced preimage deletable.
    props.deleteProperty(SNAPSHOT_MATCH_RECEIPT_);
    if(props.getProperty(SNAPSHOT_MATCH_RECEIPT_)!==null)return false;
    if(lock.hasLock()&&props.getProperty(key)===r.after) {
      try{_markSnapshotBackupStatus(item,'COMPLETED');}catch(ignoreRegistry){/* keep protected on uncertainty */}
    }
    return true;
  } catch(ignoreRelease){return false;}
}
function _snapshotMatchResumeAfterCursor_(ss, lock, proofDeadline) {
  try {
    var props=PropertiesService.getScriptProperties(), raw=props.getProperty(SNAPSHOT_MATCH_RECEIPT_);
    if(raw===null)return null;
    var r=_snapshotMatchReadBackupReceipt_(raw), cursor=props.getProperty(TRADE_SNAPSHOT_REBUILD_PENDING_KEY);
    if(!r.after)return _snapshotMatchCursorRecord_(cursor)?.from===r.date?null:
      {status:'PENDING',reason:'MATCH_BACKUP_RECEIPT_UNVERIFIED',processed:0,financeWrites:0};
    if(cursor===r.before)return null; // cursor not committed: ordinary independent reproof, never replay the writer
    if(cursor===r.after){
      var cleared=_snapshotMatchFinalizeAfterCursor_(ss,lock,props,raw,r,proofDeadline);
      return {status:'PENDING',reason:cleared?'MATCH_BACKUP_RESUMED':'MATCH_PREFIX_ADVANCED_BACKUP_HELD',
        processed:0,nextCursor:_snapshotMatchCursorRecord_(r.after).from,financeWrites:0,legacyInvoked:false};
    }
  }catch(ignoreResume){/* unknown cursor or receipt: never overwrite it */}
  return {status:'PENDING',reason:'MATCH_BACKUP_RECEIPT_UNVERIFIED',processed:0,financeWrites:0};
}
function _snapshotMatchedPrefixGasReview_(ss, lock, pending, ordered, proofDeadline, workerDeadline, markPhase) {
  var wrote=false, legacyInvoked=false;
  var result=function(status,reason,n,next) {
    return {status:status,reason:reason,processed:n||0,nextCursor:next||'',financeWrites:legacyInvoked?null:0,legacyInvoked:legacyInvoked};
  };
  try {
    var props=PropertiesService.getScriptProperties(), key=TRADE_SNAPSHOT_REBUILD_PENDING_KEY;
    var raw=props.getProperty(key), day=today(), receipt=JSON.parse(raw||'null');
    var backupRaw=props.getProperty(SNAPSHOT_MATCH_RECEIPT_), backup=null;
    if(backupRaw!==null){
      try{backup=_snapshotMatchReadBackupReceipt_(backupRaw);}catch(ignore){return result('PENDING','MATCH_BACKUP_RECEIPT_UNVERIFIED');}
      if(!receipt||backup.date!==receipt.from||backup.after&&backup.before!==raw)
        return result('PENDING','MATCH_BACKUP_RECEIPT_UNVERIFIED');
    }
    var dayOK=_snapshotMatchRealDate_;
    var fence=function(){
      return _issue507GateInside_===true&&lock.hasLock()&&Date.now()<proofDeadline&&today()===day&&
        props.getProperty(key)===raw&&!_tradeLedgerWriteUnverified_()&&
        props.getProperty('trade_snapshot_split_review_v1')===null&&
        props.getProperty('trade_snapshot_split_review_permit_v1')===null;
    };
    if(!receipt||Array.isArray(receipt)||!['from','from,updatedAt'].includes(Object.keys(receipt).sort().join(','))||
       !dayOK(receipt.from)||receipt.from!==pending.from||receipt.from>=day||!fence()||
       !Array.isArray(ordered)||!ordered.length||ordered.length>3||ordered[0]!==receipt.from||
       ordered.some(function(d,i){return !dayOK(d)||d>=day||(i>0&&d<=ordered[i-1]);}))
      return result('PENDING','MATCH_PREFIX_ANCHOR_UNVERIFIED');
    // Only contiguous calendar dates. Never jump holidays or empty slots;
    // native discovery remains the source of candidate order, not authority
    // to skip a date in this review path.
    var days=ordered.slice(0,2).filter(function(d,i){return i===0||d===_dateOffset(ordered[0],1);});
    var names=[CONFIG.SHEET_TRADES,CONFIG.SHEET_HOLD,CONFIG.SHEET_PH,CONFIG.SHEET_CODES,
      FUND_NAV_SHEET,FUND_UNITS_SHEET,'환율이력',CONFIG.SHEET_ETF_DIVIDENDS,CONFIG.SHEET_SETTINGS,CONFIG.SHEET_SNAPSHOT];
    if(new Set(names).size!==names.length||names.some(function(n){return !n||!ss.getSheetByName(n);}))
      return result('PENDING','MATCH_PREFIX_SOURCE_SCOPE_UNVERIFIED');
    var read=function(){
      if(!fence())throw Error('prefix fence');
      var rev=_peekSnapshotIntegritySourceRevisionReadonly_(), r=_buildTradeBacklogReadContext_(ss);
      if(!fence()||_peekSnapshotIntegritySourceRevisionReadonly_()!==rev||
         !r.valuesByName||!r.valuesByName.base||!r.valuesByName.discovery||
         names.some(function(name){return !Array.isArray(r.valuesByName.base[name])&&!Array.isArray(r.valuesByName.discovery[name]);}))
        throw Error('prefix source');
      var ledger=r.valuesByName.base[CONFIG.SHEET_TRADES], baseline=props.getProperty(TRADE_LEDGER_FINGERPRINT_KEY);
      if(!baseline||_tradeLedgerRowsFingerprint_(ledger.slice(1))!==baseline)throw Error('ledger changed');
      var digest=_issue507StrictReadSourceDigest_(r);
      if(!/^[0-9a-f]{64}$/.test(digest))throw Error('prefix digest');
      return {context:r,rev:rev,digest:digest,baseline:baseline};
    };
    var rows=function(list,date){
      if(!Array.isArray(list)||!list.length||list.length>120)return null;
      var seen=new Set(), normalized=[];
      for(var i=0;i<list.length;i++){
        var r=list[i], code=Array.isArray(r)&&_snapshotIntegrityKey(r);
        if(!code||seen.has(code)||r.length!==12||_normalizeDate(r[0])!==date||
           [3,4,5,6,7,8,9].some(function(j){return typeof r[j]!=='number'||!Number.isFinite(r[j]);}))return null;
        seen.add(code);normalized.push([code,[date].concat(r.slice(1))]);
      }
      return normalized.sort(function(a,b){return a[0].localeCompare(b[0]);});
    };
    var officialStock=/^(KRX|KRX_OTP|KRX_CONFIRMED_CLOSE|NH_REGULAR_CLOSE)$/;
    var carryLabel=/^(KRX|KRX_OTP|KRX_CONFIRMED_CLOSE|NH_REGULAR_CLOSE|FUND_NAV)_CARRY@(\d{4}-\d{2}-\d{2})$/;
    var closedAnchor=function(date){
      // The candidate uses the repo's verified historical calendar, not the
      // preliminary 2027 map. A gap with UNKNOWN may not be leapt.
      if(date.slice(0,4)!=='2026'||_krxCalendarStatus_(date)!=='CLOSED')return '';
      for(var step=1;step<=7;step++){
        var dayBefore=_dateOffset(date,-step);
        if(!dayOK(dayBefore)||dayBefore.slice(0,4)!=='2026')return '';
        var state=_krxCalendarStatus_(dayBefore);
        if(state==='OPEN')return dayBefore;
        if(state!=='CLOSED')return '';
      }
      return '';
    };
    var before=read(), b=before.context.base;
    var anchors={};
    days.forEach(function(d){anchors[d]=closedAnchor(d);});
    var indexedDates=Array.from(new Set(days.concat(Object.values(anchors).filter(Boolean)))).sort();
    var index=_buildSnapshotRangeIndexes(b,indexedDates,{});
    var trades=b.valuesByName[CONFIG.SHEET_TRADES].slice(1);
    var noInterveningTrade=function(code,anchor,date){
      return !trades.some(function(r){
        var t=_normalizeDate(r[0]), raw=String(r[4]||'').trim(), name=String(r[3]||'').trim();
        if(t<=anchor||t>date)return false;
        var known=_cleanCode(raw)||raw||(index.nameToCode||{})[name];
        return !known||known===code;
      });
    };
    var officialFund=function(p,r,code,source,asOf,anchor,isCarry){
      var f=p.fundNavStates.filter(function(x){return x.code===code;});
      if(f.length!==1||f[0].source!==source||f[0].sourceDate!==anchor||f[0].temporary!==isCarry)return false;
      // The indexed result carries the source date but not valueDate. Require
      // an independent, unique row in the frozen NAV sheet, not a source label
      // or an inferred confirmation. The calc is also compared against raw NAV.
      var configs=index.fundConfigs||[], active=_fundUnitsAtDate(configs,code,asOf);
      if(!active||!active.provider||!(Number(active.units)>0))return false;
      if(isCarry){
        var dow=new Date(asOf+'T00:00:00Z').getUTCDay();
        if((dow!==0&&dow!==6)||_fundNavExpectedPublicationDate(asOf,code)!==false||
           configs.some(function(x){return x.code===code&&x.startDate>anchor&&x.startDate<=asOf;}))return false;
      }
      var navRows=b.valuesByName[FUND_NAV_SHEET].slice(1).filter(function(v){
        return _cleanCode(v[1])===code&&_normalizeDate(v[4])>=anchor&&_normalizeDate(v[4])<=asOf&&
          _normalizeDate(v[0])<=asOf&&(!v[8]||String(v[8])===active.provider);
      });
      var official=navRows.filter(function(v){return _normalizeDate(v[0])===anchor&&_normalizeDate(v[4])===anchor;});
      if(official.length!==1||String(official[0][8]||'')!==active.provider||
         navRows.some(function(v){return _normalizeDate(v[4])!==anchor||Number(v[3])!==Number(official[0][3]);}))return false;
      var nav=Number(official[0][3]), evaluated=_indexedFundEvaluation(index,code,asOf);
      return Number.isFinite(nav)&&nav>0&&evaluated&&evaluated.sourceDate===anchor&&evaluated.nav===nav&&
        evaluated.units===Number(active.units)&&evaluated.evalAmt===Number(r[7])&&Number(r[3])===1&&Number(r[6])===evaluated.evalAmt;
    };
    var confirmed=function(p,r,date){
      var code=_snapshotIntegrityKey(r), src=String(r[10]||''), carry=src.match(carryLabel), fund=_isFundCode(code);
      if(!carry){
        if(fund)return src==='FUND_NAV'&&officialFund(p,r,code,src,date,date,false);
        var pr=p.priceIntegrity.filter(function(x){return x.code===code;});
        return officialStock.test(src)&&_krxCalendarStatus_(date)==='OPEN'&&
          pr.length===1&&pr[0].status==='VALID'&&pr[0].date===date&&pr[0].sourceDate===date&&
          pr[0].currency==='KRW'&&pr[0].source===src&&Number(pr[0].storedPrice)>0;
      }
      var ref=anchors[date];
      if(!ref||carry[2]!==ref||!noInterveningTrade(code,ref,date))return false;
      if(fund)return carry[1]==='FUND_NAV'&&officialFund(p,r,code,src,date,ref,true);
      var item=(index.codeByCode||{})[code], base=carry[1];
      if(!item||item.currency!=='KRW'||!_isKrxDailyCloseTarget_(item)||!officialStock.test(base))return false;
      var raw=((index.priceSeriesByCode||{})[code]||[]).filter(function(x){return x.date>=ref&&x.date<=date;});
      var prices=((index.priceIntegrityByDate||{})[ref]||[]).filter(function(x){return x.code===code;});
      return raw.length===1&&raw[0].date===ref&&raw[0].source===base&&raw[0].price>0&&
        prices.length===1&&prices[0].status==='VALID'&&prices[0].currency==='KRW'&&
        prices[0].source===base&&prices[0].sourceDate===ref&&prices[0].storedPrice===raw[0].price;
    };
    var passed=[], provenMismatch='', waitReason='';
    for(var j=0;j<days.length;j++){
      if(!fence())return result('PENDING','MATCH_PREFIX_STOPPED');
      var date=days[j], d=diagnoseSnapshotIntegrity(b.ss,date,null,index);
      var physical=b.valuesByName[CONFIG.SHEET_SNAPSHOT].slice(1).filter(function(r){return _normalizeDate(r[0])===date;});
      if(!d||!['VALID','MISMATCH'].includes(d.status)||!Array.isArray(d.expectedRows)||!Array.isArray(d.priceIntegrity)||
         !Array.isArray(d.fundNavStates)||d.expectedRowCount!==d.expectedRows.length||d.storedRowCount!==physical.length||
         ['duplicateKeys','conflictKeys','sourceDataErrors','missingCodes','unexpectedCodes','foreignFxStates']
           .some(function(k){return !Array.isArray(d[k])||d[k].length;}))break;
      var hasCarry=d.expectedRows.some(function(r){return carryLabel.test(String(r[10]||''));});
      if(!d.expectedRows.every(function(r){return confirmed(d,r,date);})){
        if(hasCarry)waitReason=_krxCalendarStatus_(date)==='OPEN'
          ?'MATCH_PREFIX_SESSION_VALUE_PENDING':'MATCH_PREFIX_CARRY_REFERENCE_UNVERIFIED';
        break;
      }
      var expected=rows(d.expectedRows,date), stored=rows(physical,date);
      if(!expected||!stored||expected.length!==stored.length||
         expected.some(function(r,i){return r[0]!==stored[i][0];}))break;
      if(JSON.stringify(expected)!==JSON.stringify(stored)){
        // Route only diagnosed arithmetic mismatches, never auxiliary-only
        // differences, unverified data or a second date in the same invocation.
        if(j===0&&!hasCarry&&d.status==='MISMATCH'&&expected.every(function(r,i){
          return [0,1,2,10,11].every(function(k){return r[1][k]===stored[i][1][k];});
        })&&expected.some(function(r,i){
          return [3,5,6,7].some(function(k){return r[1][k]!==stored[i][1][k];});
        }))provenMismatch=date;
        break;
      }
      if(d.status!=='VALID')break;
      passed.push(date);
    }
    if(backup&&(!passed.length||passed[0]!==backup.date))
      return result('PENDING','MATCH_BACKUP_RECHECK_REQUIRED');
    if(!passed.length&&!provenMismatch)return result('PENDING',waitReason||'MATCH_PREFIX_FIRST_DATE_NOT_PROVEN');
    var fencedDates=provenMismatch?[provenMismatch]:passed;
    var snapshot=ss.getSheetByName(CONFIG.SHEET_SNAPSHOT), height=snapshot.getLastRow();
    if(height<2||snapshot.getLastColumn()!==12)return result('PENDING','MATCH_PREFIX_TARGET_UNVERIFIED');
    var gridDates=snapshot.getRange(2,1,height-1,1).getValues(), slots=[];
    if(gridDates.length!==height-1)return result('PENDING','MATCH_PREFIX_TARGET_UNVERIFIED');
    gridDates.forEach(function(r,i){if(fencedDates.indexOf(_normalizeDate(r[0]))!==-1)slots.push(i+2);});
    var targetCount=b.valuesByName[CONFIG.SHEET_SNAPSHOT].slice(1)
      .filter(function(r){return fencedDates.indexOf(_normalizeDate(r[0]))!==-1;}).length;
    if(slots.length!==targetCount)return result('PENDING','MATCH_PREFIX_TARGET_UNVERIFIED');
    for(var a=0;a<slots.length;){
      if(!fence())return result('PENDING','MATCH_PREFIX_STOPPED');
      var z=a;while(z+1<slots.length&&slots[z+1]===slots[z]+1)z++;
      var count=z-a+1, forms=snapshot.getRange(slots[a],1,count,12).getFormulas();
      if(forms.length!==count||forms.some(function(r){return r.length!==12||r.some(Boolean);}))
        return result('PENDING','MATCH_PREFIX_FORMULA_OR_READ_GAP');
      a=z+1;
    }
    // Read and verify the retained backup independently before the final
    // fresh raw-source fence. Release only this exact backup after cursor readback.
    if(backup&&(!_snapshotMatchExactPreservedBackup_(ss,backup)||!fence()))
      return result('PENDING','MATCH_BACKUP_RECHECK_UNVERIFIED');
    var after=read();
    if(after.rev!==before.rev||after.digest!==before.digest||after.baseline!==before.baseline||
       props.getProperty(SNAPSHOT_MATCH_RECEIPT_)!==backupRaw||!fence())
      return result('PENDING','MATCH_PREFIX_SOURCE_OR_QUEUE_CHANGED');
    if(provenMismatch){
      // A reserve is an admission gate, not cancellation of a GAS service
      // call. No new trigger or handoff receipt is persisted. Even after VALID,
      // re-prove exact equality on the next invocation before moving the cursor.
      if(!Number.isSafeInteger(workerDeadline)||workerDeadline-Date.now()<120000)
        return result('PENDING','MATCH_PREFIX_RECALC_BUDGET');
      if(!fence())return result('PENDING','MATCH_PREFIX_SOURCE_OR_QUEUE_CHANGED');
      legacyInvoked=true;
      if(_snapshotMatchBackupScope_)return result('PENDING','MATCH_BACKUP_SCOPE_BUSY');
      var guard={ss:ss,date:provenMismatch,deadline:proofDeadline,fence:fence,receipt:null};
      var recalc;
      _snapshotMatchBackupScope_=guard;
      try{recalc=_assessTradeSnapshotWorkerDate_(ss,provenMismatch,markPhase);}
      finally{_snapshotMatchBackupScope_=null;}
      if(!fence())return result('PENDING','MATCH_PREFIX_RECALC_STATE_CHANGED');
      if(!recalc||recalc.state!=='VALID')return result('PENDING','MATCH_PREFIX_RECALC_UNRESOLVED');
      if(!guard.receipt||props.getProperty(SNAPSHOT_MATCH_RECEIPT_)!==guard.receipt)
        return result('PENDING','MATCH_PREFIX_RECALC_WRITE_NOT_PROVEN');
      return result('PENDING','MATCH_PREFIX_RECALC_RECHECK_REQUIRED');
    }
    var next=_dateOffset(passed[passed.length-1],1);
    if(!dayOK(next)||next<=receipt.from||next>day||!fence())
      return result('PENDING','MATCH_PREFIX_SOURCE_OR_QUEUE_CHANGED');
    // Script Properties has no native CAS. This is a compare-and-set while
    // holding the existing worker lock; no writes to snapshot or ledger.
    var replacement=JSON.stringify({from:next,updatedAt:new Date().toISOString()});
    var staged=null, stagedRaw=null;
    if(backup){
      staged={date:backup.date,name:backup.name,signature:backup.signature,operationId:backup.operationId,
        before:raw,after:replacement};
      stagedRaw=JSON.stringify(staged);
      if(props.getProperty(SNAPSHOT_MATCH_RECEIPT_)!==backupRaw||!fence())
        return result('PENDING','MATCH_PREFIX_SOURCE_OR_QUEUE_CHANGED');
      props.setProperty(SNAPSHOT_MATCH_RECEIPT_,stagedRaw);
      if(props.getProperty(SNAPSHOT_MATCH_RECEIPT_)!==stagedRaw||!fence())
        return result('PENDING','MATCH_BACKUP_ADVANCE_UNVERIFIED');
    }
    wrote=true;
    props.setProperty(key,replacement);
    if(props.getProperty(key)!==replacement)return result('PENDING','MATCH_PREFIX_COMMIT_UNKNOWN');
    if(staged&&!_snapshotMatchFinalizeAfterCursor_(ss,lock,props,stagedRaw,staged,proofDeadline))
      return result('PENDING','MATCH_PREFIX_ADVANCED_BACKUP_HELD',passed.length,next);
    var advanced=result('PENDING','MATCH_PREFIX_ADVANCED',passed.length,next);
    if(waitReason)advanced.nextDateReason=waitReason;
    return advanced;
  } catch(ignored) {
    return result('PENDING',wrote?'MATCH_PREFIX_COMMIT_UNKNOWN':legacyInvoked?'MATCH_PREFIX_RECALC_UNRESOLVED':'MATCH_PREFIX_PROOF_UNVERIFIED');
  }
}
`;

export function prepareSnapshotMatchedPrefixGasReview({
  baseline=prepareSnapshotSplitScheduledCandidate().candidate, isolatedFixture=false
}={}){
  assert.equal(gitBlob(baseline),BASE,'exact scheduled observer candidate required');
  assert.equal(baseline.split(hook).length,2,'worker hook must be unique');
  assert.equal(typeof isolatedFixture,'boolean');
  ['_buildTradeBacklogReadContext_','_issue507StrictReadSourceDigest_','_tradeLedgerRowsFingerprint_','diagnoseSnapshotIntegrity','_assessTradeSnapshotWorkerDate_','_krxCalendarStatus_','_fundNavExpectedPublicationDate','_indexedFundEvaluation'].forEach(name=>{
    assert.match(baseline,new RegExp('^function '+name+'\\(','m'));
  });
  let candidate=baseline.replace(hook,()=>hook+
    '\n    if ('+isolatedFixture+' && ss.getId() === "!ISOLATED_MATCHED_PREFIX_FIXTURE!") return _snapshotMatchedPrefixGasReview_(ss, lock, pending, ordered, startedMs + 180000, deadline, markPhase);')+'\n'+native;
  const replaceExact=(a,b)=>{
    assert.equal(candidate.split(a).length,2,'backup guard source anchor must be unique');
    candidate=candidate.replace(a,()=>b);
  };
  const queueHook="    var pending = _readPendingTradeSnapshotRebuild(), deferred = _readTradeSnapshotDeferredState_();";
  replaceExact(queueHook,queueHook+'\n    if ('+isolatedFixture+' && ss.getId() === "!ISOLATED_MATCHED_PREFIX_FIXTURE!") {\n'+
    '      var matchRecovery = _snapshotMatchResumeAfterCursor_(ss, lock, startedMs + 180000);\n'+
    '      if (matchRecovery) return matchRecovery;\n    }');
  const backupGate="  if (templateCopy && (backup.getLastRow() !== rowCount || backup.getLastColumn() !== colCount || backupSignature !== sourceSignature))";
  replaceExact(backupGate,backupGate.replace('templateCopy &&','(templateCopy || (_snapshotMatchBackupScope_ && sourceName===CONFIG.SHEET_SNAPSHOT)) &&'));
  const backupError="    throw new Error('FUND_SNAPSHOT_TEMPLATE_COPY_UNVERIFIED');";
  replaceExact(backupError,"    throw new Error(_snapshotMatchBackupScope_?'MATCH_BACKUP_COPY_UNVERIFIED':'FUND_SNAPSHOT_TEMPLATE_COPY_UNVERIFIED');");
  const writerGate="      snapshotBackupRecord = _backupSnapshotBeforeWrite(ss, sh, scopedFundRead === true);";
  replaceExact(writerGate,writerGate+'\n      if (_snapshotMatchBackupScope_) _snapshotMatchProtectedBackupBeforeWrite_(ss, sh, snapshotBackupRecord, normDate);');
  const settleGate="  if (!operationId) return [];\n  var records = _readSystemBackupRegistry().filter(function(item) {";
  replaceExact(settleGate,settleGate.replace('  var records', '  if (_snapshotMatchBackupScope_) return _snapshotMatchSettleProtectedBackup_(ss, operationId, succeeded, message);\n  var records'));
  new vm.Script(candidate,{filename:'snapshot-matched-prefix.review-only.gs'});
  return {candidate,manifest:Object.freeze({baseBlob:BASE,candidateBlob:gitBlob(candidate),deployable:false,
    activeByDefault:false,fixtureEnabled:isolatedFixture,financeWrites:0,liveCalls:0})};
}
