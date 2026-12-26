import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const ctx=vm.createContext({});vm.runInContext(readFileSync(new URL('./confirmed-portfolio-runtime.gs.txt',import.meta.url),'utf8'),ctx);
const date='2026-12-22',cp=['epoch',1,'hash',13,'manifest'],view={checkpoint:cp,lastCommitInputMatchesCurrent:true};
const trade=(kind,qty,price,id,ratio='',cash='',account='A')=>['2026-12-01',kind,account,'Domestic','005930',qty,price,'주식','',ratio,cash,'','',id];
function project(ledger,qty,cost,price){
 const value=Math.round(qty*price),r=[date,'005930','Domestic',qty,0,cost,price,value,value-cost,0,'NH_CLOSE',''];
 return JSON.parse(JSON.stringify(ctx._confirmedDashboardPortfolioProjection734_({head:{rows:[r]},bundle:{inputs:{ledger:{data:ledger},referenceData:{data:{codeRows:[['005930','Domestic','주식','반도체']]}}}}},view)));
}
test('exact remaining 0.0001 share reconciles with stored aggregate',()=>{
 const p=project([trade('buy',1,1000000,'b'),trade('sell',.9999,1000000,'s')],.0001,100,1000000);
 assert.deepEqual(p.verifiedCodes,['005930']);assert.equal(p.accountRows[0].qty,.0001);assert.equal(p.accountRows[0].cost,100);
});
test('fractional settlement must not be accepted merely because totals match',()=>{
 const p=project([trade('buy',10,100,'b'),trade('reverse_split',10,0,'s',4,12.5)],2.5,1000,400);
 assert.deepEqual(p.unverifiedCodes,['005930']);assert.equal(p.accountRows.length,0);
});
test('split with no prior quantity does not produce a verified account row',()=>{
 const p=project([trade('split',1,0,'s',2),trade('buy',1,100,'b')],1,100,100);
 assert.deepEqual(p.unverifiedCodes,['005930']);
});
test('oversell smaller than the old absolute tolerance does not disappear',()=>{
 const p=project([trade('buy',1,100,'b'),trade('sell',1.00005,100,'s'),trade('buy',1,100,'n')],1,100,100);
 assert.deepEqual(p.unverifiedCodes,['005930']);
});
test('normal account split and sell remains verified',()=>{
 const p=project([trade('buy',10,100,'b'),trade('split',10,0,'s',2,0),trade('sell',5,60,'m')],15,750,60);
 assert.deepEqual(p.verifiedCodes,['005930']);assert.equal(p.accountRows[0].qty,15);
});
