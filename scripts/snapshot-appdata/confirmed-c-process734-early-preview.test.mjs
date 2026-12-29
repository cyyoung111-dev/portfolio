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
 'confirmed-c-process734-candidate','confirmed-c-process734-early-preview'].map(load).join('\n'),ctx);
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
 return {x,objects,props,raw,policy,standalone,readers:r,io:env};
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
