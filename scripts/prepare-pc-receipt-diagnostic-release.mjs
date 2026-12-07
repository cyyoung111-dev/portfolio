// Offline release candidate only. This module has no deployment or network transport.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import vm from 'node:vm';
import {gitBlob,prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';
import {composePcReceiptPartialReasonReview} from './compose-pc-receipt-partial-reason-review.mjs';

export const RECEIPT_RELEASE_PIN=Object.freeze({
  appVersion:'9.319',
  rollbackVersionNumber:376,
  rollbackBlob:'bb3034c4689379bb8c035fe8287e8de76fe6a829',
  diagnosticReviewBlob:'38c1b5731d41d443f28ad87ec0cb82b2c2b2930d',
  candidateBlob:'3d23530e2c18eab077dfe35dc3d60c1eadd9e47a',
  publishedManifest:'d3e1a7ae563a44104a2ad3ee1c67495f50b82bebc5be1e2365bed5eb65241242',
  editorManifest:'f0b8e6f169658e55e134b38c4d7567cb58fb7a5e9835856427e18996be4e33ed'
});
const fence=Object.freeze({deployAuthorized:false,writerAuthorized:false,
  alwaysRequiresSeparateApproval:true,gasWrites:0,financialWrites:0,triggerChanges:0});
const dispatchAnchor="  if (!_issue507GateInside_) {\n    if (params.action === 'getNhAuthStatusProxy'";
const probeAdmission=`  if (!_issue507GateInside_ && params.action==='getPortfolioSyncReceipt'
      && params.includePartialReason==='1' && (params.kind==='syncTrades'||params.kind==='syncTradesV2'))
    return _pcReadReceiptReasonOnly_(params);
`;
const probeRoute=`// Explicit authenticated diagnostics: no admission/terminal journal write.
function _pcReadReceiptReasonOnly_(params) {
  var before=_issue507GateInside_;
  _issue507GateInside_=true;
  try {
    var props=PropertiesService.getScriptProperties();
    // Compatibility mode (no token) is not eligible for reason diagnostics.
    if (!String(props.getProperty('access_token') || '').trim() || !_isAuthorizedRequest(params))
      return jsonError('인증 실패');
    return params.kind==='syncTradesV2'
      ? handleTradeV2ReceiptReadOnly_(params,true)
      : handleGetPortfolioSyncReceipt(params,true);
  } catch(ignore) { return jsonError('저장 결과 확인 불가',{errorCode:'SYNC_RECEIPT_UNAVAILABLE'}); }
  finally { _issue507GateInside_=before; }
}
function _pcReadReceiptReasonGateOpen_() {
  // Called with the same ScriptLock as the receipt read. Do not reconcile,
  // initialize, or relax the writer gate, including when it is draining.
  try {
    var state=_issue507GateRead_(PropertiesService.getScriptProperties());
    return state.mode==='OPEN'&&Object.keys(state.active).length===0;
  } catch(ignore) { return false; }
}
`;

function once(s,old,after) {
  assert.equal(s.split(old).length,2,'PC receipt release anchor changed');
  return s.replace(old,()=>after);
}
export function preparePcReceiptDiagnosticRelease(baseline=prepareCloseQueueRelease().candidate) {
  const pin=RECEIPT_RELEASE_PIN;
  assert.equal(gitBlob(baseline),pin.rollbackBlob,'rollback 9.319 source drift');
  const review=composePcReceiptPartialReasonReview(baseline);
  assert.equal(gitBlob(review),pin.diagnosticReviewBlob,'receipt review source drift');
  let candidate=once(review,dispatchAnchor,probeAdmission+dispatchAnchor);
  candidate=once(candidate,'function _dispatchPortfolioPost_(params) {',
    probeRoute+'function _dispatchPortfolioPost_(params) {');
  candidate=once(candidate,'function handleGetPortfolioSyncReceipt(params) {',
    'function handleGetPortfolioSyncReceipt(params,readOnlyProbe) {');
  candidate=once(candidate,'    locked=true;\n    var input=_portfolioSyncReceiptInput_(params.kind,',
    "    locked=true;\n    if (readOnlyProbe&&!_pcReadReceiptReasonGateOpen_()) return jsonOk({receiptState:'BUSY'});\n    var input=_portfolioSyncReceiptInput_(params.kind,");
  candidate=once(candidate,'function handleTradeV2ReceiptReadOnly_(params) {',
    'function handleTradeV2ReceiptReadOnly_(params,readOnlyProbe) {');
  candidate=once(candidate,'    locked=true;\n    var input=_tradeV2ReceiptInput_(params),ss=getss(),props=',
    "    locked=true;\n    if (readOnlyProbe&&!_pcReadReceiptReasonGateOpen_()) return jsonOk({receiptState:'BUSY',kind:'syncTradesV2'});\n    var input=_tradeV2ReceiptInput_(params),ss=getss(),props=");
  assert.equal(gitBlob(candidate),pin.candidateBlob,'diagnostic release candidate drift');
  new vm.Script(candidate,{filename:'pc-receipt-diagnostic.release-candidate.gs'});
  return {candidate,rollback:baseline,report:{kind:'PC_RECEIPT_DIAGNOSTIC_RELEASE_CANDIDATE',
    ...pin,...fence,normalPublisherEligible:false,liveReceiptReasonVerified:false}};
}

// Evidence only. The published deployment pointer and editable HEAD are
// independent. Neither can substitute for recovery of the other.
export function verifyPcReceiptRollbackReadback(evidence) {
  const p=RECEIPT_RELEASE_PIN;
  const exact=evidence?.sameReviewedProject===true && evidence?.sameReviewedDeployment===true
    && evidence?.stableReadback===true && evidence?.publishedVersionNumber===p.rollbackVersionNumber
    && evidence?.publishedSourceBlob===p.rollbackBlob && evidence?.editorSourceBlob===p.rollbackBlob
    && evidence?.publishedManifest===p.publishedManifest && evidence?.editorManifest===p.editorManifest
    && evidence?.triggerInventoryUnchanged===true;
  return {status:exact?'EXACT_ROLLBACK_READBACK':'ROLLBACK_UNVERIFIED',...fence};
}

if (process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(preparePcReceiptDiagnosticRelease().report));
