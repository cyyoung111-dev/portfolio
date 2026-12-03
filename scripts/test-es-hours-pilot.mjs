import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {composeGas9314Nh} from './compose-gas9314-nh.mjs';
import {composeEsHoursPilot} from './compose-es-hours-pilot.mjs';
const source=composeGas9314Nh(), integrated=composeEsHoursPilot(source);
assert.doesNotThrow(()=>new vm.Script(integrated));
const base='  if (params.mode===\'es-hours-pilot\') return _readEsHoursPilot_(params);\n';
assert.equal(integrated.slice(0,integrated.lastIndexOf('\nfunction _readEsHoursPilot_')).replace('\n'+base,'').trimEnd(),source.trimEnd());
const match=integrated.match(/^function handleGetNhCmeQuoteProbe\(params\) \{[\s\S]*?^\}/m);
assert.ok(match);
const handlers=match[0]+integrated.slice(integrated.lastIndexOf('\nfunction _readEsHoursPilot_'));
const today='2026-12-03', row={fdv_excg_cd:'CME',fdv_pdt_cd:'ES',mpn_lcl_hur:'17:00',mls_lcl_hur:'160000',smi_yn:'N',ignored:'raw fixture payload'};
const payload={rsp_cd:'00000',Output_0:[row]};
function make(opts={}){
 const calls=[];
 const ctx=vm.createContext({_nhProxyAuthenticated_:()=>!opts.noAuth,Utilities:{formatDate:()=>today},jsonError:error=>({error}),jsonOk:body=>body,
  _nhCredentials_:()=>({key:'fixture',secret:'fixture'}),_nhEnabled_:()=>!opts.disabled,
  _nhValidTokenRecord_:()=>opts.noToken?null:{expiresAt:Date.now()+(opts.expiresSoon?999:300000),token:'fixture-not-real'},
  _nhTokenScope_:()=>null,PropertiesService:{getScriptProperties:()=>({getProperty:()=>null})},
  UrlFetchApp:{fetch:(url,req)=>{calls.push([url,req]);if(opts.transportError)throw Error('untrusted raw text');return {
    getResponseCode:()=>opts.http??200,getContentText:()=>opts.raw??JSON.stringify(opts.payload??payload)};}}});
 vm.runInContext(handlers,ctx);
 return {calls,invoke:(args={})=>ctx.handleGetNhCmeQuoteProbe({date:today,product:'ES',mode:'es-hours-pilot',...args})};
}
test('composed existing authenticated route requests exact NH ES once',()=>{
 const q=make(),r=q.invoke();
 assert.equal(r.sampleState,'NH_ES_HOURS_SAMPLE');assert.equal(r.openLocal,'170000');assert.equal(r.closeLocal,'160000');
 assert.equal(r.financialWrites,0);assert.equal(r.sessionVerified,false);assert.equal(r.tokenIssued,false);
 assert.equal(q.calls.length,1);
 const [url,req]=q.calls[0];
 assert.equal(url,'https://api.nhplug.com:8443/gbfuture/quote/v1/marketOperationInfo');
 assert.equal(req.method,'post');assert.equal(req.followRedirects,false);
 assert.deepEqual(JSON.parse(req.payload),{Input_0:{fdv_excg_cd:'CME',fdv_pdt_cd:'ES'}});
 assert.ok(!JSON.stringify(r).includes('fixture'));
});
test('auth failure, no cached token, and soon-expiring token stop before transport',()=>{
 for(const p of [{noAuth:true},{noToken:true},{expiresSoon:true},{disabled:true}]) {
  const q=make(p);assert.ok(q.invoke().error);assert.equal(q.calls.length,0);
 }
});
test('other products, dates and modes never reach pilot transport',()=>{
 const q=make();for(const args of [{product:'NQ'},{date:'2026-12-02'},{mode:'closed'}]) assert.ok(q.invoke(args).error);
 assert.equal(q.calls.length,0);
});
test('auth denial, rate-limit and network failures get exactly one attempted read',()=>{
 for(const opts of [{http:401},{http:403},{http:429},{http:302},{transportError:true}]){
   const q=make(opts),r=q.invoke();assert.ok(r.error);assert.equal(q.calls.length,1);
   assert.ok(!JSON.stringify(r).includes('raw text'));
 }
});
test('invalid response or identity does not yield a verified sample',()=>{
 for(const opts of [{raw:'{'},{payload:{...payload,rsp_cd:'99999'}},
   {payload:{...payload,Output_0:[row,row]}},{payload:{...payload,Output_0:[{...row,fdv_pdt_cd:'NQ'}]}},
   {payload:{...payload,Output_0:[{...row,mpn_lcl_hur:'25:00'}]}}]){
   const q=make(opts);assert.ok(q.invoke().error);assert.equal(q.calls.length,1);
 }
});

