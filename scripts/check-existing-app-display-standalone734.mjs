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
