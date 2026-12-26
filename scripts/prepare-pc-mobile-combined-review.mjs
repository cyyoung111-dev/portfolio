// Offline review only. All inputs must match the individually reviewed bytes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {gitBlob,prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';
import {RECEIPT_RELEASE_PIN,preparePcReceiptDiagnosticRelease} from './prepare-pc-receipt-diagnostic-release.mjs';
import {preparePcMobileStoredPriceRead} from './prepare-pc-mobile-stored-price-read.mjs';
import {composePcMobileStoredPriceWebReview} from './compose-pc-mobile-stored-price-web-review.mjs';

export const COMBINED_PINS=Object.freeze({
 baseline:RECEIPT_RELEASE_PIN.rollbackBlob,
 price:'24fc3c83190fc3036bf881b2fb22eaba175d2b9a',
 receipt:RECEIPT_RELEASE_PIN.candidateBlob,
 receiptWeb:'51281025dcffcca364223d36d9878e2315ed63c8',
 receiptWebProtectedTail:'42f7f5ddc46d2f73964ad823f7bc7061e66a03f8',
});
const POST='function doPost(e) {',GET='function doGet(e) {',DISPATCH='function _dispatchPortfolioPost_(params) {';
const MARKER="  if (!_issue507GateInside_) {\n    if (params.action === 'getNhAuthStatusProxy'";
const RECEIPT_HELPER='// Explicit authenticated diagnostics: no admission/terminal journal write.';
const COMBINED_FLAG='receiptReasonAvailable';

function once(s,key,next) {
  const first=s.indexOf(key);
  assert.ok(first>=0&&s.indexOf(key,first+key.length)===-1,'combined candidate anchor count changed');
  return s.slice(0,first)+next+s.slice(first+key.length);
}
function region(s,start,end) {
  const a=s.indexOf(start),b=s.indexOf(end,a+start.length);
  assert(a>=0&&b>a&&s.indexOf(start,a+start.length)===-1&&s.indexOf(end,b+end.length)===-1,
    'combined candidate boundary changed');
  return s.slice(a,b);
}
export function mergePcMobileReadCandidates(base,price,receipt) {
  assert.equal(gitBlob(base),COMBINED_PINS.baseline,'baseline bytes changed');
  assert.equal(gitBlob(price),COMBINED_PINS.price,'price bytes changed');
  assert.equal(gitBlob(receipt),COMBINED_PINS.receipt,'receipt bytes changed');
  const baseGet=region(base,GET,POST);
  const priceGet=once(region(price,GET,POST),"{available:true}","{available:true,"+COMBINED_FLAG+":true,holdingsReceiptAvailable:true}");
  assert.equal(region(receipt,GET,POST),baseGet,'receipt unexpectedly touches GET');
  const left=region(price,POST,DISPATCH), right=region(receipt,POST,DISPATCH);
  const ordinary=region(base,POST,DISPATCH);
  const branchStart="  if (!_issue507GateInside_ && params.action==='getPortfolioSyncReceipt'";
  const receiptBranch=region(right,branchStart,MARKER);
  const receiptHelpers=right.slice(right.indexOf(RECEIPT_HELPER));
  assert.ok(receiptHelpers.startsWith(RECEIPT_HELPER));
  assert.equal(once(once(right,receiptBranch,''),receiptHelpers,''),ordinary,
    'receipt ordinary POST dispatch changed');
  const priceHelperAt=left.indexOf('// Stored prices are a display-only view');
  assert.ok(priceHelperAt>0);
  const reject="    if (duplicateField) return _storedPriceJson_('error',{errorCode:'INVALID_REQUEST'});\n";
  const acceptedReceiptBranch=once(receiptBranch,"params.kind==='syncTrades'||params.kind==='syncTradesV2'",
    "params.kind==='syncTrades'||params.kind==='syncTradesV2'||params.kind==='syncHoldings'");
  const safeReceiptBranch=once(acceptedReceiptBranch,
    '    return _pcReadReceiptReasonOnly_(params);\n',
    '  {\n'+reject+'    return _pcReadReceiptReasonOnly_(params);\n  }\n');
  let pinnedHelpers=once(receiptHelpers,
    "    var props=PropertiesService.getScriptProperties();\n    // Compatibility mode (no token) is not eligible for reason diagnostics.\n    if (!String(props.getProperty('access_token') || '').trim() || !_isAuthorizedRequest(params))",
    "    // One strict credential read; compatibility mode is not eligible.\n    if (!_nhProxyAuthenticated_(params))");
  pinnedHelpers=once(pinnedHelpers,"    return params.kind==='syncTradesV2'",
    `    if (params.kind==='syncHoldings' && (
      Object.keys(params).some(function(k){return ['action','accessToken','kind','operationId','includePartialReason','data','rebuildFrom','explicitEmpty'].indexOf(k)===-1;})
      || typeof params.data!=='string' || !params.data || params.data.length>250000
    )) return _storedPriceJson_('error',{errorCode:'INVALID_REQUEST'});
    return params.kind==='syncTradesV2'`);
  const post=once(left,MARKER,safeReceiptBranch+MARKER)+pinnedHelpers;
  let candidate=once(once(receipt,baseGet,priceGet),right,post);
  const originalCandidate=candidate;
  candidate=once(candidate,
    "    var input=_portfolioSyncReceiptInput_(params.kind,params.operationId,params.data||'[]',params.rebuildFrom,params.explicitEmpty);",
    `    if (readOnlyProbe&&params.kind==='syncHoldings') {
      var rows=JSON.parse(params.data);
      if (!Array.isArray(rows)||rows.length>2000||rows.some(function(r){return !r||typeof r!=='object'||Array.isArray(r);}))
        return _storedPriceJson_('error',{errorCode:'INVALID_REQUEST'});
    }
    var input=_portfolioSyncReceiptInput_(params.kind,params.operationId,params.data||'[]',params.rebuildFrom,params.explicitEmpty);`);
  candidate=once(candidate,
    '    var raw=PropertiesService.getScriptProperties().getProperty(input.key);\n    var diagnostic=',
    `    var raw=PropertiesService.getScriptProperties().getProperty(input.key);
    if (readOnlyProbe&&input.kind==='syncHoldings'&&raw) {
      var r=JSON.parse(raw);
      if (r&&r.requestHash===input.requestHash&&r.kind===input.kind&&r.id===input.id&&r.state==='COMPLETE') {
        if (r.contentHash!==input.contentHash)
          return jsonOk({operationId:input.id,kind:input.kind,receiptState:'CONFLICT'});
        var ss=getss();
        if (r.sourceId===ss.getId()) {
          var sh=ss.getSheetByName(CONFIG.SHEET_HOLD);
          if (!sh||sh.getLastRow()<1||sh.getLastRow()>2001||sh.getLastColumn()<6||sh.getLastColumn()>20)
            return jsonOk({operationId:input.id,kind:input.kind,receiptState:'UNKNOWN'});
        }
      }
    }
    var diagnostic=`);

  // Outside GET/POST admission, the price candidate may not change any code.
  assert.equal(once(once(price,region(price,GET,POST),baseGet),left,ordinary),base);
  // All unrelated receipt changes remain exactly as independently reviewed.
  assert.equal(once(once(originalCandidate,priceGet,baseGet),post,right),receipt);
  new vm.Script(candidate,{filename:'pc-mobile-combined-review.gs'});
  return candidate;
}
export function composePcReceiptWebCombinedReview(source=fs.readFileSync('reference/muse-review/views_history.receipt-baseline.js.txt','utf8')) {
  // Preserve the historical exact receipt release composition. The current
  // chart may evolve independently, but the reviewed diagnostic tail must not.
  const current=fs.readFileSync('src/web/views/views_history.js','utf8');
  assert.equal(gitBlob(current.slice(current.indexOf('async function diagnosePortfolioReceiptsReadOnly() {'))),COMBINED_PINS.receiptWebProtectedTail,'current receipt diagnostics changed');
  assert.equal(gitBlob(source),COMBINED_PINS.receiptWeb,'receipt browser baseline drift');
  // The read-only chart revision does not modify the previously reviewed receipt tail.
  assert.equal(gitBlob(source.slice(source.indexOf('async function diagnosePortfolioReceiptsReadOnly() {'))),COMBINED_PINS.receiptWebProtectedTail,'receipt diagnostics protected tail changed');
  const before=region(source,'async function diagnosePortfolioReceiptsReadOnly() {','let _pcFailedTradeReceiptRepairBusy=');
  let part=once(before,
    "      && typeof r.id === 'string' && r.id.length > 0 && r.params",
    `      && typeof r.id === 'string' && /^[A-Za-z0-9_-]{16,100}$/.test(r.id)
      && r.params && typeof r.params === 'object' && !Array.isArray(r.params)`);
  part=once(part,
    "  status.textContent = '서버 저장 결과를 읽기 전용으로 확인 중...';",
    `  status.textContent = '서버 저장 결과를 읽기 전용으로 확인 중...';
  if (!getGsheetAccessToken()) {
    status.textContent = '접속 인증 정보가 없어 읽기 전용 저장 진단을 하지 않았습니다.';
    return;
  }
  const epoch = typeof _gsSettingsLoadEpoch === 'number' ? _gsSettingsLoadEpoch : null;
  const marker = await requestJsonWithPolicy(
    buildGsheetActionUrl('getWriterGateStatus', {storedPriceRead:'1'}, target),
    {targetUrl:target, generation, timeoutMs:7000, retry:0, preserveError:true, waitForBody:true,
      action:'receiptReadCapability', fetchOptions:{cache:'no-store'}});
  if (typeof isGsheetConnectionCurrent === 'function'
      && !isGsheetConnectionCurrent(target, generation)) {
    status.textContent = '연결이 변경되어 조회를 중단했습니다.';
    return;
  }
  if (marker?.status !== 'ok' || marker?.priceReadProtocol !== 'portfolio-stored-price-read-v1'
      || marker?.available !== true || marker?.receiptReasonAvailable !== true) {
    status.textContent = '읽기 전용 저장 진단을 지원하지 않는 서버입니다. 미저장 자료는 유지했습니다.';
    return;
  }`);
  part=once(part,'    try {\n      // GAS getPortfolioSyncReceipt',
    `    if (record.action === 'syncHoldings' && (marker.holdingsReceiptAvailable !== true || epoch === null)) {
      result.push('보유자료 저장: 읽기 전용 진단 미지원');
      continue;
    }
    const recordSig = JSON.stringify(record);
    const unchanged = () => document.getElementById('portfolioReceiptDiagnosis') === status
      && (record.action !== 'syncHoldings' || (_gsSettingsLoadEpoch === epoch
        && Object.values(_readPortfolioRecoveryReceipts()?.[target] || {}).some(r => JSON.stringify(r) === recordSig)));
    if (!unchanged()) {
      if (document.getElementById('portfolioReceiptDiagnosis') === status)
        status.textContent = '조회 중 로컬 상태가 변경되어 저장 결과를 표시하지 않았습니다.';
      return;
    }
    try {
      // GAS getPortfolioSyncReceipt`);
  part=once(part,'      const identityOk = response?.operationId === record.id',
    `      if (!unchanged()) {
        if (document.getElementById('portfolioReceiptDiagnosis') === status)
          status.textContent = '조회 중 로컬 상태가 변경되어 저장 결과를 표시하지 않았습니다.';
        return;
      }
      const identityOk = response?.operationId === record.id`);
  part=once(part,
    "        ...(record.params || {}), kind:record.action, operationId:record.id, includePartialReason:'1'",
    `        ...Object.fromEntries([
          'data','rebuildFrom','explicitEmpty',...(record.action === 'syncHoldings' ? []
            : ['tradeLedgerProtocolVersion','intents','expectedLedgerRevision'])
        ].filter(k=>Object.hasOwn(record.params,k)).map(k=>[k,record.params[k]])),
        kind:record.action, operationId:record.id, includePartialReason:'1'`);
  part=once(part,
    "      const partialDetail = state === 'PARTIAL' && ['syncTrades','syncTradesV2'].includes(record.action)\n        ? await _readPartialPortfolioTradeReceiptLedger_(record, target, generation) : '';\n",
    "      // Do not query the legacy getTrades endpoint; it is not verified read-only.\n");
  part=once(part," + (partialDetail ? ' (' + partialDetail + ')' : '')","");
  let result=once(source,before,part);
  const legacy=region(result,'let _partialStoredPricePreviewBusy = false;',
    'async function diagnosePortfolioReceiptsReadOnly() {');
  result=once(result,legacy,`async function previewPartialPortfolioStoredPricesReadOnly() {
  const status = document.getElementById('portfolioPartialStoredPriceStatus');
  if (status) status.textContent = '⚠️ 저장값 미표시: 거래원장 일치를 안전하게 검증할 수 없어 이 조회를 중지했습니다.';
}

`);
  result=once(result,
    '<button type="button" data-status-action="portfolio-partial-stored-prices" class="btn-purple-sm">서버 저장값 보기 · 읽기 전용</button>',
    '<button type="button" disabled class="btn-purple-sm">서버 저장값 보기 · 검증 대기</button>');
  result=once(result,'id="portfolioPartialStoredPriceStatus" role="status" class="gsheet-copy">조회 전입니다.',
    'id="portfolioPartialStoredPriceStatus" role="status" class="gsheet-copy">⚠️ 거래원장 일치 검증을 확인하기 전까지 이 조회는 사용할 수 없습니다.');

  new vm.Script(result,{filename:'pc-mobile-combined-receipt-ui-review.js'});
  return result;
}
export function preparePcMobileCombinedReview({baseline=prepareCloseQueueRelease().candidate}={}) {
  assert.equal(gitBlob(baseline),COMBINED_PINS.baseline);
  const price=preparePcMobileStoredPriceRead(baseline).candidate;
  const receipt=preparePcReceiptDiagnosticRelease(baseline).candidate;
  const candidate=mergePcMobileReadCandidates(baseline,price,receipt);
  const webPrice=composePcMobileStoredPriceWebReview();
  const webReceipt=composePcReceiptWebCombinedReview();
  return {candidate,webPrice,webReceipt,rollback:baseline,manifest:Object.freeze({
    kind:'PC_MOBILE_COMBINED_READ_REVIEW',...COMBINED_PINS,
    candidate:gitBlob(candidate),webPrice:gitBlob(webPrice),webReceipt:gitBlob(webReceipt),
    reviewOnly:true,deployAuthorized:false,normalPublisherEligible:false,liveCalls:0,
    gasWrites:0,financialWrites:0,triggerChanges:0,saveStateResolved:false
  })};
}
