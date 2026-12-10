import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const load=n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8');
const legacy=readFileSync(new URL('../../src/gas/apps_script.gs',import.meta.url),'utf8');
const generated=load('confirmed-financial-calculator');
const names=['_cleanCode','_normalizeDate','_normalizeDatetime','_isFundCode','_fundDate','getCodeItems','_readFundUnits','_applyHoldingTrade','_snapshotHoldingState','_buildHoldingsByRequestedDate','_fundUnitsAtDate','_applyFundUnitLifecycleToSnapshotHoldings','_indexedLatest','_indexedFundEvaluation','_dedupeSnapshotRows','_buildSnapshotRangeIndexes','_historySourceRows'];
const date='2026-12-10',prev='2026-12-09',later='2026-12-11';
const clone=v=>JSON.parse(JSON.stringify(v));
const ctx=vm.createContext({get SpreadsheetApp(){throw Error('LIVE_SHEET_ACCESS');},get UrlFetchApp(){throw Error('LIVE_NETWORK_ACCESS');}});
vm.runInContext(load('independent-writer-gate')+'\n'+generated,ctx);
const calculate=ctx._makeConfirmedFinancialCalculator_();
function fixture(){
 const inputs={
  ledger:[[prev,'buy','','Domestic','005930',10,100,'주식','',0,''],[date,'sell','','Domestic','005930',2,110,'주식','',0,''],
   [prev,'buy','','US stock','NVDA',2,7000,'주식','',0,''],[prev,'buy','','Fund','F00001',1,1000,'펀드','',0,'']],
  nav:[[prev,'F00001','Fund',1200,prev,1000,1200,'','HANWHA_2045_CRPE']],
  fundUnits:[['F00001','Fund','HANWHA_2045_CRPE',prev,1000,'']],
  closingPrices:[[date,'005930','Domestic',120,'','KRX'],[prev,'NVDA','US stock',6,'','NH_CLOSE'],[later,'NVDA','US stock',90,'','NH_CLOSE']],
  fx:[[prev,'USD',1400],[later,'USD',3000]],
  referenceData:{codeRows:[['005930','Domestic','주식','','KRW','KRX'],['NVDA','US stock','주식','','USD','US'],['F00001','Fund','펀드','','KRW','KRX']],settings:{}}
 };
 const schema={ledger:'trade-rows-v1',nav:'fund-nav-rows-v1',fundUnits:'fund-unit-rows-v1',
  closingPrices:'price-history-rows-v1',fx:'fx-history-rows-v1',referenceData:'code-settings-v1'};
 const components=Object.fromEntries(Object.entries(schema).map(([n,s])=>[n,{schema:s,asOf:later,confirmed:true}]));
 return {date,kind:'DAILY_CLOSE',calculationVersion:'gas-history-source-954fd4ae',manifest:{components},inputs};
}
const run=f=>clone(calculate(f)).rows;
const byCode=rows=>Object.fromEntries(rows.map(r=>[r[1],r]));
test('existing financial calculation bodies remain exact; no silent policy drift',()=>{
 for(const n of names){
  const a=legacy.indexOf('function '+n+'('),z=legacy.indexOf('\n}',a);
  assert.ok(a>=0&&z>a,n);assert.ok(generated.includes(legacy.slice(a,z+2)),n);
 }
 assert.ok(generated.includes(legacy.match(/^var FUND_PROVIDERS = [\s\S]*?^};/m)[0]));
 assert.ok(generated.includes(legacy.match(/^var PRICE_HISTORY_UNVERIFIED_SOURCES = .*;$/m)[0]));
});
test('legacy calculations evaluate domestic sell, US close+FX and fund NAV from captured inputs only',()=>{
 const f=fixture(),copy=clone(f),r=byCode(run(f));
 assert.deepEqual(f,copy);
 assert.equal(r['005930'][3],8);assert.equal(r['005930'][5],800);assert.equal(r['005930'][7],960);
 assert.equal(r.NVDA[7],16800);assert.equal(r.NVDA[10],'NH_CLOSE_CARRY@'+prev);
 assert.equal(r.F00001[7],1200);assert.equal(r.F00001[10],'FUND_NAV_CARRY@'+prev);
});
test('existing history policy: verified auto outranks manual, future dates excluded, split blocks prior close',()=>{
 const f=fixture();
 f.inputs.closingPrices.push([date,'005930','Domestic',500,date+' 10:00:00','MANUAL']);
 assert.equal(byCode(run(f))['005930'][7],960);
 f.inputs.ledger.push([date,'split','','US stock','NVDA',0,0,'주식','',2,'']);
 assert.throws(()=>run(f),/주식분할 이후 종가 미확정/);
 f.inputs.closingPrices.push([date,'NVDA','US stock',3,'','NH_CLOSE']);
 assert.equal(byCode(run(f)).NVDA[7],16800);
});
test('NAV conflict, missing FX, provisional price, zero units and empty positions are handled fail closed',()=>{
 let f=fixture();f.inputs.nav.push([date,'F00001','Fund',1300,prev,1000,1300,'','HANWHA_2045_CRPE']);
 assert.throws(()=>run(f),/펀드 확정 NAV 충돌/);
 f=fixture();f.inputs.fx=[];assert.throws(()=>run(f),/확정 환율 없음/);
 f=fixture();f.inputs.closingPrices[1][5]='UNVERIFIED_CLOSE';assert.throws(()=>run(f),/확정 평가가격 없음/);
 f=fixture();f.inputs.fundUnits.push(['F00001','Fund','HANWHA_2045_CRPE',date,0,'']);
 assert.equal(byCode(run(f)).F00001,undefined);
 f.inputs.ledger=[];assert.throws(()=>run(f),/EMPTY_NOT_CONFIRMED/);
});
test('schema, provenance, reference and conflicting FX fail before calculation',()=>{
 let f=fixture();f.manifest.components.ledger.confirmed=false;assert.throws(()=>run(f),/INPUT_SCHEMA_OR_ASOF/);
 f=fixture();f.inputs.referenceData.codeRows[1][4]='';assert.throws(()=>run(f),/ROW_INVALID/);
 f=fixture();f.inputs.fx.push([prev,'USD',1401]);assert.throws(()=>run(f),/FX_CONFLICT/);
 f=fixture();f.calculationVersion='unreviewed';assert.throws(()=>run(f),/VERSION_OR_DATE/);
});
