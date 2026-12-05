// Offline only. Not a deployment input. The standard generated source has its
// branch disabled. The enabled source exists only in the fixture process.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {gitBlob} from './prepare-gas9319-close-queue-release.mjs';
import {prepareSnapshotSplitScheduledCandidate} from './prepare-snapshot-split-scheduled-candidate.mjs';

const BASE='decc1b6cb2a03b37f029b2c2160caaad0089997a';
const hook='    var ordered = Object.keys(dates).sort(), batch = ordered.slice(0,2);';
const native=String.raw`
function _snapshotMatchedPrefixGasReview_(ss, lock, pending, ordered, proofDeadline, workerDeadline, markPhase) {
  var wrote=false, legacyInvoked=false;
  var result=function(status,reason,n,next) {
    return {status:status,reason:reason,processed:n||0,nextCursor:next||'',financeWrites:legacyInvoked?null:0,legacyInvoked:legacyInvoked};
  };
  try {
    var props=PropertiesService.getScriptProperties(), key=TRADE_SNAPSHOT_REBUILD_PENDING_KEY;
    var raw=props.getProperty(key), day=today(), receipt=JSON.parse(raw||'null');
    var dayOK=function(d){
      if(typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d))return false;
      var ms=Date.parse(d+'T00:00:00Z');
      return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===d;
    };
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
    var confirmed=function(p,r,date){
      var code=_snapshotIntegrityKey(r), src=r[10];
      if(/^F[0-9]{5}$/.test(code)){
        var f=p.fundNavStates.filter(function(x){return x.code===code;});
        return src==='FUND_NAV'&&f.length===1&&f[0].temporary===false&&
          f[0].source===src&&f[0].sourceDate===date&&f[0].valueDate===date;
      }
      var pr=p.priceIntegrity.filter(function(x){return x.code===code;});
      return /^(KRX|KRX_OTP|KRX_CONFIRMED_CLOSE|NH_REGULAR_CLOSE)$/.test(src)&&
        pr.length===1&&pr[0].status==='VALID'&&pr[0].date===date&&pr[0].sourceDate===date&&
        pr[0].currency==='KRW'&&pr[0].source===src&&Number(pr[0].storedPrice)>0;
    };
    var before=read(), b=before.context.base;
    var index=_buildSnapshotRangeIndexes(b,days,{});
    var passed=[], provenMismatch='';
    for(var j=0;j<days.length;j++){
      if(!fence())return result('PENDING','MATCH_PREFIX_STOPPED');
      var date=days[j], d=diagnoseSnapshotIntegrity(b.ss,date,null,index);
      var physical=b.valuesByName[CONFIG.SHEET_SNAPSHOT].slice(1).filter(function(r){return _normalizeDate(r[0])===date;});
      if(!d||!['VALID','MISMATCH'].includes(d.status)||!Array.isArray(d.expectedRows)||!Array.isArray(d.priceIntegrity)||
         !Array.isArray(d.fundNavStates)||d.expectedRowCount!==d.expectedRows.length||d.storedRowCount!==physical.length||
         ['duplicateKeys','conflictKeys','sourceDataErrors','missingCodes','unexpectedCodes','foreignFxStates']
           .some(function(k){return !Array.isArray(d[k])||d[k].length;})||
         !d.expectedRows.every(function(r){return confirmed(d,r,date);}))break;
      var expected=rows(d.expectedRows,date), stored=rows(physical,date);
      if(!expected||!stored||expected.length!==stored.length||
         expected.some(function(r,i){return r[0]!==stored[i][0];}))break;
      if(JSON.stringify(expected)!==JSON.stringify(stored)){
        // Route only diagnosed arithmetic mismatches, never auxiliary-only
        // differences, unverified data or a second date in the same invocation.
        if(j===0&&d.status==='MISMATCH'&&expected.every(function(r,i){
          return [0,1,2,10,11].every(function(k){return r[1][k]===stored[i][1][k];});
        })&&expected.some(function(r,i){
          return [3,5,6,7].some(function(k){return r[1][k]!==stored[i][1][k];});
        }))provenMismatch=date;
        break;
      }
      if(d.status!=='VALID')break;
      passed.push(date);
    }
    if(!passed.length&&!provenMismatch)return result('PENDING','MATCH_PREFIX_FIRST_DATE_NOT_PROVEN');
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
    var after=read();
    if(after.rev!==before.rev||after.digest!==before.digest||after.baseline!==before.baseline||!fence())
      return result('PENDING','MATCH_PREFIX_SOURCE_OR_QUEUE_CHANGED');
    if(provenMismatch){
      // A reserve is an admission gate, not cancellation of a GAS service
      // call. No new trigger or handoff receipt is persisted. Even after VALID,
      // re-prove exact equality on the next invocation before moving the cursor.
      if(!Number.isSafeInteger(workerDeadline)||workerDeadline-Date.now()<120000)
        return result('PENDING','MATCH_PREFIX_RECALC_BUDGET');
      if(!fence())return result('PENDING','MATCH_PREFIX_SOURCE_OR_QUEUE_CHANGED');
      legacyInvoked=true;
      var recalc=_assessTradeSnapshotWorkerDate_(ss,provenMismatch,markPhase);
      if(!fence())return result('PENDING','MATCH_PREFIX_RECALC_STATE_CHANGED');
      return result('PENDING',recalc&&recalc.state==='VALID'
        ?'MATCH_PREFIX_RECALC_RECHECK_REQUIRED':'MATCH_PREFIX_RECALC_UNRESOLVED');
    }
    var next=_dateOffset(passed[passed.length-1],1);
    if(!dayOK(next)||next<=receipt.from||next>day||!fence())
      return result('PENDING','MATCH_PREFIX_SOURCE_OR_QUEUE_CHANGED');
    // Script Properties has no native CAS. This is a compare-and-set while
    // holding the existing worker lock; no writes to snapshot or ledger.
    var replacement=JSON.stringify({from:next,updatedAt:new Date().toISOString()});
    wrote=true;
    props.setProperty(key,replacement);
    if(props.getProperty(key)!==replacement)return result('PENDING','MATCH_PREFIX_COMMIT_UNKNOWN');
    return result('PENDING','MATCH_PREFIX_ADVANCED',passed.length,next);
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
  ['_buildTradeBacklogReadContext_','_issue507StrictReadSourceDigest_','_tradeLedgerRowsFingerprint_','diagnoseSnapshotIntegrity','_assessTradeSnapshotWorkerDate_'].forEach(name=>{
    assert.match(baseline,new RegExp('^function '+name+'\\(','m'));
  });
  const candidate=baseline.replace(hook,()=>hook+
    '\n    if ('+isolatedFixture+' && ss.getId() === "!ISOLATED_MATCHED_PREFIX_FIXTURE!") return _snapshotMatchedPrefixGasReview_(ss, lock, pending, ordered, startedMs + 180000, deadline, markPhase);')+'\n'+native;
  new vm.Script(candidate,{filename:'snapshot-matched-prefix.review-only.gs'});
  return {candidate,manifest:Object.freeze({baseBlob:BASE,candidateBlob:gitBlob(candidate),deployable:false,
    activeByDefault:false,fixtureEnabled:isolatedFixture,financeWrites:0,liveCalls:0})};
}
