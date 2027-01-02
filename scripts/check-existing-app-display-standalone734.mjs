import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import {createHash} from 'node:crypto';
const ctx=vm.createContext({});vm.runInContext(fs.readFileSync(new URL('./snapshot-appdata/existing-app-display-standalone734.gs.txt',import.meta.url),'utf8'),ctx);
const H=s=>createHash('sha256').update(s).digest('hex'),token='fixture-token-0123456789',data={schema:1,scope:'CONFIRMED_STORED_DISPLAY_ONLY',generation:22,date:'2026-12-22',latest:{date:'2026-12-22',count:39},accountRows:[],positions:[],history:[]},raw=JSON.stringify(data),header=['PORTFOLIO734_DISPLAY_ONLY',22,H(raw),1,data.date];
let reads=0;const io={hash:H,tokenHash:()=>H(token),readHeader:()=>{reads++;return header},readChunks:()=>['v1:'+raw]};const p={action:['getOperatingProjection734'],accessToken:[token]};
const run=(p,io)=>{ctx.p=p;ctx.io=io;return vm.runInContext('_displayApi734_(p,io)',ctx)};
test('auth before private reads; exact read action and no alternate target',()=>{const old=reads;for(const bad of [{...p,accessToken:['not-authorized-token']},{...p,action:['syncTrades']},{...p,accessToken:[token,token]},{...p,id:['another-sheet']}])assert.equal(run(bad,io).errorCode,'AUTH_REQUIRED');assert.equal(reads,old);assert.equal(run(p,io).projection.generation,22);});
test('reject torn header, bad payload, missing auth hash',()=>{assert.equal(run(p,{...io,tokenHash:()=>null}).errorCode,'AUTH_REQUIRED');assert.equal(run(p,{...io,readChunks:()=>['v1:tampered']}).errorCode,'DISPLAY_UNVERIFIED');let n=0;assert.equal(run(p,{...io,readHeader:()=>++n===1?header:[...header.slice(0,4),'2026-12-23']}).errorCode,'DISPLAY_UNVERIFIED');});
vm.runInContext(fs.readFileSync(new URL('./snapshot-appdata/owner-nh-live-readonly734.gs.txt',import.meta.url),'utf8'),ctx);
test('isolated standalone dispatcher binds current projection before quote, omits browser token, default capability disabled',()=>{
 const fixture={...data,accountRows:[{code:'005930'}]},bytes=JSON.stringify(fixture);const currentHeader=['PORTFOLIO734_DISPLAY_ONLY',22,H(bytes),1,fixture.date];
 let calls=0,captured;const proof='fixture-reader-proof-0123456789-xyz';
 const lib={nhLiveCapability734:r=>({nhLiveRead:r.proof===proof&&r.generation===22}),nhReadQuotes734:r=>{calls++;captured=r;return {status:'ok',scope:'NH_INDICATIVE_ONLY734',generation:22,prices:{},missing:[],financialWrites:0,triggerChanges:0};}};
 ctx.lib=lib;ctx.proof=proof;const bound=vm.runInContext('_makeNhStandaloneLibraryPorts734_(lib,proof,true)',ctx);
 const qio={...io,readHeader:()=>currentHeader,readChunks:()=>['v1:'+bytes],...bound};
 const runCandidate=(p,io)=>{ctx.p=p;ctx.io=io;return vm.runInContext('_displayApiWithNhCandidate734_(p,io)',ctx)};
 assert.equal(runCandidate(p,{...qio,bridgeVerified:()=>false}).capabilities.nhLiveRead,false);
 assert.equal(runCandidate(p,qio).capabilities.nhLiveRead,true);
 const req={action:['getOperatingLiveQuotes734'],accessToken:[token],codes:['["005930"]'],generation:['22']};
 assert.equal(runCandidate({...req,accessToken:['wrong-token-0123456789']},qio).errorCode,'AUTH_REQUIRED');
 assert.equal(runCandidate({...req,generation:['21']},qio).errorCode,'NH_GENERATION_HELD');
 assert.equal(runCandidate({...req,codes:['["000660"]']},qio).errorCode,'NH_UNAUTHORIZED_SYMBOL');assert.equal(calls,0);
 assert.equal(runCandidate(req,qio).status,'ok');assert.equal(calls,1);assert.equal(captured.proof,proof);assert(!JSON.stringify(captured).includes(token));assert.equal(captured.request.generation,22);
 assert.equal(run(req,qio).errorCode,'AUTH_REQUIRED'); // production dispatcher stays unchanged
});

test('standalone installed dispatcher uses only exact consumer-bound reader proof after existing token and projection verification',()=>{
 const standalone=fs.readFileSync(new URL('./snapshot-appdata/existing-app-display-standalone734.gs.txt',import.meta.url),'utf8');
 const w=vm.createContext({});vm.runInContext(standalone,w);
 const proof='fixture-reader-proof-0123456789-xyz',consumer='c'.repeat(64),data={schema:1,scope:'CONFIRMED_STORED_DISPLAY_ONLY',generation:22,date:'2026-12-22',latest:{date:'2026-12-22'},accountRows:[{code:'005930'}],positions:[],history:[]},raw=JSON.stringify(data);
 let bindingCalls=0,quoteCalls=0;
 w.lib={nhReaderBinding734:r=>{bindingCalls++;return {verified:r.proof===proof&&r.consumerSha===consumer};},
  nhLiveCapability734:r=>({nhLiveRead:r.proof===proof&&r.generation===22}),
  nhReadQuotes734:r=>{quoteCalls++;assert.equal(r.proof,proof);assert.equal('accessToken' in r.request,false);return {status:'ok',scope:'NH_INDICATIVE_ONLY734',generation:22,prices:{},missing:[],financialWrites:0,triggerChanges:0}}};
 w.raw=JSON.stringify({enabled:true,reviewed:true,consumerSha:consumer});w.proof=proof;
 w.io={hash:H,tokenHash:()=>H(token),readHeader:()=>['PORTFOLIO734_DISPLAY_ONLY',22,H(raw),1,data.date],readChunks:()=>['v1:'+raw]};
 w.req={action:['getOperatingLiveQuotes734'],accessToken:['bad-token-0123456789'],codes:['["005930"]'],generation:['22']};
 const run=()=>vm.runInContext('_displayApiWithNhCandidate734_(req,{...io,..._makeNhStandaloneInstalledPorts734_(lib,raw,proof)})',w);
 assert.equal(run().errorCode,'AUTH_REQUIRED');assert.equal(bindingCalls,0);assert.equal(quoteCalls,0);
 w.req.accessToken=[token];assert.equal(run().status,'ok');assert.equal(quoteCalls,1);
 w.raw=JSON.stringify({enabled:true,reviewed:true,consumerSha:'a'.repeat(64)});assert.equal(run().errorCode,'NH_READ_PORT_UNBOUND');assert.equal(quoteCalls,1);
});
test('actual standalone doPost starts projection-only, then permits only installed scoped reader route with mock library',()=>{
 const standalone=fs.readFileSync(new URL('./snapshot-appdata/existing-app-display-standalone734.gs.txt',import.meta.url),'utf8');
 const proof='fixture-reader-proof-0123456789-xyz',consumer='c'.repeat(64);
 const data={schema:1,scope:'CONFIRMED_STORED_DISPLAY_ONLY',generation:22,date:'2026-12-22',latest:{date:'2026-12-22'},accountRows:[{code:'005930'}],positions:[],history:[]},raw=JSON.stringify(data);
 const values=new Map([['DISPLAY_COPY_ID734','synthetic-private-sheet-0123456789'],['DISPLAY_TOKEN_SHA734',H(token)]]);
 let calls=0;const w=vm.createContext({
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>values.get(k)??null})},
  Sheets:{Spreadsheets:{Values:{get:(_id,range)=>({values:range==='Display!A1:E1'?[['PORTFOLIO734_DISPLAY_ONLY',22,H(raw),1,data.date]]:[['v1:'+raw]]})}}},
  Utilities:{DigestAlgorithm:{SHA_256:1},Charset:{UTF_8:1},computeDigest:(_a,x)=>Array.from(Buffer.from(H(x),'hex'))},
  ContentService:{MimeType:{JSON:'JSON'},createTextOutput:text=>({setMimeType:()=>JSON.parse(text)})},
  NhShared734:{nhReaderBinding734:r=>({verified:r.proof===proof&&r.consumerSha===consumer}),nhLiveCapability734:r=>({nhLiveRead:r.proof===proof&&r.generation===22}),
   nhReadQuotes734:r=>{calls++;return {status:'ok',scope:'NH_INDICATIVE_ONLY734',generation:22,prices:{},missing:[],financialWrites:0,triggerChanges:0}}}
 });
 vm.runInContext(standalone,w);const run=p=>{w.e={queryString:'',postData:{type:'application/x-www-form-urlencoded',length:200},parameters:p};return vm.runInContext('doPost(e)',w)};
 const saved={action:['getOperatingProjection734'],accessToken:[token]},quote={action:['getOperatingLiveQuotes734'],accessToken:[token],codes:['["005930"]'],generation:['22']};
 assert.equal(run(saved).status,'ok');assert.equal(run(quote).errorCode,'AUTH_REQUIRED');assert.equal(calls,0);
 values.set('NH_LIBRARY_READER_BINDING734',JSON.stringify({enabled:true,reviewed:true,consumerSha:consumer}));values.set('NH_LIBRARY_READER_PROOF734',proof);
 assert.equal(run(saved).capabilities.nhLiveRead,true);assert.equal(run({...quote,accessToken:['invalid-token-0123456789']}).errorCode,'AUTH_REQUIRED');assert.equal(calls,0);
 assert.equal(run(quote).status,'ok');assert.equal(calls,1);
 assert.equal(run({...quote,codes:['["000660"]']}).errorCode,'NH_UNAUTHORIZED_SYMBOL');assert.equal(calls,1);
});
