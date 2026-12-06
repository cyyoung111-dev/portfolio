import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {prepareKodexJanPreview as preview} from './review-kodex-jan-snapshot.mjs';
const issuer=JSON.parse(readFileSync(new URL('./fixtures/kodex-102970-jan09-23.json',import.meta.url)));
const priceRows=[{date:'2026-01-09',code:'102970',price:16115,source:'KRX'},
 {date:'2026-01-14',code:'102970',price:16910,source:'KRX'},
 {date:'2026-01-21',code:'102970',price:17150,source:'KRX'},
 {date:'2026-01-22',code:'102970',price:17515,source:'KRX'},
 {date:'2026-01-23',code:'102970',price:18765,source:'KRX'},
 {date:'2026-01-12',code:'111111',price:1,source:'MANUAL'}];
const make=(d,p,src)=>['2026-01-'+d,'102970','FIXTURE',1,10000,10000,p,p,p-10000,Number(((p-10000)/100).toFixed(2)),src,''];
const snapshotRows=[
 ...['12','13'].map(d=>make(d,16115,'KRX_CARRY@2026-01-09')),
 ...['15','16','17','18','19','20'].map(d=>make(d,16910,'KRX_CARRY@2026-01-14')),
 make('14',16910,'KRX'),make('11',16115,'KRX_CARRY@2026-01-09'),
 ['2026-01-12','F00001','FIXTURE_FUND',1,10000,10000,12345,12345,2345,23.45,'FUND_NAV_CARRY@2026-01-09','']
];
const input={issuer,priceRows,snapshotRows};
const baseline=JSON.stringify(input);
const planned=preview(input);let cases=0;
assert.equal(planned.priceInserts.length,6);cases++;
assert.equal(planned.snapshots.length,8);cases++;
assert.deepEqual(planned.snapshots.map(r=>r.after[7]),[16260,16450,17315,17570,17570,17570,17595,17460]);cases++;
assert.deepEqual(planned.snapshots.slice(4,6).map(r=>r.after[10]),Array(2).fill('ISSUER_PUBLISHED_CLOSE_CARRY@2026-01-16'));cases++;
assert(planned.priceInserts.every(r=>r.source==='ISSUER_PUBLISHED_CLOSE')&&!planned.issuerIsExchangeFeed);cases++;
assert(planned.snapshots.every(r=>r.code==='102970'&&r.before[3]===r.after[3]&&r.before[5]===r.after[5]&&r.expectedPreimageHash.length===64));cases++;
assert.equal(planned.snapshots[0].after[8],6260);cases++;
assert.equal(planned.snapshots[0].after[9],62.6);cases++;
assert.equal(JSON.stringify(input),baseline);cases++;
assert([planned.liveCalls,planned.priceWrites,planned.snapshotWrites,planned.navWrites,planned.queueWrites].every(x=>x===0)&&!planned.readyForLiveWrite);cases++;
const existing={date:'2026-01-16',code:'102970',price:17570,source:'KRX'};
const safe=preview({...input,priceRows:[...priceRows,existing]});
assert.equal(safe.priceInserts.length,5);cases++;
assert.equal(safe.snapshots.find(x=>x.date==='2026-01-17').after[10],'KRX_CARRY@2026-01-16');cases++;
const attempts=[
 {...input,issuer:{...issuer,source:'https://example.com'}},
 {...input,issuer:{...issuer,sourceIsExchangeFeed:true}},
 {...input,issuer:{...issuer,ticker:'111111'}},
 {...input,issuer:{...issuer,rows:issuer.rows.slice(1)}},
 {...input,issuer:{...issuer,rows:issuer.rows.map((r,i)=>i===0?issuer.rows[1]:r)}},
 {...input,issuer:{...issuer,rows:issuer.rows.map((r,i)=>i===1?{...r,marketClose:16331}:r)}},
 {...input,priceRows:[...priceRows,existing,existing]},
 {...input,priceRows:[...priceRows,{...existing,price:17580}]},
 {...input,priceRows:[...priceRows,{...existing,source:'MANUAL'}]},
 {...input,priceRows:priceRows.filter(r=>r.date!=='2026-01-21')},
 {...input,snapshotRows:[...snapshotRows,snapshotRows[0]]},
 {...input,snapshotRows:snapshotRows.slice(1)},
 {...input,snapshotRows:snapshotRows.map((r,i)=>i===0?r.map((x,j)=>j===10?'MANUAL':x):r)},
 {...input,snapshotRows:snapshotRows.map((r,i)=>i===0?r.map((x,j)=>j===3?2:x):r)}
];
for(const a of attempts){ assert.throws(()=>preview(a),/^Error: KODEX_JAN_SCOPE_/);cases++; }
console.log(JSON.stringify({isolatedCases:cases,priceDates:planned.priceInserts.length,snapshotRows:planned.snapshots.length,liveCalls:0,writes:0}));
