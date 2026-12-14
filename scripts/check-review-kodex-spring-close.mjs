import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DATES, EVIDENCE, SOURCE_TAG, reviewKodexSpringClose as review} from './review-kodex-spring-close.mjs';

const qty = 1, cost = 11000; // synthetic fixture only
const fixture = () => ({
  issuer: {...EVIDENCE, rows: DATES.map(([date, , , close]) => ({date, close, volume: 12345}))},
  prices: [{date:'2026-02-23', code:102970, price:29310, source:'KRX'}],
  snapshots: DATES.map(([date, carry, old]) => [date, '102970', 'KODEX 증권', qty, cost, cost,
    old, old, old-cost, Number(((old-cost)/cost*100).toFixed(2)), 'KRX_CARRY@'+carry, '']),
});
let checks = 0;
const check = (name, run) => {try { run(); checks++; } catch (e) { throw new Error(name, {cause:e}); }};
const reject = (name, change, error) => check(name, () => {
  const f = fixture(); change(f); assert.throws(() => review(f), new RegExp('KODEX_SPRING_'+error));
});
check('exact fixture: all 18 snapshots and only the 17 missing prices', () => {
  const f=fixture(), original=structuredClone(f);
  const p=review(f);
  assert.deepEqual(f,original);
  assert.equal(p.priceInserts.length,17);
  assert.equal(p.snapshotPatches.length,18);
  assert.equal(p.liveWrites,0);
  assert.equal(p.liveAuthorized,false);
  assert.equal(p.issuerIsExchangeFeed,false);
  assert.deepEqual(p.snapshotPatches[0].after,[20410,20410,9410,85.55,SOURCE_TAG]);
  assert.equal(p.snapshotPatches[0].before[0],19645);
  assert.equal(p.priceInserts.some(r=>r.date==='2026-02-23'),false);
  assert.equal(p.snapshotPatches.find(r=>r.date==='2026-02-23').after[4],'KRX');
  assert.ok(p.snapshotPatches.every(x=>x.fields==='G:K'&&/^[a-f0-9]{64}$/.test(x.expectedPreimageHash)));
  assert.ok(p.protectedFields.includes('A:F')&&p.protectedFields.includes('L')&&p.protectedFields.includes('queue'));
});
check('ignores unrelated instruments and dates', () => {
  const f=fixture(), baseline=review(f);
  f.prices.push({date:'2026-02-02',code:'000660',price:500000,source:'KRX'});
  f.snapshots.push(['2026-02-02','000660'],['2026-01-30','102970']);
  assert.deepEqual(review(f),baseline);
});
reject('wrong issuer product',f=>{f.issuer.issuerProductId='2ETF16';},'ISSUER_IDENTITY');
reject('mislabeled as exchange feed',f=>{f.issuer.sourceIsExchangeFeed=true;},'ISSUER_IDENTITY');
reject('NAV column',f=>{f.issuer.section='NAV';},'ISSUER_IDENTITY');
reject('changed evidence file hash',f=>{f.issuer.workbookSha256='0'.repeat(64);},'ISSUER_IDENTITY');
reject('quotation list incomplete',f=>{f.issuer.rows.pop();},'ISSUER_SCOPE');
reject('quotation duplicate',f=>{f.issuer.rows[1]=f.issuer.rows[0];},'ISSUER_ROW');
reject('zero reported volume',f=>{f.issuer.rows[0].volume=0;},'ISSUER_ROW');
reject('unapproved market close',f=>{f.issuer.rows[0].close=20357;},'ISSUER_DATE_OR_CLOSE');
reject('unapproved date',f=>{f.issuer.rows[0].date='2026-02-01';},'ISSUER_DATE_OR_CLOSE');
reject('new exact price is scope drift',f=>{f.prices.push({date:'2026-02-02',code:'102970',price:20410,source:'KRX'});},'PRICE_SCOPE_DRIFT');
reject('missing sole existing anchor',f=>{f.prices.pop();},'PRICE_SCOPE_DRIFT');
reject('duplicate existing anchor',f=>{f.prices.push(f.prices[0]);},'PRICE_SCOPE_DRIFT');
reject('conflicting existing close',f=>{f.prices[0].price++;},'EXISTING_PRICE_CONFLICT');
reject('unknown anchor provenance',f=>{f.prices[0].source='MANUAL';},'EXISTING_PRICE_CONFLICT');
reject('duplicate snapshot',f=>{f.snapshots.push(f.snapshots[0]);},'SNAPSHOT_SCOPE');
reject('missing snapshot',f=>{f.snapshots.pop();},'SNAPSHOT_SCOPE');
reject('manual snapshot preserved',f=>{f.snapshots[0][10]='MANUAL';},'SNAPSHOT_PREIMAGE_DRIFT');
reject('changed carry date',f=>{f.snapshots[0][10]='KRX_CARRY@2026-01-29';},'SNAPSHOT_PREIMAGE_DRIFT');
reject('holding quantity changed',f=>{f.snapshots[0][3]=2;},'SNAPSHOT_PREIMAGE_DRIFT');
reject('buy cost arithmetic changed',f=>{f.snapshots[0][4]++;},'SNAPSHOT_PREIMAGE_DRIFT');
reject('old evaluation changed',f=>{f.snapshots[0][7]++;},'SNAPSHOT_PREIMAGE_DRIFT');
reject('old profit changed',f=>{f.snapshots[0][8]++;},'SNAPSHOT_PREIMAGE_DRIFT');
reject('old rate changed',f=>{f.snapshots[0][9]++;},'SNAPSHOT_PREIMAGE_DRIFT');
if (process.argv[2]) {
  check('private operand validation prints counts only', () => {
    const p=review(JSON.parse(readFileSync(process.argv[2], 'utf8')));
    assert.equal(p.priceInserts.length,17);
    assert.equal(p.snapshotPatches.length,18);
    assert.equal(p.liveWrites,0);
  });
}
console.log(`KODEX 17/18 offline review: ${checks} passed; production writes=0`);
