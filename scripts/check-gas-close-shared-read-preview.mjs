import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {composeGas9318EsClockFormat} from './compose-gas9318-es-clock-format.mjs';
import {withCloseSharedReadPreview} from './compose-gas-close-shared-read-preview.mjs';

const old = composeGas9318EsClockFormat();
const next = withCloseSharedReadPreview(old);
new vm.Script(next);
const date = '2026-12-03';
const units = [{code:'F00001',provider:'H',units:2000},{code:'F00002',provider:'K',units:3000},
  {code:'F00003',provider:'F',units:0}];
const row = (code, d, price, provider) => [d,code,'',price,d,'','','',provider];
const rows = [
  row('F00001','2026-12-02',900,'H'),row('F00001',date,1000,'H'),
  row('F00002','2026-12-02',1200,'K'),row('F00002','2026-12-04',4000,'K'),
  row('F00002',date,9999,'WRONG'),row('F00003',date,3000,'F')
];
function fn(src,n) {
 const start=src.indexOf('function '+n+'(');
 assert(start>=0,n);
 return src.slice(start,src.indexOf('\n}',start)+2);
}
function run(src, scoped, inputs=rows, partial=false) {
 let navReads=0, configReads=0;
 const ctx=vm.createContext({FUND_NAV_SHEET:'nav',_readFundUnits(){configReads++;return units;},
  _isFundCode:c=>/^F\d{5}$/.test(c),_normalizeDate:x=>x,_cleanCode:x=>x,
  _fundUnitsAtDate:(configs,c)=>configs.find(x=>x.code===c)});
 const ss={ getSheetByName:()=>({getLastRow:()=>inputs.length+1,getLastColumn:()=>9,
  getRange:(r,c,n,w)=>{assert.deepEqual([r,c,n,w],[2,1,inputs.length,9]);
   return {getValues(){navReads++;return partial ? inputs.slice(1):inputs;}};}}) };
 for(const n of ['_fundNavEvaluationFromRows','_getFundEvaluationAtDate']) vm.runInContext(fn(src,n),ctx);
 const shared=scoped?{configs:ctx._readFundUnits(),rows:null}:undefined;
 const values=units.map(x=>ctx._getFundEvaluationAtDate(ss,x.code,date,shared));
 return {values:JSON.parse(JSON.stringify(values)),navReads,configReads};
}
test('published valuation and optimized exact-date/carry agree, with no future/wrong-provider/zero-unit substitution',()=>{
 const before=run(old,false), after=run(next,true);
 assert.deepEqual(after.values,before.values);
 assert.deepEqual(after.values.map(x=>x&&[x.evalAmt,x.carried]),[[2000,false],[3600,true],null]);
 assert.deepEqual([before.navReads,before.configReads,after.navReads,after.configReads],[3,3,1,1]);
 assert.deepEqual(run(next,false),before);
});
test('conflicting exact NAV, partial reads and independent build freshness',()=>{
 const conflicting=[...rows,row('F00001',date,1010,'H')];
 assert.throws(()=>run(next,true,conflicting),/NAV 충돌/);
 assert.throws(()=>run(next,true,rows,true),/CLOSE_NAV_READ_INCOMPLETE/);
 assert.equal(run(next,true,rows.filter(r=>r[1]!=='F00001')).values[0],null);
});
test('planner, financial writer and readback are unchanged',()=>{
 for(const n of ['_snapshotRewritePlan','writeSnapshotRows','_writeSnapshotDateScoped_','diagnoseSnapshotIntegrity','_fundNavEvaluationFromRows'])
  assert.equal(fn(next,n),fn(old,n),n);
 const close=fn(next,'saveDailyPriceHistory');
 assert.match(close,/reuseCloseFundReads = !!\(deferQueueCompletion && !targetDate && closeVerification.required[\s\S]+?closeVerification.confirmed === closeVerification.expected[\s\S]+?_krxCalendarStatus_\(requestedCloseDate\) === 'OPEN'/);
});
