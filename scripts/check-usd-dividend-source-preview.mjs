import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseVanguard2026,parseEmlc2026,parseNvdaDec2026,collectFive,VG_CAL,EMLC_CAL,EMLC_IQ,NVDA_IR,NVDA_EVENT,vgUrl} from './usd-dividend-seven-sources.mjs';
import vm from 'node:vm';
import {collectPreview,parseBci2026,parseLtpzTrial,parseLtpzEtfiq} from './preview-usd-dividend-sources.mjs';

const estimate = `abrdn ETFs Estimated Capital Gain Distributions
abrdn Bloomberg All Commodity Longer Dated Strategy K-1 Free ETF $7.3815 19.18% - - 12/30/26 12/30/26 12/31/26
abrdn Bloomberg All Commodity Strategy K-1 Free ETF $5.1729 19.94% - - 12/30/26 12/30/26 12/31/26
Amounts are estimates`;
const calendar = `abrdn ETFs - Annual Distributions
December 2026
abrdn Bloomberg All Commodity Strategy K-1 Free ETF BCI 12/30/2026 12/30/2026 12/31/2026
abrdn Bloomberg All Commodity Longer Dated Strategy K-1 Free ETF BCD 12/30/2026 12/30/2026 12/31/2026`;
assert.equal(parseBci2026(estimate,calendar).status,'estimate');
assert.equal(parseBci2026(estimate,calendar).amount,5.1729);
assert.throws(()=>parseBci2026(estimate,calendar.replace('12/31/2026','12/30/2026')));
assert.throws(()=>parseBci2026(estimate.replace('Amounts are estimates','Final'),calendar));
assert.throws(()=>parseBci2026(estimate,calendar+calendar));
const trial = {status:'OK',results:[{ticker:'LTPZ',cash_amount:0.43,currency:'USD',ex_dividend_date:'2026-12-01',
  pay_date:'2026-12-03',declaration_date:'2026-11-30'}]};
assert.equal(parseLtpzTrial(trial).status,'provider_review');
assert.throws(()=>parseLtpzTrial({...trial,next_url:'x'}));
assert.throws(()=>parseLtpzTrial({...trial,results:[{...trial.results[0],currency:'CAD'}]}));
assert.throws(()=>parseLtpzTrial({...trial,results:[{...trial.results[0],cash_amount:0.34}]}));
assert.throws(()=>parseLtpzTrial({...trial,results:[...trial.results,...trial.results]}));
const pdf = async url => url.includes('5e9e5fb4') ? estimate : calendar;
const withoutKey = await collectPreview('',{pdf,publicRequest:async()=>({ok:false}),request:()=>assert.fail('do not query authenticated provider without a key')});
assert.deepEqual(withoutKey.events.map(r=>r.status),['estimate','unavailable']);
const mockKey = 'test-key-local-only';
const result = await collectPreview(mockKey,{pdf,publicRequest:async()=>({ok:false}),request:async (url,opts) => {
  assert.equal(url.origin,'https://api.massive.com');
  assert.equal(url.pathname,'/stocks/v1/dividends');
  assert.equal(url.searchParams.get('ticker'),'LTPZ');
  assert.equal(url.searchParams.get('ex_dividend_date'),'2026-12-01');
  assert.equal(opts.headers.Authorization,'Bearer '+mockKey);
  assert.equal(opts.redirect,'error');
  return {ok:true,json:async()=>trial};
}});
assert.deepEqual(result.events.map(r=>r.status),['estimate','provider_review']);
assert.ok(!JSON.stringify(result).includes(mockKey));
const pimco = `PIMCO ETFs - 2026 Dividend Calendar by Ex-Date Month
MONTHLY DISTRIBUTION
Ex-Dividend Date 02/02/26 03/02/26 04/01/26 05/01/26 06/01/26 07/01/26 08/03/26 09/01/26 10/01/26 11/02/26 12/01/26 12/31/26 12/09/26
Record Date 02/02/26 03/02/26 04/01/26 05/01/26 06/01/26 07/01/26 08/03/26 09/01/26 10/01/26 11/02/26 12/01/26 12/31/26 12/09/26
Payable Date 02/04/26 03/04/26 04/03/26 05/05/26 06/03/26 07/06/26 08/05/26 09/03/26 10/05/26 11/04/26 12/03/26 01/05/27 12/11/26
LTPZ: PIMCO 15+ Year U.S. TIPS Index Exchange-Traded Fund`;
const now = new Date('2026-12-04T00:20:00Z');
const iq = {schemaVersion:1,ticker:'LTPZ',cite:{publisher:'ETFIQ',as_of:'2026-12-01'},asOf:'2026-12-01',
  last:'2026-12-01',payments:[{ex:'2026-12-01',amount:0.43}],
  v2:{declared:{held:[],last:{ex:'2026-12-01',record:'2026-12-01',pay:'2026-12-03',amount:0.43,
    status:'ex, pay date ahead',disagree:[],feed:'Tiingo end-of-day distributions',payFrom:'Tiingo corporate actions',
    confirmedBy:[{kind:'Tiingo corporate actions',amount:0.43}]}}}};
assert.equal(parseLtpzEtfiq(iq,pimco,now).payDate,'2026-12-03');
assert.throws(()=>parseLtpzEtfiq(iq,pimco.replace('12/03/26','12/04/26'),now),/mismatch/);
assert.throws(()=>parseLtpzEtfiq(iq,pimco.replace('LTPZ:','BCI:'),now));
assert.throws(()=>parseLtpzEtfiq(iq,pimco,new Date('2026-12-15T00:00:00Z')),/stale/);
const noDate = structuredClone(iq);
delete noDate.v2.declared.last.pay;
assert.throws(()=>parseLtpzEtfiq(noDate,pimco,now));
const projection = structuredClone(iq);
projection.v2.declared.last.status = 'estimated';
assert.throws(()=>parseLtpzEtfiq(projection,pimco,now));
let fallbackRequests=0;
const noKeyLiveShape=await collectPreview('',{now,
  pdf:async url=>url.includes('pimco.com') ? pimco : pdf(url),
  publicRequest:async url=>{
    assert.equal(url,'https://etfiq.com/data/dividends/ltpz.json');
    return {ok:true,headers:{get:()=> 'application/json'},text:async()=>JSON.stringify(iq)};
  },
  request:()=>{fallbackRequests++;throw Error('do not call authenticated API');},
});
assert.equal(fallbackRequests,0);
assert.deepEqual(noKeyLiveShape.events.map(r=>r.status),['estimate','provider_review']);
const vgFunds={VCLT:'92206C813',EDV:'921910709',VT:'922042742'};
const vgs=Object.fromEntries(Object.entries(vgFunds).map(([ticker,cusip])=>[ticker,{dashboard:{ticker},overview:{cusip},
  distributions:{incomeCapitalGains:[{type:'Dividend',recordDate:'12/1/2026',payableDate:'12/3/2026',share:'$0.1234'}]}}]));
const vc=Object.entries(vgFunds).map(([ticker,id])=>ticker+' '+id+' '+ticker+' 12/01/26 12/01/26 12/03/26').join('\n');
const ei=structuredClone(iq);
ei.ticker='EMLC'; ei.v2.declared.last.pay='2026-12-04';
const ec='VanEck J.P. Morgan EM Local Currency Bond ETF EMLC\nMonthly Distribution Dates\n11/30/2026 12/1/2026 12/1/2026 12/4/2026\nQuarterly Distribution Dates';
const ni='NVIDIA Announces Financial Results for Third Quarter Fiscal 2027. NVIDIA will pay its next quarterly cash dividend of $0.25 per share on December 23, 2026, to all shareholders of record on December 2, 2026.';
const ne={ex_date:'2026-12-02',dividends:[{symbol:'NVDA',type:'stock',special:false,status:'recorded',amount:0.25,pay_date:'2026-12-23'}]};
assert.equal(parseVanguard2026('EDV',vgs.EDV,vc).amount,0.1234);
assert.throws(()=>parseVanguard2026('VT',vgs.EDV,vc));
assert.throws(()=>parseVanguard2026('VT',vgs.VT,vc.replaceAll('12/03/26','12/04/26')));
assert.equal(parseEmlc2026(ei,ec,now).payDate,'2026-12-04');
assert.throws(()=>parseEmlc2026(ei,ec.replace('12/4/2026','12/3/2026'),now));
assert.equal(parseNvdaDec2026(ni,ne).amount,0.25);
assert.throws(()=>parseNvdaDec2026(ni.replace('$0.25','$0.01'),ne));
let sharedVgCalls=0;
const five=await collectFive({now,pdf:async u=>u===VG_CAL?(sharedVgCalls++,vc):u===EMLC_CAL?ec:'',html:async u=>u===NVDA_IR?ni:'',
  json:async u=>u===EMLC_IQ?ei:u===NVDA_EVENT?ne:vgs[Object.keys(vgs).find(t=>vgUrl(t)===u)]});
assert.equal(sharedVgCalls,1);
assert.deepEqual(five.map(r=>r.ticker),['EMLC','VCLT','EDV','VT','NVDA']);
assert.ok(five.every(r=>r.status==='provider_review'));
const withVgTimeout=await collectFive({now,pdf:async u=>{if(u===VG_CAL)throw Error('timeout');return ec;},
  html:async()=>ni,json:async u=>{await new Promise(r=>setImmediate(r));return u===EMLC_IQ?ei:u===NVDA_EVENT?ne:vgs[Object.keys(vgs).find(t=>vgUrl(t)===u)];}});
assert.deepEqual(withVgTimeout.map(r=>r.status),['provider_review','unavailable','unavailable','unavailable','provider_review']);

const src=fs.readFileSync('src/web/features/dividend/mgmt_div.js','utf8');
const slice=src.slice(src.indexOf('function _validateUsdSourcePreview('),src.indexOf('const USD_DIVIDEND_KEY_PREFIX'));
const element=()=>({append(...nodes){this.nodes.push(...nodes)},nodes:[],replaceChildren(){this.nodes=[];this.textContent=''}});
const ctx=vm.createContext({document:{createElement:element},DIVDATA:Object.freeze({})});
vm.runInContext(slice,ctx);
assert.equal(ctx._validateUsdSourcePreview(result)[0].amount,5.1729);
const allSeven={...noKeyLiveShape,events:[...noKeyLiveShape.events,...five]};
assert.equal(ctx._validateUsdSourcePreview(allSeven).length,7);
const iau = {ticker:'IAU',status:'no_regular_distribution',source:'https://www.ishares.com/us/literature/fact-sheet/iau-ishares-gold-trust-fund-fact-sheet-en-us.pdf'};
const allEight={...allSeven,events:[...allSeven.events,iau]};
assert.equal(ctx._validateUsdSourcePreview(allEight).length,8);
assert.throws(()=>ctx._validateUsdSourcePreview({...allEight,events:[iau,{...iau}]}));
assert.throws(()=>ctx._validateUsdSourcePreview({...allEight,events:[{...iau,amount:0}]}));
assert.throws(()=>ctx._validateUsdSourcePreview({...allEight,events:[{...iau,ticker:'NVDA'}]}));

const qty=ctx._usdPreviewEligibleShares;
const buy=(code,date,qty,acct='a')=>({code,date,qty,acct,tradeType:'buy'});
const sell=(code,date,qty,acct='a')=>({code,date,qty,acct,tradeType:'sell'});
const held=(code,qty,acct='a')=>({code,qty,acct});
const d='2026-12-04',ex='2026-12-01';
assert.equal(qty('EMLC',ex,d,[buy('EMLC','2025-12-30',3),buy('EMLC',ex,2)],[held('EMLC',5)]),3);
assert.equal(qty('EMLC',ex,d,[buy('EMLC','2025-12-30',3),sell('EMLC','2026-12-02',3)],[]),3);
assert.equal(qty('EMLC',ex,d,[buy('EMLC','2026-01-02',3)],[held('EMLC',3)]),null);
assert.equal(qty('EMLC',ex,d,[buy('EMLC','2025-12-30',3)],[held('EMLC',4)]),null);
assert.equal(qty('NVDA','2026-12-02',d,[buy('NVDA','2026-12-02',2)],[held('NVDA',2)]),0);
assert.equal(qty('NVDA','2026-12-02',d,[buy('NVDA','2026-12-01',2)],[held('NVDA',2)]),2);
assert.equal(qty('BCI','2026-12-30',d,[buy('BCI','2025-12-30',2)],[held('BCI',2)]),null);
assert.equal(ctx._validateUsdSourcePreview(noKeyLiveShape)[1].asOf,'2026-12-01');
assert.throws(()=>ctx._validateUsdSourcePreview({...result,events:[{...result.events[0],status:'provider_review'}]}));
assert.throws(()=>ctx._validateUsdSourcePreview({...result,events:[{...result.events[0],exDate:'2026-12-99'}]}));
assert.throws(()=>ctx._validateUsdSourcePreview({...result,events:[{...result.events[0],source:'javascript:evil()'}]}));
const output=element();
const input={files:[{size:700,text:async()=>JSON.stringify(result)}],closest:()=>({querySelector:()=>output})};
await ctx._loadUsdSourcePreviewFromFile(input);
assert.equal(output.nodes.length,2);
assert.match(output.nodes[0].nodes[0].textContent,/운용사 예상.*\$5\.1729/);
assert.match(output.nodes[1].nodes[0].textContent,/공급사 대조용/);
assert.deepEqual(Object.keys(ctx.DIVDATA),[],'preview cannot update financial records');
input.files=[{size:17000,text:()=>assert.fail('oversize file read')}];
await ctx._loadUsdSourcePreviewFromFile(input);
assert.match(output.textContent,/변경하지 않았어요/);
assert.match(fs.readFileSync('src/web/app/event_delegation.js','utf8'),/data-usd-source-preview-file/);
console.log('USD source preview PASS: issuer schedule gate, estimate separation, provider parity, missing key, import validation, zero writes.');
