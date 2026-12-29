import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fixture} from './confirmed-c-process734-candidate.test.mjs';
const load=n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8');
const hash=s=>createHash('sha256').update(s).digest('hex'),clone=v=>JSON.parse(JSON.stringify(v));
const ctx=vm.createContext({get ScriptApp(){throw Error('LIVE');},get Drive(){throw Error('LIVE');},get UrlFetchApp(){throw Error('LIVE');},get PropertiesService(){throw Error('LIVE');}});
vm.runInContext(['independent-writer-gate','confirmed-input-manifest','confirmed-source-publication','confirmed-portable-backup','owner-nh-live-readonly734',
 'confirmed-c-process734-fx-us','confirmed-c-process734-us-source'].map(load).join('\n'),ctx);
const DAY='2026-12-29',PREV='2026-12-28',now=Date.parse(DAY+'T17:00:00+09:00');
function setup({scope=true,status=200}={}){
 const f=fixture(),cfg=f.cfg,props=new Map(),objects=new Map(),libProps=new Map();
 let locked=false,libLocked=false,seq=0,provider=0,tokens=0,createCount=0,lostCreate=false,failCreate=false,hook=null,providerStatus=status;
 const consumer=hash('consumer'),proof='fixture-owner-private-proof-0123456789',reader='fixture-reader-private-proof-0123456789';
 const contractSha=hash('US period contract'),sym=hash('symbol review');
 const spec={scope:'C734_US_RAW_CANDIDATE_ONLY',date:PREV,code:'NVDA',providerSymbol:'NVDA',currency:'USD',contractSha,symbolReviewSha:sym,
  session:{date:PREV,market:'US',status:'OPEN',verified:true,evidenceSha:hash('reviewed US calendar'),closedAt:Date.parse(PREV+'T21:00:00Z')}};
 const libConfig={enabled:true,consumerSha:consumer,ownerProofHash:hash(proof),readerProofHash:hash(reader),
  ...(scope?{usRegularScope:{scope:'NH_US_REGULAR_CLOSE734',ownerReviewed:true,consumerSha:consumer,contractSha,approvalReceipt:'issue734-comment-123456789',
   approvedAt:now-3600000,expiresAt:now+3600000}}:{})};
 libProps.set('NH_LIBRARY_CONFIG734',JSON.stringify(libConfig));libProps.set('NHPLUG_APP_KEY','fixture-key');libProps.set('NHPLUG_APP_SECRET','fixture-secret');
 const libraryEnv={now:f.now,hash,get:k=>libProps.get(k)??null,put(k,v){assert.ok(libLocked);libProps.set(k,v);},remove(k){assert.ok(libLocked);libProps.delete(k);},
  withLock(fn){assert.ok(!libLocked);libLocked=true;try{return fn();}finally{libLocked=false;}},nonce:()=> 'fixture-lease-id-0123456789',sleep:ms=>f.advance(f.now()+ms),
  fetch(url,opt){assert.ok(libLocked);assert.equal(locked,false);
   if(url.includes('/oauth2/')){tokens++;return {status:200,text:JSON.stringify({access_token:'fixture-only-token',expires_in:86400})};}
   assert.equal(opt.headers.Authorization,'Bearer fixture-only-token');
   if(url.endsWith('/currentDaily'))return {status:200,bytes:[123,125],text:'{}'};
   assert.ok(url.endsWith('/gbstock/quote/v1/period'));provider++;if(hook)hook();
   if(providerStatus!==200)return {status:providerStatus};
   const input=JSON.parse(opt.payload).Input_0;assert.equal(input.end_dt,'20261228');assert.equal(input.today_cls,'0');assert.equal(input.market_cls,'1');
   const text=JSON.stringify({Output_0:[{iem_cd:'NVDA'}],Output_1:[{trade_date:'20261228',close_prc:'123.45'}]});
   return {status:200,text,bytes:Buffer.from(text)};
  }};
 const broker=ctx._makeNhSharedLibrary734_(libraryEnv);
 const lib={nhBeginRegular734:r=>broker.beginRegular(r),nhUsDailyClose734:r=>broker.usDailyClose(r),nhFinishRegular734:r=>broker.finishRegular(r)};
 const env={scope:'C734_US_SOURCE_ISOLATED_ONLY',hash,now:f.now,nonce:()=>String(++seq),
  get:k=>props.get(k)??null,set(k,v){assert.ok(locked);props.set(k,v);},
  withUserLock(fn){assert.ok(!locked);locked=true;try{return fn();}finally{locked=false;}},
  find:name=>[...objects].filter(([,v])=>v.name===name).map(([id])=>({id})),
  create(name,text){assert.equal(locked,false);createCount++;if(failCreate)throw Error('create rejected');
   const id='fixture-private-us-'+String(++seq).padStart(10,'0');objects.set(id,{name,text});if(lostCreate)throw Error('lost ack');return {id};},
  readAppData:r=>objects.get(r.id)};
 const codec={hashBytes:b=>hash(Buffer.from(b)),encodeRaw:b=>Buffer.from(b).toString('base64'),decodeRaw:s=>Buffer.from(s,'base64'),decodeText:b=>Buffer.from(b).toString('utf8')};
 const auth={proof,consumerSha:consumer,reviewed:true,nhUsUnadjustedReviewed:true};
 const req=f.req(),review={scope:'C734_US_SOURCE_SHADOW_ONLY',ownerReviewed:true,policySha:req.policySha,planSha:hash('US plan'),
  expiresAt:now+3600000,specs:[spec]};
 const make=()=>ctx._makeConfirmedC734UsSourceStore_(cfg,env,codec,f.c,lib,auth);
 const key=ctx._confirmedC734UsSourceKey_(spec,hash),pointer='confirmed_install_'+cfg.epoch+'_c734_us_source_'+key;
 return {f,cfg,spec,req,review,env,codec,props,objects,broker,libProps,auth,lib,key,pointer,run:(r=req,v=review)=>clone(make().run(spec,r,v)),
  runSpec:(s,r=req,v=review)=>clone(make().run(s,r,{...v,specs:[s]})),counts:()=>({provider,tokens,createCount}),loseCreate:()=>lostCreate=true,failCreate:()=>failCreate=true,hook:x=>hook=x,setStatus:s=>providerStatus=s};
}
test('actual shared library requires separate US reviewed scope and owner lease; regular KR token reused',()=>{
 const q=setup(),lease=q.broker.beginRegular(q.auth);assert.equal(lease.status,'ok');
 const auth={...q.auth,leaseId:lease.leaseId};assert.equal(q.broker.dailyClose({...auth,input:{market_cd:'KRX',iem_cd:'005930',array_cnt:'200',view_main_yn:'Y'}}).status,200);
 const i={iem_cd:'NVDA',end_dt:'20261228',count:'2',maxavg:'0',gubun:'3',xtick:'0001',today_cls:'0',market_cls:'1'};
 const r={...auth,date:PREV,session:q.spec.session,contractSha:q.spec.contractSha,symbolReviewSha:q.spec.symbolReviewSha,planSha:q.review.planSha,input:i};
 assert.equal(q.broker.usDailyClose({...r,proof:'not-owner'}).status,'held');assert.equal(q.broker.usDailyClose({...r,input:{...i,today_cls:'1'}}).status,'held');
 assert.equal(q.broker.usDailyClose(r).status,200);assert.equal(q.counts().tokens,1);assert.equal(q.counts().provider,1);
 assert.equal(q.broker.finishRegular(auth).status,'ok');assert.equal(q.broker.usDailyClose(r).status,'held');assert.equal(q.counts().provider,1);
 const b=setup({scope:false});assert.equal(b.run().outcome,'TEMPORARY_FAILURE');assert.equal(b.counts().provider,0);assert.equal(b.counts().tokens,0);
});
test('US source-only route captures exact raw once in existing private AppData, backup pin and parser readback',()=>{
 const q=setup(),r=q.run();assert.equal(r.outcome,'US_RAW_CAPTURED_VERIFIED');assert.equal(r.price,123.45);assert.equal(r.publicationAuthorized,false);
 const body=q.objects.get(r.ref.id).text,raw=JSON.parse(body);assert.equal(raw.sourceJobSha,q.key);
 const backup=ctx._confirmedPortableEvidenceBody734_(q.cfg,r.ref,body,{hash,hashBase64:b=>hash(Buffer.from(b,'base64'))});
 assert.equal(backup.kind,'us-nh-close-source-734');
 assert.equal(ctx._confirmedEvidenceReceiptBinding734_(backup.kind,backup.v,r.ref,r.ref.sha,{hash}),true);
 const pin='confirmed_install_'+q.cfg.epoch+'_backup_standalone_'+r.ref.sha;
 assert.equal(JSON.parse(q.props.get(pin)).sha,r.ref.sha);
 const actualOwner=load('confirmed-installed-owner-ports'),start=actualOwner.indexOf('function _confirmedBackupCollectionPointers734_('),end=actualOwner.indexOf('// Shared GAS transport',start);
 vm.runInContext(actualOwner.slice(start,end),ctx);
 const pointers=ctx._confirmedBackupCollectionPointers734_(Object.fromEntries(q.props),'confirmed_install_'+q.cfg.epoch+'_');
 assert.equal(pointers.length,1);assert.equal(pointers[0].jobSha,r.ref.sha);assert.equal(pointers[0].ref.sha,r.ref.sha);
 assert.equal(q.run().outcome,'EXISTING_US_RAW_VERIFIED');assert.deepEqual(q.counts(),{provider:1,tokens:1,createCount:1});
 // Changed but reviewed plan and another valuation day use the same original receipt.
 const next={...q.review,planSha:hash('successor plan')};const reused=q.run(q.req,next);assert.equal(reused.outcome,'EXISTING_US_RAW_VERIFIED');assert.equal(reused.needsSourceReplay,true);
 assert.equal(q.counts().provider,1);assert.equal(q.objects.size,1);
 const changed={...raw,response:{...raw.response,rawSha:hash('bad')}};const text=JSON.stringify(changed),sha=hash(text);
 const ref={...r.ref,sha,name:'portfolio-owner-'+q.cfg.epoch+'-us-nh-close-source-734-'+sha+'.json'};
 assert.throws(()=>ctx._confirmedPortableEvidenceBody734_(q.cfg,ref,text,{hash,hashBase64:b=>hash(Buffer.from(b,'base64'))}),/US_RAW/);
});
test('US capture lost create acknowledgement resolves exact immutable object without second provider',()=>{
 const q=setup();q.loseCreate();assert.equal(q.run().outcome,'US_RAW_CAPTURED_VERIFIED');assert.equal(q.run().outcome,'EXISTING_US_RAW_VERIFIED');
 assert.deepEqual(q.counts(),{provider:1,tokens:1,createCount:1});
});
test('US source uncertain missing capture never blindly recollects or claims backup',()=>{
 const q=setup();q.failCreate();assert.equal(q.run().outcome,'UNCERTAIN_SOURCE_HELD');assert.equal(q.run().outcome,'UNCERTAIN_SOURCE_HELD');
 assert.equal(q.counts().provider,1);assert.equal(q.objects.size,0);assert.equal([...q.props.keys()].some(k=>k.includes('backup_standalone')),false);
});
test('403 permanently holds that original exact source and 429 has bounded two-hour retry; revoked approval no provider',()=>{
 const q=setup({status:403});assert.equal(q.run().outcome,'ACCESS_HELD');q.f.advance(now+60000);assert.equal(q.run().outcome,'ACCESS_HELD');assert.equal(q.counts().provider,1);
 const r=setup({status:429});assert.equal(r.run().outcome,'RATE_LIMITED');assert.equal(r.run().outcome,'NOT_DUE');assert.equal(r.counts().provider,1);
 const s=setup();s.f.body.active=false;assert.equal(s.run().outcome,'ADMISSION_HELD');assert.equal(s.counts().provider,0);
});
test('overlapping valuation tick and policy drift after collection hold without duplicate provider',()=>{
 const q=setup();q.hook(()=>{const v=q.run();assert.equal(v.outcome,'UNCERTAIN_SOURCE_HELD');});
 assert.equal(q.run().outcome,'US_RAW_CAPTURED_VERIFIED');assert.equal(q.counts().provider,1);
 const r=setup();r.hook(()=>r.f.body.active=false);
 assert.equal(r.run().outcome,'PROOF_RETAINED_PENDING_ADMISSION');assert.equal(r.objects.size,1);
 r.f.body.active=true;r.hook(null);assert.equal(r.run().outcome,'EXISTING_US_RAW_VERIFIED');assert.equal(r.counts().provider,1);
});
test('US source receipt uses existing external backup planner and read-only restore after live original is absent',()=>{
 const q=setup(),r=q.run(),source=q.req.expectedSource,archiveSha=hash('financial archive');
 const external=new Map();let id=0;
 const backup={create(name,text){const ref={id:'external-us-fixture-'+(++id),name};external.set(ref.id,{name,text});return ref;},read:r=>external.get(r.id)};
 const io={hash,hashBase64:b=>hash(Buffer.from(b,'base64')),read:q.env.readAppData,resolveMarketReceipt:()=>null,assertStable(){}};
 const plan=ctx._confirmedPortableEvidencePlan734_(q.cfg,[r.ref],io);assert.equal(plan.objects.length,1);assert.equal(plan.missing.length,0);
 const written=ctx._writeConfirmedPortableEvidencePlan734_(q.cfg,archiveSha,{source},backup,io,plan);
 assert.equal(written.result.kind,'CONFIRMED_PORTABLE_EVIDENCE_VERIFIED');const original=q.objects.get(r.ref.id).text;
 const manifest=JSON.parse(backup.read(written.ref).text);q.objects.clear();
 const restored=ctx._openConfirmedPortableEvidence734_(q.cfg,manifest,backup,{...io,read(){throw Error('LIVE_ORIGINAL_UNAVAILABLE');}});
 assert.equal(restored.complete,true);assert.equal(restored.readOnly,true);assert.equal(restored.objects[0].text,original);
 assert.equal(q.counts().provider,1);
});
test('same actual source date is shared across a renewed reviewed plan and later Korean valuation date',()=>{
 const q=setup(),r=q.run();assert.equal(r.outcome,'US_RAW_CAPTURED_VERIFIED');
 const next='2026-12-30';q.f.advance(Date.parse(next+'T00:10:00+09:00'));q.f.body.dates.push(next);
 const req={...q.f.req(),date:next},review={...q.review,policySha:req.policySha,planSha:hash('reviewed successor'),expiresAt:q.f.body.expiresAt};
 const b=q.run(req,review);assert.equal(b.outcome,'EXISTING_US_RAW_VERIFIED');assert.equal(b.ref.sha,r.ref.sha);
 assert.equal(q.counts().provider,1);assert.equal(q.objects.size,1);
});
test('US account-wide 403/429 stops other tickers under same reviewed contract, existing raw remains separate',()=>{
 const q=setup({status:403});q.run();q.f.advance(now+120000);
 const other={...q.spec,code:'AAPL',providerSymbol:'AAPL',symbolReviewSha:hash('AAPL reviewed')};
 assert.equal(q.runSpec(other).outcome,'ACCESS_HELD');assert.equal(q.counts().provider,1);
 const r=setup({status:429});r.run();r.f.advance(now+120000);
 assert.equal(r.runSpec(other).outcome,'NOT_DUE');assert.equal(r.counts().provider,1);
});
