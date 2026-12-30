import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';
const hash=s=>createHash('sha256').update(s).digest('hex');
const cfg={epoch:'fixture-market-734',projectId:'fixture-project',cloudAppId:'fixture-app',packageSha:hash('package')};
const day='2026-12-30',previous='2026-12-29',now=Date.parse(day+'T20:00:00+09:00');
const root='confirmed_install_'+cfg.epoch+'_';
const files=['confirmed-input-manifest','confirmed-input-authority','confirmed-source-publication','confirmed-portable-backup'];
function setup(){
 const g=vm.createContext({});
 for(const f of [...files,'confirmed-c15-market-valuation734'])vm.runInContext(readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8'),g);
 const c=g._confirmedInputCanonical_,h=v=>hash(c(v));
 const bundle=(generation,krx)=>({generation,calculationVersion:'fixture',inputs:Object.fromEntries(['ledger','nav','fundUnits','closingPrices','fx','referenceData'].map(k=>{
  const data=k==='referenceData'?{codeRows:[]}:k==='closingPrices'?[[krx,'005930','KRW',100,'','NH_CLOSE']]:[];
  return [k,{revision:'r'+generation,schema:'fixture',origin:'fixture',asOf:krx,marketDates:{KRX:k==='closingPrices'?krx:null,US:k==='closingPrices'?krx:null,FX:k==='fx'?krx:null},confirmed:true,contentSha:h(data),data}];
 }))});
 const old=bundle(15,'2026-12-28'),live=bundle(16,previous),oldSource=g._confirmedInputManifest_(old,hash).source,source=g._confirmedInputManifest_(live,hash).source;
 const props=new Map(),env={now:()=>now,hash,get:k=>props.get(k)??null,projectId:()=>cfg.projectId,set(){assert.fail('read-only')}},controlSha=hash('control');
 const policy={rolling:true,ref:{sha:hash('policy')},body:{ownerApproved:true,scope:'JOINT_ROLLING_EXACT_SCHEDULED_734',sameDayMarketScope:'EXACT_SAME_DAY_DOMESTIC_MARKET_734',unstartedRetryScope:'EXACT_REVIEWED_UNSTARTED_TARGET_ONLY',notBefore:now-1000,expiresAt:now+1000,draft:{targets:[{date:day,suppliers:Object.fromEntries(['NH_REGULAR_CLOSE','HANWHA_2045_CRPE','KB_VALUE_ST','KMB_MAR_2026'].map(k=>[k,{firstObservationDate:day,lastObservationDate:day}]))}]}}};
 return {g,c,h,old,live,oldSource,source,props,env,controlSha,policy};
}
function object(f){
 const text=f.c({kind:'input',epoch:cfg.epoch,seq:15,value:f.old}),sha=hash(text);
 const ref={id:'fixture-old-object-15',seq:15,sha,name:'portfolio-confirmed-'+cfg.epoch+'-input-15-'+sha+'.json'};
 let lookups=0,reads=0;
 const port={hash,findInputGeneration(seq){assert.equal(seq,15);lookups++;return [ref]},readObject(r){reads++;return {name:r.name,text}}};
 return {ref,text,port,counts:()=>[lookups,reads]};
}
test('exact predecessor generation uses actual manifest, one bounded read, no write',()=>{
 const f=setup(),o=object(f);
 const v=f.g._readC15RetainedSourceGeneration734_(o.port,cfg,f.oldSource,f.source);
 assert.equal(v.inputSha,o.ref.sha);assert.equal(f.c(v.bundle),f.c(f.old));assert.deepEqual(o.counts(),[1,1]);
});
test('generation refuses missing, duplicate, changed, wrong source or excessive scope',()=>{
 for(const scenario of ['missing','duplicate','bad-hash','source','generation','many']){
  const f=setup(),o=object(f);
  if(scenario==='missing')o.port.findInputGeneration=()=>[];
  if(scenario==='duplicate')o.port.findInputGeneration=()=>[o.ref,{...o.ref,id:'fixture-old-object-duplicate'}];
  if(scenario==='bad-hash')o.port.readObject=()=>({name:o.ref.name,text:'{}'});
  if(scenario==='source')f.oldSource.manifestSha=hash('wrong');
  if(scenario==='generation')f.source.sourceGeneration=17;
  if(scenario==='many')o.port.findInputGeneration=()=>Array(11).fill(o.ref);
  assert.equal(f.g._readC15RetainedSourceGeneration734_(o.port,cfg,f.oldSource,f.source),null,scenario);
 }
});
function close(){
 const f=setup(),{g,c,h,old,live,oldSource,source,props,env}=f,job={kind:'CLOSE',runDayStatus:'OPEN',handler:'runDailyPortfolioClose1900',targetDate:day,runDate:day};
 const planRef={sha:hash('plan')},receiptRef={sha:hash('receipt')},replayRef={sha:hash('replay')},jobSha=hash('job'),rows=[[day,'005930','KRW',120,'','NH_CLOSE']],rawSha=hash('RAW');
 const leg={kind:'closingPrices',ref:{sha:hash('extract')},receiptRef,replayRef,planRef,jobSha,rows,rowsSha:h(rows),rawSha,unchanged:false};
 const x={kind:'closingPrices',sourceDate:day,rows,rowsSha:leg.rowsSha,rawSha};
 const record={source:oldSource,planSha:planRef.sha,jobSha,observedAt:now-100};
 const replay={source:oldSource,receiptSha:receiptRef.sha,jobSha,extracts:[x]};
 replay.reviewSha=h({source:replay.source,receiptSha:replay.receiptSha,extracts:replay.extracts});
 let replays=0,stable=true;
 const previousProof={date:previous,nextSource:source,expectedSource:oldSource,publicationSha:hash('pub'),rowsSha:hash('snapshot')};
 const archive={date:day,expectedSource:source,expiresAt:now+1000,planRef};
 const io={openPreviousClose:()=>({previous:previousProof,original:{bundle:old,inputSha:hash('input')},stable:()=>stable}),rawIo:{}};
 props.set(root+'market_source_'+jobSha,c(receiptRef));props.set(root+'market_replay_'+jobSha,c(replayRef));
 Object.assign(g,{_readJointScheduledDomesticCoverage734_:(_e,_c,b,d,inc,a)=>{assert.equal(b.generation,15);assert.equal(a.expectedSource.sourceGeneration,15);return {missing:[],refs:[leg],source:oldSource}},
  _readJointCashRecord734_:(_e,_c,r,kind)=>kind==='market-source-plan'?{jobs:[job]}:kind==='market-source-result'?record:replay,
  _independentDomesticCloseCodes734_:()=>['005930'],_archivedMarketObservationInPlan734_:()=>true,
  _replayScheduledMarketResultAgainstAnchor734_:(p,r,j,raw,rolling,o)=>{assert.equal(p.generation,16);assert.equal(o.generation,15);assert.equal(r.receiptSha,receiptRef.sha);replays++;return {extracts:[x]}}});
 return {...f,leg,x,record,replay,archive,io,previousProof,run:()=>g._readC15RetainedPredecessorClose734_(env,cfg,live,day,archive,io),count:()=>replays,drift:()=>{stable=false}};
}
test('old receipt and current archive are independent; verified original RAW replay uses current anchor',()=>{
 const f=close(),v=f.run();assert.equal(v.sourceRebinding.mode,'EXACT_VERIFIED_PREDECESSOR_CLOSE_REPLAY_734');
 assert.equal(v.sourceRebinding.currentSource.sourceGeneration,16);assert.equal(v.sourceRebinding.oldSource.sourceGeneration,15);
 assert.equal(f.c(v.rows),f.c(f.leg.rows));assert.equal(f.count(),1);
});
test('predecessor close never silently accepts wrong lineage, plan, changed raw, scope or pointer',()=>{
 for(const change of [
  f=>f.previousProof.date='2026-12-28',f=>f.archive.expectedSource=f.oldSource,f=>f.record.planSha=hash('foreign'),f=>f.replay.reviewSha=hash('bad'),
  f=>f.x.rawSha=hash('changed'),f=>f.props.delete(root+'market_replay_'+f.leg.jobSha),f=>f.drift(),
  f=>f.g._independentDomesticCloseCodes734_=b=>[b.generation===15?'005930':'000660']]){
  const f=close();change(f);assert.equal(f.run(),null);
 }
});
test('same day demands exact affirmative policy and all four supplier windows',()=>{
 const f=setup();assert.equal(f.g._c15SameDayMarketPolicy734_(f.policy,day),true);
 assert.equal(f.g._c15SameDayMarketPolicy734_(f.policy,previous),false);
 for(const change of [p=>delete p.body.sameDayMarketScope,p=>p.body.ownerApproved=false,p=>p.body.unstartedRetryScope='OTHER',p=>p.body.draft.targets[0].suppliers.KB_VALUE_ST.firstObservationDate='2026-12-31']){
  const q=setup();change(q.policy);assert.equal(q.g._c15SameDayMarketPolicy734_(q.policy,day),false);
 }
});
function anchor(archiveDate=previous){
 const f=setup(),{g,c,h,live,source,props,env,controlSha,policy}=f;
 const components=Object.fromEntries(['ledger','fundUnits','referenceData'].map(k=>[k,{sha:live.inputs[k].contentSha,asOf:live.inputs[k].asOf}]));
 const arch={date:archiveDate,source,archiveRef:{sha:hash('archive')},inputObjectSha:hash('input'),capturedAt:Date.parse(archiveDate+'T18:00:00+09:00')};
 const seal={...cfg,date:archiveDate,source,state:archiveDate===day?'TRACKING':'MIDNIGHT_VERIFIED',archiveSha:arch.archiveRef.sha,inputObjectSha:arch.inputObjectSha,startedAt:arch.capturedAt,lastControlSha:controlSha,lastAt:now-1000,observedThrough:Date.parse(day+'T00:01:00+09:00'),coveredThrough:now+1000,witnessSha:hash('witness')};
 let checks=0;g._confirmedNoUsCoverageRequired_=()=>true;
 g._verifyJointCloseoutArchive734_=(_cfg,v,_b,_h,p,d,scheduled)=>{assert.equal(d,archiveDate);assert.equal(scheduled,true);assert.equal(v.expectedSource.sourceGeneration,16);checks++;return {archiveSha:arch.archiveRef.sha,source,components}};
 const key=root+'joint_auto_closeout_'+archiveDate,save=()=>{props.set(key,c(arch));props.set(key+'_continuity',c(seal))};save();
 return {...f,arch,seal,components,save,key,checks:()=>checks,run:()=>g._readC15MarketPointAnchor734_(env,cfg,live,day,{}, {policy,controlSha,stable:()=>true})};
}
test('market point reuses prior independently verified source archive without inventing midnight',()=>{
 const f=anchor(),v=f.run();assert.equal(v.basis.archiveDate,previous);assert.equal(v.basis.date,day);assert.equal(v.basis.mode,'EXACT_MARKET_VALUATION_POINT_IN_TIME_734');assert.equal(v.basis.coveredThrough,undefined);assert.equal(f.checks(),1);
});
test('current independent archive works only with live TRACKING control',()=>{
 const f=anchor(day);assert.equal(f.run().basis.archiveDate,day);
 f.seal.lastControlSha=hash('other');f.save();assert.equal(f.run(),null);
});
test('US requirement, missing backup, bad source, stale seal and policy each hold same-day',()=>{
 for(const change of [f=>f.g._confirmedNoUsCoverageRequired_=()=>false,f=>f.props.delete(f.key),f=>{f.arch.source=f.oldSource;f.save()},f=>{f.seal.observedThrough=0;f.save()},f=>{delete f.policy.body.sameDayMarketScope}]){
  const f=anchor();change(f);assert.equal(f.run(),null);
 }
});
test('scheduler permits only exact approved today and never skips older obligation',()=>{
 const f=setup(),{g,env,policy,props}=f;
 Object.assign(g,{_jointRollingAdmittedPolicies734_:()=>[policy],_jointYearEndPolicy734_:()=>policy,_jointRollingTargetPlans734_:()=>({closingPrices:{sha:hash('plan')}})});
 assert.equal(g._selectJointRollingDueDate734_(env,cfg,day),null);
 assert.equal(g._selectJointRollingDueDate734_(env,cfg,day,true,null,day).date,day);
 const earlier=structuredClone(policy.body.draft.targets[0]);earlier.date=previous;
 for(const s of Object.values(earlier.suppliers))s.firstObservationDate=previous;
 policy.body.draft.targets.unshift(earlier);
 assert.equal(g._selectJointRollingDueDate734_(env,cfg,day,true,null,day).date,previous);
 props.set(root+'joint_market734_'+previous,JSON.stringify({state:'VERIFIED_READBACK'}));
 assert.equal(g._selectJointRollingDueDate734_(env,cfg,day,true,null,day).date,day);
});
test('actual candidate entry still holds today without explicit scope and missing raw with scope',()=>{
 const f=setup(),{g,env,source,controlSha,live}=f;
 const io={inspect:()=>({source,pending:false,singleWriter:true,controlSha,snapshotDates:[previous],priorAttempt:'NOT_STARTED'}),calculate(){assert.fail('no valuation without evidence')},verifyCloseoutContinuity(){assert.fail('no evidence')}};
 let reads=0;
 const domestic=()=>{reads++;return{date:day,source,refs:[],missing:[{kind:'closingPrices',reason:'RAW_MISSING'}]}};
 const artifacts=()=>({date:day,source,components:{},missing:[]});
 let v=g._prepareJointScheduledCashCandidate734_(env,cfg,live,day,{},io,domestic,artifacts);assert.equal(v.missing[0].reason,'TARGET_DAY_NOT_ENDED');assert.equal(reads,0);
 g._confirmedNoUsCoverageRequired_=()=>true;io.sameDayMarketScope='EXACT_SAME_DAY_DOMESTIC_MARKET_734';
 v=g._prepareJointScheduledCashCandidate734_(env,cfg,live,day,{},io,domestic,artifacts);assert.equal(v.missing[0].reason,'RAW_MISSING');assert.equal(reads,1);
});
test('restore checks bound market-point evidence and rejects digest or source tampering',()=>{
 const f=anchor(),{g,c,h,source,controlSha}=f,basis=f.run().basis;
 const p={mode:basis.mode,verified:true,date:day,archiveSha:basis.archiveRef.sha,source,controlSha,proofSha:g._c15MarketPointProofSha734_(basis,hash)};
 const policyRef={sha:basis.policySha};g._confirmedPortableEvidenceKind734_=()=> 'joint-year-end-policy-734';
 const v={kind:'joint-cash-evidence-734',rollingPolicy:true,draftSha:hash('draft'),policyRef,date:day,source,controlSha,continuity:p,closeoutArchive:basis,proofs:{}};
 for(const k of ['ledger','fundUnits','referenceData'])v.proofs[k]={kind:k,date:day,status:'UNCHANGED_VERIFIED',refs:[basis.archiveRef],proofSha:h({kind:k,date:day,source,refs:[basis.archiveRef],continuitySha:p.proofSha})};
 assert.equal(g._verifyJointCashBackupCloseout734_(cfg,v,{},hash).marketPointOnly,true);
 v.closeoutArchive.inputObjectSha=hash('tampered');assert.throws(()=>g._verifyJointCashBackupCloseout734_(cfg,v,{},hash),/MARKET_POINT_BINDING/);
});
test('37 exact domestic RAW bodies are re-parsed against the new prior close without provider calls',()=>{
 const f=setup(),{g,c,h,old,live,props,env}=f;
 const codes=Array.from({length:37},(_,i)=>String(100000+i));
 const master=codes.map(code=>[code,'fixture-'+code,'주식','','KRW','KR']);
 for(const b of [old,live]){
  const d=b.inputs.closingPrices.marketDates.KRX;
  b.inputs.referenceData.data={codeRows:master};b.inputs.referenceData.contentSha=h(b.inputs.referenceData.data);
  b.inputs.closingPrices.data=codes.map(code=>[d,code,'fixture-'+code,d===previous?110:100,'','NH_CLOSE']);
  b.inputs.closingPrices.contentSha=h(b.inputs.closingPrices.data);
 }
 assert.equal(g._confirmedNoUsCoverageRequired_(live.inputs),true);
 const oldSource=g._confirmedInputManifest_(old,hash).source,source=g._confirmedInputManifest_(live,hash).source;
 const session={date:day,market:'KRX',status:'OPEN',verified:true,evidenceSha:hash('session')};
 const job={kind:'CLOSE',handler:'runDailyPortfolioClose1900',runDate:day,runDayStatus:'OPEN',targetDate:day,calendarEvidenceSha:hash('calendar'),session,nhContractSha:hash('NH'),nhUnadjustedReviewed:true};
 const spec={kind:'CLOSE',date:day,codes,sessionSha:session.evidenceSha,nhContractSha:job.nhContractSha};
 const planRef={sha:hash('plan')},receiptRef={sha:hash('receipt')},replayRef={sha:hash('replay')};
 const raw=new Map(codes.map(code=>[code,JSON.stringify({Output_0:[{bsop_date:'20261228',iem_cd:code,stck_clpr:'100'},{bsop_date:'20261229',iem_cd:code,stck_clpr:'110'},{bsop_date:'20261230',iem_cd:code,stck_clpr:'120'}]})]));
 const rows=codes.map(code=>({date:day,code,price:120,priceType:'REGULAR_CLOSE',unadjustedVerified:true,source:'NH_REGULAR_CLOSE'}));
 const retained=codes.map(code=>({provider:'NH_REGULAR_CLOSE',scope:code,date:day,rawSha:hash(raw.get(code)),ref:code}));
 const record={scope:'SOURCE_COLLECTION_ONLY',source:oldSource,receiptSha:receiptRef.sha,planSha:planRef.sha,job:spec,jobSha:h(spec),observedAt:now,outcome:'SOURCE_ONLY',confirmed:false,sourceEvidenceVerified:false,
  result:{outcome:'SOURCE_ONLY',sourceDate:day,sessionEvidenceSha:session.evidenceSha,blockedStatus:null,rows,missing:[],rowsSha:h(rows),retained,confirmed:false,sourceEvidenceVerified:false}};
 let reads=0;
 const rawIo={hash,hashBytes:hash,readPrivateRaw:r=>{reads++;return raw.get(r)},decodeRaw:x=>x,post(){assert.fail('external source called')}};
 const original=g._replayScheduledMarketResultAgainstAnchor734_(old,record,job,rawIo,true,old),x=original.extracts[0];
 const replay={source:oldSource,receiptSha:receiptRef.sha,jobSha:record.jobSha,extracts:original.extracts};replay.reviewSha=h({source:oldSource,receiptSha:receiptRef.sha,extracts:replay.extracts});
 const leg={kind:'closingPrices',ref:{sha:hash('extract')},receiptRef,replayRef,planRef,jobSha:record.jobSha,rows:x.rows,rowsSha:x.rowsSha,rawSha:x.rawSha,unchanged:false};
 Object.assign(g,{_readJointScheduledDomesticCoverage734_:()=>({missing:[],refs:[leg],source:oldSource}),
  _readJointCashRecord734_:(_e,_c,_r,kind)=>kind==='market-source-plan'?{jobs:[job]}:kind==='market-source-result'?record:replay,
  _archivedMarketObservationInPlan734_:()=>true});
 props.set(root+'market_source_'+record.jobSha,c(receiptRef));props.set(root+'market_replay_'+record.jobSha,c(replayRef));
 const archive={date:day,expectedSource:source,expiresAt:now+1000,planRef},io={rawIo,openPreviousClose:()=>({previous:{date:previous,nextSource:source,expectedSource:oldSource,publicationSha:hash('pub'),rowsSha:hash('snapshot')},original:{bundle:old,inputSha:hash('input')},stable:()=>true})};
 reads=0;const out=g._readC15RetainedPredecessorClose734_(env,cfg,live,day,archive,io);
 assert.equal(out.rows.length,37);assert.equal(reads,37);assert.equal(c(out.rows),c(x.rows));
 const changed=structuredClone(live);changed.inputs.closingPrices.data[0][3]=999;changed.inputs.closingPrices.contentSha=h(changed.inputs.closingPrices.data);
 assert.throws(()=>g._replayScheduledMarketResultAgainstAnchor734_(changed,record,job,rawIo,true,old),/ANCHOR/);
});
test('market point immutable identity survives lease renewal while changed archive does not',()=>{
 const f=anchor(),b=f.run().basis,original=f.g._c15MarketPointProofSha734_(b,hash);
 assert.equal(f.g._c15MarketPointProofSha734_({...b,controlSha:hash('renewed'),sealSha:hash('latest seal')},hash),original);
 assert.notEqual(f.g._c15MarketPointProofSha734_({...b,inputObjectSha:hash('changed')},hash),original);
});
test('pending same-day journal is resumed only by exact dispatcher; historical still has priority',()=>{
 const f=setup(),{g,env,props}=f;
 env.listJointJournalDates=()=>[previous,day];
 props.set(root+'joint_market734_'+previous,JSON.stringify({state:'STARTED'}));
 props.set(root+'joint_market734_'+day,JSON.stringify({state:'STARTED'}));
 assert.equal(JSON.stringify(g._jointOutstandingCashDates734_(env,cfg,day)),JSON.stringify([previous]));
 assert.equal(JSON.stringify(g._jointOutstandingCashDates734_(env,cfg,day,null,day)),JSON.stringify([previous,day]));
});
test('approved domestic market point builds next immutable six-component bundle before midnight',()=>{
 const f=anchor(),{g,env,c,h,policy,controlSha,live,source}=f;
 const layout=vm.runInContext('CONFIRMED_SOURCE_LAYOUT_',g);
 for(const k of Object.keys(live.inputs))live.inputs[k].schema=layout[k].schema;
 const current=g._confirmedInputManifest_(live,hash).source;
 const keys=['ledger','fundUnits','referenceData'],components=Object.fromEntries(keys.map(k=>[k,{sha:live.inputs[k].contentSha,asOf:live.inputs[k].asOf}]));
 const basis={mode:'EXACT_MARKET_VALUATION_POINT_IN_TIME_734',date:day,archiveDate:previous,archiveRef:{sha:hash('archive')},inputObjectSha:hash('input'),source:current,controlSha,policySha:policy.ref.sha,sealSha:hash('seal'),components};
 const cont={mode:basis.mode,date:day,archiveSha:basis.archiveRef.sha,source:current,controlSha,verified:true,proofSha:g._c15MarketPointProofSha734_(basis,hash)};
 const rows={closingPrices:[[day,'005930','stock',120,'','NH_CLOSE']],F00001:[[day,'F00001','Fund',1000,day,1,1,'','HANWHA_2045_CRPE']],F00002:[[day,'F00002','Fund',1000,day,1,1,'','KB_VALUE_ST']]};
 const domestic=()=>({date:day,source:current,missing:[],refs:Object.entries(rows).map(([kind,r])=>({kind,rows:r,rowsSha:h(r),ref:{sha:hash(kind)},rawSha:hash(kind+'raw'),calendarSha:hash(kind+'calendar'),sessionSha:kind==='closingPrices'?hash('session'):null,observedAt:now,planRef:{sha:hash('plan')}}))});
 const fxData=[[day,'USD',1400,'fixture','MAR']],fx={data:fxData,proof:{data:fxData,retainedFxRef:{sha:hash('fx')},evidence:{origin:live.inputs.fx.origin,marketDates:{FX:day}}},status:'CHANGED_VERIFIED',observation:{rawSha:hash('fx')}};
 const artifacts=()=>({date:day,source:current,missing:[],continuity:basis,components:{fx,...Object.fromEntries(keys.map(k=>[k,{status:'UNCHANGED_VERIFIED',data:live.inputs[k].data,contentSha:components[k].sha}]))}});
 let calc=0;
 const io={sameDayMarketScope:'EXACT_SAME_DAY_DOMESTIC_MARKET_734',inspect:()=>({source:current,pending:false,singleWriter:true,controlSha,snapshotDates:[previous],priorAttempt:'NOT_STARTED'}),
  calculate(args){calc++;assert.equal(args.date,day);assert.equal(args.manifest.generation,17);return {confirmed:true,rows:[[day,'synthetic-calculation']]};},verifyCloseoutContinuity:()=>cont};
 const v=g._prepareJointScheduledCashCandidate734_(env,cfg,live,day,{},io,domestic,artifacts);
 assert.equal(v.outcome,'JOINT_SCHEDULED_CANDIDATE_NOT_APPROVED');assert.equal(v.nextSource.sourceGeneration,17);assert.equal(v.publicationAuthorized,false);assert.equal(Object.keys(v.proofs).length,6);assert.equal(calc,1);
});
test('after-midnight retry uses exact stored archive anchor, never an unapproved past market point',()=>{
 const f=anchor(),b=f.run().basis,future=Date.parse('2026-12-31T00:05:00+09:00'),env={...f.env,now:()=>future};
 assert.equal(f.g._readC15MarketPointAnchor734_(env,cfg,f.live,day,{}, {policy:f.policy,controlSha:f.controlSha,stable:()=>true}),null);
 const v=f.g._readC15MarketPointAnchor734_(env,cfg,f.live,day,{}, {policy:f.policy,controlSha:hash('renewed'),stable:()=>true},null,b);
 assert.equal(v.basis.archiveDate,previous);assert.equal(f.g._c15MarketPointProofSha734_(v.basis,hash),f.g._c15MarketPointProofSha734_(b,hash));
 const changed={...b,inputObjectSha:hash('changed')};
 assert.equal(f.g._readC15MarketPointAnchor734_(env,cfg,f.live,day,{}, {policy:f.policy,controlSha:f.controlSha,stable:()=>true},null,changed),null);
});
test('selection manifest matches every changed declaration and no untouched historic function',()=>{
 const g=vm.createContext({});
 for(const f of files)vm.runInContext(readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8'),g);
 const before=Object.fromEntries(Object.entries(g).filter(([,v])=>typeof v==='function').map(([k,v])=>[k,hash(String(v))]));
 vm.runInContext(readFileSync(new URL('./confirmed-c15-market-valuation734.gs.txt',import.meta.url),'utf8'),g);
 const after=Object.fromEntries(Object.entries(g).filter(([,v])=>typeof v==='function').map(([k,v])=>[k,hash(String(v))]));
 const m=JSON.parse(readFileSync(new URL('./confirmed-c15-market-valuation734.json',import.meta.url),'utf8'));
 assert.equal(m.installed,false);
 for(const d of m.declarations){assert.equal(d.before,before[d.name]||null);assert.equal(d.after,after[d.name]);assert.notEqual(d.before,d.after);}
 assert.deepEqual(Object.keys(after).filter(n=>before[n]!==after[n]).sort(),m.declarations.map(r=>r.name).sort());
});
