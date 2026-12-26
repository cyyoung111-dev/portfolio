import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read = p => fs.readFileSync('src/web/'+p,'utf8');
const quote = 110, day = '2026-12-03', name = '합성 해외 ETF';
const fxDay = '2026-12-02';
const source = {status:'CONFIRMED',source:'환율이력',history:[{date:fxDay,currency:'USD',rate:1400}]};
const rawTrades=[],rawHoldings=[],rows=[];
const acct='시험 계좌';
const ep={code:'VOO',market:'US',currency:'USD',assetType:'ETF'};
const area={innerHTML:''};
let target='sheet-a', aria='false';
const detail={style:{display:'none'},parentElement:{querySelector:()=>({setAttribute:(_,v)=>{aria=v;}})}};
const ctx=vm.createContext({rawTrades,rawHoldings,rows,area,
 setTimeout:()=>0, _kstTodayStr:()=>day, location:{search:''},window:{}, normalizeStockCode:v=>String(v||''), getCode:()=>ep.code, getEP:()=>ep, getEPType:()=>ep.assetType,
 normName:v=>v, migrateLegacyTrades:()=>{}, STOCK_CODE:{},
 exchangeRates:{USD:9999}, savedPrices:{VOO:quote}, EDITABLE_PRICES:[],lastUpdated:day,
 ACCT_ORDER:[acct],ACCT_COLORS:{[acct]:'#123456'},lsGet:(_k,d)=>d,
 pSign:n=>n>0?'+':'',pColor:n=>n>=0?'var(--green)':'var(--red)',fmt:n=>Math.round(n).toLocaleString('en-US'),fmtW:n=>Math.round(n).toLocaleString('en-US'),
 _escapeHtml:s=>String(s),$el:()=>detail,
 isGsheetConnectionCurrent:(t,g)=>t===target&&g===1,
});
for (const p of ['features/settings/settings_fetch.js','domain/portfolio/portfolio_service.js','views/views_portfolio.js'])
 vm.runInContext(read(p),ctx);
const plain = o => JSON.parse(JSON.stringify(o));
assert.deepEqual(plain(ctx._selectPortfolioUsdFx(source,'2026-11-29', day)),{date:fxDay,rate:1400,asOf:day});
assert.equal(ctx._selectPortfolioUsdFx({status:'MISSING_SOURCE',history:[]},'2026-11-29',day),null);
assert.equal(ctx._selectPortfolioUsdFx(source,day,day),null,'old observations outside the bounded window are not accepted');
assert.equal(ctx._selectPortfolioUsdFx({...source,history:[...source.history,{date:fxDay,currency:'USD',rate:1425}]},'2026-11-29',day),null);
assert.equal(ctx._selectPortfolioUsdFx({...source,history:[{date:'2026-12-04',currency:'USD',rate:1400}]},'2026-11-29',day),null);
const apply = evidence => ctx._applyPortfolioUsdValuationQuotes({__portfolioUsdValuation:{VOO:evidence}});
const mark = {quote,quoteDate:fxDay,rate:1400,date:fxDay,asOf:day,targetUrl:target,generation:1};
const buy=(qty,usd,fx,date=day)=>({name,acct,code:'VOO',date,tradeType:'buy',qty,price:Math.round(usd*fx),priceRaw:usd,fxRateAtBuy:fx});
const sell=qty=>({name,acct,code:'VOO',date:day,tradeType:'sell',qty,price:154000});
function row(trades) {
 // The fixture supplies a witnessed sequence for mixed transactions on one date.
 trades.forEach((t,i)=>{t.seq=i+1;});
 rawTrades.splice(0,rawTrades.length,...trades);
 ctx.syncHoldingsFromTrades();
 ctx.recomputeRows();
 return rows[0];
}
const first=buy(1,100,1300);
assert.equal(row([first]).priceUnverified,true,'latest live FX cannot substitute dated valuation evidence');
assert.equal(rows[0].evalAmt,130000,'legacy fallback stays internal if dated FX is missing');
assert.deepEqual(plain(rows[0].usdAmounts),{acquisition:100,evaluation:null,krwAcquisition:130000,krwEvaluation:null});
apply({quote,quoteDate:fxDay,targetUrl:target,generation:1});
assert.deepEqual(plain(row([first]).usdAmounts),{acquisition:100,evaluation:110,krwAcquisition:130000,krwEvaluation:null});
assert.equal(rows[0].usdEffects,null,'a dated USD quote without FX can qualify USD only');
assert.equal(ctx._applyPortfolioUsdValuationQuotes({__portfolioUsdValuation:{VOO:mark}}),true);
assert.equal(apply(mark),false,'same evidence should not trigger a full redraw');
assert.equal(row([first]).evalAmt,154000);
assert.equal(rows[0].pnl,24000);
assert.equal(rows[0].usdEffects.price,13000);
assert.equal(rows[0].usdEffects.fx,11000);
ctx.renderMergeView(area);
assert.match(area.innerHTML,/손익 상세/);
assert.match(area.innerHTML,/주가 효과 <strong class="currency-amount currency-up">\+13,000원/);
assert.match(area.innerHTML,/환율 평가손익 <strong class="currency-amount currency-up">\+11,000원/);
assert.match(area.innerHTML,/환율 기준일 2026-12-02/);
ctx.toggleMergeDetail('merge-detail-0');
assert.equal(aria,'true');
ctx.toggleMergeDetail('merge-detail-0');
assert.equal(aria,'false');

const sold = row([buy(2,100,1300),buy(1,120,1350),sell(1)]);
assert.equal(sold.qty,2);
assert.ok(Math.abs(rawHoldings[0].usdCost-320*2/3)<1e-10);
assert.equal(sold.usdEffects.price + sold.usdEffects.fx,Math.round(sold.pnl));
const split = {name,acct,code:'VOO',date:day,tradeType:'split',ratio:2};
assert.equal(row([first,split]).qty,2);
assert.equal(rawHoldings[0].usdCost,100);
assert.doesNotMatch(JSON.stringify(rawHoldings),/usdCost/,'derived USD basis cannot be persisted');
const bad = {...first, fxRateAtBuy:undefined};
assert.equal(row([bad,buy(1,100,1300)]).usdEffects,null);
assert.equal(rows[0].usdAmounts.acquisition,200,'USD principal does not rely on a buy-time exchange rate');
const missingBasis = {...bad,priceRaw:undefined};
assert.equal(row([missingBasis]).usdAmounts.acquisition,null);
assert.equal(rows[0].usdAmounts.evaluation,110);
assert.equal(rows[0].usdAmounts.krwEvaluation,154000);
assert.equal(row([bad,sell(1),first]).usdEffects.price,13000);
target='sheet-b';
assert.equal(row([first]).usdEffects,null,'connection change never reuses the prior workbook’s evidence');
target='sheet-a';
assert.equal(apply(null),true);
row([first]);
ctx.renderMergeView(area);
assert.match(area.innerHTML,/일부 근거 미확인/);
assert.doesNotMatch(area.innerHTML,/\+11,000원/);
console.log('USD valuation display: official dated FX input, independent currency attribution, partial sales, splits, stale/absent FX and real merge renderer PASS.');

const fixtures=[
 {code:'VOO',name:'VOO',qty:1,buy:100,quote:110,fx:1300,currency:'USD',market:'US'},
 {code:'AAPL',name:'애플',qty:2,buy:200,quote:190,fx:1350,currency:'USD',market:'US'},
 {code:'QQQ',name:'QQQ',qty:1,buy:400,quote:410,fx:1350,currency:'USD',market:'US'},
 {code:'005930',name:'삼성전자',qty:5,buy:96000,quote:100000,fx:1,currency:'KRW',market:'KR'},
];
ctx.getEP=n=>fixtures.find(r=>r.name===n);
ctx.getEPByCode=code=>fixtures.find(r=>r.code===code);
ctx.getEPType=(r,t)=>r?.assetType||t||'주식';
ctx.getCode=n=>ctx.getEP(n)?.code||'';
ctx.savedPrices=Object.fromEntries(fixtures.map(r=>[r.code,r.quote]));
ctx._applyPortfolioUsdValuationQuotes({__portfolioUsdValuation:Object.fromEntries(
 fixtures.filter(r=>r.currency==='USD').map(r=>[r.code,{...mark,quote:r.quote}]))});
row(fixtures.map(r=>({acct,code:r.code,name:r.name,qty:r.qty,date:day,tradeType:'buy',price:r.buy*r.fx,
 ...(r.currency==='USD'?{priceRaw:r.buy,fxRateAtBuy:r.fx}:{})})));
assert.deepEqual(plain(ctx._portfolioCurrencyMetrics(rows,'KRW')),
 {acquisition:1690000,evaluation:1760000,pnl:70000,pct:70000/1690000*100});
const us=rows.filter(r=>r.currency==='USD');
assert.deepEqual(plain(ctx._portfolioCurrencyMetrics(us,'USD')),{acquisition:900,evaluation:900,pnl:0,pct:0});
const usKrw=ctx._portfolioCurrencyMetrics(us,'KRW');
assert.equal(usKrw.evaluation,1260000);
assert.deepEqual(plain(ctx._portfolioCurrencyEffects(us,usKrw)),{price:-500,fx:50500});
ctx.renderMergeView(area);
assert.match(area.innerHTML,/1,760,000원/);
assert.match(area.innerHTML,/\+70,000원/);
assert.match(area.innerHTML,/국내·원화 항목 손익[^]*?\+20,000원/);
assert.match(area.innerHTML,/미국 주가 효과[^]*?−500원/);
assert.match(area.innerHTML,/\+50,500원/);
assert.match(area.innerHTML,/\$900\.00/);
assert.match(area.innerHTML,/\$0\.00/);
assert.equal([...area.innerHTML.matchAll(/>전체 통합 · 원화 \(현금 제외\)</g)].length,1);
const combinedMarkup=area.innerHTML;

const missingRate={...mark,quote:110,rate:undefined,date:undefined};
apply(missingRate);
ctx.recomputeRows();
const partialUs=rows.filter(r=>r.currency==='USD');
assert.equal(ctx._portfolioCurrencyMetrics(partialUs,'USD').evaluation,900);
assert.equal(ctx._portfolioCurrencyMetrics(partialUs,'KRW').evaluation,null);
assert.equal(ctx._portfolioCurrencyMetrics(rows,'KRW').pnl,null);
assert.equal(ctx._portfolioCurrencyEffects(partialUs,ctx._portfolioCurrencyMetrics(partialUs,'KRW')).fx,null);
ctx.renderMergeView(area);
assert.match(area.innerHTML,/\$900\.00/);
assert.doesNotMatch(area.innerHTML,/1,760,000원|\+50,500원/);
assert.match(area.innerHTML,/미확인/);

const many=Array.from({length:39},()=>({...us[0]}));
assert.equal(ctx._portfolioCurrencyMetrics(many,'USD').evaluation,39*110);
assert.equal(ctx._portfolioCurrencyMetrics(many,'KRW').evaluation,39*154000);
rows.splice(0,rows.length,rows.find(r=>r.currency==='KRW'));
ctx.renderMergeView(area);
assert.match(area.innerHTML,/🔀 종목별 합산/);
assert.doesNotMatch(area.innerHTML,/currency-desktop|통합 손익 상세/);
console.log('39-position rollups and three US tickers + domestic combined portfolio PASS; no duplicate conversions or zero substitutions.');

if (process.env.USD_PREVIEW_HTML) {
  const index = fs.readFileSync('src/web/index.html','utf8');
  const css = [...index.matchAll(/<link rel="stylesheet" href="(styles\/[^"?]+)(?:\?[^"]*)?">/g)]
    .map(([,file])=>fs.readFileSync('src/web/'+file,'utf8')).join('\n');
  fs.writeFileSync(process.env.USD_PREVIEW_HTML, `<!doctype html><html lang="ko" data-ui-font-size="9"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style>
  <body><main class="wrap"><div id="view-area" data-active-view="merge">${combinedMarkup}</div></main>
  <script>
  const integrated=document.querySelector('.currency-integrated-detail'); integrated.querySelector('summary').click();
  const desktop=document.querySelector('.currency-desktop'),mobile=document.querySelector('.currency-mobile');
  const effect=desktop.querySelector('.currency-effect-col'),toggle=desktop.querySelector('input');
  const visible=x=>getComputedStyle(x).display!=='none';
  if (visible(desktop)) {
    if (!visible(effect)) throw Error('desktop effects unexpectedly hidden');
    toggle.click(); if (visible(effect)) throw Error('desktop effects toggle failed');
    toggle.click(); if (!visible(effect)) throw Error('desktop effects restore failed');
  } else {
    if (!visible(mobile)) throw Error('mobile positions missing');
    const first=Array.from(mobile.querySelectorAll('.currency-position')).find(el=>el.querySelector('summary').textContent.includes('VOO'));
    first.querySelector('summary').click(); if (!first.open) throw Error('mobile detail toggle failed');
  }
  if(!integrated.open) throw Error('integrated details did not expand');
  document.documentElement.dataset.usdLayoutProof = visible(desktop) ? 'desktop-ok' : 'mobile-ok';
  </script></body></html>`);
}


// A sale and the remaining mark are two independent ledgers/display measures.
vm.runInContext(read('views/views_trades.js'),ctx);
const sampleBuy = {...buy(2,100,1300,'2026-12-01'),name:'VOO',id:'b1'};
const partialSell = {...sell(1),name:'VOO',id:'s1',priceRaw:110,fxRateAtBuy:1400};
const entireSell = {...partialSell,id:'s2',qty:2};
ctx.savedPrices.VOO=108;
apply({...mark,quote:108,rate:1390});
row([sampleBuy,partialSell]);
const partial=ctx._buildTradeRealizedContext(rawTrades).realizedByTrade.get(partialSell).usdSale;
assert.deepEqual(plain(partial.usd),{acquisition:100,proceeds:110,pnl:10,pct:10});
assert.equal(partial.krw.pnl,24000);
assert.deepEqual(plain(partial.attribution),{stock:13000,fx:11000,buyFx:1300,executionFx:1400});
assert.equal(rows[0].qty,1);
assert.equal(rows[0].pnl,20120,'remaining value excludes already realized sale');
assert.equal(rows[0].usdAmounts.evaluation-rows[0].usdAmounts.acquisition,8);
ctx.renderMergeView(area);
assert.match(area.innerHTML,/현금 제외/);
assert.match(area.innerHTML,/\+20,120원/);
assert.doesNotMatch(area.innerHTML,/\+24,000원/);
const saleDetails = ctx._renderUsdTradeSale(partial);
assert.match(saleDetails,/<details class="usd-trade-sale" data-trade-no-edit/);
for(const value of ['+$10.00','+24,000원','+13,000원','+11,000원','1,400원/USD']) assert.ok(saleDetails.includes(value),value);
ctx._tradeSort={key:'date',dir:1};
assert.match(ctx._buildTradesTableHTML(rawTrades),/매도 실현손익 상세/);
assert.doesNotMatch(ctx._buildTradesTableHTML([sampleBuy]),/매도 실현손익 상세/);
row([sampleBuy,entireSell]);
assert.equal(rows.length,0);
assert.equal(ctx._buildTradeRealizedContext(rawTrades).realizedByTrade.get(entireSell).usdSale.krw.pnl,48000);
const noSaleFx={...partialSell,fxRateAtBuy:undefined};
const partialWithoutExecutionFx=ctx._buildTradeRealizedContext([sampleBuy,noSaleFx]).realizedByTrade.get(noSaleFx).usdSale;
assert.equal(partialWithoutExecutionFx.usd.pnl,10);
assert.equal(partialWithoutExecutionFx.krw.pnl,24000);
assert.equal(partialWithoutExecutionFx.attribution.fx,null);
assert.equal(partialWithoutExecutionFx.attribution.executionFx,null,'neither current 1390 nor live placeholder 9999 is used');
assert.match(ctx._renderUsdTradeSale(partialWithoutExecutionFx),/분해에 필요한 거래 근거 미확인/);
const noBuyFx={...sampleBuy,fxRateAtBuy:undefined};
assert.equal(ctx._buildTradeRealizedContext([noBuyFx,partialSell]).realizedByTrade.get(partialSell).usdSale.attribution.stock,null);
const splitSale={...partialSell,price:77000,priceRaw:55};
const splitTxn={...sampleBuy,id:'synthetic-split',tradeType:'split',ratio:2,date:'2026.12.2'};
const splitResult=ctx._buildTradeRealizedContext([splitSale,splitTxn,sampleBuy]).realizedByTrade.get(splitSale).usdSale;
assert.equal(splitResult.usd.pnl,5);
assert.equal(splitResult.krw.pnl,12000);
assert.equal(splitResult.attribution.fx,5500);
const krBuy={name:'삼성전자',code:'005930',acct,date:'2026-12-01',qty:2,price:96000,tradeType:'buy'};
const krSell={...krBuy,qty:1,price:100000,date:day,tradeType:'sell'};
const krResult=ctx._buildTradeRealizedContext([krBuy,krSell]).realizedByTrade.get(krSell);
assert.equal(krResult.pnl,4000);
assert.equal(krResult.usdSale,undefined);
const saleWithoutUnits=ctx._buildTradeRealizedContext([partialSell]).realizedByTrade.get(partialSell).usdSale;
assert.equal(saleWithoutUnits.krw.pnl,null);
assert.equal(saleWithoutUnits.usd.pnl,null);
assert.equal(saleWithoutUnits.krw.proceeds,154000);
console.log('Partial/full USD sale, independent remaining mark, absent execution FX, split chronology and domestic realized regressions PASS.');
