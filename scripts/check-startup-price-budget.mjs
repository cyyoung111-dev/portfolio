import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const load=(n)=>readFileSync(new URL('../src/web/features/settings/'+n,import.meta.url),'utf8');
const s=load('settings_fetch.js'), net=load('settings_net.js');
const exact=(source,name)=>source.match(new RegExp('(?:async )?function '+name+'\\([^]*?\\n\\}'))?.[0]||assert.fail(name);
const realNetwork=["const _issue734LegacyReadTargets_=new Set();",exact(net,'_issue734IsLegacyReadTarget_'),exact(net,'_issue734LegacyReadPolicy_'),exact(net,'fetchWithTimeout'),exact(net,'requestJsonWithPolicy')].join('\n');
let abortSignal,timer,cleared=0;
const ctx=vm.createContext({AbortController,Error,Date,
 setTimeout:x=>{timer=x;return 1;},clearTimeout:()=>cleared++,
 _recordLookupPerf(){},
 fetch:async(_url,{signal})=>{abortSignal=signal;return {ok:true,json:()=>new Promise((_,rej)=>signal.addEventListener('abort',()=>rej(Object.assign(new Error('body timeout'),{name:'AbortError'}))))};}
});
const reading=vm.runInContext(realNetwork+"\nrequestJsonWithPolicy('https://example.invalid',{timeoutMs:12000,waitForBody:true,retry:0,preserveError:true})",ctx);
await new Promise(r=>setImmediate(r));
assert.equal(cleared,0,'bounded read timer stays active after headers');
timer();
const blocked=await reading;
assert(abortSignal.aborted);assert.equal(blocked.errorCode,'CLIENT_TIMEOUT');assert.equal(cleared,1);
const helpers=s.slice(s.indexOf('const STARTUP_PRICE_CLOSED_DATES'),s.indexOf('async function fetchFromGsheet'));
const real=[exact(s,'_needsServerOnlyPriceLookup'),exact(s,'_normalizeFetchedPriceCurrency'),exact(s,'_isCurrentPriceTarget'),helpers,exact(s,'_fetchFromGsheetInner')].join('\n');
const date='2026-12-07',prior='2026-12-04';
async function quotes({startupBudget=true,persist=false,history=true}={}){
 const calls=[], pendingQuote=Promise.withResolvers(), pendingFund=Promise.withResolvers();
 const c=vm.createContext({GSHEET_API_URL:'test-gas',window:{},exchangeRates:{},console:{warn(){},info(){}},
  getGsheetConnectionGeneration:()=>1,isGsheetConnectionCurrent:()=>true,normName:x=>x,normalizeStockCode:x=>x,
  rawHoldings:[{name:'Stock',code:'005930',qty:1}],fundDirect:{Fund:1},STOCK_CODE:{Stock:'005930'},_gsheetCodeList:[],
  EDITABLE_PRICES:[{name:'Fund',code:''}],getEPWithCode:()=>[{name:'Stock',code:'005930'}],
  _kstDateOffset:(_d,days)=>days===-7?'2026-11-28':'2026-09-06',getDateStr:()=>date,
  Date,startupClock:new Date('2026-12-07T10:00:00+09:00'),requestGsheetActionJson:(action,params,opts)=>{
   calls.push([action,params.codes,params.persist,opts.timeoutMs,opts.retry,opts.waitForBody,params.from]);
   return action==='getPrices'?pendingQuote.promise:params.codes==='Fund'?pendingFund.promise:
    Promise.resolve(history?{status:'ok',prices:{'005930':[{date:prior,price:80},{price:999}]}}:null);
  },startupBudget,persist,date
 });
 c.window.MarketDataProvider={normalizeMarketPrice:({closePrice,marketDate})=>({status:closePrice>0?'OK':'NEEDS_REVIEW',closePrice,sourceDate:marketDate})};
 const p=vm.runInContext(real+"\n_fetchFromGsheetInner(date,{startupBudget,persist,startupClock,targetUrl:'test-gas',generation:1})",c);
 await new Promise(r=>setImmediate(r));
 assert.equal(calls.length,2,'fund and stock start in parallel');
 pendingFund.resolve(null);pendingQuote.resolve(null);
 const result=await p;
 assert.equal(calls.length,3,'only one stock history call inside the startup');
 return {result,calls};
}
const fast=await quotes();
assert.deepEqual(fast.calls,[['getPrices','005930','0',30000,0,true,undefined],['getPriceHistory','Fund',undefined,12000,0,true,'2026-09-06'],['getPriceHistory','005930',undefined,12000,0,true,'2026-11-28']]);
assert.equal(fast.result['005930'],80);assert.equal(fast.result.__gsheetUsedStockHistory,true);assert.equal(fast.result.__gsheetResolvedPriceDate,prior);
const cal=await quotes({history:false});assert.equal(cal.result,null);
const manual=await quotes({startupBudget:true,persist:true});assert.deepEqual(manual.calls.map(k=>[k[0],k[2],k[3],k[4],k[5]]),[['getPrices','1',90000,0,undefined],['getPriceHistory',undefined,15000,1,undefined],['getPriceHistory',undefined,15000,1,undefined]]);
const auto=exact(s,'autoLoadPrices');
assert.equal([...auto.matchAll(/await fetchFromGsheet\(/g)].length,1);
assert.match(auto,/fetchFromGsheet\(dateStr, \{ startupBudget: true, readEvidence \}\)/);
assert.match(exact(s,'fetchFromGsheet'),/\|startup=/);
console.log('Passed: response-body timeout, 30+12 second startup budget, one fallback, parallel funds, dated values only, no persistent policy changes.');
