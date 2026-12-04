import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { composeHistoryValuationAttribution } from './lib/history-valuation-attribution.mjs';

const date = '2026-12-03';
const kr = {key:'ISA:005930', date, qty:2, currency:'KRW', valueKrw:270000, costKrw:250000};
const usd = {key:'USD:VOO', date, qty:1, currency:'USD', valueKrw:150120, costKrw:130000,
  quoteDate:date, fxDate:date, usdCost:100, usdQuote:108, valuationFx:1390, executionBasisReconciled:true};
const result = composeHistoryValuationAttribution({date, total:40120, rows:[kr,usd]});
assert.deepEqual(result, {basis:'HOLDINGS_EXACT_DATE_V1', date, instrumentPnlKrw:30400, fxPnlKrw:9720});
assert.equal(composeHistoryValuationAttribution({date, total:20000, rows:[kr]}).fxPnlKrw, 0);
for (const patch of [{quoteDate:'2026-12-02'}, {fxDate:'2026-12-02'}, {executionBasisReconciled:false},
  {usdCost:null}, {valueKrw:150119}, {currency:'EUR'}, {key:kr.key}]) {
  assert.equal(composeHistoryValuationAttribution({date, total:40120, rows:[kr,{...usd,...patch}]}), null);
}
assert.equal(composeHistoryValuationAttribution({date, total:40119, rows:[kr,usd]}), null);

const id = x => x;
const context = vm.createContext({
  HISTORY_BLOCKING_INTEGRITY_STATUSES:['BAD'], _fmtHistDateShortWeek:id, _normalizeHistDate:id,
  _buildCashflowAdjustedReturnIndex:()=>[], _fmtAxisKrw:id, _fmtKrw: n=>n.toLocaleString('ko-KR')+'원',
  _escapeHtml:id, pSign:()=>'', _fmtHistDateCompact:id,
});
const src = fs.readFileSync('src/web/views/views_history.js','utf8');
vm.runInContext(src, context);
const wrap = {clientWidth:390};
const pts = [
  {date:'2026-12-01', evalAmt:420120, costAmt:380000, valuationAttribution:{...result,date:'2026-12-01'}},
  {date:'2026-12-02', evalAmt:420120, costAmt:380000, valuationAttribution:result},
  {date, evalAmt:420120, costAmt:380000, valuationAttribution:result},
];
context._drawHistoryChart(wrap,pts,'day',{});
assert.match(wrap.innerHTML,/원화 평가손익 \+40,120원 = 상품 평가손익 \+30,400원 \+ 환율 평가손익 \+9,720원/);
assert.match(wrap.innerHTML,/2026-12-02|근거 미확보/);
const layer = wrap.innerHTML.match(/<g data-history-fx-layer visibility="hidden">([\s\S]*?)<\/g>/)[1];
assert.equal((layer.match(/<circle/g)||[]).length,2);
assert.doesNotMatch(layer,/<polyline/); // isolated proven points on both sides of a missing date
assert.match(wrap.innerHTML,/data-history-fx-detail hidden/);
const changed = [];
const checkbox = {checked:true, matches:()=>true, toggleAttribute:(...a)=>changed.push(a)};
const target = {querySelector:()=>({setAttribute:(...a)=>changed.push(a),toggleAttribute:(...a)=>changed.push(a)})};
context._historyAttributionToggle({target:checkbox,currentTarget:target});
assert.deepEqual(changed,[['checked',true],['visibility','visible'],['hidden',false]]);
context._drawHistoryChart(wrap,pts.map(p=>({...p,valuationAttribution:undefined})),'day',{});
assert.match(wrap.innerHTML,/var\(--green\).*stroke-width="2.5"/);
assert.match(wrap.innerHTML,/환율선이 비어 있습니다/);
assert.match(wrap.innerHTML,/data-history-fx-layer visibility="hidden"><\/g>/);
assert.match(fs.readFileSync('src/web/views/views_history_render.js','utf8'),
  /histChartWrap'\)\?\.addEventListener\('change', _historyAttributionToggle\)/);
console.log('PASS: dated holdings attribution, missing evidence gaps, default totals, and chart controls');

const boundary={date:'2026-01-01',evalAmt:420120,costAmt:380000,
  valuationAttribution:{...result,basis:'HOLDINGS_CLOSED_FX_CARRY_V1',date:'2026-01-01',fxSourceDate:'2025-12-30'}};
context._drawHistoryChart(wrap,[boundary,{...pts[0]}],'day',{});
assert.match(wrap.innerHTML,/외환 휴장 이월 2025-12-30/);
assert.equal(context._historyValuationAttribution({...boundary,valuationAttribution:{...boundary.valuationAttribution,fxSourceDate:'2026-01-02'}},boundary.date,40120),null);
