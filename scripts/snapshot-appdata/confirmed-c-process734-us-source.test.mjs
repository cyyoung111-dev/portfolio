import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fixture} from './confirmed-c-process734-candidate.test.mjs';
import {previewFixture} from './confirmed-c-process734-early-preview.test.mjs';
const load=n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8');
const hash=s=>createHash('sha256').update(s).digest('hex'),clone=v=>JSON.parse(JSON.stringify(v));
const ctx=vm.createContext({get ScriptApp(){throw Error('LIVE');},get Drive(){throw Error('LIVE');},get UrlFetchApp(){throw Error('LIVE');},get PropertiesService(){throw Error('LIVE');}});
vm.runInContext(['independent-writer-gate','confirmed-input-manifest','confirmed-source-publication','confirmed-portable-backup','owner-nh-live-readonly734',
 'confirmed-financial-calculator','confirmed-c-process734-fx-us','confirmed-c-process734-us-source','confirmed-c-process734-us-component'].map(load).join('\n'),ctx);
const DAY='2026-12-29',PREV='2026-12-28',now=Date.parse(DAY+'T17:00:00+09:00');
function setup({scope=true,status=200,base=null}={}){
 const f=base||fixture(),cfg=f.cfg,props=new Map(),objects=new Map(),libProps=new Map();
 let locked=false,libLocked=false,seq=0,provider=0,tokens=0,createCount=0,rawReads=0,lostCreate=false,failCreate=false,hook=null,providerStatus=status;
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
   const text=JSON.stringify({Output_0:[{iem_cd:input.iem_cd}],Output_1:[{trade_date:'20261228',close_prc:input.iem_cd==='MSFT'?'250.00':'123.45'}]});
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
  readAppData:r=>{rawReads++;return objects.get(r.id);}};
 const codec={hashBytes:b=>hash(Buffer.from(b)),encodeRaw:b=>Buffer.from(b).toString('base64'),decodeRaw:s=>Buffer.from(s,'base64'),decodeText:b=>Buffer.from(b).toString('utf8')};
 const auth={proof,consumerSha:consumer,reviewed:true,nhUsUnadjustedReviewed:true};
 const req=f.req(),review={scope:'C734_US_SOURCE_SHADOW_ONLY',ownerReviewed:true,policySha:req.policySha,planSha:hash('US plan'),
  expiresAt:now+3600000,specs:[spec]};
 const make=()=>ctx._makeConfirmedC734UsSourceStore_(cfg,env,codec,f.c,lib,auth);
 const key=ctx._confirmedC734UsSourceKey_(spec,hash),pointer='confirmed_install_'+cfg.epoch+'_c734_us_source_'+key;
 return {f,cfg,spec,req,review,env,codec,props,objects,broker,libProps,auth,lib,key,pointer,run:(r=req,v=review)=>clone(make().run(spec,r,v)),
  runSpec:(s,r=req,v=review)=>clone(make().run(s,r,{...v,specs:[s]})),store:make,rawReads:()=>rawReads,counts:()=>({provider,tokens,createCount}),loseCreate:()=>lostCreate=true,failCreate:()=>failCreate=true,hook:x=>hook=x,setStatus:s=>providerStatus=s};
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

const digest=v=>hash(ctx._confirmedInputCanonical_(v));
function setUsPlan(q){
 const f=q.f,b=f.bundle,p=b.inputs.closingPrices;
 p.data.find(r=>r[1]==='NVDA')[0]='2026-12-24';p.marketDates.US='2026-12-24';p.contentSha=digest(p.data);
 const s=f.body.required[DAY].find(r=>r.lane==='US');s.provider='NH_REGULAR_CLOSE';s.planSha=q.review.planSha;
 f.refresh();const req=f.req(),review={...q.review,policySha:req.policySha};
 return {req,review,policy:()=>f.io.readPolicy(),source:f.actual().source,prepare:()=>ctx._prepareConfirmedC734UsComponent_(q.cfg,b,req,f.io.readPolicy(),review,q.store(),hash,f.now)};
}
test('exact held US population uses original ledger reducer including current Korean trade and sold positions',()=>{
 const q=setup(),b=q.f.bundle,ref=b.inputs.referenceData,ledger=b.inputs.ledger;
 ref.data.codeRows.push(['AAPL','Sold','주식','','USD','US'],['MSFT','New','주식','','USD','NASDAQ']);
 ref.contentSha=digest(ref.data);
 ledger.data.push([PREV,'buy','','Sold','AAPL',1,100,'주식','',0,'','','','buy sold'],
  [DAY,'sell','','Sold','AAPL',1,110,'주식','',0,'','','','sell sold'],
  [DAY,'buy','','New','MSFT',3,200,'주식','',0,'','','','new buy']);
 ledger.contentSha=digest(ledger.data);
 const out=ctx._makeConfirmedFinancialCalculator_('HOLDINGS_ONLY734')({date:DAY,calculationVersion:b.calculationVersion,
  ledgerAsOf:DAY,ledger:ledger.data,codeRows:ref.data.codeRows});
 assert.deepEqual(clone(out.positions.map(p=>[p.code,p.qty])),[['MSFT',3],['NVDA',2]]);
 assert.equal(out.confirmed,false);
});
test('US component refuses incomplete proof then appends only exact current held row, no write or old history replacement',()=>{
 const q=setup(),p=setUsPlan(q);let r=p.prepare();
 assert.equal(r.outcome,'US_PROOF_MISSING');assert.deepEqual(clone(r.missing),['NVDA']);assert.equal(q.counts().provider,0);
 assert.equal(q.run(p.req,p.review).outcome,'US_RAW_CAPTURED_VERIFIED');
 r=p.prepare();assert.equal(r.outcome,'US_COMPONENT_VERIFIED_SHADOW');assert.equal(r.effectiveFrom,DAY);assert.equal(r.requiredDate,PREV);
 assert.equal(r.heldCount,1);assert.equal(r.added[0][3],123.45);assert.equal(r.added[0][5],'NH_US_CLOSE734');assert.equal(r.added[0][4],'2026-12-29 06:00:00');
 assert.equal(r.financialWrite,false);assert.equal(r.publicationAuthorized,false);assert.equal(q.counts().provider,1);
 assert.deepEqual(clone(r.data.slice(0,-1)),q.f.bundle.inputs.closingPrices.data);
 const pin='confirmed_install_'+q.cfg.epoch+'_backup_standalone_'+r.proofs[0].receiptSha;q.props.delete(pin);
 assert.equal(r.recheck(),false);assert.equal(p.prepare().outcome,'US_PROOF_MISSING');
});
test('duplicate or missing US ticker plan, conflicting saved exact row, and earlier Korean valuation hold',()=>{
 const q=setup(),p=setUsPlan(q);q.run(p.req,p.review);
 const b=q.f.bundle;
 const dup=ctx._prepareConfirmedC734UsComponent_(q.cfg,b,p.req,p.policy(),{...p.review,specs:[q.spec,q.spec]},q.store(),hash,q.f.now);
 assert.equal(dup.outcome,'US_EXACT_PLAN_HELD');
 // A current figure with a different price is a reviewed correction, not implicit overwrite.
 const close=b.inputs.closingPrices;close.data.push([PREV,'NVDA','US',999,'','NH_CLOSE']);close.marketDates.US=PREV;close.contentSha=digest(close.data);q.f.refresh();
 const req=q.f.req(),review={...p.review,policySha:req.policySha};
 assert.equal(ctx._prepareConfirmedC734UsComponent_(q.cfg,b,req,q.f.io.readPolicy(),review,q.store(),hash,q.f.now).outcome,'US_ROW_CORRECTION_REQUIRED');
 // Earlier KST date cannot see the US session that ends the following morning.
 q.f.body.dates.push(PREV);q.f.body.required[PREV]=q.f.body.required[DAY];const oldReq={...q.f.req(),date:PREV};
 const oldReview={...review,policySha:oldReq.policySha};
 assert.equal(ctx._prepareConfirmedC734UsComponent_(q.cfg,b,oldReq,q.f.io.readPolicy(),oldReview,q.store(),hash,q.f.now).outcome,'US_SESSION_NOT_COMPLETE');
});
test('actual US raw replay goes through existing all-source preview and real calculator, exact US row and rate, no persisted valuation',()=>{
 const x=previewFixture(),q=setup({base:x.f}),p=setUsPlan(q);
 // Rebind synthetic domestic/FX fixtures to the new captured source.
 x.domestic.source=p.source;x.artifacts.source=p.source;x.fx.proof.historicalSource=p.source;
 x.readers.readUs=(b,req,policy)=>ctx._prepareConfirmedC734UsComponent_(q.cfg,b,req,policy,p.review,q.store(),hash,q.f.now);
 const before=x.f.stats().calcCount;assert.equal(x.run().outcome,'US_PROOF_MISSING');assert.equal(x.f.stats().calcCount,before);
 assert.equal(q.run(p.req,p.review).outcome,'US_RAW_CAPTURED_VERIFIED');
 const r=x.run();assert.equal(r.outcome,'SOURCE_CONFIRMED_UNPUBLISHED_PREVIEW');
 assert.equal(r.financialWrite,false);assert.equal(r.publicationAuthorized,false);assert.equal(r.eodVerified,false);
 assert.equal(r.candidateBundle.inputs.closingPrices.marketDates.US,PREV);
 assert.equal(r.candidateBundle.inputs.closingPrices.data.find(z=>z[1]==='NVDA'&&z[0]===PREV)[3],123.45);
 assert.equal(r.rows.find(z=>z[1]==='NVDA')[7],345660);
 // A later historical recomputation of the previous Korean valuation
 // must still use the older actual price, not the US close at next 06:00.
 const earlier=ctx._makeConfirmedFinancialCalculator_()({date:PREV,kind:'DAILY_CLOSE',
  calculationVersion:r.candidateBundle.calculationVersion,manifest:ctx._confirmedInputManifest_(r.candidateBundle,hash).manifest,
  inputs:Object.fromEntries(Object.entries(r.candidateBundle.inputs).map(([k,v])=>[k,v.data]))});
 assert.equal(earlier.rows.find(z=>z[1]==='NVDA')[7],16680);
 assert.equal(r.proofs.US.sourceDate,PREV);assert.equal(r.proofs.US.effectiveFrom,DAY);
 assert.equal(q.counts().provider,1);
 assert.equal(x.b.inputs.closingPrices.marketDates.US,'2026-12-24');
});
test('two actual US held symbols: one missing holds, both exact raw produce full verified group and reuse one token',()=>{
 const q=setup(),b=q.f.bundle,ref=b.inputs.referenceData,ledger=b.inputs.ledger;
 ref.data.codeRows.push(['MSFT','New US','주식','','USD','NASDAQ']);ref.contentSha=digest(ref.data);
 ledger.data.push([DAY,'buy','','New US','MSFT',3,200,'주식','',0,'','','','new market trade']);ledger.contentSha=digest(ledger.data);
 const p=setUsPlan(q),other={...q.spec,code:'MSFT',providerSymbol:'MSFT',symbolReviewSha:hash('MSFT reviewed')},review={...p.review,specs:[q.spec,other]};
 const prepare=()=>ctx._prepareConfirmedC734UsComponent_(q.cfg,b,p.req,p.policy(),review,q.store(),hash,q.f.now);
 assert.equal(q.run(p.req,review).outcome,'US_RAW_CAPTURED_VERIFIED');
 const partial=prepare();assert.equal(partial.outcome,'US_PROOF_MISSING');assert.deepEqual(clone(partial.missing),['MSFT']);assert.equal(partial.heldCount,2);
 assert.equal(q.runSpec(other,p.req,review).outcome,'US_RAW_CAPTURED_VERIFIED');
 const a=prepare();assert.equal(a.outcome,'US_COMPONENT_VERIFIED_SHADOW');assert.deepEqual(clone(a.added.map(r=>[r[1],r[3]])),[['MSFT',250],['NVDA',123.45]]);
 assert.equal(q.counts().tokens,1);assert.equal(q.counts().provider,2);
 assert.equal(prepare().outcome,'US_COMPONENT_VERIFIED_SHADOW');assert.equal(q.counts().provider,2);
});
test('preview avoids actual US raw reads with missing source, and a current US pin drift after calculation suppresses preview',()=>{
 const x=previewFixture(),q=setup({base:x.f}),p=setUsPlan(q);
 x.domestic.source=p.source;x.artifacts.source=p.source;x.fx.proof.historicalSource=p.source;
 q.run(p.req,p.review);let reads=0;
 x.readers.readUs=(b,req,policy)=>{reads++;return ctx._prepareConfirmedC734UsComponent_(q.cfg,b,req,policy,p.review,q.store(),hash,q.f.now);};
 x.domestic.missing=[{kind:'F00002',reason:'NO_RECEIPT'}];assert.equal(x.run().outcome,'SOURCE_HELD');assert.equal(reads,0);x.domestic.missing=[];
 x.f.hookCalc(()=>q.props.delete(q.pointer));
 assert.equal(x.run().outcome,'SOURCE_POINTER_DRIFT');assert.equal(reads,1);
});
test('actual US raw group connects queue and all-source preview with one in-tick original read, no fake stored group',()=>{
 vm.runInContext(['confirmed-c-process734-dispatch-display','confirmed-c-process734-compact-queue'].map(load).join('\n'),ctx);
 const x=previewFixture(),q=setup({base:x.f}),p=setUsPlan(q);
 x.domestic.source=p.source;x.artifacts.source=p.source;x.fx.proof.historicalSource=p.source;q.run(p.req,p.review);
 const policy=p.policy(),bridge=ctx._makeConfirmedC734UsInvocation_(q.cfg,x.b,p.req,policy,p.review,q.store(),hash,q.f.now);
 x.readers.readUs=bridge.readUs;
 const req=p.req,core=x.f.c,job={...x.f.job('US'),date:PREV,provider:'NH_REGULAR_CLOSE',planSha:p.review.planSha,expiresAt:x.f.body.expiresAt};
 const review={scope:'C734_QUEUE_SHADOW_ONLY',epoch:q.cfg.epoch,policySha:req.policySha,expiresAt:x.f.body.expiresAt,
  jobKeys:[core.jobKey(job)],previewTargets:{[DAY]:[core.jobKey(job)]}};
 const body={schema:1,epoch:q.cfg.epoch,reviewSha:digest(review),policySha:review.policySha,revision:1,jobs:[job]};
 let v={body,sha:digest(body)},locked=false,n=0;
 const deny=()=>{throw Error('NEW_PROVIDER_OR_WRITER');};
 const io={scope:'C734_SYNTHETIC_QUEUE_ONLY',hash,now:x.f.now,lock(fn){assert.equal(locked,false);locked=true;try{return fn();}finally{locked=false;}},
  read(){assert.ok(locked);return clone(v);},compareAndSet(previous,next){assert.ok(locked);if(v.sha!==previous)return false;v=clone(next);return true;},
  canStart:()=>true,nonce:()=>String(++n),collect:deny,recover:deny,replay:deny,reuseExisting:bridge.reuseExisting};
 const queue=ctx._makeConfirmedC734DispatchCandidate_(q.cfg,core,io,review);
 const before=q.rawReads(),work=queue.run(req);assert.equal(work.actions[0].outcome,'EXISTING_REPLAY_ADOPTED');
 assert.equal(queue.readyHint(req).outcome,'PREVIEW_READY_HINT');assert.equal(v.body.jobs[0].status,'EXACT_REPLAY_VERIFIED');
 const preview=x.run();assert.equal(preview.outcome,'SOURCE_CONFIRMED_UNPUBLISHED_PREVIEW');assert.equal(q.rawReads()-before,1);
 assert.equal(q.objects.size,1);assert.equal(q.counts().provider,1);assert.equal(queue.run(req).outcome,'IDLE');
});
test('exact US row plus unreviewed later price is held rather than choosing a future price',()=>{
 const q=setup(),p=setUsPlan(q);
 q.run(p.req,p.review);const price=q.f.bundle.inputs.closingPrices;
 price.data.push([DAY,'NVDA','US',999,'','NH_CLOSE']);price.contentSha=digest(price.data);q.f.refresh();
 const req=q.f.req(),review={...p.review,policySha:req.policySha};
 assert.equal(ctx._prepareConfirmedC734UsComponent_(q.cfg,q.f.bundle,req,q.f.io.readPolicy(),review,q.store(),hash,q.f.now).outcome,'US_FUTURE_ROW_HELD');
});
test('new US effective tag rejects invalid KST timing or collision with old same-date row; historical legacy rows unchanged',()=>{
 const x=previewFixture(),b=x.b,p=b.inputs.closingPrices;
 p.data.push(['2026-12-28','NVDA','US',123.45,'2026-12-28 06:00:00','NH_US_CLOSE734']);p.contentSha=digest(p.data);
 const run=()=>{
  for(const v of Object.values(b.inputs))v.asOf=DAY;
  return ctx._makeConfirmedFinancialCalculator_()({date:DAY,kind:'DAILY_CLOSE',calculationVersion:b.calculationVersion,
   manifest:ctx._confirmedInputManifest_(b,hash).manifest,inputs:Object.fromEntries(Object.entries(b.inputs).map(([k,v])=>[k,v.data]))});
 };
 assert.throws(run,/US_EFFECTIVE_DATE/);
 p.data.at(-1)[4]='2026-12-29 06:00:00';p.contentSha=digest(p.data);
 assert.throws(run,/US_EFFECTIVE_CONFLICT/);
});
