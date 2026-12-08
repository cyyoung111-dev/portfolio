import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
const after=fs.readFileSync(new URL('./quote-read-path.review.gs.txt',import.meta.url),'utf8').trimEnd();
const digest=s=>createHash('sha256').update(s).digest('hex');
assert.equal(digest(after),'aee78906cb2c0ab7627eee7f3149b041518724ca5a3007332b43c39902e37cdd','review fragment hash');
const replacements=[
 ['var triggerState = _ensureDailyTriggersOncePerDay(todayStr);',
 'var triggerState = persist ? _ensureDailyTriggersOncePerDay(todayStr) : {checked:false, autoFixed:false};'],
 ['var existingForDate = (saveDate === todayStr) ? phPrices : getPriceHistoryRow(ss, saveDate);',
 'var existingForDate = persist ? ((saveDate === todayStr) ? phPrices : getPriceHistoryRow(ss, saveDate)) : null;'],
 ['if (canPersistConfirmed && (!existingForDate[code] || Number(existingForDate[code]) !== Number(nextPrice))) {',
 'if (persist && canPersistConfirmed && (!existingForDate[code] || Number(existingForDate[code]) !== Number(nextPrice))) {']
];
// Undo precisely the three review substitutions to reconstruct the pinned
// production function before exercising it with entirely synthetic inputs.
let before=after;
for(const [a,b] of replacements){assert.equal(before.split(b).length,2);before=before.replace(b,a);}
assert.equal(digest(before),'8be87096f384b8a84596cf2e8d9ca4f555aa76ebe3e72ca25859a6ee0217dbb0','pinned original function hash');
const names=['A','B','C','D'];
const now='2026-06-03',prior='2026-06-02';
function run(fn,{persist,foreign=true,cached=null}){
 const hits={schedule:0,historyToday:0,historyPrior:0,latest:0,upsert:0,rebuild:0,snapshotSource:0,fx:0,snapshotEnsure:0};
 const get=(x)=>{hits[x]++};
 const ctx=vm.createContext({persist,jsonOk:x=>x,jsonError:x=>{throw Error(x)},today:()=>now,getss:()=>({}),
 getCodeItems:()=>names.map(code=>({code,name:code,currency:code==='D'&&foreign?'USD':'KRW'})),
 getPriceHistoryRow:(_,d)=>{get(d===now?'historyToday':'historyPrior');return{}},
 getLatestPriceHistoryEntries:()=>{get('latest');return {B:{price:999,date:'2026-06-03'},C:{price:10,date:'2026-05-22'}}},
 _newPriceLookupTimings_:()=>({}),_priceTimingAdd_:()=>{},_normalizeDate:x=>x,
 _ensureDailyTriggersOncePerDay:()=>{get('schedule');return{autoFixed:true}},
 _ensureSnapshotExistsForDate:()=>{get('snapshotEnsure');return true},
 batchUpsertPriceHistory:()=>get('upsert'),_updateTodaySnapshotSource:()=>get('snapshotSource'),
 _rebuildSnapshotForDateFromHistory:()=>get('rebuild'),
 _latestDateFromPriceDates(x){return Object.values(x).sort().at(-1)||''},
 fetchExchangeRates:()=>{get('fx');return {USD:1234}},
 _hasUsdPriceItems:l=>l.some(x=>x.currency==='USD'),_isConfirmedHistoryPrice_:x=>x.source==='KRX',
 fetchPricesToss:()=>foreign?{D:{source:'NH',price:100,currency:'USD'}}:{},
 fetchPricesKrx:()=>Object.fromEntries(names.filter(n=>n!=='D'||!foreign).map(n=>[n,{price:100,usedDate:prior,source:'KRX'}])),
 CacheService:{getScriptCache:()=>({get:()=>cached&&JSON.stringify(cached),put(){}})},
 Utilities:{base64EncodeWebSafe:()=> 'a',computeDigest:()=> 'b',DigestAlgorithm:{SHA_256:'X'}},
 Logger:{log(){}},Object,names});
 const result=JSON.parse(JSON.stringify(vm.runInContext(fn+'\nhandleGetPricesCompat(names.join(","),persist);',ctx)));
 delete result.priceLookup?.serverElapsedMs;
 return {result,hits};
}
for(const foreign of [true,false])test("read path: "+(foreign?"mixed currency":"KRW only"),()=>{
 const init=run(before,{persist:false,foreign}),fix=run(after,{persist:false,foreign});
 assert(init.hits.schedule===1&&init.hits.historyPrior>=3);
 assert.equal(fix.hits.schedule,0);assert.equal(fix.hits.historyPrior,0);
 for(const k of ['historyToday','latest','upsert','rebuild','snapshotSource','fx','snapshotEnsure'])assert.equal(fix.hits[k],init.hits[k]);
 for(const k of ['prices','priceDates','priceCurrencies','missing','exchangeRates'])assert.deepEqual(fix.result[k],init.result[k]);
 assert.equal(fix.result.priceLookup.triggerAutoFixed,false);
 assert.equal(fix.result.priceLookup.confirmedSnapshotDate,'');
 assert.deepEqual(run(before,{persist:true,foreign}),run(after,{persist:true,foreign}));
 const cached={prices:{A:123},priceLookup:{confirmedSnapshotDate:prior}};
 assert.deepEqual(run(before,{persist:true,foreign,cached}),run(after,{persist:true,foreign,cached}));
 const cacheFix=run(after,{persist:false,foreign,cached});
 assert.equal(cacheFix.hits.schedule,0);assert.equal(cacheFix.hits.snapshotEnsure,0);
});
