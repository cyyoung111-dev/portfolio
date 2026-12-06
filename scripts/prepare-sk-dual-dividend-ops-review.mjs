import assert from 'node:assert/strict';
import vm from 'node:vm';
import {gitBlob} from './prepare-gas9319-close-queue-release.mjs';
import {prepareSkDualDividendReadReview} from './prepare-sk-dual-dividend-gas-review.mjs';
import {assertGasReleaseReady} from './deploy-gas.mjs';

export const ACTION = 'diagnoseSkDualDividendReadReview';
const BASE = '87b72e1fb6f5d94bf7034df4813c786c2c4b724b';
const OUT = 'acfd33858e5d712b243665dd38e4c54db0c7305d';
const POST = 'function doPost(e) {';
const GET = 'function doGet(e) {';
const CLIENT = String.raw`
function _skDualDivReviewJson_(value) {
  // The generic JSON helpers enter the production execution gate.
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}
function _skDualDividendBoundedReadPost_(event) {
  var denied = function() { return _skDualDivReviewJson_({ok:false,error:'SK_DUAL_READ_REVIEW_NOT_AUTHORIZED'}); };
  try {
    var body = event && event.postData;
    if ((event.queryString != null && event.queryString !== '') || !body || !/^application\/x-www-form-urlencoded(?:;\s*charset=utf-8)?$/i.test(String(body.type || '')) ||
        typeof body.contents !== 'string' || body.contents.length > 8192) return denied();
    var params = Object.create(null);
    var pairs = body.contents.split('&');
    if (pairs.length !== 3) return denied();
    for (var i = 0; i < pairs.length; i++) {
      var part = pairs[i], idx = part.indexOf('=');
      if (idx <= 0) return denied();
      var key = decodeURIComponent(part.slice(0,idx).replace(/\+/g,' '));
      if (['action','operation','accessToken'].indexOf(key) < 0 || key in params) return denied();
      params[key] = decodeURIComponent(part.slice(idx+1).replace(/\+/g,' '));
    }
    if (params.action !== 'diagnoseSkDualDividendReadReview' || params.operation !== 'sk-pair-read-only' ||
        typeof params.accessToken !== 'string' || !params.accessToken) return denied();
    var props = PropertiesService.getScriptProperties();
    var token = String(props.getProperty('access_token') || '').trim();
    if (!token || token.length !== params.accessToken.length) return denied();
    var mismatch = 0;
    for (var j=0; j<token.length; j++) mismatch |= token.charCodeAt(j) ^ params.accessToken.charCodeAt(j);
    if (mismatch !== 0) return denied();
    var raw = String(props.getProperty('sk_dual_read_review_expires_utc') || '');
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.000Z$/.test(raw)) return denied();
    var expires = Date.parse(raw), now = Date.now();
    if (!isFinite(expires) || new Date(expires).toISOString() !== raw ||
        expires <= now || expires - now > 600000) return denied();
    var result = _runSkDualDividendReadForOperator_();
    var allow = ['BUSY','KEY_UNAVAILABLE','SOURCE_UNVERIFIED','LISTING_UNVERIFIED',
      'LISTING_IDENTITY_CONFLICT','DIVIDEND_PAGE_UNVERIFIED','TARGET_EVENT_NOT_FOUND',
      'TARGET_IDENTITY_UNVERIFIED','TARGET_EVENT_CONFLICT','PAIR_NOT_OBSERVED','BOTH_MATCH_DISCLOSURE'];
    var status = result && result.financialWrites === 0 && allow.indexOf(result.status) >= 0 ?
      result.status : 'SOURCE_UNVERIFIED';
    return _skDualDivReviewJson_({ok:true,skDualDividendRead:{status:status,financialWrites:0}});
  } catch (_) { return denied(); }
}
`;

function insert(base,before,after){
  assert.equal(base.split(before).length,2,'unique insertion anchor required');
  return base.replace(before,after);
}
export function prepareSkDualDividendOpsReview({base=prepareSkDualDividendReadReview().candidate}={}) {
  assert.equal(gitBlob(base),BASE,'exact merged SK review artifact required');
  assert.ok(!base.includes(ACTION),'duplicate operator route');
  let candidate=insert(base,GET,GET+
    "\n  if (e && e.parameter && e.parameter.action === '"+ACTION+"') return _skDualDivReviewJson_({ok:false,error:'SK_DUAL_READ_REVIEW_POST_ONLY'});");
  candidate=insert(candidate,'  if (!_issue507GateInside_) {\n    if (params.action === \'getNhAuthStatusProxy\'',
    "  if (params.action === '"+ACTION+"') return _skDualDividendBoundedReadPost_(e);\n"+
    "  if (!_issue507GateInside_) {\n    if (params.action === 'getNhAuthStatusProxy'");
  assert.equal(candidate.split(POST).length,2,'unique POST route required');
  candidate=insert(candidate,'function runSkDualDividendReadReview() {','function _runSkDualDividendReadForOperator_() {');
  candidate+='\n'+CLIENT;
  assert.equal(gitBlob(candidate),OUT,'exact diagnostic review output required');
  new vm.Script(candidate,{filename:'sk-dual-dividend-ops-review.gs'});
  assert.throws(()=>assertGasReleaseReady(candidate),/GAS_RELEASE_(?:UNREVIEWED_VERSION|SOURCE_NOT_APPROVED)/);
  return {candidate,manifest:Object.freeze({reviewOnly:true,baseBlob:BASE,candidateBlob:OUT,
    publishAuthorized:false,activationAuthorized:false,liveCalls:0,financialWrites:0})};
}
