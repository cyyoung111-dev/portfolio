// Offline composition only; no network, deployment, or operation identifiers.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {gitBlob,prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';
export const OWNER_RECEIPT_BASE='bb3034c4689379bb8c035fe8287e8de76fe6a829';

const readOnlyBody = String.raw`
function _ownerPartialReceiptEvidence_(pin) {
  function result(reason, ledger, snapshot, scope) {
    return {reason:reason,ledger:ledger||'UNVERIFIED',snapshot:snapshot||'UNVERIFIED',
      affectedFrom:scope?scope[0]:null,affectedTo:scope?scope[1]:null,
      financialWrites:0,stateChanged:false,canClearReceipt:false};
  }
  function day(v) {
    if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;
    var t=Date.parse(v+'T00:00:00Z');
    return isFinite(t)&&new Date(t).toISOString().slice(0,10)===v;
  }
  function obj(raw) {
    if(!raw)return null;
    var parsed=JSON.parse(raw);
    if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw Error('PROOF_FORMAT');
    return parsed;
  }
  var sha=/^[a-f0-9]{64}$/;
  var lock=null,locked=false,prior=_issue507GateInside_;
  try{
    var active=String(Session.getActiveUser().getEmail()||'').toLowerCase();
    var effective=String(Session.getEffectiveUser().getEmail()||'').toLowerCase();
    if(!active||active!==pin.ownerEmail||effective!==pin.ownerEmail)return result('OWNER_NOT_VERIFIED');
    if(ISSUE507_GATE_API_VERSION!=='9.319'||ScriptApp.getScriptId()!==pin.projectId)
      return result('PROJECT_OR_RELEASE_MISMATCH');
    var ss=SpreadsheetApp.getActiveSpreadsheet();
    if(!ss||ss.getId()!==pin.workbookId)return result('WORKBOOK_MISMATCH');
    lock=LockService.getScriptLock();
    if(!lock.tryLock(1000))return result('BUSY');
    locked=true;
    var props=PropertiesService.getScriptProperties();
    var gate=_issue507GateRead_(props);
    if(gate.mode!=='OPEN'||Object.keys(gate.active).length)return result('BUSY');
    // Specific digest of a pinned request. No enumeration or reuse of a
    // web handler, request admission, cleanup or scheduled worker occurs.
    _issue507GateInside_=true;
    var key=TRADE_V2_RECEIPT_PREFIX+_portfolioSyncDigest_('syncTradesV2|'+pin.operationId);
    var first=props.getProperty(key);
    var record=obj(first);
    if(!record)return result('EXACT_RECEIPT_NOT_FOUND');
    if(record.id!==pin.operationId||record.kind!=='syncTradesV2'||record.sourceId!==pin.workbookId
        ||record.requestHash!==pin.requestHash||record.targetRevision!==pin.targetLedgerRevision)
      return result('EXACT_RECEIPT_MISMATCH');
    var recordAt=Date.parse(record.at);
    if(!isFinite(recordAt)||recordAt>Date.now())return result('RECEIPT_TIME_UNVERIFIED');
    var scope=day(record.affectedFrom)&&day(record.affectedTo)&&record.affectedFrom<=record.affectedTo
      ?[record.affectedFrom,record.affectedTo]:null;
    var keys=[key,TRADE_LEDGER_WRITE_JOURNAL_KEY,TRADE_SNAPSHOT_REBUILD_PENDING_KEY,
      TRADE_SNAPSHOT_DEFERRED_DATES_KEY,TRADE_LEDGER_FINGERPRINT_KEY,PORTFOLIO_SYNC_SNAPSHOT_COMPLETION_KEY];
    function captureProps(){return keys.map(function(k){return props.getProperty(k)||'';});}
    var a=captureProps();
    if(a[0]!==first)return result('STATE_CHANGED');
    if(a[1])return result('LEDGER_WRITE_UNVERIFIED',null,null,scope);
    function ledgerCapture(){
      var sh=ss.getSheetByName(CONFIG.SHEET_TRADES),end=sh?sh.getLastRow():0;
      if(!sh||end<2||end>2501||sh.getLastColumn()<14)throw Error('LEDGER_SCHEMA');
      var rows=sh.getRange(1,1,end,14).getValues();
      if(rows.length!==end||String(rows[0][13])!=='거래ID')throw Error('LEDGER_SCHEMA');
      rows=rows.slice(1);
      var ids=Object.create(null);
      rows.forEach(function(row){
        var id=String(row[13]||'');
        if(!TRADE_V2_ID_RE.test(id)||ids[id])throw Error('LEDGER_SCHEMA');
        ids[id]=1;
      });
      // Existing fingerprint helper over the captured rows, not a third
      // spreadsheet read; the exact release hashes A:K in physical order.
      var shim={getSheetByName:function(){return {
        getLastRow:function(){return end;},getLastColumn:function(){return 14;},
        getRange:function(){return {getValues:function(){return rows.map(function(row){return row.slice(0,11);});}};}
      };}};
      return [_tradeV2Revision_(rows),_tradeLedgerContentFingerprint_(shim)];
    }
    var x,y;
    try{x=ledgerCapture();y=ledgerCapture();}
    catch(ignored){return result('LEDGER_READ_UNVERIFIED',null,null,scope);}
    var b=captureProps(),endGate=_issue507GateRead_(props);
    if(JSON.stringify(a)!==JSON.stringify(b)||JSON.stringify(x)!==JSON.stringify(y)
        ||JSON.stringify(gate)!==JSON.stringify(endGate))
      return result('STATE_CHANGED',null,null,scope);
    if(x[0]!==pin.targetLedgerRevision)return result('LEDGER_CHANGED','DIFFERS',null,scope);
    if(record.state==='FAILED')return result('RECEIPT_FAILED','MATCHED',null,scope);
    if(['STARTED','PARTIAL','SOURCE_VERIFIED','COMPLETE'].indexOf(record.state)<0)
      return result('RECEIPT_STATE_UNVERIFIED','MATCHED',null,scope);
    var pending=obj(a[2]),deferred=obj(a[3]);
    if(pending&&!day(pending.from))return result('QUEUE_FORMAT_UNVERIFIED','MATCHED',null,scope);
    if(deferred&&(!Array.isArray(deferred.dates)||deferred.dates.length>600
        ||deferred.dates.some(function(d,i){return !day(d)||(i>0&&d<=deferred.dates[i-1]);})
        ||(deferred.cursor&&!day(deferred.cursor))))
      return result('QUEUE_FORMAT_UNVERIFIED','MATCHED',null,scope);
    var dates=deferred?deferred.dates:[];
    if(!scope)return result('REQUEST_SCOPE_UNVERIFIED','MATCHED',null,null);
    if(pending&&pending.from<=scope[1])return result('REBUILD_PENDING_IN_SCOPE','MATCHED','PENDING',scope);
    if(dates.some(function(d){return d>=scope[0]&&d<=scope[1];}))
      return result('REBUILD_DEFERRED_IN_SCOPE','MATCHED','DEFERRED',scope);
    // A foreign pending range can still block the current receipt handler;
    // do not treat absence of work within this scope as a success state.
    if(pending)return result('GLOBAL_REBUILD_PENDING_OUTSIDE_SCOPE','MATCHED',null,scope);
    if(record.state==='COMPLETE'||record.state==='SOURCE_VERIFIED'){
      if(record.state==='COMPLETE' || sha.test(a[4])&&x[1]===a[4]&&record.proofFingerprint===a[4])
        return result('EXISTING_COMPLETION_EVIDENCE','MATCHED','EVIDENCE_PRESENT',scope);
      return result('COMPLETION_FINGERPRINT_UNVERIFIED','MATCHED',null,scope);
    }
    var proof=obj(a[5]);
    if(!proof)return result('COMPLETION_WITNESS_MISSING','MATCHED','NOT_PROVEN',scope);
    var at=Date.parse(proof.at);
    if(!isFinite(at)||at<=recordAt||at>Date.now()||proof.sourceId!==pin.workbookId)
      return result('COMPLETION_WITNESS_NOT_CURRENT','MATCHED','NOT_PROVEN',scope);
    if(!sha.test(a[4])||x[1]!==a[4]||proof.fingerprint!==a[4])
      return result('COMPLETION_FINGERPRINT_UNVERIFIED','MATCHED','NOT_PROVEN',scope);
    return result('EXISTING_COMPLETION_EVIDENCE','MATCHED','EVIDENCE_PRESENT',scope);
  }catch(ignored){return result('READ_EVIDENCE_UNVERIFIED');}
  finally{
    _issue507GateInside_=prior;
    if(locked)lock.releaseLock();
  }
}
`;

export function prepareOwnerPartialReceiptEvidence(pin,baseline=prepareCloseQueueRelease().candidate){
  assert.equal(gitBlob(baseline),OWNER_RECEIPT_BASE,'exact v376 source required');
  const names=['ownerEmail','projectId','workbookId','operationId','requestHash','targetLedgerRevision'];
  assert(pin&&typeof pin==='object'&&Object.keys(pin).length===names.length&&
    names.every(k=>Object.hasOwn(pin,k)&&typeof pin[k]==='string'),'only exact six private pins');
  assert(/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(pin.ownerEmail),'owner email required');
  for(const k of ['projectId','workbookId'])assert(/^[A-Za-z0-9_-]{20,150}$/.test(pin[k]),'invalid source pin');
  assert(/^[A-Za-z0-9_-]{16,100}$/.test(pin.operationId),'operation ID required');
  for(const k of ['requestHash','targetLedgerRevision'])assert(/^[a-f0-9]{64}$/.test(pin[k]),'invalid digest pin');
  const fixed=Object.fromEntries(names.map(k=>[k,k==='ownerEmail'?pin[k].toLowerCase():pin[k]]));
  const candidate=baseline+'\n'+readOnlyBody+'\nfunction runOwnerPartialReceiptEvidence() { return _ownerPartialReceiptEvidence_('+JSON.stringify(fixed)+'); }\n';
  new vm.Script(candidate,{filename:'owner-partial-receipt.preview.gs'});
  return {candidate, deploymentAuthorized:false, liveRunAuthorized:false, editorOnly:true};
}
