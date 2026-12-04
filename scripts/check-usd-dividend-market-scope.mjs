import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {composeGas9318EsClockFormat} from './compose-gas9318-es-clock-format.mjs';
import {composeDividendMarketTargetPreview} from './compose-gas-dividend-market-target-preview.mjs';

const read=p=>fs.readFileSync('src/web/'+p,'utf8');
const usdKey='USD_DIV_V1:VOO';
const data={'069500':{source:'SEIBRO',events:[{date:'2026-06-26',payDate:'2026-06-30',amount:100,source:'SEIBRO'}]},
 VOO:{source:'MANUAL',events:[{date:'2026-06-26',payDate:'2026-06-30',amount:99999,source:'MANUAL'}]}};
const master=[{name:'국내ETF',code:'069500',type:'ETF',currency:'KRW',market:'KR'},
 {name:'미국ETF',code:'VOO',type:'ETF',currency:'USD',market:'US'}];
const holdings=[{name:'국내ETF',acct:'일반',qty:10,type:'ETF'},{name:'미국ETF',acct:'해외',qty:0,type:'ETF'}];
const event={date:'2026-06-26',payDate:'2026-06-30',amount:'1.25',receivedConfirmed:true,netReceived:'2.12',withheldTax:'0.38'};
const fields={dv_amt_manual:{value:0},dv_freq_manual:{value:'-'},dv_months_manual:{value:''}};
let patch=null,refresh=0;
const ctx=vm.createContext({
 DIVDATA:data,EDITABLE_PRICES:master,rawHoldings:holdings,rawTrades:[{name:'미국ETF',code:'VOO',acct:'해외',assetType:'ETF',date:'2026-07-01'}],
 getEP:name=>master.find(i=>i.name===name),getDivKey:name=>master.find(i=>i.name===name)?.code||name,
 getQtyAtDate:(name,day,acct)=>name==='국내ETF'&&(!acct||acct==='일반')?10:
   name==='미국ETF'&&day<'2026-07-01'&&(!acct||acct==='해외')?2:0,
 getDivRefDate:()=> '2026-12-25',_kstYear:()=>2026,_kstTodayStr:()=> '2026-12-04',
 $el:key=>fields[key]||null,window:{},GSHEET_API_URL:'fixture',normalizeStockCode:String,
 PlanCalculations:{classifyTaxType:()=> 'normal',specialDividendEvidence:()=>({status:'pending'})},
 _escapeHtml:String,showToast(){},saveDividendSettings:async(_,{divDataPatch})=>{patch=structuredClone(divDataPatch);return true;},
 requestGsheetFormJson:async()=>{refresh++;},document:{
  querySelectorAll:()=>[{querySelector:q=>{
   const k=q.match(/data-div-event="([^"]+)"/)?.[1];
   return k==='receivedConfirmed'?{checked:event[k]}:{value:event[k]||''};
  }}],
  querySelector:()=>({}),
 },
});
const view=read('views/views_div_asset.js');
const mgmt=read('features/dividend/mgmt_div.js');
const persistence=read('features/settings/settings_persistence_utils.js');
vm.runInContext(view+'\n'+mgmt+'\n'+persistence+'\nfunction setManualFixture(name){_divManualName=name}',ctx);
assert.equal(ctx.calcDividends().length,1);
assert.equal(ctx.calcDividends()[0].annualDiv,1000);
assert.equal(ctx.calcDividends(2026,'USD').length,0,'old unlabelled USD data is not implicitly converted or adopted');
assert.equal(ctx._hasMixedMarketEtfDividendTargets(),true,'already sold foreign ETF can remain in the TTM server request');
assert.equal(await ctx._refreshSeibroEtfDividends(true),false);
assert.equal(refresh,0,'no mixed ETF server writer on an unprepared deployment');
ctx.setManualFixture('미국ETF');
await ctx.saveDivManualEditor();
assert.deepEqual(Object.keys(patch),[usdKey]);
assert.equal(patch[usdKey].events[0].netReceived,2.12);
assert.equal(data.VOO.events[0].amount,99999,'legacy entry is not overwritten');
ctx._applyDivData(structuredClone(data));
const usd=ctx.calcDividends(2026,'USD');
assert.equal(usd.length,1);
assert.equal(usd[0].actualDiv,2.5,'two shares on entitlement day; currently sold means no loss of history');
assert.equal(usd[0].netReceivedDiv,2.12);
assert.equal(usd[0].withheldTaxDiv,0.38);
assert.equal(ctx._divTaxSummary([...ctx.calcDividends(),...usd]).all.annual,1000);
assert.match(ctx._renderUsdDividendSection(usd),/\$2\.12/);
assert.match(ctx._renderUsdDividendSection([]),/무배당 또는 실입금 0으로 보지 않습니다/);

const makeGas=source=>{
 const sheet=arr=>({getLastRow:()=>arr.length+1,getLastColumn:()=>9,getRange:()=>({getValues:()=>arr})});
 const holding=(code)=>[code,code,1,0,0,'ETF',''];
 const trade=(code)=>['2026-08-19','buy','A',code,code,1,100,'ETF',''];
 const mock=vm.createContext({CONFIG:{SHEET_HOLD:'H',SHEET_TRADES:'T'},getCodeItems:()=>[
   {code:'VOO',market:'US',currency:'USD'},
   {code:'ABCDEF',market:'NYSE',currency:'USD'},
   {code:'0046Y0',market:'KR',currency:'KRW'},
   {code:'A1234B',market:'KRX',currency:'KRW'},
 ],_normalizeDate:v=>v});
 for(const n of ['_cleanCode','_getEtfDividendDiagnosticTargets']){
  const p=source.indexOf('function '+n+'(');assert.ok(p>=0);
  vm.runInContext(source.slice(p,source.indexOf('\n}',p)+2),mock);
 }
 return Array.from(mock._getEtfDividendDiagnosticTargets({getSheetByName:n=>sheet(n==='H'
   ? ['VOO','ABCDEF','0046Y0','069500','A1234B'].map(holding)
   : ['VOO','0046Y0'].map(trade))},'2026-01-01','2026-12-04'));
};
const live=makeGas(composeGas9318EsClockFormat());
assert.ok(live.some(t=>t.code==='VOO'),'published source shows the operational gap, not a hypothetical target');
const after=makeGas(composeDividendMarketTargetPreview());
assert.deepEqual(after.map(t=>t.code),['0046Y0','069500','A1234B']);
assert.deepEqual(Array.from(after[0].reasons),['CURRENT_HOLDING','TTM_TRADE']);
console.log('USD dividend scope PASS: domestic sums unchanged, persisted USD-only records, sold entitlement retained, real deposit explicit, mixed refresh blocked, KRX-only GAS candidate. Zero live writes.');
