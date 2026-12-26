import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
const load=n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8');
const legacy=readFileSync(new URL('../../src/gas/apps_script.gs',import.meta.url),'utf8');
const generated=load('muse-confirmed-financial-calculator-v2');
const names=['_cleanCode','_normalizeDate','_normalizeDatetime','_isFundCode','_fundDate','getCodeItems','_readFundUnits','_applyHoldingTrade','_snapshotHoldingState','_buildHoldingsByRequestedDate','_fundUnitsAtDate','_applyFundUnitLifecycleToSnapshotHoldings','_indexedLatest','_indexedFundEvaluation','_dedupeSnapshotRows','_buildSnapshotRangeIndexes','_historySourceRows'];
const date='2026-12-10',prev='2026-12-09',later='2026-12-11';
const clone=v=>JSON.parse(JSON.stringify(v));
const ctx=vm.createContext({get SpreadsheetApp(){throw Error('LIVE_SHEET_ACCESS');},get UrlFetchApp(){throw Error('LIVE_NETWORK_ACCESS');}});
vm.runInContext(load('independent-writer-gate')+'\n'+generated,ctx);
const calculate=ctx._makeConfirmedFinancialCalculator_();
function fixture(){
 const inputs={
  ledger:[[prev,'buy','','Domestic','005930',10,100,'주식','',0,'','','','fixture-trade-1'],[date,'sell','','Domestic','005930',2,110,'주식','',0,'','','','fixture-trade-2'],
   [prev,'buy','','US stock','NVDA',2,7000,'주식','',0,'','','','fixture-trade-3'],[prev,'buy','','Fund','F00001',1,1000,'펀드','',0,'','','','fixture-trade-4']],
  nav:[[prev,'F00001','Fund',1200,prev,1000,1200,'','HANWHA_2045_CRPE']],
  fundUnits:[['F00001','Fund','HANWHA_2045_CRPE',prev,1000,'']],
  closingPrices:[[date,'005930','Domestic',120,'','KRX'],[prev,'NVDA','US stock',6,'','NH_CLOSE'],[later,'NVDA','US stock',90,'','NH_CLOSE']],
  fx:[[prev,'USD',1400,'synthetic-official-fx','MAR'],[later,'USD',3000,'synthetic-official-fx','MAR']],
  referenceData:{codeRows:[['005930','Domestic','주식','','KRW','KRX'],['NVDA','US stock','주식','','USD','US'],['F00001','Fund','펀드','','KRW','KRX']],settings:{}}
 };
 const schema={ledger:'trade-rows-v2',nav:'fund-nav-rows-v1',fundUnits:'fund-unit-rows-v1',
  closingPrices:'price-history-rows-v1',fx:'fx-history-rows-v2',referenceData:'code-settings-v1'};
 const components=Object.fromEntries(Object.entries(schema).map(([n,s])=>[n,{schema:s,asOf:later,confirmed:true}]));
 return {date,kind:'DAILY_CLOSE',calculationVersion:'gas-history-source-muse-candidate-v2',manifest:{components},inputs};
}
const run=f=>clone(calculate(f)).rows;
const byCode=rows=>Object.fromEntries(rows.map(r=>[r[1],r]));

test('actual captured-input candidate preserves domestic, USD and NAV evaluation',()=>{
 const f=fixture(),original=clone(f),r=byCode(run(f));
 assert.deepEqual(f,original);
 assert.equal(r['005930'][3],8);assert.equal(r['005930'][5],800);assert.equal(r['005930'][7],960);
 assert.equal(r.NVDA[7],16800);assert.equal(r.F00001[7],1200);
});
test('account-specific average cost survives full sale in another account',()=>{
 const f=fixture();f.inputs.ledger[0][2]='A';f.inputs.ledger[1][2]='B';
 const b=clone(f.inputs.ledger[0]);b[2]='B';b[5]=2;b[6]=200;b[13]='fixture-b';f.inputs.ledger.splice(1,0,b);
 const rows=byCode(run(f));assert.equal(rows['005930'][3],10);assert.equal(rows['005930'][5],1000);
});
test('invalid quantity, duplicate ID and oversell hold before confirmed output',()=>{
 const a=fixture();a.inputs.ledger[1][5]=11;assert.throws(()=>run(a),/TRADE_OVERSELL_UNVERIFIED/);
 const b=fixture();b.inputs.ledger[1][13]=b.inputs.ledger[0][13];assert.throws(()=>run(b),/TRADE_ID_CONFLICT/);
 const c=fixture();c.inputs.ledger[0][5]=-1;assert.throws(()=>run(c),/ROW_INVALID/);
});
test('captured-input snapshot preserves 0.0001 shares and their remaining basis',()=>{
 const f=fixture();f.inputs.ledger[0][5]=1;f.inputs.ledger[0][6]=1000000;f.inputs.ledger[1][5]=0.9999;
 f.inputs.closingPrices[0][3]=1000000;
 const r=byCode(run(f))['005930'];assert.equal(r[3],0.0001);assert.equal(r[5],100);assert.equal(r[7],100);
});
test('captured-input fractional cash and unsupported precision hold instead of publishing wrong snapshot',()=>{
 const f=fixture(), t=f.inputs.ledger[1];t[1]='reverse_split';t[9]=3;t[10]=200;
 assert.throws(()=>run(f),/FRACTIONAL_CASH/);
 t[10]=0;assert.throws(()=>run(f),/QUANTITY_PRECISION_UNVERIFIED/);
 const z=fixture();z.inputs.ledger[0][1]='split';z.inputs.ledger[0][9]=2;
 assert.throws(()=>run(z),/SPLIT_WITHOUT_HOLDING/);
});
