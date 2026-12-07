import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {krxSessionStatus} from './krx-session-calendar.mjs';
import {usSessionStatus} from './us-market-session-calendar.mjs';

const source=readFileSync('src/web/features/settings/settings_fetch.js','utf8');
const fn=name=>source.match(new RegExp('(?:async )?function '+name+'\\([^]*?\\n\\}'))?.[0]||assert.fail(name);
const helpers=source.slice(source.indexOf('const STARTUP_PRICE_CLOSED_DATES'),source.indexOf('async function fetchFromGsheet'));
const real=[fn('_needsServerOnlyPriceLookup'),fn('_isCurrentPriceTarget'),helpers,fn('_normalizeFetchedPriceCurrency'),fn('_fetchFromGsheetInner')].join('\n');

function setup({iso='2026-12-05',local='10:36',domestic=true,foreign=true,stockFailure=false,historyFailure=false,manual=false}={}){
 const calls=[],readEvidence={};
 const date=new Date(iso+'T'+local+':00+09:00');
 const kr={name:'삼성전자',code:'005930',currency:'KRW',market:'KR'};
 const us={name:'엔비디아',code:'NVDA',currency:'USD',market:'US'};
 const active=[...(domestic?[kr]:[]),...(foreign?[us]:[])];
 const c=vm.createContext({Date,Intl,GSHEET_API_URL:'test-gas',window:{},exchangeRates:{},console:{warn(){},info(){}},
  getGsheetConnectionGeneration:()=>1,isGsheetConnectionCurrent:()=>true,normName:(x)=>String(x||'').trim(),normalizeStockCode:x=>x,
  rawHoldings:[...active.map(x=>({...x,qty:1})),...active.filter(x=>x===kr).map(x=>({...x,name:'삼전',qty:2})),{name:'정리한 종목',code:'111111',qty:0}],
  fundDirect:{펀드:1},STOCK_CODE:{삼전:'005930'},EDITABLE_PRICES:[{name:'펀드',code:''}],_gsheetCodeList:active,
  getEPByCode:code=>active.find(x=>x.code===code),getEPWithCode:()=>active,
  _readPortfolioUsdFx:async()=>null,getDateStr:()=>iso,
  _kstDateOffset:(d,offset)=>new Date(Date.parse(d+'T00:00:00Z')+offset*86400000).toISOString().slice(0,10),
  requestGsheetActionJson:(action,params,opts)=>{
    calls.push({action,...params,timeout:opts.timeoutMs,preserveError:opts.preserveError});
    if (action==='getPrices') {
      if(stockFailure)return Promise.resolve({status:'error',errorCode:'CLIENT_TIMEOUT',message:'private-example-no-echo'});
      return Promise.resolve({status:'ok',prices:{NVDA:123.45},priceCurrencies:{NVDA:'USD'},priceDates:{NVDA:'2026-12-04'}});
    }
    if (params.codes==='펀드')return Promise.resolve({status:'error',errorCode:'HTTP_403'});
    if(historyFailure)return Promise.resolve({status:'error',errorCode:'INVALID_RESPONSE'});
    return Promise.resolve({status:'ok',prices:{
      '005930':[{date:'2026-11-20',price:1},{date:'2026-12-04',price:80},{date:'2026-12-05',price:999},{date:'2026-12-06',price:999}],
      NVDA:[{date:'2026-12-04',price:122.25},{date:'2026-12-05',price:999}]
    }});
  },iso,date,manual,readEvidence});
 c.window.MarketDataProvider={normalizeMarketPrice:({closePrice,marketDate,fallback})=>({status:closePrice>0?'OK':'NEEDS_REVIEW',closePrice,sourceDate:marketDate,fallback})};
 vm.runInContext(real,c);
 return {c,calls,readEvidence,go:()=>vm.runInContext("_fetchFromGsheetInner(iso,{startupBudget:true,persist:manual,startupClock:date,readEvidence,targetUrl:'test-gas',generation:1})",c)};
}
const all=setup();
const coverage=vm.runInContext("_startupCacheCoverage(_startupPriceTargets(),{'005930':80,삼성전자:80,삼전:80,NVDA:10,펀드:20,'111111':4,ghost:5})",all.c);
assert.deepEqual(JSON.parse(JSON.stringify(coverage)),{cached:3,total:3},'legacy aliases and sold/unknown positions are not counted twice');
for(let t=Date.UTC(2026,0,1);t<Date.UTC(2028,0,1);t+=86400000){
 const date=new Date(t).toISOString().slice(0,10);
 all.c.testDate=date;
 assert.equal(vm.runInContext("_startupMarketSession('KR',testDate)",all.c),krxSessionStatus(date));
 assert.equal(vm.runInContext("_startupMarketSession('US',testDate)",all.c),usSessionStatus(date));
}
const holiday=await all.go();
assert.equal(all.calls.filter(x=>x.action==='getPrices').length,0);
assert.equal(all.calls.filter(x=>x.codes==='005930,NVDA').length,1);
assert.equal(holiday['005930'],80,'Saturday row must not become a close');
assert.equal(holiday.NVDA,122.25,'USD cents are preserved');
assert.equal(holiday.__gsheetResolvedPriceDate,'2026-12-04');
assert.equal(holiday.__gsheetClosedSessionHistoryOnly,true);
assert.deepEqual(all.readEvidence,{quote:'CLOSED',fundHistory:'HTTP_403',stockHistory:'OK'});
const mixed=setup({local:'05:30'}), mixedResult=await mixed.go();
assert.equal(mixed.calls.find(x=>x.action==='getPrices')?.codes,'NVDA','Friday US session is still open before 06:00 KST');
assert.equal(mixed.calls.find(x=>x.action==='getPriceHistory'&&x.codes!=='펀드')?.codes,'005930');
assert.equal(mixedResult.__gsheetClosedSessionHistoryOnly,false);
const bad=setup({local:'05:30',stockFailure:true,historyFailure:true});
assert.equal(await bad.go(),null);
assert.equal(bad.readEvidence.quote,'CLIENT_TIMEOUT');
assert.equal(bad.readEvidence.stockHistory,'INVALID_RESPONSE');
assert.doesNotMatch(vm.runInContext('_startupReadLabel(readEvidence)',bad.c),/private-example/);
const priorSession=setup({iso:'2026-11-27',local:'01:00'});
const decision=(x,item,iso,time)=>{Object.assign(x.c,{item,testIso:iso,testNow:new Date(time)});return vm.runInContext('_startupClosedTarget(item,testIso,testNow)',x.c);};
assert.equal(decision(priorSession,{market:'US',code:'NVDA'},'2026-11-27','2026-11-27T01:00:00+09:00').to,'2026-11-26','US Thanksgiving assessed on New York date');
assert.equal(decision(priorSession,{market:'KR',code:'005930'},'2026-11-27','2026-11-27T01:00:00+09:00') ,null,'Korea does not inherit Thanksgiving');
assert.equal(decision(priorSession,{currency:'USD',code:'NVDA'},'2026-12-05','2026-12-05T10:36:00+09:00'),null,'do not guess USD market');
const manual=setup({manual:true});
await manual.go();
assert.equal(manual.calls.find(x=>x.action==='getPrices').persist,'1','existing manual flow only');
assert.equal(manual.calls.find(x=>x.action==='getPrices').timeout,90000);
assert.deepEqual(manual.readEvidence,{});
console.log('Startup quote calendar, closed-market history, 40/39 cache regression, scoped diagnostics and manual non-change: PASS.');
