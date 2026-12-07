// Offline review only. Never edits the pinned source or deploys to GAS.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {gitBlob, prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';

export const PC_RECEIPT_REVIEW_BASE_BLOB = 'bb3034c4689379bb8c035fe8287e8de76fe6a829';

// Only the existing read handlers and their reason-producing state checks.
const editsByFunction = [
  [
    "_portfolioSyncFollowupRecovered_",
    "_portfolioSyncReceiptState_",
    [
      [
        "function _portfolioSyncFollowupRecovered_(record) {\n  if (typeof _issue507GateInside_ !== 'undefined' && !_issue507GateInside_) return _issue507GateInvoke_('_portfolioSyncFollowupRecovered_', _portfolioSyncFollowupRecovered_, this, arguments);\n  try {\n",
        "function _portfolioSyncFollowupRecovered_(record, diagnostic) {\n  if (typeof _issue507GateInside_ !== 'undefined' && !_issue507GateInside_) return _issue507GateInvoke_('_portfolioSyncFollowupRecovered_', _portfolioSyncFollowupRecovered_, this, arguments);\n  function missing(code) { if(diagnostic)diagnostic.code=code;return false; }\n  try {\n"
      ],
      [
        "    var raw=props.getProperty(PORTFOLIO_SYNC_SNAPSHOT_COMPLETION_KEY),proof=raw?JSON.parse(raw):null;\n    if (!proof || !(Date.parse(proof.at)>Date.parse(record.at)) || proof.sourceId!==getss().getId()) return false;\n    var fingerprint=props.getProperty(TRADE_LEDGER_FINGERPRINT_KEY);\n    if (!fingerprint || fingerprint!==proof.fingerprint || fingerprint!==_tradeLedgerContentFingerprint_(getss())) return false;\n    var deferred=_readTradeSnapshotDeferredState_().dates;\n",
        "    var raw=props.getProperty(PORTFOLIO_SYNC_SNAPSHOT_COMPLETION_KEY),proof=raw?JSON.parse(raw):null;\n    if (!proof) return missing('COMPLETION_PROOF_MISSING');\n    if (!(Date.parse(proof.at)>Date.parse(record.at)) || proof.sourceId!==getss().getId())\n      return missing('COMPLETION_PROOF_NOT_CURRENT');\n    var fingerprint=props.getProperty(TRADE_LEDGER_FINGERPRINT_KEY);\n    if (!fingerprint || fingerprint!==proof.fingerprint || fingerprint!==_tradeLedgerContentFingerprint_(getss()))\n      return missing('COMPLETION_FINGERPRINT_UNVERIFIED');\n    var deferred=_readTradeSnapshotDeferredState_().dates;\n"
      ],
      [
        "    if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(from) || !/^\\d{4}-\\d{2}-\\d{2}$/.test(to) || from>to)\n      return deferred.length===0;\n    return !deferred.some(function(date){return date>=from && date<=to;});\n  } catch(ignore) {return false;}\n}\n",
        "    if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(from) || !/^\\d{4}-\\d{2}-\\d{2}$/.test(to) || from>to)\n      return deferred.length===0 || missing('SNAPSHOT_DATES_DEFERRED');\n    return !deferred.some(function(date){return date>=from && date<=to;}) || missing('SNAPSHOT_DATES_DEFERRED');\n  } catch(ignore) {return missing('FOLLOWUP_CHECK_UNAVAILABLE');}\n}\n"
      ]
    ]
  ],
  [
    "_portfolioSyncReceiptState_",
    "handleGetPortfolioSyncReceipt",
    [
      [
        "function _portfolioSyncReceiptState_(input, record) {\n  if (typeof _issue507GateInside_ !== 'undefined' && !_issue507GateInside_) return _issue507GateInvoke_('_portfolioSyncReceiptState_', _portfolioSyncReceiptState_, this, arguments);\n",
        "function _portfolioSyncReceiptState_(input, record, diagnostic) {\n  if (typeof _issue507GateInside_ !== 'undefined' && !_issue507GateInside_) return _issue507GateInvoke_('_portfolioSyncReceiptState_', _portfolioSyncReceiptState_, this, arguments);\n"
      ],
      [
        "  if (record.state !== 'COMPLETE' && !(record.state==='PARTIAL' && input.kind==='syncTrades')) return 'UNKNOWN';\n  if (input.kind === 'syncTrades' && (_tradeLedgerWriteUnverified_() || PropertiesService.getScriptProperties().getProperty(TRADE_SNAPSHOT_REBUILD_PENDING_KEY))) return 'PARTIAL';\n  var response = JSON.parse((input.kind === 'syncTrades' ? handleGetTrades() : handleGetHoldings()).getContent());\n",
        "  if (record.state !== 'COMPLETE' && !(record.state==='PARTIAL' && input.kind==='syncTrades')) return 'UNKNOWN';\n  if (input.kind === 'syncTrades') {\n    if (_tradeLedgerWriteUnverified_()) {\n      if(diagnostic)diagnostic.code='LEDGER_WRITE_UNVERIFIED';\n      return 'PARTIAL';\n    }\n    if (PropertiesService.getScriptProperties().getProperty(TRADE_SNAPSHOT_REBUILD_PENDING_KEY)) {\n      if(diagnostic)diagnostic.code='SNAPSHOT_REBUILD_PENDING';\n      return 'PARTIAL';\n    }\n  }\n  var response = JSON.parse((input.kind === 'syncTrades' ? handleGetTrades() : handleGetHoldings()).getContent());\n"
      ],
      [
        "  if (_portfolioSyncDigest_(_portfolioSyncCanonical_(input.kind, rows)) !== record.contentHash) return 'CHANGED';\n  if (record.state==='PARTIAL' && !_portfolioSyncFollowupRecovered_(record)) return 'PARTIAL';\n  return 'COMPLETE';\n",
        "  if (_portfolioSyncDigest_(_portfolioSyncCanonical_(input.kind, rows)) !== record.contentHash) return 'CHANGED';\n  if (record.state==='PARTIAL' && !_portfolioSyncFollowupRecovered_(record,diagnostic)) return 'PARTIAL';\n  return 'COMPLETE';\n"
      ]
    ]
  ],
  [
    "handleGetPortfolioSyncReceipt",
    "handlePortfolioSyncWithReceipt",
    [
      [
        "    var raw=PropertiesService.getScriptProperties().getProperty(input.key);\n    return jsonOk({operationId:input.id,kind:input.kind,receiptState:_portfolioSyncReceiptState_(input,raw?JSON.parse(raw):null),tradeFxMetadataVersion:input.kind==='syncTrades'?1:undefined});\n  } catch(err) { return jsonError('저장 완료 기록 확인 불가',{errorCode:'SYNC_RECEIPT_UNAVAILABLE'}); }\n",
        "    var raw=PropertiesService.getScriptProperties().getProperty(input.key);\n    var diagnostic=params.includePartialReason==='1'?{}:null;\n    var state=_portfolioSyncReceiptState_(input,raw?JSON.parse(raw):null,diagnostic);\n    var response={operationId:input.id,kind:input.kind,receiptState:state,tradeFxMetadataVersion:input.kind==='syncTrades'?1:undefined};\n    if(state==='PARTIAL'&&diagnostic&&diagnostic.code)response.partialReason=diagnostic.code;\n    return jsonOk(response);\n  } catch(err) { return jsonError('저장 완료 기록 확인 불가',{errorCode:'SYNC_RECEIPT_UNAVAILABLE'}); }\n"
      ]
    ]
  ],
  [
    "_tradeV2ReceiptState_",
    "handleTradeV2ReceiptReadOnly_",
    [
      [
        "function _tradeV2ReceiptState_(input,record,ss) {\n  if(!record)return 'NOT_FOUND';\n",
        "function _tradeV2ReceiptState_(input,record,ss,diagnostic) {\n  function partial(code){if(diagnostic)diagnostic.code=code;return 'PARTIAL';}\n  if(!record)return 'NOT_FOUND';\n"
      ],
      [
        "  if(record.state==='FAILED')return 'FAILED';\n  if(_tradeLedgerWriteUnverified_()||_readPendingTradeSnapshotRebuild())\n    return 'PARTIAL';\n  // Snapshot workers can defer an unresolved date and clear the pending\n",
        "  if(record.state==='FAILED')return 'FAILED';\n  if(_tradeLedgerWriteUnverified_())return partial('LEDGER_WRITE_UNVERIFIED');\n  if(_readPendingTradeSnapshotRebuild())return partial('SNAPSHOT_REBUILD_PENDING');\n  // Snapshot workers can defer an unresolved date and clear the pending\n"
      ],
      [
        "     !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(to)||from>to){\n    if(deferred.length)return 'PARTIAL';\n  }else if(deferred.some(function(day){return day>=from&&day<=to;})){\n    return 'PARTIAL';\n  }\n",
        "     !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(to)||from>to){\n    if(deferred.length)return partial('SNAPSHOT_DATES_DEFERRED');\n  }else if(deferred.some(function(day){return day>=from&&day<=to;})){\n    return partial('SNAPSHOT_DATES_DEFERRED');\n  }\n"
      ],
      [
        "    return fp&&fp===record.proofFingerprint &&\n      fp===_tradeLedgerContentFingerprint_(ss)?'COMPLETE':'PARTIAL';\n  }\n",
        "    return fp&&fp===record.proofFingerprint &&\n      fp===_tradeLedgerContentFingerprint_(ss)?'COMPLETE':partial('COMPLETION_FINGERPRINT_UNVERIFIED');\n  }\n"
      ],
      [
        "  if(record.state==='STARTED'||record.state==='PARTIAL')\n    return _portfolioSyncFollowupRecovered_(record)?'COMPLETE':'PARTIAL';\n  return 'UNKNOWN';\n",
        "  if(record.state==='STARTED'||record.state==='PARTIAL')\n    return _portfolioSyncFollowupRecovered_(record,diagnostic)?'COMPLETE':'PARTIAL';\n  return 'UNKNOWN';\n"
      ]
    ]
  ],
  [
    "handleTradeV2ReceiptReadOnly_",
    "handleTradeSyncV2WithReceipt_",
    [
      [
        "    var raw=props.getProperty(input.key),record=raw?JSON.parse(raw):null;\n    return jsonOk({operationId:input.id,kind:input.kind,\n      tradeLedgerProtocolVersion:2,tradeFxMetadataVersion:1,\n      receiptState:_tradeV2ReceiptState_(input,record,ss)});\n  }catch(err){return jsonError('거래 v2 저장 영수증 조회 실패',{errorCode:'TRADE_V2_RECEIPT_UNAVAILABLE'});}\n",
        "    var raw=props.getProperty(input.key),record=raw?JSON.parse(raw):null;\n    var diagnostic=params.includePartialReason==='1'?{}:null;\n    var state=_tradeV2ReceiptState_(input,record,ss,diagnostic);\n    var response={operationId:input.id,kind:input.kind,\n      tradeLedgerProtocolVersion:2,tradeFxMetadataVersion:1,receiptState:state};\n    if(state==='PARTIAL'&&diagnostic&&diagnostic.code)response.partialReason=diagnostic.code;\n    return jsonOk(response);\n  }catch(err){return jsonError('거래 v2 저장 영수증 조회 실패',{errorCode:'TRADE_V2_RECEIPT_UNAVAILABLE'});}\n"
      ]
    ]
  ]
];

export function composePcReceiptPartialReasonReview(baseline = prepareCloseQueueRelease().candidate) {
  assert.equal(gitBlob(baseline), PC_RECEIPT_REVIEW_BASE_BLOB, 'unexpected 9.319 review base');
  let candidate = baseline;
  for (const [name, next, edits] of editsByFunction) {
    const start = candidate.indexOf('function ' + name + '(');
    const end = candidate.indexOf('function ' + next + '(', start + 1);
    assert(start >= 0 && end > start, 'missing receipt boundary: ' + name);
    let block = candidate.slice(start, end);
    for (const [before, after] of edits) {
      assert.equal(block.split(before).length, 2, 'receipt anchor drift: ' + name);
      block = block.replace(before, () => after);
    }
    candidate = candidate.slice(0, start) + block + candidate.slice(end);
  }
  new vm.Script(candidate, {filename:'pc-receipt-partial-reason.review.gs'});
  return candidate;
}
