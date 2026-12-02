import assert from 'node:assert/strict';
import {composeGas9311Nh} from './compose-gas9311-nh.mjs';

export function composeGas9312Nh() {
  let source = composeGas9311Nh();
  const nightStart = source.indexOf('function _nhProxyNightReference_(');
  const nightEnd = source.indexOf('\n// One-time operational bootstrap:', nightStart);
  assert.ok(nightStart >= 0 && nightEnd > nightStart);
  const night = source.slice(nightStart, nightEnd);
  const earlyProbe = night
    .replace('diagnosticOnly?(kst.minutes<480', 'diagnosticOnly?(kst.minutes<360')
    .replace('kst.minutes<480||kst.minutes>=780)return', 'kst.minutes<360||kst.minutes>=780)return')
    .replace("  if(diagnosticOnly&&!_nhValidTokenRecord_(props.getProperty('NHPLUG_AUTH_RECORD_V1'),\n      _nhTokenScope_(creds)))", "  var cachedToken=diagnosticOnly?_nhValidTokenRecord_(props.getProperty('NHPLUG_AUTH_RECORD_V1'),\n      _nhTokenScope_(creds)):null;\n  if(diagnosticOnly&&!cachedToken)")
    .replaceAll('prior=cache.get(key)', 'prior=diagnosticOnly?null:cache.get(key)')
    .replace("    try { body=_nhPost_('/krfuture/quote/v1/nightPeriod',{", '    var input={')
    .replace('    },creds); } catch (error) {', `    };
    try {
      if(diagnosticOnly) {
        if(Number(cachedToken.expiresAt)<=Date.now()+60000)throw Error('NH_PROXY_TOKEN_NOT_CACHED');
        body=_nhJson_('https://api.nhplug.com:8443/krfuture/quote/v1/nightPeriod',{
          method:'post',contentType:'application/json; charset=UTF-8',
          followRedirects:false,muteHttpExceptions:true,
          headers:{Authorization:'Bearer '+cachedToken.token,'x-client-id':creds.key,'x-client-secret':creds.secret},
          payload:JSON.stringify({Input_0:input})
        });
      } else {
        body=_nhPost_('/krfuture/quote/v1/nightPeriod',input,creds);
      }
    } catch (error) {`)
    .replace("      if (/^NH_HTTP_", "      if (code==='NH_PROXY_TOKEN_NOT_CACHED') throw error;\n      if (/^NH_HTTP_")
    .replace('    cache.put(key,JSON.stringify(output)', '    if(!diagnosticOnly)cache.put(key,JSON.stringify(output)')
    .replace('// Narrow daytime verification after the 06:00 capture.', '// Verify the 06:00 reference after the night session.');
  assert.notEqual(night, earlyProbe);
  source = source.slice(0, nightStart) + earlyProbe + source.slice(nightEnd);
  const start = source.indexOf('function handleGetNhCmeQuoteProbe(params)');
  assert.ok(start >= 0);
  const nextFunction = source.indexOf('\nfunction ', start + 1);
  const end = nextFunction < 0 ? source.length : nextFunction;
  assert.ok(end > start);
  let probe = source.slice(start, end);

  function replaceOnce(before, after) {
    assert.equal(probe.split(before).length, 2);
    probe = probe.replace(before, () => after);
  }

  replaceOnce('  function positive(n) {', String.raw`  function detailClock(raw) {
    if (typeof raw !== 'string') return null;
    var value = raw.trim();
    if (/^\d{4}$/.test(value)) value += '00';
    return clock(value) ? value : null;
  }
  function positive(n) {`);

  replaceOnce("      if (!clock(d.uhms)) invalid.push('uhms');\n      if (!clock(d.frhm)) invalid.push('frhm');\n      if (!clock(d.tohm)) invalid.push('tohm');", `      var updateClock=detailClock(d.uhms),openClock=detailClock(d.frhm),closeClock=detailClock(d.tohm);
      if (!updateClock) invalid.push('uhms');
      if (!openClock) invalid.push('frhm');
      if (!closeClock) invalid.push('tohm');`);

  replaceOnce('        results.push(result);\n        continue;\n      }\n      // Only fixed public quote fields.', `        // The current endpoint has already matched the exact exchange and contract.
        // Preserve its public values while the separate session dates are unresolved.
        if (invalid.length===1 && invalid[0]==='sessionOrder' && positive(q.pcls)) {
          result.quoteSample={last:Number(q.last),previousClose:Number(q.pcls),
            tradeDate:q.bday,tradeClock:q.tdtm,
            previousBusinessDate:day(d.pymd)?d.pymd:null,
            minimumTick:positive(d.pinc)?Number(d.pinc):null,
            priceIndicator:typeof q.pind==='string'&&/^[0-9A-L]$/.test(q.pind)?q.pind:null,
            adjustValue:positive(d.adjv)?Number(d.adjv):null,
            reportedChange:typeof q.diff==='number'&&isFinite(q.diff)?q.diff:null,
            reportedPercent:typeof q.rate==='number'&&isFinite(q.rate)?q.rate:null,
            reportedSign:typeof q.sign==='string'&&/^[0-9]$/.test(q.sign)?q.sign:null};
        }
        results.push(result);
        continue;
      }
      // Only fixed public quote fields.`);
  replaceOnce('result.sessionOpenClock=d.frhm;result.sessionCloseClock=d.tohm;', 'result.sessionOpenClock=openClock;result.sessionCloseClock=closeClock;');
  replaceOnce('result.updateDate=d.uymd;result.updateClock=d.uhms;', 'result.updateDate=d.uymd;result.updateClock=updateClock;');

  return (source.slice(0, start) + probe + source.slice(end)).replaceAll('9.311', '9.312');
}
