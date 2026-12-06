import assert from 'node:assert/strict';
import vm from 'node:vm';
import {pathToFileURL} from 'node:url';
import {prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';
import {composeGas9319HistoryFxCandidate} from './compose-gas9319-history-fx-candidate.mjs';

export function assertHistoryFxCandidate(candidate,base){
new vm.Script(candidate);
const functions = src => Object.fromEntries(Array.from(src.matchAll(/^function ([\w$]+)\(/gm), m=>[m[1],src.slice(m.index,src.indexOf('\n}',m.index)+2)]));
const cf=functions(candidate), bf=functions(base);
assert.deepEqual(Object.keys(bf).filter(k=>bf[k]!==cf[k]),['_historySourceBuild','handleGetHistorySource']);
assert.deepEqual(Object.keys(cf).filter(k=>!bf[k]),['_historyFxAdvance_','_historyFxExactRate_','_historyFxRateProof_','_historyFxComposeDate_']);
assert.doesNotMatch(cf._historyFxAdvance_+cf._historyFxExactRate_+cf._historyFxRateProof_+cf._historyFxComposeDate_,/setValues|appendRow|fetch\(|SpreadsheetApp|CacheService/);

const date='2026-12-03', prior='2026-12-02';
const trade=(type,account,qty,usd,fx,day=prior,ratio='')=>[
  day,type,account,'VOO','VOO',qty, usd && fx ? Math.round(usd*fx) : 130000,'ETF','',ratio,'',usd,fx];
const header=Array(14).fill(''); header[11]='외화단가'; header[12]='매입환율';
const quote={date,price:108,source:'NH_REGULAR_CLOSE'};
const kr=[date,'005930','Samsung',2,125000,250000,135000,270000,20000,8,'KRX_OFFICIAL'];
const us=[date,'VOO','VOO',1,130000,130000,150120,150120,20120,15,'NH_REGULAR_CLOSE'];
function read(input={}) {
  const ledger=input.ledger??[trade('buy','A',2,100,1300),trade('sell','A',1,110,1400,date)];
  const idx={
    nameToCode:{VOO:'VOO'}, historyCurrencyByCode:{VOO:'USD','005930':'KRW'},
    fxSeriesByCurrency:{USD:input.rates??[{date,rate:1390}]},
    historyPriceSeriesByCode:{VOO:input.quotes??[quote]},priceSeriesByCode:{VOO:input.allQuotes??[quote]},
  };
  const rawFx=input.rawFx??[['날짜','통화','환율'],...(idx.fxSeriesByCurrency.USD.map(x=>[x.date,'USD',x.rate]))];
  const sandbox=vm.createContext({
    CONFIG:{SHEET_TRADES:'trades'}, getss:()=>({}),
    _normalizeDate:x=>String(x||''),_cleanCode:x=>String(x||''),_getSnapshotIntegritySourceRevision:()=>'stub',
    _indexedLatest:(xs,d)=>xs.filter(x=>x.date<=d).at(-1),
    _isFundCode:x=>x.startsWith('F00'),
    _buildSnapshotRangeReadContext:()=>({valuesByName:{trades:[input.header??header,...ledger], '환율이력':rawFx},readMs:0}),
    _buildSnapshotRangeIndexes:()=>idx, _historyNonTradeHoldings:()=>[], _historySourceDates:()=>[date],
    _historySourceRows:()=>input.rows??[kr,us],
    jsonOk:x=>x,jsonError:message=>({message}),
  });
  vm.runInContext(['_portfolioTradeFxMetadata_','_historySourceSummary','_historyFxAdvance_','_historyFxExactRate_','_historyFxRateProof_',
    '_historyFxComposeDate_','_historySourceBuild','handleGetHistorySource'].map(k=>cf[k]).join('\n'),sandbox);
  return JSON.parse(JSON.stringify(sandbox.handleGetHistorySource(prior,date)));
}
const fx=vm.createContext({});
vm.runInContext(cf._historyFxExactRate_+cf._historyFxRateProof_,fx);
const proof=(series,day)=>JSON.parse(JSON.stringify(fx._historyFxRateProof_(series,day)));
assert.deepEqual(proof([{date:'2025-12-30',rate:1433.9}],'2026-01-01'),
  {rate:1433.9,date:'2025-12-30',method:'CLOSED_CARRY'});
assert.deepEqual(proof([{date:'2026-12-04',rate:1321}],'2026-12-06'),
  {rate:1321,date:'2026-12-04',method:'CLOSED_CARRY'});
assert.equal(proof([{date:'2026-12-03',rate:1326.1}],'2026-12-05'),null,'do not bridge unknown Friday');
assert.equal(proof([{date:'2025-12-30',rate:1433.9},{date:'2026-01-01',rate:0}],'2026-01-01'),null,'invalid exact row stays a gap');
const good=read();
assert.equal(good.snapshots[0].pnl,40120);
assert.deepEqual(good.snapshots[0].valuationAttribution,{
  basis:'HOLDINGS_EXACT_DATE_V1',date,instrumentPnlKrw:30400,fxPnlKrw:9720,
});
const checkGap=(input,status)=>{
  const response=read(input); assert.equal(response.snapshots[0].pnl,40120);
  assert.equal(response.snapshots[0].valuationAttribution,undefined);
  assert.equal(response.sourceSummary.valuationAttributionCoverage[status],1);
};
checkGap({rates:[{date:prior,rate:1390}]},'EXACT_FX_MISSING_OR_CONFLICT');
checkGap({rates:[{date,rate:1380},{date,rate:1390}]},'EXACT_FX_MISSING_OR_CONFLICT');
checkGap({quotes:[{...quote,date:prior}]},'EXACT_CLOSE_MISSING');
checkGap({allQuotes:[{...quote,price:107},quote]},'EXACT_CLOSE_CONFLICT');
checkGap({ledger:[trade('buy','A',1,'','')]},'TRADE_BASIS_MISSING_OR_MISMATCH');
checkGap({header:[]},'TRADE_BASIS_MISSING_OR_MISMATCH');
checkGap({ledger:[trade('buy','A',2,100,1300),trade('sell','B',1,110,1400,date)]},
  'TRADE_BASIS_MISSING_OR_MISMATCH');
assert.equal(read({rows:[kr],rates:[],ledger:[]}).snapshots[0].valuationAttribution.fxPnlKrw,0);
// Full exit resets a missing-basis lot; unrelated execution FX is irrelevant to remaining holdings.
assert.deepEqual(read({ledger:[trade('buy','A',1,'',''),trade('sell','A',1,'',''),
  trade('buy','A',1,100,1300,date)]}).snapshots[0].valuationAttribution,good.snapshots[0].valuationAttribution);
assert.deepEqual(read({ledger:[trade('buy','A',2,50,1300),
  trade('reverse_split','A',0,'','',date,2)]}).snapshots[0].valuationAttribution, good.snapshots[0].valuationAttribution);
return {read,proof,trade,kr,us,quote};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  assertHistoryFxCandidate(composeGas9319HistoryFxCandidate(),prepareCloseQueueRelease().candidate);
  console.log('PASS: exact v9.319 source candidate, historical reader parity, verified FX, strict gaps');
}
