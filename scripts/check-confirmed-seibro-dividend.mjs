import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import vm from 'node:vm';

const src=fs.readFileSync('scripts/snapshot-appdata/confirmed-owner-seibro-dividend734.gs.txt','utf8');
const manifestSrc=fs.readFileSync('scripts/snapshot-appdata/confirmed-input-manifest.gs.txt','utf8');
const ctx=vm.createContext({});
vm.runInContext(manifestSrc+'\n'+src,ctx);
const run=ctx._collectConfirmedSeibroDividend734_;
const prepare=ctx._prepareConfirmedSeibroDividendRows734_;
const canonical=ctx._confirmedInputCanonical_;

const har=JSON.parse(fs.readFileSync('reference/seibro.or.kr.har.txt','utf8'));
const fixture=har.log.entries.find(x=>x.request.postData?.text?.includes('action="exerInfoDtramtPayStatPlist"'));
const xml=fixture.response.content.text;
const args={instrument:{code:'458730',isin:'KR7458730009',market:'KR',currency:'KRW',assetType:'ETF'},
 from:'2025-08-15',to:'2026-08-14',asOf:'2026-08-18'};
const sha=x=>createHash('sha256').update(Buffer.from(x)).digest('hex');
const bytes=x=>Buffer.from(x,'utf8');
const utf=x=>new TextDecoder('utf-8',{fatal:true}).decode(x);
const calls=[];
const collect=(input=args,payload=xml,status=200)=>run(input,{
 fetch:req=>{calls.push(req);return {status,bytes:bytes(payload)};}, decodeUtf8:utf,encodeUtf8:bytes,sha256Bytes:sha
});
let passed=0;
const t=(name,fn)=>{fn();passed++;console.log('ok - '+name);};
const err=(reason,fn)=>assert.throws(fn, new RegExp('^Error: CONFIRMED_DIVIDEND_'+reason+'$'));
const base=collect();
const edited=xml.replace('<ESTM_STDPRC value="37"/>','<ESTM_STDPRC value="38"/>');
const first=xml.match(/<data\b[^>]*>[\s\S]*?<\/data>/)[0];
const makeXml=(count,rows='')=>'<?xml version="1.0"?><vector result="'+count+'">'+rows+'</vector>';
t('archived provider response: complete coverage, original and canonical row hashes',()=>{
 assert.equal(base.status,'CANDIDATE_ONLY');assert.equal(base.rows.length,12);assert.equal(base.providerRowCount,12);
 assert.equal(base.rawSha,sha(bytes(xml)));assert.equal(base.rowsSha,sha(bytes(JSON.stringify(base.rows))));
 assert.equal(base.actualCashAvailable,false);assert.equal(base.rows.find(x=>x.recordDate==='2026-07-31').perShare,37);
 assert.equal(calls[0].payload,fixture.request.postData.text);assert.equal(calls[0].url,fixture.request.url);
 assert.equal(calls[0].followRedirects,false);assert.equal(calls.length,1);
});
t('same ordered row fingerprint when provider order changes',()=>{
 const reversed=[...xml.matchAll(/<data\b[^>]*>[\s\S]*?<\/data>/g)].map(x=>x[0]).reverse().join('');
 const x=collect(args,makeXml(12,reversed));assert.equal(x.rowsSha,base.rowsSha);assert.notEqual(x.rawSha,base.rawSha);
});
t('unchanged baseline has no candidate additions',()=>assert.equal(collect({...args,previous:base.rows}).status,'UNCHANGED'));
t('provider amount correction requires review',()=>{
 const x=collect({...args,previous:base.rows},edited);assert.equal(x.status,'REVIEW_REQUIRED');
 assert.equal(x.corrected.length,1);assert.equal(x.added.length,0);
});
t('provider disappearance must not erase baseline',()=>{
 const x=collect({...args,previous:base.rows},makeXml(0));assert.equal(x.status,'REVIEW_REQUIRED');assert.equal(x.missing.length,12);
});
t('explicit empty successful response is date-window-only',()=>assert.equal(collect(args,makeXml(0)).status,'NO_EVENTS_IN_WINDOW'));
t('HTTP error and redirect are never interpreted as absence',()=>{
 err('HTTP',()=>collect(args,'unavailable',503));err('HTTP',()=>collect(args,xml,302));
});
t('bad input identity/date or unsupported markets do not fetch',()=>{
 const n=calls.length;err('WINDOW',()=>collect({...args,to:'2026-02-30'}));
 err('IDENTITY',()=>collect({...args,instrument:{...args.instrument,isin:'<bad>'}}));
 assert.equal(collect({...args,instrument:{...args.instrument,market:'US',currency:'USD'}}).status,'UNSUPPORTED_SCOPE');
 assert.equal(collect({...args,instrument:{...args.instrument,assetType:'STOCK'}}).status,'UNSUPPORTED_SCOPE');
 assert.equal(calls.length,n);
});
t('non-XML, DTD, uncounted and contradictory count fail closed',()=>{
 err('XML',()=>collect(args,'<html>error</html>'));err('XML',()=>collect(args,'<?xml version="1.0"?><!DOCTYPE vector><vector result="0"></vector>'));
 err('COUNT',()=>collect(args,makeXml(0,first)));err('COUNT',()=>collect(args,makeXml(2,first)));
});
t('full page is not treated as full history',()=>err('PAGE_LIMIT',()=>collect(args,makeXml(30))));
t('every row matches registered ISIN',()=>err('ISIN_MISMATCH',()=>collect(args,xml.replace(/KR7458730009/,'KR7458730008'))));
t('impossible calendar date and out-of-window row are rejected',()=>{
 err('EVENT_DATE',()=>collect(args,xml.replace('20260731','20260230')));
 err('EVENT_DATE',()=>collect(args,xml.replace('20260731','20240801')));
});
t('malformed amount, duplicate required field and same-event conflict fail closed',()=>{
 err('AMOUNT',()=>collect(args,xml.replace('value="37"','value="37bad"')));
 err('FIELD',()=>collect(args,makeXml(1,first.replace('<ESTM_STDPRC value="37"/>','<ESTM_STDPRC value="37"/><ESTM_STDPRC value="37"/>'))));
 err('CONFLICT',()=>collect(args,makeXml(2,first+first.replace('value="37"','value="38"'))));
});
t('exact duplicate event collapses without losing provider count',()=>{
 const x=collect(args,makeXml(2,first+first));assert.equal(x.providerRowCount,2);assert.equal(x.rows.length,1);
});
t('mismatched previous identity fails rather than comparing other holdings',()=>err('PREVIOUS',()=>collect({...args,previous:[{...base.rows[0],isin:'KR7458730008'}]})));
const at=Date.parse('2026-08-18T09:30:00+09:00');
const inst={...args.instrument,name:'reviewed fixture'};
const old=base.rows[0];
const oldRow=[old.code,old.isin,inst.name,old.recordDate,old.payDate,old.perShare,'2026-08-17 09:30:00','SEIBRO'];
const other=['005930','KR7005930003','other fixture','2026-06-30','2026-07-03',123,'2026-08-17 09:30:00','SEIBRO'];
const makePrior=rows=>({scope:'SEIBRO_PER_SHARE_DISTRIBUTION_ONLY',capturedAt:at-86400000,rows,rowsSha:sha(bytes(canonical(rows)))});
const prior=makePrior([oldRow,other]);
const pre=(p=prior,c=base,i=inst)=>prepare(p,i,c,at,{
 decodeUtf8:utf,encodeUtf8:bytes,sha256Bytes:sha,fetch:()=>{throw Error('NO_NETWORK');}
});
t('prepare appends exact replay additions to old eight-column rows without modifying prior',()=>{
 const before=JSON.stringify(prior),x=pre();
 assert.equal(x.status,'PREPARED_NOT_STORED');assert.equal(x.addedCount,11);assert.equal(x.rows.length,13);
 assert.equal(JSON.stringify(x.rows.slice(0,2)),JSON.stringify(prior.rows));
 assert.equal(x.rowsSha,sha(bytes(canonical(x.rows))));assert.equal(JSON.stringify(prior),before);
 assert.equal(x.actualCashAvailable,false);assert.equal(x.ownerReviewed,undefined);
 const again=pre(makePrior(JSON.parse(JSON.stringify(x.rows))));
 assert.equal(again.status,'UNCHANGED');assert.equal(again.addedCount,0);
});
t('prepare derives missing and corrections from existing history, not claimed collector status',()=>{
 const changed=collect(args,edited);
 const full=pre();const out=pre(makePrior(JSON.parse(JSON.stringify(full.rows))),changed);
 assert.equal(out.status,'REVIEW_REQUIRED');assert.equal(out.addedCount,0);assert.equal(out.rows,undefined);
 const missing=pre(prior,collect(args,makeXml(0)));assert.equal(missing.status,'REVIEW_REQUIRED');
});
t('prepare refuses tampered raw digest, claimed row digest and baseline hash',()=>{
 assert.throws(()=>pre(prior,{...base,rawSha:sha(bytes('wrong'))}),/PREPARE_REPLAY/);
 assert.throws(()=>pre(prior,{...base,rowsSha:sha(bytes('wrong'))}),/PREPARE_REPLAY/);
 assert.throws(()=>pre({...prior,rowsSha:sha(bytes('wrong'))}),/PREPARE_BASELINE/);
});
t('prepare refuses conflicting historical identity, duplicate baseline and wrong capture date',()=>{
 assert.throws(()=>pre(makePrior([{...other,length:8}])),/PREPARE_ROW/);
 assert.throws(()=>pre(makePrior([oldRow,oldRow])),/PREPARE_ROW/);
 const conflict=oldRow.slice();conflict[1]='KR7458730008';
 assert.throws(()=>pre(makePrior([conflict])),/PREPARE_IDENTITY_CONFLICT/);
 assert.throws(()=>pre(prior,{...base,asOf:'2026-08-19'}),/PREPARE_IDENTITY/);
});
const batch=ctx._prepareConfirmedSeibroDividendBatch734_;
const inst2={...inst,code:'123456',isin:'KR7123456000',name:'second fixture'};
const args2={...args,instrument:inst2};
const xml2=xml.replaceAll(inst.isin,inst2.isin);
const candidate2=collect(args2,xml2);
const batchRun=(targets,candidates,p=prior)=>batch(p,targets,candidates,at,{
 decodeUtf8:utf,encodeUtf8:bytes,sha256Bytes:sha,fetch:()=>{throw Error('NO_NETWORK');}
});
t('batch requires all exact targets and never exposes partial rows',()=>{
 const x=batchRun([inst,inst2],[base]);
 assert.equal(x.status,'INCOMPLETE');assert.equal(x.addedCount,0);assert.equal(x.rows,undefined);
 assert.equal(JSON.stringify(x.missingTargets),JSON.stringify([inst2.code]));
 assert.throws(()=>batchRun([inst,inst],[base]),/BATCH_IDENTITY/);
 assert.throws(()=>batchRun([inst],[base,base]),/BATCH_CANDIDATE/);
 assert.throws(()=>batchRun([inst],[candidate2]),/BATCH_CANDIDATE/);
 assert.equal(batchRun([],[]).status,'NO_TARGETS');
});
t('batch merges all successful candidates once and is deterministic and idempotent',()=>{
 const before=JSON.stringify(prior),x=batchRun([inst,inst2],[base,candidate2]);
 assert.equal(x.status,'PREPARED_NOT_STORED');assert.equal(x.addedCount,23);assert.equal(x.rows.length,25);
 assert.equal(JSON.stringify(x.rows.slice(0,2)),JSON.stringify(prior.rows));
 assert.equal(JSON.stringify(prior),before);
 const y=batchRun([inst2,inst],[candidate2,base]);
 assert.equal(y.rowsSha,x.rowsSha);
 assert.equal(batchRun([inst,inst2],[base,candidate2],makePrior(JSON.parse(JSON.stringify(x.rows)))).status,'UNCHANGED');
});
t('one correction holds the whole batch, even when another target has additions',()=>{
 const corrected=collect(args,makeXml(0));
 const x=batchRun([inst,inst2],[corrected,candidate2]);
 assert.equal(x.status,'REVIEW_REQUIRED');assert.equal(x.rows,undefined);assert.equal(x.addedCount,0);
});
const ownerBatch=ctx._ownerCollectReviewedSeibroBatch734_;
const registered=[[inst.code,inst.name,'ETF','','KRW','KR'],[inst2.code,inst2.name,'ETF','','KRW','KR'],
 ['005930','other fixture','주식','','KRW','KR']];
const reviewedTargets=[inst,inst2].map(i=>({...i,identityEvidenceSha:sha(bytes(i.isin))}));
const plan={ownerReviewed:true,sourceEvidenceVerified:true,scope:'SEIBRO_REGISTERED_ETF_READ_ONLY',
 registeredMasterSha:sha(bytes(canonical(registered))),from:'2025-08-18',to:args.asOf,expiresAt:at+60000,targets:reviewedTargets};
const refFor=(epoch,kind,label)=>{const digest=sha(bytes(label));return {id:'fixture-'+digest.slice(0,16),sha:digest,name:'portfolio-owner-'+epoch+'-'+kind+'-'+digest+'.json'};};
const snapshot={source:{manifestSha:sha(bytes('source')),sourceGeneration:5},historyRef:refFor('fixture','dividend-history','history'),master:registered,
 prior:{...prior,ownerReviewed:true,sourceEvidenceVerified:true,sourceReceiptSha:sha(bytes('proof'))}};
function ownerRun(review=plan,initial=snapshot,final=initial,failSecond=false){
 let requests=0,reads=0;
 const ports={now:()=>at,decodeUtf8:utf,encodeUtf8:bytes,sha256Bytes:sha,fetch:req=>{
  requests++;if(failSecond&&requests===2)return {status:503,bytes:bytes('error')};
  return {status:200,bytes:bytes(req.payload.includes(inst2.isin)?xml2:xml)};
 }};
 return {run:()=>ownerBatch(review,()=>++reads===1?initial:final,ports),requests:()=>requests,reads:()=>reads};
}
t('owner read-only entry collects each exact registered ETF once, not stocks',()=>{
 const f=ownerRun(),x=f.run();
 assert.equal(f.requests(),2);assert.equal(f.reads(),2);assert.equal(x.status,'PREPARED_NOT_STORED');
 assert.equal(x.addedCount,23);assert.equal(x.storageWritten,false);assert.equal(x.candidates.length,2);
 assert.equal(x.actualCashAvailable,false);assert.equal(x.ownerReviewed,undefined);
});
t('owner entry rejects incomplete/unreviewed or stale master mapping before any provider request',()=>{
 for(const patch of [{targets:[reviewedTargets[0]]},{ownerReviewed:false},{expiresAt:at},
  {registeredMasterSha:sha(bytes('wrong'))},{targets:[{...reviewedTargets[0],name:'wrong'},reviewedTargets[1]]}]){
  const f=ownerRun({...plan,...patch});assert.throws(f.run,/OWNER_DIVIDEND_COLLECT_/);assert.equal(f.requests(),0);
 }
});
t('owner entry does not return candidates on source/history drift or partial provider failure',()=>{
 for(const final of [{...snapshot,source:{...snapshot.source,sourceGeneration:6}},
  {...snapshot,historyRef:{sha:sha(bytes('changed'))}}]){
  const f=ownerRun(plan,snapshot,final);assert.throws(f.run,/OWNER_DIVIDEND_COLLECT_DRIFT/);assert.equal(f.requests(),2);
 }
 const bad=ownerRun(plan,snapshot,snapshot,true);
 assert.throws(bad.run,/CONFIRMED_DIVIDEND_HTTP/);assert.equal(bad.requests(),2);
});
const monthly=ctx._ownerSeibroMonthlyReadPlan734_;
const due=Date.parse('2027-01-05T09:30:00+09:00');
const policy={scope:'SEIBRO_MONTHLY_READ_ONLY',ownerReviewed:true,sourceEvidenceVerified:true,readOnly:true,
 notBefore:due-86400000,expiresAt:due+6*86400000,lookbackDays:120,
 registeredMasterSha:plan.registeredMasterSha,targets:reviewedTargets};
t('monthly read plan derives KST dates and never extends reviewed permission',()=>{
 const result=monthly(policy,due);
 assert.equal(result.status,'READ_PLAN_ONLY');assert.equal(result.slot,'2027-01-05');
 assert.equal(result.plan.to,'2027-01-05');assert.equal(result.plan.from,'2026-09-07');
 assert.equal(result.plan.expiresAt,due+15*60000);
 assert.equal(result.plan.scope,'SEIBRO_REGISTERED_ETF_READ_ONLY');
 assert.equal(monthly({...policy,expiresAt:due+1000},due).plan.expiresAt,due+1000);
 assert.equal(monthly(policy,Date.parse('2027-01-10T09:30:00+09:00')).slot,'2027-01-10');
 assert.equal(monthly(policy,Date.parse('2027-01-04T15:00:00Z')).slot,'2027-01-05');
});
t('monthly read plan is not due on other dates and rejects invalid reviewed policy',()=>{
 assert.equal(monthly(policy,Date.parse('2027-01-04T14:59:59Z')).status,'NOT_DUE');
 for(const patch of [{readOnly:false},{ownerReviewed:false},{sourceEvidenceVerified:false},
  {expiresAt:due},{notBefore:due+1},{lookbackDays:367},{registeredMasterSha:'wrong'}]){
  assert.throws(()=>monthly({...policy,...patch},due),/OWNER_DIVIDEND_MONTHLY_POLICY/);
 }
});
t('monthly slot is claimed once; stale dates, expiry, and marker drift fail closed',()=>{
 const claim=ctx._ownerClaimSeibroMonthlySlot734_;
 let marker=null,now=due,ignoreWrite=false,writes=0;
 const io={now:()=>now,get:()=>marker,set:v=>{writes++;if(!ignoreWrite)marker=v;}};
 assert.equal(claim('2027-01-05',due+5000,io),true);
 assert.equal(claim('2027-01-05',due+5000,io),false);assert.equal(writes,1);
 now=Date.parse('2027-01-10T09:30:00+09:00');
 assert.throws(()=>claim('2027-01-05',now+5000,io),/OWNER_DIVIDEND_MONTHLY_SLOT/);
 assert.throws(()=>claim('2027-01-10',now,io),/OWNER_DIVIDEND_MONTHLY_SLOT/);
 marker='corrupt';
 assert.throws(()=>claim('2027-01-10',now+5000,io),/OWNER_DIVIDEND_MONTHLY_SLOT/);
 marker='2027-01-05';ignoreWrite=true;
 assert.throws(()=>claim('2027-01-10',now+5000,io),/OWNER_DIVIDEND_MONTHLY_SLOT/);
});
t('monthly evidence retains exact raw sources once, without authorizing history writes',()=>{
 const result=ownerRun().run(),files=new Map();
 const cfg={epoch:'fixture',projectId:'fixture-project',cloudAppId:'fixture-cloud',packageSha:sha(bytes('package')),maxObjectBytes:2000000};
 const bindingRef=refFor(cfg.epoch,'dividend-monthly-execution','binding'),policyRef=refFor(cfg.epoch,'dividend-monthly-policy','policy');
 const codec={encodeText:bytes,encodeRaw:b=>Buffer.from(b).toString('base64'),decodeRaw:s=>Buffer.from(s,'base64'),hashBytes:sha};
 let creates=0;
 const env={hash:s=>sha(bytes(s)),find:name=>files.has(name)?[{id:'fixture-id',name}]:[],
  create:(name,body)=>{creates++;files.set(name,body);return {id:'fixture-id',name};}};
 const read=(ref,kind)=>{assert.equal(kind,'dividend-monthly-source');const body=files.get(ref.name);
  assert.equal(env.hash(body),ref.sha);return JSON.parse(body);};
 const retain=(r=result,c=cfg)=>ctx._ownerRetainSeibroMonthlyEvidence734_(env,c,bindingRef,policyRef,r,codec,read);
 const x=retain(),stored=JSON.parse(files.get(x.evidenceRef.name));
 assert.equal(x.historyWritten,false);assert.equal(x.outcome,'PREPARED_NOT_STORED');
 assert.equal(stored.ownerReviewed,undefined);assert.equal(stored.sources.length,2);
 assert.equal(stored.dividendProvenanceVersion,1);
 assert.deepEqual(stored.executionBindingRef,bindingRef);assert.deepEqual(stored.policyRef,policyRef);
 assert.deepEqual(stored.previousHistoryRef,snapshot.historyRef);
 assert.equal(stored.sources[0].rawSha,sha(codec.decodeRaw(stored.sources[0].base64)));
 assert.equal(retain().evidenceRef.sha,x.evidenceRef.sha);assert.equal(creates,1);
 assert.throws(()=>retain({...result,candidates:result.candidates.slice(0,1)}),/OWNER_DIVIDEND_MONTHLY_EVIDENCE/);
 const bad={...result,candidates:[{...result.candidates[0],rawSha:sha(bytes('wrong'))},result.candidates[1]]};
 assert.throws(()=>retain(bad),/OWNER_DIVIDEND_MONTHLY_EVIDENCE/);
 assert.throws(()=>retain(result,{...cfg,maxObjectBytes:1000}),/OWNER_DIVIDEND_MONTHLY_EVIDENCE/);
 assert.equal(creates,1);
});
t('private monthly entry skips other days without opening GAS',()=>{
 const f=vm.createContext({Date:class extends Date{static now(){return Date.parse('2027-01-06T09:30:00+09:00');}}});
 vm.runInContext(src,f);
 assert.equal(f._ownerRunSeibroMonthlyReadGas734_().outcome,'NOT_DUE');
});

t('retained monthly evidence replays exact complete targets into an append candidate without network or writes',()=>{
 const cfg={epoch:'fixture',projectId:'fixture-project',cloudAppId:'fixture-cloud',packageSha:sha(bytes('package')),maxObjectBytes:2000000};
 const bindingRef=refFor(cfg.epoch,'dividend-monthly-execution','binding'),policyRef=refFor(cfg.epoch,'dividend-monthly-policy','policy');
 const pol={...cfg,...policy,kind:'dividend-monthly-policy'};
 const binding={...cfg,kind:'dividend-monthly-execution',scope:'SEIBRO_MONTHLY_SOURCE_ONLY',ownerReviewed:true,
  sourceRetentionApproved:true,legacyEtfExcluded:true,legacyEtfExclusionEvidenceSha:sha(bytes('excluded')),
  policyRef,dates:['2027-01-05'],notBefore:due-1000,expiresAt:due+60000};
 const dayPlan=monthly(pol,due).plan;
 const fixtureXml=isin=>makeXml(1,'<data><result><ISIN value="'+isin+'"/><RGT_STD_DT value="20270104"/><TH1_PAY_TERM_BEGIN_DT value="20270108"/><ESTM_STDPRC value="37"/></result></data>');
 const result=ownerBatch(dayPlan,()=>snapshot,{now:()=>due,decodeUtf8:utf,encodeUtf8:bytes,sha256Bytes:sha,
  fetch:req=>({status:200,bytes:bytes(fixtureXml(req.payload.includes(inst2.isin)?inst2.isin:inst.isin))})});
 const files=new Map(),codec={encodeText:bytes,encodeRaw:b=>Buffer.from(b).toString('base64'),decodeRaw:s=>Buffer.from(s,'base64'),hashBytes:sha};
 const env={hash:s=>sha(bytes(s)),find:name=>files.has(name)?[{id:'fixture-id',name}]:[],
  create:(name,body)=>{files.set(name,body);return {id:'fixture-id',name};}};
 const read=r=>JSON.parse(files.get(r.name));
 const retained=ctx._ownerRetainSeibroMonthlyEvidence734_(env,cfg,bindingRef,policyRef,result,codec,read),record=read(retained.evidenceRef);
 const ports={now:()=>due+86400000,decodeRaw:codec.decodeRaw,decodeUtf8:utf,encodeUtf8:bytes,sha256Bytes:sha};
 const run=(v=record,s=snapshot,b=binding)=>ctx._prepareRetainedSeibroMonthlyReview734_(cfg,bindingRef,b,policyRef,pol,retained.evidenceRef,v,()=>s,ports);
 const x=run();assert.equal(x.outcome,'PREPARED_NOT_STORED');assert.equal(x.rowsSha,result.rowsSha);
 assert.equal(x.addedCount,2);assert.equal(x.storageWritten,false);assert.equal(x.publicationAuthorized,false);
 assert.equal(JSON.stringify(x.monthlySourceRef),JSON.stringify(retained.evidenceRef));
 const historical={...record};for(const k of ['dividendProvenanceVersion','executionBindingRef','policyRef'])delete historical[k];
 assert.equal(run(historical).monthlySourceRef,undefined);
 assert.throws(()=>run({...record,sources:record.sources.slice(1)}),/MONTHLY_REPLAY_SCOPE/);
 assert.throws(()=>run({...record,sources:[{...record.sources[0],base64:Buffer.from('bad').toString('base64')},record.sources[1]]}),/MONTHLY_REPLAY_RAW_HASH/);
 assert.throws(()=>run(record,{...snapshot,historyRef:{sha:sha(bytes('drift'))}}),/MONTHLY_REPLAY_BASELINE/);
 assert.throws(()=>run(record,snapshot,{...binding,legacyEtfExcluded:false}),/MONTHLY_REPLAY_BINDING/);
 assert.throws(()=>run({...record,policyRef:{...policyRef,id:'different-fixture-id'}}),/MONTHLY_REPLAY_BINDING/);
 assert.equal(files.size,1);
});

t('scheduled monthly source requires exact existing clock, separately reviewed opt-in, valid window and no duplicate slot',()=>{
 let now=Date.parse('2027-01-05T10:30:00+09:00'),calls=0,clock=0,marker=null,pending=false;
 const handler='runPendingTradeSnapshotRebuild',event={triggerUid:'reviewed-clock'},cfg={epoch:'fixture',projectId:'fixture-project'};
 const bindingRef=refFor(cfg.epoch,'dividend-monthly-execution','scheduled'),policyRef=refFor(cfg.epoch,'dividend-monthly-policy','policy');
 let binding={scope:'SEIBRO_MONTHLY_SOURCE_ONLY',ownerReviewed:true,sourceRetentionApproved:true,legacyEtfExcluded:true,
  legacyEtfExclusionEvidenceSha:sha(bytes('legacy-excluded')),policyRef,dates:['2027-01-05'],notBefore:now-1000,expiresAt:now+60000};
 const env={now:()=>now,get:k=>k.endsWith('monthly_execution_ref')?JSON.stringify(bindingRef):k.endsWith('monthly_last_attempt')?marker:null};
 const f=vm.createContext({Date:class extends Date{static now(){return now;}},_ownerControlRecordGasEnv1680_:()=>env,
  _confirmedInstalledPorts_:()=>({cfg,ownerIo:{withVerifiedReadFence:fn=>fn(),readOwnerControl:()=>({ownerVerified:true,routeActive:true,newWritersOpen:true,legacyExcluded:true})},operatingIo:{}}),
  _ownerControlCandidateVerifier1680_:()=>({read:()=>binding}),_makeConfirmedInputAuthority_:()=>({inspect:()=>({pending})}),_confirmedInputGasPort_:()=>({}),
  _confirmExistingSnapshotTrigger_:(_cfg,e,h)=>{clock++;assert.equal(h,handler);if(e!==event)throw Error('BAD_CLOCK');}});
 vm.runInContext(src,f);
 f._ownerCollectReviewedSeibroBatchGas734_=(ref,monthly,budget)=>{calls++;assert.equal(ref.sha,policyRef.sha);assert.equal(monthly,true);assert.ok(budget.mayStart(120000));return {status:'NO_TARGETS'};};
 const run=(h=handler,e=event,b={mayStart:()=>true})=>f._ownerRunScheduledSeibroMonthlyGas734_(h,e,b);
 assert.equal(run('runDailyPortfolioClose1900'),null);
 assert.equal(run(handler,event,{mayStart:()=>false}).outcome,'DIVIDEND_BUDGET_DEFERRED');
 assert.equal(run().outcome,'DIVIDEND_SCHEDULE_NOT_APPROVED');assert.equal(calls,0);
 binding={...binding,scheduledScope:'EXISTING_HOURLY_SOURCE_ONLY_734',scheduledHandler:handler};
 assert.throws(()=>run(handler,{}),/BAD_CLOCK/);assert.equal(calls,0);
 pending=true;assert.throws(()=>run(),/MONTHLY_EXECUTION/);pending=false;
 marker='2027-01-05';assert.equal(run().outcome,'ALREADY_ATTEMPTED');assert.equal(calls,0);
 marker=null;assert.equal(run().outcome,'NO_TARGETS');assert.equal(calls,1);assert.equal(clock,3);
 now=Date.parse('2027-01-06T10:30:00+09:00');assert.equal(run(),null);assert.equal(calls,1);
});
t('scheduled batch defers before claiming a slot and never reports incomplete bytes as retained',()=>{
 let claims=0,requests=0;
 const ports={now:()=>at,decodeUtf8:utf,encodeUtf8:bytes,sha256Bytes:sha,
  claimSlot:()=>{claims++;return true;},fetch:req=>{requests++;return {status:200,bytes:bytes(req.payload.includes(inst2.isin)?xml2:xml)};},
  ensureBudget:()=>false};
 assert.equal(ownerBatch(plan,()=>snapshot,ports).status,'DIVIDEND_BUDGET_DEFERRED');assert.equal(claims,0);assert.equal(requests,0);
 ports.ensureBudget=()=>requests===0;
 assert.throws(()=>ownerBatch(plan,()=>snapshot,ports),/BUDGET_AFTER_CLAIM/);
 assert.equal(claims,1);assert.equal(requests,1);
});

console.log(passed+' isolated read-only SEIBro dividend checks passed');
