import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {composeGas9307Portfolio} from './compose-gas9307-portfolio.mjs';

// Keep the exact published 9.307 reproducible for rollback and release comparison.
export function composeGas9308Cme() {
  const parent = composeGas9307Portfolio();
  const blob = createHash('sha1').update('blob ' + Buffer.byteLength(parent) + '\0').update(parent).digest('hex');
  assert.equal(blob, '038b8ac9164b11abce73b2853ece3dafde9a2920');
  const start = parent.indexOf("      if(d.cur1!=='USD'");
  const end = parent.indexOf('      // Only fixed public quote fields.', start);
  assert(start >= 0 && end > start);
  const checks = `      var invalid = [];
      if (d.cur1 !== 'USD') invalid.push('cur1');
      if (d.zymd !== item.expiry) invalid.push('zymd');
      if (!day(d.oymd)) invalid.push('oymd');
      if (!day(d.cymd)) invalid.push('cymd');
      if (day(d.oymd) && day(d.cymd) && d.oymd > d.cymd) invalid.push('sessionOrder');
      if (!day(d.uymd)) invalid.push('uymd');
      if (!clock(d.uhms)) invalid.push('uhms');
      if (!clock(d.frhm)) invalid.push('frhm');
      if (!clock(d.tohm)) invalid.push('tohm');
      if (invalid.length) {
        result.status = 'DETAIL_OR_CLOCK_SHAPE_UNVERIFIED';
        result.invalidFields = invalid;
        results.push(result);
        continue;
      }
`;
  return (parent.slice(0, start) + checks + parent.slice(end)).replaceAll('9.307','9.308');
}
