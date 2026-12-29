import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fixture as xlsFixture} from './confirmed-owner-kmb-collector.test.mjs';
import {fixture as coreFixture} from './confirmed-c-process734-candidate.test.mjs';
const load=n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8');
const hash=s=>createHash('sha256').update(s).digest('hex'),clone=v=>JSON.parse(JSON.stringify(v));
const ctx=vm.createContext({get ScriptApp(){throw Error('LIVE');},get Drive(){throw Error('LIVE');},get SpreadsheetApp(){throw Error('LIVE');},get UrlFetchApp(){throw Error('LIVE');}});
vm.runInContext(['independent-writer-gate','confirmed-input-manifest','confirmed-financial-calculator','confirmed-source-publication','confirmed-owner-kmb-collector','confirmed-owner-fx-publication734',
 'confirmed-c-process734-candidate','confirmed-c-process734-early-preview','confirmed-c734-same-day-market-view'].map(load).join('\n'),ctx);
const digest=v=>hash(ctx._confirmedInputCanonical_(v));
const DAY='2026-12-29',PREV='2026-12-28',now=Date.parse(DAY+'T17:00:00+09:00');
export function previewFixture(){
 const f=coreFixture(),b=f.bundle;
 const targetClose=clone(b.inputs.closingPrices.data[0]),targetNav=clone(b.inputs.nav.data);for(const r of targetNav)r[4]=DAY;
 for(const x of Object.values(b.inputs))x.asOf=PREV;
 b.inputs.closingPrices.data[0]=[PREV,...targetClose.slice(1)];b.inputs.closingPrices.data[0][3]=110;
 b.inputs.closingPrices.marketDates.KRX=PREV;
 b.inputs.nav.data=targetNav.map(r=>[PREV,r[1],r[2],r[3]-100,PREV,...r.slice(5)]);
 b.inputs.fx.origin='KMB_MAR_2026';b.inputs.fx.data=[[PREV,'USD',1390,'KMB','MAR_2026']];b.inputs.fx.marketDates.FX=PREV;
 for(const v of Object.values(b.inputs))v.contentSha=digest(v.data);
 const providers={KRX:'NH_REGULAR_CLOSE',F00001:'HANWHA_2045_CRPE',F00002:'KB_VALUE_ST',FX:'KMB_MAR_2026'};
 for(const x of f.body.required[DAY])if(providers[x.lane])x.provider=providers[x.lane];
 f.refresh();
 const source=f.actual().source,plan=lane=>f.body.required[DAY].find(x=>x.lane===lane);
 targetClose[5]='NH_CLOSE';
 const references=[['closingPrices','KRX',[targetClose]],['F00001','F00001',[targetNav[0]]],['F00002','F00002',[targetNav[1]]]]
  .map(([kind,lane,rows])=>({kind,ref:{sha:hash('extract '+lane)},receiptRef:{sha:hash('receipt '+lane)},replayRef:{sha:hash('replay '+lane)},
   planRef:{sha:plan(lane).planSha},rawSha:hash('raw '+lane),rowsSha:digest(rows),rows,observedAt:now-60000}));
 const domestic={outcome:'DOMESTIC_EVIDENCE_READY',date:DAY,source:clone(source),refs:references,missing:[]};
 const nextFx=clone(b.inputs.fx.data).concat([[DAY,'USD',1400,'KMB','MAR_2026']]),rawSha=hash('fx bytes');
 const fx={rawSha,status:'CHANGED_VERIFIED',data:nextFx,observation:{rawSha,policySha:plan('FX').planSha,observedAt:now-60000},
  proof:{targetDate:DAY,retainedFxRef:{sha:hash('fx receipt')},historicalSource:clone(source),data:clone(nextFx),
   evidence:{origin:'KMB_MAR_2026',marketDates:{FX:DAY}}}};
 const artifacts={outcome:'HELD',date:DAY,source:clone(source),components:{fx},
  missing:['ledger','fundUnits','referenceData'].map(kind=>({kind,reason:'AWAITING_VERIFIED_BACKUP'}))};
 let calls=0,fxCalls=0,later=false,hook=null,stable=true;
 const readers={readDomestic:()=>{calls++;return clone(domestic);},readArtifacts:()=>{fxCalls++;if(hook)hook();return clone(artifacts);},recheck:()=>stable};
 const io={...f.io,readSnapshotDates:()=>later?[DAY,'2026-12-30']:[PREV]};
 const make=()=>ctx._makeConfirmedC734EarlyPreview_(f.cfg,io,readers);
 return {f,b,source,domestic,artifacts,fx,io,readers,make,run:()=>clone(make().run(f.req())),calls:()=>({calls,fxCalls}),
  later:x=>later=x,hook:x=>hook=x,stable:x=>stable=x,refresh:()=>f.refresh()};
}
test('exact source-only KRX/NAV/FX rows create a distinct unpublished next manifest before 22:00; real calculator used',()=>{
 const x=previewFixture(),old=clone(x.b),p=x.run();
 assert.equal(p.outcome,'SOURCE_CONFIRMED_UNPUBLISHED_PREVIEW');assert.equal(p.committed,false);assert.equal(p.eodVerified,false);
 assert.equal(p.publicationAuthorized,false);assert.equal(p.financialWrite,false);
 assert.equal(p.candidateSource.sourceGeneration,x.source.sourceGeneration+1);
 assert.notEqual(p.candidateSource.manifestSha,x.source.manifestSha);
 assert.deepEqual(x.b,old,'never modify the authoritative bundle');
 assert.deepEqual(p.candidateBundle.inputs.closingPrices.data.at(-1),x.domestic.refs[0].rows[0]);
 assert.deepEqual(p.candidateBundle.inputs.fx.data.at(-1),x.fx.data.at(-1));
 assert.equal(p.candidateBundle.inputs.nav.data.length,4);
 for(const k of ['ledger','fundUnits','referenceData'])assert.equal(p.candidateBundle.inputs[k].contentSha,old.inputs[k].contentSha);
 const manifest=ctx._confirmedInputManifest_(p.candidateBundle,hash).manifest;
 const direct=ctx._makeConfirmedFinancialCalculator_()({date:DAY,kind:'DAILY_CLOSE',calculationVersion:p.candidateBundle.calculationVersion,manifest,
  inputs:Object.fromEntries(Object.entries(p.candidateBundle.inputs).map(([k,v])=>[k,v.data]))});
 assert.equal(p.rowsSha,digest(direct.rows));assert.equal(p.rows.find(r=>r[1]==='005930')[7],1200);assert.equal(p.rows.find(r=>r[1]==='NVDA')[7],16800);
 assert.equal(x.f.stats().calcCount,1);
});
test('missing NAV stops before FX read, never calculates or invents publication',()=>{
 const x=previewFixture();x.domestic.missing=[{kind:'F00002',reason:'NO_PUBLISHED_ROWS'}];x.domestic.outcome='HELD';
 const p=x.run();assert.equal(p.outcome,'SOURCE_HELD');assert.equal(p.fxInspected,false);
 assert.deepEqual(x.calls(),{calls:1,fxCalls:0});assert.equal(x.f.stats().calcCount,0);
});
test('FX missing and closeout baseline conflict hold; only exact missing-EOD status is ignored for preview',()=>{
 for(const m of [{kind:'fx',reason:'NO_RETAINED_FX_RECEIPT'},{kind:'ledger',reason:'CLOSEOUT_BASELINE_CHANGED'}]){
  const x=previewFixture();x.artifacts.missing.push(m);assert.equal(x.run().outcome,'SOURCE_HELD');assert.equal(x.f.stats().calcCount,0);
 }
 const x=previewFixture();x.artifacts.missing=[];assert.equal(x.run().outcome,'SOURCE_CONFIRMED_UNPUBLISHED_PREVIEW');assert.equal(x.run().eodVerified,false);
});
test('wrong source generation, receipt plan, rows digest, target date, duplicated extract or provider fail closed',()=>{
 for(const change of [x=>x.domestic.source.sourceGeneration++,x=>x.domestic.refs[1].planRef.sha=hash('wrong plan'),
   x=>x.domestic.refs[1].rows[0][3]++,x=>{x.domestic.refs[1].rows[0][0]=PREV;x.domestic.refs[1].rowsSha=digest(x.domestic.refs[1].rows);},
   x=>{x.domestic.refs[1].rows[0][8]='wrong';x.domestic.refs[1].rowsSha=digest(x.domestic.refs[1].rows);},
   x=>x.domestic.refs[1].ref.sha=x.domestic.refs[0].ref.sha]){
  const x=previewFixture();change(x);assert.throws(x.run,/DOMESTIC|EXTRACT|ROW_SCOPE/);assert.equal(x.f.stats().calcCount,0);
 }
});
test('unverified unchanged row/date and stale rebinding cannot pretend exact coverage',()=>{
 const x=previewFixture(),r=x.domestic.refs[1];r.rows=[];r.rowsSha=digest([]);r.unchanged=true;
 assert.equal(x.run().missing[0].reason,'EXACT_UNCHANGED_ROW_ABSENT');
 const y=previewFixture();y.domestic.refs[1].sourceRebinding={mode:'old'};assert.equal(y.run().outcome,'HISTORICAL_REVIEW_REQUIRED');
});
test('existing same-date value cannot be overwritten or silently accepted without unchanged replay',()=>{
 const x=previewFixture();const r=clone(x.domestic.refs[0].rows[0]);r[3]=999;
 x.b.inputs.closingPrices.data.push(r);x.b.inputs.closingPrices.asOf=DAY;x.b.inputs.closingPrices.marketDates.KRX=DAY;
 x.b.inputs.closingPrices.contentSha=digest(x.b.inputs.closingPrices.data);x.refresh();
 const s=x.f.actual().source;x.domestic.source=s;x.artifacts.source=s;x.fx.proof.historicalSource=s;
 assert.throws(x.run,/EXISTING_ROW_REQUIRES_REPLAY_OR_CORRECTION/);assert.equal(x.f.stats().calcCount,0);
});
test('FX proof exact policy, source, date and raw SHA required; archive origin transition held, not invented',()=>{
 for(const change of [x=>x.fx.proof.targetDate=PREV,x=>x.fx.observation.policySha=hash('wrong'),x=>x.fx.proof.historicalSource.sourceGeneration++,
   x=>x.fx.observation.rawSha=hash('wrong'),x=>x.fx.proof.originTransition={scope:'archive'}]){
  const x=previewFixture();change(x);assert.equal(x.run().outcome,'SOURCE_HELD');assert.equal(x.f.stats().calcCount,0);
 }
 const x=previewFixture();x.fx.data[0][2]=1;x.fx.proof.data=clone(x.fx.data);assert.throws(x.run,/FX_ROWS/);
});
test('US exact independent proof, historical later snapshot and current input drift keep preview held',()=>{
 const x=previewFixture();x.f.receipts.find(r=>r.lane==='US').replayVerified=false;assert.equal(x.run().outcome,'US_COVERAGE_HELD');
 const y=previewFixture();y.later(true);assert.equal(y.run().outcome,'HISTORICAL_REVIEW_REQUIRED');
 const z=previewFixture();z.hook(()=>{z.f.live.source.sourceGeneration++;});assert.equal(z.run().outcome,'PRECOMMIT_DRIFT');assert.equal(z.f.stats().calcCount,0);
});
test('revocation/expiry, wrong trigger and head change preserve the existing authority and do not produce a preview',()=>{
 for(const change of [x=>x.f.body.active=false,x=>x.f.live.pending=true,x=>x.f.live.triggerVerified=false]){
  const x=previewFixture();change(x);assert.match(x.run().outcome,/HELD/);assert.equal(x.calls().calls,0);
 }
 const x=previewFixture();x.f.hookCalc(()=>{x.f.body.active=false;});assert.equal(x.run().outcome,'PRECOMMIT_DRIFT');
});
test('same verified source input creates stable preview identity without granting a real work receipt',()=>{
 const x=previewFixture(),a=x.run(),b=x.run();assert.equal(a.previewKey,b.previewKey);assert.equal(a.rowsSha,b.rowsSha);
 assert.equal(a.financialWrite,false);assert.ok(!('receiptSha' in a));assert.equal(a.candidateSource.sourceGeneration,x.source.sourceGeneration+1);
});
test('source receipt or reviewed policy pointer change during preview holds without producing rows',()=>{
 const x=previewFixture();x.hook(()=>x.stable(false));assert.equal(x.run().outcome,'SOURCE_POINTER_DRIFT');assert.equal(x.f.stats().calcCount,0);
 const y=previewFixture();y.f.hookCalc(()=>y.stable(false));assert.equal(y.run().outcome,'SOURCE_POINTER_DRIFT');assert.equal(y.f.stats().calcCount,1);
});
function realFxFixture(){
 const x=previewFixture(),cfg=x.f.cfg,objects=new Map(),props=new Map(),prefix='portfolio-owner-'+cfg.epoch+'-',root='confirmed_install_'+cfg.epoch+'_';
 const put=(kind,b)=>{
  const identity={epoch:cfg.epoch,projectId:cfg.projectId,cloudAppId:cfg.cloudAppId,packageSha:cfg.packageSha};
  const text=JSON.stringify({...b,...identity,kind}),sha=hash(text),ref={id:'synthetic-record-'+sha.slice(0,16),name:prefix+kind+'-'+sha+'.json',sha};
  objects.set(ref.id,{name:ref.name,text});return ref;
 };
 const policy=put('rolling-kmb-policy',{ownerApproved:true,approvalReceipt:'issue734-comment-7777777777',provider:'KMB_MAR_2026',
  method:'MAR',currency:'USD',handler:'runPortfolioCloseBackfill2210',start:DAY,end:DAY,
  expiresAt:Date.parse(DAY+'T00:00:00+09:00')+86400000,calendarEvidenceSha:hash('calendar'),
  observationScope:'EXACT_DATED_MAR_SOURCE_ONLY_734',approvedAt:now-3600000,observationEvidenceSha:hash('review'),
  days:[{runDate:DAY,calendarStatus:'OPEN',calendarDayEvidenceSha:hash('day'),effectiveDate:DAY,referenceDate:DAY,effectiveDateProofSha:hash('date scope')}]});
 const workbook=xlsFixture(false,false,[[PREV.replaceAll('-','/'),1390],[DAY.replaceAll('-','/'),1400]]);
 const bytes=Buffer.from(JSON.stringify({schema:'KMB_DATED_MAR_2026_V1',target:DAY,htmlUrl:'https://www.kmbco.com/kor/rate/financial_rate.do',
  html:null,periodXls:{sha:hash(workbook),base64:workbook.toString('base64')}}));
 const raw=put('kmb-fx-source',{scope:'KMB_MAR_SOURCE_ONLY',provider:'KMB_MAR_2026',target:DAY,first:PREV,closed:[],
  sourceMode:'KMB_DATED_HTML_MAR_2026',expectedSource:x.source,calendarEvidenceSha:policy.sha,
  rawSha:hash(bytes),responseBytes:bytes.length,observedAt:new Date(now).toISOString(),base64:bytes.toString('base64')});
 const pin=root+'joint_auto_kmb_'+DAY,standalone=root+'backup_standalone_'+raw.sha;
 const index={date:DAY,rawRef:raw,policyRef:policy,dateProofRef:policy,observedSource:x.source};
 props.set(pin,JSON.stringify(index));props.set(standalone,JSON.stringify(raw));
 const env={hash,now:()=>now,projectId:()=>cfg.projectId,get:k=>props.get(k)??null,readAppData:r=>objects.get(r.id),create:()=>{throw Error('LIVE_WRITE');}};
 const codec={decodeRaw:s=>Buffer.from(s,'base64'),decodeText:b=>b.toString('utf8'),hashBytes:hash};
 const r=ctx._makeC734EarlyReadersFromExisting_(cfg,env,{read(){throw Error('UNNEEDED_CLOSEOUT_BACKUP');}},codec);
 x.f.body.required[DAY].find(v=>v.lane==='FX').planSha=policy.sha;
 // Actual old rolling plan reader not mocked for no-policy assertion.
 // Domestic extracts remain synthetic verified-reader responses for this
 // combined test; FX uses real legacy policy, BIFF8 and original hash replay.
 x.readers.readArtifacts=(prior,date)=>r.readArtifacts(prior,date);
 return {x,objects,props,raw,policy,standalone,readers:r,io:env,codec};
}
test('actual KMB dated envelope, BIFF8 decoder, original policy and raw pin support preview without nightly archive',()=>{
 const f=realFxFixture(),a=f.readers.readArtifacts(f.x.b,DAY);
 assert.equal(a.components.fx.data.at(-1)[2],1400);assert.equal(a.components.fx.observation.policySha,f.policy.sha);
 assert.ok(a.missing.every(m=>m.reason==='AWAITING_SCHEDULED_FX_RECEIPT'||m.reason==='AWAITING_VERIFIED_BACKUP')&&a.missing.length===3);
 const p=f.x.run();assert.equal(p.outcome,'SOURCE_CONFIRMED_UNPUBLISHED_PREVIEW');assert.equal(p.proofs.FX.rawSha,a.components.fx.rawSha);
 assert.equal(p.financialWrite,false);assert.equal(p.eodVerified,false);
 const bytes=f.objects.get(f.raw.id);bytes.text+='tamper';assert.throws(f.x.run,/READBACK/);
});
test('retained raw pin removal denies real FX, absent actual rolling policy denies domestic without a provider or Writer',()=>{
 const f=realFxFixture();f.props.delete(f.standalone);assert.throws(f.x.run,/RAW_PIN/);
 const d=f.readers.readDomestic(f.x.b,DAY);assert.equal(d.outcome,'HELD');assert.equal(d.missing[0].reason,'NO_REVIEWED_ROLLING_POLICY');
});
test('US market date metadata cannot hide an older carry price for an actually held instrument',()=>{
 const x=previewFixture(),old=x.b.inputs.closingPrices;old.data.find(r=>r[1]==='NVDA')[0]='2026-12-24';old.contentSha=digest(old.data);x.refresh();
 const s=x.f.actual().source;x.domestic.source=s;x.artifacts.source=s;x.fx.proof.historicalSource=s;
 const p=x.run();assert.equal(p.outcome,'US_COVERAGE_HELD');assert.equal(p.financialWrite,false);
});
test('partial domestic population cannot be called exact KRX coverage, even if planner says ready',()=>{
 const x=previewFixture();x.b.inputs.referenceData.data.codeRows.push(['000660','Other','주식','','KRW','KRX']);
 x.b.inputs.referenceData.contentSha=digest(x.b.inputs.referenceData.data);x.refresh();
 const s=x.f.actual().source;x.domestic.source=s;x.artifacts.source=s;x.fx.proof.historicalSource=s;
 const p=x.run();assert.equal(p.outcome,'SOURCE_HELD');assert.equal(p.missing[0].reason,'EXACT_DOMESTIC_POPULATION_MISSING');
 assert.equal(x.f.stats().calcCount,0);
});

vm.runInContext(['confirmed-c-process734-fx-us','confirmed-c-process734-dispatch-display','confirmed-c-process734-compact-queue'].map(load).join('\n'),ctx);
function actualFxBridge(){
 const f=realFxFixture(),x=f.x,root='confirmed_install_'+x.f.cfg.epoch+'_',queried=[],media=[];
 const env={...f.io,get:k=>{queried.push(k);return f.io.get(k);},readAppData:r=>{media.push(r.sha);return f.io.readAppData(r);}};
 const bridge=ctx._makeConfirmedC734ExistingFx_(x.f.cfg,env,x.b,f.codec);
 const job={...x.f.job('FX'),provider:'KMB_MAR_2026',planSha:f.policy.sha,expiresAt:x.f.body.expiresAt};
 return {...f,bridge,job,queried,media,root,probe:()=>bridge.probe(job,x.source)};
}
test('C FX bridge consumes actual KMB raw/approval and standalone pin, ignores unrelated closeout without claiming final',()=>{
 const f=actualFxBridge();f.props.set(f.root+'joint_auto_closeout_'+DAY,'unrelated malformed old receipt');
 const p=f.probe();assert.equal(p.outcome,'EXISTING_REPLAY_VERIFIED');assert.equal(p.receiptSha,f.raw.sha);
 assert.equal(p.proofKind,'CANDIDATE_KMB_READONLY_REPLAY');assert.equal(p.closeoutInspected,false);assert.equal(p.publicationAuthorized,false);
 assert.equal(p.providerCallAuthorized,false);assert.equal(p.recheck(),true);
 assert.equal(f.media.filter(s=>s===f.raw.sha).length,1);
 assert.equal(f.queried.includes(f.root+'joint_auto_closeout_'+DAY),false);
 assert.equal(p.proofSha,p.replaySha);assert.equal(p.sourceJobSha,hash(ctx._confirmedInputCanonical_([f.x.f.cfg.epoch,'joint_auto_kmb_',DAY])));
});
test('FX original retained receipt stays held on source/plan changes and 2027 is never misclassified as MAR',()=>{
 const f=actualFxBridge(),pin=f.root+'joint_auto_kmb_'+DAY,old=JSON.parse(f.props.get(pin));
 f.props.set(pin,JSON.stringify({...old,observedSource:{...f.x.source,sourceGeneration:999}}));
 assert.equal(f.probe().outcome,'RETAINED_REPLAY_REQUIRED');assert.equal(f.media.length,0);
 const a=actualFxBridge();a.job.planSha=hash('new policy');assert.equal(a.probe().outcome,'RETAINED_REPLAY_REQUIRED');
 assert.equal(a.bridge.probe({...a.job,date:'2027-01-04'},a.x.source).outcome,'FX_SCOPE_HELD');
 assert.equal(a.bridge.probe({...a.job,date:'2026-99-99'},a.x.source).outcome,'FX_SCOPE_HELD');
 assert.equal(a.bridge.probe({...a.job,provider:'TWAP'},a.x.source).outcome,'FX_SCOPE_HELD');
});
test('FX original RAW pin removal, tampering, pointer drift and missing receipt cannot authorize a source',()=>{
 const q=actualFxBridge();q.props.delete(q.standalone);assert.throws(q.probe,/RAW_PIN/);
 const r=actualFxBridge();r.objects.get(r.raw.id).text+=' ';assert.throws(r.probe,/DIGEST/);
 const s=actualFxBridge(),p=s.probe();s.props.delete(s.standalone);assert.equal(p.recheck(),false);
 const a=actualFxBridge();a.props.delete(a.root+'joint_auto_kmb_'+DAY);
 assert.equal(a.probe().outcome,'NO_CURRENT_RECEIPT');assert.equal(a.probe().providerCallAuthorized,false);
});
test('actual FX proof adopts compact dispatch, restart does not re-read policy or fetch raw; witness is not a stored replay',()=>{
 const f=actualFxBridge(),x=f.x,req=x.f.req(),core=x.f.c,job=f.job;
 const review={scope:'C734_QUEUE_SHADOW_ONLY',epoch:x.f.cfg.epoch,policySha:req.policySha,expiresAt:x.f.body.expiresAt,
  jobKeys:[core.jobKey(job)],previewTargets:{[DAY]:[core.jobKey(job)]}};
 const body={schema:1,epoch:x.f.cfg.epoch,reviewSha:digest(review),policySha:review.policySha,revision:1,jobs:[job]};
 let prop=null,locked=false,calls=0,n=0;const lock=fn=>{assert.equal(locked,false);locked=true;try{return fn();}finally{locked=false;}};
 const io={scope:'C734_COMPACT_SHADOW_ONLY',hash,byteLength:Buffer.byteLength,get(){assert.ok(locked);return prop;},set(_k,v){assert.ok(locked);prop=v;}};
 const open=()=>ctx._makeConfirmedC734CompactQueue_(x.f.cfg,core,review,DAY,[job],io);
 let state=open();lock(()=>state.seed({body,sha:digest(body)}));
 const deny=()=>{throw Error('NEW_PROVIDER_OR_WRITER');};
 const ports={scope:'C734_SYNTHETIC_QUEUE_ONLY',hash,now:x.f.now,lock,read:()=>state.read(),compareAndSet:(a,b)=>state.compareAndSet(a,b),
  canStart:()=>true,nonce:()=>String(++n),collect:deny,recover:deny,replay:deny,
  reuseExisting(j,source){assert.equal(locked,false);calls++;return f.bridge.probe(j,source);}};
 const dispatch=()=>ctx._makeConfirmedC734DispatchCandidate_(x.f.cfg,core,ports,review);
 const out=dispatch().run(req);assert.equal(out.actions[0].outcome,'EXISTING_REPLAY_ADOPTED');
 const checkpoint=lock(()=>state.read()).body.jobs[0];assert.equal(checkpoint.receiptSha,f.raw.sha);assert.equal(checkpoint.attempts,0);
 assert.equal(f.media.filter(s=>s===f.raw.sha).length,1);state=open();const reads=x.f.stats().policyReads;
 assert.equal(dispatch().run(req).outcome,'IDLE');assert.equal(x.f.stats().policyReads,reads);assert.equal(calls,1);
 assert.equal(dispatch().readyHint(req).outcome,'PREVIEW_READY_HINT');
});
test('US committed exact date cannot manufacture official provider proof or treat a carry row as fresh',()=>{
 const x=previewFixture(),job={lane:'US',date:PREV,provider:'NH_REGULAR_CLOSE'};
 const run=(b=x.b,j=job)=>ctx._auditConfirmedC734UsExisting_(x.f.cfg,b,j,ctx._confirmedInputManifest_(b,hash).source,hash);
 const ok=run();assert.equal(ok.outcome,'US_ORIGINAL_PROOF_REQUIRED');assert.equal(ok.reviewedTradedCodeCount,1);
 assert.equal(ok.providerCallAuthorized,false);assert.equal(ok.publicationAuthorized,false);
 assert.equal(run(x.b,{...job,date:DAY}).outcome,'US_COMMITTED_DATE_MISMATCH');
 const old=clone(x.b),p=old.inputs.closingPrices;p.data.find(r=>r[1]==='NVDA')[0]='2026-12-24';p.contentSha=digest(p.data);
 assert.equal(run(old).outcome,'US_EXACT_COMMITTED_ROWS_MISSING');
 assert.equal(ctx._auditConfirmedC734UsExisting_(x.f.cfg,x.b,job,{manifestSha:hash('other')},hash).outcome,'US_SOURCE_DRIFT');
});
test('existing source router calls only selected lane and holds US instead of invoking domestic/FX raw',()=>{
 const f=actualFxBridge(),x=f.x;let domestic=0,fx=0;
 const route=ctx._makeConfirmedC734ExistingReuseRouter_(x.f.cfg,x.b,hash,{probe(){domestic++;return {outcome:'TEST_DOMESTIC'};}},
  {probe(j,s){fx++;return f.bridge.probe(j,s);}},DAY);
 assert.equal(route({lane:'US',date:PREV},x.source).outcome,'US_ORIGINAL_PROOF_REQUIRED');
 assert.equal(domestic+fx,0);assert.equal(route(f.job,x.source).outcome,'EXISTING_REPLAY_VERIFIED');assert.equal(fx,1);assert.equal(domestic,0);
 assert.equal(route({lane:'F00001'},x.source).outcome,'TEST_DOMESTIC');assert.equal(domestic,1);
});
test('one invocation shares immutable KMB media across queue adoption and real preview read, pointers remain live',()=>{
 const f=realFxFixture(),x=f.x,reads=[];
 const env=ctx._makeConfirmedC734InvocationMediaCache_(x.f.cfg,{...f.io,readAppData:r=>{reads.push(r.sha);return f.io.readAppData(r);}});
 const fx=ctx._makeConfirmedC734ExistingFx_(x.f.cfg,env,x.b,f.codec),job={lane:'FX',date:DAY,provider:'KMB_MAR_2026',planSha:f.policy.sha};
 const p=fx.probe(job,x.source);assert.equal(p.outcome,'EXISTING_REPLAY_VERIFIED');
 const actual=ctx._makeC734EarlyReadersFromExisting_(x.f.cfg,env,{read(){throw Error('NO_BACKUP');}},f.codec);
 const out=actual.readArtifacts(x.b,DAY);assert.equal(out.components.fx.rawSha,p.rawSha);
 assert.equal(reads.filter(s=>s===f.raw.sha).length,1);
 // Exact pin checks still see removed current RAW even when its original bytes are cached.
 f.props.delete(f.standalone);assert.equal(p.recheck(),false);assert.throws(()=>actual.readArtifacts(x.b,DAY),/RAW_PIN/);
});
test('US candidate parser uses original NH overseas period contract exact row/symbol and actual raw hash without collection',()=>{
 const x=previewFixture(),date=PREV,closedAt=Date.parse(date+'T21:00:00Z'),observedAt=closedAt+60000;
 const spec={scope:'C734_US_RAW_CANDIDATE_ONLY',date,code:'NVDA',providerSymbol:'NVDA',currency:'USD',contractSha:hash('contract'),
  symbolReviewSha:hash('symbol'),session:{date,market:'US',status:'OPEN',verified:true,evidenceSha:hash('calendar'),closedAt}};
 const req={iem_cd:'NVDA',end_dt:date.replaceAll('-',''),count:'2',maxavg:'0',gubun:'3',xtick:'0001',today_cls:'0',market_cls:'1'};
 const response=(body,over={})=>{const bytes=Buffer.from(JSON.stringify(body));return {status:200,endpoint:'/gbstock/quote/v1/period',request:req,
  contractSha:spec.contractSha,observedAt,bytes,rawSha:hash(bytes),unadjustedVerified:true,...over};};
 const body={Output_0:[{iem_cd:'NVDA'}],Output_1:[{trade_date:'20261224',close_prc:'5.0'},{trade_date:'20261228',bsop_date:date,close_prc:'6.25'}]};
 const run=(r=response(body),s=spec)=>ctx._parseConfirmedC734UsNhRaw_(x.f.cfg,s,r,{hashBytes:hash,decodeText:b=>b.toString('utf8')},observedAt+1000);
 const a=run();assert.equal(a.outcome,'US_RAW_PARSED_SHADOW');assert.equal(a.price,6.25);assert.equal(a.providerCallAuthorized,false);
 assert.equal(a.publicationAuthorized,false);assert.equal(a.rawSha,response(body).rawSha);
 assert.equal(run(response({...body,Output_1:[body.Output_1[0]]})).outcome,'NO_EXACT_US_ROW');
 assert.equal(run(response(body,{status:403})).outcome,'ACCESS_HELD');assert.equal(run(response(body,{status:429})).outcome,'RATE_LIMITED');
 assert.throws(()=>run(response({...body,Output_0:[{iem_cd:'OTHER'}]})),/IDENTITY/);
 assert.throws(()=>run(response({...body,Output_1:[body.Output_1[1],body.Output_1[1]]})),/DUPLICATE_DATE/);
 assert.throws(()=>run(response(body,{rawSha:hash('different')})),/RAW/);
 assert.throws(()=>run(response(body,{request:{...req,today_cls:'1'}})),/REQUEST/);
 assert.throws(()=>run(response(body),{...spec,session:{...spec.session,status:'CLOSED'}}),/SPEC/);
});


function sameDayMarketFixture(){
 const x=previewFixture();
 x.f.cfg.marketCloseViewOnly=true;
 // No direct US positions, just as in the actual observed current portfolio.
 x.b.inputs.ledger.data=x.b.inputs.ledger.data.filter(r=>r[4]!=='NVDA');
 x.b.inputs.ledger.contentSha=digest(x.b.inputs.ledger.data);
 const codes=['F00001','F00002'],planSha=hash('immutable existing plan'),refs=new Map();
 const anchors=['2026-12-23','2026-12-24','2026-12-28'];
 for(const code of codes){
  const lane=x.f.body.required[DAY].find(j=>j.lane===code);lane.planSha=planSha;
  const row=x.b.inputs.nav.data.find(r=>r[1]===code);
  const extra=anchors.slice(0,2).map((day,i)=>[day,row[1],row[2],row[3]-20+i*10,day,row[5],row[6]-20+i*10,'',row[8]]);
  x.b.inputs.nav.data.push(...extra);
  const kb=code==='F00002',isin=kb?'KR5223AQ0185':'K55213C50702',v=row[3]+100;
  const sh=d=>d.replaceAll('-','/'),line=(d,num)=>sh(d)+' '+num+' 0 0 0 0 0 0 0 0 '+isin;
  const text=JSON.stringify({schema:'KOFIA_PUBLIC_DISCLOSURE_V1',captureType:'RENDERED_OFFICIAL_TABLE_ROWS',sourceUrl:'https://dis.kofia.or.kr/websquare/index.jsp?w2xPath=/wq/fundann/DISFundStdPrcStut.xml&divisionId=MDIS01004002000000&serviceId=SDIS01004002000',isin,shortCode:kb?'AQ018':'C5070',fundName:kb?'KB 밸류 포커스 소득공제 증권 전환형 자투자신탁(주식) S-T':'한화 LIFEPLUS 적격TDF 2045 증권 투자신탁(주식혼합-재간접형) C-RPE(퇴직연금)',targetDate:DAY,observedAt:new Date(now-60000).toISOString(),visibleRows:[line(DAY,v),...anchors.slice().reverse().map((d,i)=>line(d,row[3]-i*10))]});
  refs.set(code,{text,bytes:Buffer.from(text),sha:hash(text)})
 }
 x.b.inputs.nav.contentSha=digest(x.b.inputs.nav.data);x.refresh();
 const source=x.f.actual().source;
 x.domestic.source=source;x.artifacts.source=source;x.fx.proof.historicalSource=source;
 x.domestic.refs=x.domestic.refs.filter(r=>r.kind==='closingPrices');
 x.domestic.missing=codes.map(kind=>({kind,reason:'WAITING_FOR_APPROVED_RUN_DATE'}));x.domestic.outcome='HELD';
 const authority={source,pending:false,singleWriter:true,headSha:hash('head'),consumerSha:hash('consumer'),policySha:hash('policy'),expiresAt:now+86400000,planRef:{sha:planSha},
   approval:{scope:'C734_MARKET_VIEW_INBOX_ONLY_734',ownerApproved:true,approvalReceipt:'issue734-comment-1234567890',date:DAY,approvedAt:now-60000,notBefore:now-60000,expiresAt:Date.parse(DAY+'T23:59:00+09:00'),planSha,codes,headSha:hash('head'),consumerSha:hash('consumer'),policySha:hash('policy')},
   plan:{ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',rollingApproval:true,jobs:codes.map(code=>({kind:'NAV',handler:'runPortfolioMorningKrxBackfill0845',code,from:DAY,to:DAY,runDate:'2026-12-30',runDayStatus:'OPEN',navCalendarEvidenceSha:hash('calendar'+code),closed:[]}))}};
 let reads=0,stable=true;
 const io={now:()=>now,hash,hashBytes:b=>createHash('sha256').update(b).digest('hex'),decodeRaw:b=>Buffer.from(b).toString(),readInbox:code=>{reads++;return refs.get(code)},verifyPlan:()=>true,verifyProviderDay:()=>true,recheck:()=>stable};
 let proof=null;
 const read=(prior,date,missing)=>ctx._readConfirmedC734SameDayInboxWitnesses_(x.f.cfg,{date,source,codes:missing},prior,authority,io);
 x.readers.readSameDayNav=(prior,date,missing)=>(proof=read(prior,date,missing));
 // Bind the raw witness to the independently validated immutable read above.
 x.readers.verifySameDayNav=(_,date,ref)=>proof?.date===date&&proof.refs.some(r=>digest(r)===digest(ref))&&stable;
 return {x,authority,io,refs,source,read:()=>read(x.b,DAY,codes),reads:()=>reads,stable:v=>stable=v};
}
test('same day: existing KOFIA raw parser+anchors, no canonical NAV receipt, real calculator produces separate market-view outcome',()=>{
 const m=sameDayMarketFixture(),p=m.read();assert.equal(p.outcome,'MARKET_INBOX_WITNESSES_READY');
 assert(p.refs.every(r=>r.receiptRef===undefined&&r.replayRef===undefined&&r.witnessSha));
 const v=m.x.run();assert.equal(v.outcome,'MARKET_VALUES_VERIFIED_CANDIDATE');assert.equal(v.eodVerified,false);assert.equal(v.committed,false);assert.equal(v.financialWrite,false);
 assert.equal(v.rows.length,3);assert(v.proofs.F00001.witnessSha&&v.proofs.F00002.witnessSha);assert.equal(v.proofs.F00001.receiptSha,undefined);
});
test('missing receipt, tampered raw, wrong original run-date, expired approval and anchor conflict hold; next-day fallback unmodified',()=>{
 for(const change of [
  m=>m.refs.delete('F00002'),m=>m.refs.get('F00001').sha=hash('wrong'),m=>m.authority.plan.jobs[0].runDate=DAY,
  m=>m.authority.approval.expiresAt=now,m=>m.io.verifyProviderDay=()=>false,m=>m.stable(false),
  m=>{const r=m.refs.get('F00001'),q=JSON.parse(r.text);q.visibleRows[1]=q.visibleRows[1].replace(/ (\d+) /,' 999 ');r.text=JSON.stringify(q);r.bytes=Buffer.from(r.text);r.sha=hash(r.text)}
 ]){const m=sameDayMarketFixture();change(m);assert.notEqual(m.read().outcome,'MARKET_INBOX_WITNESSES_READY');assert.notEqual(m.x.run().outcome,'MARKET_VALUES_VERIFIED_CANDIDATE')}
});
test('market view persisted readback and idempotency, ledger change invalidates view; canonical supersedes it; zero financial writes',()=>{
 const m=sameDayMarketFixture(),p=m.x.run();assert.equal(p.outcome,'MARKET_VALUES_VERIFIED_CANDIDATE');let record=null,writes=0;
 const current={date:p.date,source:p.source,headSha:p.capturedHeadSha,pending:false,singleWriter:true,marketProofSha:digest(p.proofs),canonicalDate:PREV};
 const io={scope:'C734_MARKET_VIEW_FIXTURE_ONLY',now:()=>now,hash,current:()=>clone(current),read:()=>clone(record),lock:fn=>fn(),verifyPreview:x=>digest(x)===digest(p),verifyMarketEvidence:()=>true,compareAndSet:(old,n)=>{assert.equal(old,record?.sha||null);record=clone(n);writes++;return true}};
 const v=ctx._makeConfirmedC734MarketViewCandidate_(m.x.f.cfg,io);
 assert.equal(v.store(p).outcome,'MARKET_VIEW_READBACK_VERIFIED');assert.equal(v.store(p).outcome,'UNCHANGED_VERIFIED_VIEW');assert.equal(writes,1);const r=v.readView();assert.equal(r.outcome,'MARKET_VALUES_AT_LEDGER_REVISION');assert.equal(r.canonicalFinancialWrites,0);assert.equal(r.daySealed,false);
 current.source={...current.source,ledgerSha:hash('late trade')};assert.equal(v.readView().outcome,'VIEW_STALE_RECALCULATE');
 current.source=p.source;current.marketProofSha=hash('provider correction');assert.equal(v.readView().outcome,'VIEW_STALE_RECALCULATE');
 current.canonicalDate=DAY;assert.equal(v.readView().outcome,'CANONICAL_SUPERSEDES_VIEW');
});
test('no ETag: exact observer transfer copy-on-write, protected prior file, idempotent replay, no provider requests',()=>{
 const m=sameDayMarketFixture(),code='F00002',r=m.refs.get(code);const enc=t=>Buffer.from(t),dec=b=>Buffer.from(b).toString(),bh=b=>createHash('sha256').update(b).digest('hex');
 const make=(id,body)=>{const bytes=enc(JSON.stringify(body));return {body,bytes,metadata:{id,name:'Portfolio734-KOFIA-AQ018-Inbox-v1.json',version:'1',sha256Checksum:bh(bytes),ownedByMe:true,shared:false,trashed:false,isAppAuthorized:true,mimeType:'application/json',spaces:['drive']}}};
 const start=make('original-private',{schema:'KOFIA_PUBLIC_DISCLOSURE_MAILBOX_V1',receipts:[]}),files=new Map([['original-private',start]]),intents=new Map();let pin='original-private',copies=0,lose=false;
 const io={scope:'C734_INBOX_COPY_FIXTURE_ONLY',now:()=>now,hash,hashBytes:bh,decodeRaw:dec,encodeText:enc,lock:fn=>fn(),current:()=>true,readMailbox:()=>files.get(pin),readIntent:k=>intents.get(k)||null,saveIntent:(k,v)=>intents.set(k,v),
 recoverCopy:(k)=>files.has('copy-'+k)?'copy-'+k:null,createPrivateCopy:(k,intent,bytes)=>{copies++;const id='copy-'+k;files.set(id,make(id,JSON.parse(dec(bytes))));if(lose)throw Error('lost');return id},readCopy:id=>files.get(id),switchPin:(_,old,next)=>{assert.equal(pin,old);pin=next}};
 const req={scope:'C734_EXACT_OBSERVED_MAILBOX_COPY_734',code,date:DAY,slot:'16:30',source:m.source,ownerApproved:true,approvalReceipt:'issue734-comment-1234567890',expiresAt:now+1800000,closed:[],
 observation:{kind:'RENDERED_OFFICIAL_TABLE_ROWS',code,date:DAY,slot:'16:30',receiptSha:r.sha,text:r.text}};
 lose=true;let a=ctx._transferC734SameDayInboxCopyCandidate_(m.x.f.cfg,req,m.x.b,io);assert.equal(a.outcome,'COPY_UNCERTAIN');assert.equal(copies,1);assert.equal(pin,'original-private');
 a=ctx._transferC734SameDayInboxCopyCandidate_(m.x.f.cfg,req,m.x.b,io);assert.equal(a.outcome,'COPY_PINNED_READBACK');assert.equal(copies,1);assert.equal(a.providerRequests,0);assert.equal(a.financialWrites,0);assert.equal(files.get('original-private').body.receipts.length,0);
 assert.equal(ctx._transferC734SameDayInboxCopyCandidate_(m.x.f.cfg,req,m.x.b,io).outcome,'ALREADY_VERIFIED');assert.equal(copies,1);
});
test('12/30 same-day exactly, 12/31 original first observation remains untouched',()=>{
 const m=sameDayMarketFixture(),date='2026-12-30',when=Date.parse(date+'T19:35:00+09:00'),prior=m.x.b;
 for(const code of ['F00001','F00002']){
  const old=prior.inputs.nav.data.filter(r=>r[1]===code).sort((a,b)=>a[4].localeCompare(b[4])).at(-1);
  prior.inputs.nav.data.push(['2026-12-29',old[1],old[2],old[3]+100,'2026-12-29',old[5],old[6]+100,'',old[8]]);
  const r=JSON.parse(m.refs.get(code).text),isin=r.isin,line=(d,v)=>d.replaceAll('-','/')+' '+v+' 0 0 0 0 0 0 0 0 '+isin;
  r.targetDate=date;r.observedAt=new Date(when-1000).toISOString();
  const anchors=prior.inputs.nav.data.filter(x=>x[1]===code).sort((a,b)=>a[4].localeCompare(b[4])).slice(-3).reverse();
  r.visibleRows=[line(date,old[3]+140),...anchors.map(x=>line(x[4],x[3]))];const text=JSON.stringify(r);m.refs.set(code,{text,bytes:Buffer.from(text),sha:hash(text)});
 }
 prior.inputs.nav.contentSha=digest(prior.inputs.nav.data);prior.inputs.nav.asOf='2026-12-29';
 const source=ctx._confirmedInputManifest_(prior,hash).source,authority=m.authority;
 authority.source=source;authority.expiresAt=Date.parse('2027-01-05T00:00:00+09:00');
 Object.assign(authority.approval,{date,approvedAt:when-30000,notBefore:when-30000,expiresAt:Date.parse(date+'T23:59:00+09:00')});
 for(const j of authority.plan.jobs)Object.assign(j,{from:date,to:date,runDate:'2026-12-31'});
 const old=clone(authority.plan),io={...m.io,now:()=>when};
 const r=ctx._readConfirmedC734SameDayInboxWitnesses_(m.x.f.cfg,{date,source,codes:['F00001','F00002']},prior,authority,io);
 assert.equal(r.outcome,'MARKET_INBOX_WITNESSES_READY');assert.equal(r.refs.length,2);assert.equal(r.financialWrites,0);assert.equal(digest(old),digest(authority.plan));
});
