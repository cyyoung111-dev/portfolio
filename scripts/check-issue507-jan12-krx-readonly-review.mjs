import assert from 'node:assert/strict';
import {classifyJan12Evidence as classify,readJan12InIsolatedTransport as read} from './issue507-jan12-krx-readonly-review.mjs';
const url='https://script.google.com/macros/s/SYNTHETIC_DEPLOYMENT_ID/exec';
const token='SECRET_ONLY_SYNTHETIC_TOKEN';
const date='2026-01-12';
const receipt='https://script.googleusercontent.com/macros/echo?user_content_key=fixture&lib=fixture';
const valid={status:'ok',
 coverage:{mode:'READ_ONLY',requestedDate:date,expectedHeldCodes:2,officialExactDateCodes:1,
   market:{ETF:{expected:1,confirmed:1}}},
 targetEvidence:{requested:true,eligibleHeldDomestic:true,exactDateConfirmed:true,usedDate:date,providerClass:'KRX_OPENAPI'}};
const change = (part,fields)=>({...valid,[part]:{...valid[part],...fields}});
const negative=change('targetEvidence',{exactDateConfirmed:false,usedDate:'',providerClass:'NOT_CONFIRMED'});
const expectations=[
 [valid,'OFFICIAL_EXACT_DATE_PRESENT'],
 [change('targetEvidence',{providerClass:'KRX_OTP'}),'OFFICIAL_EXACT_DATE_PRESENT'],
 [negative,'EXACT_DATE_NOT_PROVEN'],
 [{...negative,targetEvidence:{...negative.targetEvidence,eligibleHeldDomestic:false}},'TARGET_NOT_ELIGIBLE']
];
let cases=0;
for(const [input, expected] of expectations){
 const result=classify(input);
 assert.equal(result.status,expected);
 assert.equal(result.officialPriceAmountVerified,false);
 assert.equal(result.dataWrites,0);
 assert.equal(result.queueWrites,0);
 assert.equal(result.tradeDate,date);
 assert.equal(result.code,'102970');
 cases++;
}
for(const input of [
 null, {status:'error',message:token}, {...valid,status:'error'},
 change('coverage',{mode:'WRITE'}),change('coverage',{requestedDate:'2026-01-13'}),
 change('coverage',{officialExactDateCodes:0}),change('coverage',{expectedHeldCodes:0}),
 change('coverage',{market:{ETF:{expected:1,confirmed:0}}}),
 change('targetEvidence',{usedDate:'2026-01-09'}),
 change('targetEvidence',{providerClass:'KRX_CARRY'}),
 change('targetEvidence',{eligibleHeldDomestic:false}),
 change('targetEvidence',{price:16260}),
 {...negative,targetEvidence:{...negative.targetEvidence,usedDate:date}},
 {...valid,targetEvidence:null}
]){
 assert.throws(()=>classify(input),e=>/^KRX_JAN12_/.test(e.message)&&!e.message.includes(token));
 cases++;
}
const reply={ok:true,status:200,json:async()=>({...valid,debug:token})};
const calls=[];
const req=async(u,o)=>{
 calls.push([u,o.method,o.body?.toString()??null,o.headers??null]);
 assert.equal(o.redirect,'manual');
 return calls.length===1?{status:303,headers:{get:()=>receipt}}:reply;
};
const decision=await read({url,token,fetchImpl:req});
assert.equal(decision.status,'OFFICIAL_EXACT_DATE_PRESENT');
assert(!JSON.stringify(decision).includes(token));
assert.deepEqual(calls,[[url,'POST',
 'action=getKrxHeldCloseCoverage&date=2026-01-12&code=102970&accessToken='+token,
 {'content-type':'application/x-www-form-urlencoded;charset=UTF-8'}],[receipt,'GET',null,null]]);cases++;
for(const forbidden of [
 'https://script.google.com:444/macros/s/SYNTHETIC_DEPLOYMENT_ID/exec',
 url+'?action=save', url.replace('/exec','/dev'), 'https://example.com/'
]){
 await assert.rejects(read({url:forbidden,token,fetchImpl:()=>assert.fail('no request')}),/KRX_JAN12_DESTINATION/);cases++;
}
for(const forbidden of ['https://example.com/',receipt+'&token='+token,receipt.replace('/macros/echo','/other'),receipt.replace('fixture','%53ECRET_ONLY_SYNTHETIC_TOKEN')]){
 let n=0;
 await assert.rejects(read({url,token,fetchImpl:async()=>{n++;return {status:302,headers:{get:()=>forbidden}}}}),/REDIRECT_UNVERIFIED/);
 assert.equal(n,1);cases++;
}
let count=0;
await assert.rejects(read({url,token,fetchImpl:async()=>{count++;throw Error(token)}}),
 e=>e.message==='KRX_JAN12_TRANSPORT_FAILED');
assert.equal(count,1);cases++;
await assert.rejects(read({url,token}),/TRANSPORT_REQUIRED/);cases++;
await assert.rejects(read({url,token:'',fetchImpl:()=>assert.fail('no request')}),/CREDENTIAL_REQUIRED/);cases++;
await assert.rejects(read({url,token,fetchImpl:async()=>({status:307})}),/HTTP_UNVERIFIED/);cases++;
console.log(JSON.stringify({isolatedCases:cases,liveCalls:0,dataWrites:0,queueWrites:0}));
