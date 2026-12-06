import assert from 'node:assert/strict';
import {prepareNavEffectiveDate9321Review} from './prepare-gas9321-nav-effective-date-review.mjs';
import {prepareHistoryFx9321Review,HISTORY_FX_9321_BASE_BLOB} from './prepare-gas9321-history-fx-review.mjs';
import {assertHistoryFxCandidate} from './check-gas9319-history-fx-candidate.mjs';

const {candidate:base}=prepareNavEffectiveDate9321Review();
const {candidate,manifest}=prepareHistoryFx9321Review({base});
assert.equal(manifest.baseBlob,HISTORY_FX_9321_BASE_BLOB);
assert.equal(manifest.route,'getHistorySource');
assert.equal(manifest.publishAuthorized,false);
assert.equal(manifest.activationAuthorized,false);
assert.equal(manifest.liveCalls,0);
assert.equal(manifest.financeWrites,0);
assert.notEqual(manifest.candidateBlob,manifest.baseBlob);
assert.equal(prepareHistoryFx9321Review().manifest.candidateBlob,manifest.candidateBlob);
assert.throws(()=>prepareHistoryFx9321Review({base:base+'\n// drift'}),/exact NAV-corrected/);
assert.throws(()=>prepareHistoryFx9321Review({base:candidate}),/exact NAV-corrected/);
const {read,proof,kr,us}=assertHistoryFxCandidate(candidate,base);
const reference=read();
const incomplete=read({rates:[]});
const clean=x=>x.snapshots.map(({valuationAttribution,...unmodified})=>unmodified);
assert.deepEqual(clean(incomplete),clean(reference),'all legacy snapshot fields must match');
assert.equal(incomplete.snapshots[0].valuationAttribution,undefined);
assert.equal(incomplete.sourceSummary.valuationAttributionCoverage.EXACT_FX_MISSING_OR_CONFLICT,1);
const wrongValue=read({rows:[kr,us.map((v,i)=>[6,7].includes(i)?v+1:v)]});
assert.equal(wrongValue.snapshots[0].pnl,reference.snapshots[0].pnl+1,'do not overwrite the authoritative value');
assert.equal(wrongValue.sourceSummary.valuationAttributionCoverage.KRW_TOTAL_MISMATCH,1);
assert.equal(wrongValue.snapshots[0].valuationAttribution,undefined);
assert.equal(proof([{date:'2026-12-04',rate:1321}],'2026-12-07'),null,'an open date does not inherit a stale fixing');
assert.equal(proof([{date:'2026-12-04',rate:1321},{date:'2026-12-04',rate:1322}],'2026-12-06'),null,'a weekend does not mask a conflicted fixing');
for(const rawFx of [
  [['날짜','통화','환율'],['2026-12-03','USD',1390],['2026-12-03','USD',1390]],
  [['날짜','통화','환율'],['2026-12-03','USD',1390],['2026-12-03','USD','']],
  [['날짜','통화','환율'],['2026-12-03','USD','1390']],
  [['날짜','통화','종가'],['2026-12-03','USD',1390]],
]){
  const unverified=read({rawFx});
  assert.deepEqual(clean(unverified),clean(reference));
  assert.equal(unverified.snapshots[0].valuationAttribution,undefined);
  assert.equal(unverified.sourceSummary.valuationAttributionCoverage.EXACT_FX_MISSING_OR_CONFLICT,1);
}
console.log('PASS: 9.321 NAV-pinned review, inherited reader regression, legacy parity, missing/holiday FX and release rejection');
