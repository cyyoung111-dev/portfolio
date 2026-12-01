import assert from 'node:assert/strict';
import vm from 'node:vm';
import {composeGas9307Portfolio} from './compose-gas9307-portfolio.mjs';
import {readOfficialCredit} from './briefing-kofia-liquidity.mjs';

const source=composeGas9307Portfolio();
new vm.Script(source);
const ctx=vm.createContext({_issue507GateInside_:true,_normalizeDate:x=>x,_cleanCode:x=>x});
for(const name of ['_applyHoldingTrade','_snapshotHoldingState','_buildHoldingsByRequestedDate','calcHoldingsAtDate','_snapshotDateValues_','_kofiaCreditRow_','handleKofiaCreditReadOnly']){
 const i=source.indexOf('function '+name+'(');
 assert.notEqual(i,-1);
 vm.runInContext(source.slice(i,source.indexOf('\n}',i)+2),ctx);
}
const first='2026-11-24',last='2026-11-26';
const trade=(d,t,a,q,p)=>[d,t,a,'종목','TEST',q,p,'주식'];
const trades=[trade(last,'sell','ISA',1,140),trade(first,'buy','ISA',1,100),trade('2026-11-25','buy','일반',1,200)];
assert.equal(ctx.calcHoldingsAtDate(trades,last,{}).TEST.costAmt,200);
assert.equal(ctx.calcHoldingsAtDate(trades,last,{}).TEST.qty,1);
const timeline=ctx._buildHoldingsByRequestedDate(trades,[first,last],{});
assert.equal(timeline[first].TEST.costAmt,100);
assert.equal(timeline[last].TEST.costAmt,200);
const rows=[[first,1],[last,2],[first,3],[first,4],[last,5]];
const calls=[];
const sheet={getLastRow:()=>6,getRange:(r,c,n,w)=>({getValues:()=>{
 calls.push([r,n,w]);return rows.slice(r-2,r-2+n).map(x=>x.slice(0,w));
}})};
assert.deepEqual(Array.from(ctx._snapshotDateValues_(sheet,first),r=>r[1]),[1,3,4]);
assert.deepEqual(calls,[[2,5,1],[2,1,12],[4,2,12]]);
const raw={basDt:'20261124',crdTrFingWhl:'10000000',crdTrFingScrs:'6000000',crdTrFingKosdaq:'4000000'};
const sample=(rows)=>({pageNo:1,totalCount:rows.length,items:{item:rows}});
const validated=ctx._kofiaCreditRow_(sample([raw]),first,last);
assert.equal(validated.total,10000000);
assert.equal(ctx._kofiaCreditRow_(sample([raw,raw]),first,last),null);
assert.equal(ctx._kofiaCreditRow_(sample([{...raw,crdTrFingWhl:'9999999'}]),first,last),null);
assert.equal(ctx._kofiaCreditRow_(sample([{...raw,basDt:'20261230'}]),first,last),null);
ctx.jsonError=error=>({error});ctx._nhProxyAuthenticated_=()=>false;
assert.equal(ctx.handleKofiaCreditReadOnly({}).error,'KOFIA_AUTH_REQUIRED');
const mock=async()=>({ok:true,json:async()=>({status:'ok',state:'VERIFIED',asOf:last,http:200,providerCode:'00',unit:'KRW',row:validated})});
const proof=await readOfficialCredit(last,{url:'https://script.google.com/macros/s/test/exec',token:'fixture',fetchImpl:mock});
assert.deepEqual(proof,{state:'VERIFIED',date:first,balanceMillion:10,kospiMillion:6,kosdaqMillion:4});
console.log('거래 계좌별 원가·영향일, 날짜별 비연속 행, 공식 신용융자 단위·중복·시장합계 검증 통과');
