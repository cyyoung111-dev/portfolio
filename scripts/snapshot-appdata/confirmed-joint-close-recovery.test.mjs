import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';
const ctx=vm.createContext({});
const hash=s=>createHash('sha256').update(s).digest('hex');
for(const n of ['confirmed-input-manifest','confirmed-owner-kmb-collector','confirmed-owner-fx-publication734','confirmed-source-publication','confirmed-portable-backup']){
 vm.runInContext(readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8'),ctx);
}
const kinds=['ledger','nav','fundUnits','closingPrices','fx','referenceData'];
const cfg={epoch:'fixture-historical-734',projectId:'fixture',cloudAppId:'fixture',packageSha:hash('package')};
const day='2026-12-14',now=Date.parse('2026-12-15T08:10:00Z'),source={sourceGeneration:2,manifestSha:hash('prior')};
const next={sourceGeneration:3,manifestSha:hash('next')};
const ref=(kind,h)=>({id:'fixture-id-'+kind,name:'portfolio-owner-'+cfg.epoch+'-'+kind+'-'+h+'.json',sha:h});
function fx(){
 // The REPLAY tests stub byte decoding, not the existing period/overlap planner.
 // The live path uses the real XLS decoder and always hashes original bytes.
 const rows=[['일자','매매기준율'],['2026/12/11',1451],['2026/12/14',1452]];
 ctx._decodeKmbXls734_=()=>rows;
 const bytes=Buffer.from('synthetic XLS fixture'),aRef=ref('joint-fx-application-734',hash('approval')),rawRef=ref('kmb-fx-source',hash('rawref'));
 const raw={scope:'KMB_MAR_SOURCE_ONLY',sourceMode:'KMB_PERIOD_MAR_2026',provider:'KMB_MAR_2026',target:day,first:'2026-12-11',
  sourceUrl:'https://www.kmbco.com/kor/rate/exchange_rate_excel.do?dType=USD&sDate=2026-12-11&eDate='+day,httpStatus:200,
  observedAt:'2026-12-15T06:00:00.000Z',rawSha:hash(bytes),calendarEvidenceSha:hash('calendar'),expectedSource:source,
  closed:[],responseBytes:bytes.length,base64:bytes.toString('base64')};
 const v={historicalFxApplicationRef:aRef,retainedFxRef:rawRef,targetDate:day,status:'CHANGED_VERIFIED',
  evidence:{origin:'KMB_MAR_2026',marketDates:{FX:day}},expectedSource:source,controlSha:hash('control'),independentEvidenceSha:aRef.sha};
 const ap={ownerReviewed:true,scope:'HISTORICAL_KMB_EXACT_DATE_734',sourceDate:day,effectiveDate:day,
  observedAt:raw.observedAt,rawSha:raw.rawSha,rawRef,expectedSource:source,controlSha:v.controlSha,
  closeoutEvidenceSha:hash('independent closeout'),calendarEvidenceSha:raw.calendarEvidenceSha,calendarStatus:'OPEN',expiresAt:now+1000};
 const prior={data:[['2026-12-11','USD',1451,'KMB','MAR_2026']]};
 v.data=prior.data.concat([[day,'USD',1452,'KMB','MAR_2026']]);
 const env={now:()=>now,get:k=>k.endsWith(rawRef.sha)?JSON.stringify(rawRef):null};
 const verify=()=>ctx._verifyJointHistoricalKmb734_(env,cfg,v,prior,(r,k)=>k==='kmb-fx-source'?raw:ap,
  {decodeRaw:b=>Buffer.from(b,'base64'),hashBytes:hash});
 return {verify,raw,ap,v,prior,env,rows,rawRef};
}
test('historical KMB pins period bytes and preserves actual later observation',()=>assert.equal(fx().verify(),true));
test('same-day, future observation and replaced bytes are rejected',()=>{
 for(const observedAt of ['2026-12-14T06:00:00.000Z','2026-12-15T09:00:00.000Z']){
  const f=fx();f.raw.observedAt=f.ap.observedAt=observedAt;assert.throws(f.verify,/OBSERVATION/);
 }
 const f=fx();f.raw.base64=Buffer.from('bad original').toString('base64');assert.throws(f.verify,/RAW_HASH/);
});
test('not authorized for different effective date, calendar, control or stored data',()=>{
 for(const mutate of [f=>f.ap.effectiveDate='2026-12-15',f=>f.ap.calendarStatus='CLOSED',f=>f.ap.controlSha=hash('other'),f=>f.ap.expiresAt=now]){
  const f=fx();mutate(f);assert.throws(f.verify,/APPROVAL/);
 }
 const f=fx();f.data=f.v.data.at(-1);f.data[2]++;assert.throws(f.verify,/CURRENT_BASELINE/);
 const g=fx();g.prior.data[0][2]++;assert.throws(g.verify,/CURRENT_BASELINE/);
});
function close(){
 const review={...cfg,kind:'publication-review',ownerReviewed:true,sourceEvidenceVerified:true,jointMarketReview734:{
  scope:'EXACT_JOINT_MARKET_DAY734',date:day,controlSha:hash('control'),reviewSha:hash('r'),impactSha:hash('impact'),
  refs:kinds.map(kind=>({kind}))},targets:[{route:'DEVICE',date:day,confirmed:true,reviewSha:hash('r'),source:next}]};
 const raw=JSON.stringify(review),r=ref('publication-review',hash(raw));
 const policy={policySha:hash('policy'),followupPlanSha:hash('plan')};
 const journal={state:'PERSISTED',targetDate:day,...policy,source:next,reviewRef:r,impactDates:[day]};
 const impact={source:next,sourceReviewSha:r.sha,dates:[day]};
 const env={hash,readAppData:()=>({name:r.name,text:raw})};
 return {verify:()=>ctx._dec18JointCloseProof734_(env,cfg,policy,journal,impact),journal,impact,env};
}
test('only independent actual impact for exact joint close can support the transition',()=>{
 const q=close();assert.equal(q.verify().sourceReviewSha,q.impact.sourceReviewSha);
 for(const change of [f=>f.journal.state='STARTED',f=>f.impact.dates=[],f=>f.journal.policySha=hash('other'),
  f=>f.impact.sourceReviewSha=hash('other'),f=>f.impact.source=source,f=>f.env.readAppData=()=>({text:'{}'})]){
  const f=close();change(f);assert.equal(f.verify(),null);
 }
});
test('historical approval backup requires original retained RAW reference',()=>{
 const f=fx();const a={ownerReviewed:true,scope:'HISTORICAL_KMB_EXACT_DATE_734',rawRef:f.rawRef};
 assert.equal(ctx._confirmedBackupApprovalEdges734_(cfg,'joint-fx-application-734',a)[0].sha,f.rawRef.sha);
 assert.throws(()=>ctx._confirmedBackupApprovalEdges734_(cfg,'joint-fx-application-734',{...a,rawRef:null}),/APPROVAL_GRAPH|EVIDENCE_REFERENCE/);
});

test('historical NAV replays the two exact classes and never treats tax NAV as standard NAV',()=>{
 const prior={inputs:{nav:{data:[],origin:'approved-nav'},fundUnits:{data:[['F00001','A','HANWHA_2045_CRPE',day,1000],['F00002','B','KB_VALUE_ST',day,1000]]},
  referenceData:{data:{codeRows:[['F00001','A'],['F00002','B']]}}}};
 // The existing normalization contract is independently tested; use a
 // synthetic manifest here, preserving its real row/units calculation.
 ctx._confirmedInputManifest_=()=>({source});
 const display={rows:[
  {isin:'K55213C50702',kofiaCode:'C5070',date:day,standardNav:1234,taxNav:500,observedAt:'2026-12-15T06:00:00Z'},
  {isin:'KR5223AQ0185',kofiaCode:'AQ018',date:day,standardNav:1400,taxNav:600,observedAt:'2026-12-15T06:00:00Z'}]};
 const sr=ref('joint-nav-display-734',hash('display')), ar=ref('joint-nav-application-734',hash('nav approval')),controlSha=hash('control');
 const raw={scope:'KOFIA_OFFICIAL_DISPLAY_ONLY_734',targetDate:day,display,displaySha:hash(ctx._confirmedInputCanonical_(display)),expectedSource:source};
 const ap={ownerReviewed:true,scope:'HISTORICAL_KOFIA_NAV_EXACT_DATE_734',targetDate:day,effectiveDate:day,controlSha,expectedSource:source,
  expiresAt:now+1000,closeoutEvidenceSha:hash('closeout'),displaySha:raw.displaySha,displayRef:sr};
 const data=[[day,'F00001','A',1234,day,1000,1234,'','HANWHA_2045_CRPE'],[day,'F00002','B',1400,day,1000,1400,'','KB_VALUE_ST']];
 const v={targetDate:day,status:'CHANGED_VERIFIED',historicalNavApprovalRef:ar,expectedSource:source,controlSha,
  independentEvidenceSha:ar.sha,data,evidence:{origin:'approved-nav'}};
 const verify=()=>ctx._verifyJointHistoricalNav734_({now:()=>now,hash},cfg,v,prior,(r,k)=>k==='joint-nav-display-734'?raw:ap);
 assert.equal(verify(),true);
 data[0][3]=500;assert.throws(verify,/BASELINE/);data[0][3]=1234;
 raw.display.rows[0].kofiaCode='AQ018';
 assert.throws(verify,/EVIDENCE/);
 raw.displaySha=ap.displaySha=hash(ctx._confirmedInputCanonical_(display));
 assert.throws(verify,/CLASS/);
});
test('joint financial commit is claimed before link and an ambiguous result cannot be replayed',()=>{
 const policy={policySha:hash('policy'),followupPlanSha:hash('plan'),expiresAt:now+2000}, control={sha:hash('control')};
 const storage=new Map(),root='confirmed_install_'+cfg.epoch+'_',key=root+'joint_market734_'+day;
 const review={...cfg,kind:'publication-review',ownerReviewed:true,sourceEvidenceVerified:true,expectedSource:source,jointMarketReview734:{
  date:day,controlSha:control.sha,refs:[]}};
 const evidenceDoc=JSON.stringify({scope:'closeout fixture'}),proofRef=ref('joint-closeout-evidence-734',hash(evidenceDoc));
 const linkDoc=JSON.stringify({evidenceRefs:[proofRef]}),linkRef=ref('joint-input-evidence-734',hash(linkDoc));
 review.jointMarketReview734.refs=kinds.map(kind=>({kind,ref:linkRef}));
 const raw=JSON.stringify(review), r=ref('publication-review',hash(raw));
 storage.set(root+'control_ref',JSON.stringify(control));storage.set(root+'market_source_plan_ref',JSON.stringify({sha:policy.followupPlanSha}));
 const env={now:()=>now,get:k=>storage.get(k)??null,set:(k,v)=>storage.set(k,v),hash,
  withUserLock:fn=>fn(),readAppData:q=>({name:q.name,text:q.sha===r.sha?raw:q.sha===proofRef.sha?evidenceDoc:linkDoc})};
 const open=()=>({ownerIo:{withVerifiedReadFence:fn=>fn(),readOwnerControl:()=>({routeActive:true,newWritersOpen:true,legacyExcluded:true})}});
 let state=source,links=0,writes=0,fail=true;
 const a={inspect:()=>({source:state,pending:false}),io:{lock:fn=>fn(),readCommittedInputs:()=>({source})}};
 ctx._verifyJointCloseoutArchive734_=()=>({archiveSha:hash('archive')});
 ctx._readDec18UnattendedPolicy734_=()=>policy;
 ctx._verifyOwnerJointMarketReview734_=()=>({nextSource:next,impacts:[{date:day}]});
 ctx._ownerIssueReviewedPublication1680_=()=>{
  links++;assert.equal(JSON.parse(storage.get(key)).state,'STARTED');return {outcome:'LINKED',linked:true};};
 ctx._publishConfirmedReviewedInputs_=()=>{
  writes++;if(fail)throw Error('uncertain');state=next;return {outcome:'PERSISTED',source:next};};
 const go=()=>ctx._ownerCommitJointCloseRecovery734_(env,cfg,a,control,r,()=>{},open);
 assert.throws(go,/uncertain/);assert.equal(JSON.parse(storage.get(key)).state,'STARTED');
 assert.equal(go().outcome,'JOINT_RECOVERY_ALREADY_ATTEMPTED');assert.equal(links,1);assert.equal(writes,1);
 // A separate isolated fixture: normal path records persisted source, never
 // certifies that evaluation has already completed.
 storage.delete(key);fail=false;const result=go();assert.equal(result.outcome,'JOINT_RECOVERY_PERSISTED');
 assert.equal(result.calculationRequired,true);assert.deepEqual(JSON.parse(storage.get(key)).source,next);
});

test('unchanged internal components bind exactly one independent archive proof, not a market receipt',()=>{
 const proof=ref('joint-closeout-evidence-734',hash('financial archive link'));
 const value={ownerReviewed:true,component:'ledger',status:'UNCHANGED_VERIFIED',independentEvidenceSha:proof.sha,evidenceRefs:[proof]};
 assert.equal(ctx._confirmedBackupApprovalEdges734_(cfg,'joint-input-evidence-734',value)[0].sha,proof.sha);
 for(const patch of [{status:'CHANGED_VERIFIED'},{independentEvidenceSha:hash('other')},{evidenceRefs:[]},
  {evidenceRefs:[ref('market-raw',proof.sha)]}]){
  assert.throws(()=>ctx._confirmedBackupApprovalEdges734_(cfg,'joint-input-evidence-734',{...value,...patch}),/APPROVAL_GRAPH/);
 }
});

test('historical close validates only the original plan, observed session and 37 exact rows',()=>{
 const plan=ref('market-source-plan','254c96ae0f40ca8d221de4629191157e00e68ee981d57ab6947bd7c195ef2655');
 const extract=ref('market-date-extract',hash('extract')), receipt=ref('market-source-result',hash('result'));
 const result={observedAt:Date.parse('2026-12-14T10:40:00Z'),planSha:plan.sha,job:{kind:'CLOSE',date:day},source};
 const rows=Array.from({length:37},(_,i)=>[day,String(i+10).padStart(6,'0'),'Fixture',500+i,'','NH_CLOSE']);
 const prior={inputs:{closingPrices:{data:[]}}};
 const v={targetDate:day,status:'CHANGED_VERIFIED',historicalCloseExtractRef:extract,historicalClosePlanRef:plan,historicalCloseResultRef:receipt,
  independentEvidenceSha:extract.sha,expectedSource:source,data:rows.slice(),evidence:{marketDates:{KRX:day}}};
 const env={now:()=>now,get:()=>null};
 ctx._makeVerifiedScheduledMarketExtractReader734_=h=>{
  assert.equal(h.now(),result.observedAt);
  assert.equal(JSON.parse(h.get('confirmed_install_'+cfg.epoch+'_market_source_plan_ref')).sha,plan.sha);
  assert.equal(env.now(),now);
  return {readPilotBinding:()=>({handler:'runDailyPortfolioClose1900',runDate:day,sourceReceiptSha:receipt.sha,planSha:plan.sha,
   extract:{kind:'closingPrices',provider:'NH_REGULAR_CLOSE',sourceDate:day,rows}})};
 };
 const verify=()=>ctx._verifyJointHistoricalClose734_(env,cfg,v,prior,()=>result);
 assert.equal(verify(),true);
 result.planSha=hash('other plan');assert.throws(verify,/RESULT/);result.planSha=plan.sha;
 rows[0]=rows[1];assert.throws(verify,/EXTRACT/);
});

test('historical staging rejects an unapproved scope before any port write',()=>{
 let writes=0;
 const env={projectId:()=>cfg.projectId,withUserLock:()=>{writes++;throw Error('unexpected lock');},create:()=>{writes++;}};
 const stage=mat=>ctx._ownerStageJointCloseRecovery734_(env,cfg,{}, {sha:hash('control')},mat,null,null,null);
 assert.throws(()=>stage({targetDate:day,ownerReviewed:false}),/JOINT_STAGE734_REQUEST/);
 assert.throws(()=>stage({targetDate:'2026-12-15',ownerReviewed:true,approvalEvidenceSha:hash('approval')}),/JOINT_STAGE734_REQUEST/);
 assert.throws(()=>stage({targetDate:day,ownerReviewed:true,approvalEvidenceSha:hash('approval'),changeRows:{ledger:[]}}),/JOINT_STAGE734_REQUEST/);
 assert.equal(writes,0);
});

test('owner GAS recovery acquires the existing backup read fence in both wrappers and releases it before the core',()=>{
 const v=vm.createContext({});
 vm.runInContext(readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8'),v);
 let inside=false,checks=0;
 const policy={folderId:'existing-owner-private-folder'},backup={read:()=>null};
 v._ownerControlRecordGasEnv1680_=()=>({});
 const ports={cfg,ownerIo:{
  withVerifiedReadFence(fn){assert.equal(inside,false);inside=true;try{return fn();}finally{inside=false;}},
  readBackupPolicy(){assert.equal(inside,true);checks++;return policy;},
  openExternalBackup(p){assert.equal(inside,true);assert.equal(p,policy);return backup;}
 }};
 v._confirmedInstalledPorts_=()=>ports;
 v._confirmedInputGasPort_=()=>({});
 v._makeConfirmedInputAuthority_=()=>({});
 v._makeConfirmedFinancialCalculator_=()=>({});
 let called=0;
 v._ownerStageJointCloseRecovery734_=(...args)=>{assert.equal(inside,false);assert.equal(args[7],backup);called++;return args[4];};
 v._ownerCommitJointCloseRecovery734_=(...args)=>{assert.equal(inside,false);assert.equal(args[7],backup);called++;return args[4];};
 const input={},reference={};
 assert.equal(v._ownerStageJointCloseRecoveryGas734_({},input),input);
 assert.equal(v._ownerCommitJointCloseRecoveryGas734_({},reference),reference);
 assert.equal(called,2);assert.equal(checks,2);
});

test('regular joint domestic selection holds for the approved later NAV run and reuses prior-day close without collection',()=>{
 const v=vm.createContext({});
 vm.runInContext(readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8'),v);
 v._confirmedInputCanonical_=x=>JSON.stringify(x);
 v._confirmedInputManifest_=()=>({source});
 const date='2026-12-15',later='2026-12-16',root='confirmed_install_'+cfg.epoch+'_';
 const planRef=ref('market-source-plan',hash('regular plan')),session={date,market:'KRX',verified:true,status:'OPEN',evidenceSha:hash('session')};
 const plan={jobs:[{kind:'CLOSE',handler:'runDailyPortfolioClose1900',targetDate:date,runDate:date,runDayStatus:'OPEN',calendarEvidenceSha:hash('cal'),session,nhUnadjustedReviewed:true,nhContractSha:hash('contract')},
  ...['F00001','F00002'].map(code=>({kind:'NAV',handler:'runPortfolioMorningKrxBackfill0845',code,from:date,to:date,runDate:later,runDayStatus:'OPEN',closed:[],calendarEvidenceSha:hash('navcal')}))]};
 const prior={inputs:{referenceData:{data:{codeRows:[['005930','S','','','','KR']]}},ledger:{data:[]}}};
 const ptrs=new Map([[root+'market_source_plan_ref',planRef]]),bodies=new Map(),bindings=new Map(),results=new Map();
 let at=Date.parse(date+'T23:00:00+09:00'),writes=0;
 const env={now:()=>at,projectId:()=>cfg.projectId,hash,get:k=>ptrs.has(k)?JSON.stringify(ptrs.get(k)):null,
  create(){writes++;throw Error('WRITE');}};
 v._readDec18UnattendedPolicy734_=()=>({followupPlanSha:planRef.sha});
 v._makeVerifiedScheduledMarketExtractReader734_=()=>({planSha:planRef.sha,stillCurrent:()=>true,
  read:(r,k)=>k==='market-source-plan'?plan:bodies.get(r.sha),readPilotBinding:r=>bindings.get(r.sha)});
 v._ownerIssueMarketDateExtracts734_=(e,cfg,r)=>results.get(r.sha);
 function put(kind,job,spec){
  const jobSha=hash(JSON.stringify(spec)),receiptRef=ref('market-source-result',hash('receipt'+kind)),
   replayRef=ref('market-source-replay',hash('replay'+kind)),extractRef=ref('market-date-extract',hash('extract'+kind));
  const close=kind==='closingPrices',provider=close?'NH_REGULAR_CLOSE':kind==='F00001'?'HANWHA_2045_CRPE':'KB_VALUE_ST',
   rows=close?[[date,'005930','S',500,'','NH_CLOSE']]:[[date,kind,'Fund',1000,date,1000,1000,'',provider]],
   extract={kind:close?'closingPrices':'nav',provider,sourceDate:date,rows,rowsSha:hash(JSON.stringify(rows))};
  const record={planSha:planRef.sha,source,jobSha,job:spec,scope:'SOURCE_COLLECTION_ONLY',confirmed:false,sourceEvidenceVerified:false,
   observedAt:Date.parse(job.runDate+'T19:10:00+09:00'),outcome:'SOURCE_ONLY'};
  if(!close)record.observedAt=Date.parse(later+'T08:45:00+09:00');
  ptrs.set(root+'market_source_'+jobSha,receiptRef);ptrs.set(root+'market_replay_'+jobSha,replayRef);
  bodies.set(receiptRef.sha,record);bodies.set(replayRef.sha,{jobSha,receiptSha:receiptRef.sha,source});
  bindings.set(extractRef.sha,{planSha:planRef.sha,jobSha,sourceReceiptSha:receiptRef.sha,runDate:job.runDate,handler:job.handler,
   providerClass:kind==='F00001'?'008942':'KR5223AQ0185',extract});
  results.set(replayRef.sha,[{ref:extractRef,sourceDate:date,kind:extract.kind}]);
  return record;
 }
 put('closingPrices',plan.jobs[0],{kind:'CLOSE',date,codes:['005930'],sessionSha:session.evidenceSha,nhContractSha:hash('contract')});
 const go=()=>v._readJointScheduledDomesticCoverage734_(env,cfg,prior,date);
 let r=go();assert.equal(r.outcome,'HELD');assert.equal(r.refs.length,1);
 assert.equal(r.missing.length,2);assert.ok(r.missing.every(x=>x.reason==='WAITING_FOR_APPROVED_RUN_DATE'));
 at=Date.parse(later+'T09:00:00+09:00');
 const a=put('F00001',plan.jobs[1],{kind:'NAV',code:'F00001',from:date,to:date});
 const b=put('F00002',plan.jobs[2],{kind:'NAV',code:'F00002',from:date,to:date});
 r=go();assert.equal(r.outcome,'DOMESTIC_EVIDENCE_READY');assert.equal(r.refs.length,3);assert.equal(r.publicationAuthorized,false);
 b.outcome='PROVIDER_UNAVAILABLE';b.result={outcome:b.outcome};
 r=go();assert.equal(r.missing[0].reason,'PROVIDER_UNAVAILABLE');assert.equal(r.refs.length,2);
 b.outcome='NO_PUBLISHED_ROWS';b.result={outcome:b.outcome};
 assert.equal(go().missing[0].reason,'NO_PUBLISHED_ROWS');
 b.outcome='SOURCE_ONLY';a.source={sourceGeneration:999};assert.equal(go().missing[0].reason,'SOURCE_OR_PLAN_REPLAY_REQUIRED');
 a.source=source;a.job={kind:'NAV',code:'WRONG'};assert.throws(go,/RECEIPT/);
 assert.equal(writes,0);
});

test('scheduled artifact handoff binds exact date and does not rotate the first record',()=>{
 const v=vm.createContext({});
 vm.runInContext(readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8'),v);
 v._confirmedInputCanonical_=JSON.stringify;
 const env={now:()=>Date.parse('2026-12-15T13:35:00Z'),projectId:()=>cfg.projectId};
 const store=new Map();
 env.get=k=>store.get(k)??null;env.set=(k,x)=>store.set(k,x);
 assert.throws(()=>v._pinJointScheduledArtifact734_(env,cfg,'closeout','2026-12-14',{a:1}),/SCOPE/);
 assert.equal(v._pinJointScheduledArtifact734_(env,cfg,'closeout','2026-12-15',{a:1}).outcome,'PINNED');
 assert.equal(v._pinJointScheduledArtifact734_(env,cfg,'closeout','2026-12-15',{a:1}).outcome,'ALREADY_PINNED');
 assert.equal(v._pinJointScheduledArtifact734_(env,cfg,'closeout','2026-12-15',{a:2}).outcome,'EXISTING_CAPTURE_RETAINED');
 assert.equal(store.size,1);assert.equal([...store.values()][0],'{"a":1}');
});
test('joint regular evidence requires both proof lanes and never creates publication authority',()=>{
 const v=vm.createContext({});
 vm.runInContext(readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8'),v);
 v._confirmedInputCanonical_=JSON.stringify;
 const date='2026-12-15',e={hash}; let m=[{kind:'F00002',reason:'WAITING_FOR_APPROVED_RUN_DATE'}];
 const receipts=['closingPrices','F00001','F00002'].map(kind=>({kind,ref:{sha:hash(kind)}}));
 v._readJointScheduledDomesticCoverage734_=()=>({date,source,refs:receipts,missing:m});
 const non={ledger:{},fundUnits:{},referenceData:{},fx:{proof:{retainedFxRef:{sha:hash('fx')}}}};
 v._readJointScheduledArtifacts734_=()=>({date,source,components:non,missing:[],continuity:{anchor:'archive'}});
 const fn=()=>v._inspectJointScheduledCashEvidence734_(e,cfg,{},date,{},{}),held=fn();
 assert.equal(held.outcome,'HELD');assert.equal(held.evidenceSha,null);assert.equal(held.publicationAuthorized,false);
 m=[];const ok=fn();assert.equal(ok.outcome,'JOINT_SCHEDULED_EVIDENCE_READY_NOT_LINKED');assert.equal(ok.evidenceSha.length,64);assert.equal(ok.publicationAuthorized,false);
 delete non.ledger;assert.throws(fn,/COMPONENT_COUNT/);
 v._readJointScheduledArtifacts734_=()=>({date,source:next,components:non,missing:[]});
 assert.throws(fn,/SOURCE_DRIFT/);
});

test('scheduled joint recovery reconciles an uncertain Writer without a second publication and drains pending evaluation',()=>{
 const v=vm.createContext({});
 vm.runInContext(readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8'),v);
 v._confirmedInputCanonical_=JSON.stringify;
 const date='2026-12-15',day2='2026-12-16',impacts=[{date,rowsSha:hash('rows 1')},{date:day2,rowsSha:hash('rows 2')}];
 const j={date,policySha:hash('policy'),reviewSha:hash('review'),evidenceSha:hash('evidence'),controlSha:hash('control'),
  expectedSource:source,nextSource:next,impacts};
 let s=null,writes=0,liveSource=source,committed=null,checks=impacts.map(x=>({...x,state:'PENDING'})),admit=false,calcs=0;
 const ports={readJournal:()=>s,writeJournal:x=>{s=JSON.parse(JSON.stringify(x));},now:()=>now,
  inspect:()=>({singleWriter:true,pending:false,controlSha:j.controlSha,source:liveSource}),verifyAdmission:()=>admit,
  publish(){writes++;throw Error('LOST_ACK');},inspectCommit:()=>committed,
  readImpact:()=>({verified:true,source:next,publicationSha:hash('pub'),checks:checks.slice()}),
  evaluate(d){calcs++;checks=checks.map(x=>x.date===d?({...x,state:'VERIFIED'}):x);}};
 const run=()=>v._runJointScheduledOutcome734_(date,j,ports);
 assert.equal(run().outcome,'ADMISSION_HELD_NO_WRITE');assert.equal(s,null);assert.equal(writes,0);
 admit=true;assert.throws(run,/LOST_ACK/);assert.equal(s.state,'STARTED');assert.equal(writes,1);
 assert.equal(run().outcome,'WRITE_UNCERTAIN_READ_ONLY_RECONCILIATION');assert.equal(writes,1);assert.equal(calcs,0);
 committed={verified:true,source:next,reviewSha:j.reviewSha,publicationSha:hash('pub'),dates:[date,day2]};
 liveSource=next;ports.canEvaluate=()=>false;
 assert.equal(run().outcome,'COMMITTED_IMPACT_APPROVAL_REQUIRED');assert.equal(s.state,'PERSISTED');assert.equal(writes,1);assert.equal(calcs,0);
 ports.canEvaluate=()=>true;assert.equal(run().outcome,'IMPACT_PARTIAL');assert.equal(s.state,'PERSISTED');assert.equal(writes,1);assert.equal(calcs,1);
 assert.equal(run().outcome,'VERIFIED_READBACK');assert.equal(calcs,2);
 assert.equal(run().outcome,'ALREADY_VERIFIED');assert.equal(writes,1);assert.equal(calcs,2);
});

test('joint closeout requires overlapping authenticated natural Writer leases and a real observation after midnight',()=>{
 const v=vm.createContext({});vm.runInContext(readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8'),v);
 v._confirmedInputCanonical_=JSON.stringify;
 const start=Date.parse('2026-12-15T22:30:00+09:00'),mid=Date.parse('2026-12-16T00:00:00+09:00');
 const date='2026-12-15',inputObjectSha=hash('input');let now=mid+60*60000;const env={projectId:()=>cfg.projectId,hash,now:()=>now};
 const p={...cfg,date,state:'TRACKING',startedAt:start,lastAt:start,lastControlSha:hash('c0'),coveredThrough:start+35*60000,
  archiveSha:hash('archive'),inputObjectSha,source,witnessSha:hash('anchor')};
 const w=(at,expiresAt,a,b,more={})=>({...cfg,at,expiresAt,previousControlSha:hash(a),controlSha:hash(b),
   source,inputObjectSha,mode:'CONFIRMED',triggerVerified:true,outcome:'RENEWED',...more});
 const f=(x,y)=>v._advanceJointCloseoutContinuity734_(env,cfg,x,y);
 assert.throws(()=>f(p,w(start+35*60000,mid+60000,'c0','c1')),/CONTINUITY_GAP/);
 assert.throws(()=>f(p,w(start+30*60000,mid+60000,'bad','c1')),/CONTINUITY_GAP/);
 assert.throws(()=>f(p,w(start+30*60000,mid+60000,'c0','c1',{source:next})),/ANCHOR/);
 assert.throws(()=>f(p,w(start+30*60000,mid+60000,'c0','c1',{triggerVerified:false})),/ANCHOR/);
 let t=f(p,w(start+30*60000,start+70*60000,'c0','c1'));
 t=f(t,w(start+60*60000,mid+15*60000,'c1','c2'));
 assert.equal(t.state,'TRACKING');
 t=f(t,w(mid+60000,mid+15*60000,'c2','c2',{outcome:'UNCHANGED_NOT_DUE'}));
 assert.equal(t.state,'MIDNIGHT_VERIFIED');assert.equal(t.observedThrough,mid+60000);
 const props={['confirmed_install_'+cfg.epoch+'_control_ref']:JSON.stringify({sha:hash('current')}),
  ['confirmed_install_'+cfg.epoch+'_joint_auto_closeout_'+date+'_continuity']:JSON.stringify(t)};
 env.get=k=>props[k]??null;
 const cap={date,capturedAt:start,archiveRef:{sha:p.archiveSha},inputObjectSha,source};
 assert.equal(v._readJointCloseoutContinuity734_(env,cfg,cap,{source,pending:false,singleWriter:true,controlSha:hash('current')}).coveredThrough,mid+60000);
 assert.equal(v._readJointCloseoutContinuity734_(env,cfg,{...cap,archiveRef:{sha:hash('bad')}},{source,pending:false,singleWriter:true,controlSha:hash('current')}),null);
});

test('joint scheduled policy only admits the approved pilot, excludes future and unpinned active claims',()=>{
 const v=vm.createContext({});vm.runInContext(readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8'),v);
 v._confirmedInputCanonical_=JSON.stringify;
 const root='confirmed_install_'+cfg.epoch+'_',start=Date.parse('2026-12-15T17:47:41+09:00'),cut=Date.parse('2026-12-18T23:59:00+09:00');
 const pilot={sha:hash('pilot')},planSha=hash('plan'),state={...cfg,kind:'joint-cash-policy-734',scope:'EXACT_SCHEDULED_KRX_NAV_KMB_JOINT_734',
  approvalReceipt:'issue734-comment-7729054331',ownerApproved:true,approvedAt:start,expiresAt:cut,pilotRef:pilot,planSha,
  sources:['HANWHA_2045_CRPE','KB_VALUE_ST','KMB_MAR_2026','NH_REGULAR_CLOSE'],routes:['runPortfolioMorningKrxBackfill0845']};
 const body=JSON.stringify(state),refx=ref('joint-cash-policy-734',hash(body));
 const props={joint_cash_policy_ref:JSON.stringify(refx),unattended_policy_ref:JSON.stringify(pilot),market_source_plan_ref:JSON.stringify({sha:planSha})};
 let t=start+1000;
 const env={now:()=>t,projectId:()=>cfg.projectId,hash,get:k=>props[k.slice(root.length)]??null,readAppData:()=>({name:refx.name,text:body})};
 v._readDec18UnattendedPolicy734_=()=>({policySha:pilot.sha,followupPlanSha:planSha,expiresAt:cut});
 assert.equal(v._jointCashPolicy734_(env,cfg).ref.sha,refx.sha);
 t=cut;assert.equal(v._jointCashPolicy734_(env,cfg),null);
 assert.equal(v._jointCashPolicy734_(env,cfg,refx,start+1000,false).ref.sha,refx.sha);
 t=start+1000;props.market_source_plan_ref=JSON.stringify({sha:hash('other')});
 assert.throws(()=>v._jointCashPolicy734_(env,cfg),/PIN_DRIFT/);
 delete props.joint_cash_policy_ref;assert.equal(v._jointCashPolicy734_(env,cfg),null);
});
test('joint policy provenance preserves independent backup graph without masquerading as a historical review',()=>{
 const v=vm.createContext({});vm.runInContext(readFileSync(new URL('./confirmed-portable-backup.gs.txt',import.meta.url),'utf8'),v);
 const policyRef=ref('joint-cash-policy-734',hash('policy')),evidence=ref('joint-cash-evidence-734',hash('evidence'));
 const p=v._confirmedBackupApprovalEdges734_(cfg,'publication-review',{approvalOrigin:'JOINT_CASH_SCHEDULED_OWNER_POLICY',policyApproval:{policyRef,jointEvidenceRef:evidence}});
 assert.equal(p.length,2);assert.equal(p[0].sha,policyRef.sha);assert.equal(p[1].sha,evidence.sha);
 assert.throws(()=>v._confirmedBackupApprovalEdges734_(cfg,'joint-cash-evidence-734',{extractRefs:[ref('joint-cash-policy-734',hash('wrong'))]}),/GRAPH/);
});

test('KMB fallback only reads the exact prior weekday paired with two approved NAV jobs',()=>{
 const v=vm.createContext({});vm.runInContext(readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8'),v);
 const target='2026-12-15',today='2026-12-16',cal=hash('existing close calendar'),close={kind:'CLOSE',handler:'runDailyPortfolioClose1900',
  targetDate:target,runDate:target,runDayStatus:'OPEN',calendarEvidenceSha:cal,session:{date:target,verified:true}},
  nav=code=>({kind:'NAV',handler:'runPortfolioMorningKrxBackfill0845',runDate:today,runDayStatus:'OPEN',from:target,to:target,code});
 const plan={jobs:[close,nav('F00001'),nav('F00002')]};
 const read=(d=today)=>v._jointMorningKmbTarget734_(plan,d);
 assert.equal(read().date,target);assert.equal(read().expectedObservationDate,today);assert.equal(read().calendarSha,cal);
 assert.equal(read(target),null);
 assert.equal(v._jointMorningKmbTarget734_(plan,today,[target]),null);
 plan.jobs[2].code='F00001';assert.equal(read(),null);
 plan.jobs[2].code='F00002';close.session.verified=false;assert.equal(read(),null);
 close.session.verified=true;plan.jobs[1].runDate='2026-12-17';plan.jobs[2].runDate='2026-12-17';assert.equal(read('2026-12-17'),null);
});
test('KMB next-morning archive retains the original RAW and the scoped policy and plan',()=>{
 const v=vm.createContext({});vm.runInContext(readFileSync(new URL('./confirmed-portable-backup.gs.txt',import.meta.url),'utf8'),v);
 const a={policyRef:ref('joint-cash-policy-734',hash('approved policy')),planRef:ref('market-source-plan',hash('active plan')),
  rawRef:ref('kmb-fx-source',hash('actual official RAW'))};
 assert.equal(v._confirmedBackupApprovalEdges734_(cfg,'joint-cash-kmb-observation-734',a).length,3);
 assert.throws(()=>v._confirmedBackupApprovalEdges734_(cfg,'joint-cash-kmb-observation-734',{...a,rawRef:a.policyRef}),/GRAPH/);
});

test('joint cash restore reopens the exact independent financial archive and rejects misplaced or tampered evidence',()=>{
 const v=vm.createContext({});vm.runInContext(readFileSync(new URL('./confirmed-portable-backup.gs.txt',import.meta.url),'utf8'),v);
 const canonical=JSON.stringify;v._confirmedInputCanonical_=canonical;v._confirmedInputManifest_=()=>({source});
 const date='2026-12-15',mid=Date.parse('2026-12-16T00:00:00+09:00'),controlSha=hash('verified current control');
 const keys=['fundUnits','ledger','referenceData'];
 const inputs=Object.fromEntries(keys.map(k=>[k,{data:[k],contentSha:hash(canonical([k])),asOf:'2026-12-14'}]));
 const inputText=canonical({kind:'input',epoch:cfg.epoch,value:{inputs}});
 const input={id:'fixture-input-object',name:'portable-input',sha:hash(inputText)};
 const payload={schema:1,epoch:cfg.epoch,current:{input,epoch:cfg.epoch},evidence:{pending:false},objects:[{ref:input,text:inputText}]};
 const sha=hash(canonical(payload)),archiveRef={id:'fixture-backup-object',name:'portfolio-backup-'+cfg.epoch+'-'+sha+'.json',sha};
 const archive=canonical({archiveSha:sha,payload});let opened=0,copy=archive;
 const backup={read(r){opened++;assert.equal(r.id,archiveRef.id);return {name:r.name,text:copy};}};
 const proofSha=hash('verified midnight lease'),c={date,archiveSha:sha,controlSha,source,verified:true,proofSha,coveredThrough:mid+60000};
 const props={kind:'joint-cash-evidence-734',date,controlSha,source,continuity:c,
  closeoutArchive:{date,capturedAt:mid-3600000,archiveRef,inputObjectSha:input.sha,source,
   components:Object.fromEntries(keys.map(k=>[k,{sha:inputs[k].contentSha,asOf:inputs[k].asOf}]))},
  proofs:Object.fromEntries(keys.map(k=>{const obj={kind:k,date,source,refs:[archiveRef],continuitySha:proofSha};
   return [k,{kind:k,date,status:'UNCHANGED_VERIFIED',refs:[archiveRef],proofSha:hash(canonical(obj))}];}))};
 assert.equal(v._verifyJointCashBackupCloseout734_(cfg,props,backup,hash).components,3);
 assert.equal(opened,1);
 const nextDate='2026-12-28',nextMid=Date.parse('2026-12-29T00:00:00+09:00');
 const nextProps={...props,date:nextDate,draftSha:hash('year-end draft'),policyRef:ref('joint-year-end-policy-734',hash('year-end policy')),
  continuity:{...c,date:nextDate,coveredThrough:nextMid+60000},
  closeoutArchive:{...props.closeoutArchive,date:nextDate,capturedAt:nextMid-3600000},
  proofs:Object.fromEntries(keys.map(k=>[k,{kind:k,date:nextDate,status:'UNCHANGED_VERIFIED',refs:[archiveRef],
   proofSha:hash(canonical({kind:k,date:nextDate,source,refs:[archiveRef],continuitySha:proofSha}))}]))};
 assert.equal(v._verifyJointCashBackupCloseout734_(cfg,nextProps,backup,hash).date,nextDate);
 assert.throws(()=>v._verifyJointCashBackupCloseout734_(cfg,{...nextProps,date:'2026-12-25'},backup,hash),/MIDNIGHT/);
 opened=1;copy=archive.replace('pending','changed');
 assert.throws(()=>v._verifyJointCashBackupCloseout734_(cfg,props,backup,hash),/ARCHIVE/);assert.equal(opened,2);
 copy=archive;props.continuity.coveredThrough=mid-1;
 assert.throws(()=>v._verifyJointCashBackupCloseout734_(cfg,props,backup,hash),/MIDNIGHT/);assert.equal(opened,2);
 props.continuity.coveredThrough=mid+60000;props.proofs.ledger.proofSha=hash('wrong');
 assert.throws(()=>v._verifyJointCashBackupCloseout734_(cfg,props,backup,hash),/COMPONENT_DIGEST/);assert.equal(opened,2);
});

test('inactive year-end draft separates Dec 18 carryover from successor with source-specific dates',()=>{
 const lanes=['NH_REGULAR_CLOSE','HANWHA_2045_CRPE','KB_VALUE_ST','KMB_MAR_2026'];
 const term=(firstObservationDate,lastObservationDate,lane)=>({firstObservationDate,lastObservationDate,calendarEvidenceSha:hash(lane)});
 const make=(date,window,next,late)=>({date,window,closeSessionSha:hash('synthetic close '+date),suppliers:{
  NH_REGULAR_CLOSE:term(date,date,lanes[0]),HANWHA_2045_CRPE:term(next,late,lanes[1]),
  KB_VALUE_ST:term(next,late,lanes[2]),KMB_MAR_2026:term(next,next,lanes[3])}});
 const carry=make('2026-12-18','DEC18_CARRYOVER','2026-12-21','2026-12-22');
 const successor=make('2026-12-24','YEAR_END_SUCCESSOR','2026-12-28','2026-12-29');
 const plan={scope:'JOINT_YEAR_END_CONTINUITY_DRAFT_734',calendarEvidenceSha:hash('synthetic schedule'),targets:[carry,successor]};
 const check=(r,now,proofs,p=plan)=>ctx._planJointYearEndContinuity734_(p,r.date,now,proofs);
 const evidence=(r,dates)=>lanes.map((supplier,i)=>({supplier,valuationDate:r.date,publicationDate:dates[i],
  observationDate:dates[i],rawSha:hash('synthetic '+supplier+r.date),calendarEvidenceSha:r.suppliers[supplier].calendarEvidenceSha}));
 const proofs=evidence(carry,['2026-12-18','2026-12-21','2026-12-22','2026-12-21']);
 const waiting=check(carry,'2026-12-21',proofs.filter(x=>x.supplier!=='KB_VALUE_ST'));
 assert.equal(waiting.outcome,'JOINT_YEAR_END_AWAITING_OFFICIAL_EVIDENCE');
 assert.deepEqual(Array.from(waiting.missing),['KB_VALUE_ST']);assert.equal(waiting.publicationAuthorized,false);
 const ready=check(carry,'2026-12-22',proofs);
 assert.equal(ready.outcome,'JOINT_YEAR_END_CANDIDATE_NOT_APPROVED');assert.equal(ready.window,'DEC18_CARRYOVER');
 assert.equal(ready.publicationAuthorized,false);
 assert.equal(check(carry,'2026-12-21',proofs).outcome,'JOINT_YEAR_END_EVIDENCE_CONFLICT');
 assert.equal(check(carry,'2026-12-22',proofs.map((x,i)=>i===3?{...x,publicationDate:undefined}:x)).outcome,'JOINT_YEAR_END_EVIDENCE_CONFLICT');
 assert.equal(check(successor,'2026-12-29',evidence(successor,['2026-12-24','2026-12-28','2026-12-29','2026-12-28'])).window,'YEAR_END_SUCCESSOR');
 assert.equal(check(carry,'2026-12-22',proofs,{...plan,targets:[{...carry,window:'YEAR_END_SUCCESSOR'}]}).outcome,'JOINT_YEAR_END_PLAN_INVALID');
 assert.equal(check({date:'2026-12-25'},'2026-12-28',[]).outcome,'JOINT_YEAR_END_PLAN_INVALID');
 assert.equal(check(successor,'2027-01-04',[]).outcome,'JOINT_YEAR_END_PLAN_INVALID');
});

test('year-end carryover bridges original pilot CLOSE and successor NAV without creating receipts or publication approval',()=>{
 const ctx=vm.createContext({});
 vm.runInContext(['confirmed-input-manifest','confirmed-source-publication'].map(n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8')).join('\n'),ctx);

 const canonical=ctx._confirmedInputCanonical_,cfg={epoch:'fixture-carryover734',projectId:'fixture',cloudAppId:'fixture',packageSha:hash('pkg')};
 const date='2026-12-18',now=Date.parse('2026-12-21T09:30:00+09:00'),at=Date.parse(date+'T19:20:00+09:00');
 const source={sourceGeneration:7,manifestSha:hash('source')},records=new Map(),props=new Map();
 const put=(kind,v)=>{const text=JSON.stringify({...cfg,kind,...v}),sha=hash(text),name='portfolio-owner-'+cfg.epoch+'-'+kind+'-'+sha+'.json',
  ref={id:'fixture-'+sha.slice(0,16),name,sha};records.set(ref.id,{name,text,ref});return ref;};
 const root='confirmed_install_'+cfg.epoch+'_',pin=(k,r)=>props.set(root+k,JSON.stringify(r));
 const job={kind:'CLOSE',handler:'runDailyPortfolioClose1900',runDate:date,targetDate:date,runDayStatus:'OPEN',calendarEvidenceSha:hash('calendar'),
  session:{date,market:'KRX',status:'OPEN',verified:true,evidenceSha:hash('session')},nhUnadjustedReviewed:true,nhContractSha:hash('NH')};
 const old=put('market-source-plan',{scope:'SOURCE_COLLECTION_ONLY',ownerReviewed:true,notBefore:at-60000,expiresAt:at+60000,jobs:[job]});
 const successor=put('market-source-plan',{rollingApproval:{expectedActivePlanRef:old}}),policy=put('joint-cash-policy-734',{fixture:true});
 pin('market_source_plan_ref',successor);pin('joint_cash_policy_ref',policy);
 const spec={kind:'CLOSE',date,codes:['005930'],sessionSha:job.session.evidenceSha,nhContractSha:job.nhContractSha},jobSha=hash(canonical(spec));
 const prior={inputs:{referenceData:{data:{codeRows:[['005930','S','주식','','KRW','KRX']]}}}};
 const receipt=put('market-source-result',{scope:'SOURCE_COLLECTION_ONLY',source,job:spec,jobSha,planSha:old.sha,observedAt:at});
 const rows=[[date,'005930','S',100,'','NH_CLOSE']],e={kind:'closingPrices',provider:'NH_REGULAR_CLOSE',sourceDate:date,
  receiptSha:receipt.sha,rawSha:hash('raw'),confirmed:true,sourceEvidenceVerified:true,rows,rowsSha:hash(canonical(rows))};
 const replay={scope:'VERIFIED_RAW_REPLAY_ONLY',publicationAuthorized:false,source,jobSha,receiptSha:receipt.sha,extracts:[e],
  reviewSha:hash(canonical({source,receiptSha:receipt.sha,extracts:[e]}))};
 const replayRef=put('market-source-replay',replay);pin('market_source_'+jobSha,receipt);pin('market_replay_'+jobSha,replayRef);
 const identity=Object.fromEntries(['epoch','projectId','cloudAppId','packageSha'].map(k=>[k,cfg[k]]));
 const exact={...identity,kind:'market-date-extract',scope:'VERIFIED_RAW_REPLAY_EXTRACT_ONLY',source,replayRef,sourceReceiptSha:receipt.sha,jobSha,extract:e,publicationAuthorized:false};
 const text=JSON.stringify(exact),sha=hash(text),name='portfolio-owner-'+cfg.epoch+'-market-date-extract-'+sha+'.json',ref={id:'fixture-'+sha.slice(0,16),name,sha};
 records.set(ref.id,{name,text,ref});
 const nav=['F00001','F00002'].map(kind=>({kind,planRef:successor,rows:[],unchanged:true}));
 let pending=false,drift=false,replays=0,writes=0;
 ctx._rollingPublicationConsumerSha734_=()=>hash('consumer');
 ctx._readActiveRollingDomesticPlan734_=()=>({eligible:true,planRef:successor,plan:{rollingApproval:{expectedActivePlanRef:old}}});
 ctx._confirmedInputManifest_=()=>({source});
 ctx._readJointScheduledDomesticCoverage734_=()=>({date,source,refs:pending?[nav[0]]:nav,
  missing:[{kind:'closingPrices',reason:'NO_EXACT_REVIEWED_JOB'},...(pending?[{kind:'F00002',reason:'NO_PUBLISHED_ROWS'}]:[])]});
 ctx._jointCashPolicy734_=(_env,_cfg,r,observed,active)=>{assert.equal(r.sha,policy.sha);assert.equal(observed,at);assert.equal(active,false);return {body:{planSha:old.sha}};};
 ctx._replayScheduledMarketResult734_=()=>{replays++;return drift?{...replay,reviewSha:hash('tamper')}:replay;};
 const env={now:()=>now,projectId:()=>cfg.projectId,hash,get:k=>props.get(k)??null,readAppData:r=>records.get(r.id),
  find:n=>[...records.values()].filter(x=>x.name===n).map(x=>x.ref),create(){writes++;throw Error('WRITE');}};
 const run=()=>ctx._reviewJointYearEndCarryoverDomestic734_(env,cfg,prior,{});
 pending=true;assert.equal(run().reason,'NAV_EVIDENCE_PENDING');assert.equal(replays,0);
 pending=false;const x=run();assert.equal(x.outcome,'JOINT_YEAR_END_DOMESTIC_CANDIDATE_NOT_APPROVED');
 assert.equal(x.refs.length,3);assert.equal(x.refs[0].planRef.sha,old.sha);assert.equal(x.refs[0].observedAt,at);
 assert.equal(x.refs[1].planRef.sha,successor.sha);assert.equal(x.publicationAuthorized,false);
 drift=true;assert.throws(run,/ORIGINAL_REPLAY/);drift=false;
 const saved=props.get(root+'market_source_'+jobSha);props.delete(root+'market_source_'+jobSha);
 assert.equal(run().reason,'ORIGINAL_CLOSE_RECEIPT_MISSING');props.set(root+'market_source_'+jobSha,saved);
 assert.equal(writes,0);

});


test('domestic close population and partial identical coverage use one exact valuation-day set',()=>{
 const prior={inputs:{referenceData:{data:{codeRows:[
  ['005930','S','주식','','KRW','KRX'],['000660','H','주식','','KRW','KRX'],
  ['035420','N','주식','','KRW','KRX'],['035720','K','주식','','KRW','KRX'],
  ['F00001','F','펀드','','KRW','KRX']],registrationJournal734:[{rowKey:'035420'},{rowKey:'035720'}]}},
  ledger:{data:[['2026-12-18','buy','','N','035420'],['2026-12-21','buy','','K','035720']]},
  closingPrices:{data:[['2026-12-18','000660','H',200,'','NH_CLOSE']]}}};
 const d='2026-12-18',codes=ctx._independentDomesticCloseCodes734_(prior,d);
 assert.deepEqual(Array.from(codes),['000660','005930','035420']);
 const e={rows:[[d,'005930','S',100,'','NH_CLOSE'],[d,'035420','N',300,'','NH_CLOSE']],identical:['000660']};
 const result={rows:codes.map((code,i)=>({code,date:d,price:[200,100,300][i],unadjustedVerified:true,priceType:'REGULAR_CLOSE'}))};
 const go=(x=e,y=result)=>ctx._jointDomesticCloseCoverage734_(prior,d,codes,x,y);
 assert.equal(go(),true);assert.equal(go({...e,identical:[]}),false);
 assert.equal(go(e,{rows:result.rows.map(r=>r.code==='000660'?{...r,price:201}:r)}),false);
 assert.equal(go({...e,identical:['000660','005930']}),false);
 assert.equal(go(e,{rows:result.rows.slice(1)}),false);
 assert.deepEqual(Array.from(ctx._independentDomesticCloseCodes734_(prior,'2026-12-21')),['000660','005930','035420','035720']);
});

test('persisted joint close drains evaluation after an exact reviewed envelope renewal',()=>{
 const v=vm.createContext({});
 vm.runInContext(readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8'),v);
 v._confirmedInputCanonical_=JSON.stringify;
 const date='2026-12-15',impacts=[{date,rowsSha:hash('rows')}];
 const j={date,policySha:hash('policy'),reviewSha:hash('review'),evidenceSha:hash('evidence'),controlSha:hash('control'),
  expectedSource:source,nextSource:next,impacts};
 const oldSha=hash('before renewal'),newSha=hash('after renewal');
 const persisted={state:'PERSISTED',intent:j,publicationSha:oldSha};
 const matching={verified:true,source:next,reviewSha:j.reviewSha,publicationSha:newSha,dates:[date]};
 let s=persisted,committed=matching,calcs=0,writes=0,approved=false,liveSource=next,rowsSha=impacts[0].rowsSha;
 const ports={readJournal:()=>s,writeJournal:x=>{s=JSON.parse(JSON.stringify(x));},now:()=>now,
  inspect:()=>({singleWriter:true,pending:false,source:liveSource}),verifyAdmission:()=>false,
  publish(){writes++;throw Error('REPUBLICATION');},inspectCommit:()=>committed,
  readImpact:()=>({verified:true,source:next,publicationSha:newSha,checks:[{date,state:calcs?'VERIFIED':'PENDING',rowsSha}]}),
  canEvaluate:()=>approved,evaluate(){calcs++;}};
 const run=()=>v._runJointScheduledOutcome734_(date,null,ports);
 for(const bad of [{verified:false},{source},{reviewSha:hash('other')},{dates:['2026-12-16']},{publicationSha:'invalid'}]){
  committed={...matching,...bad};assert.throws(run,/COMMIT_READBACK/);assert.equal(s,persisted);
 }
 committed=matching;liveSource=source;assert.throws(run,/COMMIT_READBACK/);liveSource=next;
 s={...persisted,publicationSha:'invalid'};assert.throws(run,/COMMIT_READBACK/);s=persisted;
 assert.equal(run().outcome,'COMMITTED_IMPACT_APPROVAL_REQUIRED');assert.equal(s,persisted);assert.equal(calcs,0);
 approved=true;assert.equal(run().outcome,'VERIFIED_READBACK');assert.equal(calcs,1);
 assert.equal(s.originalPublicationSha,oldSha);assert.equal(s.publicationSha,newSha);
 assert.equal(run().outcome,'ALREADY_VERIFIED');assert.equal(writes,0);assert.equal(calcs,1);
 s=persisted;rowsSha=hash('incorrect rows');assert.throws(run,/IMPACT_READBACK/);assert.equal(s,persisted);
});

test('regular joint clock commits once and resumes evaluation and readback on later eligible wakes',()=>{
 const v=vm.createContext({});vm.runInContext(readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8'),v);
 v._confirmedInputCanonical_=JSON.stringify;
 const date='2026-12-21',rowsSha=hash('rows'),j={date,policySha:hash('policy'),reviewSha:hash('review'),evidenceSha:hash('evidence'),controlSha:hash('control'),expectedSource:source,nextSource:next,impacts:[{date,rowsSha}]};
 let journal=null,liveSource=source,writes=0,calcs=0,left=100000,allow=true,observed=null;
 const marks=[],io={readJournal:()=>journal,writeJournal:v=>{journal=JSON.parse(JSON.stringify(v));},now:()=>now,
  inspect:()=>({source:liveSource,singleWriter:true,pending:false,controlSha:j.controlSha}),verifyAdmission:()=>allow,
  publish:()=>{writes++;liveSource=next;observed={verified:true,source:next,reviewSha:j.reviewSha,publicationSha:hash('pub'),dates:[date]};},
  inspectCommit:()=>observed,canEvaluate:()=>allow,readImpact:()=>({verified:true,source:next,publicationSha:hash('pub'),checks:[{date,state:calcs?'VERIFIED':'PENDING',...(calcs?{rowsSha}:{})}]}),
  evaluate:()=>{calcs++;left=0;},budget:{scheduled:true,mayStart:ms=>left>=ms,trace:(a,b)=>marks.push([a,b])}};
 const run=(intent=j)=>v._runJointScheduledOutcome734_(date,intent,io);
 assert.equal(run().phase,'JOINT_PUBLICATION');assert.equal(journal,null);assert.equal(writes,0);
 left=130000;assert.equal(run().outcome,'PERSISTED_EVALUATION_REQUIRED');assert.equal(journal.state,'PERSISTED');assert.equal(writes,1);assert.equal(calcs,0);
 left=50000;assert.equal(run(null).phase,'JOINT_COMMIT_READBACK');
 left=80000;assert.equal(run(null).phase,'JOINT_EVALUATION');assert.equal(calcs,0);
 allow=false;left=130000;assert.equal(run(null).outcome,'COMMITTED_IMPACT_APPROVAL_REQUIRED');allow=true;
 assert.equal(run(null).phase,'JOINT_EVALUATION_READBACK');assert.equal(calcs,1);assert.equal(journal.state,'PERSISTED');
 left=130000;assert.equal(run(null).outcome,'VERIFIED_READBACK');assert.equal(writes,1);assert.equal(calcs,1);
 assert.equal(run(null).outcome,'ALREADY_VERIFIED');assert.equal(writes,1);assert.equal(calcs,1);assert.deepEqual(marks.filter(([,status])=>status==='DEFERRED'),[
  ['JOINT_PUBLICATION','DEFERRED'],['JOINT_COMMIT_READBACK','DEFERRED'],['JOINT_EVALUATION','DEFERRED'],['JOINT_EVALUATION_READBACK','DEFERRED']]);
 const pair=p=>[[p,'STARTED'],[p,'RETURNED']],read=[...pair('JOINT_COMMIT_READBACK'),...pair('JOINT_IMPACT_READBACK')],admit=[...read,...pair('JOINT_EVALUATION_ADMISSION')];
 assert.deepEqual(marks,[
  ['JOINT_PUBLICATION','DEFERRED'],['JOINT_COMMIT_READBACK','DEFERRED'],
  ...admit,['JOINT_EVALUATION','DEFERRED'],...admit,
  ...admit,...pair('JOINT_EVALUATION'),['JOINT_EVALUATION_READBACK','DEFERRED'],
  ...read,...pair('JOINT_TERMINAL_JOURNAL')]);
});

test('rolling successor backup traverses exact reviewed plan and FX policy references',()=>{
 const date='2026-12-23',lanes=['NH_REGULAR_CLOSE','HANWHA_2045_CRPE','KB_VALUE_ST','KMB_MAR_2026'],h=hash('calendar day'),fxSha=hash('fx policy');
 const draft={scope:'JOINT_ROLLING_CONTINUITY_DRAFT_734',periodStart:date,periodEnd:date,calendarEvidenceSha:hash('calendar'),calendarDays:[{date,status:'OPEN',evidenceSha:h}],targets:[{date,window:'ROLLING_SUCCESSOR',closeSessionSha:hash('session'),suppliers:Object.fromEntries(lanes.map((l,i)=>[l,{firstObservationDate:date,lastObservationDate:date,calendarEvidenceSha:i===0?h:hash(l)}]))}]};
 const plan=ref('market-source-plan',hash('plan')),fx=ref('rolling-kmb-policy',fxSha),policy={scope:'JOINT_ROLLING_EXACT_SCHEDULED_734',ownerApproved:true,draft,planRefs:[plan],planShas:[plan.sha],fxPolicyRef:fx,fxPolicySha:fx.sha};
 assert.equal(ctx._confirmedBackupApprovalEdges734_(cfg,'joint-year-end-policy-734',policy).length,2);
 assert.throws(()=>ctx._confirmedBackupApprovalEdges734_(cfg,'joint-year-end-policy-734',{...policy,planShas:[hash('bad')]}),/APPROVAL_GRAPH|EVIDENCE_REFERENCE/);
 assert.throws(()=>ctx._confirmedBackupApprovalEdges734_(cfg,'joint-year-end-policy-734',{...policy,draft:{...draft,calendarDays:[]}}),/JOINT_ROLLING_CALENDAR/);
});

test('historical snapshot reads allow only the exact committed-but-unevaluated predecessor transition',()=>{
 const v=vm.createContext({});
 vm.runInContext(readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8'),v);
 v._confirmedInputCanonical_=JSON.stringify;
 v._verifyIndependentSnapshotRows_=rows=>rows;
 const date='2026-12-23',today='2026-12-24',root='confirmed_install_'+cfg.epoch+'_joint_market734_';
 const oldSource={sourceGeneration:13,manifestSha:hash('gen13')},newSource={sourceGeneration:14,manifestSha:hash('gen14')};
 const before={pending:false,source:newSource};
 const rows=[['2026-12-17','a'],['2026-12-18','a'],['2026-12-21','a'],['2026-12-22','a']];
 const snapshot={source:oldSource,rows,journal:[{dates:['2026-12-22']}],digest:hash(JSON.stringify(rows))};
 const i={date,expectedSource:oldSource,nextSource:newSource,reviewSha:hash('review'),policySha:hash('policy'),
  evidenceSha:hash('evidence'),controlSha:hash('control'),impacts:[{date,rowsSha:hash('evaluated')}]};
 i.reviewRef=ref('publication-review',i.reviewSha);
 const entry={state:'PERSISTED',intent:i,publicationSha:hash('original envelope')};
 const review={policyApproval:{date,policyRef:{sha:i.policySha},jointEvidenceRef:{sha:i.evidenceSha},controlSha:i.controlSha,
  expectedSource:oldSource,nextSource:newSource,impactSha:hash(JSON.stringify(i.impacts))}};
 let stored=JSON.stringify(entry),extra=null,verified=true,reads=0,mutate=false;
 const env={hash,get:k=>k===root+date?stored:k===root+'2026-12-21'?extra:null};
 v._readJointCashRecord734_=()=>review;v._verifyJointCashRecord734_=()=>verified;
 const impact={sourceReviewSha:i.reviewSha,source:newSource,dates:[date],publicationSha:hash('renewed envelope')};
 const run=(b=before,s=snapshot,p=impact)=>v._verifiedJointHistorySnapshotTransition734_(env,cfg,b,s,today,()=>{
  reads++;if(mutate)stored=null;return p;
 });
 assert.equal(run(),true); // no re-publish despite renewal hash change
 stored=JSON.stringify({...entry,state:'STARTED',publicationSha:undefined});assert.equal(run(),true);
 stored=JSON.stringify(entry);
 assert.equal(run({...before,pending:true}),false);
 assert.equal(run(before,{...snapshot,digest:hash('tampered')}),false);
 assert.equal(run(before,{...snapshot,source:{...oldSource,sourceGeneration:12}}),false);
 assert.equal(run(before,{...snapshot,source:{...oldSource,manifestSha:hash('unrelated')}}),false);
 const later=rows.concat([[date,'a']]);
 assert.equal(run(before,{...snapshot,rows:later,digest:hash(JSON.stringify(later))}),false);
 assert.equal(run(before,{...snapshot,journal:[{dates:[date]}]}),false);
 for(const bad of [{sourceReviewSha:hash('other')},{source:oldSource},{dates:['2026-12-22']},{publicationSha:'invalid'}])
  assert.equal(run(before,snapshot,{...impact,...bad}),false);
 verified=false;assert.equal(run(),false);verified=true;
 stored=JSON.stringify({...entry,publicationSha:'invalid'});assert.equal(run(),false);
 stored=JSON.stringify(entry);extra=JSON.stringify(entry);assert.equal(run(),false);extra=null;
 stored=null;assert.equal(run(),false);stored=JSON.stringify(entry);
 mutate=true;assert.equal(run(),false);
 assert.ok(reads>=6);
});

test('scheduled pre-commit claim resumes only with exact witness, bounded retry and no duplicate publication',()=>{
 const v=vm.createContext({});
 vm.runInContext(readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8'),v);
 v._confirmedInputCanonical_=JSON.stringify;
 const d='2026-12-24',r=hash('rows'),j={date:d,policySha:hash('policy'),reviewSha:hash('review'),controlSha:hash('control'),
  evidenceSha:hash('evidence'),expectedSource:source,nextSource:next,impacts:[{date:d,rowsSha:r}]};
 const basis={authoritySha:hash('exact whole input/snapshot head')};
 const f=(mode='RESTAGED',opts={})=>{
  let journal=opts.legacy?{state:'STARTED',intent:j}:{state:'STARTED',intent:j,claimBasis:basis};
  if(opts.fresh)journal=null;
  let active=opts.committed?next:source,writeCount=0,calcs=0,proofs=0,currentReview=j;
  const io={readJournal:()=>journal,writeJournal:x=>{journal=structuredClone(x);},now:()=>now,
   inspect:()=>({source:active,pending:!!opts.pending,singleWriter:true,controlSha:mode==='RESTAGED'?hash('new lease'):j.controlSha}),
   inspectCommit:x=>active===next?{verified:true,source:next,reviewSha:x.reviewSha,publicationSha:hash('pub'),dates:[d]}:null,
   verifyAdmission:()=>!opts.denied,
   captureClaimBasis:()=>opts.drift?{authoritySha:hash('changed head')}:opts.noBasis?null:basis,
   prepareUncommittedResume:()=>{proofs++;if(opts.noPolicy)return null;if(opts.defer)return {deferred:true};
    return {mode,intent:mode==='LINKED'?j:{...j,reviewSha:hash('new reviewed envelope'),controlSha:hash('new lease'),
     ...(opts.changed?{nextSource:{...next,manifestSha:hash('wrong next')}}:{})}};},
   publish(x,m){writeCount++;currentReview=x;if(opts.fail)throw Error('PRE_COMMIT_INTERRUPTION');active=next;},
   readImpact:()=>({verified:true,source:next,publicationSha:hash('pub'),checks:[{date:d,state:calcs?'VERIFIED':'PENDING',rowsSha:r}]}),
   evaluate:()=>{calcs++;},budget:{scheduled:!opts.manual,mayStart:ms=>!opts.low||ms<240000}};
  const run=(intent=null)=>v._runJointScheduledOutcome734_(d,intent,io);
  return {run,stats:()=>({journal,writeCount,calcs,proofs,currentReview})};
 };
 for(const mode of ['RESTAGED','LINKED']){
  const x=f(mode);assert.equal(x.run().outcome,'PERSISTED_EVALUATION_REQUIRED');
  assert.equal(x.stats().journal.resumeCount,1);assert.equal(x.stats().journal.resumeMode,mode);
  assert.equal(x.stats().journal.resumedFromIntent.reviewSha,j.reviewSha);
  assert.equal(x.run().outcome,'VERIFIED_READBACK');assert.equal(x.run().outcome,'ALREADY_VERIFIED');
  assert.equal(x.stats().writeCount,1);assert.equal(x.stats().calcs,1);assert.equal(x.stats().proofs,1);
 }
 const after=f('RESTAGED',{committed:true});
 assert.equal(after.run().outcome,'VERIFIED_READBACK');assert.equal(after.stats().writeCount,0);assert.equal(after.stats().proofs,0);
 for(const opts of [{legacy:true},{drift:true},{noPolicy:true},{denied:true},{changed:true},{manual:true}]){
  const x=f('RESTAGED',opts);
  assert.equal(x.run().outcome,'WRITE_UNCERTAIN_READ_ONLY_RECONCILIATION');
  assert.equal(x.stats().journal.state,'STARTED');assert.equal(x.stats().writeCount,0);
  if(opts.legacy||opts.drift||opts.manual)assert.equal(x.stats().proofs,0);
 }
 for(const [opts,phase] of [[{low:true},'JOINT_UNCOMMITTED_RESUME_PROOF'],[{defer:true},'JOINT_REVIEW']]){
  const x=f('RESTAGED',opts);assert.equal(x.run().phase,phase);assert.equal(x.stats().writeCount,0);assert.equal(x.stats().journal.resumeCount,undefined);
 }
 const failed=f('RESTAGED',{fail:true});assert.throws(failed.run,/PRE_COMMIT_INTERRUPTION/);
 assert.equal(failed.run().outcome,'WRITE_UNCERTAIN_READ_ONLY_RECONCILIATION');assert.equal(failed.stats().writeCount,1);
 const pending=f('RESTAGED',{pending:true});assert.throws(pending.run,/FENCE/);assert.equal(pending.stats().writeCount,0);
 const fresh=f('LINKED',{fresh:true,fail:true});assert.throws(()=>fresh.run(j),/PRE_COMMIT_INTERRUPTION/);
 assert.deepEqual(fresh.stats().journal.claimBasis,basis);
 const noBasis=f('LINKED',{fresh:true,noBasis:true});assert.equal(noBasis.run(j).outcome,'ADMISSION_HELD_NO_WRITE');assert.equal(noBasis.stats().writeCount,0);
});

test('real scheduled entry rechecks active review, exact predecessor and link before uncommitted resume',()=>{
 const now=Date.parse('2026-12-25T00:00:00Z'),d='2026-12-24',root='confirmed_install_'+cfg.epoch+'_',key=root+'joint_market734_'+d,controlKey=root+'control_ref';
 const fixture=(mode,opts={})=>{
  const v=vm.createContext({});vm.runInContext(readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8'),v);
  v._confirmedInputCanonical_=JSON.stringify;
  const policyRef=ref('joint-year-end-policy-734',hash('policy')),oldRef=ref('publication-review',hash('review')),
   evidenceRef=ref('joint-cash-evidence-734',hash('evidence')),ctl=ref('control',hash('renewed control')),pub=ref('publication',hash('pub'));
  const rows=[[d,'synthetic']],impacts=[{date:d,rowsSha:hash(JSON.stringify(rows))}],proofs={closingPrices:{sha:hash('raw')}},data={synthetic:1},evidence={synthetic:'verified'},sourceObservation={fx:{rawSha:hash('fx')}};
  const j={date:d,policySha:policyRef.sha,reviewSha:oldRef.sha,reviewRef:oldRef,controlSha:hash('old control'),evidenceSha:evidenceRef.sha,
   expectedSource:source,nextSource:next,impacts};
  const p={lane:'YEAR_END_734',rollingPolicy:true,date:d,policyRef,jointEvidenceRef:evidenceRef,controlSha:j.controlSha,expectedSource:source,nextSource:next,impactSha:hash(JSON.stringify(impacts))};
  const old={kind:'publication-review',policyApproval:p,expiresAt:now+(opts.expired?-1:600000),data,evidence,
   expectedSource:source,targets:[{route:'DEVICE',date:d,confirmed:true,source:next,reviewSha:j.evidenceSha}]};
  const records=new Map([[oldRef.sha,old],[evidenceRef.sha,{proofs,sourceObservation}],[ctl.sha,{publicationRef:mode==='LINKED'||opts.wrongLink?pub:null,expiresAt:now+600000}],
   [pub.sha,{sourceReviewRef:opts.wrongLink?ref('publication-review',hash('other')):oldRef,policyApproval:p,expectedSource:source,data,evidence,targetDates:[d],expiresAt:now+600000}]]);
  const policy={ref:policyRef,rolling:true,yearEnd:true,body:{scope:'JOINT_ROLLING_EXACT_SCHEDULED_734',
   unstartedRetryScope:opts.noOptIn?'NONE':'EXACT_REVIEWED_UNSTARTED_TARGET_ONLY',routes:['runPendingTradeSnapshotRebuild','runPortfolioMorningKrxBackfill0845'],
   expiresAt:now+3600000,draft:{targets:[{date:d}]}}};
  let active=source,revision=2,calcs=0,publishes=0,links=0,stages=0,linkedRef=mode==='LINKED'?oldRef:null;
  const current=()=>({head:{revision,sourceGeneration:active.sourceGeneration},source:active,pending:false,snapshotGeneration:1});
  const basis={authoritySha:hash(JSON.stringify(current()))};
  const props=new Map([['confirmed_install_config_v1',JSON.stringify(cfg)],[controlKey,JSON.stringify(ctl)],[key,JSON.stringify({state:'STARTED',intent:j,claimBasis:basis})],
   [root+'joint_rolling_policy_refs','[]']]);
  if(opts.drift)revision++;
  const env={get:k=>props.get(k)??null,set:(k,v)=>props.set(k,v),now:()=>now,projectId:()=>cfg.projectId,hash,withUserLock:fn=>fn()};
  v.Utilities={sleep(){}};
  v._ownerControlRecordGasEnv1680_=()=>env;v._jointCashPolicy734_=()=>null;v._jointOutstandingCashDates734_=()=>[d];
  if(opts.exactDate)v._confirmedC15ExactTask734_=(_e,h,op)=>{assert.equal(h,'runPendingTradeSnapshotRebuild');assert.equal(op,'C_JOINT_DATE');return opts.exactDate;};
  v._jointYearEndPolicy734_=()=>opts.noPolicy?null:policy;v._confirmExistingSnapshotTrigger_=(_c,e)=>assert.equal(e.triggerUid,'natural');
  v._readJointCashRecord734_=(_e,_c,r)=>{assert.ok(records.has(r.sha));return records.get(r.sha);};
  v._verifyJointCashRecord734_=()=>true;
  const authority={inspect:current,io:{lock:fn=>fn(),readState:()=>({rows})}};
  v._confirmedInputGasPort_=()=>({});v._makeConfirmedInputAuthority_=()=>authority;
  const operatingIo={readOwnerCredential:()=>({}),readPublishedImpact:()=>active===next?{source:next,sourceReviewSha:linkedRef.sha,publicationSha:pub.sha,dates:[d]}:null,
   resolveTarget:()=>({date:d,source:next,confirmed:true})};
  const ownerIo={withVerifiedReadFence:fn=>fn(),readOwnerControl:()=>({ownerVerified:true,routeActive:true,newWritersOpen:true,legacyExcluded:true}),
   openExternalBackup:()=>({}),readBackupPolicy:()=>({}),readVerifiedPublication:()=>({receiptSha:pub.sha,expectedSource:source,data,evidence,targetDates:[d]}),verifyPublicationWriteAuthority:()=>{}};
  v._makeConfirmedInstalledOwnerPorts_=()=>({ownerIo,operatingIo});
  v._openConfirmedPortfolioGasRuntime_=()=>({readForDevice:()=>({currentInput:active,checkpoint:1}),readObservationProgress:()=>({source:next,pendingCount:calcs?0:1,verifiedCount:calcs?1:0}),runForDevice:()=>{calcs++;}});
  v._verifiedCurrentJointReadiness734_=()=>{if(opts.wrongLink)throw Error('DEC18_PREVIOUS_IMPACT_UNVERIFIED');return {source};};
  v._prepareJointScheduledLiveCandidate734_=(_e,_cfg,_a,expected,date,_backup,reviewSha,admitted,resumeBasis)=>{
   assert.equal(expected.sha,ctl.sha);assert.equal(date,d);assert.equal(reviewSha,j.reviewSha);assert.equal(admitted.ref.sha,policyRef.sha);assert.equal(resumeBasis.authoritySha,basis.authoritySha);
   return {outcome:'JOINT_YEAR_END_SIX_INPUT_CANDIDATE_NOT_APPROVED',publicationAuthorized:false,date:d,controlSha:ctl.sha,source,
    nextSource:next,impacts,data:opts.changed?{synthetic:2}:data,evidence,proofs,sourceObservation};
  };
  v._stageJointCashScheduledReview734_=(_e,_cfg,p,candidate)=>{
   stages++;assert.equal(p.resumeThrough,old.expiresAt);const newRef=ref('publication-review',hash('restaged'));
   const newIntent={...j,reviewSha:newRef.sha,reviewRef:newRef,controlSha:ctl.sha};
   records.set(newRef.sha,{...old,policyApproval:{...old.policyApproval,controlSha:ctl.sha}});
   return {intent:newIntent};
  };
  v._makeConfirmedFinancialCalculator_=()=>()=>{};
  v._ownerIssueReviewedPublication1680_=(_e,_a,_expected,r)=>{links++;linkedRef=r;return {outcome:'LINKED',linked:true};};
  v._publishConfirmedReviewedInputs_=()=>{publishes++;active=next;revision++;return {outcome:'PERSISTED',source:next};};
  const run=()=>v._ownerExecuteJointScheduledCashGas734_('runPendingTradeSnapshotRebuild',{triggerUid:'natural'},undefined,{mayStart:ms=>ms!==195000||opts.inline!==false});
  return {run,stats:()=>({publishes,links,stages,calcs,journal:JSON.parse(props.get(key))})};
 };
 const linked=fixture('LINKED',{inline:false});assert.equal(linked.run().outcome,'PERSISTED_EVALUATION_REQUIRED');
 assert.equal(linked.stats().links,0);assert.equal(linked.stats().publishes,1);assert.equal(linked.stats().stages,0);
 assert.equal(linked.run().outcome,'VERIFIED_READBACK');assert.equal(linked.run().outcome,'ALREADY_VERIFIED');assert.equal(linked.stats().publishes,1);
 const restaged=fixture('RESTAGED',{inline:false});assert.equal(restaged.run().outcome,'PERSISTED_EVALUATION_REQUIRED');
 assert.equal(restaged.stats().links,1);assert.equal(restaged.stats().publishes,1);assert.equal(restaged.stats().stages,1);
 assert.equal(restaged.run().outcome,'VERIFIED_READBACK');assert.equal(restaged.stats().publishes,1);
 // With a sufficient common budget the actual authenticated owner entry
 // can finish evaluation and readback in the first recovered wake; all
 // same journal/link/admission safeguards remain in effect.
 for(const mode of ['LINKED','RESTAGED']){
  const x=fixture(mode,{inline:true});assert.equal(x.run().outcome,'VERIFIED_READBACK');
  assert.equal(x.stats().publishes,1);assert.equal(x.stats().calcs,1);assert.equal(x.stats().journal.state,'VERIFIED_READBACK');
  assert.equal(x.stats().links,mode==='LINKED'?0:1);assert.equal(x.stats().stages,mode==='LINKED'?0:1);
  assert.equal(x.run().outcome,'ALREADY_VERIFIED');assert.equal(x.stats().publishes,1);assert.equal(x.stats().calcs,1);
 }
 for(const opts of [{drift:true},{expired:true},{noOptIn:true},{noPolicy:true},{changed:true}]){
  const x=fixture('RESTAGED',opts);assert.equal(x.run().outcome,'WRITE_UNCERTAIN_READ_ONLY_RECONCILIATION');
  assert.equal(x.stats().publishes,0);assert.equal(x.stats().links,0);assert.equal(x.stats().stages,0);
 }
 const unrelated=fixture('RESTAGED',{wrongLink:true});assert.throws(unrelated.run,/DEC18_PREVIOUS_IMPACT_UNVERIFIED/);assert.equal(unrelated.stats().publishes,0);
 // Exact C task mismatches must never start or resume another journal.
 const mismatch=fixture('RESTAGED',{exactDate:'2026-12-23'});const rejected=mismatch.run();
 assert.equal(rejected.outcome,'C15_EXACT_DATE_WAIT');assert.equal(rejected.date,'2026-12-23');
 assert.equal(mismatch.stats().publishes,0);assert.equal(mismatch.stats().links,0);assert.equal(mismatch.stats().stages,0);assert.equal(mismatch.stats().calcs,0);
 const exact=fixture('LINKED',{exactDate:d});assert.equal(exact.run().outcome,'VERIFIED_READBACK');
 assert.equal(exact.stats().publishes,1);assert.equal(exact.stats().calcs,1);
});
