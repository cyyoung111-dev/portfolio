import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
const read=p=>fs.readFileSync(p,'utf8'),before=p=>{try{return execFileSync('git',['show','d9b13e97c30a94280808a4de211c412e46a3d546:'+p],{encoding:'utf8',stdio:['ignore','pipe','ignore']});}catch{return null;}};
const web='src/web/', p=web+'domain/portfolio/portfolio_service.js', plain=x=>JSON.parse(JSON.stringify(x));
const fixture={id:'buy',date:'2026-01-01',tradeType:'buy',acct:'A',name:'SYNTHETIC',code:'X',qty:10,price:100};
const buy=(o={})=>({...fixture,...o}),sell=(o={})=>({...fixture,id:'sell',tradeType:'sell',qty:10,price:120,...o});
function ledger(src, rows=[], ep={currency:'KRW',market:'KRX'}, prices={}, fx={}, funds={}){
 const c=vm.createContext({rawTrades:rows,rawHoldings:[],normalizeStockCode:v=>String(v||''),getCode:()=>'',getEP:()=>ep,getEPType:(_e,t)=>t||'주식',normName:v=>v,STOCK_CODE:{},fundDirect:funds,savedPrices:prices,exchangeRates:fx,migrateLegacyTrades(){}});
 vm.runInContext(src,c);return c;
}
const oldSource=before(p);if(oldSource){const old=ledger(oldSource,[buy(),buy()]);old.syncHoldingsFromTrades();assert.equal(old.rawHoldings[0].qty,20);}else console.log('Original-base replay unavailable in shallow checkout; candidate regression still runs.');
const now=ledger(read(p),[buy(),buy()]);now.syncHoldingsFromTrades();assert.equal(now.rawHoldings[0].qty,10);assert.equal(now.calcRealizedPnl().issues[0].reason,'DUPLICATE_TRADE_ID');
const ambiguous=ledger(read(p),[sell(),buy()]);
assert.equal(ambiguous.calcRealizedPnl().verified,false);
assert.equal(ambiguous.syncHoldingsFromTrades(),false);
for(const rows of [[buy({seq:1}),sell({seq:2})],[sell({seq:2}),buy({seq:1})]]){
 const c=ledger(read(p),rows);assert.equal(c.calcRealizedPnl().totalPnl,200);assert.equal(c.calcRealizedPnl().verified,true);
}
const invalid=ledger(read(p),[buy({date:'2026-02-30'})]);assert.equal(invalid.calcRealizedPnl().issues[0].reason,'INVALID_TRADE_DATE_OR_IDENTITY');
const excessive=ledger(read(p),[buy(),sell({qty:15,date:'2026-01-02'})]);assert.equal(excessive.calcRealizedPnl().verified,false);assert.equal(excessive.calcRealizedPnl().issues[0].reason,'OVERSELL_UNVERIFIED');
const negative=ledger(read(p),[buy({qty:-10})]);assert.equal(negative.calcRealizedPnl().verified,false);
const jpy=ledger(read(p),[],{currency:'JPY',market:'TSE'},{X:1000});
const h={name:'SYNTHETIC',code:'X',qty:10,cost:9000,costAmt:90000};
assert.equal(jpy.computeRows([h])[0].priceUnverified,true);
const withFx=ledger(read(p),[],{currency:'JPY',market:'TSE'},{X:1000},{JPY:9});
assert.equal(withFx.computeRows([h])[0].priceUnverified,true,'undated generic FX map is not source proof');
withFx._portfolioVerifiedForeignValuationFor=()=>({currency:'JPY',market:'TSE',date:'2026-01-01',quoteDate:'2026-01-02',quote:1000,rate:9,currentConnection:true});
assert.equal(withFx.computeRows([h])[0].evalAmt,90000);assert.equal(withFx.computeRows([h])[0].priceUnverified,false);
const fund=ledger(read(p),[],{currency:'KRW',market:'KRX'});const fr=fund.computeRows([{...h,fund:true}])[0];assert.equal(fr.priceUnverified,true);assert.equal(fr.qty,null);assert.equal(fr.costAmt,90000);
// Actual entitlement helper: invalid historical sell is not carried as a
// negative balance into a later valid buy; ex-date is an explicit boundary.
const qtyCtx=ledger(read(p),[sell({qty:5,date:'2026-01-01'}),buy({date:'2026-01-02'})]);
qtyCtx._kstTodayStr=()=> '2026-01-05';
const data=read(web+'domain/portfolio/data.js'),qs=data.indexOf('function getQtyAtDate('),qe=data.indexOf('\n}',qs)+2;
vm.runInContext(data.slice(qs,qe),qtyCtx);
assert.equal(qtyCtx.getQtyAtDate('SYNTHETIC','2026-01-02','A'),10);
assert.equal(qtyCtx.getQtyAtDate('SYNTHETIC','2026-01-02','A','ex-date'),0);
const gc=ledger(read(p),[]);
vm.runInContext(read(web+'views/views_tradegroup.js'),gc);
const gr=gc._tgCalcPosition([buy(),{...fixture,id:'split',date:'2026-01-02',tradeType:'split',ratio:2},sell({qty:20,price:60,date:'2026-01-03'})]);
assert.equal(gr.realizedPnl,200);assert.equal(gr.qty,0);
assert.notEqual(gc._tgInstrumentKey({name:'same',code:'A',currency:'KRW'}),gc._tgInstrumentKey({name:'same',code:'B',currency:'USD'}));
const gas=vm.createContext({CONFIG:{TIMEZONE:'Asia/Seoul'},Utilities:{formatDate:d=>d.toISOString().slice(0,10)},_cleanCode:x=>String(x),_normalizeDate:x=>String(x)});
vm.runInContext(read('scripts/snapshot-appdata/muse-trade-reducer-v2.gs.txt'),gas);
const tr=(date,kind,acct,qty,price,id,seq)=>[date,kind,acct,'SYNTHETIC','X',qty,price,'주식','','','','','',id,...(seq===undefined?[]:[seq])];
const across=[tr('2026-01-01','buy','A',10,100,'a'),tr('2026-01-01','buy','B',10,200,'b'),tr('2026-01-02','sell','B',10,250,'c')];
assert.equal(gas.calcHoldingsAtDate(across,'2026-01-02',{}).X.costAmt,1000);
assert.equal(gas._buildHoldingsByRequestedDate(across,['2026-01-02'],{})['2026-01-02'].X.costAmt,1000);
const sq=[tr('2026-01-01','buy','A',10,100,'a',1),tr('2026-01-01','sell','A',10,120,'b',2)];
assert.deepEqual(plain(gas.calcHoldingsAtDate(sq.reverse(),'2026-01-01',{})),{});
assert.throws(()=>gas.calcHoldingsAtDate([tr('2026-01-01','buy','A',10,100,'a'),tr('2026-01-02','sell','A',15,120,'b')],'2026-01-02',{}),/OVERSELL/);
const hc=vm.createContext({});vm.runInContext(read(web+'views/views_history_utils.js'),hc);
const h1=[{date:'2026-01-01',evalAmt:100},{date:'2026-01-02',evalAmt:100},{date:'2026-01-03',evalAmt:110}];
const badFlow=[{date:'2026-01-02',tradeType:'buy',qty:1,price:190}];
const index=hc._buildCashflowAdjustedReturnIndex(h1,badFlow);assert.equal(index[1].returnIndex,null);assert.equal(index[2].restarted,true);
assert.equal(hc._buildCashflowAdjustedReturnIndex([h1[0],h1[0],h1[1]],[]).length,2);
const planCtx=vm.createContext({});vm.runInContext(read(web+'domain/plan/plan_calculations.js')+'\nglobalThis.calc=PlanCalculations;',planCtx);
const taxes=planCtx.calc.calculateDividendCashflow({dividends:[{amount:40000000,taxType:'일반',specialReviewed:40000000}]});
assert.equal(taxes.normalAfterTax,32520000);assert.equal(taxes.normalAfterTax,taxes.specialTaxScenario.afterApplicationReference);
const netCtx=vm.createContext({URLSearchParams,GSHEET_API_URL:'fixture-other',GSHEET_CONNECTION_GENERATION:0,GSHEET_KEY:'fixture',_gsPortfolioRestoreRequired:false,_gsBootRestored:true,_gsBootPromise:null,_gsCodeMasterSourceIdentity:'',lsGet:()=>'',lsSave:()=>{},lsRemove:()=>{},_operatingProjectionRoute734:t=>t==='fixture-managed'?'fixture-projection':'',fetch(){throw Error('NETWORK_FORBIDDEN');}});
vm.runInContext(read(web+'features/settings/settings_net.js'),netCtx);
netCtx.saveGsheetUrl('fixture-managed');
assert.equal((await netCtx.requestGsheetActionJson('saveSettings',{},{})).errorCode,'LEGACY_READ_ONLY');
assert.equal((await netCtx.requestGsheetFormJson('syncTradesV2',{},{})).errorCode,'LEGACY_READ_ONLY');
assert.equal((await netCtx.requestGsheetActionJson('saveHoldings',{},{targetUrl:'fixture-managed'})).errorCode,'LEGACY_READ_ONLY');
assert.equal((await netCtx.requestJsonWithPolicy('fixture-managed?action=saveSettings',{})).errorCode,'LEGACY_READ_ONLY');
assert.equal((await netCtx.requestGsheetFormJson('getSettings',{},{fetchOptions:{body:'action=saveSettings'}})).errorCode,'LEGACY_READ_ONLY');
const op=vm.createContext({});vm.runInContext(read(web+'features/settings/operating_display734.js'),op);
const a=op._mergeOperatingAux734_(null,{property:{value:1000},loan:{balance:400},schedule:[{date:'2026-01'}],taxTypes:{A:'일반',B:'ISA'}},'fixture',1,'2026-01-01');
const b=op._mergeOperatingAux734_(a,{property:{value:1100},taxTypes:{A:'일반'}},'fixture',1,'2026-01-02');
assert.equal(b.property.value,1100);assert.equal(b.loan.balance,400);assert.equal(b.components.loan.stale,true);assert.equal(b.components.property.stale,false);assert.equal(b.taxTypeFreshness.B.stale,true);
const d={state:'verified',date:'2026-01-01',trades:[],dividends:[{code:'X',recordDate:'2026-01-02',payDate:'2026-01-03',perShareKrw:1}]};
assert.equal(op._operatingDividendRows734_(d,'A')[0].qtyBasis,null);
assert.equal(op._operatingDividendFilteredRows734_(d,{account:'A',year:'2026',code:'X'}).length,0);
// Actual async function, mocked read-only I/O. The new target invalidates
// first-rendered graph, in-flight benchmark, and previous successful HTML.
const els=Object.fromEntries(['histChartWrap','histTableWrap','histCoveragePanel','histDateDetail','histStatusMsg','btn-history-query'].map(k=>[k,{innerHTML:'OLD',setAttribute(){},removeAttribute(){},querySelector(){return null;}}]));
let resolveBench;
const bench=new Promise(r=>resolveBench=r);
const race=vm.createContext({performance,console,GSHEET_API_URL:'fixture-a',generation:1,getGsheetConnectionGeneration(){return race.generation;},$el:k=>els[k],__histState:{loadRequestId:0,lastSuccessfulView:{chartHtml:'OLD'}},_invalidateHistoryLoad(){race.__histState.loadRequestId++;},_setHistoryStatus(){},_kstTodayStr:()=> '2026-01-02',_kstDateOffset:()=> '2025-01-02',_operatingHistory734:()=>[{date:'2026-01-01',costAmt:1,evalAmt:2}],_normalizeHistDate:x=>x,_cachedHistoryDiagnostics:()=>[],_getHistMode:()=> 'day',_selectHistorySnapshots:x=>x,_drawHistoryChart:el=>{el.innerHTML='OLD-RESULT';},_drawHistoryTable:el=>{el.innerHTML='OLD-RESULT';},_getHistBenchmarks:()=>[],HIST_BENCHMARK_TYPES:[],_loadBenchmarkBundle:()=>bench,_buildHistoryDiagnostics:()=>({}),_analyzeHistoryCoverage:()=>({missing:[]}),_fmtHistDateCompact:x=>x,_getHistorySnapshotGap:()=>null,_renderHistoryCoverage(){},_captureSuccessfulHistoryView(){throw Error('STALE_CAPTURE');}});
vm.runInContext(read(web+'views/views_history_pipeline.js'),race);
const flight=race.loadHistoryChart();await Promise.resolve();race.generation=2;race.GSHEET_API_URL='fixture-b';resolveBench({seriesMap:{},metaMap:{},failedTypes:[]});await flight;
assert.equal(els.histChartWrap.innerHTML,'');assert.equal(els.histTableWrap.innerHTML,'');assert.equal(race.__histState.lastSuccessfulView,null);
await import('./snapshot-appdata/muse-review-control.test.mjs');
await import('./snapshot-appdata/muse-confirmed-financial-calculator-v2.test.mjs');
console.log('MUSE candidate independent synthetic regression PASS: duplicate, sequence, invalid dates, oversell, FX, NAV, split/group, account GAS candidate, history discontinuity, dividend tax, route, partial settings, dividend filter, history race. Live calls/writes 0.');
