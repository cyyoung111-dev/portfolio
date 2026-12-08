import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import vm from 'node:vm';

const PIN='bb3034c4689379bb8c035fe8287e8de76fe6a829';
function blob(text){return createHash('sha1').update('blob '+Buffer.byteLength(text)+'\0').update(text).digest('hex');}
function once(s,a,b){assert.equal(s.split(a).length,2,'candidate anchor drift: '+a.slice(0,100));return s.replace(a,()=>b);}
const proof=String.raw`
function _tradeV2ReceiptBinding_(input,record,ss) {
  return !!(input&&record&&record.kind==='syncTradesV2'&&input.id===record.id&&
    input.requestHash===record.requestHash&&input.targetRevision===record.targetRevision&&
    record.sourceId===ss.getId()&&/^[0-9a-f]{64}$/.test(record.targetRevision||''));
}
function _tradeV2WriteWitnessMatches_(input,record,ss) {
  if(!_tradeV2ReceiptBinding_(input,record,ss))return false;
  var proof=record.ledgerWriteWitness;
  return !!(proof&&proof.v===1&&proof.id===record.id&&proof.sourceId===record.sourceId&&
    proof.requestHash===record.requestHash&&proof.revision===record.targetRevision&&
    Number.isFinite(Date.parse(proof.at))&&Date.parse(proof.at)>=Date.parse(record.at));
}
// Runs only on the existing Writer path: exact rows have already been read
// back under its lock, and the interrupted-write fence is still present.
function _tradeV2StampLedgerWrite_(meta,ss,sheet,expectedRows,affectedFrom) {
  if(!meta||!meta.operationId)return;
  var input={id:meta.operationId,requestHash:meta.requestHash,targetRevision:meta.targetRevision};
  var props=PropertiesService.getScriptProperties();
  var key=TRADE_V2_RECEIPT_PREFIX+_portfolioSyncDigest_('syncTradesV2|'+input.id);
  var raw=props.getProperty(key),record=raw?JSON.parse(raw):null;
  if(!_tradeV2ReceiptBinding_(input,record,ss)||record.state!=='STARTED'||
     !_tradeLedgerWriteUnverified_()||sheet.getLastColumn()!==14||
     sheet.getLastRow()!==expectedRows.length+1||_tradeV2Revision_(expectedRows)!==input.targetRevision)
    throw Error('TRADE_V2_LEDGER_WITNESS_UNVERIFIED');
  record.affectedFrom=String(affectedFrom||'');
  record.ledgerWriteWitness={v:1,id:record.id,sourceId:record.sourceId,
     requestHash:record.requestHash,revision:record.targetRevision,at:new Date().toISOString()};
  var next=JSON.stringify(record);
  props.setProperty(key,next);
  if(props.getProperty(key)!==next)throw Error('TRADE_V2_LEDGER_WITNESS_READBACK_FAILED');
}
// Orthogonal evidence for display only. Never used to authorize replay,
// unlock a pending request, change legacy receiptState or start a Writer.
function _tradeV2ReceiptPhases_(input,record,ss,legacyState) {
  var phases={ledgerState:'UNVERIFIED',snapshotState:'UNVERIFIED'};
  if(!_tradeV2ReceiptBinding_(input,record,ss)||record.state==='FAILED')return phases;
  if(_tradeV2WriteWitnessMatches_(input,record,ss)||
      (record.state==='COMPLETE'&&Number.isFinite(Date.parse(record.at)))||
      (record.state==='SOURCE_VERIFIED'&&/^[0-9a-f]{64}$/.test(record.proofFingerprint||'')&&
       Number.isFinite(Date.parse(record.verifiedAt))&&Date.parse(record.verifiedAt)>=Date.parse(record.at)))
    phases.ledgerState='VERIFIED_AT_WRITE';
  if(legacyState==='COMPLETE'){phases.snapshotState='VERIFIED_COMPLETE';return phases;}
  // A project-wide queue is not proof this request is pending. Require
  // an exact request with a valid affected range that intersects it.
  if(legacyState!=='PARTIAL'||phases.ledgerState!=='VERIFIED_AT_WRITE')return phases;
  function date(s){
    if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
    var d=new Date(s+'T00:00:00Z');
    return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s;
  }
  var from=record.affectedFrom,to=record.affectedTo;
  if(!date(from)||!date(to)||from>to)return phases;
  try {
    if(_tradeLedgerWriteUnverified_())return phases;
    var pending=_readPendingTradeSnapshotRebuild(), days=_readTradeSnapshotDeferredState_().dates;
    if(!Array.isArray(days)||days.some(function(d){return !date(d);}))return phases;
    if((pending&&date(pending.from)&&pending.from<=to)||
       days.some(function(d){return d>=from&&d<=to;}))phases.snapshotState='PENDING';
  } catch(ignore){}
  return phases;
}
`;

export function prepareLedgerSeparation(baseline) {
  assert.equal(blob(baseline),PIN,'Expected exact active 9.319/v376 baseline');
  let gas=once(baseline,'function _tradeV2ReceiptState_(input,record,ss) {',proof+'\nfunction _tradeV2ReceiptState_(input,record,ss) {');
  gas=once(gas,
    '    if (currentRows.length) _verifyTradeWrittenRange(sh, 2, _normalizeCodeRows(currentRows, 4));\n    else if (sh.getLastRow() !== 1) throw new Error(\'빈 거래이력 쓰기 후 검증 실패\');',
    '    var normalizedWrittenRows=_normalizeCodeRows(currentRows, 4);\n'+
    '    if (currentRows.length) _verifyTradeWrittenRange(sh, 2, normalizedWrittenRows);\n'+
    '    else if (sh.getLastRow() !== 1) throw new Error(\'빈 거래이력 쓰기 후 검증 실패\');\n'+
    '    _tradeV2StampLedgerWrite_(tradeV2Meta,ss,sh,normalizedWrittenRows,affectedFrom);');
  gas=once(gas,
    "    if(checkpoint&&checkpoint.state==='SOURCE_VERIFIED'&&\n        checkpoint.requestHash===input.requestHash&&\n        checkpoint.sourceId===ss.getId())record=checkpoint;",
    "    if(_tradeV2ReceiptBinding_(input,checkpoint,ss)&&\n       (checkpoint.state==='SOURCE_VERIFIED'||_tradeV2WriteWitnessMatches_(input,checkpoint,ss)))record=checkpoint;");
  gas=once(gas,
    '    return jsonOk({operationId:input.id,kind:input.kind,\n      tradeLedgerProtocolVersion:2,tradeFxMetadataVersion:1,\n      receiptState:_tradeV2ReceiptState_(input,record,ss)});',
    "    var state=_tradeV2ReceiptState_(input,record,ss);\n"+
    "    var result={operationId:input.id,kind:input.kind,tradeLedgerProtocolVersion:2,tradeFxMetadataVersion:1,receiptState:state};\n"+
    "    if(params.includeReceiptPhases==='1')result.phases=_tradeV2ReceiptPhases_(input,record,ss,state);\n"+
    "    return jsonOk(result);");
  new vm.Script(gas,{filename:'isolated-phase-candidate.gs'});
  return {gas,sourceBlob:blob(gas),rollbackBlob:PIN,deploymentAuthorized:false};
}

// Display model, deliberately not a retry button, journal clear or valuation
// update. The owner-only view has an independent invocation and lifecycle.
export function describePortfolioPhases({receipt,expected,quoteState}={}) {
  const readOnly=['READY','UNAVAILABLE','NOT_REQUESTED'].includes(quoteState)?quoteState:'NOT_REQUESTED';
  let ledger='UNVERIFIED',snapshot='UNVERIFIED';
  if(expected?.kind==='syncTradesV2'&&typeof expected.operationId==='string'&&expected.operationId
      &&receipt?.status==='ok'&&receipt.kind===expected.kind&&receipt.operationId===expected.operationId){
    if(receipt.phases?.ledgerState==='VERIFIED_AT_WRITE')ledger='VERIFIED_AT_WRITE';
    if(receipt.receiptState==='COMPLETE'&&receipt.phases?.snapshotState==='VERIFIED_COMPLETE')snapshot='VERIFIED_COMPLETE';
    else if(ledger==='VERIFIED_AT_WRITE'&&receipt.receiptState==='PARTIAL'&&receipt.phases?.snapshotState==='PENDING')snapshot='PENDING';
  }
  return {ledger,snapshot,readOnly};
}
