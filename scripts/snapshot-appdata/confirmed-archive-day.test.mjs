import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fixture as xls} from './confirmed-owner-kmb-collector.test.mjs';
const ctx=vm.createContext({});
for(const file of ['confirmed-input-manifest','confirmed-input-authority','confirmed-portable-backup','independent-writer-gate','confirmed-financial-calculator',
 'confirmed-owner-kmb-collector','confirmed-owner-fx-publication734','confirmed-source-publication','confirmed-archive-day'])
 vm.runInContext(readFileSync(new URL('./'+file+'.gs.txt',import.meta.url),'utf8'),ctx);
const hash=s=>createHash('sha256').update(s).digest('hex'),sha=x=>hash(ctx._confirmedInputCanonical_(x));
const date='2026-12-18',prev='2026-12-17',now=Date.parse('2026-12-21T06:00Z');
const credential=hash('fixture'),identity={epoch:'fixture-archive',projectId:'test',cloudAppId:'test',packageSha:hash('package')};
const cfg={...identity,credentialSha:hash(credential),legacyCredentialSha:hash('legacy')};
function setup(edit=()=>{},staleNonmarket=false){
 const codes=Array.from({length:37},(_,i)=>String(100000+i));
 const funds=['F00001','F00002'],providers=['HANWHA_2045_CRPE','KB_VALUE_ST'];
 const schemas={ledger:'trade-rows-v2',nav:'fund-nav-rows-v1',fundUnits:'fund-unit-rows-v1',
  closingPrices:'price-history-rows-v1',fx:'fx-history-rows-v2',referenceData:'code-settings-v1'};
 const data={
  referenceData:{settings:{},codeRows:[...codes,...funds,'NVDA'].map(k=>[k,k,funds.includes(k)?'펀드':'주식','',...(k==='NVDA'?['USD','US']:['KRW','KRX'])])},
  ledger:[codes[0],...funds,'NVDA'].map(k=>[prev,'buy','',k,k,1,1000,funds.includes(k)?'펀드':'주식','',0,'','','','trade-'+k]),
  closingPrices:[...codes.map(k=>[prev,k,k,120,'','NH_CLOSE']),[prev,'NVDA','NVDA',2,'','NH_CLOSE']],
  fundUnits:funds.map((k,i)=>[k,k,providers[i],prev,1000,'']),
  nav:funds.map((k,i)=>[prev,k,k,1000,prev,1000,1000,'',providers[i]]),fx:[[prev,'USD',1400,'KMB','MAR_2026']]};
 const base={generation:10,calculationVersion:'gas-history-source-954fd4ae-r2',inputs:{}};
 for(const [k,v] of Object.entries(data))base.inputs[k]={schema:schemas[k],confirmed:true,data:v,contentSha:sha(v),
  revision:'test',origin:'test',asOf:staleNonmarket?prev:date,marketDates:{KRX:prev,US:prev,FX:prev}};
 const source=b=>ctx._confirmedInputManifest_(b,hash).source,expectedSource=source(base);
 const original={...base,generation:9},files={},pins={},raw={};
 function put(kind,obj){
  const text=JSON.stringify({...identity,kind,...obj}),sha=hash(text),id='fixture-'+sha,name='portfolio-owner-fixture-archive-'+kind+'-'+sha+'.json';
  files[id]={text,name};return {id,name,sha};
 }
 const sessionSha=hash('session'),nhContractSha=hash('nh'),calendarEvidenceSha=hash('calendar'),controlSha=hash('control');
 const job={kind:'CLOSE',date,codes,sessionSha,nhContractSha},jobSha=sha(job);
 const observedAt=Date.parse(date+'T10:00Z'),expiresAt=now+60000;
 const planRef=put('market-source-plan',{scope:'SOURCE_COLLECTION_ONLY',ownerReviewed:true,expiresAt:observedAt+1000,
  jobs:[{kind:'CLOSE',targetDate:date,runDate:date,runDayStatus:'OPEN',handler:'runDailyPortfolioClose1900',
   calendarEvidenceSha,nhContractSha,nhUnadjustedReviewed:true,session:{date,status:'OPEN',market:'KRX',verified:true,evidenceSha:sessionSha}}]});
 const rows=codes.map(code=>({date,code,price:123,priceType:'REGULAR_CLOSE',unadjustedVerified:true,source:'NH_REGULAR_CLOSE'}));
 const retained=codes.map(scope=>{
  raw[scope]=JSON.stringify({Output_0:['17','18'].map((d,i)=>({bsop_date:'26/12/'+d,iem_cd:scope,stck_clpr:String(120+i*3)}))});
  return {provider:'NH_REGULAR_CLOSE',scope,date,rawSha:hash(raw[scope]),ref:scope};
 });
 const receiptRef=pins['market_source_'+jobSha]=put('market-source-result',{scope:'SOURCE_COLLECTION_ONLY',source:source(original),
  planSha:planRef.sha,job,jobSha,observedAt,outcome:'SOURCE_ONLY',confirmed:false,sourceEvidenceVerified:false,
  result:{outcome:'SOURCE_ONLY',sourceDate:date,sessionEvidenceSha:sessionSha,blockedStatus:null,rows,missing:[],rowsSha:sha(rows),retained}});
 const nav={};
 raw.F00001=JSON.stringify({list:[{wkdate:date,price:'1200',adjustedPrice:'9999'}]});
 raw.F00002=JSON.stringify([{gijunYmd:'20261218',gijunGa:1300}]);
 for(const code of funds){
  const v=ctx._collectIndependentNavPrimary734_({code,from:date,to:date,today:'2026-12-21',closed:[]},
   {hash,hashBytes:hash,get:()=>({bytes:raw[code],text:raw[code],status:200})});
  nav[code]={ref:code,date,status:200,observedAt:now,url:v.sourceUrl,provider:v.provider,classId:v.classId,rawSha:v.rawSha};
 }
 const bytes=xls(false,false,[['2026/12/17',1400],['2026/12/18',1410]]);
 const common={expectedSource,calendarEvidenceSha,observedAt:new Date(now).toISOString(),rawSha:hash(bytes)};
 const fxRef=put('kmb-fx-source',{...common,scope:'KMB_MAR_SOURCE_ONLY',provider:'KMB_MAR_2026',sourceMode:'KMB_PERIOD_MAR_2026',
  sourceUrl:'https://www.kmbco.com/kor/rate/exchange_rate_excel.do?dType=USD&sDate='+prev+'&eDate='+date,
  target:date,first:prev,httpStatus:200,closed:[],base64:bytes.toString('base64'),responseBytes:bytes.length});
 pins['backup_standalone_'+fxRef.sha]=fxRef;
 const fxApprovalRef=put('joint-fx-application-734',{...common,ownerReviewed:true,scope:'HISTORICAL_KMB_EXACT_DATE_734',
  effectiveDate:date,sourceDate:date,rawRef:fxRef,controlSha,closeoutEvidenceSha:hash('closeout'),calendarStatus:'OPEN',expiresAt});
 const p={date,scope:'ARCHIVE_REPLAY_ONLY',ownerReviewed:true,expiresAt,controlSha,codeCount:37,expectedSource,planRef,receiptRef,nav,fxRef,fxApprovalRef};
 edit(p,raw);
 pins['archive_day_'+date]=put('archive-day-734',p);
 const env={hash,now:()=>now,projectId:()=>cfg.projectId,readAppData:r=>files[r.id],get:k=>JSON.stringify(pins[k.replace('confirmed_install_fixture-archive_','')])};
 let bundle=base,joint=null,locked=false,state={epoch:cfg.epoch,schema:1,generation:1,digest:hash('[]'),source:expectedSource,rows:[],journal:[]};
 const seedBundle={...base,generation:1},epoch=cfg.epoch;
 state.source=source(seedBundle);
 const seedState=structuredClone(state);
 function backup(){
  const objects={};
  function wrap(kind,value){
   const seq=value.generation,text=JSON.stringify({epoch,kind,seq,value}),sha=hash(text);
   const name='portfolio-confirmed-'+epoch+'-'+kind+'-'+seq+'-'+sha+'.json';
   objects[sha]={name,text};return {id:sha,name,sha,seq};
  }
  const seed={epoch,revision:1,input:wrap('input',seedBundle),snapshot:wrap('snapshot',seedState)};
  const current={epoch,revision:base.generation+state.generation-1,input:wrap('input',base),snapshot:wrap('snapshot',state)};
  const deny=()=>assert.fail('read-only backup');
  const authority=ctx._makeConfirmedInputAuthority_({hash,bytes:s=>s.length,lock:fn=>fn(),getPending:()=>null,
   getHead:()=>current,readObject:r=>objects[r.id],createObject:deny,setPending:deny,setHead:deny},{epoch,maxObjectBytes:1000000});
  const archive=authority.exportBackup(seed,current),sha=archive.archiveSha;
  io.fixtureStore={objects,current,seed};
  io.archiveRef={id:sha,sha,name:'portfolio-backup-'+epoch+'-'+sha+'.json'};
  io.backup={read:()=>({name:io.archiveRef.name,text:JSON.stringify(archive)})};
 }
 const io={credential,raw:{hash,hashBytes:hash,readPrivateRaw:k=>raw[k],decodeRaw:x=>x},codec:{hashBytes:hash,decodeRaw:s=>Buffer.from(s,'base64')},
  readBase:s=>s.sourceGeneration===9?original:base,readJoint:()=>joint,inspectAuthority:()=>({pending:false,singleWriter:true,controlSha:joint?hash('next'):controlSha,verifiedJointControlSha:hash('next')}),
  readVerifiedRestore:()=>({archiveRef:io.archiveRef,proof:io.proof,restored:io.proof}),readVerifiedApproval:(d,action)=>({action,archiveSha:io.archiveRef.sha,controlSha:io.inspectAuthority().controlSha,proof:io.proof,notBefore:now,expiresAt}),
  publishJointLocked(b,binding){assert.ok(locked);assert.equal(joint,null);bundle=b;joint=binding;},
  store:{hash,readState:()=>state,readCommittedInputs:()=>bundle,
   lock(fn){assert.ok(!locked);locked=true;try{return fn();}finally{locked=false;}},
   publish(before,next){assert.ok(locked);assert.equal(before,state);state=next;}}};
 const run=(stage,d=date)=>ctx._resumeArchiveDay734_(env,cfg,d,stage,io);
 return {io,env,raw,pins,run,put,files,state:()=>state,prepare(){backup();io.proof=run('preview').proof;return run('preflight');}};
}
test('expired collection plan, two input generations, 37 NH, exact NAV and BIFF8 KMB through real calculator and Writer',()=>{
 const f=setup();
 assert.equal(f.prepare().status,'READY');
 assert.equal(f.run('publish').status,'INPUT_COMMITTED');
 assert.equal(f.run('preflight').status,'INPUT_COMMITTED');
 assert.equal(f.run('save').readbackVerified,true);
 const data=Object.fromEntries(f.state().rows.map(r=>[r[1],Array.from(r.slice(7,10))]));
 assert.deepEqual(data,{'100000':[123,-877,-87.7],F00001:[1200,200,20],F00002:[1300,300,30],NVDA:[2820,1820,182]});
 assert.equal(f.run('save').status,'ALREADY_SAVED');
 assert.equal(f.state().generation,2);
});
test('actual 12/17 asOf for six inputs requires non-market coverage before calculating 12/18',()=>{
 const f=setup(()=>{},true),prior=f.io.readBase({sourceGeneration:10});
 assert.throws(()=>f.run('preview'),/NONMARKET_COVERAGE/);
 const components=Object.fromEntries(['ledger','fundUnits','referenceData'].map(k=>[k,prior.inputs[k].contentSha]));
 const valid={date,source:ctx._confirmedInputManifest_(prior,hash).source,components,proofSha:hash('verified closeout')};
 f.io.readNonmarketCoverage=()=>({...valid,components:{...components,ledger:hash('wrong')}});
 assert.throws(()=>f.run('preview'),/NONMARKET_COVERAGE/);
 f.io.readNonmarketCoverage=()=>({...valid,date:prev});
 assert.throws(()=>f.run('preview'),/NONMARKET_COVERAGE/);
 f.io.readNonmarketCoverage=()=>valid;
 f.prepare(); const candidate=ctx._archiveDayCandidate734_(f.env,cfg,date,f.io);
 for(const k of Object.keys(components)){
  assert.equal(candidate.bundle.inputs[k].asOf,date);
  assert.equal(candidate.bundle.inputs[k].contentSha,prior.inputs[k].contentSha);
  assert.equal(candidate.bundle.inputs[k].revision,'archive-continuity:'+valid.proofSha);
 }
 assert.equal(f.run('publish').status,'INPUT_COMMITTED');
 assert.equal(f.run('save').readbackVerified,true);
 assert.equal(f.run('save').status,'ALREADY_SAVED');
});
test('no fallback for missing, altered, wrong class, wrong date or unpinned evidence',()=>{
 for(const [edit,reason] of [
  [(_,r)=>delete r.F00002,/NAV_RAW/],
  [(_,r)=>r.F00001+=' ',/NAV_RAW/],
  [(_,r)=>r['100036']+=' ',/RAW_HASH/],
  [p=>p.nav.F00001.classId='other',/NAV_PROVIDER/],
  [p=>p.nav.F00002.date=prev,/NAV_RAW/],
  [p=>p.fxRef.sha=hash('wrong'),/EVIDENCE_REF/],
  [p=>p.expiresAt=now,/PIN/],
  [p=>p.codeCount=36,/NH/]
 ]){
  const f=setup(edit);assert.throws(()=>f.prepare(),reason);assert.equal(f.state().generation,1);
 }
 const f=setup();delete f.pins[Object.keys(f.pins).find(k=>k.startsWith('backup_standalone'))];
 assert.throws(()=>f.prepare(),/RAW_PIN/);
});
test('reject old backup, mismatched restore date, concurrent writer and expired consent',()=>{
 const f=setup();f.prepare();
 const restore=f.io.readVerifiedRestore;
 f.io.readVerifiedRestore=()=>({...restore(),proof:{...f.io.proof,base:{...f.io.proof.base,sourceGeneration:9}}});
 assert.throws(()=>f.run('publish'),/RESTORE/);
 f.io.readVerifiedRestore=()=>({...restore(),restored:{...f.io.proof,date:prev}});
 assert.throws(()=>f.run('publish'),/RESTORE/);
 f.io.readVerifiedRestore=restore;
 const inspect=f.io.inspectAuthority;
 f.io.inspectAuthority=()=>({...inspect(),singleWriter:false});
 assert.throws(()=>f.run('publish'),/CONTROL/);
 f.io.inspectAuthority=inspect;
 f.run('publish');
 const approval=f.io.readVerifiedApproval;
 f.io.readVerifiedApproval=(...args)=>({...approval(...args),expiresAt:now});
 assert.throws(()=>f.run('save'),/AUTHORITY/);
 assert.equal(f.state().generation,1);
});
test('raw close responses are read once per candidate, freshly re-read at the locked commit',()=>{
 const f=setup(),read=f.io.raw.readPrivateRaw;let reads=0;
 f.io.raw.readPrivateRaw=k=>{if(/^\d{6}$/.test(k))reads++;return read(k);};
 f.run('preview');assert.equal(reads,37);
 f.prepare();const before=reads;
 const restore=f.io.readVerifiedRestore;
 let changed=false;
 f.io.readVerifiedRestore=()=>{if(!changed){changed=true;f.raw['100036']+=' ';}return restore();};
 assert.throws(()=>f.run('publish'),/RAW_HASH/);
 assert.ok(reads>before+37);assert.equal(f.state().generation,1);
});
test('locked final replay detects a changed NAV after initial preflight',()=>{
 const f=setup();f.prepare();f.run('publish');
 const check=f.io.readVerifiedRestore;
 f.io.readVerifiedRestore=()=>{f.raw.F00002+=' ';return check();};
 assert.throws(()=>f.run('save'),/NAV_RAW/);
 assert.equal(f.state().generation,1);
});
test('resume lost publication and snapshot acknowledgements without a second commit',()=>{
 const f=setup();f.prepare();
 const publish=f.io.publishJointLocked,save=f.io.store.publish;
 f.io.publishJointLocked=(...a)=>{publish(...a);throw Error('lost joint');};
 assert.throws(()=>f.run('publish'),/lost joint/);
 assert.equal(f.run('publish').status,'INPUT_COMMITTED');
 f.io.store.publish=(...a)=>{save(...a);throw Error('lost snapshot');};
 assert.throws(()=>f.run('save'),/lost snapshot/);
 delete f.pins['archive_day_'+date];
 assert.equal(f.run('save').status,'ALREADY_SAVED');
 assert.equal(f.state().generation,2);
});
test('12/17 authenticated receipt and rows skip before archive access, incomplete evidence holds',()=>{
 const f=setup(),s=f.state(),source=ctx._confirmedInputManifest_(f.io.readBase({sourceGeneration:10}),hash).source;
 const rows=[[prev,'100000','Domestic',1,100,100,120,120,20,20,'NH_CLOSE','']];
 ctx._makeConfirmedInputSnapshotWriter_(f.io.store,cfg).dispatch({epoch:cfg.epoch,credential,source,action:'save',
  expectedGeneration:s.generation,expectedDigest:s.digest,eventId:ctx._confirmedInputWorkKey_(cfg.epoch,'DAILY_CLOSE',prev,source,hash),
  batch:[{date:prev,confirmed:true,rows}]});
 assert.equal(f.run('save',prev).status,'ALREADY_SAVED');
 const digest=f.state().digest;
 f.prepare();f.run('publish');f.run('save');
 assert.equal(hash(JSON.stringify(f.state().rows.filter(r=>r[0]===prev))),digest);
 f.state().journal[0].batchSha=hash('mismatch');
 assert.throws(()=>f.run('save',prev),/PARTIAL_SNAPSHOT/);
});
test('portable archive corruption and missing durable joint evidence both block the Writer',()=>{
 const f=setup();f.prepare();
 const read=f.io.backup.read;
 f.io.backup.read=()=>{
  const file=read(),archive=JSON.parse(file.text);archive.payload.objects[0].text+=' ';
  return {...file,text:JSON.stringify(archive)};
 };
 assert.throws(()=>f.run('publish'),/ARCHIVE_HASH/);
 f.io.backup.read=read;
 f.run('publish');f.io.readJoint=()=>null;
 assert.throws(()=>f.run('save'),/DRIFT/);
 assert.equal(f.state().generation,1);
});
function attachRecords(f){
 const key='archive_day_'+date+'_';
 const {env,io,files,pins,put}=f;
 for(const sourceGeneration of [9,10]){
  const value=io.readBase({sourceGeneration}),seq=value.generation;
  const source=ctx._confirmedInputManifest_(value,hash).source;
  const text=JSON.stringify({epoch:cfg.epoch,kind:'input',seq,value}),sha=hash(text);
  const name='portfolio-confirmed-'+cfg.epoch+'-input-'+seq+'-'+sha+'.json';
  files[sha]={name,text};pins[key+'input_'+source.manifestSha]={id:sha,name,seq,sha};
 }
 const proof=io.proof;
 function pin(action,extra={}){
  pins[key+action]=put('archive-day-'+action+'-734',{date,action,scope:'EXACT_ARCHIVE_DAY_734',
   ownerReviewed:true,reviewedAt:now,proof,...(action==='restore'?{...io.readVerifiedRestore(date),readbackVerified:true}:
    {controlSha:hash(action==='save'?'next':'control'),archiveSha:io.archiveRef.sha,notBefore:now,expiresAt:now+5000}),...extra});
 }
 for(const action of ['restore','publish','save'])pin(action);
 Object.assign(io,ctx._archiveDayEvidencePorts734_(env,cfg,date));
 return {pin,key};
}
test('immutable native input and separate pinned owner records drive both guarded stages',()=>{
 const f=setup();f.prepare();const {key}=attachRecords(f);
 assert.equal(f.run('preflight').status,'READY');
 assert.throws(()=>f.io.readVerifiedApproval(prev,'save'),/ACTION/);
 const save=f.pins[key+'save'];
 f.pins[key+'save']=f.pins[key+'publish'];
 f.run('publish');
 assert.throws(()=>f.run('save'),/EVIDENCE_REF/);
 f.pins[key+'save']=save;
 assert.equal(f.run('save').readbackVerified,true);
});
test('missing base, changed input bytes, stale and revoked pins fail closed',()=>{
 const f=setup();f.prepare();const {key,pin}=attachRecords(f);
 const k=key+'input_'+f.io.proof.base.manifestSha,ref=f.pins[k];
 delete f.pins[k];assert.throws(()=>f.run('preview'),/MISSING/);
 f.pins[k]=ref;
 const file=f.files[ref.id];file.text+=' ';assert.throws(()=>f.run('preview'),/DIGEST/);
 file.text=file.text.trimEnd();
 pin('publish',{expiresAt:now});assert.throws(()=>f.run('publish'),/WINDOW/);
 pin('publish',{ownerReviewed:false});assert.throws(()=>f.run('publish'),/REVIEW/);
 pin('publish');
 const read=f.env.readAppData;
 f.env.readAppData=r=>{if(r.id===ref.id)delete f.pins[k];return read(r);};
 assert.throws(()=>f.run('publish'),/DRIFT/);
 assert.equal(f.state().generation,1);
});
function jointFixture(){
 const f=setup();f.prepare();attachRecords(f);
 const {io,env}=f,{objects,current}=io.fixtureStore;
 let head=current,pending=null,locked=false;
 const events=[];
 const port={hash,bytes:s=>s.length,lock:fn=>{
  assert.equal(locked,false);locked=true;
  try{return fn();}finally{locked=false;}
 },getHead:()=>structuredClone(head),getPending:()=>pending,
 setPending:v=>{assert.ok(locked);pending=v;},
 readObject:r=>objects[r.id],createObject(name,text){
  assert.ok(locked);
  const id=hash(text);objects[id]={name,text};return {name,id};
 },setHead:v=>{
  assert.ok(locked);head=v;events.push(v);
  if(f.lost)throw Error('LOST_HEAD_RESPONSE');
 }};
 const inspect=()=>({pending:false,singleWriter:true,controlSha:hash(head.archiveDay734?'next':'control'),verifiedJointControlSha:hash('next')});
 Object.assign(io,ctx._archiveDayJointPorts734_(env,{...cfg,maxObjectBytes:1000000},date,port,inspect));
 return {...f,port,events,lose:()=>{f.lost=true;}};
}
test('actual input authority publishes one head with receipt and preserves it across snapshot CAS',()=>{
 const f=jointFixture();
 assert.throws(()=>f.io.publishJointLocked({},{}),/LOCK_OR_BINDING/);
 assert.equal(f.run('publish').status,'INPUT_COMMITTED');
 assert.equal(f.events.length,1);
 assert.equal(f.events[0].archiveDay734.inputSha,f.events[0].input.sha);
 assert.equal(f.run('publish').status,'INPUT_COMMITTED');
 assert.equal(f.run('save').readbackVerified,true);
 assert.equal(f.events.length,2);
 assert.equal(f.events[1].archiveDay734.sha,f.events[0].archiveDay734.sha);
 assert.equal(f.run('save').status,'ALREADY_SAVED');
});
test('timeout after pointer write holds pending without retry or cleanup',()=>{
 const f=jointFixture();f.lose();
 assert.throws(()=>f.run('publish'),/LOST_HEAD_RESPONSE/);
 assert.ok(f.port.getHead().archiveDay734);
 assert.throws(()=>f.run('publish'),/UNRESOLVED/);
 assert.throws(()=>f.run('save'),/UNRESOLVED/);
 assert.ok(f.port.getPending());
 assert.equal(f.events.length,1);
});
test('existing scheduled journal blocks archive publication',()=>{
 const f=jointFixture();f.pins['joint_market734_'+date]={pending:true};
 assert.throws(()=>f.run('publish'),/UNRESOLVED/);
 assert.equal(f.events.length,0);
});
test('expiry during object creation blocks both head changes and leaves pending for reconciliation',()=>{
 for(const stage of ['publish','save']){
  const f=jointFixture();
  if(stage==='save')f.run('publish');
  const before=f.events.length,read=f.io.readVerifiedApproval;
  f.io.readVerifiedApproval=(...args)=>{
   if(f.port.getPending())f.env.now=()=>now+5001;
   return read(...args);
  };
  assert.throws(()=>f.run(stage),/WINDOW/);
  assert.equal(f.events.length,before);
  assert.ok(f.port.getPending());
 }
});

function installedArchiveFixture(){
 const f=jointFixture();
 const key='archive_day_'+date+'_save';
 const ref=f.pins[key];
 f.pins[key]=f.put('archive-day-save-734',{...JSON.parse(f.files[ref.id].text),controlSha:hash('control')});
 const settings={...cfg,maxObjectBytes:1000000};
 let lease=false,legacyExcluded=true,link=null,controlSha=hash('control'),backupReads=0,backupLookups=0,backupFound=true,writesOpen=true;
 f.pins.control_ref={sha:controlSha};
 const assertLease=()=>assert.equal(lease,true);
 const ownerIo={
  withVerifiedReadFence(fn){assert.equal(lease,false);lease=true;try{return fn();}finally{lease=false;}},
  readOwnerControl(){assertLease();return {ownerVerified:true,epoch:cfg.epoch,projectId:cfg.projectId,
   packageSha:cfg.packageSha,purpose:'CONFIRMED_PRODUCTION',routeActive:true,newWritersOpen:writesOpen,legacyExcluded};},
  readLinkedPublication(){assertLease();return link;},
  readBackupPolicy(){assertLease();return {folderId:'verified-owner-folder',seed:f.io.fixtureStore.seed};},
  openExternalBackup(policy){
   assertLease();assert.equal(policy.folderId,'verified-owner-folder');
   return {findFinancialArchive(epoch,sha){assertLease();assert.equal(epoch,cfg.epoch);assert.equal(sha,f.io.archiveRef.sha);backupLookups++;return backupFound?f.io.archiveRef:null;},read(ref,verifyVersion){assertLease();assert.equal(verifyVersion,true);assert.equal(ref.sha,f.io.archiveRef.sha);
    backupReads++;return f.io.backup.read(ref);},create(){assert.fail('No create on backup port');}};
  }
 };
 const ports={cfg:settings,ownerIo,operatingIo:{readOwnerCredential(){assertLease();return credential;}}};
 const run=stage=>ctx._runConfirmedArchivedDecember18_734_(f.env,ports,f.port,f.io.raw,f.io.codec,stage);
 return {...f,ports,run,reads:()=>backupReads,lookups:()=>backupLookups,missingBackup:()=>{backupFound=false;},block:()=>{legacyExcluded=false;},
  renew:()=>{controlSha=hash('renewed-control');f.pins.control_ref={sha:controlSha};},
  link:()=>{link={expectedSource:{sourceGeneration:f.port.getHead().input.seq}};},
  pause:()=>{writesOpen=false;}};
}

test('installed owner path goes from no-write preview to one atomically verified 12/18 save',()=>{
 const f=installedArchiveFixture();
 assert.equal(f.run('preview').status,'CANDIDATE');
 assert.equal(f.events.length,0);
 assert.equal(f.reads(),0);
 assert.equal(f.run('preflight').status,'READY');
 assert.equal(f.events.length,0);
 assert.equal(f.run('publish').status,'INPUT_COMMITTED');
 assert.equal(f.events.length,1);
 assert.equal(f.port.getPending(),null);
 assert.equal(f.run('save').readbackVerified,true);
 assert.equal(f.events.length,2);
 assert.equal(f.run('save').status,'ALREADY_SAVED');
 assert.equal(f.events.length,2);
 assert.ok(f.reads()>=3);
});

test('exact durable consent refreshes permits after control renewal before publish and before save, without altering financial proof',()=>{
 const f=installedArchiveFixture(),prefix='confirmed_install_'+cfg.epoch+'_',key='archive_day_'+date;
 const read=ref=>JSON.parse(f.files[ref.id].text);
 const old=f.pins[key],p=read(old);
 // Setup a real immutable original control and reviewed FX application.
 const recordControl=(n,expiresAt)=>f.put('control',{ownerReviewed:true,mode:'CONFIRMED',routeActive:true,writesOpen:true,expiresAt,nonce:n});
 const original=recordControl('original',now+60000),renewed=recordControl('renewed-before-publish',now+1800000),renewedAgain=recordControl('renewed-before-save',now+2400000);
 const oldFx=read(p.fxApprovalRef),fxApprovalRef=f.put('joint-fx-application-734',{...oldFx,controlSha:original.sha});
 const fixedLink=f.put('archive-day-734',{...p,controlSha:original.sha,fxApprovalRef});
 f.pins[key]=fixedLink;
 // The candidate source digest changes only because this fixture creates a
 // new archive reference. A real renewal must keep that reference unchanged.
 const candidate=ctx._archiveDayCandidate734_(f.env,cfg,date,f.io);
 const proof={...candidate.binding,head:f.io.proof.head};
 const restoreRef=f.put('archive-day-restore-734',{...read(f.pins[key+'_restore']),proof,restored:proof});
 f.pins[key+'_restore']=restoreRef;
 delete f.pins[key+'_publish'];delete f.pins[key+'_save'];
 f.pins['joint_auto_closeout_'+date]={archiveRef:{sha:oldFx.closeoutEvidenceSha}};
 const consent=f.put('archive-day-consent-734',{scope:'ARCHIVE_EXACT_RECOVERY_CONSENT_734',ownerReviewed:true,date,approvalReceipt:'review-fixture',reviewedAt:now,expiresAt:now+3600000,scheduledRecoveryScope:'EXACT_REVIEWED_EXPIRED_TARGET_734',scheduledHandler:'runPendingTradeSnapshotRebuild',linkRef:fixedLink,restoreRef,proof,backupSha:f.io.archiveRef.sha});
 f.pins[key+'_consent']=consent;
 const get=f.env.get;f.env.get=k=>get(k)??null;
 f.env.find=name=>Object.entries(f.files).filter(([,x])=>x.name===name).map(([id,x])=>({id,name:x.name}));
 let created=[];
 f.env.create=(name,text)=>{const id='fixture-'+hash(text);f.files[id]={name,text};created.push(name);return {id,name};};
 f.env.set=(k,v)=>{assert.ok(k.startsWith(prefix));f.pins[k.slice(prefix.length)]=JSON.parse(v);};
 f.env.now=()=>now+90000; // original FX and archive expired
 f.pins.control_ref=renewed;
 const held=f.pins[key+'_consent'];
 f.pins[key+'_consent']=f.put('archive-day-consent-734',{...read(consent),expiresAt:now+80000});
 assert.throws(()=>f.run('publish'),/EXECUTION_CONSENT/);assert.equal(f.events.length,0);assert.equal(created.length,0);
 f.pins[key+'_consent']=f.put('archive-day-consent-734',{...read(consent),proof:{...proof,rowsSha:hash('modified candidate')}});
 assert.throws(()=>f.run('publish'),/EXECUTION_PROOF/);assert.equal(f.events.length,0);assert.equal(created.length,0);
 f.pins[key+'_consent']=held;
 const paused=f.put('control',{ownerReviewed:true,mode:'STAGED',routeActive:false,writesOpen:false,expiresAt:now+1800000});
 f.pins.control_ref=paused;
 assert.throws(()=>f.run('publish'),/EXECUTION_CONTROL_SCOPE/);assert.equal(f.events.length,0);assert.equal(created.length,0);
 f.pins.control_ref=renewed;
 assert.equal(f.run('publish').status,'INPUT_COMMITTED');
 assert.equal(f.events.length,1);
 assert.equal(f.port.getHead().archiveDay734.binding.controlSha,original.sha);
 assert.equal(sha(f.port.getHead().archiveDay734.binding),sha(candidate.binding));
 const preSaveAuthority=ctx._makeConfirmedInputAuthority_(f.port,f.ports.cfg),preSaveState=preSaveAuthority.inspect(),preSaveSnapshot={...preSaveAuthority.io.lock(()=>preSaveAuthority.io.readState()),source:proof.base};
 const preSave=ctx._verifiedArchiveInputOnlyRenewal734_(f.env,f.ports.cfg,preSaveAuthority,renewed,preSaveState,preSaveSnapshot,f.env.now());
 assert.ok(preSave,'verified partial input remains eligible only for lease renewal');
 assert.equal(preSave.source.manifestSha,proof.base.manifestSha);
 const savedPublish=f.pins[key+'_publish'];delete f.pins[key+'_publish'];
 assert.equal(ctx._verifiedArchiveInputOnlyRenewal734_(f.env,f.ports.cfg,preSaveAuthority,renewed,preSaveState,preSaveSnapshot,f.env.now()),null);
 f.pins[key+'_publish']=savedPublish;
 f.pins.control_ref=renewedAgain;
 const saved=[ctx._confirmExistingSnapshotTrigger_,ctx._jointOutstandingCashDates734_,ctx._selectJointRollingDueDate734_];
 const event={triggerUid:'existing-clock'},handler='runPendingTradeSnapshotRebuild';
 ctx._confirmExistingSnapshotTrigger_=(_cfg,e,h)=>{assert.equal(h,handler);assert.equal(e,event);};
 ctx._jointOutstandingCashDates734_=()=>[];ctx._selectJointRollingDueDate734_=()=>({outcome:'JOINT_CASH_PREDECESSOR_POLICY_EXPIRED',date});
 try{
  const scheduled={handler,event,pin:f.env.get(prefix+key+'_consent'),approval:read(consent),budget:{mayStart:n=>n<=300000},renewableConsent:true};
  const scheduledSave=ctx._runConfirmedArchivedDay734_(f.env,f.ports,f.port,f.io.raw,f.io.codec,date,'save',scheduled);
  assert.equal(scheduledSave.status,'PERSISTED');
 }finally{[ctx._confirmExistingSnapshotTrigger_,ctx._jointOutstandingCashDates734_,ctx._selectJointRollingDueDate734_]=saved;}
 assert.equal(f.events.length,2);
 f.env.now=()=>now+3600001;
 assert.equal(f.run('save').status,'ALREADY_SAVED');
 assert.equal(f.events.length,2);assert.equal(created.length,4);
 assert.equal(f.pins[key].sha,fixedLink.sha);assert.equal(f.pins[key+'_restore'].sha,restoreRef.sha);
 assert.equal(read(f.pins[key+'_publish']).controlSha,renewed.sha);
 assert.equal(read(f.pins[key+'_save']).controlSha,renewedAgain.sha);
 const authority=ctx._makeConfirmedInputAuthority_(f.port,f.ports.cfg),snap=authority.io.lock(()=>authority.io.readState());
 assert.ok(ctx._jointRollingSavedProof734_(f.env,cfg,date,snap,hash('policy')));
 const captured={prior:authority.io.lock(()=>authority.io.readCommittedInputs()),dates:[...new Set(snap.rows.map(x=>x[0]))].sort()};
 const lineage=ctx._verifiedAtomicArchiveLineage734_(f.env,cfg,authority,renewedAgain,captured,'2026-12-21');
 assert.ok(lineage,'actual archive publish/save must be recognized by the next day');
 assert.equal(lineage.chain.length,1);assert.equal(lineage.nextSource.sourceGeneration,proof.source.sourceGeneration);
 assert.equal(lineage.expectedSource.manifestSha,proof.base.manifestSha);
 // A current-generation readiness catalog is still required for any actual
 // writer operation; the clock may renew the original lease without adding
 // a financial route when the previous approval covers the archive base.
 const ownerPortsText=readFileSync(new URL('./confirmed-installed-owner-ports.gs.txt',import.meta.url),'utf8');
 vm.runInContext(ownerPortsText.match(/^function _ownerCheckCurrentReadiness734_\([\s\S]*?^}/m)[0],ctx);
 const triggers=Object.fromEntries(['route1','route2','route3','route4','route5','route6','runPortfolioCloseWatchdog2030','runConfirmedPortableBackup2230'].map(r=>[r,{}]));
 const clockCfg={...cfg,triggers};
 const catalog={entries:['DEVICE',...Object.keys(triggers).slice(0,6)].map(route=>({route,date:prev,source:proof.base,confirmed:true,readinessSha:hash(route)}))};
 const originalCatalog=sha(catalog);
 assert.equal(ctx._ownerCheckArchiveRenewalReadiness734_(f.env,clockCfg,authority,renewedAgain,catalog,proof.source,f.env.now()).sourceOnly,true);
 assert.equal(sha(catalog),originalCatalog);
 assert.throws(()=>ctx._ownerCheckArchiveRenewalReadiness734_(f.env,clockCfg,authority,renewedAgain,{entries:catalog.entries.slice(1)},proof.source,f.env.now()),/CURRENT_READINESS/);
 const malformed={entries:catalog.entries.concat({...catalog.entries[0],source:proof.source})};
 assert.throws(()=>ctx._ownerCheckArchiveRenewalReadiness734_(f.env,clockCfg,authority,renewedAgain,malformed,proof.source,f.env.now()),/CURRENT_READINESS/);
  const actual=ctx._verifiedJointRecoveryPredecessor734_(f.env,cfg,authority,renewedAgain,captured,'2026-12-21',{scope:'ARCHIVE_LINEAGE_READ_ONLY_734'});
 assert.equal(actual.rowsSha,proof.rowsSha);
 assert.equal(ctx._verifiedJointRecoveryPredecessor734_(f.env,cfg,authority,renewedAgain,captured,'2026-12-21'),null);
 const hold=f.pins[key+'_save'];delete f.pins[key+'_save'];
 assert.equal(ctx._verifiedAtomicArchiveLineage734_(f.env,cfg,authority,renewedAgain,captured,'2026-12-21'),null);
 f.pins[key+'_save']=hold;
 // Add a second exact archive step in a simulated continuation; the older
 // closeout can then be matched to both generations, never a skipped one.
 const second='2026-12-21',bundle={...captured.prior,generation:captured.prior.generation+1},source=ctx._confirmedInputManifest_(bundle,hash).source;
 const rows=snap.rows.filter(r=>r[0]===date).map(r=>[second,...r.slice(1)]),all=snap.rows.concat(rows);
 const link2=f.put('archive-day-734',{scope:'ARCHIVE_REPLAY_ONLY',ownerReviewed:true,date:second,expectedSource:proof.source,controlSha:renewedAgain.sha});
 const binding={date:second,base:proof.source,source,controlSha:renewedAgain.sha,archiveSha:link2.sha,rowsSha:sha(rows)};
 const proof2={...binding,head:{generation:snap.generation,digest:snap.digest}},backup={sha:hash('backup2')};
 const restore2=f.put('archive-day-restore-734',{scope:'EXACT_ARCHIVE_DAY_734',ownerReviewed:true,date:second,action:'restore',proof:proof2,restored:proof2,readbackVerified:true,archiveRef:backup});
 const consent2=f.put('archive-day-consent-734',{scope:'ARCHIVE_EXACT_RECOVERY_CONSENT_734',ownerReviewed:true,date:second,proof:proof2,linkRef:link2,restoreRef:restore2,backupSha:backup.sha,approvalReceipt:'review2',reviewedAt:now,expiresAt:now+1800000});
 const k2='archive_day_'+second;
 Object.assign(f.pins,{[k2]:link2,[k2+'_restore']:restore2,[k2+'_consent']:consent2});
 for(const action of ['publish','save'])f.pins[k2+'_'+action]=f.put('archive-day-'+action+'-734',{scope:'EXACT_ARCHIVE_DAY_734',ownerReviewed:true,date:second,action,proof:proof2,archiveSha:backup.sha,consentRef:consent2,reviewedAt:now,notBefore:now,expiresAt:now+1000});
 const snapshot2={...snap,source,rows:all,generation:snap.generation+1,digest:hash(JSON.stringify(all)),journal:snap.journal.concat({outcome:'PERSISTED',dates:[second],source,eventId:ctx._confirmedInputWorkKey_(cfg.epoch,'DAILY_CLOSE',second,source,hash),batchSha:hash(JSON.stringify([{date:second,rows}])),beforeDigest:snap.digest,afterDigest:hash(JSON.stringify(all)),generation:snap.generation+1})};
 const inputRef={seq:source.sourceGeneration,sha:hash('newInput')};
 const state2={pending:false,source,head:{epoch:cfg.epoch,input:inputRef,archiveDay734:{binding,sha:sha(binding),inputSha:inputRef.sha}}};
 const authority2={inspect:()=>state2,io:{lock:fn=>fn(),readCommittedInputs:()=>bundle,readState:()=>snapshot2}};
 const captured2={prior:bundle,dates:[...new Set(all.map(r=>r[0]))].sort()};
 const chain=ctx._verifiedAtomicArchiveLineage734_(f.env,cfg,authority2,renewedAgain,captured2,'2026-12-22');
 assert.ok(chain);assert.equal(chain.chain.length,2);
 assert.equal(chain.chain[0].expectedSource.manifestSha,proof.base.manifestSha);
 const save2=f.pins[k2+'_save'];delete f.pins[k2+'_save'];
 assert.equal(ctx._verifiedAtomicArchiveLineage734_(f.env,cfg,authority2,renewedAgain,captured2,'2026-12-22'),null);
 f.pins[k2+'_save']=save2;

});
test('installed path blocks paused, unfenced, linked, or changed owner control before writing',()=>{
 for(const [which,error] of [['block',/ARCHIVE_OWNER_CONTROL/],['pause',/ARCHIVE_OWNER_CONTROL/],
  ['link',/ARCHIVE_OWNER_LINKED_PUBLICATION/],['renew',/ARCHIVE_DAY_CONTROL/]]){
  const f=installedArchiveFixture();f[which]();
  assert.throws(()=>f.run('publish'),error);
  assert.equal(f.events.length,0);
  assert.equal(f.port.getPending(),null);
 }
 const f=installedArchiveFixture();
 f.run('publish');f.renew();
 assert.throws(()=>f.run('save'),/ARCHIVE_DAY_CONTROL/);
 assert.equal(f.events.length,1);
 assert.throws(()=>f.run('anything'),/ARCHIVE_OWNER_SCOPE/);
});

import {build as buildReadOnly} from './build-archive-preflight-734.mjs';
test('one private editor declaration reads without replacing production or admitting writes',()=>{
 const source=buildReadOnly(),outputs=[];
 // The generated read-only declaration now forwards the retained HTML decoder.
 assert.equal(hash(source),'a4e87b83f198ebb15bbc76a82ab6269564d69117b2280e17bcf219c35c7252c0');
 const isolated=vm.createContext({console:{info:s=>outputs.push(JSON.parse(s))},Utilities:{base64Decode:s=>Buffer.from(s,'base64')}});
 for(const name of ['confirmed-input-manifest','confirmed-input-authority','confirmed-portable-backup',
  'independent-writer-gate','confirmed-financial-calculator','confirmed-owner-kmb-collector','confirmed-owner-fx-publication734','confirmed-source-publication'])
  vm.runInContext(readFileSync(new URL('./'+name+'.gs.txt',import.meta.url),'utf8'),isolated);
 const before=new Set(Object.keys(isolated));
 vm.runInContext(source,isolated);
 assert.deepEqual(Object.keys(isolated).filter(k=>!before.has(k)),['ownerInspectArchivedClose734ReadOnly']);
 const run=isolated.ownerInspectArchivedClose734ReadOnly;
 assert.throws(()=>run('save'),/ARGUMENTS/);
 for(const mode of ['ready','publish','save','pause','link','missing','pending']){
  const f=installedArchiveFixture();
  if(mode==='publish'||mode==='save')f.run('publish');
  if(mode==='save')f.run('save');
  if(mode==='pause'||mode==='link')f[mode]();
  if(mode==='missing')delete f.pins['archive_day_'+date];
  const deny=()=>assert.fail('unexpected mutation or outbound request');
  Object.assign(isolated,{_confirmedInstalledPorts_:()=>f.ports,_ownerControlRecordGasEnv1680_:()=>f.env,
   _confirmedInputGasPort_:()=>({...f.port,createObject:deny,setPending:deny,setHead:deny,
    ...(mode==='pending'?{getPending:()=>({})}:{})}),
   _ownerIndependentMarketGasIo734_:()=>({...f.io.raw,get:deny,post:deny})});
  const count=f.events.length,logs=outputs.length;
  const status={ready:'READY',publish:'INPUT_COMMITTED',save:'ALREADY_SAVED'}[mode];
  if(status){
   const expected={kind:'CONFIRMED_ARCHIVE_PREFLIGHT',date,status};
   assert.deepEqual(JSON.parse(JSON.stringify(run())),expected);
   assert.deepEqual(outputs.at(-1),expected);
  }else{
   assert.throws(run,{pause:/ARCHIVE_OWNER_CONTROL/,link:/LINKED_PUBLICATION/,missing:/EVIDENCE_LINK_MISSING/,pending:/PENDING/}[mode]);
   assert.equal(outputs.length,logs);
  }
  assert.equal(f.events.length,count);
 }
});

function archiveLinkFixture(){
 const f=installedArchiveFixture(),key='archive_day_'+date,original=f.pins[key];
 const existing=JSON.parse(f.files[original.id].text),inputRefs={};
 for(const k of Object.keys(f.pins).filter(k=>k.startsWith(key+'_input_')))inputRefs[k.slice((key+'_input_').length)]=f.pins[k];
 const review={...existing,scope:'LINK_ARCHIVE_EVIDENCE_ONLY',reviewedAt:now,inputRefs};
 const seen={create:0,set:0},baseGet=f.env.get;
 const env={...f.env,get:k=>baseGet(k)??null,
  find(name){return Object.entries(f.files).filter(([,f])=>f.name===name).map(([id,f])=>({id,name:f.name}));},
  create(name,text){seen.create++;const id='fixture-'+hash(text);f.files[id]={name,text};if(seen.lost)throw Error('lost create');return {id,name};},
  set(k,value){assert.equal(k,'confirmed_install_'+cfg.epoch+'_'+key);seen.set++;f.pins[key]=JSON.parse(value);}
 };
 function link(draft=review){return ctx._ownerLinkReviewedArchiveDay734_(env,f.ports,f.port,f.io.raw,f.io.codec,draft);}
 return {...f,key,review,original,seen,link};
}
test('owner linkage reuses the original verified manifest without rebuilding financial or backup data',()=>{
 const f=archiveLinkFixture();
 f.link({...f.review,archiveRef:f.original});
 assert.deepEqual(f.seen,{create:0,set:0});
 delete f.pins[f.key];
 const result=f.link({...f.review,archiveRef:f.original});
 assert.equal(result.retainedManifest,true);
 assert.equal(result.publicationAuthorized,false);
 assert.deepEqual(f.pins[f.key],f.original);
 assert.deepEqual(f.seen,{create:0,set:1});
 assert.equal(f.run('preflight').status,'READY');
 assert.equal(f.events.length,0);
});
test('links one verified manifest even when generation-specific archive pins are absent',()=>{
 const f=archiveLinkFixture();
 delete f.pins[f.key];
 for(const k of Object.keys(f.pins).filter(k=>k.startsWith(f.key+'_input_')))delete f.pins[k];
 assert.equal(f.link().outcome,'ARCHIVE_EVIDENCE_LINKED');
 assert.equal(f.link().outcome,'ARCHIVE_EVIDENCE_REUSED');
 assert.deepEqual(f.seen,{create:1,set:1});
 assert.equal(f.run('preview').status,'CANDIDATE');
 // An old restore proof names the old manifest; linking must not grant
 // authorization or silently accept that proof for the new digest.
 assert.throws(()=>f.run('preflight'),/RESTORE/);
 assert.equal(f.events.length,0);
});
test('reports missing proofs, rejects bad raw and expired review before metadata writes',()=>{
 const f=archiveLinkFixture();delete f.pins[f.key];
 const incomplete={...f.review,nav:{F00001:f.review.nav.F00001},fxRef:null};
 assert.deepEqual(Array.from(f.link(incomplete).missing),['FX_RAW','KB_NAV']);
 assert.deepEqual(Array.from(f.link({...f.review,inputRefs:{}}).missing),['BASE_INPUT_REF','NH_INPUT_REF']);
 assert.throws(()=>f.link({...f.review,expiresAt:now}),/ARCHIVE_LINK_REVIEW/);
 f.raw.F00001+=' ';
 assert.throws(()=>f.link(),/NAV_RAW/);
 assert.deepEqual(f.seen,{create:0,set:0});
 assert.equal(f.events.length,0);
});
test('resumes a lost metadata acknowledgement and never replaces a conflicting archive pin',()=>{
 const f=archiveLinkFixture();delete f.pins[f.key];f.seen.lost=true;
 assert.throws(()=>f.link(),/lost create/);
 assert.equal(f.pins[f.key],undefined);
 f.seen.lost=false;
 assert.equal(f.link().outcome,'ARCHIVE_EVIDENCE_LINKED');
 const existing=JSON.stringify(f.pins[f.key]);
 assert.throws(()=>f.link({...f.review,expiresAt:f.review.expiresAt+1}),/EXISTING_CONFLICT/);
 assert.equal(JSON.stringify(f.pins[f.key]),existing);
 assert.equal(f.seen.create,1);
 assert.equal(f.seen.set,1);
 assert.equal(f.events.length,0);
});

test('original intake accepts exact captured Hanwha and KMB bytes, not a scheduler receipt or approval',()=>{
 const f=setup(),p=JSON.parse(f.files[f.pins['archive_day_'+date].id].text);
 const raw=Buffer.from(f.raw.F00001),fx=JSON.parse(f.files[p.fxRef.id].text);
 const nav={code:'F00001',provider:p.nav.F00001.provider,classId:p.nav.F00001.classId,date,observedAt:now,httpStatus:200,
  url:p.nav.F00001.url,rawSha:hash(raw),base64:raw.toString('base64')};
 const usd={code:'USD',provider:fx.provider,date,observedAt:now,httpStatus:200,url:fx.sourceUrl,rawSha:fx.rawSha,base64:fx.base64,
  first:fx.first,closed:fx.closed,calendarEvidenceSha:fx.calendarEvidenceSha};
 const capture={source:p.expectedSource,controlSha:p.controlSha,pending:false,singleWriter:true};
 const pins={},stored={};let creations=0,sets=0;
 const env={...f.env,get:k=>pins[k]??null,set(k,v){assert.match(k,/backup_standalone_/);pins[k]=v;sets++;},
  find:name=>Object.entries(f.files).filter(([,x])=>x.name===name).map(([id])=>({id,name})),
  create(name,text){const id='fixture-'+hash(text);f.files[id]={text,name};creations++;return {id};}};
 const codec={hash,hashBytes:hash,decodeBase64:s=>Buffer.from(s,'base64'),encodeBase64:b=>b.toString('base64'),decodeText:b=>b.toString('utf8')};
 const io={inspect:()=>capture,codec,raw:{storePrivateRaw(meta,bytes){const k=meta.rawSha;stored[k]=bytes;return k;},readPrivateRaw:k=>stored[k]}};
 const review={scope:'ARCHIVE_ORIGINAL_INTAKE_ONLY_734',ownerReviewed:true,date,reviewedAt:now,expiresAt:now+1000,
   expectedSource:p.expectedSource,controlSha:p.controlSha,records:[nav,usd]};
 assert.throws(()=>ctx._retainReviewedArchiveOriginals734_(env,cfg,{...review,records:[{...nav,rawSha:hash('tampered')},usd]},io),/DIGEST/);
 assert.throws(()=>ctx._retainReviewedArchiveOriginals734_(env,cfg,{...review,records:[{...nav,url:'https://example.invalid'},usd]},io),/NAV_IDENTITY/);
 assert.throws(()=>ctx._retainReviewedArchiveOriginals734_(env,cfg,{...review,expiresAt:now},io),/REVIEW/);
 assert.equal(creations+sets,0);assert.equal(Object.keys(stored).length,0);
 const first=ctx._retainReviewedArchiveOriginals734_(env,cfg,review,io);
 assert.deepEqual(Array.from(first.missing),['F00002']);assert.equal(first.publicationAuthorized,false);
 assert.equal(first.retained.USD.needsApplicationApproval,true);
 assert.equal(first.retained.F00001.rawSha,nav.rawSha);
 assert.deepEqual(ctx._retainReviewedArchiveOriginals734_(env,cfg,review,io),first);
 assert.equal(creations,1);assert.equal(sets,1);
});
test('old closeout digest and stable components are insufficient without an independently verified predecessor',()=>{
 const f=setup(),p=JSON.parse(f.files[f.pins['archive_day_'+date].id].text),current=f.io.readBase(p.expectedSource);
 const old={...current,generation:current.generation-1},oldSource=ctx._confirmedInputManifest_(old,hash).source;
 const inputText=JSON.stringify({epoch:cfg.epoch,kind:'input',seq:old.generation,value:old});
 const i={sha:hash(inputText),name:'fixture-input',id:'fixture-input'};
 const payload={epoch:cfg.epoch,current:{input:i},objects:[{ref:i,text:inputText}]};
 const archiveSha=sha(payload),archiveRef={id:'fixture-archive',name:'portfolio-backup-'+cfg.epoch+'-'+archiveSha+'.json',sha:archiveSha};
 const index={date,source:oldSource,archiveRef,inputObjectSha:i.sha},backup={read:()=>({name:archiveRef.name,text:JSON.stringify({payload,archiveSha})})};
 const result=ctx._reviewArchiveBackupLineage734_(f.env,cfg,date,index,current,backup,null);
 assert.equal(result.outcome,'COMPONENTS_MATCH_NEEDS_PREDECESSOR');assert.equal(result.publicationAuthorized,false);
 assert.equal(Object.values(result.components).every(Boolean),true);
 const prevProof={date:prev,publicationSha:hash('pub'),rowsSha:hash('rows'),expectedSource:oldSource,nextSource:p.expectedSource};
 assert.equal(ctx._reviewArchiveBackupLineage734_(f.env,cfg,date,index,current,backup,prevProof).outcome,'PREDECESSOR_LINEAGE_VERIFIED');
 assert.equal(ctx._reviewArchiveBackupLineage734_(f.env,cfg,date,index,current,backup,{...prevProof,nextSource:oldSource}).outcome,'COMPONENTS_MATCH_NEEDS_PREDECESSOR');
 const later={...current,generation:current.generation+1},after=ctx._confirmedInputManifest_(later,hash).source;
 const second={date,publicationSha:hash('pub2'),rowsSha:hash('rows2'),expectedSource:p.expectedSource,nextSource:after};
 const nextDay='2026-12-21',index2={...index,date:nextDay};
 assert.equal(ctx._reviewArchiveBackupLineage734_(f.env,cfg,nextDay,index2,later,backup,{...second,chain:[prevProof,second]}).outcome,'PREDECESSOR_LINEAGE_VERIFIED');
 assert.equal(ctx._reviewArchiveBackupLineage734_(f.env,cfg,nextDay,index2,later,backup,{...second,chain:[second]}).outcome,'COMPONENTS_MATCH_NEEDS_PREDECESSOR');
 assert.equal(ctx._reviewArchiveBackupLineage734_(f.env,cfg,nextDay,index2,later,backup,{...second,chain:[prevProof,{...second,expectedSource:oldSource}]}).outcome,'COMPONENTS_MATCH_NEEDS_PREDECESSOR');
 assert.throws(()=>ctx._reviewArchiveBackupLineage734_(f.env,cfg,date,index,current,{read:()=>({name:archiveRef.name,text:JSON.stringify({payload:{...payload,epoch:'other'},archiveSha})})},prevProof),/HASH/);
});

// Public historical revision f7adbcd supplies the exact three installed
// control read methods. Other non-intake backup/audit paths are not exercised.
const legacyOwnerReadMethods={"control": " function control(){\n  requireLease();\n  const c=record(json(prefix+'control_ref'),'control');\n  if(!Number.isSafeInteger(c.expiresAt)||c.expiresAt<=now()||c.ownerReviewed!==true||\n    !['STAGED','CONFIRMED'].includes(c.mode)||typeof c.writesOpen!=='boolean'||\n    typeof c.routeActive!=='boolean'||!hex(c.exclusionReceiptSha)||!hex(c.fenceReceiptSha))\n   fail('CONTROL');\n  // External evidence is explicitly reviewed by the owner; this project\n  // cannot infer old-account access denial or legacy execution termination.\n  const x=record(c.exclusionRef,'exclusion'),f=record(c.fenceRef,'fence');\n  if(c.exclusionRef.sha!==c.exclusionReceiptSha||c.fenceRef.sha!==c.fenceReceiptSha||\n    x.ownerReviewed!==true||!_confirmedLegacyExclusionValid_(x,c.fenceReceiptSha)||\n    !Number.isSafeInteger(x.expiresAt)||x.expiresAt<=now()||\n    f.ownerReviewed!==true||f.sourceFrozen!==true||!Number.isSafeInteger(f.expiresAt)||f.expiresAt<=now()||\n    (x.exclusionScope==='DESTINATION_AUTHORITY'&&(f.sourceRestrictionVerified!==true||!hex(f.sourceLockEvidenceSha))))\n   fail('EXTERNAL_EVIDENCE');\n  if((c.mode==='STAGED'&&(c.writesOpen||c.routeActive))||(c.mode==='CONFIRMED'&&!c.routeActive))fail('ROUTE');\n  // Never report a zero global process count for a resource-scoped exclusion.\n  return {...c,verifiedExclusionScope:x.exclusionScope||'ALL_LEGACY_WRITERS',\n   verifiedLegacyWriterCount:x.exclusionScope==='DESTINATION_AUTHORITY'?null:x.activeLegacyWriters,\n   verifiedDestinationLegacyWriterCount:x.exclusionScope==='DESTINATION_AUTHORITY'?x.activeDestinationLegacyWriters:null};\n }", "readLinkedPublication": " function readLinkedPublication(){\n  const c=control();\n  if(c.mode!=='CONFIRMED'||c.writesOpen!==true||c.routeActive!==true)fail('PUBLICATION_PAUSED');\n  if(!c.publicationRef)return null;\n  const p=record(c.publicationRef,'publication');\n  if(!_approvedPublicationRecord734_(p)||p.fenceReceiptSha!==c.fenceReceiptSha||\n     !Number.isSafeInteger(p.expiresAt))fail('PUBLICATION_EVIDENCE');\n  if(p.expiresAt<=now())return {expired:true,receiptSha:c.publicationRef.sha,expectedSource:p.expectedSource};\n  return readVerifiedPublication();\n }", "readVerifiedPublication": " function readVerifiedPublication(){\n  const c=control();\n  if(c.mode!=='CONFIRMED'||c.writesOpen!==true||c.routeActive!==true)fail('PUBLICATION_PAUSED');\n  const p=record(c.publicationRef,'publication');\n  if(!_approvedPublicationRecord734_(p)||p.sourceEvidenceVerified!==true||\n     p.fenceReceiptSha!==c.fenceReceiptSha||!Number.isSafeInteger(p.expiresAt)||p.expiresAt<=now()||\n     !p.expectedSource||!p.data||!p.evidence||!Array.isArray(p.targetDates)||!p.targetDates.length)\n   fail('PUBLICATION_EVIDENCE');\n  return {receiptSha:c.publicationRef.sha,expectedSource:p.expectedSource,data:p.data,\n    evidence:p.evidence,targetDates:p.targetDates};\n }"};
function operatingFnv(s){
 let n=2166136261;for(let i=0;i<s.length;i++)n=Math.imul(n^s.charCodeAt(i),16777619)>>>0;return [s.length,n];
}
function archiveCompatibilitySource(){
 const read=n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8');
 const top=(source,n)=>source.match(new RegExp('^function '+n+'\\([\\s\\S]*?^}','m'))?.[0];
 const inner=(source,n)=>source.match(new RegExp('^ function '+n+'\\([\\s\\S]*?^ }','m'))?.[0];
 // Reverse the public cbd5715 dashboard-state optimization and
 // ed8c798 metadata transport difference, verified against observed
 // installed function fingerprints. Production source is not changed.
 let authority=read('confirmed-input-authority').replace(
  '  // Internal read-only handoff: verify the actual immutable object, all\n  // snapshot rows and its digest under the same lock as the input capture.\n  // A fresh parsed object is never reused by another request.\n  readVerifiedStateForDashboard(){return {state:verifySnapshot(current()),freshState:true};},\n','')
 .replace("   // Advanced Drive metadata only. Keep the exact REST media bytes and\n   // all existing identity/hash checks; no fallback on service failure.\n   const f=metadata(Drive.Files.get(ref.id,{fields:'id,name,spaces'}),ref.name,ref.id);",
  "   const f=metadata(JSON.parse(call('get',path+'?fields=id,name,spaces')),ref.name,ref.id);");
 // Reverse the exact C15 dirty marker in this legacy fixture only. Pin
 // its complete setter first, then retain both original fingerprint checks.
 const marker=top(authority,'_confirmedInputGasPort_').match(/ const set=\(k,v\)=>\{\n  \/\/ The original authority holds ScriptLock[\s\S]*?\n \};/)[0];
 assert.equal(hash(marker),'39b815195a580b00103f09d098958ed2dfdd840be71d456081acd8e16ac2d9a4');
 authority=authority.replace(marker,' const set=(k,v)=>{if(v===null)props.deleteProperty(prefix+k);else props.setProperty(prefix+k,JSON.stringify(v));};');
 assert.deepEqual(operatingFnv(top(authority,'_makeConfirmedInputAuthority_')),[16594,974622076]);
 assert.deepEqual(operatingFnv(top(authority,'_confirmedInputGasPort_')),[3686,3922138900]);
 let owner=read('confirmed-installed-owner-ports');
 // The installed historical reader predates the scheduled budget argument.
 // Restore only those two candidate additions for this legacy fixture; keep
 // the observed original lease fingerprint literal and all authority checks.
 owner=owner.replace(' function lease(fn,scheduled=false,budget=null){',' function lease(fn,scheduled=false){')
  .replace('return acquire(()=>{inside=true;try{return fn();}finally{inside=false;}},scheduled?budget:null);',
   'return acquire(()=>{inside=true;try{return fn();}finally{inside=false;}});');
 for(const k of ['controlSnapshot','verifiedPublication'])owner=owner.replace(inner(owner,k)+'\n','');
 owner=owner.replace(' function control(){return controlSnapshot().control;}',()=>legacyOwnerReadMethods.control);
 for(const k of ['readLinkedPublication','readVerifiedPublication'])owner=owner.replace(inner(owner,k),()=>legacyOwnerReadMethods[k]);
 assert.deepEqual(operatingFnv(inner(owner,'control')),[1579,106924227]);
 assert.deepEqual(operatingFnv(inner(owner,'readLinkedPublication')),[539,3927394331]);
 assert.deepEqual(operatingFnv(inner(owner,'readVerifiedPublication')),[655,3469817939]);
 assert.deepEqual(operatingFnv(inner(owner,'readOwnerControl')),[367,3707765040]);
 assert.deepEqual(operatingFnv(inner(owner,'readBackupPolicy')),[605,2087919813]);
 assert.deepEqual(operatingFnv(inner(owner,'lease')),[427,722872054]);
 return {authority,owner,entry:read('confirmed-installation-entry')};
}
function legacyArchiveIntakeFixture(){
 const f=setup(),archive=JSON.parse(f.files[f.pins['archive_day_'+date].id].text);
 const config={...cfg,projectId:'fixture_project_123456789',cloudAppId:'fixture_cloud_app_123456789',
  identity:'fixture_cloud_app_123456789',release:cfg.packageSha,maxObjectBytes:5000000,triggers:{}};
 const prefix='confirmed_install_'+cfg.epoch+'_',inputPrefix='confirmed_input_v1_'+cfg.epoch+'_';
 const props=new Map([['confirmed_install_config_v1',JSON.stringify(config)]]);
 const files=new Map(),calls={raw:0,pins:0,metadata:0,media:0},raw=Buffer.from(f.raw.F00001);
 let userLocked=false,scriptLocked=false,time=now,link=null,drift=false;
 const put=(kind,fields)=>{const text=JSON.stringify({...fields,...Object.fromEntries(['epoch','projectId','cloudAppId','packageSha'].map(k=>[k,config[k]])),kind});
  const sha=hash(text),name='portfolio-owner-'+config.epoch+'-'+kind+'-'+sha+'.json',id='fixture-'+sha;files.set(id,{name,text});return {id,name,sha};};
 const exclusion=put('exclusion',{ownerReviewed:true,legacyExcluded:true,activeLegacyWriters:0,expiresAt:now+600000});
 const fence=put('fence',{ownerReviewed:true,sourceFrozen:true,expiresAt:now+600000});
 const input=f.io.readBase({sourceGeneration:10}),old=f.io.readBase({sourceGeneration:9});
 const source=ctx._confirmedInputManifest_(input,hash).source,oldSource=ctx._confirmedInputManifest_(old,hash).source;
 const row=[prev,'100000','Fixture',1,100,100,100,0,0,0,'TEST',''];
 const state={schema:1,epoch:config.epoch,generation:1,rows:[row],digest:hash(JSON.stringify([row])),source,journal:[]};
 function inputObject(kind,value){
  const seq=value.generation,text=JSON.stringify({epoch:config.epoch,kind,seq,value}),sha=hash(text),id='fixture-'+sha;
  const name='portfolio-confirmed-'+config.epoch+'-'+kind+'-'+seq+'-'+sha+'.json';files.set(id,{name,text});return {id,name,seq,sha};
 }
 const head={epoch:config.epoch,revision:10,input:inputObject('input',input),snapshot:inputObject('snapshot',state)};
 props.set(inputPrefix+'head',JSON.stringify(head));
 const oldInput=inputObject('input',old);
 const payload={schema:1,epoch:config.epoch,current:{epoch:config.epoch,input:oldInput},evidence:{pending:false},objects:[{ref:oldInput,text:files.get(oldInput.id).text}]};
 const archiveSha=sha(payload),archiveRef={id:'fixture-backup-123456789',name:'portfolio-backup-'+config.epoch+'-'+archiveSha+'.json',sha:archiveSha};
 const index={date,capturedAt:Date.parse(date+'T22:30:00+09:00'),source:oldSource,archiveRef,inputObjectSha:oldInput.sha};
 props.set(prefix+'joint_auto_closeout_'+date,JSON.stringify(index));
 const backupPolicy=put('backup-policy',{ownerReviewed:true,approved:true,fenceReceiptSha:fence.sha,store:'OWNER_PRIVATE_DRIVE_FILE',
  folderId:'fixture-folder-123456789',seed:{epoch:cfg.epoch,revision:1},expiresAt:now+600000,retention:'KEEP_ALL_UNTIL_OWNER_REVIEW'});
 const control={ownerReviewed:true,mode:'CONFIRMED',routeActive:true,writesOpen:true,expiresAt:now+600000,
  exclusionRef:exclusion,fenceRef:fence,exclusionReceiptSha:exclusion.sha,fenceReceiptSha:fence.sha,backupPolicyRef:backupPolicy};
 function updateControl(){props.set(prefix+'control_ref',JSON.stringify(put('control',control)));}
 updateControl();props.set(prefix+'joint_market734_'+prev,JSON.stringify({state:'VERIFIED_READBACK',publicationSha:hash('publication'),
  verifiedAt:now-100, intent:{date:prev,nextSource:source,expectedSource:oldSource,impacts:[{date:prev,rowsSha:sha([row])}]}}));
 const env={projectId:()=>config.projectId,now:()=>time,hash,get:k=>props.get(k)??null,
  set(k,v){assert.match(k,/backup_standalone_/);props.set(k,v);calls.pins++;},withUserLock(fn){assert.equal(userLocked,false);userLocked=true;try{return fn()}finally{userLocked=false}},
  readAppData(ref){const value=files.get(ref.id);if(drift&&value?.name.includes('-control-')){drift=false;control.expiresAt+=100;updateControl();}return value;},
  find:name=>[...files.entries()].filter(([,x])=>x.name===name).map(([id,x])=>({id,name:x.name})),
  create(name,text){assert.ok(userLocked);assert.match(name,/market-raw|kmb-fx-source/);let id='fixture-'+hash(text);files.set(id,{name,text});calls.raw++;return {id,name};},
  nonce:()=> 'fixture-nonce',listOwnerTriggers:()=>[],openExternalBackup:()=>({read(ref){assert.equal(ref.id,archiveRef.id);assert.equal(ref.name,archiveRef.name);return {name:archiveRef.name,text:JSON.stringify({payload,archiveSha})};}})};
 const reply=value=>({getResponseCode:()=>200,getContentText:()=>value});
 const transport={fetch(url,options){
  assert.equal(options.method,'get');assert.ok(scriptLocked);const u=new URL(url),id=u.pathname.split('/').at(-1),obj=files.get(id);
  assert.equal(u.host,'www.googleapis.com');assert.ok(obj);
  if(u.searchParams.get('alt')==='media'){calls.media++;return reply(obj.text);}
  assert.equal(u.searchParams.get('fields'),'id,name,spaces');calls.metadata++;return reply(JSON.stringify({id,name:obj.name,spaces:['appDataFolder']}));
 }};
 const utilities={DigestAlgorithm:{SHA_256:'sha'},Charset:{UTF_8:'utf8'},computeDigest:(_,v)=>[...Buffer.from(hash(Buffer.from(v)),'hex')],
  newBlob:v=>({getBytes:()=>Buffer.from(v),getDataAsString:()=>Buffer.from(v).toString('utf8')}),sleep:()=>assert.fail('No live provider retry'),
  base64Encode:v=>Buffer.from(v).toString('base64'),base64Decode:v=>Buffer.from(v,'base64')};
 const oldCtx=vm.createContext({ScriptApp:{getScriptId:()=>config.projectId,getOAuthToken:()=> 'synthetic-token'},
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k)??null,setProperty:()=>assert.fail('NO_FINANCIAL_POINTER_WRITE'),deleteProperty:()=>assert.fail('NO_FINANCIAL_POINTER_REMOVE')})},
  LockService:{getScriptLock:()=>({tryLock(){assert.equal(scriptLocked,false);scriptLocked=true;return true;},releaseLock(){assert.equal(scriptLocked,true);scriptLocked=false;}})},
  Utilities:utilities,UrlFetchApp:transport,console:{info:()=>{}}});
 for(const n of ['confirmed-input-manifest','independent-writer-gate','confirmed-owner-kmb-collector','confirmed-owner-fx-publication734','confirmed-source-publication','confirmed-archive-day'])
  vm.runInContext(readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8'),oldCtx);
 const compat=archiveCompatibilitySource();
 vm.runInContext(compat.authority+'\n'+compat.owner+'\n'+compat.entry,oldCtx);
 oldCtx._ownerControlRecordGasEnv1680_=()=>env;
 oldCtx._confirmedInstalledOwnerPorts_=()=>oldCtx._makeConfirmedInstalledOwnerPorts_(env);
 const nav={code:'F00001',provider:archive.nav.F00001.provider,classId:archive.nav.F00001.classId,date,observedAt:now,httpStatus:200,
  url:archive.nav.F00001.url,rawSha:hash(raw),base64:raw.toString('base64')};
 const fx=JSON.parse(f.files[archive.fxRef.id].text),usd={code:'USD',provider:fx.provider,date,observedAt:now,httpStatus:200,url:fx.sourceUrl,
  rawSha:fx.rawSha,base64:fx.base64,first:fx.first,closed:fx.closed,calendarEvidenceSha:fx.calendarEvidenceSha};
 const review=()=>({scope:'ARCHIVE_ORIGINAL_INTAKE_ONLY_734',ownerReviewed:true,date,reviewedAt:now,expiresAt:now+60000,
  expectedSource:source,controlSha:JSON.parse(props.get(prefix+'control_ref')).sha,records:[nav,usd]});
 function setLink(expiresAt){control.publicationRef=put('publication',{ownerReviewed:true,sourceEvidenceVerified:true,fenceReceiptSha:fence.sha,expiresAt,expectedSource:source,data:{},evidence:{},targetDates:[prev]});updateControl();}
 return {oldCtx,env,input,review,props,head,source,oldSource,config,prefix,inputPrefix,calls,setLink,
  drift:()=>{drift=true;},pause:()=>{control.writesOpen=false;updateControl();},expire:()=>{time=now+600001;}};
}
test('legacy operating reader fingerprints: archive lineage and original intake use actual old authority and REST-read contract without financial changes',()=>{
 const f=legacyArchiveIntakeFixture(),head=f.props.get(f.inputPrefix+'head');
 const lineage=f.oldCtx._ownerReviewArchiveBackupLineageGas734_(date);
 assert.equal(lineage.outcome,'PREDECESSOR_LINEAGE_VERIFIED');
 assert.equal(lineage.publicationAuthorized,false);
 assert.equal(f.calls.raw+f.calls.pins,0);
 const first=f.oldCtx._ownerRetainReviewedArchiveOriginalsGas734_(f.review());
 assert.equal(first.outcome,'ARCHIVE_ORIGINALS_RETAINED');assert.equal(first.publicationAuthorized,false);
 assert.deepEqual(Array.from(first.missing),['F00002']);assert.equal(f.calls.raw,2);assert.equal(f.calls.pins,1);
 assert.equal(f.props.get(f.inputPrefix+'head'),head);assert.equal(f.props.get(f.inputPrefix+'pending'),undefined);
 assert.deepEqual(f.oldCtx._ownerRetainReviewedArchiveOriginalsGas734_(f.review()),first);
 assert.equal(f.calls.raw,2);assert.equal(f.calls.pins,1);assert.ok(f.calls.metadata>0&&f.calls.media>0);
});
test('historical nonmarket proof reuses real owner-held backup, verified predecessor, and rejects missing or drifted lineage',()=>{
 const f=legacyArchiveIntakeFixture(),{oldCtx,env,config,prefix,input}=f;
 const ports=oldCtx._confirmedInstalledPorts_();
 const run=()=>ports.ownerIo.withVerifiedReadFence(()=>{
  const coverage=oldCtx._archiveDayNonmarketCoverage734_(env,config,date,oldCtx._confirmedInputGasPort_(config),ports.ownerIo);
  const result=coverage(input);
  assert.equal(result.date,date);assert.equal(result.source.manifestSha,f.source.manifestSha);
  assert.equal(result.components.ledger,input.inputs.ledger.contentSha);
  assert.equal(coverage(input).proofSha,result.proofSha);
  const key=prefix+'joint_auto_closeout_'+date,raw=f.props.get(key);
  f.props.set(key,JSON.stringify({...JSON.parse(raw),capturedAt:now}));
  assert.throws(()=>coverage(input),/NONMARKET_DRIFT/);
  f.props.set(key,raw);
 });
 run();
 const key=prefix+'joint_market734_'+prev,raw=f.props.get(key);f.props.delete(key);
 assert.throws(run,/NONMARKET_LINEAGE/);f.props.set(key,raw);
 const ck=prefix+'joint_auto_closeout_'+date,original=f.props.get(ck);
 f.props.set(ck,JSON.stringify({...JSON.parse(original),capturedAt:Date.parse(date+'T11:00:00+09:00')}));
 assert.throws(run,/NONMARKET_CLOSEOUT/);
 assert.equal(f.calls.pins,0);assert.equal(f.calls.raw,0);
});
test('legacy independent control re-read: stale link allowed only as expired, active link, drift and pause stop before any evidence writes',()=>{
 let f=legacyArchiveIntakeFixture();f.setLink(now+10000);
 assert.throws(()=>f.oldCtx._ownerRetainReviewedArchiveOriginalsGas734_(f.review()),/ARCHIVE_INTAKE_FENCE/);
 assert.equal(f.calls.raw+f.calls.pins,0);
 f=legacyArchiveIntakeFixture();f.setLink(now-100);assert.equal(f.oldCtx._ownerRetainReviewedArchiveOriginalsGas734_(f.review()).outcome,'ARCHIVE_ORIGINALS_RETAINED');
 f=legacyArchiveIntakeFixture();const review=f.review();f.drift();
 assert.throws(()=>f.oldCtx._ownerRetainReviewedArchiveOriginalsGas734_(review),/ARCHIVE_INTAKE_CONTROL_DRIFT/);
 assert.equal(f.calls.raw+f.calls.pins,0);
 f=legacyArchiveIntakeFixture();f.pause();assert.throws(()=>f.oldCtx._ownerReviewArchiveBackupLineageGas734_(date),/ARCHIVE_LINEAGE_FENCE/);
 assert.throws(()=>f.oldCtx._ownerRetainReviewedArchiveOriginalsGas734_(f.review()),/PUBLICATION_PAUSED|ARCHIVE_INTAKE_FENCE/);
 assert.equal(f.calls.raw+f.calls.pins,0);
});

function kbDualOriginal(){
 const code='KR5223AQ0185',base='https://www.fundguide.net/Api/Fund/';
 const dates=['2026-12-16',prev,date],values=[1000,1001,1985.36];
 const urls=[base+'GetFundInfo?fund_cd='+code,base+'GetFundRateGrid?fund_cd='+code+'&term_gb=01&time_gb=3&page_no=1&row_cnt=10',
  'https://stock.naver.com/api/fund/funds/'+code+'/prices/daily?date=2026-12-21&size=10'];
 const data=[{Data:[[{FUND_CD:code,FUND_NM:'KB밸류포커스 S-T',TRD_DT:'20261218',STD_PRC:'1985.36'}]]},
  {Data:[dates.map((d,i)=>({TRD_DT:d.replace(/-/g,'.'),STD_PRC:String(values[i])}))]},
  {fundCode:code,prices:dates.map((d,i)=>({tradeDate:d,basePrice:String(values[i])}))}];
 const originals=data.map((v,i)=>{const b=Buffer.from(JSON.stringify(v));return {url:urls[i],httpStatus:200,rawSha:hash(b),base64:b.toString('base64')};});
 const record={scope:'ARCHIVE_KB_DUAL_SOURCE_ONLY_734',publicationAuthorized:false,code:'F00002',provider:'KB_VALUE_ST',classId:code,
  source:'NAVER_FUNDGUIDE_ST',date,observedAt:now,httpStatus:200,url:urls[0],originals};
 const rehash=r=>{r.rawSha=sha(r.originals.map(x=>({url:x.url,sha:x.rawSha})));return r;};
 return {record:rehash(record),rehash};
}
test('dual KB originals are retained idempotently, independently backed up and replayed through the actual archive candidate',()=>{
 const f=setup(),p=JSON.parse(f.files[f.pins['archive_day_'+date].id].text),{record}=kbDualOriginal();
 const capture={source:p.expectedSource,controlSha:p.controlSha,pending:false,singleWriter:true};
 const codec={hash,hashBytes:hash,decodeBase64:s=>Buffer.from(s,'base64'),decodeText:b=>Buffer.from(b).toString('utf8')};
 const env={...f.env,get:k=>f.env.get(k)??null,set(k,v){assert.match(k,/backup_standalone_/);f.pins[k.replace('confirmed_install_fixture-archive_','')]=JSON.parse(v);},
  find:name=>Object.entries(f.files).filter(([,x])=>x.name===name).map(([id])=>({id,name})),create(name,text){const id='fixture-'+hash(text);f.files[id]={name,text};return {id};}};
 const review={scope:'ARCHIVE_ORIGINAL_INTAKE_ONLY_734',ownerReviewed:true,date,reviewedAt:now,expiresAt:now+60000,
  expectedSource:p.expectedSource,controlSha:p.controlSha,records:[record]};
 const io={inspect:()=>capture,codec,raw:{storePrivateRaw:()=>assert.fail('no substitute object')}};
 const first=ctx._retainReviewedArchiveOriginals734_(env,cfg,review,io);
 assert.equal(first.publicationAuthorized,false);assert.deepEqual(ctx._retainReviewedArchiveOriginals734_(env,cfg,review,io),first);
 p.nav.F00002=first.retained.F00002;f.pins['archive_day_'+date]=f.put('archive-day-734',p);
 const ref=p.nav.F00002.ref,stored=JSON.parse(f.files[ref.id].text);
 assert.deepEqual(stored.originals,record.originals);assert.equal(stored.rawSha,record.rawSha);
 const hashBase64=s=>hash(Buffer.from(s,'base64'));
 const backupFiles={};const backup={create(name,text){const id='external-'+hash(text);backupFiles[id]={name,text};return {id,name};},read:r=>backupFiles[r.id]};
 const backupIo={hash,hashBase64,read:r=>f.files[r.id],roots:[],allowEmptyRootsForCycle:true,resolveMarketReceipt:()=>null,pendingMarketReceipts:[{jobSha:ref.sha,ref}],assertStable:()=>{}};
 const saved=ctx._writeConfirmedPortableEvidencePlan734_(cfg,hash('financial fixture'),{source:p.expectedSource},backup,backupIo,
  ctx._confirmedPortableEvidencePlan734_(cfg,[],backupIo));
 assert.equal(saved.result.kind,'CONFIRMED_PORTABLE_EVIDENCE_VERIFIED');
 const restored=ctx._openConfirmedPortableEvidence734_(cfg,JSON.parse(backup.read(saved.ref).text),backup,backupIo);
 assert.equal(restored.complete,true);assert.equal(restored.objects.length,1);
 assert.deepEqual(JSON.parse(restored.objects[0].text).originals,record.originals);
 f.io.raw.decodeRaw=b=>Buffer.from(b).toString('utf8');
 const candidate=ctx._archiveDayCandidate734_(env,cfg,date,f.io);
 assert.equal(candidate.bundle.inputs.nav.data.find(r=>r[0]===date&&r[1]==='F00002')[3],1985.36);
 assert.equal(f.state().rows.length,0);
 delete f.pins['backup_standalone_'+ref.sha];
 assert.throws(()=>ctx._archiveDayCandidate734_(env,cfg,date,f.io),/NAV_RAW/);
});
test('dual KB intake refuses changed bytes, endpoint, class, date, price conflicts and missing originals before retention',()=>{
 const {record,rehash}=kbDualOriginal(),codec={hash,hashBytes:hash,decodeBase64:s=>Buffer.from(s,'base64'),decodeText:b=>b.toString('utf8')};
 const prepare=r=>ctx._prepareArchiveOriginal734_(date,r,now,codec);
 assert.equal(prepare(record).rowsSha,sha([{date,nav:1985.36}]));
 for(const bad of [r=>r.originals.pop(),r=>r.originals[1].base64=Buffer.from('tampered').toString('base64'),
  r=>r.originals[1].url='https://example.invalid',r=>r.classId='wrong',r=>r.date=prev,r=>r.observedAt=now+1,
  r=>{const v=JSON.parse(Buffer.from(r.originals[2].base64,'base64'));v.prices[2].basePrice='9999';const b=Buffer.from(JSON.stringify(v));r.originals[2].base64=b.toString('base64');r.originals[2].rawSha=hash(b);}]){
  const r=structuredClone(record);bad(r);rehash(r);assert.throws(()=>prepare(r),/ARCHIVE_|PRICE_CONFLICT/);
 }
});
test('archive linkage binds the dual KB original reference without authorizing a financial mutation',()=>{
 const f=archiveLinkFixture(),{record}=kbDualOriginal();
 const {httpStatus,...fields}=record,ref=f.put('archive-kb-nav-original-734',fields);
 f.pins['backup_standalone_'+ref.sha]=ref;
 f.io.raw.decodeRaw=b=>Buffer.from(b).toString('utf8');
 delete f.pins[f.key];
 const nav={...f.review.nav,F00002:{ref,date,status:200,observedAt:record.observedAt,url:record.url,
  provider:record.provider,classId:record.classId,rawSha:record.rawSha,source:record.source}};
 const draft={...f.review,nav};
 assert.equal(f.link(draft).outcome,'ARCHIVE_EVIDENCE_LINKED');
 assert.equal(f.link(draft).outcome,'ARCHIVE_EVIDENCE_REUSED');
 assert.equal(f.run('preview').status,'CANDIDATE');
 assert.throws(()=>f.run('preflight'),/RESTORE/);
 assert.equal(f.events.length,0);
});

test('common dated archive entry matches exact independently retained financial backup without writing or issuing an approval',()=>{
 const f=installedArchiveFixture(),before=structuredClone(f.pins);
 const run=(d,stage)=>ctx._runConfirmedArchivedDay734_(f.env,f.ports,f.port,f.io.raw,f.io.codec,d,stage);
 delete f.pins['archive_day_'+date+'_restore'];
 const prior=structuredClone(f.pins),matched=run(date,'backup-review');
 assert.equal(matched.status,'BACKUP_MATCHED');assert.equal(matched.publicationAuthorized,false);
 assert.equal(matched.archiveRef.sha,f.io.archiveRef.sha);assert.equal(matched.readbackVerified,true);
 assert.deepEqual(matched.proof,matched.restored);assert.equal(f.lookups(),1);assert.equal(f.reads(),1);
 assert.deepEqual(f.pins,prior);assert.equal(f.events.length,0);assert.equal(f.port.getPending(),null);
 assert.throws(()=>run(date,'publish'),/MISSING/);assert.equal(f.events.length,0);
 assert.throws(()=>run('2026-12-16','backup-review'),/EVIDENCE_LINK_MISSING/);
 assert.throws(()=>run('2026-12-17','publish'),/DEC17_COMPLETED/);assert.throws(()=>run('2026-12-17','save'),/DEC17_COMPLETED/);
 for(const bad of ['2026-12-19','2026-12-21','2026-02-30','lol'])assert.throws(()=>run(bad,'backup-review'),/ARCHIVE_OWNER_DATE/);
 f.missingBackup();const missing=run(date,'backup-review');assert.equal(missing.status,'BACKUP_REQUIRED');
 assert.equal(missing.expectedArchiveSha,f.io.archiveRef.sha);assert.equal(missing.publicationAuthorized,false);
 assert.equal(f.reads(),1);assert.equal(f.events.length,0);assert.deepEqual(f.pins,prior);
});
test('matching backup review rejects a damaged independent file and never creates an alternative',()=>{
 const f=installedArchiveFixture();const read=f.io.backup.read;
 f.io.backup.read=ref=>({name:ref.name,text:read(ref).text.replace('"schema":1','"schema":9')});
 assert.throws(()=>f.run('backup-review'),/ARCHIVE_HASH/);assert.equal(f.events.length,0);assert.equal(f.port.getPending(),null);
});
test('an older archive receipt only permits another date after its exact snapshot and journal are verified',()=>{
 const f=installedArchiveFixture();const next='2026-12-21';
 const later=()=>ctx._archiveDayJointPorts734_(f.env,f.ports.cfg,next,f.port,()=>({singleWriter:true,controlSha:hash('control')}));
 assert.equal(f.run('publish').status,'INPUT_COMMITTED');
 assert.throws(()=>later().readJoint(next),/OTHER_DAY/);
 assert.equal(f.run('save').status,'PERSISTED');
 assert.equal(later().readJoint(next),null);
 assert.equal(f.run('save').status,'ALREADY_SAVED');
 assert.equal(f.events.length,2);
});
test('next date can atomically replace only the completed earlier archive receipt, keeping its snapshot journal',()=>{
 const f=installedArchiveFixture();f.run('publish');f.run('save');const previous=f.port.getHead(),next='2026-12-21';
 const authority=ctx._makeConfirmedInputAuthority_(f.port,f.ports.cfg);
 const prior=authority.io.lock(()=>authority.io.readCommittedInputs()),oldSnapshot=authority.io.lock(()=>authority.io.readState());
 const evidence=structuredClone(prior.inputs);const r=evidence.closingPrices.data[0];
 evidence.closingPrices.data.push([next,r[1],r[2],124,'','NH_CLOSE']);
 evidence.closingPrices.contentSha=sha(evidence.closingPrices.data);evidence.closingPrices.asOf=next;
 evidence.closingPrices.marketDates.KRX=next;evidence.closingPrices.revision='next-fixture';
 const nextBundle=ctx._prepareConfirmedSourcePublication_(Object.fromEntries(Object.entries(evidence).map(([k,v])=>[k,v.data])),evidence,prior,hash);
 const binding={date:next,base:nextBundle.expected,source:nextBundle.source,controlSha:hash('control'),archiveSha:hash('next fixture'),rowsSha:hash('not yet saved')};
 const ports=ctx._archiveDayJointPorts734_(f.env,f.ports.cfg,next,f.port,()=>({singleWriter:true,controlSha:hash('control')}));
 assert.equal(ports.readJoint(next),null);
 ports.store.lock(()=>ports.publishJointLocked(nextBundle.bundle,binding,()=>{}));
 assert.equal(sha(ports.readJoint(next)),sha(binding));assert.notEqual(f.port.getHead().input.sha,previous.input.sha);
 assert.deepEqual(authority.io.lock(()=>authority.io.readState()),oldSnapshot);
 assert.equal(f.port.getPending(),null);assert.equal(f.events.length,3);
});

test('scheduled archive requires new explicit exact clock approval, earliest expired target and no uncertain journal',()=>{
 const f=installedArchiveFixture(),handler='runPendingTradeSnapshotRebuild',event={triggerUid:'approved-clock'};
 // The real archive authority, candidate, private backup and input/snapshot
 // write guards remain active. Stub only the reviewed rolling calendar and
 // existing clock validator; this fixture predates the general calendar.
 const saved=[ctx._confirmExistingSnapshotTrigger_,ctx._jointOutstandingCashDates734_,ctx._selectJointRollingDueDate734_];
 let clock=true,pending=false,due=date;
 ctx._confirmExistingSnapshotTrigger_=(_cfg,e,h)=>{assert.equal(h,handler);if(!clock||e!==event)throw Error('BAD_CLOCK');};
 ctx._jointOutstandingCashDates734_=()=>pending?[date]:[];
 ctx._selectJointRollingDueDate734_=()=>({outcome:'JOINT_CASH_PREDECESSOR_POLICY_EXPIRED',date:due});
 const run=(stage,scheduled)=>ctx._runConfirmedArchivedDay734_(f.env,f.ports,f.port,f.io.raw,f.io.codec,date,stage,scheduled);
 const make=stage=>{
  const key='archive_day_'+date+'_'+stage,old=f.pins[key],approval={...JSON.parse(f.files[old.id].text),scheduledRecoveryScope:'EXACT_REVIEWED_EXPIRED_TARGET_734',scheduledHandler:handler};
  f.pins[key]=f.put('archive-day-'+stage+'-734',approval);
  return {handler,event,pin:JSON.stringify(f.pins[key]),approval,budget:{mayStart:()=>true}};
 };
 try{
  const originalRef=f.pins['archive_day_'+date+'_publish'];
  const original=JSON.parse(f.files[originalRef.id].text);
  assert.throws(()=>run('publish',{handler,event,pin:JSON.stringify(originalRef),approval:original,budget:{mayStart:()=>true}}),/SCHEDULED_APPROVAL/);
  const reviewed=make('publish');
  clock=false;assert.throws(()=>run('publish',reviewed),/BAD_CLOCK/);clock=true;
  pending=true;assert.throws(()=>run('publish',reviewed),/SCHEDULED_JOURNAL/);pending=false;
  due='2026-12-16';assert.throws(()=>run('publish',reviewed),/SCHEDULED_PREDECESSOR/);due=date;
  assert.equal(f.events.length,0);
  assert.equal(run('publish',reviewed).status,'INPUT_COMMITTED');assert.equal(f.events.length,1);
  const write=make('save');assert.equal(run('save',write).readbackVerified,true);
  assert.equal(f.events.length,2);
 }finally{[ctx._confirmExistingSnapshotTrigger_,ctx._jointOutstandingCashDates734_,ctx._selectJointRollingDueDate734_]=saved;}
});

test('historical KMB date proof replays independently captured USD table and exact original workbook without an expired date pin',()=>{
 const f=setup(),p=JSON.parse(f.files[f.pins['archive_day_'+date].id].text),fx=JSON.parse(f.files[p.fxRef.id].text);
 const codec={hash,hashBytes:hash,decodeBase64:s=>Buffer.from(s,'base64'),decodeText:b=>b.toString('utf8')};
 const row='<tr><td>2026/12/18</td><td>1410.0</td><td>1</td><td>1400</td><td>1410</td><td>1390</td><td>1401</td><td>2,176</td></tr>';
 const table=(entry=row,currency='USD')=>'<select><option value="'+currency+'" selected>currency</option></select><table><tr><th>일자</th><th>매매기준율</th><th>전일대비</th><th>시가</th><th>고가</th><th>저가</th><th>종가</th><th>총거래금액<br>(백만불)</th></tr>'+entry+'</table>';
 const proof=(html=table())=>{const bytes=Buffer.from(html);return {scope:'HISTORICAL_KMB_DATED_TABLE_734',date,provider:fx.provider,
  url:'https://www.kmbco.com/kor/rate/exchange_rate.do',httpStatus:200,observedAt:now,rawSha:hash(bytes),base64:bytes.toString('base64')};};
 const record={code:'USD',provider:fx.provider,date,observedAt:now-60000,httpStatus:200,url:fx.sourceUrl,rawSha:fx.rawSha,base64:fx.base64,first:fx.first,closed:fx.closed,historicalDateProof:proof()};
 const prepared=ctx._prepareArchiveOriginal734_(date,record,now,codec);
 assert.equal(prepared.historicalDateProof.calendarStatus,'OPEN');
 assert.equal(prepared.historicalDateProof.rate,1410);
 assert.equal(prepared.historicalDateProof.volume,2176);
 assert.equal(prepared.calendarEvidenceSha,prepared.historicalDateProof.calendarEvidenceSha);
 assert.equal(prepared.rawSha,fx.rawSha);
 assert.throws(()=>ctx._prepareArchiveOriginal734_(date,{...record,historicalDateProof:proof(table(row.replace('1410.0','1400.0')))},now,codec),/RATE_OR_OPEN/);
 assert.throws(()=>ctx._prepareArchiveOriginal734_(date,{...record,historicalDateProof:proof(table(row.replace('2,176','0')))},now,codec),/RATE_OR_OPEN/);
 assert.throws(()=>ctx._prepareArchiveOriginal734_(date,{...record,historicalDateProof:proof(table(row+row))},now,codec),/DATE_ROW/);
 assert.throws(()=>ctx._prepareArchiveOriginal734_(date,{...record,historicalDateProof:proof(table(row,'EUR'))},now,codec),/CURRENCY/);
 assert.throws(()=>ctx._prepareArchiveOriginal734_(date,{...record,historicalDateProof:{...proof(),rawSha:hash('tampered')}},now,codec),/DIGEST/);
 assert.throws(()=>ctx._prepareArchiveOriginal734_(date,{...record,historicalDateProof:{...proof(),observedAt:now+1}},now,codec),/SCOPE/);
 assert.throws(()=>ctx._prepareArchiveOriginal734_(date,{...record,calendarEvidenceSha:hash('conflicting')},now,codec),/FX_DATE_PROOF_CONFLICT/);
 // The same complete proof is independently replayed at archive application.
 const replay=ctx._archiveKmbHistoricalDateProof734_(date,fx.rawSha,1410,prepared.historicalDateProof,now,hash,codec);
 assert.equal(sha(replay),sha(prepared.historicalDateProof));
 assert.throws(()=>ctx._archiveKmbHistoricalDateProof734_(date,fx.rawSha,1400,prepared.historicalDateProof,now,hash,codec),/RATE_OR_OPEN/);
 const state={source:p.expectedSource,controlSha:p.controlSha,pending:false,singleWriter:true};
 const pins={},env={...f.env,get:k=>pins[k]??null,set(k,v){assert.match(k,/backup_standalone_/);pins[k]=v;},
  find:name=>Object.entries(f.files).filter(([,x])=>x.name===name).map(([id,x])=>({id,name:x.name})),
  create(name,text){const id='fixture-'+hash(text);f.files[id]={name,text};return {id};}};
 const retained=ctx._retainReviewedArchiveOriginals734_(env,cfg,{scope:'ARCHIVE_ORIGINAL_INTAKE_ONLY_734',ownerReviewed:true,date,
  reviewedAt:now,expiresAt:now+60000,expectedSource:p.expectedSource,controlSha:p.controlSha,records:[record]},
  {inspect:()=>state,codec:{...codec,encodeBase64:b=>b.toString('base64')}});
 assert.equal(retained.publicationAuthorized,false);assert.equal(retained.retained.USD.needsApplicationApproval,true);
 const ref=retained.retained.USD.fxRef,raw=ctx._readJointCashRecord734_(env,cfg,ref,'kmb-fx-source');
 assert.equal(raw.calendarEvidenceSha,prepared.calendarEvidenceSha);assert.equal(sha(raw.historicalDateProof),sha(prepared.historicalDateProof));
 const prior=f.io.readBase(p.expectedSource).inputs.fx,rows=ctx._decodeKmbXls734_(codec.decodeBase64(raw.base64));
 const planned=ctx._planKmbMarCatchup734_(date,prior.data,rows,raw.first,raw.closed,date);
 assert.equal(planned.status,'APPEND_CANDIDATE_ONLY');
 const approvalFor=(r,rec)=>f.put('joint-fx-application-734',{ownerReviewed:true,scope:'HISTORICAL_KMB_EXACT_DATE_734',effectiveDate:date,
  sourceDate:date,observedAt:rec.observedAt,rawSha:rec.rawSha,rawRef:r,controlSha:p.controlSha,expectedSource:p.expectedSource,
  closeoutEvidenceSha:hash('closeout'),calendarEvidenceSha:rec.calendarEvidenceSha,calendarStatus:'OPEN',expiresAt:now+60000});
 const check=(ref,ap)=>ctx._verifyJointHistoricalKmb734_(env,cfg,{targetDate:date,expectedSource:p.expectedSource,controlSha:p.controlSha,
  retainedFxRef:ref,historicalFxApplicationRef:ap,independentEvidenceSha:ap.sha,status:'CHANGED_VERIFIED',
  evidence:{origin:'KMB_MAR_2026',marketDates:{FX:date}},data:prior.data.concat([planned.candidate])},prior,
  (r,k)=>ctx._readJointCashRecord734_(env,cfg,r,k),{...codec,decodeRaw:codec.decodeBase64});
 assert.equal(check(ref,approvalFor(ref,raw)),true);
 const altered={...raw,historicalDateProof:{...raw.historicalDateProof,volume:99999}},bad=f.put('kmb-fx-source',altered);
 pins['confirmed_install_'+cfg.epoch+'_backup_standalone_'+bad.sha]=JSON.stringify(bad);
 assert.throws(()=>check(bad,approvalFor(bad,altered)),/HISTORICAL_DATE_PROOF/);

});

test('PERSISTED predecessor is usable for read-only lineage only with immutable reviewed publication and actual exact snapshot receipt',()=>{
 const f=setup(),current=f.io.readBase({sourceGeneration:10}),old={...current,generation:9},from=ctx._confirmedInputManifest_(old,hash).source,to=ctx._confirmedInputManifest_(current,hash).source;
 const rows=[[prev,'100000','Fixture',1,100,100,100,0,0,0,'TEST','']],impacts=[{date:prev,rowsSha:sha(rows)}],controlSha=hash('control'),policySha=hash('policy'),evidenceSha=hash('evidence');
 const approval={date:prev,policyRef:{sha:policySha},jointEvidenceRef:{sha:evidenceSha},controlSha,impactSha:sha(impacts),expectedSource:from,nextSource:to};
 const ready=f.put('operating-readiness-review',{sourceEvidenceVerified:true,date:prev,source:to,rowsSha:sha(rows),policyApproval:approval});
 const review=f.put('publication-review',{sourceEvidenceVerified:true,operatingReadinessRef:ready,policyApproval:approval,data:{},evidence:{},targets:[{route:'DEVICE',date:prev,confirmed:true,reviewSha:hash('target'),source:to}]});
 const pub=f.put('publication',{sourceEvidenceVerified:true,sourceReviewRef:review,expectedSource:from,targetDates:[prev],policyApproval:approval,data:{},evidence:{}});
 const raw={state:'PERSISTED',publicationSha:pub.sha,intent:{date:prev,reviewSha:review.sha,reviewRef:review,evidenceSha,controlSha,policySha,expectedSource:from,nextSource:to,impacts}};
 const root='confirmed_install_'+cfg.epoch+'_',key=root+'joint_market734_'+prev;
 const pins={[key]:JSON.stringify(raw),[root+'control_ref']:JSON.stringify({sha:controlSha})};
 const snapshot={source:to,rows,digest:hash(JSON.stringify(rows)),journal:[{outcome:'PERSISTED',dates:[prev],source:to,
  eventId:ctx._confirmedInputWorkKey_(cfg.epoch,'DAILY_CLOSE',prev,to,hash),batchSha:hash(JSON.stringify([{date:prev,rows}]))}]};
 const env={...f.env,get:k=>pins[k]??null,find:name=>Object.entries(f.files).filter(([,x])=>x.name===name).map(([id,x])=>({id,name:x.name})),set:()=>assert.fail('read-only')};
 const a={io:{lock:fn=>fn(),readState:()=>snapshot}};
 const check=(scope=true)=>ctx._verifiedJointRecoveryPredecessor734_(env,cfg,a,{sha:controlSha},{prior:current,dates:[prev]},date,scope?{scope:'ARCHIVE_LINEAGE_READ_ONLY_734'}:null);
 const original=ctx._verifyJointCashRecord734_;let verified=0;
 ctx._verifyJointCashRecord734_=(_env,_cfg,v,active)=>{assert.equal(active,false);verified++;return ['publication','publication-review','operating-readiness-review'].includes(v.kind);};
 try{
  assert.equal(check(false),null,'normal scheduled/recovery path stays strict');
  assert.equal(check().publicationSha,pub.sha);assert.equal(verified,3);
  assert.equal(JSON.parse(pins[key]).state,'PERSISTED','no journal mutation');
  const receipt=snapshot.journal[0],batch=receipt.batchSha;receipt.batchSha=hash('wrong');
  assert.equal(check(),null);receipt.batchSha=batch;
  snapshot.journal.push({...receipt});assert.equal(check(),null);snapshot.journal.pop();
  const text=f.files[pub.id].text;f.files[pub.id].text+=' ';assert.equal(check(),null);f.files[pub.id].text=text;
  ctx._verifyJointCashRecord734_=()=>false;assert.equal(check(),null);
  ctx._verifyJointCashRecord734_=()=>true;const baseline=pins[key];pins[key]=JSON.stringify({...raw,state:'STARTED'});assert.equal(check(),null);pins[key]=baseline;
 }finally{ctx._verifyJointCashRecord734_=original;}
});
