import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {collectPreview,parseBci2026,parseLtpzTrial} from './preview-usd-dividend-sources.mjs';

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
const withoutKey = await collectPreview('',{pdf,request:()=>assert.fail('do not query authenticated provider without a key')});
assert.deepEqual(withoutKey.events.map(r=>r.status),['estimate','unavailable']);
const mockKey = 'test-key-local-only';
const result = await collectPreview(mockKey,{pdf,request:async (url,opts) => {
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
const src=fs.readFileSync('src/web/features/dividend/mgmt_div.js','utf8');
const slice=src.slice(src.indexOf('function _validateUsdSourcePreview('),src.indexOf('const USD_DIVIDEND_KEY_PREFIX'));
const element=()=>({append(...nodes){this.nodes.push(...nodes)},nodes:[],replaceChildren(){this.nodes=[];this.textContent=''}});
const ctx=vm.createContext({document:{createElement:element},DIVDATA:Object.freeze({})});
vm.runInContext(slice,ctx);
assert.equal(ctx._validateUsdSourcePreview(result)[0].amount,5.1729);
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
