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
 rawTrades.splice(0,rawTrades.length,...trades);
 ctx.syncHoldingsFromTrades();
 ctx.recomputeRows();
 return rows[0];
}
const first=buy(1,100,1300);
assert.equal(row([first]).priceUnverified,true,'latest live FX cannot substitute dated valuation evidence');
assert.equal(rows[0].evalAmt,130000,'USD never displayed as KRW if dated FX is missing');
assert.equal(ctx._applyPortfolioUsdValuationQuotes({__portfolioUsdValuation:{VOO:mark}}),true);
assert.equal(apply(mark),false,'same evidence should not trigger a full redraw');
assert.equal(row([first]).evalAmt,154000);
assert.equal(rows[0].pnl,24000);
assert.equal(rows[0].usdEffects.price,13000);
assert.equal(rows[0].usdEffects.fx,11000);
ctx.renderMergeView(area);
assert.match(area.innerHTML,/손익 상세/);
assert.match(area.innerHTML,/주가 효과 \+13,000원 \/ 환율 효과 \+11,000원/);
assert.match(area.innerHTML,/환율일 2026-12-02/);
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
assert.equal(row([bad,sell(1),first]).usdEffects.price,13000);
target='sheet-b';
assert.equal(row([first]).usdEffects,null,'connection change never reuses the prior workbook’s evidence');
target='sheet-a';
assert.equal(apply(null),true);
row([first]);
ctx.renderMergeView(area);
assert.match(area.innerHTML,/평가 확인 대기/);
assert.doesNotMatch(area.innerHTML,/환율 효과 \+11,000원/);
console.log('USD valuation display: official dated FX input, independent currency attribution, partial sales, splits, stale/absent FX and real merge renderer PASS.');

if (process.env.USD_PREVIEW_HTML) {
  apply(mark);
  row([first]);
  ctx.renderMergeView(area);
  const index = fs.readFileSync('src/web/index.html','utf8');
  const css = [...index.matchAll(/<link rel="stylesheet" href="(styles\/[^"?]+)(?:\?[^"]*)?">/g)]
    .map(([,file])=>fs.readFileSync('src/web/'+file,'utf8')).join('\n');
  fs.writeFileSync(process.env.USD_PREVIEW_HTML, `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}
    body{margin:0;font-family:"Noto Sans CJK KR",sans-serif}.preview-title{padding:18px 14px 12px}.preview-title h1{font-size:19px;margin:0 0 5px}.preview-title p{font-size:12px;margin:0;color:var(--muted)}</style>
    <body><main class="wrap" style="padding:0 10px"><header class="preview-title"><h1>미국 ETF · 원화 손익</h1><p>가상 거래 · 모바일 미리보기 (운영 미반영)</p></header>
    <div id="view-area" data-active-view="merge">${area.innerHTML}</div></main>
    <script>document.querySelector('[aria-controls="merge-detail-0"]').addEventListener('click',()=>{
      const el=document.getElementById('merge-detail-0');
      el.style.display=el.style.display==='none'?'table-row':'none';
      document.querySelector('[aria-controls="merge-detail-0"]').setAttribute('aria-expanded',String(el.style.display==='table-row'));
    });document.querySelector('[aria-controls="merge-detail-0"]').click();</script></body></html>`);
}
