import assert from 'node:assert/strict';
import {composeGas9311Nh} from './compose-gas9311-nh.mjs';

export function composeGas9312Nh() {
  const source = composeGas9311Nh();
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
            tradeDate:q.bday,tradeClock:q.tdtm};
        }
        results.push(result);
        continue;
      }
      // Only fixed public quote fields.`);
  replaceOnce('result.sessionOpenClock=d.frhm;result.sessionCloseClock=d.tohm;', 'result.sessionOpenClock=openClock;result.sessionCloseClock=closeClock;');
  replaceOnce('result.updateDate=d.uymd;result.updateClock=d.uhms;', 'result.updateDate=d.uymd;result.updateClock=updateClock;');

  return (source.slice(0, start) + probe + source.slice(end)).replaceAll('9.311', '9.312');
}
