// Source-only v2 durable receipt protocol for unpublished GAS candidate.
// It is not a production Apps Script deployment.
export const TRADE_V2_GAS_RECEIPTS = String.raw`
var TRADE_V2_RECEIPT_PREFIX='portfolio_sync_receipt_v2_';
function _tradeV2ReceiptInput_(params) {
  var id=String(params.operationId||'');
  if(!/^[A-Za-z0-9_-]{16,100}$/.test(id)||String(params.tradeLedgerProtocolVersion)!=='2')
    throw Error('TRADE_V2_RECEIPT_INVALID');
  var rows=JSON.parse(params.data||'[]'),intents=JSON.parse(params.intents||'[]');
  if(!Array.isArray(rows)||!Array.isArray(intents))throw Error('TRADE_INTENT_REQUIRED');
  var expected=String(params.expectedLedgerRevision||'');
  if(!/^[0-9a-f]{64}$/.test(expected))throw Error('TRADE_LEDGER_REVISION_INVALID');
  var target=_tradeV2Revision_(_tradeV2RowsFromTrades_(rows));
  var contract={tradeLedgerProtocolVersion:2,expectedLedgerRevision:expected,intents:intents};
  var signature=_portfolioSyncDigest_(JSON.stringify([
    'syncTradesV2',_tradeV2RowsFromTrades_(rows).map(_tradeV2CanonicalRow_),
    expected,intents,params.rebuildFrom||'',params.explicitEmpty||''
  ]));
  contract.operationId=id;
  contract.requestHash=signature;
  contract.targetRevision=target;
  return {id:id,kind:'syncTradesV2',key:TRADE_V2_RECEIPT_PREFIX+
    _portfolioSyncDigest_('syncTradesV2|'+id),requestHash:signature,
    targetRevision:target,contract:contract,rows:rows};
}

/**
 * Durable writer checkpoint. Called only AFTER the trading ledger has been
 * written/read-back, Snapshot rebuild has succeeded, and the source
 * fingerprint has been recorded, but BEFORE clearing pending.
 * Avoids relying on the hourly worker to revisit an already-IDLE ledger.
 */
function _tradeV2CheckpointVerified_(meta,ss,from,to) {
  if(!meta||!meta.operationId)return null; // internal production VM fixtures
  var key=TRADE_V2_RECEIPT_PREFIX+
    _portfolioSyncDigest_('syncTradesV2|'+String(meta.operationId));
  var props=PropertiesService.getScriptProperties(),
      raw=props.getProperty(key),record=raw?JSON.parse(raw):null;
  if(!record||record.kind!=='syncTradesV2'||record.state!=='STARTED'||
      record.sourceId!==ss.getId()||record.requestHash!==meta.requestHash||
      record.targetRevision!==meta.targetRevision)
    throw Error('TRADE_V2_CHECKPOINT_RECEIPT_CONFLICT');
  var sh=ss.getSheetByName(CONFIG.SHEET_TRADES);
  if(!sh||sh.getLastColumn()<14)
    throw Error('TRADE_V2_CHECKPOINT_SCHEMA_MISMATCH');
  var rows=sh.getLastRow()>1
    ? sh.getRange(2,1,sh.getLastRow()-1,14).getValues():[];
  if(_tradeV2Revision_(rows)!==record.targetRevision)
    throw Error('TRADE_V2_CHECKPOINT_REVISION_MISMATCH');
  var fingerprint=_tradeLedgerContentFingerprint_(ss);
  if(!fingerprint||props.getProperty(TRADE_LEDGER_FINGERPRINT_KEY)!==fingerprint)
    throw Error('TRADE_V2_CHECKPOINT_SOURCE_UNVERIFIED');
  record.state='SOURCE_VERIFIED';
  record.affectedFrom=String(from||'');
  record.affectedTo=String(to||'');
  record.proofFingerprint=fingerprint;
  record.verifiedAt=new Date().toISOString();
  props.setProperty(key,JSON.stringify(record));
  return record;
}
function _tradeV2ReceiptState_(input,record,ss,diagnostic) {
  function partial(code){if(diagnostic)diagnostic.code=code;return 'PARTIAL';}
  if(!record)return 'NOT_FOUND';
  if(record.id!==input.id||record.kind!=='syncTradesV2'||
     record.sourceId!==ss.getId()||record.requestHash!==input.requestHash)
    return 'CONFLICT';
  if(record.state==='FAILED')return 'FAILED';
  if(_tradeLedgerWriteUnverified_())return partial('LEDGER_WRITE_UNVERIFIED');
  if(_readPendingTradeSnapshotRebuild())return partial('SNAPSHOT_REBUILD_PENDING');
  // Snapshot workers can defer an unresolved date and clear the pending
  // marker. No receipt may attest COMPLETE while its affected range is
  // deferred. A crash before affectedFrom/To were recorded is conservative:
  // any deferred date keeps the receipt PARTIAL.
  var deferred;
  try{deferred=_readTradeSnapshotDeferredState_().dates;}
  catch(ignore){return 'UNKNOWN';}
  var from=String(record.affectedFrom||''),to=String(record.affectedTo||'');
  if(!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(from)||
     !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(to)||from>to){
    if(deferred.length)return partial('SNAPSHOT_DATES_DEFERRED');
  }else if(deferred.some(function(day){return day>=from&&day<=to;})){
    return partial('SNAPSHOT_DATES_DEFERRED');
  }
  var read=JSON.parse(handleGetTrades(ss).getContent());
  if(read.status!=='ok'||read.tradeLedgerProtocolVersion!==2)
    return 'UNKNOWN';
  if(read.ledgerRevision!==input.targetRevision)return 'CHANGED';
  // A regular synchronous successful save is COMPLETE once the readback
  // and all affected Snapshot dates have been verified above.
  if(record.state==='COMPLETE')return 'COMPLETE';
  // SOURCE_VERIFIED was durably stamped by the writer after Snapshot
  // completion, before clearing pending. Source proof and present ledger
  // must still match, and deferred/pending checks above still apply.
  if(record.state==='SOURCE_VERIFIED'){
    var props=PropertiesService.getScriptProperties();
    var fp=props.getProperty(TRADE_LEDGER_FINGERPRINT_KEY);
    return fp&&fp===record.proofFingerprint &&
      fp===_tradeLedgerContentFingerprint_(ss)?'COMPLETE':partial('COMPLETION_FINGERPRINT_UNVERIFIED');
  }
  // STARTED and PARTIAL must NOT auto-upgrade on a matching ledger hash.
  // Require a newer, writer-fingerprint-bound Snapshot worker completion
  // proof. The same v1 proof already verifies date ranges and deferred dates.
  if(record.state==='STARTED'||record.state==='PARTIAL')
    return _portfolioSyncFollowupRecovered_(record,diagnostic)?'COMPLETE':'PARTIAL';
  return 'UNKNOWN';
}
function handleTradeV2ReceiptReadOnly_(params) {
  var lock=LockService.getScriptLock(),locked=false;
  try{
    if(!lock.tryLock(1000))return jsonOk({receiptState:'BUSY',kind:'syncTradesV2'});
    locked=true;
    var input=_tradeV2ReceiptInput_(params),ss=getss(),props=PropertiesService.getScriptProperties();
    var raw=props.getProperty(input.key),record=raw?JSON.parse(raw):null;
    var diagnostic=params.includePartialReason==='1'?{}:null;
    var state=_tradeV2ReceiptState_(input,record,ss,diagnostic);
    var response={operationId:input.id,kind:input.kind,
      tradeLedgerProtocolVersion:2,tradeFxMetadataVersion:1,receiptState:state};
    if(state==='PARTIAL'&&diagnostic&&diagnostic.code)response.partialReason=diagnostic.code;
    return jsonOk(response);
  }catch(err){return jsonError('거래 v2 저장 영수증 조회 실패',{errorCode:'TRADE_V2_RECEIPT_UNAVAILABLE'});}
  finally{if(locked)lock.releaseLock();}
}
function handleTradeSyncV2WithReceipt_(params) {
  var lock=LockService.getScriptLock(),locked=false,props=null,record=null;
  try{
    lock.waitLock(30000);locked=true;
    var input=_tradeV2ReceiptInput_(params),ss=getss();
    props=PropertiesService.getScriptProperties();
    var raw=props.getProperty(input.key);
    if(raw){
      record=JSON.parse(raw);
      var state=_tradeV2ReceiptState_(input,record,ss);
      return state==='COMPLETE'?jsonOk({
        operationId:input.id,kind:'syncTradesV2',receiptState:'COMPLETE',
        tradeLedgerProtocolVersion:2,tradeFxMetadataVersion:1,
        ledgerRevision:input.targetRevision,saveState:'success',replayed:true
      }):jsonError('이전 거래 저장 완료 확인 필요',
        {errorCode:'SYNC_RECEIPT_'+state,receiptState:state});
    }
    record={sourceId:ss.getId(),kind:'syncTradesV2',id:input.id,
      requestHash:input.requestHash,targetRevision:input.targetRevision,
      state:'STARTED',at:new Date().toISOString()};
    props.setProperty(input.key,JSON.stringify(record));
    // handleSyncTrades takes the same lock in receiptLockHeld mode and
    // performs revision/intents validation before touching the source.
    var result=JSON.parse(handleSyncTrades(params.data,params.rebuildFrom||'',
      params.explicitEmpty==='1',true,input.rows,input.contract).getContent());
    // The writer may have durably stamped SOURCE_VERIFIED before the
    // wrapper got its response. Never erase that proof on a partial result.
    var checkpointRaw=props.getProperty(input.key);
    var checkpoint=checkpointRaw?JSON.parse(checkpointRaw):null;
    if(checkpoint&&checkpoint.state==='SOURCE_VERIFIED'&&
        checkpoint.requestHash===input.requestHash&&
        checkpoint.sourceId===ss.getId())record=checkpoint;
    record.affectedFrom=String(result.affectedFrom||record.affectedFrom||'');
    record.affectedTo=String(result.affectedTo||record.affectedTo||'');
    record.state=result.status==='ok'&&result.saveState!=='partial'
      ?'COMPLETE':record.state==='SOURCE_VERIFIED'?'SOURCE_VERIFIED'
      :result.saveState==='partial'?'PARTIAL':'FAILED';
    props.setProperty(input.key,JSON.stringify(record));
    if(record.state==='COMPLETE'&&_tradeV2ReceiptState_(input,record,ss)==='COMPLETE')
      return jsonOk(Object.assign({},result,{operationId:input.id,
        kind:'syncTradesV2',receiptState:'COMPLETE'}));
    return jsonError('거래 저장 또는 Snapshot 완료 미확인',{
      errorCode:'SYNC_RECEIPT_'+record.state,receiptState:record.state,
      saveState:result.saveState||'unknown'});
  }catch(err){
    return jsonError('거래 v2 저장 영수증 확인 불가',{errorCode:'TRADE_V2_RECEIPT_UNAVAILABLE'});
  }finally{if(locked)lock.releaseLock();}
}
`;
