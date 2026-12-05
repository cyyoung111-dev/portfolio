import assert from 'node:assert/strict';
import vm from 'node:vm';
import {isolateGasBusinessLogic} from './gas-business-fixture.mjs';
import {prepareDomesticDividendIdentityReview} from './prepare-domestic-dividend-identity-review.mjs';
const review=prepareDomesticDividendIdentityReview();
assert.deepEqual([review.liveCalls,review.financialWrites,review.deploymentAuthorized],[0,0,false]);
const gas=isolateGasBusinessLogic(review.candidate);
const crno='1101110000000', common='KR7034730002';
const list={srtnCd:'A034730',isinCd:common,basDt:'20261203',crno,itmsNm:'SK'};
const ev={isinCd:common,scrsItmsKcdNm:'보통주',crno,stckIssuCmpyNm:'SK',
  stckGenrDvdnAmt:'6500',dvdnBasDt:'20260401',cashDvdnPayDt:'20260424'};
const pref={...ev,isinCd:'KR703473K016',scrsItmsKcdNm:'우선주',stckGenrDvdnAmt:'6550'};
function response(rows,totalCount=rows.length) {
  return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({response:{
    header:{resultCode:'00'}, body:{totalCount,items:{item:rows}}}})};
}
function run({seed=[list],exact=[list],exactTotal=exact.length,rows=[ev,pref],rowTotal=rows.length,other=false}={}) {
  const calls=[], ctx=vm.createContext({Logger:{log(){throw Error('raw logging');}}});
  vm.runInContext(gas,ctx);
  ctx.getss=()=>{throw Error('financial Sheet access forbidden in isolated test');};
  ctx.jsonOk=x=>({status:'ok',...x});ctx.jsonError=m=>({status:'error',message:m});
  ctx.UrlFetchApp={
    fetch(url) {const u=new URL(url); calls.push(u);assert.equal(u.searchParams.get('isinCd'),common);
      assert.equal(u.searchParams.get('basDt'),'20261203');return response(exact,exactTotal);},
    fetchAll(reqs) {return reqs.map(({url})=>{
      const u=new URL(url);calls.push(u);
      if (u.pathname.includes('getItemInfo')) {
        const code=u.searchParams.get('likeSrtnCd');
        if (code) {assert.equal(code,'005930');return response([{srtnCd:'005930',itmsNm:'SAMPLE',crno:'1101110000001'}]);}
        assert.equal(u.searchParams.get('isinCd'),common);
        assert.equal(u.searchParams.has('basDt'),false);
        return response(seed,20);
      }
      if(u.searchParams.get('crno')==='1101110000001')return response([{...ev,crno:'1101110000001',stckIssuCmpyNm:'SAMPLE',stckGenrDvdnAmt:'100'}]);
      assert.equal(u.searchParams.get('crno'),crno);
      if (u.searchParams.get('pageNo')!=='1') return response([],rowTotal);
      return response(rows,rowTotal);
    });}};
  const result=ctx.handleDividendPublicFetch(other?['034730','005930']:['034730'],other?['SK','SAMPLE']:['SK'],'MOCK');
  assert.equal(result.status,'ok');
  return {calls,result,amounts:Array.from(result.dividends['034730'].events,x=>x.amount)};
}
assert.deepEqual(run().amounts,[6500]);
assert.deepEqual(run({rows:[pref]}).amounts,[]);
assert.deepEqual(run({rows:[{...ev,isinCd:''}]}).amounts,[]);
assert.deepEqual(run({rows:[{...ev,scrsItmsKcdNm:'우선주'}]}).amounts,[]);
assert.deepEqual(run({rows:[{...ev,crno:'1101110000001'}]}).amounts,[]);
assert.deepEqual(run({rows:[{...ev,dvdnBasDt:''}]}).amounts,[]);
assert.deepEqual(run({rows:[ev,{...ev,stckGenrDvdnAmt:'6550'}]}).amounts,[]);
assert.deepEqual(run({rows:[ev,pref],rowTotal:3}).amounts,[]);
assert.deepEqual(run({seed:[{...list,isinCd:pref.isinCd}]}).amounts,[]);
for(const params of [{exactTotal:2},{exact:[{...list,basDt:'20261202'}]},{exact:[{...list,srtnCd:'03473K'}]},
  {exact:[{...list,isinCd:pref.isinCd}]},{exact:[list,list]}]) {
  const out=run(params);
  assert.deepEqual(out.amounts,[]);
  assert.equal(out.calls.some(u=>u.pathname.includes('getDiviInfo')),false);
}
const unchanged=run({other:true});
assert.equal(unchanged.result.dividends['005930'].events[0].amount,100);
assert.equal(unchanged.calls.length,5);
console.log('PASS: 15 domestic dividend identity scenarios on real GAS handler, no live calls or writes');
