import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
const code=fs.readFileSync(new URL('./snapshot-appdata/owner-nh-live-readonly734.gs.txt',import.meta.url),'utf8');
const ctx=vm.createContext({});vm.runInContext(code,ctx);
const now=Date.parse('2026-12-23T07:01:00Z'),scope='a'.repeat(64);
function shared(){let record=null,issued=0,stored=0;const io={now:()=>now,credentialScope:()=>scope,readRecord:()=>record,storeRecord:r=>{stored++;record=r},issueToken:()=>({status:200,bearer:'fixture-only',lifetime:86400}),withAuthLease:fn=>fn()};const baseIssue=io.issueToken;io.issueToken=()=>{issued++;return baseIssue()};ctx.io=io;return {s:vm.runInContext('_makeOwnerSharedNhSession734_(io)',ctx),issued:()=>issued,stored:()=>stored};}
test('live path does not mint credentials; regular collection creates one cached session, all readers reuse it',()=>{const f=shared();assert.equal(f.s.withBearer(false,()=>{throw Error('no')}).reason,'NH_TOKEN_WAIT_REGULAR_REFRESH');assert.equal(f.issued(),0);assert.equal(f.s.withBearer(true,(_b,m)=>m.reused),false);assert.equal(f.s.withBearer(false,(_b,m)=>m.reused),true);assert.equal(f.s.withBearer(true,(_b,m)=>m.reused),true);assert.equal(f.issued(),1);assert.equal(f.stored(),1);});
function quote({busy=false,generation=22,authorize=true,invalidIdentity=false,invalidDate=false,rate=false}={}){
 let calls=0,issued=0;const items=[{code:'005930',market:'KRX',currency:'KRW',type:'주식'},{code:'F00001',fund:true,currency:'KRW'},{code:'AAPL',market:'NASDAQ',currency:'USD',nhIdentity:'US0378331005'}];
 const ports={authorizedHoldingMaster:()=>({authenticated:authorize,pending:false,generation,items}),withQuoteLease:fn=>busy?null:fn(),regularWindowClear:()=>!busy,takeQuoteBudget:()=>true,now:()=>now,
  session:{withBearer(allow,fn){if(allow)issued++;return fn('fixture-only',{reused:true,expiresAt:now+300000});}},
  postQuote(path,input,_bearer){calls++;if(rate)return {status:429};let body;
   if(path.includes('gbstock'))body={Output_0:{iem_cd:'AAPL',trdprc:'202.5',trade_date:invalidDate?'bad':'20261222'}};
   else body={Output_0:{iem_cd:invalidIdentity?'OTHER':'005930',stck_prpr:'70000'}};
   return {status:200,body};}};
 ctx.ports=ports;return {run:r=>{ctx.r=r;return vm.runInContext('_ownerNhIndicativeQuoteRead734_(r,ports)',ctx)},calls:()=>calls,issued:()=>issued};
}
const request={scope:'OWNER_NH_INDICATIVE_READ_ONLY734',generation:22,codes:['005930','F00001','AAPL']};
test('live quotes only authorize actual holdings, exact response identity, no fund realtime, no token renewal or financial writes',()=>{const f=quote(),v=f.run(request);assert.equal(v.status,'ok');assert.equal(v.prices['005930'].price,70000);assert.equal(v.prices.AAPL.currency,'USD');assert.equal(v.prices.AAPL.marketDate,'2026-12-22');assert.equal(v.missing[0].reason,'NAV_NOT_REALTIME');assert.equal(f.calls(),2);assert.equal(f.issued(),0);assert.equal(v.financialWrites,0);assert.equal(v.triggerChanges,0);assert.equal('bearer' in v,false);});
test('regular running, stale generation, unauthorized code, bad identity and rate-limit fail closed',()=>{for(const config of [{busy:true},{generation:23},{authorize:false}]){const f=quote(config);assert.equal(f.run(request).status,'held');assert.equal(f.calls(),0);}const f=quote();assert.equal(f.run({...request,codes:['UNOWNED']}).reason,'NH_UNAUTHORIZED_SYMBOL');assert.equal(f.calls(),0);const g=quote({invalidIdentity:true});assert.equal(g.run(request).prices['005930'],undefined);const h=quote({rate:true});assert.equal(h.run(request).status,'held');assert.equal(h.calls(),1);assert.equal(h.issued(),0);const d=quote({invalidDate:true});assert.equal(d.run(request).prices.AAPL,undefined);});
test('status evidence does not claim publication from a lease renewal',()=>{ctx.c={mode:'CONFIRMED',routeActive:true,writesOpen:true,sha:'fixture',expiresAt:now+600000};ctx.r={mode:'CONFIRMED',triggerVerified:true,operatingSchedules:8,outcome:'RENEWED',controlSha:'fixture',sourceGeneration:13,expiresAt:now+300000,at:new Date(now).toISOString()};ctx.src={sourceGeneration:13};ctx.stored={date:'2026-12-22',count:39,generation:22};ctx.now=now;const v=vm.runInContext('_ownerDisplayStatusReceipt734_(c,r,src,stored,now)',ctx);assert.equal(v.state,'OWNER_LEASE_VERIFIED_NOT_FINANCIAL_PUBLICATION');ctx.r.controlSha='wrong';assert.equal(vm.runInContext('_ownerDisplayStatusReceipt734_(c,r,src,stored,now)',ctx),null);});

test('public quote request fails before broker access on absent activation or wrong token and never forwards credentials',()=>{const H=x=>x==='fixture-token-1234'?'a'.repeat(64):'b'.repeat(64);let calls=0;let captured;
const p={action:['getOperatingLiveQuotes734'],accessToken:['fixture-token-1234'],codes:['["005930"]'],generation:['22']};
const io={hash:H,tokenHash:()=> 'a'.repeat(64),verifiedLiveBridge:()=>false,ownerPrivateQuote:req=>{calls++;captured=req;return {status:'ok',scope:'NH_INDICATIVE_ONLY734',generation:22,prices:{},missing:[],financialWrites:0,triggerChanges:0};}};
ctx.p=p;ctx.bridge=io;assert.equal(vm.runInContext('_displayNhLiveRoute734_(p,bridge)',ctx).errorCode,'NH_READ_PORT_UNBOUND');assert.equal(calls,0);
ctx.p={...p,accessToken:['wrong-token-123456']};assert.equal(vm.runInContext('_displayNhLiveRoute734_(p,bridge)',ctx).errorCode,'AUTH_REQUIRED');assert.equal(calls,0);
ctx.p=p;io.verifiedLiveBridge=()=>true;assert.equal(vm.runInContext('_displayNhLiveRoute734_(p,bridge)',ctx).status,'ok');assert.equal(calls,1);assert.equal('accessToken' in captured,false);assert.equal('url' in captured,false);});
import {createHash} from 'node:crypto';
const H=x=>createHash('sha256').update(x).digest('hex');
function libraryFixture({enabled=true,dynamic=false,scopeMismatch=false,resumeVerified=true}={}){
 let now=Date.parse('2026-12-24T02:20:00Z'),calls=[],inside=false,lockDenied=false,nextStatus=200,waits=[];
 const owner='fixture-owner-proof-0123456789-xyz',reader='fixture-reader-proof-0123456789-xyz',consumer='c'.repeat(64);
 const config={enabled,consumerSha:consumer,ownerProofHash:H(owner),readerProofHash:H(reader),
  ...(dynamic?{activeWindowConsumerSha:scopeMismatch?'d'.repeat(64):consumer,allNhEntrypointsShared:true,regularResumeVerified:resumeVerified}:{})};
 const db=new Map([['NH_LIBRARY_CONFIG734',JSON.stringify(config)],['NHPLUG_APP_KEY','fixture-appkey'],['NHPLUG_APP_SECRET','fixture-appsecret']]);
 const env={now:()=>now,hash:H,get:k=>db.get(k)??null,put:(k,v)=>{assert(inside);db.set(k,v)},remove:k=>{assert(inside);db.delete(k)},nonce:()=> 'fixture-lease-0123456789-xyz',sleep:ms=>{now+=ms},withLock:(fn,waitMs=0)=>{waits.push(waitMs);if(lockDenied)return null;assert(!inside);inside=true;try{return fn()}finally{inside=false}},
 fetch:(url,opt)=>{assert(inside);calls.push({url,opt});if(nextStatus!==200){const status=nextStatus;nextStatus=200;return {status};}
 if(url.includes('/oauth2/'))return {status:200,text:JSON.stringify({access_token:'fixture-bearer',expires_in:86400})};
 assert.equal(opt.headers.Authorization,'Bearer fixture-bearer');assert.equal(opt.headers['x-client-id'],'fixture-appkey');assert.equal(opt.headers['x-client-secret'],'fixture-appsecret');assert.equal(opt.followRedirects,false);
 if(url.endsWith('/currentDaily'))return {status:200,text:'{"Output_0":[]}',bytes:[123,125]};
 return {status:200,text:JSON.stringify({Output_0:{iem_cd:'005930',stck_prpr:'70000'}})};
 }};
 ctx.env=env;const broker=vm.runInContext('_makeNhSharedLibrary734_(env)',ctx);
 const master=[{code:'005930',market:'KRX',currency:'KRW',type:'주식'}],ownerRequest={proof:owner,consumerSha:consumer},request={scope:'OWNER_NH_INDICATIVE_READ_ONLY734',generation:22,codes:['005930']};
 return {db,calls,waits,broker,ownerRequest,reader,request,setNow:t=>now=t,deny:()=>lockDenied=true,status:s=>nextStatus=s,master,
  begin(){return broker.beginRegular(ownerRequest)},publish(id,generation=22,items=master){return broker.publishMaster({...ownerRequest,leaseId:id,verified:true,generation,items,masterSha:H(JSON.stringify(items))})},
  daily(id){return broker.dailyClose({...ownerRequest,leaseId:id,input:{market_cd:'KRX',iem_cd:'005930',array_cnt:'200',view_main_yn:'Y'}})},
  finish:id=>broker.finishRegular({...ownerRequest,leaseId:id}),read:()=>broker.readQuotes({proof:reader,request})};
}
test('library common token and lock preserve original daily bytes and read-only quotes, no credentials leave bridge',()=>{
 const f=libraryFixture();assert.equal(f.read().status,'held');assert.equal(f.calls.length,0);
 const lease=f.begin();assert.equal(lease.status,'ok');assert.equal(f.publish(lease.leaseId).status,'ok');
 assert.equal(f.read().status,'held');assert.equal(f.calls.length,0);
 assert.equal(f.broker.capability({proof:f.reader,generation:22}).nhLiveRead,true);
 const d=f.daily(lease.leaseId);assert.equal(d.status,200);assert.deepEqual(Array.from(d.bytes),[123,125]);assert.equal(d.text,'{"Output_0":[]}');
 assert.equal(f.daily(lease.leaseId).status,200);assert.equal(f.finish(lease.leaseId).status,'ok');
 const q=f.read();assert.equal(q.status,'ok');assert.equal(q.prices['005930'].price,70000);assert.equal(q.financialWrites,0);assert.equal(q.triggerChanges,0);assert(!JSON.stringify(q).includes('fixture-bearer'));assert(!JSON.stringify(q).includes('fixture-appsecret'));assert.equal(f.calls.filter(x=>x.url.includes('/oauth2/')).length,1);
});
test('unbound, wrong role, stale generation, unverified/changed master, lock and budget windows fail before provider access',()=>{
 let f=libraryFixture({enabled:false});assert.equal(f.begin().status,'held');assert.equal(f.read().status,'held');assert.equal(f.calls.length,0);
 f=libraryFixture();assert.equal(f.broker.beginRegular({...f.ownerRequest,proof:f.reader}).status,'held');
 let l=f.begin();assert.equal(f.publish(l.leaseId).status,'ok');
 assert.equal(f.broker.publishMaster({...f.ownerRequest,leaseId:l.leaseId,generation:22,items:f.master,verified:false,masterSha:H(JSON.stringify(f.master))}).status,'held');
 assert.equal(f.publish(l.leaseId,21).status,'held');assert.equal(f.publish(l.leaseId,22,[{code:'000660',market:'KRX',currency:'KRW',type:'주식'}]).status,'held');
 assert.equal(f.broker.dailyClose({...f.ownerRequest,leaseId:l.leaseId,input:{market_cd:'KRX',iem_cd:'005930',array_cnt:'200',view_main_yn:'Y',url:'bad'}}).status,'held');
 assert.equal(f.finish(l.leaseId).status,'ok');
 assert.equal(f.broker.readQuotes({proof:f.reader,request:{...f.request,generation:23}}).status,'held');assert.equal(f.broker.readQuotes({proof:f.reader,request:{...f.request,codes:['000660']}}).status,'held');
 assert.equal(f.read().status,'held'); // no token minted on read
 f.setNow(Date.parse('2026-12-24T10:00:00Z'));assert.equal(f.read().status,'held');f.deny();assert.equal(f.begin().status,'held');assert.equal(f.calls.length,0);
});
test('provider 403/429 is never retried, second caller held, expired regular lease keeps reader held',()=>{
 const f=libraryFixture();let l=f.begin();f.publish(l.leaseId);assert.equal(f.daily(l.leaseId).status,200);f.finish(l.leaseId);
 f.status(403);const before=f.calls.length;assert.equal(f.read().status,'held');assert.equal(f.calls.length,before+1);assert.equal(f.read().status,'held');assert.equal(f.calls.length,before+1);
 l=f.begin();assert.equal(l.status,'ok');assert.equal(f.daily(l.leaseId).status,'held');assert.equal(f.calls.length,before+1);
 f.setNow(Date.parse('2026-12-24T02:30:00Z'));assert.equal(f.read().status,'held');assert.equal(f.calls.length,before+1);
});
test('regular caller splice checks endpoint and releases lease even when caller fails',()=>{
 const f=libraryFixture(),broker=f.broker,lib={nhBeginRegular734:r=>broker.beginRegular(r),nhDailyClose734:r=>broker.dailyClose(r),nhFinishRegular734:r=>broker.finishRegular(r),nhPublishMaster734:r=>broker.publishMaster(r)};
 ctx.lib=lib;ctx.auth={...f.ownerRequest,reviewed:true,nhUnadjustedReviewed:true};
 assert.throws(()=>vm.runInContext('_withNhLibraryRegular734_(lib,auth,io=>{let r=io.post("/krstock/quote/v1/currentDaily",{market_cd:"KRX",iem_cd:"005930",array_cnt:"200",view_main_yn:"Y"});if(r.status!==200||r.unadjustedVerified!==true)throw Error("BAD");throw Error("FIXTURE");})',ctx),/FIXTURE/);
 assert.equal(f.db.has('NH_LIBRARY_REGULAR_LEASE734'),false);assert.equal(f.calls.length,2);
});

test('dynamic window requires exact activated consumer and verified regular recovery; active lease still blocks',()=>{
 const seed=f=>{const l=f.begin();assert.equal(l.status,'ok');f.publish(l.leaseId);assert.equal(f.daily(l.leaseId).status,200);f.finish(l.leaseId);return f;};
 const evening=Date.parse('2026-12-24T10:00:00Z');
 for(const v of [{},{dynamic:true,scopeMismatch:true},{dynamic:true,resumeVerified:false}]){
  const f=seed(libraryFixture(v));f.setNow(evening);const n=f.calls.length;assert.equal(f.read().status,'held');assert.equal(f.calls.length,n);
 }
 const f=seed(libraryFixture({dynamic:true}));f.setNow(evening);assert.equal(f.read().status,'ok');
 const l=f.begin();assert.equal(l.status,'ok');assert(f.waits.includes(30000));
 let n=f.calls.length;assert.equal(f.read().status,'held');assert.equal(f.calls.length,n);
 f.setNow(evening+400000);assert.equal(f.read().status,'held');assert.equal(f.calls.length,n);
 const renewed=f.begin();assert.equal(renewed.status,'ok');f.finish(renewed.leaseId);
 assert.equal(f.read().status,'ok');assert.equal(f.calls.filter(x=>x.url.includes('/oauth2/')).length,1);
});

test('verified current domestic closes skip redundant NH calls only after close; other symbols remain eligible',()=>{
 const web=vm.createContext({});vm.runInContext(fs.readFileSync(new URL('../src/web/features/settings/operating_display734.js',import.meta.url),'utf8'),web);
 web.today='2026-12-24';web.at=Date.parse('2026-12-24T06:40:00Z');
 web.payload={date:'2026-12-23',accountRows:[{code:'005930'},{code:'AAPL'},{code:'F00001'}],
  closeOverlay:{scope:'VERIFIED_DOMESTIC_CLOSE_ONLY734',financialWrites:0,date:web.today,count:1,prices:[{code:'005930',currency:'KRW',price:70000}]}};
 const calc=()=>JSON.parse(JSON.stringify(vm.runInContext('_liveQuoteTargets734_(payload,today,at)',web)));
 assert.deepEqual(calc().codes,['AAPL']);assert.equal(calc().closes.length,1);
 web.at=Date.parse('2026-12-24T06:29:00Z');assert.deepEqual(calc().codes,['005930','AAPL']);
 web.at=Date.parse('2026-12-24T06:40:00Z');web.payload.closeOverlay.date='2026-12-23';assert.deepEqual(calc().codes,['005930','AAPL']);
 web.payload.closeOverlay.date=web.today;web.payload.closeOverlay.financialWrites=1;assert.deepEqual(calc().codes,['005930','AAPL']);
});

test('owner master generation is exact, uses verified reference rows, no invented US exchange or quote identity',()=>{
 const ownerSource=fs.readFileSync(new URL('./snapshot-appdata/owner-nh-operating-wire734.gs.txt',import.meta.url),'utf8');
 const w=vm.createContext({});vm.runInContext(ownerSource,w);
 w.H=H;w.view={scope:'CONFIRMED_STORED_DISPLAY_ONLY',generation:22,accountRows:[{code:'005930'},{code:'AAPL'},{code:'005930'},{code:'F00001'}]};
 w.prior={inputs:{referenceData:{data:{codeRows:[['005930','D','주식','','KRW','KR'],['AAPL','US','주식','','USD','NASDAQ'],['F00001','F','펀드','','KRW','OTHER']]}}}};
 const read=()=>JSON.parse(JSON.stringify(vm.runInContext('_ownerNhDisplayMaster734_(view,prior,H)',w)));
 let m=read();assert.equal(m.generation,22);assert.equal(m.items.length,3);assert.equal(m.masterSha,H(JSON.stringify(m.items)));assert.equal(m.items.find(x=>x.code==='AAPL').nhIdentity,'AAPL');
 w.prior.inputs.referenceData.data.codeRows[1][5]='';assert.equal(read(),null);
 w.prior.inputs.referenceData.data.codeRows[1][5]='NASDAQ';w.prior.inputs.referenceData.data.codeRows.push(w.prior.inputs.referenceData.data.codeRows[0]);assert.equal(read(),null);
});
test('actual 39-position categories admit one TDF and one fund as NAV-only, without blocking 37 domestic quotes',()=>{
 const w=vm.createContext({});vm.runInContext(fs.readFileSync(new URL('./snapshot-appdata/owner-nh-operating-wire734.gs.txt',import.meta.url),'utf8'),w);
 w.H=H;const domestic=Array.from({length:37},(_,i)=>[String(100000+i),'D',i<21?'ETF':'주식','','','KR']);
 const funds=[['F00001','T','TDF','','','OTHER'],['F00002','F','펀드','','','OTHER']];
 const codeRows=[...domestic,...funds];
 w.view={scope:'CONFIRMED_STORED_DISPLAY_ONLY',generation:23,accountRows:codeRows.map(r=>({code:r[0]}))};
 w.prior={inputs:{referenceData:{data:{codeRows}}}};
 const read=()=>JSON.parse(JSON.stringify(vm.runInContext('_ownerNhDisplayMaster734_(view,prior,H)',w)));
 const m=read();assert.equal(m.items.length,39);assert.equal(m.items.filter(x=>x.fund===true).length,2);
 assert.equal(m.items.filter(x=>x.market==='KRX'&&!x.fund).length,37);
 assert.equal(m.items.filter(x=>x.type==='ETF').length,21);
 assert.equal(m.items.filter(x=>x.type==='주식').length,16);
 assert.equal(m.masterSha,H(JSON.stringify(m.items)));
 assert.deepEqual(m.items.filter(x=>x.fund),[{code:'F00001',fund:true,currency:'KRW'},{code:'F00002',fund:true,currency:'KRW'}]);
 funds[0][4]='USD';assert.equal(read(),null);funds[0][4]='';
 funds[0][5]='NASDAQ';assert.equal(read(),null);funds[0][5]='OTHER';
 funds[0][2]='주식';assert.equal(read(),null);funds[0][2]='TDF';
 domestic[0][2]='TDF';assert.equal(read(),null);domestic[0][2]='ETF';
 assert.equal(read().items.length,39);
});
test('owner close connection retains raw bytes, KRX/replay ports, never falls back on busy/invalid binding, releases lease',()=>{
 const f=libraryFixture({dynamic:true});
 const w=vm.createContext({});vm.runInContext(fs.readFileSync(new URL('./snapshot-appdata/owner-nh-operating-wire734.gs.txt',import.meta.url),'utf8'),w);
 w.lib={nhBeginRegular734:r=>f.broker.beginRegular(r),nhDailyClose734:r=>f.broker.dailyClose(r),nhFinishRegular734:r=>f.broker.finishRegular(r),nhPublishMaster734:r=>f.broker.publishMaster(r),nhSyncDisplayMaster734:r=>f.broker.syncDisplayMaster(r)};
 w.raw=JSON.stringify({enabled:true,reviewed:true,consumerSha:f.ownerRequest.consumerSha});w.proof=f.ownerRequest.proof;
 let legacy=0,other=0,calls=0;
 w.io={post(){legacy++;throw Error('LEGACY_FORBIDDEN')},getKrx(){other++;return 'OK'},readPrivateRaw(){return 'same'}};
 w.cal={nhUnadjustedReviewed:true};
 w.req={date:'2026-12-24',codes:['005930']};
 w.collect=(request,io)=>{calls++;assert.equal(io.getKrx(),'OK');assert.equal(io.readPrivateRaw(),'same');const res=io.post('/krstock/quote/v1/currentDaily',{market_cd:'KRX',iem_cd:'005930',array_cnt:'200',view_main_yn:'Y'});assert.equal(res.status,200);assert.deepEqual(Array.from(res.bytes),[123,125]);assert.equal(res.text,'{"Output_0":[]}');assert.equal(res.unadjustedVerified,true);return {outcome:'SOURCE_ONLY'};};
 const run=()=>vm.runInContext('_ownerNhBoundClose734_(req,io,cal,raw,proof,lib,collect)',w);
 assert.equal(run().outcome,'SOURCE_ONLY');assert.equal(calls,1);assert.equal(other,1);assert.equal(legacy,0);assert(!f.db.has('NH_LIBRARY_REGULAR_LEASE734'));
 let l=f.begin();assert.equal(l.status,'ok');assert.equal(run().outcome,'NH_SESSION_HELD');assert.equal(calls,1);f.finish(l.leaseId);
 w.raw='invalid';assert.equal(run().outcome,'NH_SESSION_HELD');assert.equal(calls,1);assert.equal(legacy,0);
});
test('display master sync verifies owner proof and binding, never touches provider, holds same-generation drift until next generation',()=>{
 const f=libraryFixture({dynamic:true});const req={...f.ownerRequest,verified:true,generation:22,items:f.master,masterSha:H(JSON.stringify(f.master)),projectionSha:'d'.repeat(64),sourceManifestSha:'e'.repeat(64)};
 assert.equal(f.broker.readerBinding({proof:f.reader,consumerSha:f.ownerRequest.consumerSha}).verified,true);
 assert.equal(f.broker.readerBinding({proof:f.reader,consumerSha:'b'.repeat(64)}).verified,false);
 assert.equal(f.broker.syncDisplayMaster({...req,proof:f.reader}).status,'held');
 let l=f.begin();assert.equal(f.broker.syncDisplayMaster(req).status,'held');f.finish(l.leaseId);
 assert.equal(f.broker.syncDisplayMaster(req).status,'ok');assert.equal(f.broker.syncDisplayMaster(req).unchanged,true);assert.equal(f.calls.length,0);
 const changed=[{code:'000660',market:'KRX',currency:'KRW',type:'주식'}];
 assert.equal(f.broker.syncDisplayMaster({...req,items:changed,masterSha:H(JSON.stringify(changed))}).reason,'NH_MASTER_DRIFT');
 assert.equal(f.broker.capability({proof:f.reader,generation:22}).nhLiveRead,false);
 assert.equal(f.broker.syncDisplayMaster({...req,generation:23}).status,'ok');
 assert.equal(f.broker.capability({proof:f.reader,generation:23}).nhLiveRead,true);assert.equal(f.calls.length,0);
});
test('actual candidate connects both close call sites and treats busy as deferred without writing a source receipt',()=>{
 const src=fs.readFileSync(new URL('./snapshot-appdata/confirmed-source-publication.gs.txt',import.meta.url),'utf8');
 assert.match(src,/return _ownerCollectDomesticCloseUsingBoundIo734_\(request,io,calendar,env\)/);
 assert.match(src,/return _ownerCollectDomesticCloseUsingBoundIo734_\(request,_ownerIndependentMarketGasIo734_\(env,cal\),cal,env\)/);
 assert.match(src,/if\(spec.kind==='CLOSE'&&result\?\.outcome==='NH_SESSION_HELD'\)[\s\S]{0,240}failureStage:'NH_SESSION_HELD'/);
 const owner=vm.createContext({});vm.runInContext(src,owner);let n=0;owner.collect=()=>{n++;return {outcome:'SOURCE_ONLY'}};owner.env={get:()=>null};owner.req={};owner.io={};owner.cal={};
 vm.runInContext('_collectIndependentDomesticClose734_=collect',owner);
 assert.equal(vm.runInContext('_ownerCollectDomesticCloseUsingBoundIo734_(req,io,cal,env)',owner).outcome,'SOURCE_ONLY');
 owner.env={get:()=>'{bound}'};
 assert.equal(vm.runInContext('_ownerCollectDomesticCloseUsingBoundIo734_(req,io,cal,env)',owner).outcome,'NH_SESSION_HELD');
 assert.equal(n,1);
});

function privateProvisionFixture(){
 const f=libraryFixture(),at=Date.parse('2026-12-24T02:00:00Z'),approvalReceipt='issue734-comment-8031433111',expiresAt=at+30*60000,bootstrap='fixture-bootstrap-proof-0123456789-abcdefghijklmnopqrstuvwxyz';
 f.setNow(at);for(const k of ['NH_LIBRARY_CONFIG734','NHPLUG_APP_KEY','NHPLUG_APP_SECRET'])f.db.delete(k);
 const gate={scope:'NH_PRIVATE_STAGE734',bootstrapHash:H(bootstrap),ownerProofHash:H(f.ownerRequest.proof),readerProofHash:H(f.reader),
  consumerSha:f.ownerRequest.consumerSha,approvalReceipt,approvedAt:at,expiresAt};
 f.db.set('NH_LIBRARY_PROVISION_GATE734',JSON.stringify(gate));
 const stage={scope:'NH_PRIVATE_STAGE734',...f.ownerRequest,bootstrap,readerProofHash:gate.readerProofHash,approvalReceipt,appKey:'fixture-appkey',appSecret:'fixture-appsecret'};
 const activate=receipt=>({scope:'NH_PRIVATE_ACTIVATE734',...f.ownerRequest,receipt,approvalReceipt,liveConsumerSha:gate.consumerSha,ownerReady:true,
  projectionSha:'d'.repeat(64),sourceManifestSha:'e'.repeat(64),verified:true,generation:22,items:f.master,masterSha:H(JSON.stringify(f.master))});
 return {f,at,gate,stage,activate,bootstrap,approvalReceipt,expiresAt};
}
test('private connection is one-time gated, staged atomically disabled, proof-bound and does not expose credentials',()=>{
 const {f,stage,gate,activate}=privateProvisionFixture(),b=f.broker,k='NH_LIBRARY_CONFIG734';
 assert.equal(b.stageConnection({...stage,bootstrap:'x'.repeat(32)}).status,'held');assert(!f.db.has(k));
 assert.equal(b.stageConnection({...stage,consumerSha:'b'.repeat(64)}).status,'held');assert(!f.db.has(k));
 assert.equal(b.stageConnection({...stage,readerProofHash:gate.ownerProofHash}).status,'held');
 const r=b.stageConnection(stage);assert.equal(r.status,'ok');assert.equal(r.state,'STAGED');assert(!f.db.has('NH_LIBRARY_PROVISION_GATE734'));
 assert.equal(JSON.parse(f.db.get(k)).enabled,false);assert.equal(f.begin().status,'held');assert.equal(f.read().status,'held');assert.equal(f.calls.length,0);
 assert.equal(b.stageConnection(stage).unchanged,true);assert.equal(b.stageConnection({...stage,appSecret:'mismatch'}).status,'held');
 assert(!JSON.stringify(r).includes('fixture-appsecret'));assert(!JSON.stringify(r).includes(stage.bootstrap));
 assert.equal(b.activateConnection(activate('f'.repeat(64))).status,'held');
 const active=b.activateConnection(activate(r.receipt));assert.equal(active.state,'ACTIVE');assert.equal(active.count,1);assert.equal(f.calls.length,0);
 assert.equal(b.readerBinding({proof:f.reader,consumerSha:gate.consumerSha}).receipt,r.receipt);
 assert.equal(b.stageConnection(stage).status,'held');assert.equal(f.read().status,'held');assert.equal(f.calls.length,0);
 assert.equal(f.begin().status,'held');
 let l=b.beginRegular({...f.ownerRequest,receipt:r.receipt}),p=b.primeSession({...f.ownerRequest,scope:'NH_PRIVATE_PRIME734',receipt:r.receipt,leaseId:l.leaseId});
 assert.equal(p.status,'ok');assert.equal(p.reused,false);assert.equal(f.calls.length,1);assert.equal(f.calls[0].url.includes('/oauth2/'),true);
 assert.equal(b.primeSession({...f.ownerRequest,scope:'NH_PRIVATE_PRIME734',receipt:r.receipt,leaseId:l.leaseId}).status,'held');assert.equal(f.calls.length,1);
 const rollback={...f.ownerRequest,scope:'NH_PRIVATE_ROLLBACK734',receipt:r.receipt,ownerBindingRemoved:true,readerBindingRemoved:true};
 assert.equal(b.rollbackConnection(rollback).status,'held');b.finishRegular({...f.ownerRequest,receipt:r.receipt,leaseId:l.leaseId});
 assert.equal(f.read().status,'held');assert.equal(b.readQuotes({proof:f.reader,request:f.request,receipt:r.receipt}).status,'ok');assert.equal(f.calls.filter(x=>x.url.includes('/oauth2/')).length,1);
 assert.equal(b.rollbackConnection({...rollback,readerBindingRemoved:false}).status,'held');
 assert.equal(b.rollbackConnection(rollback).state,'DISABLED');const tomb=JSON.parse(f.db.get(k));assert.equal(tomb.enabled,false);assert(!('privateCredentials' in tomb));assert(!f.db.has('NH_LIBRARY_SESSION734'));assert(!f.db.has('NH_LIBRARY_HOLDINGS734'));
 assert.equal(f.read().status,'held');assert.equal(b.rollbackConnection(rollback).status,'ok');assert.equal(b.stageConnection(stage).status,'held');
});
test('expired bootstrap, tampered config and activation master failure do not enable credentials',()=>{
 let q=privateProvisionFixture();q.f.setNow(q.expiresAt);assert.equal(q.f.broker.stageConnection(q.stage).status,'held');assert(!q.f.db.has('NH_LIBRARY_CONFIG734'));
 q=privateProvisionFixture();q.f.db.set('NH_LIBRARY_CONFIG734','malformed');assert.equal(q.f.broker.stageConnection(q.stage).status,'held');
 q=privateProvisionFixture();const r=q.f.broker.stageConnection(q.stage);assert.equal(q.f.broker.activateConnection({...q.activate(r.receipt),masterSha:'a'.repeat(64)}).status,'held');
 assert.equal(JSON.parse(q.f.db.get('NH_LIBRARY_CONFIG734')).enabled,false);assert.equal(q.f.calls.length,0);
});
function ownerActivationFixture(){
 const q=privateProvisionFixture(),{f,at,gate,stage,approvalReceipt,expiresAt}=q;
 const library={nhStagePrivateConnection734:r=>f.broker.stageConnection(r),nhActivatePrivateConnection734:r=>f.broker.activateConnection(r),
  nhInspectPrivateConnection734:r=>f.broker.inspectConnection(r),nhRollbackPrivateConnection734:r=>f.broker.rollbackConnection(r),
  nhReaderBinding734:r=>f.broker.readerBinding(r),nhLiveCapability734:r=>f.broker.capability(r),
  nhBeginRegular734:r=>f.broker.beginRegular(r),nhPrimePrivateSession734:r=>f.broker.primeSession(r),nhFinishRegular734:r=>f.broker.finishRegular(r)};
 const w=vm.createContext({});vm.runInContext(fs.readFileSync(new URL('./snapshot-appdata/owner-nh-private-activation734.gs.txt',import.meta.url),'utf8'),w);
 const baseline='9'.repeat(64),owner=new Map([['NHPLUG_APP_KEY','fixture-appkey'],['NHPLUG_APP_SECRET','fixture-appsecret'],['NH_LIBRARY_OWNER_PROOF734',f.ownerRequest.proof],['NH_LIBRARY_BOOTSTRAP734',stage.bootstrap]]);
 const reader=new Map([['DISPLAY_TOKEN_SHA734','a'.repeat(64)],['NH_LIBRARY_READER_PROOF734',f.reader]]);
 let consumer=baseline,pending=false,breakBinding=false,inside=false;
 const common=(db)=>({hash:H,get:k=>db.get(k)??null,put:(k,v)=>db.set(k,v),remove:k=>db.delete(k),nonce:()=>stage.bootstrap});
 w.ownerEnv={...common(owner),now:()=>at,put:(k,v)=>{assert(inside);if(k==='NH_LIBRARY_OWNER_BINDING734'&&breakBinding)throw Error('FIXTURE_WRITE');owner.set(k,v);},
  withFence:fn=>{inside=true;try{return fn()}finally{inside=false}},inspect:()=>({ownerVerified:true,routeActive:true,legacyExcluded:true,pending,activeEligible:true,consumerSha:consumer,
  master:{verified:true,generation:22,items:f.master,masterSha:H(JSON.stringify(f.master))},projectionSha:'d'.repeat(64),sourceManifestSha:'e'.repeat(64)})};
 w.readerEnv={...common(reader),readHeader:()=>['PORTFOLIO734_DISPLAY_ONLY',22]};
 w.library=library;
 const op=vm.runInContext('_nhPrivateConnectionPorts734_(ownerEnv,library)',w),rp=vm.runInContext('_nhPrivateReaderConnection734_(readerEnv,library)',w);
 const request={scope:'NH_OWNER_PRIVATE_STAGE734',baselineConsumerSha:baseline,consumerSha:gate.consumerSha,readerProofHash:gate.readerProofHash,approvalReceipt,expiresAt};
 return {q,f,op,rp,owner,reader,request,baseline,setConsumer:x=>consumer=x,setPending:x=>pending=x,breakBinding:()=>breakBinding=true,restoreBinding:()=>breakBinding=false};
}
test('owner and reader activation follows exact live consumer, distinct proofs, no private secret reaches reader',()=>{
 const t=ownerActivationFixture(),{op,rp,request,f,owner,reader}=t;
 assert.equal(op.stage({...request,baselineConsumerSha:'b'.repeat(64)}).status,'held');t.setPending(true);assert.equal(op.stage(request).status,'held');t.setPending(false);
 assert.equal(rp.prepare().readerProofHash,request.readerProofHash);
 const r=op.stage(request);assert.equal(r.state,'STAGED');assert.equal(op.stage(request).unchanged,true);
 const activate={...request,scope:'NH_OWNER_PRIVATE_ACTIVATE734',receipt:r.receipt};
 assert.equal(op.activate(activate).status,'held');t.setConsumer(request.consumerSha);
 assert.equal(op.activate(activate).state,'OWNER_BOUND');assert.equal(f.calls.length,0);assert(!owner.has('NH_LIBRARY_BOOTSTRAP734'));
 const binding={scope:'NH_READER_PRIVATE_ACTIVATE734',approvalReceipt:request.approvalReceipt,ownerBindingVerified:true,consumerSha:request.consumerSha,receipt:r.receipt,generation:22};
 assert.equal(rp.activate({...binding,receipt:'b'.repeat(64)}).status,'held');assert.equal(rp.activate(binding).state,'READER_BOUND');
 assert(!reader.has('NHPLUG_APP_SECRET'));assert(!JSON.stringify(reader.get('NH_LIBRARY_READER_BINDING734')).includes(f.reader));assert.equal(f.read().status,'held');
 const prime={scope:'NH_OWNER_PRIVATE_PRIME734',approvalReceipt:request.approvalReceipt,consumerSha:request.consumerSha,receipt:r.receipt};
 assert.equal(op.prime(prime).status,'ok');assert.equal(f.calls.length,1);
 assert.equal(rp.disable({...binding,scope:'NH_READER_PRIVATE_DISABLE734'}).status,'ok');assert.equal(rp.inspect().bound,false);
 const rollback={...request,scope:'NH_OWNER_PRIVATE_ROLLBACK734',receipt:r.receipt,readerBindingRemoved:true};
 assert.equal(op.rollback(rollback).status,'held');t.setConsumer(t.baseline);assert.equal(op.rollback(rollback).state,'ROLLED_BACK');
 assert.equal(owner.get('NHPLUG_APP_SECRET'),'fixture-appsecret');assert(!owner.has('NH_LIBRARY_OWNER_BINDING734'));
});
test('lost owner-binding write leaves library active but read disabled; inspection, not blind reactivation, enables recovery',()=>{
 const t=ownerActivationFixture(),{op,request,f}=t;const s=op.stage(request);t.setConsumer(request.consumerSha);t.breakBinding();
 const activate={...request,scope:'NH_OWNER_PRIVATE_ACTIVATE734',receipt:s.receipt};
 assert.equal(op.activate(activate).status,'held');const status=op.inspect({consumerSha:request.consumerSha});
 assert.equal(status.state,'ACTIVE');assert.equal(status.ownerBound,false);assert.equal(op.activate(activate).status,'held');t.restoreBinding();const recovered=op.activate(activate);assert.equal(recovered.state,'OWNER_BOUND');assert.equal(recovered.reconciled,true);assert.equal(op.activate(activate).reconciled,true);assert.equal(f.calls.length,0);
});
test('existing open-day morning/session maintains token once and never retries a denied day; no quote or Writer',()=>{
 let q=privateProvisionFixture(),{f,stage,activate,at}=q;
 let s=f.broker.stageConnection(stage);assert.equal(f.broker.activateConnection(activate(s.receipt)).status,'ok');
 let day='2026-12-25';f.setNow(Date.parse('2026-12-24T23:45:00Z'));let auth={...f.ownerRequest,receipt:s.receipt};
 let l=f.broker.beginRegular(auth),request={...auth,leaseId:l.leaseId,scope:'NH_PRIVATE_MORNING_SESSION734',date:day};
 assert.equal(f.broker.maintainSession({...request,date:'2026-12-24'}).status,'held');assert.equal(f.calls.length,0);
 assert.equal(f.broker.maintainSession(request).status,'ok');assert.equal(f.calls.length,1);assert(f.calls[0].url.includes('/oauth2/'));
 assert.equal(f.broker.maintainSession(request).reused,true);assert.equal(f.calls.length,1);f.broker.finishRegular({...auth,leaseId:l.leaseId});
 q=privateProvisionFixture();f=q.f;s=f.broker.stageConnection(q.stage);assert.equal(f.broker.activateConnection(q.activate(s.receipt)).status,'ok');
 f.setNow(Date.parse('2026-12-24T23:45:00Z'));auth={...f.ownerRequest,receipt:s.receipt};l=f.broker.beginRegular(auth);
 request={...auth,leaseId:l.leaseId,scope:'NH_PRIVATE_MORNING_SESSION734',date:day};f.status(403);
 assert.equal(f.broker.maintainSession(request).status,'held');assert.equal(f.calls.length,1);f.broker.finishRegular({...auth,leaseId:l.leaseId});
 f.setNow(Date.parse('2026-12-25T00:50:00Z'));l=f.broker.beginRegular(auth);assert.equal(f.broker.maintainSession({...request,leaseId:l.leaseId}).status,'held');assert.equal(f.calls.length,1);
 const entry=fs.readFileSync(new URL('./snapshot-appdata/confirmed-installation-entry.gs.txt',import.meta.url),'utf8');
 assert.match(entry,/\(calculation==='RETURNED'\|\|closeOverlayDue\)&&\['runPortfolioMorningKrxBackfill0845','runPendingTradeSnapshotRebuild'\].*mayStart\(45000\).*_ownerMaintainNhMorningSessionGas734_/);
});
test('actual owner morning adapter checks registered event, exact open job and budget before library lease',()=>{
 const w=vm.createContext({});vm.runInContext(fs.readFileSync(new URL('./snapshot-appdata/owner-nh-private-activation734.gs.txt',import.meta.url),'utf8'),w);
 vm.runInContext(fs.readFileSync(new URL('./snapshot-appdata/owner-nh-operating-wire734.gs.txt',import.meta.url),'utf8'),w);
 const at=Date.parse('2026-12-27T23:45:00Z'),day='2026-12-28',consumer='a'.repeat(64),receipt='b'.repeat(64),proof='fixture-regular-proof-0123456789',raw=JSON.stringify({enabled:true,reviewed:true,consumerSha:consumer,receipt});
 let calls=0,verified=0,open=true,bound=true,eligible=true,pending=false;
 w._ownerControlRecordGasEnv1680_=()=>({now:()=>at,hash:H,get:k=>k==='NH_LIBRARY_OWNER_BINDING734'?(bound?raw:null):k==='NH_LIBRARY_OWNER_PROOF734'?proof:null});
 w._confirmedInstalledPorts_=()=>({cfg:{},ownerIo:{readOwnerControl:()=>({ownerVerified:true,routeActive:true,legacyExcluded:true})},operatingIo:{withExecutionLease:fn=>fn()}});
 w._makeConfirmedInputAuthority_=()=>({inspect:()=>({pending})});w._confirmedInputGasPort_=()=>({});w._rollingPublicationConsumerSha734_=()=>consumer;
 w._readActiveRollingDomesticPlan734_=()=>({eligible,planRef:{}});w._readJointCashRecord734_=()=>({jobs:[{kind:'CLOSE',runDate:day,targetDate:day,handler:'runDailyPortfolioClose1900',runDayStatus:open?'OPEN':'CLOSED',session:{date:day,market:'KRX',status:open?'OPEN':'CLOSED',verified:true}}]});
 w._confirmExistingSnapshotTrigger_=(_c,e)=>{if(e!=='registered')throw Error('FIXTURE_TRIGGER');verified++;};
 w.NhShared734={nhBeginRegular734:r=>{assert.equal(r.receipt,receipt);calls++;return {status:'ok',leaseId:'fixture'}},
  nhDailyClose734:()=>{throw Error('NEVER_CLOSE')},nhSyncDisplayMaster734:()=>{throw Error('NEVER_MASTER')},
  nhMaintainPrivateSession734:r=>{assert.equal(r.date,day);assert.equal(r.receipt,receipt);calls++;return {status:'ok',reused:true}},
  nhFinishRegular734:()=>{calls++;return {status:'ok'}}};
 const run=(event='registered',budget=true)=>{w.e=event;w.b={mayStart:()=>budget};return vm.runInContext("_ownerMaintainNhMorningSessionGas734_('runPortfolioMorningKrxBackfill0845',e,b)",w);};
 bound=false;assert.equal(run(),null);bound=true;assert.equal(run('fake').status,'held');assert.equal(calls,0);
 open=false;assert.equal(run(),null);open=true;eligible=false;assert.equal(run().status,'held');eligible=true;pending=true;assert.equal(run().status,'held');pending=false;assert.equal(run('registered',false),null);assert.equal(calls,0);
 assert.equal(run().status,'ok');assert.equal(calls,3);assert(verified>0);
});
