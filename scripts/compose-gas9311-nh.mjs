import assert from 'node:assert/strict';
import {composeGas9310Operations} from './compose-gas9310-operations.mjs';

export function composeGas9311Nh() {
  let source = composeGas9310Operations();
  function replaceOnce(before, after) {
    assert.equal(source.split(before).length, 2, 'NH source anchor mismatch');
    source = source.replace(before, () => after);
  }
  replaceOnce('    var contract=_nhProxyFutureCandidate_(today);', `    var contract;
    try { contract=_nhProxyFutureCandidate_(today); }
    catch (error) {
      if (/^NH_PROXY_[A-Z0-9_]+$/.test(String(error.message))) throw error;
      throw Error('NH_PROXY_MASTER_FETCH_OR_DECODE');
    }`);
  replaceOnce("    var body=_nhPost_('/krfuture/quote/v1/nightPeriod',{", "    var body;\n    try { body=_nhPost_('/krfuture/quote/v1/nightPeriod',{");
  replaceOnce("    },creds);\n    var head=body&&body.Output_0;", `    },creds); } catch (error) {
      var code=String(error && error.message || '');
      if (/^NH_HTTP_[1-5][0-9]{2}$/.test(code)) throw Error('NH_PROXY_NIGHT_'+code);
      throw Error('NH_PROXY_NIGHT_REQUEST_FAILED');
    }
    var head=body&&body.Output_0;`);
  replaceOnce('        result.invalidFields = invalid;', `        result.invalidFields = invalid;
        result.detailSample = {};
        ['oymd','cymd','uymd','uhms','frhm','tohm'].forEach(function(field) {
          var v=d[field];
          result.detailSample[field]=typeof v==='string' && /^[0-9:. +\\/-]{0,24}$/.test(v) ? v : null;
        });`);
  return source.replaceAll('9.310','9.311');
}
