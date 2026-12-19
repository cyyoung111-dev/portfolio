import {readFileSync as read} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
const hash=v=>createHash('sha256').update(v).digest('hex'), file=name=>read(new URL(name,import.meta.url),'utf8');
const cfg={projectId:'local-test',epoch:'fixture',cloudAppId:'fixture',packageSha:hash('bundle')};
const c=vm.createContext();
const joint=file('./confirmed-joint-recovery-pilot.gs.txt');
vm.runInContext(file('./confirmed-input-manifest.gs.txt')+'\n'+joint+'\n'+file('./confirmed-source-publication.gs.txt')+'\n'+file('./confirmed-dec16-market-bridge.gs.txt'),c);
const canon=c._confirmedInputCanonical_, date='2026-12-16', first='2026-12-15', midnight=Date.parse('2026-12-17T00:00:00+09:00');
const source=o=>c._confirmedInputManifest_(o,hash).source;
function fixture({changed=false,oldMidnightFailure=false,archiveFailure=false,controlDrift=false,after=1}={}){
 const root='confirmed_install_fixture_',k=root+'joint_auto_closeout_'+date,ctl=root+'control_ref';
 const old={generation:10,calculationVersion:'v1',inputs:Object.fromEntries(['ledger','nav','fundUnits','closingPrices','fx','referenceData'].map(kind=>{
  const data=[[kind,2718]], asOf='2026-12-14';return [kind,{data,asOf,confirmed:true,schema:'schema', origin:'origin',revision:'r1',marketDates:{KRX:asOf,FX:asOf,US:asOf},contentSha:hash(canon(data))}];
 }))};
 const current=structuredClone(old);current.generation+=after;
 current.inputs.ledger.asOf=first;current.inputs.ledger.revision='r2';
 current.inputs.nav.data.push(['NAV',2719]);current.inputs.nav.contentSha=hash(canon(current.inputs.nav.data));
 if(changed){current.inputs.fundUnits.data.push(['fake',100]);current.inputs.fundUnits.contentSha=hash(canon(current.inputs.fundUnits.data));}
 const oldSource=source(old),newSource=source(current),rows=[[first,123]];
 const journal={state:'VERIFIED_READBACK',publicationSha:hash('publish'),verifiedAt:midnight+14*3600000,
  intent:{date:first,expectedSource:oldSource,nextSource:newSource,impacts:[{date:first,rowsSha:hash(canon(rows))}]}};
 const wrap=canon({kind:'input',epoch:cfg.epoch,value:old}),ref={sha:hash(wrap)},payload={schema:1,epoch:cfg.epoch,
  current:{epoch:cfg.epoch,input:ref},objects:[{ref,text:wrap}],evidence:{pending:false}};
 const archiveSha=hash(canon(payload)),name='portfolio-backup-fixture-'+archiveSha+'.json', controlSha=hash('ctl');
 const close={date,source:oldSource,archiveRef:{id:'independent-file-fixture',sha:archiveSha,name},inputObjectSha:ref.sha,capturedAt:midnight-3600000};
 const pin={...cfg,state:'MIDNIGHT_VERIFIED',date,source:oldSource,archiveSha,inputObjectSha:ref.sha,
  startedAt:close.capturedAt,witnessSha:hash('witness'),lastControlSha:hash('lastControl'),
  observedThrough:midnight+(oldMidnightFailure?-1:1000),coveredThrough:midnight+60000};
 const map=new Map([[k,JSON.stringify(close)],[k+'_continuity',JSON.stringify(pin)],[ctl,JSON.stringify({sha:controlSha})]]);
 let calls=0,count=0;
 const env={projectId:()=>cfg.projectId,hash,now:()=>midnight+16*3600000,get:key=>{
  if(key===ctl&&++count>1&&controlDrift)return 'changed';
  return map.get(key)??null;
 }};
 const backup={read:()=>{calls++;return {name,text:canon({archiveSha,payload:archiveFailure?{...payload,extra:1}:payload})};}};
 return {env,old,current,journal,rows,backup,close,controlSha,calls:()=>calls};
}
test('FX replay retains original evidence identity and appends only 12/16 after the verified 12/15',()=>{
 const f=fixture();
 const d0='2026-12-15',d1='2026-12-16',newrow=[d1,'USD',1330];
 f.current.inputs.fx={...f.current.inputs.fx,origin:'KMB_MAR_2026', asOf:d0,
  marketDates:{KRX:null,US:null,FX:d0},data:[[d0,'USD',1320]]};
 f.current.inputs.fx.contentSha=hash(canon(f.current.inputs.fx.data));
 f.journal.intent.nextSource=source(f.current);
 const fx={date:d1,observedSource:source(f.old),rawRef:{sha:hash('raw')},policyRef:{sha:hash('policy')},dateProofRef:{sha:hash('proof')}};
 const raw={target:d1,sourceMode:'KMB_DATED_HTML_MAR_2026',provider:'KMB_MAR_2026',expectedSource:fx.observedSource,
  closed:[],base64:'blob',responseBytes:4,rawSha:hash('blob'),first:d0};
 let planned={status:'APPEND_CANDIDATE_ONLY',candidate:newrow},reads=0,rules=0;
 c._planKmbMarCatchup734_=(_d,data)=>{assert.equal(data[0][0],d0);return planned;};
 c._decodeKmbDatedEnvelope734_=()=>[f.current.inputs.fx.data[0],newrow];
 c._verifyJointRetainedKmb734_=(_e,_cfg,p,current,lockedReader)=>{
  rules++;assert.deepEqual(p.historicalSource,fx.observedSource);assert.equal(current.data.length,1);
  assert.equal(lockedReader(fx.rawRef,'kmb-fx-source'),raw);
 };
 const reader=()=>{reads++;return raw;};
 const io={decodeRaw:x=>x,hashBytes:hash};
 const run=(pin=fx)=>c._previewRetainedDec16FxOnVerifiedAnchor734_(f.env,cfg,f.old,f.current,f.journal,f.rows,pin,reader,io);
 const yes=run();assert.equal(yes.outcome,'FX_EXACT_DAY_REPLAY_CANDIDATE');assert.equal(yes.proof.data[1][0],d1);
 assert.equal(yes.publicationAuthorized,false);assert.equal(reads,1);assert.equal(rules,1);
 assert.equal(run({...fx,observedSource:source(f.current)}).outcome,'FX_CAPTURE_NOT_BOUND');
 assert.equal(reads,1);
 planned={status:'APPEND_BATCH_CANDIDATE_ONLY',candidates:[newrow]};assert.equal(run().outcome,'FX_EXACT_DAY_APPEND_NOT_PROVEN');
 planned={status:'APPEND_CANDIDATE_ONLY',candidate:[d0,'USD',1321]};assert.equal(run().outcome,'FX_EXACT_DAY_APPEND_NOT_PROVEN');
 assert.equal(rules,1);
});

test('CLOSE cross-generation replay validates original identity and actual new anchor against the same bytes',()=>{
 const f=fixture();const d0='2026-12-15', d1='2026-12-16', code='123456', sourceOld=source(f.old);
 f.current.inputs.closingPrices={...f.current.inputs.closingPrices,asOf:d0,marketDates:{KRX:d0,FX:null,US:d0},
  data:[[d0,code,'Registered',57,'','NH_CLOSE']]};
 f.current.inputs.closingPrices.contentSha=hash(canon(f.current.inputs.closingPrices.data));
 f.journal.intent.nextSource=source(f.current);
 const sha=hash('session'),nh=hash('nh');
 const rows=[{date:d1,code,price:58,source:'NH_REGULAR_CLOSE',unadjustedVerified:true,priceType:'REGULAR_CLOSE'}];
 const spec={kind:'CLOSE',date:d1,codes:[code],sessionSha:sha,nhContractSha:nh};
 const record={scope:'SOURCE_COLLECTION_ONLY',confirmed:false,sourceEvidenceVerified:false,outcome:'SOURCE_ONLY',receiptSha:hash('receipt'),planSha:hash('plan'),source:sourceOld,
  job:spec,jobSha:hash(canon(spec)),observedAt:Date.parse(d1+'T19:10:00+09:00'),
  result:{outcome:'SOURCE_ONLY',rows,rowsSha:hash(canon(rows)),retained:[{provider:'NH_REGULAR_CLOSE',date:d1,scope:code,ref:'fixture-only',rawSha:hash('close')}],sessionEvidenceSha:sha,sourceDate:d1,missing:[],blockedStatus:null}};
 const job={kind:'CLOSE',runDate:d1,runDayStatus:'OPEN',calendarEvidenceSha:hash('cal'),targetDate:d1,nhContractSha:nh,nhUnadjustedReviewed:true,session:{date:d1,market:'KRX',status:'OPEN',verified:true,evidenceSha:sha}};
 let anchorPrice=57,reads=0,codeMatch=true;
 c._independentDomesticCloseCodes734_=bundle=>bundle.generation===f.current.generation&&!codeMatch?['555555']:[code];
 c._collectIndependentNhClose734_=(args,ports)=>{
  assert.equal(ports.post('',{iem_cd:code}).text,'close');
  return {outcome:'SOURCE_ONLY',rows:args.date===d1?rows:[{...rows[0],date:d0,price:anchorPrice}],raw:[{rawSha:hash('close')}]};
 };
 c._normalizeIndependentCloseExtract734_=(bundle,extract)=>{
  assert.equal(bundle.generation,f.current.generation); return {kind:'closingPrices',sourceDate:d1,rows:extract.rows};
 };
 const io={hash,hashBytes:hash,decodeRaw:x=>x,readPrivateRaw:()=>{reads++;return 'close';}};
 const run=(r=record)=>c._previewRetainedDec16CloseOnVerifiedAnchor734_(f.old,f.current,f.journal,f.rows,r,job,io);
 assert.equal(run().outcome,'CLOSE_EXACT_DAY_REPLAY_CANDIDATE');assert.equal(reads,1);
 assert.throws(()=>run({...record,source:source(f.current)}),/INDEPENDENT_MARKET_REPLAY_RECEIPT/);
 anchorPrice=56;assert.throws(()=>run(),/INDEPENDENT_MARKET_REPLAY_ANCHOR/);
 codeMatch=false;assert.equal(run().outcome,'CLOSE_BRIDGE_BASELINE_OR_SCOPE');
});

test('immutable domestic lookup binds exact observed plan and declines crossed refs before any replay',()=>{
 const f=fixture(),root='confirmed_install_fixture_',target='2026-12-16';
 const planRef={sha:hash('approved-plan')},policyRef={sha:hash('current-policy')};
 const plan={ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',expiresAt:midnight+86400000,jobs:[{
  kind:'CLOSE',handler:'runDailyPortfolioClose1900',runDate:target,targetDate:target,runDayStatus:'OPEN',
  session:{date:target,market:'KRX',status:'OPEN',verified:true,evidenceSha:hash('session')},nhUnadjustedReviewed:true,
  nhContractSha:hash('nh'),calendarEvidenceSha:hash('calendar')
 }]};
 const spec={kind:'CLOSE',date:target,codes:['123456'],sessionSha:hash('session'),nhContractSha:hash('nh')},jobSha=hash(canon(spec));
 const record={job:spec,jobSha,source:source(f.old),planSha:planRef.sha,observedAt:midnight-6*3600000,
  outcome:'SOURCE_ONLY',scope:'SOURCE_COLLECTION_ONLY',confirmed:false,sourceEvidenceVerified:false};
 const receiptRef={sha:hash('receipt')};
 const refs=new Map([[root+'market_source_plan_ref',JSON.stringify(planRef)],[root+'joint_cash_policy_ref',JSON.stringify(policyRef)],[root+'market_source_'+jobSha,JSON.stringify(receiptRef)]]);
 const env={...f.env,get:k=>refs.get(k)??null};
 c._independentDomesticCloseCodes734_=()=>['123456'];
 c._readJointCashRecord734_=(_,__,r,k)=>{assert.ok(r.sha===planRef.sha||r.sha===receiptRef.sha);return k==='market-source-plan'?plan:record};
 c._jointCashPolicy734_=(_,__,r,at,historical)=>({ref:policyRef,body:{planSha:planRef.sha}});
 let replays=0;const saved=c._previewRetainedDec16CloseOnVerifiedAnchor734_;
 c._previewRetainedDec16CloseOnVerifiedAnchor734_=(_o,_n,_j,_r,e,job)=>{
  replays++;assert.equal(e.receiptSha,receiptRef.sha);assert.equal(e.source.manifestSha,source(f.old).manifestSha);
  assert.equal(e.observedAt,record.observedAt);assert.equal(job.calendarEvidenceSha,hash('calendar'));
  return {outcome:'CLOSE_EXACT_DAY_REPLAY_CANDIDATE',replay:{reviewSha:hash('replay')}};
 };
 const run=()=>c._resolveDec16OriginalDomestic734_(env,cfg,f.old,f.current,f.journal,f.rows,{});
 try{
  const good=run();assert.equal(good.outcome,'CLOSE_ORIGINAL_AND_CURRENT_ANCHOR_VERIFIED');assert.equal(good.publicationAuthorized,false);
  assert.equal(replays,1);record.planSha=hash('wrong-plan');assert.equal(run().outcome,'CLOSE_ORIGINAL_POLICY_NOT_BOUND');
  assert.equal(replays,1);record.planSha=planRef.sha;record.jobSha=hash('not-the-job');
  assert.equal(run().outcome,'CLOSE_ORIGINAL_RECEIPT_SCOPE');assert.equal(replays,1);
 }finally{c._previewRetainedDec16CloseOnVerifiedAnchor734_=saved;}
});

test('new market-only archive read recovers the exact predecessor without running the nonmarket verifier',()=>{
 const f=fixture(),saved=c._verifyJointCloseoutArchive734_;
 c._verifyJointCloseoutArchive734_=()=>{throw Error('Unexpected duplicate nonmarket verification')};
 try{
  const r=c._readDec16ArchivedReplayInput734_(f.env,cfg,f.backup,f.close,source(f.old));
  assert.equal(source(r).manifestSha,source(f.old).manifestSha);
  assert.equal(f.calls(),1);
  assert.throws(()=>c._readDec16ArchivedReplayInput734_(f.env,cfg,f.backup,f.close,source(f.current)),/DEC16_MARKET_ARCHIVE_REF/);
  assert.equal(f.calls(),1);
  const broken=fixture({archiveFailure:true});
  assert.throws(()=>c._readDec16ArchivedReplayInput734_(broken.env,cfg,broken.backup,broken.close,source(broken.old)),/DEC16_MARKET_ARCHIVE_HASH/);
 }finally{c._verifyJointCloseoutArchive734_=saved;}
});
