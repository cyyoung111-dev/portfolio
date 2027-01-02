import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const load=n=>readFileSync(new URL(n+'.gs.txt',import.meta.url),'utf8');
const hash=t=>createHash('sha256').update(t).digest('hex');
function setup(){
 const db=new Map(),files=new Map(),calls={reads:0,writes:0},now=Date.parse("2027-01-04T18:00:00+09:00"),future=Number.MAX_SAFE_INTEGER;
 let clock=now;class Clock extends Date{static now(){return clock}}
 const roles={DISPATCH:'dispatch',CONTROL:'control',BACKUP:'backup'};
 const cfg={scope:'C45_ISOLATED734',integration:'C46',commonConnection:true,epoch:'candidate_private_test734',
  projectId:'test_private_project_734',externalFolderId:'external_folder_id',candidateSha:hash('candidate'),verifierSha:hash('verifier')};
 const base='portfolio_c4_'+cfg.epoch+'_c45_',root='confirmed_install_legacy_epoch734_';
 const legacy={epoch:'legacy_epoch734',projectId:cfg.projectId,cloudAppId:'cloud_application_734',identity:'cloud_application_734',
  maxObjectBytes:2000000,credentialSha:hash('current'),legacyCredentialSha:hash('old'),release:hash('package'),packageSha:hash('package'),
  triggers:{runConfirmedC15Dispatcher734:{uid:roles.DISPATCH},runConfirmedPortableBackup2230:{uid:roles.BACKUP}}};
 const props={getProperty:k=>db.get(k)??null,getProperties:()=>Object.fromEntries(db),setProperty:(k,v)=>{calls.writes++;db.set(k,v)}};
 const env={get:props.getProperty,projectId:()=>cfg.projectId,hash,hashBase64:t=>hash(Buffer.from(t,'base64')),now:Clock.now,
  readAppData:r=>{calls.reads++;return files.get(r.id)}};
 const gas={Date:Clock,PropertiesService:{getScriptProperties:()=>props},ScriptApp:{getScriptId:env.projectId},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
  Utilities:{newBlob:x=>({getBytes:()=>Buffer.from(x),getDataAsString:()=>Buffer.from(x).toString()}),base64Encode:b=>Buffer.from(b).toString('base64'),base64Decode:b=>Buffer.from(b,'base64'),
   Charset:{UTF_8:1},DigestAlgorithm:{SHA_256:1},computeDigest:(k,t)=>Array.from(Buffer.from(hash(typeof t==='string'?t:Buffer.from(t)),'hex'))},
  _snapshotGasOwnerTriggerInventory_:()=>['runConfirmedC15Dispatcher734','ownerRefreshSingleWriterClock734','runConfirmedPortableBackup2230'].map((handler,i)=>({handler,uid:Object.values(roles)[i],eventType:'CLOCK'}))};
 const x=vm.createContext(gas);
 for(const n of ['input-manifest','financial-calculator','input-authority','installation-entry','installed-owner-ports','source-publication',
  'c4-display734','c4-control734','c4-storage734','c4-backup734','c4-packed-runtime734','c4-raw-pack734','c4-checkpoint-calculator734',
  'c42-public-nav734','c42-changed-input734','c42-release-connection734','c45-autonomous-control734','c45-physical-connection734','c45-unified-process734',
  'c46-common-lineage734','c46-independent-lanes734','c46-native734','c46-business734','c46-terms-producer734'])vm.runInContext(load('confirmed-'+n),x,{filename:n});
 vm.runInContext(load('independent-writer-gate'),x);
 x._confirmedInstalledOwnerGasEnv734_=()=>env;
 const c=x._confirmedInputCanonical_,h=v=>hash(c(v));
 function file(kind,body){
  const text=c({...body,kind,projectId:legacy.projectId,epoch:legacy.epoch,packageSha:legacy.packageSha,cloudAppId:legacy.cloudAppId}),sha=hash(text);
  const ref={sha,id:sha.slice(0,24),name:'portfolio-owner-'+legacy.epoch+'-'+kind+'-'+sha+'.json'};
  files.set(ref.id,{text,name:ref.name});return ref;
 }
 const proof={candidateSha:cfg.candidateSha,seedSha:hash('seed'),verifierSha:cfg.verifierSha};
 const binding={proofSha:h(proof),seedSha:proof.seedSha,preparedSha:hash('prepared')};
 const state={schema:'C46_SINGLE_ROUTE_V1',epoch:cfg.epoch,projectId:cfg.projectId,roles,mode:'C46',candidateSha:cfg.candidateSha,binding,revision:0,claims:{}};
 db.set('portfolio_c46_operating_route_v1',c(state));db.set('confirmed_install_config_v1',c(legacy));
 const policy={from:now-60000,until:now+600000,roles:{dispatch:roles.DISPATCH,backup:roles.BACKUP},planRetryMs:60000,renewLeadMs:10000},policySha=h(policy);
 const g={from:policy.from,until:now+240000,renewAt:now-1000,policySha,operations:['DISPATCH','PLAN','SOURCE','FINANCE','VALUATION','BACKUP']};
 const next={...g,previous:h(g),renewAt:now+300000,until:policy.until};
 const terms={scope:'C46_REVIEWED_OPERATIONS_ONLY',ownerApproved:true,approvalReceipt:'fixture',binding,candidateSha:cfg.candidateSha,policy,
  financeCostMs:30000,days:[],grants:[{...g,refSha:h(g)},{...next,refSha:h(next)}]};
 const pin=()=>db.set(root+'c46_release_ref',c(file('c46-release-734',{config:cfg,scope:'C46_REVIEWED_RELEASE_ONLY',approvalReceipt:'fixture',
  ownerApproved:true,approvedAt:now-10000,until:policy.until,binding,dispatchUid:roles.DISPATCH,backupUid:roles.BACKUP,budgetMs:150000,saveReserveMs:15000,
  policySha,termsRef:file('c46-terms-734',terms)})));pin();
 const sha=hash('input'),ref={sha,id:'verified_input_file_id',seq:1,name:'portfolio-confirmed-'+legacy.epoch+'-input-1-'+sha+'.json'};
 db.set('confirmed_input_v1_'+legacy.epoch+'_head',c({epoch:legacy.epoch,input:ref}));
 const stamp=h({epoch:legacy.epoch,ref});
 const write=(key,v)=>db.set(base+key,c({...v,checksum:h(v)}));
 write('index',{schema:'C45_INDEX_ROOT_V1',epoch:cfg.epoch,revision:1,nextDue:future,rawDue:future,nextArchiveAt:future,preflight:{body:proof,proofSha:h(proof)}});
 write('control',{schema:'C45_CONTROL_V1',epoch:cfg.epoch,revision:1,policySha,lease:{refSha:h(g),renewAt:g.renewAt,until:g.until,policySha},
  renewRetryAt:0,inputStamp:stamp,observedStamp:stamp,cursor:null,queue:null,queueDue:future,nextPlanAt:future});
 const run=role=>x._c46Callback734_(role,{triggerUid:roles[role]},assert.fail);
 return {file,advance:ms=>clock+=ms,x,run,db,c,h,base,terms,pin,next,calls,env,cfg,legacy,write,now};
}
test('private installed owner: real dispatch lease successor and independent backup use the same physical route',()=>{
 const {run,db,base,h,next}=setup();
 const result=run('DISPATCH');assert.equal(result.status,'CONTROLLED');assert.equal(result.dispatch.status,'IDLE');
 assert.equal(JSON.parse(db.get(base+'control')).lease.refSha,h(next));
 const backup=run('BACKUP');assert.equal(backup.financial.status,'IDLE');assert.equal(backup.raw.status,'IDLE');
 assert.deepEqual(JSON.parse(db.get('portfolio_c46_operating_route_v1')).claims,{});
});
test('native lease rejects unapproved successors, broadened operations and ambiguous authority',()=>{
 const {run,terms,pin,db,base}=setup();
 terms.grants[1].operations=['BACKUP'];pin();
 assert.throws(()=>run('DISPATCH'),/GRANT/);
 assert.equal(JSON.parse(db.get(base+'control')).revision,1);
});
function seeded(append=false,through=null,mixed=false,anchorDate='2026-12-29'){
 const f=setup(),{x,c,h,cfg,legacy,base,terms,pin,write,db}=f,files=new Map(),max=Number.MAX_SAFE_INTEGER;
 const date='2026-12-30',prev=anchorDate,asset='005930',epoch=cfg.epoch,asOf=through??date;
 const month=date.slice(0,7),codeRows=[[asset,'Domestic','주식','','KRW','KRX']];
 const ledger=[[prev,'buy','','Domestic',asset,2,100,'주식','',0,'','','','trade-native-1']];
 if(append)ledger.push([date,"buy","","Domestic",asset,1,100,"주식","",0,"","","",append==='duplicate'?'trade-native-1':'trade-native-2']);
 const data={ledger,nav:[],fundUnits:[],closingPrices:[[prev,asset,'Domestic',110,'','NH_CLOSE']],fx:[],referenceData:{codeRows,settings:{}}};
 if(mixed){
  codeRows.push(['F00001','Fund','펀드','','KRW','']);
  ledger.push([date,'buy','','Fund','F00001',1,1000,'펀드','',0,'','','','trade-fund']);
 }
 if(through){
  if(!codeRows.some(r=>r[0]==='F00001'))codeRows.push(['F00001','Fund','펀드','','KRW','KRX']);
  data.nav.push([prev,'F00001','Fund',1200,prev,1000,1200,'','HANWHA_2045_CRPE']);
  if(mixed)data.nav.push(['2026-12-29','F00001','Fund',1210,'2026-12-29',1000,1210,'','HANWHA_2045_CRPE'],['2026-12-30','F00001','Fund',1220,'2026-12-30',1000,1220,'','HANWHA_2045_CRPE']);
  data.nav.push([through,'F00001','Fund',1200,prev,1000,1200,'','HANWHA_2045_CRPE']);
 }
 const schemas={ledger:'trade-rows-v2',nav:'fund-nav-rows-v1',fundUnits:'fund-unit-rows-v1',closingPrices:'price-history-rows-v1',fx:'fx-history-rows-v2',referenceData:'code-settings-v1'};
 const bundle={generation:1,calculationVersion:'gas-history-source-954fd4ae-r2',inputs:Object.fromEntries(Object.entries(data).map(([k,v])=>[k,
  {schema:schemas[k],revision:'rev1',asOf,origin:'isolated',confirmed:true,contentSha:h(v),data:v,marketDates:{KRX:prev,US:prev,FX:prev}}]))};
 const save=(name,text,external=false)=>{
  const id=hash([name,external].join('/')).slice(0,24),meta={id,name,spaces:[external?'drive':'appDataFolder'],trashed:false,
   ...(external?{ownedByMe:true,shared:false,version:'1',parents:[cfg.externalFolderId]}:{})};
  files.set(id,{meta,text});return meta;
 };
 const put=(kind,body)=>{
  const t=c({kind,epoch,body}),sha=hash(t),{id}=save('portfolio-c4-'+epoch+'-'+kind+'-'+sha+'.json',t);
  return {kind,sha,id};
 };
 x.ScriptApp.getOAuthToken=()=>'';x.Utilities.newBlob=b=>({getBytes:()=>Array.from(Buffer.from(b)),getDataAsString:()=>Buffer.from(b).toString()});
 x.Drive={Files:{get:id=>id===cfg.externalFolderId?{id,mimeType:'application/vnd.google-apps.folder',ownedByMe:true,shared:false,trashed:false,spaces:['drive']}:files.get(id)?.meta,
  create:(m,b)=>save(m.name,b.getDataAsString(),m.parents.includes(cfg.externalFolderId)),list:({q,spaces})=>({files:[...files.values()].filter(v=>v.meta.spaces.includes(spaces)&&q.includes(v.meta.name)).map(v=>v.meta)})}};
 x.UrlFetchApp={fetch:url=>{
  const t=files.get(url.split('/').pop().split('?')[0]).text;
  return {getResponseCode:()=>200,getContentText:()=>t,getContent:()=>Array.from(Buffer.from(t))};
 }};
 const legacyRef=(kind,value)=>{
  const t=c({kind,value,epoch:legacy.epoch,seq:1}),sha=hash(t),name='portfolio-confirmed-'+legacy.epoch+'-'+kind+'-1-'+sha+'.json';
  return {sha,name,seq:1,id:save(name,t).id};
 };
 const input=legacyRef('input',bundle),stamp=h({epoch:legacy.epoch,ref:input});
 db.set('confirmed_input_v1_'+legacy.epoch+'_head',c({epoch:legacy.epoch,revision:1,input,snapshot:legacyRef('snapshot',{})}));
 const control=JSON.parse(db.get(base+'control'));delete control.checksum;
 write('control',{...control,inputStamp:stamp,observedStamp:stamp});
 const contract={source:'NH',asset,classId:asset,unadjusted:true,validFrom:prev,validUntil:'2026-12-31',until:terms.policy.until};
 const calendar={session:'OPEN',sourceDate:date,date,publishAfter:Date.parse(date+'T16:00:00+09:00')};
 const spec={source:'NH',asset,classId:asset,sourceDate:date,date,route:'nh',contractSha:h(contract),calendarSha:h(calendar),session:'OPEN',
  authorityGeneration:h('auth'),firstDue:calendar.publishAfter,retryMs:60000,costMs:5000};
 const key=h([asset,'NH',date,asset,h(contract),h(calendar)]),financeVersion=h('finance');
 const plan={date,generation:1,previousPlanSha:null,inputStamp:stamp,specs:[spec],financeVersion,reuseKeys:[]};
 plan.planSha=h([date,1,null,stamp,[spec],financeVersion,null,[]]);
 terms.days=[{plan,contracts:[{spec,contract,calendar}],ledgerSha:h(ledger),masterSha:h(data.referenceData)}];pin();
 const text=c({Output_0:[{bsop_date:'26/12/30',iem_cd:asset,stck_clpr:'125'}]}),rawSha=hash(text);
 const obs={source:'NH',asset,date,sourceDate:date,key,contractSha:h(contract),calendarSha:h(calendar),rawSha,observedAt:calendar.publishAfter+5000,
  value:125,attemptId:h('attempt'),planGeneration:1};
 const codec=x._makeC4RawPack734_({hash,bytes:s=>Buffer.byteLength(s),verifyRaw:v=>hash(Buffer.from(v.text,'base64'))===v.rawSha,findVerifiedMember:()=>null,verifyMember:assert.fail},{epoch,maxBytes:2000000});
 const pack=codec.plan([{provider:'NH',asset,sourceDate:date,effectiveDate:date,receiptSha:h(obs),rawSha,encoding:'base64',text:Buffer.from(text).toString('base64')}]);
 const packs=pack.packs.map(p=>put('rawPack',p.envelope.body));
 const proof=put('rawReceiptSet',{schema:'C45_RECEIPT_SET_V1',packs,receipts:[obs],manifest:pack.manifest,manifestSha:pack.manifestSha});
 const day={schema:'C45_DAY_V1',date,previous:null,planSha:plan.planSha,generation:1,inputStamp:stamp,financeVersion,items:[{key,spec,proof,state:'VERIFIED',seq:1,nextDue:max}],
  finance:{status:'READY',nextDue:0},valuation:{status:'READY',nextDue:0},rawJobs:[{ref:proof,status:'READY',nextDue:0}],nextDue:0};
 const summary={capture:max,finance:0,earliest:date,routes:[],pending:1,valuation:0,valuationPending:1,rawPending:1,rawDue:0,minSourceCost:max,latest:null};
 const mr=put('sourceReceipt',{schema:'C45_MONTH_V1',month,days:[{date,ref:put('sourceReceipt',day),summary}]});
 const ir=put('sourceReceipt',{schema:'C45_INDEX_V1',months:[{month,ref:mr,summary}],routes:[],archive:null,previous:null});
 const root=JSON.parse(db.get(base+'index'));delete root.checksum;
 write('index',{...root,index:ir,nextDue:0,rawDue:0});
 const period={},contentIds={},coverage={};
 for(const [k,v] of Object.entries(data)){
  const part={schema:schemas[k],data:k==="ledger"||k==="nav"?v.slice(0,1):v};coverage[k]={asOf:prev};contentIds[k]=put(k,part);
  if(k!=='referenceData')period[k]=part;
 }
 const inputProofRef=put('sourceReceipt',{source:stamp});
 const head=put('monthCommit',{schema:'C4_PACKED_COMMIT_V1',month,date:prev,workSha:h('before'),previous:null,priorMonth:null,
  opening:null,nextOpening:null,master:contentIds.referenceData,period,contentIds,coverage,resultData:{candidate:true,rows:[]},
  display:put('display',{date:prev}),sourceRefs:[inputProofRef],inputProofRef,published:true,sealed:false,navGroupRefs:[],
  ledgerRoot:h(ledger.slice(0,1).map(r=>[r[13],{month,digest:h(r)}])),identity:h('identity')});
 const controlKey='portfolio_c4_'+epoch+'_control';
 db.set(controlKey,c({schema:'C4_CONTROL_V1',head,backed:null,sweep:null,backedReceipt:null}));
 return {...f,files,proof,head,bundle,stamp,put,getHead:()=>JSON.parse(db.get(controlKey)).head};
}
test('retained original NH bytes through owned GAS callback and monthly calculation, pointer and idle replay',()=>{
 const f=seeded(),result=f.run('DISPATCH');
 assert.equal(result.dispatch.out[0].finance,'COMMITTED',JSON.stringify(result));
 const head=f.getHead(),body=JSON.parse(f.files.get(head.id).text).body;
 assert.equal(body.date,'2026-12-30');assert.equal(body.previous.sha,f.head.sha);
 assert.equal(body.resultData.rows.length,1);
 const idx=JSON.parse(f.db.get(f.base+'index')),view=JSON.parse(f.files.get(idx.latest.ref.id).text).body;
 assert.deepEqual(view.valuation,{cost:200,value:250,pnl:50,returnPct:25,count:1});
 assert.equal(f.run('DISPATCH').dispatch.status,'IDLE');assert.deepEqual(f.getHead(),head);
});
test('independent RAW proof backed before valuation, then no RAW recopy',()=>{
 const f=seeded(),r=f.run('BACKUP');
 assert.equal(r.raw.copied,1,JSON.stringify(r));assert.deepEqual(f.getHead(),f.head);
 assert.equal(f.run('BACKUP').raw.attempted,0);
});
test('tampered RAW original cannot advance the financial pointer',()=>{
 const f=seeded(),pack=JSON.parse(f.files.get(f.proof.id).text).body.packs[0];
 f.files.get(pack.id).text+=' ';
 assert.throws(()=>f.run('DISPATCH'),/HASH/);
 assert.deepEqual(f.getHead(),f.head);
 // Lease closure permits reinspection, never acceptance of corrupted bytes.
 assert.throws(()=>f.run('DISPATCH'),/HASH/);assert.deepEqual(f.getHead(),f.head);
});
test('unrelated FX and omitted domestic holding cannot be introduced by an approved schedule',()=>{
 const f=seeded(),d=f.terms.days[0];
 const empty={...d,plan:{...d.plan,specs:[]}};
 const bundle=Object.fromEntries([]);
 const rows=[['2026-12-29','buy','','Domestic','005930',2,100,'주식','',0,'','','','trade-native-1']];
 const ref={codeRows:[['005930','Domestic','주식','','KRW','KRX']],settings:{}};
 bundle.inputs={ledger:{data:rows,contentSha:f.h(rows),confirmed:true,asOf:d.plan.date},referenceData:{data:ref,contentSha:f.h(ref),confirmed:true}};
 assert.throws(()=>f.x._c46NativeDemand734_(empty,bundle,hash),/COVERAGE/);
 assert.throws(()=>f.x._c46NativeDemand734_({...d,plan:{...d.plan,specs:[...d.plan.specs,{asset:'USD'}]}},bundle,hash),/COVERAGE/);
});

function calendarFixture(f){
 const d=f.terms.days[0],v=d.contracts[0],date=d.plan.date;
 const rules={schema:'C46_CALENDAR_V1',from:date,through:'2027-01-04',financeVersion:d.plan.financeVersion,
  masterSha:d.masterSha,calendarEvidenceSha:f.h('reviewed-calendar'),allowAppend:true,
  sessions:[{date,kind:'VALUATION',markets:{KRX:v.calendar}},{date:'2026-12-31',kind:'CLOSED'}],
  catalog:[{contract:v.contract,market:'KRX',route:v.spec.route,authorityGeneration:v.spec.authorityGeneration,retryMs:60000,costMs:5000}]};
 f.terms.days=[];f.terms.rolling=rules;f.pin();return rules;
}
test('calendar-only owner terms derive holdings, verify append prefix and preserve exact RAW on idle',()=>{
 const f=seeded(true);calendarFixture(f);
 const result=f.run('DISPATCH');
 assert.equal(result.dispatch.out[0].finance,'COMMITTED',JSON.stringify(result));
 const head=f.getHead(),view=JSON.parse(f.files.get(JSON.parse(f.db.get(f.base+'index')).latest.ref.id).text).body;
 assert.equal(view.valuation.cost,300);assert.equal(view.valuation.value,375);
 assert.equal(f.run('DISPATCH').dispatch.status,'IDLE');assert.deepEqual(f.getHead(),head);
});
test('regular factory registers new date from calendar and waits for publication without calling provider',()=>{
 const f=seeded(),rules=calendarFixture(f);
 rules.sessions[0].markets.KRX.publishAfter=f.now+180000;f.pin();
 const replace=(name,patch)=>{
  const old=JSON.parse(f.db.get(f.base+name));delete old.checksum;
  f.write(name,{...old,...patch});
 };
 replace('index',{index:f.put('sourceReceipt',{schema:'C45_INDEX_V1',months:[],routes:[],archive:null,previous:null}),nextDue:Number.MAX_SAFE_INTEGER,rawDue:Number.MAX_SAFE_INTEGER});
 replace('control',{nextPlanAt:0});
 const result=f.run('DISPATCH');
 const root=JSON.parse(f.db.get(f.base+'index'));
 assert.equal(root.nextDue,rules.sessions[0].markets.KRX.publishAfter,JSON.stringify(result));
 assert.deepEqual(f.getHead(),f.head);
 assert.equal(f.run('DISPATCH').dispatch.status,'IDLE');
});
test('year boundary requires matching provider interval, skips closure, preserves exact pending attempt',()=>{
 const f=seeded(),rules=calendarFixture(f),date='2027-01-04',at=Date.parse(date+'T16:00:00+09:00');
 rules.sessions.shift();rules.sessions.push({date,kind:'VALUATION',markets:{KRX:{date,sourceDate:date,session:'OPEN',publishAfter:at}}});
 const bundle=structuredClone(f.bundle);bundle.inputs.ledger.asOf=date;
 const compile=old=>f.x._c46RollingDays734_(rules,bundle,f.stamp,at,{identity:f.h,key:f.h},()=>old,hash);
 const held=compile(null);assert.equal(held.length,1);assert.equal(held[0].plan.date,date);
 assert.equal(held[0].plan.specs.length,0);assert.equal(held[0].holds[0].state,'NO_CONTRACT');assert.equal(held[0].plan.noDemandProof,undefined);
 const k=rules.catalog[0];
 rules.catalog.push({...k,contract:{...k.contract,validFrom:'2027-01-01',validUntil:'2027-02-01',until:at+86400000}});
 const [d]=compile(null);
 assert.equal(d.plan.date,date);assert.equal(d.plan.specs.length,1);
 const old={...d.plan,items:[{spec:d.plan.specs[0],attempt:'pending'}]};
 assert.equal(compile(old)[0].existing,true);
 assert.equal(compile({...old,inputStamp:f.h('changed')}).length,0);
});
test('ledger ID conflict cannot advance committed month',()=>{
 const f=seeded('duplicate');calendarFixture(f);
 try{f.run('DISPATCH')}catch(e){assert.match(e.message,/LEDGER|DUPLICATE|TRADE/)}
 assert.deepEqual(f.getHead(),f.head);
});
for(const variant of ['normal','interrupt','mixed','absent','reuse','ids'])test('dispatch exact observation, RAW resume and backup '+variant,()=>{
 const mixed=variant==='mixed',interrupt=variant==='interrupt'||variant==='ids';
 const f=seeded(true,null,mixed),rules=calendarFixture(f);
 if(mixed){
  rules.catalog.push({...rules.catalog[0],market:'NAV',contract:{...rules.catalog[0].contract,source:'KOFIA',asset:'F00001',classId:'008942',channel:'OFFICIAL_INBOX'}});
  rules.sessions[0].markets.NAV={date:rules.from,session:'CLOSED'};
 }
 if(variant==='reuse'){
  const member=JSON.parse(f.files.get(f.proof.id).text).body.manifest.bindings[0].member;
  rules.contentIndex=[{encoding:member.encoding,textSha:member.textSha,rawSha:member.rawSha,receipt:f.proof}];
  const create=f.x.Drive.Files.create;
  f.x.Drive.Files.create=(m,b)=>{assert.ok(!m.name.includes('-rawPack-')||m.parents.includes(f.cfg.externalFolderId));return create(m,b)};
 }
 rules.sessions[0].markets.KRX.publishAfter=f.now+90000;f.pin();
 const replace=(name,patch)=>{
  const old=JSON.parse(f.db.get(f.base+name));delete old.checksum;
  f.write(name,{...old,...patch});
 };
 replace('index',{index:f.put('sourceReceipt',{schema:'C45_INDEX_V1',months:[],routes:[],archive:null,previous:null}),nextDue:Number.MAX_SAFE_INTEGER,rawDue:Number.MAX_SAFE_INTEGER});
 replace('control',{nextPlanAt:0});
 if(variant==='ids'){fixedIdFixture(f);f.cfg.idBinding.revokeDispatch=true;f.pin()}
 vm.runInContext(load('owner-nh-operating-wire734'),f.x);
 f.db.set('NH_LIBRARY_OWNER_BINDING734',f.c({enabled:true,reviewed:true,consumerSha:f.h('consumer')}));
 f.db.set('NH_LIBRARY_OWNER_PROOF734',f.h('proof'));
 let calls=0;
 f.x.NhShared734={nhBeginRegular734:()=>({status:'ok',leaseId:'fixture'}),nhFinishRegular734:()=>({status:'ok'}),nhSyncDisplayMaster734:assert.fail,
  nhDailyClose734:({input})=>{calls++;return {status:200,bytes:Buffer.from(f.c({Output_0:[{bsop_date:'26/12/30',iem_cd:input.iem_cd,stck_clpr:'125'}]}))}}};
 f.run('DISPATCH');assert.equal(calls,0);assert.deepEqual(f.getHead(),f.head);
 f.advance(95000);
 if(variant==='absent'){
  const request=f.x.NhShared734.nhDailyClose734;
  f.x.NhShared734.nhDailyClose734=()=>{throw Error('NO_OBSERVATION')};
  f.run('DISPATCH');assert.deepEqual(f.getHead(),f.head);
  f.x.NhShared734.nhDailyClose734=request;f.advance(155000);
  f.run('DISPATCH');assert.equal(calls,0);f.advance(61000);
 }
 if(interrupt){
  const create=f.x.Drive.Files.create;
  let dropped=0;
  f.x.Drive.Files.create=(m,b)=>{
   if(m.name.includes('-rawReceiptSet-')){dropped++;throw Error('RECEIPT_OFFLINE')}
   return create(m,b);
  };
  f.run('DISPATCH');assert.equal(calls,1);assert.ok(dropped);assert.deepEqual(f.getHead(),f.head);
  f.x.Drive.Files.create=create;f.advance(155000);
 }
 const result=f.run('DISPATCH');
 assert.equal(calls,1,JSON.stringify(result));
 if(mixed)assert.deepEqual(f.getHead(),f.head);
 else assert.notEqual(f.getHead().sha,f.head.sha,JSON.stringify(result));
 assert.equal(f.run('BACKUP').raw.copied,1);f.run('DISPATCH');assert.equal(calls,1);
});
test('closed callback recovers exact lost outer ACK, unrelated token or ACTIVE remains held',()=>{
 const f=seeded(),k='portfolio_c46_operating_route_v1',orig=f.db.set.bind(f.db);
 let dropped=false;
 f.db.set=(key,v)=>{
  if(key===k&&!JSON.parse(v).claims.DISPATCH&&!dropped){dropped=true;throw Error('lost close')}
  return orig(key,v);
 };
 try{f.run('DISPATCH')}catch(e){assert.match(e.message,/lost close/)}
 const prior=f.getHead(),state=JSON.parse(f.db.get(k));
 assert.ok(dropped);assert.ok(state.claims.DISPATCH);
 const runKey=f.base+'run_DISPATCH',saved=f.db.get(runKey),lease=JSON.parse(saved);
 assert.equal(lease.state,'CLOSED');assert.equal(lease.outerClaim,state.claims.DISPATCH.id);
 for(const patch of [{outerClaim:f.h('other')},{state:'ACTIVE'}]){
  const {checksum,...body}=lease;f.write('run_DISPATCH',{...body,...patch});
  assert.equal(f.run('DISPATCH').status,'BUSY_OR_HELD');
 }
 orig(runKey,saved);
 assert.equal(f.run('DISPATCH').dispatch.status,'IDLE');assert.deepEqual(f.getHead(),prior);
});
test('financial head survives day ACK loss and converges without a second head commit',()=>{
 const f=seeded(),set=f.db.set.bind(f.db),index=f.base+'index',finance='portfolio_c4_'+f.cfg.epoch+'_control';
 let commits=0,hold=true,blocked=0;
 f.db.set=(key,v)=>{
  if(key===finance)commits++;
  if(key===index&&commits&&hold){blocked++;throw Error('ACK_LOST')}
  return set(key,v);
 };
 try{f.run('DISPATCH')}catch(e){assert.match(e.message,/ACK_LOST/)}
 assert.ok(blocked);assert.equal(commits,1);const head=f.getHead();
 hold=false;
 const r=f.run('DISPATCH');assert.equal(commits,1);assert.deepEqual(f.getHead(),head);
 assert.equal(f.run('DISPATCH').dispatch.status,'IDLE',JSON.stringify(r));
});
test('independent KRX OPEN remains admitted with NAV closed or unpublished and unapproved FX',()=>{
 const f=seeded(),rules=calendarFixture(f),b=structuredClone(f.bundle),date=rules.from;
 const {ledger,referenceData}=b.inputs;
 ledger.data.push(['2026-12-29','buy','','Fund','F00001',1,1000,'펀드','',0,'','','','fund-1']);
 referenceData.data.codeRows.push(['F00001','Fund','펀드','','KRW','']);
 ledger.contentSha=f.h(ledger.data);referenceData.contentSha=rules.masterSha=f.h(referenceData.data);
 const nav={...rules.catalog[0],market:'NAV',contract:{...rules.catalog[0].contract,source:'KOFIA',asset:'F00001',classId:'fund',channel:'OFFICIAL_INBOX'}};
 rules.catalog.push(nav);
 const market=rules.sessions[0].markets;
 market.NAV={date,session:'CLOSED'};
 const compile=()=>f.x._c46RollingDays734_(rules,b,f.stamp,f.now,{identity:f.h,key:f.h},()=>null,hash)[0];
 const d=compile();assert.equal(d.plan.specs.length,1);assert.equal(d.plan.specs[0].source,'NH');
 assert.equal(d.holds[0].state,'CLOSED');f.x._c46NativeDemand734_(d,b,hash);
 market.NAV={date,sourceDate:date,session:'NOT_PUBLISHED',publishAfter:f.now+60000};
 const later=compile();assert.equal(later.plan.specs.length,2);
 assert.equal(later.plan.specs.find(s=>s.source==='KOFIA').firstDue,f.now+60000);
 market.NAV.session='CORRECTED';assert.equal(compile().holds[0].state,'CORRECTION_HELD');
 market.NAV.revisionSha=f.h('correction');assert.notEqual(compile().plan.planSha,later.plan.planSha);
 assert.equal(f.x._c46MarAdapter734_({provider:'KMB_MAR_2026',method:'MAR',validFrom:date,validUntil:'2028-01-01'},'2027-01-04'),false);
});
test('closed month tail seals without publication and next scheduled date restores opening',()=>{
 const date='2027-01-04',f=seeded(false,date),rules=calendarFixture(f);
 const [original,late]=f.bundle.inputs.nav.data;
 const navGroup={code:'F00001',sourceDate:original[4],rows:[original]};
 const ref=f.put('navGroup',navGroup);
 rules.navGroups=[{code:navGroup.code,sourceDate:navGroup.sourceDate,boundary:'2026-12-31',effectiveSha:f.h(late),ref}];
 rules.allowClosedCutoff=true;f.cfg.financeRetryMs=60000;
 const k=rules.catalog[0];
 rules.catalog.push({...k,contract:{...k.contract,validFrom:date,validUntil:'2027-02-01'}});
 rules.sessions.push({date,kind:'VALUATION',markets:{KRX:{date,sourceDate:date,session:'OPEN',publishAfter:f.now-10000}}});
 f.pin();
 const ctrl=JSON.parse(f.db.get(f.base+'control'));delete ctrl.checksum;f.write('control',{...ctrl,nextPlanAt:0});
 vm.runInContext(load('owner-nh-operating-wire734'),f.x);
 f.db.set('NH_LIBRARY_OWNER_BINDING734',f.c({enabled:true,reviewed:true,consumerSha:f.h('consumer')}));
 f.db.set('NH_LIBRARY_OWNER_PROOF734',f.h('proof'));
 let calls=0;
 f.x.NhShared734={nhBeginRegular734:()=>({status:'ok',leaseId:'fixture'}),nhFinishRegular734:()=>({status:'ok'}),nhSyncDisplayMaster734:assert.fail,
  nhDailyClose734:({input})=>{calls++;return {status:200,bytes:Buffer.from(f.c({Output_0:[{bsop_date:'27/01/04',iem_cd:input.iem_cd,stck_clpr:'130'}]}))}}};
 const get=r=>JSON.parse(f.files.get(r.id).text).body;
 let first=f.run('DISPATCH');
 if(!get(f.getHead()).sealed){f.advance(65000);first=f.run('DISPATCH')}
 const sealed=get(f.getHead());
 assert.equal(sealed.sealed,true,JSON.stringify(first));assert.equal(sealed.published,false);
 assert.equal(sealed.date,'2026-12-31');assert.equal(get(sealed.display).date,'2026-12-30');
 f.advance(65000);const second=f.run('DISPATCH'),last=get(f.getHead());
 assert.equal(last.date,date,JSON.stringify(second));assert.deepEqual(last.opening,sealed.nextOpening);
 assert.deepEqual(last.navGroupRefs,[ref]);assert.deepEqual(last.period.nav.data,[late]);assert.equal(last.resultData.rows[0][7],260);assert.equal(calls,1);
});
test('38 synthetic independent inventory pins require exact classification before the seed',()=>{
 const {h,x}=setup(),io={hash},entries=[],pendingMarketReceipts=[];
 for(let n=0;n<38;n++){
  const key=h(['key',n]),jobSha=h(['job',n]),ref={id:'fixture-'+n,name:'pin-'+n,sha:h(['receipt',n])};
  pendingMarketReceipts.push({jobSha,ref});
  entries.push({key,parents:[],jobSha,receiptRef:ref,...(n===37?{status:'WAIT',date:'2026-12-30',rawJobSha:h('raw'),retentionProofSha:h('primary')}:{status:'VERIFIED',receiptProofSha:h(['proof',n])})});
 }
 const last=entries[37],roots=entries.slice(0,37).map(e=>e.key).sort(),rawJobsSha=h([[last.date,last.rawJobSha]]);
 const summary={schema:'C46_LINEAGE_COVERAGE_V2',total:38,inventorySha:h(entries.map(e=>e.key).sort()),requiredRootsSha:h(roots),requiredKeysSha:h(roots),
  requiredCount:37,coverageSha:h(entries.slice().sort((a,b)=>a.key.localeCompare(b.key))),verified:37,waiting:1,
  retainedPendingSha:h([[last.key,last.jobSha,last.receiptRef.sha,last.rawJobSha,last.date,last.retentionProofSha]]),retainedRawJobsSha:rawJobsSha,retainedRawJobsCount:1};
 const check=pins=>x._verifyC46CommonCoverage734_(io,{evidence:{pendingMarketReceipts:pins}},summary,{entries,requiredRoots:roots});
 assert.equal(check(pendingMarketReceipts).rawJobsSha,rawJobsSha);
 assert.throws(()=>check(pendingMarketReceipts.slice(1)),/CLASSIFICATION/);
 assert.equal(check([...pendingMarketReceipts,pendingMarketReceipts[0]]).rawJobsCount,1);
});
test('a new correction against a settled date is isolated rather than overwritten',()=>{
 const f=seeded(),r=calendarFixture(f),date=r.from,settled={finance:{status:'VERIFIED'},valuation:{status:'VERIFIED'},items:[]};
 const pending=new Set();
 Object.assign(r.sessions[0].markets.KRX,{session:'CORRECTED',revisionSha:f.h('new-official-row')});
 assert.equal(f.x._c46RollingDays734_(r,f.bundle,f.stamp,f.now,{key:f.h},()=>settled,hash,pending).length,0);
 assert.deepEqual([...pending],[date]);
});
test('denied route needs both independent readbacks, applies only to one exact root',()=>{
 const f=seeded(),{db,base,c,h,file,terms,put}=f,d=terms.days[0],s=d.plan.specs[0],key=h([s.asset,s.source,s.sourceDate,s.classId,s.contractSha,s.calendarSha]);
 const route=h([s.source,s.route,s.contractSha,s.authorityGeneration]),max=Number.MAX_SAFE_INTEGER;
 const denial={key:route,state:'BLOCKED',until:max,authorityGeneration:s.authorityGeneration};
 const item={key,spec:s,state:'WAIT_UNTIL',nextDue:s.firstDue,attempt:null,seq:1};
 const day={schema:'C45_DAY_V1',...d.plan,previous:null,items:[item],finance:{status:'READY',nextDue:0},
  valuation:{status:'READY',nextDue:0},rawJobs:[],nextDue:max};
 const summary={capture:max,finance:max,earliest:s.date,routes:[[route,s.firstDue]],pending:1,valuation:max,valuationPending:1,rawPending:0,rawDue:max,minSourceCost:5000,latest:null};
 const month=s.date.slice(0,7),mr=put('sourceReceipt',{schema:'C45_MONTH_V1',month,days:[{date:s.date,ref:put('sourceReceipt',day),summary}]});
 const prior=JSON.parse(db.get(base+'index'));delete prior.checksum;
 const index=put('sourceReceipt',{schema:'C45_INDEX_V1',months:[{month,ref:mr,summary}],routes:[denial],archive:null,previous:null});
 f.write('index',{...prior,index,nextDue:max,rawDue:max});
 const root=()=>JSON.parse(db.get(base+'index'));
 const g=terms.grants[1],request={scope:'C46_REOPEN_ONE_DENIED_ROUTE',grantSha:g.refSha,from:f.now,until:g.until,
   date:s.date,key,route,rootSha:h(root()),inputStamp:d.plan.inputStamp,planSha:d.plan.planSha,denialSha:h(denial),authorityGeneration:s.authorityGeneration};
 const providerRef=file('c46-provider-restored-734',{scope:'EXACT_PROVIDER_ACCESS_RESTORED',route,denialSha:h(denial),authorityGeneration:s.authorityGeneration,contractSha:s.contractSha,source:s.source,observedAt:f.now});
 const ownerRef=file('c46-route-approval-734',{scope:request.scope,policySha:g.policySha,ownerApproved:true,approvalReceipt:'synthetic',providerRef,candidateSha:f.cfg.candidateSha,requestSha:h(request),approvedAt:f.now});
 let calls=0;
 vm.runInContext(load('owner-nh-operating-wire734'),f.x);
 db.set('NH_LIBRARY_OWNER_BINDING734',c({enabled:true,reviewed:true,consumerSha:h('consumer')}));
 db.set('NH_LIBRARY_OWNER_PROOF734',h('proof'));
 f.x.NhShared734={nhBeginRegular734:()=>({status:'ok',leaseId:'fixture'}),nhFinishRegular734:()=>({status:'ok'}),nhSyncDisplayMaster734:assert.fail,
  nhDailyClose734:()=>{calls++;return {status:403}}};
 f.run('DISPATCH');assert.equal(calls,0);
 terms.routeReceipt={...request,providerRef,ownerRef:providerRef};f.pin();f.run('DISPATCH');
 assert.equal(calls,0);assert.equal(h(root()),request.rootSha);
 terms.routeReceipt.ownerRef=ownerRef;f.pin();const r=f.run('DISPATCH');
 assert.equal(calls,1,JSON.stringify(r));assert.notEqual(h(root()),request.rootSha);
 f.run('DISPATCH');assert.equal(calls,1);assert.deepEqual(f.getHead(),f.head);
});
test('input revision after valuation reuses exact observed receipt only ahead of the financial frontier',()=>{
 const f=seeded(true),rules=calendarFixture(f),{base,db,c,h,put}=f;
 const get=r=>JSON.parse(f.files.get(r.id).text).body;
 const root=JSON.parse(db.get(base+'index')),ir=get(root.index),month=get(ir.months[0].ref),slot=month.days[0],old=get(slot.ref);
 const stale=h('prior-stamp');
 old.inputStamp=stale;old.planSha=h([old.date,1,null,stale,old.items.map(i=>i.spec),old.financeVersion,null,[]]);
 old.valuation={status:'VERIFIED',inputStamp:stale,ref:put('display',{date:rules.from,inputStamp:stale})};
 slot.ref=put('sourceReceipt',old);ir.months[0].ref=put('sourceReceipt',month);
 delete root.checksum;f.write('index',{...root,index:put('sourceReceipt',ir)});
 const ctl=JSON.parse(db.get(base+'control'));delete ctl.checksum;
 f.write('control',{...ctl,inputStamp:stale,observedStamp:stale});
 const result=f.run('DISPATCH');
 assert.equal(get(f.getHead()).date,rules.from,JSON.stringify(result));
 const next=get(get(get(JSON.parse(db.get(base+'index')).index).months[0].ref).days[0].ref);
 assert.equal(next.generation,2);assert.equal(next.inputStamp,f.stamp);assert.deepEqual(next.items[0].proof,f.proof);
 assert.equal(next.finance.status,'VERIFIED');assert.equal(get(next.valuation.ref).valuation.value,375);
});
test('release replaced during Drive lookup prevents subsequent primary or external creation',()=>{
 for(const role of ['DISPATCH','BACKUP']){
  const f=seeded(),files=f.x.Drive.Files,list=files.list;
  let revoked=false,creates=0;
  const create=files.create;
  files.list=q=>{
   const r=list(q);
   if(!revoked&&q.q.includes('portfolio-c4-')){revoked=true;f.db.delete('confirmed_install_'+f.legacy.epoch+'_c46_release_ref')}
   return r;
  };
  files.create=(...args)=>{if(revoked)creates++;return create(...args)};
  try{f.run(role)}catch(e){assert.match(e.message,/FENCED|AUTHORITY|HELD|STORAGE|READBACK/)}
  assert.ok(revoked);assert.equal(creates,0);assert.deepEqual(f.getHead(),f.head);
 }
});

function fixedIdFixture(f=seeded()){
 const {x,db,c,h,cfg,files}=f,api=x.Drive.Files,app='appDataFolder';
 let token=h('generation-1'),seq=0;
 const stats={batches:[],creates:[],late:[],locked:false};
 x.LockService.getScriptLock=()=>({tryLock:()=>{assert.equal(stats.locked,false);stats.locked=true;return true},releaseLock:()=>{stats.locked=false}});
 api.generateIds=({space,count})=>{
  assert.equal(stats.locked,false);stats.batches.push(space);
  return {ids:Array.from({length:count},()=>hash('synthetic-'+space+'-'+seq++).slice(0,26))};
 };
 api.create=(m,b)=>{
  assert.equal(stats.locked,false);assert.ok(m.id);stats.creates.push(m.id);
  const save=()=>{
   if(files.has(m.id))throw Error('409');
   const ext=m.parents[0]!==app,meta={id:m.id,name:m.name,spaces:[ext?'drive':app],trashed:false,...(ext?{parents:m.parents,shared:false,ownedByMe:true,version:'1'}:{})};
   files.set(m.id,{meta,text:b.getDataAsString()});return meta;
  };
  if(stats.delay){stats.late.push(save);throw Error('TIMEOUT')}
  const result=save();if(stats.lost)throw Error('ACK');return result;
 };
 const previous={readProofs:()=>[],commitProof:()=>true},plain=x._makeC4GasStorageTransport734_(cfg,previous);
 const inventory=[...files.values()].filter(v=>v.meta.name.startsWith('portfolio-c4-')).map(v=>({parent:app,id:v.meta.id,name:v.meta.name,sha:hash(v.text)}));
 cfg.idBinding={schema:'C46_FIXED_ID_V2',seedSha:h(inventory)};
 const seed=x._c46IdSeed734_(cfg,inventory,plain);
 for(const [k,v] of Object.entries(seed))db.set(k,v);
 f.pin();
 const client=()=>{
  const generation=token,port={...previous,beforeCreate:()=>generation===token,generation:()=>generation};
  const t=x._makeC4GasStorageTransport734_(cfg,port);
  return {...t,...x._makeC4Storage734_(t,cfg)};
 };
 const data=n=>{const text=c({kind:'rawPack',epoch:cfg.epoch,body:{n}});return [{kind:'rawPack',sha:hash(text)},text]};
 return {...f,stats,app,client,data,rotate:()=>{token=h(token)},inventory,plain};
}

for(const external of [false,true])test('fixed Drive ID survives delayed create and superseded generation '+external,()=>{
 const f=fixedIdFixture(),a=f.client(),op=external?'ensureExternal':'ensureLocal',args=f.data(55);
 f.stats.delay=true;assert.throws(()=>a[op](...args));
 f.rotate();f.stats.delay=false;
 assert.throws(()=>a[op](...args),/FENCED/);
 const b=f.client(),v=b[op](...args);
 assert.equal(v.verified,true);assert.equal(f.stats.creates.length,2);
 assert.equal(f.stats.creates[0],f.stats.creates[1]);assert.throws(f.stats.late[0],/409/);
 assert.equal(b[op](...args).verified,true);assert.equal(f.stats.creates.length,2);
});
test('fixed Drive ID normal callback uses shared proof and generation fencing',()=>{
 const f=fixedIdFixture();f.stats.lost=true;
 const r=f.run('DISPATCH');assert.equal(r.dispatch.out[0].finance,'COMMITTED',JSON.stringify(r));
 const b=f.run('BACKUP');assert.equal(b.raw.copied,1,JSON.stringify(b));
 const before=f.stats.creates.length;assert.equal(f.run('DISPATCH').dispatch.status,'IDLE');
 assert.equal(f.stats.creates.length,before);assert.ok(f.stats.batches.includes('drive'));assert.ok(f.stats.batches.includes(f.app));
});
test('fixed Drive ID attempt conflict checks bytes and immutable payload',()=>{
 const f=fixedIdFixture(),a=f.client(),id=f.h('attempt'),n='portfolio-c4-'+f.cfg.epoch+'-attempt-'+id+'.json';
 const t=f.c({epoch:f.cfg.epoch,attemptId:id});
 f.stats.delay=true;assert.throws(()=>a.create(n,t,f.app));
 const saved=f.stats.late[0]();f.stats.delay=false;f.rotate();
 const b=f.client();assert.equal(b.create(n,t,f.app).id,saved.id);
 assert.throws(()=>b.create(n,t+' ',f.app),/PAYLOAD/);
 f.files.get(saved.id).text='{}';
 assert.throws(()=>b.create(n,t,f.app),/CONFLICT_BYTES/);
});
test('fixed Drive ID duplicate batch and access rejection never publish',()=>{
 const f=fixedIdFixture(),api=f.x.Drive.Files,a=f.client(),args=f.data(70),generate=api.generateIds;
 api.generateIds=()=>({ids:Array(16).fill('duplicate_test_id')});
 assert.throws(()=>a.ensureLocal(...args),/DUPLICATE/);
 assert.equal(f.stats.creates.length,0);api.generateIds=generate;
 api.create=()=>{throw Error('403')};
 assert.throws(()=>a.ensureLocal(...args),/403/);
});
test('fixed Drive ID sealed bucket survives restart and rejects archive corruption',()=>{
 const f=fixedIdFixture(),a=f.client(),cfg=f.cfg,ns=f.h([cfg.idBinding.schema,cfg.projectId,cfg.epoch,cfg.externalFolderId,cfg.idBinding.seedSha]);
 const items=[];
 for(let j=0;items.length<18&&j<2000;j++){
  const args=f.data(j),name='portfolio-c4-'+cfg.epoch+'-rawPack-'+args[0].sha+'.json';
  if(f.h([ns,f.app,name])[0]==='c')items.push(args);
 }
 assert.equal(items.length,18);
 for(const args of items)a.ensureLocal(...args);
 const raw=f.db.get('portfolio_c46_ids_'+ns+'_c'),head=JSON.parse(raw);
 assert.ok(raw.length<=8000&&head.previous);assert.equal(f.stats.batches.length,2);
 assert.equal(f.client().ensureLocal(...items[0]).verified,true);
 f.files.get(head.previous.id).text='{}';
 assert.throws(()=>f.client().ensureLocal(...items[0]),/PAGE_DIGEST/);
});
test('fixed Drive ID expired backup is revoked only under matching authority and generation',()=>{
 const f=fixedIdFixture();f.cfg.idBinding.revokeBackup=true;f.pin();
 const original=f.db.set.bind(f.db),key=f.base+'run_BACKUP';
 f.db.set=(k,v)=>{if(k===key&&JSON.parse(v).state==='CLOSED')throw Error('interrupted');return original(k,v)};
 assert.throws(()=>f.run('BACKUP'));f.db.set=original;
 const active=JSON.parse(f.db.get(key)),{checksum,...body}=active;
 assert.equal(active.state,'ACTIVE');assert.equal(f.run('BACKUP').status,'BUSY_OR_HELD');
 f.advance(151000);f.write('run_BACKUP',{...body,fixedScope:f.h('other')});
 assert.equal(f.run('BACKUP').status,'BUSY_OR_HELD');
 original(key,f.c(active));
 const result=f.run('BACKUP');assert.notEqual(result.status,'BUSY_OR_HELD');
 const next=JSON.parse(f.db.get(key));assert.equal(next.state,'CLOSED');assert.notEqual(next.token,active.token);
});
test('fixed Drive ID property ACK loss reconciles once and duplicate name blocks reuse',()=>{
 const f=fixedIdFixture(),client=f.client(),save=f.db.set.bind(f.db),args=f.data(31);
 f.db.set=(k,v)=>{save(k,v);if(k.startsWith('portfolio_c46_ids_'))throw Error('LOST')};
 client.ensureLocal(...args);
 assert.equal(f.stats.creates.length,1);
 const file=f.files.get(f.stats.creates[0]),id='different_physical_file';
 f.files.set(id,{...file,meta:{...file.meta,id}});
 assert.throws(()=>client.ensureLocal(...args),/AMBIGUOUS/);
 assert.equal(f.stats.creates.length,1);
});
test('fixed Drive ID expired capability between mint and intent cannot write',()=>{
 const f=fixedIdFixture(),client=f.client(),api=f.x.Drive.Files,orig=api.generateIds;
 api.generateIds=q=>{const issued=orig(q);f.rotate();return issued};
 assert.throws(()=>client.ensureLocal(...f.data(52)),/FENCED/);
 assert.equal(f.stats.creates.length,0);
});

test('indexed ID reviewed migration 2500 records, cold lookups and idle costs',()=>{
 const f=fixedIdFixture(),{cfg,x,files,inventory,app,plain}=f;
 const all=inventory.slice(),inputs=[];
 for(let i=0;i<2500;i++){
  const args=f.data(i),[r,text]=args,name='portfolio-c4-'+cfg.epoch+'-rawPack-'+r.sha+'.json',id=f.h(name);
  files.set(id,{text,meta:{id,name,trashed:false,spaces:[app]}});
  inputs.push(args);all.push({name,parent:app,id,sha:r.sha});
 }
 cfg.idBinding={schema:'C46_FIXED_ID_V2',seedSha:f.h(all),exclusiveNames:true};
 let pages=0;
 const slots=x._c46IdSeed734_(cfg,all,{...plain,seedPage({name,text}){
  const id=f.h(name);pages++;files.set(id,{text,meta:{id,name,trashed:false,spaces:[app]}});return id;
 }});
 for(const [k,v] of Object.entries(slots)){assert.ok(v.length<=8000);f.db.set(k,v)}
 f.pin();
 const counts={get:0,list:0,media:0,create:0};
 for(const [o,k,n] of [[x.Drive.Files,'get','get'],[x.Drive.Files,'list','list'],[x.UrlFetchApp,'fetch','media'],[x.Drive.Files,'create','create']]){
  const old=o[k];o[k]=(...args)=>{counts[n]++;return old(...args)};
 }
 const sample=()=>{const result={...counts};for(const k in counts)counts[k]=0;return result};
 for(const i of [0,1234,2499]){
  assert.ok(f.client().ensureLocal(...inputs[i]).verified);
  assert.deepEqual(sample(),{get:3,list:0,media:3,create:0});
 }
 const a=f.client(),args=f.data('new');assert.ok(a.ensureLocal(...args).verified);
 const fresh=sample();assert.deepEqual(fresh,{get:2,list:0,media:3,create:1});
 assert.ok(a.ensureLocal(...args).verified);const hot=sample();
 assert.deepEqual(hot,{get:1,list:0,media:1,create:0});
 assert.equal(f.run('DISPATCH').dispatch.out[0].finance,'COMMITTED');sample();
 assert.equal(f.run('DISPATCH').dispatch.status,'IDLE');const idle=sample();
 assert.deepEqual(idle,{get:0,list:0,media:0,create:0});
 console.log({pages,fresh,hot,idle});
});
test('indexed ID unsubmitted locator after CAS resumes once, ambiguous metadata holds',()=>{
 const f=fixedIdFixture(),a=f.client(),id=f.h('pre'),n='portfolio-c4-'+f.cfg.epoch+'-attempt-'+id+'.json';
 const t=f.c({epoch:f.cfg.epoch,attemptId:id}),set=f.db.set.bind(f.db);
 f.db.set=(k,v)=>{set(k,v);if(k.startsWith('portfolio_c46_ids_'))f.rotate()};
 assert.throws(()=>a.create(n,t,f.app),/FENCED/);
 assert.equal(f.stats.creates.length,0);f.db.set=set;
 const b=f.client(),q=b.findExact(n,f.app);
 assert.equal(b.readBytes(q.files[0].id),t);assert.equal(f.stats.creates.length,1);
 f.x.Drive.Files.list=()=>({files:[]});
 for(const code of [401,403,404,500]){
  f.x.Drive.Files.get=()=>{throw Error(String(code))};
  assert.throws(()=>b.findExact(n,f.app),new RegExp(String(code)));
 }
 assert.equal(f.stats.creates.length,1);
});
test('indexed ID dispatch interruption after financial CAS reconciles without republishing',()=>{
 const f=fixedIdFixture();f.cfg.idBinding.revokeDispatch=true;f.pin();
 const save=f.db.set.bind(f.db),k=f.base+'run_DISPATCH',financial='portfolio_c4_'+f.cfg.epoch+'_control';
 let commits=0,interrupt=true;
 f.db.set=(key,v)=>{
  if(key===financial)commits++;
  if(interrupt&&commits&&(key===f.base+'index'||key===k))throw Error('STOP');
  return save(key,v);
 };
 assert.throws(()=>f.run('DISPATCH'));interrupt=false;
 const head=f.getHead(),prior=JSON.parse(f.db.get(k)),{checksum,...body}=prior;
 assert.equal(commits,1);assert.equal(prior.exposure,'LOCAL');
 f.advance(151000);
 f.write('run_DISPATCH',{...body,exposure:'PROVIDER'});
 assert.equal(f.run('DISPATCH').status,'BUSY_OR_HELD');
 save(k,f.c(prior));
 const effect=f.db.get(f.base+'effect');assert.ok(effect);
 save(f.base+'effect','{}');assert.equal(f.run('DISPATCH').status,'BUSY_OR_HELD');
 save(f.base+'effect',effect);
 const r=f.run('DISPATCH');assert.notEqual(r.status,'BUSY_OR_HELD');
 assert.equal(commits,1);assert.deepEqual(f.getHead(),head);
 assert.equal(f.run('DISPATCH').dispatch.status,'IDLE');
});

// Cut the synthetic execution at an actual callback / Drive boundary. Only
// storage visible at that instant survives, including the inner ACTIVE lease.
for(const phase of ['request','response','intent','raw','finance','independent','permissions','proof','hidden','closed'])test('provider interruption '+phase,()=>{
 const mixed=['independent','closed'].includes(phase),f=seeded(true,null,mixed),rules=calendarFixture(f);
 const {x,db,files,base,c}=f;
 if(mixed){
  rules.catalog.push({...rules.catalog[0],market:'NAV',route:'fund',contract:{...rules.catalog[0].contract,source:'KOFIA',asset:'F00001',classId:'008942',channel:'OFFICIAL_INBOX'}});
  rules.sessions[0].markets.NAV=phase==='closed'?{date:rules.from,session:'CLOSED'}:{...rules.sessions[0].markets.KRX,publishAfter:f.now+180000};
 }
 rules.sessions[0].markets.KRX.publishAfter=f.now+90000;
 function patch(k,p){const {checksum,...v}=JSON.parse(db.get(base+k));f.write(k,{...v,...p})}
 patch('index',{index:f.put('sourceReceipt',{schema:'C45_INDEX_V1',months:[],routes:[],archive:null,previous:null}),nextDue:Number.MAX_SAFE_INTEGER,rawDue:Number.MAX_SAFE_INTEGER});
 patch('control',{nextPlanAt:0});
 fixedIdFixture(f);Object.assign(f.cfg.idBinding,{revokeDispatch:true,isolateReads:phase==='permissions'?['KOFIA']:['NH','KOFIA']});f.pin();
 vm.runInContext(load('owner-nh-operating-wire734'),x);
 db.set('NH_LIBRARY_OWNER_BINDING734',c({enabled:true,reviewed:true,consumerSha:f.h('consumer')}));
 db.set('NH_LIBRARY_OWNER_PROOF734',f.h('proof'));
 let captured,nh=0,nav=0;
 const snap=k=>{if(!captured&&phase===k)captured=[new Map(db),new Map(files)]};
 x.NhShared734={nhBeginRegular734:()=>({status:'ok',leaseId:'fixture'}),nhFinishRegular734:()=>({status:'ok'}),nhSyncDisplayMaster734:assert.fail,
  nhDailyClose734:({input})=>{nh++;snap('request');snap('independent');snap('permissions');snap('proof');snap('closed');return {status:200,bytes:Buffer.from(c({Output_0:[{bsop_date:'26/12/30',iem_cd:input.iem_cd,stck_clpr:'126'}]}))}}};
 const meta=x.Drive.Files.create,save=db.set.bind(db);
 x.Drive.Files.create=(m,b)=>{
  const result=meta(m,b);
  if(m.name.includes('-attempt-')){snap('intent');snap('hidden')}
  if(m.name.includes('-rawPack-'))snap('raw');
  return result;
 };
 db.set=(k,v)=>{save(k,v);if(k==='portfolio_c4_'+f.cfg.epoch+'_control')snap('finance')};
 const end=x.NhShared734.nhDailyClose734;
 x.NhShared734.nhDailyClose734=q=>{const r=end(q);Object.defineProperty(r,'bytes',{enumerable:true,get(){snap('response');return Buffer.from(c({Output_0:[{bsop_date:'26/12/30',iem_cd:q.input.iem_cd,stck_clpr:'126'}]}))}});return r};
 const inbox=x._readKofiaHanwhaDisclosureGas734_;
 x._readKofiaHanwhaDisclosureGas734_=(...args)=>{nav++;return inbox(...args)};
 f.run('DISPATCH');f.advance(95000);f.run('DISPATCH');
 assert.ok(captured);assert.equal(nh,1);assert.equal(nav,0);
 for(const [i,m] of [db,files].entries()){m.clear();for(const [k,v] of captured[i])m.set(k,v)}
 assert.equal(JSON.parse(db.get(base+'run_DISPATCH')).exposure,'PROVIDER');
 assert.equal(f.run('DISPATCH').status,'BUSY_OR_HELD');
 const previous=f.getHead();
 f.advance(155000);
 if(phase==='proof'){
  const {checksum,...lease}=JSON.parse(db.get(base+'run_DISPATCH'));
  f.write('run_DISPATCH',{...lease,observation:{...lease.observation,attemptsSha:f.h('different')}});
 }
 if(phase==='hidden'){
  const get=x.Drive.Files.get;
  const list=x.Drive.Files.list;
  x.Drive.Files.list=q=>q.q.includes('-attempt-')?{files:[]}:list(q);
  x.Drive.Files.get=(id,q)=>{if(files.get(id)?.meta.name.includes('-attempt-'))throw Error('404');return get(id,q)};
 }
 const r=f.run('DISPATCH');
 if(['permissions','proof'].includes(phase)){
  assert.equal(r.status,'BUSY_OR_HELD');assert.equal(nh,1);assert.deepEqual(f.getHead(),previous);return;
 }
 assert.notEqual(r.status,'BUSY_OR_HELD',JSON.stringify(r));
 assert.equal(nh,1);
 assert.equal(nav,phase==='independent'?1:0,JSON.stringify(r));
 if(phase==='raw')assert.notDeepEqual(f.getHead(),previous);
 else assert.deepEqual(f.getHead(),previous);
 if(phase==='finance')assert.notDeepEqual(previous,f.head);
 if(!['raw','finance'].includes(phase)){
  const obj=r=>JSON.parse(files.get(r.id).text).body;
  const index=obj(JSON.parse(db.get(base+'index')).index),day=obj(obj(index.months[0].ref).days[0].ref);
  const pending=day.items.find(i=>i.spec.source==='NH');
  assert.ok(pending.attempt);assert.equal(pending.state,'RECONCILE');
  assert.notEqual(day.finance.status,'VERIFIED');
 }
 assert.notEqual(f.run('BACKUP').status,'BUSY_OR_HELD');
});

test('durable retained native REVIEW and advance use fixed ID storage, no grant from read request',()=>{
 const {x,c,h,db,legacy,cfg,now,stats}=fixedIdFixture(),k='portfolio_c46_operating_route_v1',s=JSON.parse(db.get(k));
 const state={...s,mode:'LEGACY',binding:null};db.set(k,c(state));
 vm.runInContext(load("confirmed-portable-backup"),x);
 const route=x._c46NativeRouteStore734_(cfg,s.roles);
 const cache=x._c46RetainedHandoff734_(legacy,cfg,route,(guard,generation)=>{
  const proof={...x._c46NativeProofPort734_(cfg),generation:()=>generation,beforeCreate:p=>p==='appDataFolder'&&guard()};
  return x._makeC4Storage734_(x._makeC4GasStorageTransport734_(cfg,proof),cfg);
 });
 const job={index:1,kind:'NAV'},jobSha=h(job),outcome='PROVIDER_UNAVAILABLE',text=c({...legacy,kind:'market-source-result',job,jobSha,outcome,
  result:{outcome,reason:'INDEPENDENT_NAV_FALLBACK_UNAVAILABLE'},confirmed:false,scope:'SOURCE_COLLECTION_ONLY',sourceEvidenceVerified:false});
 const ref=(kind,sha)=>({name:'portfolio-owner-'+legacy.epoch+'-'+kind+'-'+sha+'.json',id:sha.slice(0,24),sha});
 const r=ref('market-source-result',hash(text)),head={input:{seq:16}},noop=()=>true;
 const port={hash,getHead:()=>head,getPending:()=>null,lock:noop,bytes:noop,readObject:noop};
 let reads=0;
 const old=x.Drive.Files.list;
 x.Drive.Files.list=q=>q.q.includes(r.name)?{files:[{...r,spaces:['appDataFolder'],trashed:false,sha256Checksum:r.sha,version:'1'}]}:old(q);
 const ownerIo={now:()=>now,withVerifiedReadFence:fn=>fn(),readOwnerControl:()=>({...legacy,ownerVerified:true,routeActive:true,newWritersOpen:true,legacyExcluded:true}),
 readBackupPolicy:()=>({folderId:'private',seed:{},retention:'KEEP'}),listOwnerTriggers:x._snapshotGasOwnerTriggerInventory_,
 readBackupEvidenceCapture:()=>({hash,read:()=>{reads++;return {text,name:r.name}},roots:[ref('schedule-approval',h('schedule'))],pendingMarketReceipts:[{jobSha,ref:r}],controlChanged:()=>false}),
 openExternalBackup:()=>({})};
 const owner=Object.fromEntries('verifyReadPermit deriveCurrent verifyCurrentRead readSection verifySection verifyStoredProof verifyHistorical verifySnapshot verifyReconciliation verifyArchiveRef'.split(' ').map(n=>[n,noop]));
 const native=x._makeC46NativeReadConnection734_(legacy,cfg,owner,port,ownerIo,cache);
 assert.throws(()=>native.advanceRetained(),/AUTHORITY/);
 const scope=h(['C46_RETAINED_V1',legacy.projectId,legacy.epoch,cfg.epoch,cfg.candidateSha,cfg.verifierSha,cfg.idBinding]);
 db.set(k,c({...state,retainedPermit:{scope,purpose:'C46_RETAINED_CACHE_ONLY',from:now,until:now+300000}}));
 assert.equal(native.advanceRetained().counts.resultOnly,1);
 assert.equal(native.advanceRetained().status,'UNCHANGED');assert.equal(reads,1);assert.equal(stats.creates.length,2);
 // Cross-release read through the actual private reference decoder and fixed ID store.
 vm.runInContext(load('confirmed-c46-dependency-plan734'),x);
 const next={...cfg,candidateSha:h('next')},prior={fromSha:cfg.candidateSha,toSha:next.candidateSha,
  indexRef:route.read().retainedRef,idBinding:cfg.idBinding,verifierSha:cfg.verifierSha};
 const basis={until:now+30000,a:{ref:{sha:h('approval')},workRef:{sha:h('work')},expiresAt:now+60000},
  view:{head,sourceSha:h('source'),raw:'clean'},clean:s=>s==='clean'};
 const body=c({kind:'c46-review-734',epoch:legacy.epoch,projectId:legacy.projectId,cloudAppId:legacy.cloudAppId,packageSha:legacy.packageSha,
  scope:'C46_READ_EVIDENCE_ONLY',configSha:h(next),headSha:h(head),sourceSha:h('source'),approvalSha:h('approval'),workSha:h('work'),prior,from:now,until:now+50000});
 const grantRef=ref('c46-review-734',hash(body));
 const actual=x._c46ReviewOwner734_({hash,now:()=>now,get:()=>c(grantRef),readAppData:()=>({text:body,name:grantRef.name})},legacy,next,basis);
 const bridge=x._c46PriorEvidence734_(legacy,next,route,(_,generation)=>{
  const proof={...x._c46NativeProofPort734_(cfg),generation:()=>generation,beforeCreate:()=>false};
  return x._makeC4Storage734_(x._makeC4GasStorageTransport734_(cfg,proof),cfg);
 },actual.prior);
 const cap=ownerIo.readBackupEvidenceCapture();
 ownerIo.readBackupEvidenceCapture=()=>({...cap,hashBase64:b=>hash(Buffer.from(b,'base64')),resolveMarketReceipt:()=>null});
 const connection=x._makeC46NativeReadConnection734_(legacy,next,actual,port,ownerIo,bridge);
 const status=connection.inspectPrior();
 assert.equal(status.anchor.count,1);assert.equal(status.counts.retainedOriginal,1);
 assert.equal(reads,1);assert.equal(stats.creates.length,2);
 assert.throws(()=>connection.advanceRetained(),/PRIOR_SCOPE/);

});

test('commission private unit preserves global C15 declarations and cannot self-provision',async()=>{
 const {commissionUnit}=await import('./confirmed-c46-commission734.mjs');
 const {x,db,legacy,c,h,now}=setup(),{text,manifest}=commissionUnit(),root='confirmed_install_'+legacy.epoch+'_';
 const key='portfolio_c46_operating_route_v1';db.delete(key);
 const old=x._makeConfirmedInstalledOwnerPorts_,inventory=x._snapshotGasOwnerTriggerInventory_();
 vm.runInContext(load('confirmed-c-process734-c15'),x);
 vm.runInContext(load('confirmed-c15-source-frontier734'),x);
 const plan={target:inventory,targetSha:h('target')},a={ref:{sha:h('approval')},workRef:{sha:h('work')},registryRef:{sha:h('registry')},
  active:{sha:h('plan')},activation:{sha:h('activation')},consumerSha:h('consumer'),expiresAt:now+120000};
 const ctrl=h('control'),head=JSON.parse(db.get('confirmed_input_v1_'+legacy.epoch+'_head'));
 const put=(k,v)=>db.set(root+k,c(v));
 put('control_ref',{sha:ctrl});put('renew_uid_734',{uid:'control'});put('market_source_plan_ref',a.active);
 put('rolling_domestic_activation_'+a.active.sha,a.activation);put('c15_owner_approval_ref',a.ref);put('c15_work_ref',a.workRef);put('c15_registry_ref',a.registryRef);
 put('renew_receipt_734',{outcome:'RENEWED',mode:'CONFIRMED',triggerVerified:true,operatingSchedules:2,controlSha:ctrl,expiresAt:a.expiresAt,sourceGeneration:1});
 put('c15_projection_v1',{sourceGeneration:1,headSha:h(head),registryDigest:h(legacy.triggers),targetSha:plan.targetSha,consumerSha:a.consumerSha,sourceSha:h('source'),changeVersion:1,expiresAt:a.expiresAt});
 db.delete(root+'c46_release_ref');
 x._confirmedC15OwnerState734_=(_env,_legacy,ports)=>{
  assert.equal(ports.ownerIo.evidenceRegistryVersion,'COMMON_REFERENCE_CALENDAR_V1');
  return {plan,approval:a,controlSha:ctrl,controlUntil:a.expiresAt};
 };
 vm.runInContext(text,x);assert.equal(hash(text),manifest.sha256);assert.equal(x._makeConfirmedInstalledOwnerPorts_,old);
 assert.equal(x._ownerC46Inactive734_().status,'C15_RECONCILE_REQUIRED');
 assert.throws(()=>x._ownerC46Inactive734_('ACTIVATE'),/SCOPE/);assert.equal(db.has(key),false);
});

test('unified generated callback loads both native business declarations, commits once and remains idle',async()=>{
 const {commissionUnit}=await import('./confirmed-c46-commission734.mjs');
 const f=seeded(),{x,db,env,legacy,files}=f,{manifest,text}=commissionUnit(true);
 const ref=JSON.parse(db.get('confirmed_install_'+legacy.epoch+'_c46_release_ref'));
 files.set(ref.id,{meta:{...ref,spaces:['appDataFolder'],trashed:false},text:env.readAppData(ref).text});
 const terms=JSON.parse(env.readAppData(ref).text).termsRef;
 files.set(terms.id,{meta:{...terms,spaces:['appDataFolder'],trashed:false},text:env.readAppData(terms).text});
 x._confirmedInstalledPorts_=()=>{throw Error('UNREVIEWED_GLOBAL_FACTORY')};
 for(const name of ['_c46NativeScheduled734_','_c46NativeTerms734_']){
  delete x[name];assert.ok(manifest.declarations.some(d=>d.name===name));assert.ok(!manifest.external.includes(name));
 }
 vm.runInContext(text,x);
 const result=f.run('DISPATCH');assert.equal(result.dispatch.out[0].finance,'COMMITTED');
 const head=f.getHead();assert.equal(f.run('DISPATCH').dispatch.status,'IDLE');assert.deepEqual(f.getHead(),head);
});

test('phase fence requires freshly reconciled C15 and the real candidate release under the same CAS',()=>{
 const {x,env,db,c,h,cfg,legacy,now,advance,terms,pin}=setup();
 for(const file of ['confirmed-c-process734-c15','confirmed-c15-source-frontier734'])vm.runInContext(load(file),x);
 const key='portfolio_c46_operating_route_v1',root='confirmed_install_'+legacy.epoch+'_',set=(k,v)=>db.set(root+k,c(v));
 const state={...JSON.parse(db.get(key)),mode:'DRAINING'};db.set(key,c(state));
 const store=x._c46NativeRouteStore734_(cfg,state.roles);
 const plan={target:x._snapshotGasOwnerTriggerInventory_(),targetSha:h('target')},ref=n=>({sha:h(n)});
 const a={ref:ref('approval'),workRef:ref('work'),registryRef:ref('registry'),active:ref('plan'),activation:ref('activation'),consumerSha:h('consumer'),expiresAt:terms.policy.until};
 const ctrl=h('control'),head=JSON.parse(db.get('confirmed_input_v1_'+legacy.epoch+'_head'));
 set('control_ref',{sha:ctrl});set('renew_uid_734',{uid:'control'});set('market_source_plan_ref',a.active);
 set('rolling_domestic_activation_'+a.active.sha,a.activation);set('c15_owner_approval_ref',a.ref);set('c15_work_ref',a.workRef);set('c15_registry_ref',a.registryRef);
 set('renew_receipt_734',{outcome:'RENEWED',mode:'CONFIRMED',triggerVerified:true,operatingSchedules:2,controlSha:ctrl,expiresAt:a.expiresAt,sourceGeneration:1});
 set('c15_projection_v1',{sourceGeneration:1,headSha:h(head),registryDigest:h(legacy.triggers),targetSha:plan.targetSha,consumerSha:a.consumerSha,sourceSha:h('source'),changeVersion:1,expiresAt:a.expiresAt});
 x._confirmedC15OwnerState734_=()=>({plan,approval:a,controlSha:ctrl,controlUntil:a.expiresAt});
 const io=x._confirmedC15GasPorts734_(legacy,plan,{hash});
 const reconcile=()=>{
  const pointerSha=x._makeConfirmedC15Adapter734_(legacy,plan,io).pointers(io.batch(root+'c15_due_v1'));
  const body={state:'CLEAN',generation:1,version:1,pointerSha,expiresAt:a.expiresAt,view:{auditAt:now+5000}};
  set('c15_due_v1',{body,sha:h(body)});
 };
 const gate=()=>{assert.ok(store.pin({until:a.expiresAt}));return x._c46FenceTransition734_('ACTIVATE',env,legacy,{},cfg,store,state)};
 const commit=()=>store.cas(state,{...state,mode:'C46',revision:state.revision+1});
 reconcile();set('c15_change_epoch',1);assert.equal(gate(),false);
 reconcile();assert.equal(gate(),true);
 set('c15_change_epoch',2);assert.equal(commit(),false);reconcile();
 const refKey=root+'c46_release_ref';db.delete(refKey);assert.throws(gate,/RELEASE_REQUIRED/);
 pin();assert.equal(gate(),true);advance(5000);assert.equal(commit(),false);
 assert.equal(store.read().mode,'DRAINING');assert.equal(gate(),false);
});

test('complete commissioning units pass the shared conservative GAS grammar and match the release manifest',async()=>{
 const {commissionUnit,validateGasUnit}=await import('./confirmed-c46-commission734.mjs');
 const {text,manifest}=commissionUnit(),runtime=commissionUnit(true);
 assert.doesNotThrow(()=>validateGasUnit(text));assert.doesNotThrow(()=>validateGasUnit(runtime.text));
 assert.deepEqual({...manifest,runtime:runtime.manifest},JSON.parse(readFileSync(new URL('confirmed-c46-commission734.manifest.json',import.meta.url),'utf8')));
 for(const op of ['??=','||=','&&='])assert.throws(()=>validateGasUnit('function sample(){let value=null;value '+op+' []; }'),SyntaxError);
});

test('single native BACKUP handles both receipt formats without invoking a second Writer',()=>{
 const f=fixedIdFixture(),{x,c,h,cfg,legacy,db,env,run,client}=f;
 for(const n of ['confirmed-portable-backup','confirmed-c46-dependency-plan734'])vm.runInContext(load(n),x);
 const job={kind:'NAV',date:'2026-12-29'},jobSha=h(job),outcome='PROVIDER_UNAVAILABLE';
 const ref=f.file('market-source-result',{scope:'SOURCE_COLLECTION_ONLY',confirmed:false,sourceEvidenceVerified:false,
  job,jobSha,outcome,result:{outcome,reason:'INDEPENDENT_NAV_FALLBACK_UNAVAILABLE'}});
 const r={ref,jobSha},keys=[c([jobSha,ref])],checkpointRef={sha:h('prior')},fromSha=h('inactive');
 const scope=h(['C46_RETAINED_V1',legacy.projectId,legacy.epoch,cfg.epoch,fromSha,cfg.verifierSha,cfg.idBinding]);
 const storage=client(),key=h(keys),page=(label,body)=>{
  const text=c({kind:'migrationManifest',epoch:cfg.epoch,scope,label,body});
  return storage.ensureLocal({kind:'migrationManifest',sha:hash(text)},text).ref;
 };
 const slot=page(key,{projectId:legacy.projectId,epoch:legacy.epoch,checkpoint:checkpointRef,verifierSha:cfg.verifierSha,receipts:[{...r,type:'RESULT_ONLY',raw:[]}]});
 const indexRef=page('INDEX',{slots:[{key,ref:slot}]}),pin={indexRef,checkpointRef,inventorySha:key,fromSha,folderId:cfg.externalFolderId,idBinding:cfg.idBinding,verifierSha:cfg.verifierSha};
 const k='portfolio_c46_operating_route_v1';
 db.set(k,c({...JSON.parse(db.get(k)),retainedRef:indexRef}));
 db.set('confirmed_install_'+legacy.epoch+'_backup_evidence_checkpoint_v1',c(checkpointRef));
 env.listBackupCollectionReceipts=()=>[r];
 cfg.legacyRetention={pin,anchorSha:h([legacy.projectId,scope,pin,[slot]])};f.pin();
 const result=run('BACKUP');
 assert.equal(result.raw.copied,1);assert.equal(result.preservation.status,'CHECKPOINTED',JSON.stringify(result));
 assert.deepEqual(f.getHead(),f.head);
 assert.equal(run('BACKUP').preservation.status,'IDLE');
});

test('C46 owner epoch brackets renewal once and fences DRAIN against subsequent changes',()=>{
 function scenario(){
  const {x,env,db,c,h,file,calls,cfg,legacy,now,advance}=setup()
  for(const n of ['confirmed-c-process734-c15','confirmed-c15-source-frontier734','confirmed-c46-dependency-plan734'])vm.runInContext(load(n),x)
  const root='confirmed_install_'+legacy.epoch+'_',set=(k,v)=>db.set(root+k,c(v)),read=k=>JSON.parse(env.get(root+k))
  const plan={target:x._snapshotGasOwnerTriggerInventory_(),targetSha:h('target')},ref=n=>({sha:h(n)})
  const a={ref:ref('approval'),workRef:ref('work'),registryRef:ref('registry'),active:ref('plan'),activation:ref('activation'),consumerSha:h('consumer'),expiresAt:now+600000}
  const head=JSON.parse(db.get('confirmed_input_v1_'+legacy.epoch+'_head'))
  set('renew_uid_734',{uid:'control'});set('market_source_plan_ref',a.active)
  set('rolling_domestic_activation_'+a.active.sha,a.activation);set('c15_owner_approval_ref',a.ref);set('c15_work_ref',a.workRef);set('c15_registry_ref',a.registryRef)
  set('c15_projection_v1',{sourceGeneration:1,headSha:h(head),registryDigest:h(legacy.triggers),targetSha:plan.targetSha,consumerSha:a.consumerSha,sourceSha:h('source'),changeVersion:1,expiresAt:a.expiresAt})
  const renew=(ms,scope='same')=>{
   const expiresAt=now+ms
   const control=file('control',{expiresAt,scope,readinessRef:file('readiness',{expiresAt,scope}),
    scheduleApprovalRef:file('schedule-approval',{expiresAt,scope})})
   set('control_ref',control)
   set('renew_receipt_734',{outcome:'RENEWED',mode:'CONFIRMED',triggerVerified:true,operatingSchedules:2,controlSha:control.sha,expiresAt,sourceGeneration:1})
  }
  renew(180000)
  const io=x._confirmedC15GasPorts734_(legacy,plan,{hash})
  const pointerSha=x._makeConfirmedC15Adapter734_(legacy,plan,io).pointers(io.batch(root+'c15_due_v1'))
  const body={state:'CLEAN',generation:36,version:1,pointerSha,expiresAt:a.expiresAt,view:{auditAt:a.expiresAt}}
  set('c15_due_v1',{body,sha:h(body)})
  let hook=null,checks=0
  const invariant=file('c15-approval-734',{workRef:a.workRef})
  x._confirmedC15OwnerState734_=e=>{
   checks++
   const control=read('control_ref'),ctl=x._readJointCashRecord734_(e,legacy,control,'control')
   x._readJointCashRecord734_(e,legacy,invariant,'c15-approval-734')
   for(const [k,r] of [['readiness',ctl.readinessRef],['schedule-approval',ctl.scheduleApprovalRef]])x._readJointCashRecord734_(e,legacy,r,k)
   hook?.(checks)
   if(read('control_ref').sha!==control.sha)throw Error('C15_OWNER_DRIFT')
   return {plan,approval:a,controlSha:control.sha,controlUntil:ctl.expiresAt}
  }
  const state=JSON.parse(db.get('portfolio_c46_operating_route_v1'))
  Object.assign(state,{mode:'LEGACY',claims:{},binding:null})
  db.set('portfolio_c46_operating_route_v1',c(state))
  const store=x._c46NativeRouteStore734_(cfg,state.roles),sample=x._c46ReadEpoch734_(env,legacy,{})
  const drain=s=>store.pin({until:now+200000})&&x._c46FenceTransition734_('DRAIN',env,legacy,{},cfg,store,state,s)
  return {sample,renew,advance,set,read,store,drain,db,state,root,now,calls,hook:f=>hook=f}
 }
 const stable=scenario(),before=stable.calls.reads
 stable.sample();stable.sample()
 assert.equal(stable.calls.reads-before,4)
 assert.equal(stable.store.pin({until:stable.now-1}),false)
 const split=scenario()
 split.hook(n=>{if(n===1)split.set('renew_receipt_734',{...split.read('renew_receipt_734'),controlSha:hash('orphan')})})
 assert.throws(split.sample,/EPOCH_LEASE/)
 const f=scenario(),initial=f.calls.reads
 f.hook(n=>{if(n===1){f.advance(72164);f.renew(300000)}})
 const s=f.sample()
 assert.equal(s.basis.dueStatus,'CURRENT');assert.equal(s.basis.live.controlSha,f.read('control_ref').sha)
 assert.equal(f.calls.reads-initial,7)
 assert.equal(f.drain(s),true)
 f.renew(350000)
 assert.equal(f.store.cas(f.state,{...f.state,mode:'DRAINING',revision:1}),false)
 assert.equal(f.drain(f.sample()),true)
 for(const [change,code] of [
  [g=>g.renew(300000,'changed'),/SCOPE_DRIFT/],
  [g=>g.set('c15_work_ref',{}),/STATE_DRIFT/],
  [g=>g.db.set('confirmed_input_v1_legacy_epoch734_pending','{}'),/STATE_DRIFT/],
  [g=>g.set('joint_market734_day',{state:'STARTED'}),/STATE_DRIFT/],
  [g=>g.set('c15_owner_approval_ref',{}),/STATE_DRIFT/],
  [g=>g.set('c46_release_ref',{}),/STATE_DRIFT/],
  [g=>g.db.set('confirmed_input_v1_legacy_epoch734_head','{}'),/STATE_DRIFT/],
  [g=>g.advance(200000),/COMMISSION_LIVE/]
 ]){
  const g=scenario();g.hook(()=>change(g));assert.throws(g.sample,code)
 }
 const race=scenario();race.hook(n=>race.renew(200000+n));assert.throws(race.sample,/UNSTABLE/)
 const stale=scenario();stale.set('c15_change_epoch',3);assert.equal(stale.drain(stale.sample()),false)
})

for(const exercise of [true,false,'mixed','official','horizon','form-active','form-rollback'])test(exercise+' C46 owner transfer through compiled entry, review, prepare, release, rollback and callbacks',async()=>{
 const {commissionUnit}=await import('./confirmed-c46-commission734.mjs')
 const formMode=String(exercise).startsWith('form-'),official=exercise==='official',mixed=exercise==='mixed'||official,f=fixedIdFixture(mixed?seeded(false,'2027-01-04',true,'2026-12-28'):seeded()),{x,c,h,env,db,legacy,cfg,base,now,terms,bundle}=f;
 const required=mixed?['2026-12-29','2026-12-30','2026-12-31','2027-01-02','2027-01-03','2027-01-04']:[terms.days[0].plan.date];
 if(mixed){
  const original=terms.days[0],v=original.contracts[0],stamp=original.plan.inputStamp;
  const rules=terms.rolling={schema:'C46_CALENDAR_V1',from:required[0],through:required.at(-1),financeVersion:original.plan.financeVersion,
   masterSha:original.masterSha,calendarEvidenceSha:h('reviewed mixed calendar'),allowAppend:true,allowClosedCutoff:true,
   sessions:required.map((date,i)=>({date,kind:[3,4].includes(i)?'CLOSED':'VALUATION',markets:{KRX:[2,3,4].includes(i)?
    {date,session:'CLOSED'}:i===5?{date,session:'UNVERIFIED'}:{date,sourceDate:date,session:'NOT_PUBLISHED',publishAfter:Date.parse(date+'T16:00:00+09:00')}}})),
   catalog:[{contract:{...v.contract,validUntil:'2027-01-05'},market:'KRX',route:v.spec.route,authorityGeneration:v.spec.authorityGeneration,retryMs:60000,costMs:5000}]};
  terms.days=x._c46RollingDays734_(rules,bundle,stamp,now,{identity:p=>x._c45PlanIdentity734_(p,h),key:h},()=>null,hash);
  assert.deepEqual(Array.from(terms.days,d=>d.plan.date),[required[0],required[1],required[2],required[5]]);
  assert.equal(terms.days[2].holds[0].state,'CLOSED');assert.equal(terms.days[3].holds[0].state,'UNVERIFIED');
 }
 const prefix='confirmed_install_'+legacy.epoch+'_',route='portfolio_c46_operating_route_v1',read=k=>JSON.parse(db.get(k))
 const roles=read(route).roles,head=read('confirmed_input_v1_'+legacy.epoch+'_head')
 for(const k of [base+'index',base+'control','portfolio_c4_'+cfg.epoch+'_control'])db.delete(k)
 const inventory=Array.from({length:38},(_,i)=>({jobSha:h(i),ref:f.file('market-source-result',{i})}))
 inventory.sort((a,b)=>c([a.jobSha,a.ref])<c([b.jobSha,b.ref])?-1:1)
 const keys=inventory.map(r=>c([r.jobSha,r.ref])),checkpointRef={sha:h('checkpoint')},storage=f.client()
 const scope=h(['C46_RETAINED_V1',legacy.projectId,legacy.epoch,cfg.epoch,cfg.candidateSha,cfg.verifierSha,cfg.idBinding])
 function page(label,body){const t=c({kind:'migrationManifest',epoch:cfg.epoch,scope,label,body});return storage.ensureLocal({kind:'migrationManifest',sha:hash(t)},t).ref}
 const slots=[]
 for(let i=0;i<38;i+=8){
  const key=h(keys.slice(i,i+8))
  slots.push({key,ref:page(key,{projectId:legacy.projectId,epoch:legacy.epoch,checkpoint:checkpointRef,verifierSha:cfg.verifierSha,
   receipts:inventory.slice(i,i+8).map(p=>({...p,type:'RESULT_ONLY',raw:[]}))})})
 }
 const indexRef=page('INDEX',{slots}),pin={indexRef,checkpointRef,inventorySha:h(keys),fromSha:cfg.candidateSha,folderId:cfg.externalFolderId,idBinding:cfg.idBinding,verifierSha:cfg.verifierSha}
 const retention={pin,anchorSha:h([legacy.projectId,scope,pin,slots.map(s=>s.ref)])}
 db.set(prefix+'backup_evidence_checkpoint_v1',c(checkpointRef))
 env.listBackupCollectionReceipts=()=>inventory
 const previous={...read(route),revision:7,mode:'LEGACY',binding:null,retainedRef:indexRef,retainedPermit:{until:now-1}}
 db.set(route,c(previous));db.set(prefix+'c46_release_ref',c(f.file('c46-release-734',{config:cfg})))
 const channel=formMode?{provider:'GOOGLE_FORM_V1',parent:734,projectId:cfg.projectId,emailSha:hash('owner@example.invalid'),
  formId:'synthetic_form_734_001',questionId:'approve734',revisionId:'private-revision-1',responderUri:'https://docs.google.com/forms/d/e/synthetic_form_734_001/viewform'}:
  {repo:'owner/demo',repoId:7,issue:1000,issueId:999,ownerId:8,login:'owner',parent:734,projectId:cfg.projectId,emailSha:hash('owner@example.invalid')};
 const idFor=n=>formMode?'form_response_'+n+'_734':n,approvalLink=id=>formMode?
  'https://forms.googleapis.com/v1/forms/'+channel.formId+'/responses/'+idFor(id):
  'https://github.com/owner/demo/issues/1000#issuecomment-'+id;
 db.set('portfolio_c46_owner_channel_v1',c(channel))
 const actor={getEmail:()=> 'owner@example.invalid'}
 x.Session={getActiveUser:()=>actor,getEffectiveUser:()=>actor}
 const {text}=commissionUnit(true)
 // Substitute only the previously tested original capture / offline archive
 // boundaries and GAS I/O. Route, grants, hash checks and both engines run.
 const inject=`
 _confirmedInstalledOwnerGasEnv734_=()=>fixtureEnv;
 _c46ReadEpoch734_=()=>()=>({basis:fixtureBasis,all:PropertiesService.getScriptProperties().getProperties()});
 _c46ColdProjection734_=()=>fixtureProjection;
 _c46VerifiedTransitionHooks734_=()=>fixtureHooks;
 _c46ColdRecover734_=(cfg,p,l,mode)=>{if(mode==='VERSIONS_ONLY')return {versionsVerified:true};fixtureColdReads.count++;return fixtureCopy};
 _openConfirmedPortableBackup_=()=>fixtureCopy.restored;
 const realPorts=_makeConfirmedInstalledOwnerPorts_;
 _makeConfirmedInstalledOwnerPorts_=e=>{const p=realPorts(e);Object.assign(p.ownerIo,fixtureBackup);return p};
 `
 vm.runInContext(text.replace('return {transfer:_c46OwnerTransfer734_',inject+'return {transfer:_c46OwnerTransfer734_'),x)
 const oldRead=env.readAppData,written=new Map()
 env.readAppData=r=>written.get(r.name)??oldRead(r)
 x._ownerControlRecordGasEnv1680_=()=>({...env,find:n=>written.has(n)?[written.get(n)]:[],create(name,text){
  const f={name,text,id:hash(text).slice(0,24)};written.set(name,f);return f}})
 const user={login:'owner',type:'User',id:8},comments=new Map(),fetch=x.UrlFetchApp.fetch,approvalReads=[];
 let blockedRepo=false,formVerified=true,formPrivate=true,formRevision=channel.revisionId,formPage=false,formDuplicate=false,formEdited=false,formPinDrift=false;
 if(formMode){
  const get=x.Drive.Files.get;
  x.Drive.Files.get=(id,...args)=>{if(id!==channel.formId)return get(id,...args);approvalReads.push('OWNER');return {
   id,mimeType:'application/vnd.google-apps.form',ownedByMe:true,shared:!formPrivate,trashed:false,owners:[{emailAddress:'owner@example.invalid'}]};};
  x.ScriptApp.getOAuthToken=()=> 'synthetic_test_token';
 }
 const asForm=v=>v&&({formId:channel.formId,responseId:idFor(v.id),respondentEmail:v.user.id===8?'owner@example.invalid':'other@example.invalid',
  createTime:v.created_at,lastSubmittedTime:formEdited&&v.id===201?new Date(Date.parse(v.created_at)+1).toISOString():v.updated_at,
  answers:{[channel.questionId]:{questionId:channel.questionId,textAnswers:{answers:[{value:v.body}]}}}});
 x.UrlFetchApp.fetch=(url,options)=>{
  if(formMode&&url.startsWith('https://forms.googleapis.com/')){
   approvalReads.push(url);
   assert.equal(options.method,'get');assert.equal(options.headers.Authorization,'Bearer synthetic_test_token');assert.equal(options.followRedirects,false);
   const root='https://forms.googleapis.com/v1/forms/'+channel.formId;
   if(blockedRepo&&url===root)return {getResponseCode:()=>403,getContentText:()=>assert.fail('failed HTTP body must not be read')};
   let v;
   if(url===root&&formPinDrift)db.set('portfolio_c46_owner_channel_v1',c({...channel,revisionId:'other'}));
   if(url===root)v={formId:channel.formId,revisionId:formRevision,responderUri:channel.responderUri,
    settings:{emailCollectionType:formVerified?'VERIFIED':'RESPONDER_INPUT'},items:[{title:'C46 owner approval',
    questionItem:{question:{questionId:channel.questionId,required:true,textQuestion:{}}}}]};
   else if(url.startsWith(root+'/responses?')){
    assert.ok(url.includes('pageSize=16')&&decodeURIComponent(url).includes('timestamp >= '));
    const a=[...comments.values()].map(asForm).map(({formId,...response})=>response);
    v={responses:formDuplicate?[...a,...a]:a,...(formPage?{nextPageToken:'next'}:{})};
   }else if(url.startsWith(root+'/responses/'))v=asForm([...comments.values()].find(a=>url.endsWith('/'+idFor(a.id))));
   else assert.fail('unexpected Forms destination');
   return {getResponseCode:()=>v?200:404,getContentText:()=>c(v)};
  }
  if(!url.startsWith('https://api.github.com/'))return fetch(url)
  if(formMode)assert.fail('Google channel must never fall back to GitHub');
  approvalReads.push(url);
  if(blockedRepo&&url.endsWith('/demo'))return {getResponseCode:()=>403,getContentText:()=>assert.fail('failed HTTP body must not be read')};
  const v=url.endsWith('/demo')?{id:7,full_name:'owner/demo',owner:user,archived:false,disabled:false}:url.endsWith('/1000')?
   {id:999,number:1000,state:'open',user,html_url:'https://github.com/owner/demo/issues/1000',body:'C46 owner approvals for https://github.com/owner/demo/issues/734'}:comments.get(+url.split('/').pop())
  return {getResponseCode:()=>v?200:404,getContentText:()=>c(v)}
 }
 const approve=(id,p,offset)=>{const at=new Date(now-offset).toISOString();comments.set(id,{id,user:{...user},author_association:'OWNER',body:p.body,created_at:at,updated_at:at,
  issue_url:'https://api.github.com/repos/owner/demo/issues/1000',html_url:'https://github.com/owner/demo/issues/1000#issuecomment-'+id})}
 const at=terms.days[0].plan.date,groups=Array.from({length:15},(_,i)=>({position:i,ack:[4,1,0].includes(i),deferred:i===6}))
 const projection={body:{head,history:{prior:previous},runtimeBodySha:hash(x._ownerC46Runtime734_.toString()),handoff:{body:{requiredDates:required,groups,deferred:6}}}}
 const source=x._confirmedInputManifest_(bundle,hash).source
 const inputs=Object.fromEntries(Object.entries(bundle.inputs).map(([k,v])=>[k,Array.isArray(v.data)?v.data.filter(r=>r[k==='fundUnits'?3:0]<at):v.data]))
 const prev=mixed?'2026-12-28':'2026-12-29',rows=x._makeC4CheckpointCalculator734_('C4_MONTH734')({date:prev,kind:'DAILY_CLOSE',calculationVersion:bundle.calculationVersion,manifest:{components:bundle.inputs},inputs,includeAttribution:true,c4Month:'2026-12',c4Opening:null,c4Genesis:true,c4Seal:false,c4NavGroups:[]}).rows
 const snapshot={source,rows,digest:hash(JSON.stringify(rows))}
 projection.body.handoff.body.snapshotDigest=snapshot.digest;projection.sha=h(projection.body)
 const restored={bundle,head,archiveSha:h('archive'),snapshot,readOnly:true},archive={id:'private_archive_734',name:'portfolio-backup-'+legacy.epoch+'-'+restored.archiveSha+'.json',sha:restored.archiveSha}
 const r=f.file('publication',{scope:'fixture'}),requiredRefs=[r],body={schema:'C46_REQUIRED_REFERENCE_PLAN_V1',epoch:legacy.epoch,requiredCount:1,requiredSha:h(requiredRefs),missingRequired:[],rows:inventory.map(p=>({...p,required:false}))}
 body.inventorySha=h(body.rows)
 const plan={...body,required:requiredRefs,planSha:h(body),readOnly:true,activationAuthorized:false}
 x.fixtureColdReads={count:0};
 x.fixtureCopy={restored,value:{projection,retained:{legacyRetention:retention},plan,evidence:[{ref:r,text:oldRead(r).text}]}}
 x.fixtureEnv=env;x.fixtureProjection=projection;x.fixtureBasis={view:{head,pending:false},dueStatus:'POINTER_MISMATCH',clean:()=>true,inventory:x._snapshotGasOwnerTriggerInventory_(),a:{expiresAt:now+900000,consumerSha:h('old')},roles,until:now+700000}
 let archiveReads=0,archiveVersion='5',archiveMeta=0;
 const oldMeta=x.Drive.Files.get;
 x.Drive.Files.get=(id,...args)=>id===archive.id?(archiveMeta++,{id,name:archive.name,version:archiveVersion,parents:[cfg.externalFolderId],ownedByMe:true,shared:false,trashed:false,spaces:['drive']}):oldMeta(id,...args);
 // Match the actual installed old owner port. It has an exact versioned
 // read, but no verifyFinancialArchiveVersion method of its own.
 x.fixtureBackup={withVerifiedReadFence:fn=>fn(),readBackupPolicy:()=>({folderId:cfg.externalFolderId}),openExternalBackup:()=>({
  findFinancialArchive:()=>archive,read:()=>{archiveReads++;return {name:archive.name,version:archiveVersion,text:'{}'}}})}
 // Simulate the already independently verified active legacy owner epoch,
 // not a manually assembled C46 terms payload. Its exact source windows
 // are historical evidence; the new release separately binds the proposal.
 const activationRef=f.file('rolling-domestic-activation-734',{}),policyRef=f.file('rolling-domestic-policy-734',{}),approvalRef=f.file('c15-approval-734',{});
 const dates=required,jobs=dates.flatMap((date,i)=>{
  const closed=mixed&&[2,3,4].includes(i),session={date,market:'KRX',status:'OPEN',verified:true,evidenceSha:h(['session',date])};
  return [{kind:'CLOSE',handler:'runDailyPortfolioClose1900',runDate:date,runDayStatus:closed?'CLOSED':'OPEN',targetDate:date,
   calendarEvidenceSha:h(['calendar',date]),session,nhUnadjustedReviewed:true,nhContractSha:h('nh-contract')},
   {kind:'NAV',handler:'runPortfolioMorningKrxBackfill0845',runDate:date,runDayStatus:mixed&&[3,4].includes(i)?'CLOSED':'UNVERIFIED',
    calendarEvidenceSha:h(['nav-calendar',date])}];
 });
 // Dec 31 is KRX closed but a prior NAV collection is a real open run-day;
 // it is not an exact Dec 31 fund valuation. A mixed held date survives.
 if(mixed){
  const j=jobs.find(j=>j.runDate===required[2]&&j.kind==='NAV');j.runDayStatus='OPEN';j.code='F00001';j.from=required[1];j.to=required[1];j.navCalendarEvidenceSha=h('nav-exact');
  const k=jobs.find(j=>j.runDate===required[0]&&j.kind==='NAV');Object.assign(k,{runDayStatus:'OPEN',code:'F00001',from:required[0],to:required[0],
   navCalendarEvidenceSha:h('nav-same-day'),sameDayObservation:true});
 }
 const oldPlanBody={ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',jobs,notBefore:Date.parse('2026-12-28T00:00:00+09:00'),expiresAt:now+900000,rollingApproval:{evidenceSha:h('reviewed-plan')}};
 const legacyPlan=f.file('market-source-plan',oldPlanBody);
 const windows=jobs.filter(j=>j.kind==='CLOSE'&&j.runDayStatus==='OPEN'&&(!mixed||j.runDate!==required[5])).map(j=>({
  route:'C_MARKET_DATE',operation:'C_MARKET_DATE',sourceKind:'CLOSE',lane:j.handler,date:j.targetDate,runDay:j.runDate,
  authorized:true,fullRole:false,planSha:legacyPlan.sha,earliest:Date.parse(j.runDate+'T16:00:00+09:00'),
  deadline:Date.parse(j.runDate+'T19:00:00+09:00'),expiresAt:Date.parse(j.runDate+'T19:00:00+09:00'),costMs:5000,
  jobSha:h([j,'job']),obligationSha:h([j,'obligation'])}));
 if(mixed)for(const j of jobs.filter(j=>j.kind==='NAV'&&j.runDayStatus==='OPEN'))windows.push({
  route:'C_MARKET_DATE',operation:'C_MARKET_DATE',sourceKind:'NAV',lane:j.handler,date:j.from,runDay:j.runDate,navCodes:[j.code],
  authorized:true,fullRole:false,planSha:legacyPlan.sha,earliest:Date.parse(j.runDate+'T08:45:00+09:00'),
  deadline:Date.parse(j.runDate+'T12:00:00+09:00'),expiresAt:Date.parse(j.runDate+'T12:00:00+09:00'),costMs:5000,
  jobSha:h([j,'job']),obligationSha:h([j,'obligation'])});
 windows.push({route:'C_JOINT_DATE',operation:'C_JOINT_DATE',authorized:true,fullRole:false,planSha:legacyPlan.sha,costMs:30000});
 projection.body.history.work={tasks:windows};projection.sha=h(projection.body);
 Object.assign(x.fixtureBasis.a,{ref:approvalRef,active:legacyPlan,activation:activationRef,policyRef,windows});
 x.fixtureBasis.live={active:{eligible:true,planRef:legacyPlan,activationRef,policyRef,expiresAt:now+900000,
  plan:oldPlanBody}};
 if(mixed){
  // Use the real old receipt reader, with only its pre-existing original
  // replay boundary mocked. Native NH parser, raw envelope, exact SHA,
  // capture timestamp, scope, source identity and C46 seed all execute.
  const date=required[0],job=jobs.find(j=>j.runDate===date&&j.kind==='CLOSE'),spec={kind:'CLOSE',date,
   codes:x._independentDomesticCloseCodes734_(bundle,date),sessionSha:job.session.evidenceSha,nhContractSha:job.nhContractSha};
  const rawText=c({Output_0:[{bsop_date:'26/12/29',iem_cd:'005930',stck_clpr:'125'}]}),
   rawSha=hash(rawText),observedAt=Date.parse(date+'T16:01:00+09:00');
  const rawRef=f.file('market-raw',{base64:Buffer.from(rawText).toString('base64'),meta:{rawSha}});
  const receiptRef=f.file('market-source-result',{scope:'SOURCE_COLLECTION_ONLY',confirmed:false,sourceEvidenceVerified:false,
   outcome:'SOURCE_ONLY',job:spec,jobSha:h(spec),planSha:legacyPlan.sha,source,observedAt,result:{retained:[{provider:'NH_REGULAR_CLOSE',
   scope:'005930',date,ref:c(rawRef),rawSha}]}});
  db.set(prefix+'market_source_'+h(spec),c(receiptRef));
  x._replayScheduledMarketResultAgainstAnchor734_=()=>({scope:'VERIFIED_RAW_REPLAY_ONLY',publicationAuthorized:false,
   extracts:[{sourceDate:date,provider:'NH_REGULAR_CLOSE',rows:[[date,'005930',125]]}]});
 }
 db.set(prefix+'market_source_plan_ref',c(legacyPlan));
 x.fixtureHooks={manifestSha:h('verified full hook bundle'),roles,maximumLegacyExecutionMs:360000,executionAuthorized:false};
 const proposal={baselineSha:projection.sha,runtimeBodySha:projection.body.runtimeBodySha,consumerSha:h('old'),ceiling:now+900000,hookManifestSha:x.fixtureHooks.manifestSha}
 const coldAt=exercise==='horizon'?now-1000:now-390000,coldBinding={scope:'C46_PRIVATE_ARCHIVE_ONLY',proposal,channelSha:h(channel),ceiling:proposal.ceiling,
  from:coldAt-60000,until:coldAt+60000},coldApprovedAt=coldAt-5000,coldDigest=h(coldBinding),coldBody='APPROVE C46 '+coldBinding.scope+' '+coldDigest+' '+coldBinding.from+' '+coldBinding.until;
 approve(200,{body:coldBody},now-coldApprovedAt);
 x.fixtureCopy.receipt={hooks:x.fixtureHooks,hooksObservedAt:coldAt,approval:{schema:'C46_OWNER_DECISION_V1',binding:coldBinding,
  digest:coldDigest,body:coldBody,comment:idFor(200),approvedAt:coldApprovedAt,channel,link:approvalLink(200)}};
 const req={proposal,locator:{sha:h('locator')},operatingUntil:now+600000,from:now-10000,until:now+300000}
 const transfer=(a,v=req)=>x._ownerC46Runtime734_().transfer(a,v)
 assert.throws(()=>x._ownerC46Runtime734_().cold('ARCHIVE',{comment:null}),/APPROVAL_ID/);
 assert.throws(()=>transfer('PREPARE',{...req,comment:null}),/APPROVAL_ID/);
 assert.equal(approvalReads.length,0);
 const p=transfer('PROPOSE');assert.equal(approvalReads.length,3);assert.equal(p.binding.derivedTerms.schema,'C46_DERIVED_TERMS_V1');assert.equal(p.executionAuthorized,false);
 assert.throws(()=>transfer('PROPOSE',{...req,terms}),/TERMS_CALLER_INPUT/);
 assert.throws(()=>transfer('PROPOSE',{...req,operatingUntil:now+900001}),/PRODUCER_BASIS/);
 if(mixed)assert.equal(p.binding.derivedTerms.days[0].retained.length,1);approve(201,p,5000)
 req.comment=idFor(201);comments.get(201).user.id=9
 assert.throws(()=>transfer('PREPARE'),/AUTHOR/);comments.get(201).user.id=8
 comments.get(201).body+=' '
 assert.throws(()=>transfer('PREPARE'),/AUTHOR/);approve(201,p,5000)
 assert.throws(()=>transfer('PREPARE',{...req,until:now}),/TIME_SCOPE/)
 assert.throws(()=>transfer('PREPARE',{...req,comment:idFor(555)}),formMode?/FORM_UNAVAILABLE/:/GITHUB_UNAVAILABLE/)
 approvalReads.length=0;blockedRepo=true;
 assert.throws(()=>transfer('PREPARE'),formMode?/FORM_UNAVAILABLE_HTTP_403/:/GITHUB_UNAVAILABLE_HTTP_403/);
 assert.equal(approvalReads.length,formMode?2:1);blockedRepo=false;
 approvalReads.length=0;comments.get(200).body+=' altered';
 assert.throws(()=>transfer('PREPARE'),/AUTHOR/);
 assert.equal(approvalReads.length,3);approve(200,{body:coldBody},now-coldApprovedAt);
 if(formMode){
  formVerified=false;assert.throws(()=>transfer('PREPARE'),/FORM_SETTINGS/);formVerified=true;
  formPinDrift=true;assert.throws(()=>transfer('PREPARE'),/CHANNEL_DRIFT/);formPinDrift=false;db.set('portfolio_c46_owner_channel_v1',c(channel));
  formPrivate=false;assert.throws(()=>transfer('PREPARE'),/FORM_OWNER/);formPrivate=true;
  formRevision='changed';assert.throws(()=>transfer('PREPARE'),/FORM_SETTINGS/);formRevision=channel.revisionId;
  formEdited=true;assert.throws(()=>transfer('PREPARE'),/AUTHOR_OR_PAYLOAD/);formEdited=false,formPinDrift=false;
  req.comment='FORM_FIND';
  formPage=true;assert.throws(()=>transfer('PREPARE'),/FORM_PAGE/);formPage=false;
  formDuplicate=true;assert.throws(()=>transfer('PREPARE'),/FORM_MATCH/);formDuplicate=false;
  assert.equal(read(route).mode,'LEGACY');
 }
 approvalReads.length=0;
 const prepared=transfer('PREPARE');req.seedRef=prepared.seedRef;
 assert.equal(approvalReads.length,formMode?5:4);
 assert.equal(new Set(approvalReads).size,formMode?5:4);
 assert.ok(approvalReads[2].endsWith('/'+idFor(200))&&approvalReads.at(-1).endsWith('/'+idFor(201)));
 req.comment=idFor(201);
 approvalReads.length=0;
 assert.deepEqual(transfer('PREPARE').seedRef,prepared.seedRef);assert.equal(approvalReads.length,4)
 assert.equal(prepared.executionAuthorized,false)
 assert.equal(read(route).mode,'LEGACY')
 const priorColdReads=x.fixtureColdReads.count,priorBodyReads=archiveReads;
 db.set(prefix+'c15_due_v1',c({recomputedClean:true}));
 archiveVersion='6';assert.throws(()=>transfer('PROPOSE_RELEASE'),/VERSION/);archiveVersion='5';
 db.set(prefix+'joint_market734_2026-12-30',c({state:'STARTED'}));assert.throws(()=>transfer('PROPOSE_RELEASE'),/HISTORICAL_IDENTITY/);db.delete(prefix+'joint_market734_2026-12-30');
 const release=transfer('PROPOSE_RELEASE');approve(202,release,1000);req.comment=formMode?'FORM_FIND':202
 if(exercise==='horizon'){assert.throws(()=>transfer('DRAIN'),/OLD_INVOCATION_HORIZON/);assert.equal(read(route).mode,'LEGACY');return;}
 assert.throws(()=>transfer('DRAIN',{...req,comment:idFor(201)}),/ACTION/)
 approvalReads.length=0;assert.equal(transfer('DRAIN').status,'DRAINING');assert.equal(approvalReads.length,formMode?5:4);req.comment=idFor(202);
 assert.equal(transfer('DRAIN').status,'DRAINING')
 approvalReads.length=0;assert.equal(transfer('ACTIVATE').status,'ACTIVE');assert.equal(approvalReads.length,4)
 assert.equal(transfer('ACTIVATE').status,'ACTIVE');
 assert.equal(archiveReads,priorBodyReads);assert.equal(x.fixtureColdReads.count,priorColdReads);assert.ok(archiveMeta>0);
 let mailboxMedia=0,mailboxMetadata=0;
 if(official){
  const d=required[5],fileId='synthetic_mailbox_734',text=JSON.stringify({schema:'KOFIA_PUBLIC_DISCLOSURE_V1',captureType:'RENDERED_OFFICIAL_TABLE_ROWS',
   sourceUrl:'https://dis.kofia.or.kr/websquare/index.jsp?w2xPath=/wq/fundann/DISFundStdPrcStut.xml&divisionId=MDIS01004002000000&serviceId=SDIS01004002000',
   observedAt:new Date(now-60000).toISOString(),isin:'K55213C50702',shortCode:'C5070',
   fundName:'한화 LIFEPLUS 적격TDF 2045 증권 투자신탁(주식혼합-재간접형) C-RPE(퇴직연금)',targetDate:d,
   visibleRows:[['2027/01/04','1230'],['2026/12/30','1220'],['2026/12/29','1210'],['2026/12/28','1200']].map(([a,b])=>a+' '+b+' 0 100 50 0 0 0 0 0 K55213C50702')});
  const box=Buffer.from(JSON.stringify({schema:'KOFIA_PUBLIC_DISCLOSURE_MAILBOX_V1',receipts:[{date:d,text,sha:hash(text)}]}));
  db.set(prefix+'kofia_nav_receipt_mailbox_id',fileId);const prevFetch=x.UrlFetchApp.fetch;
  x.UrlFetchApp.fetch=url=>{
   if(!url.includes('/drive/v3/files/'+fileId))return prevFetch(url);
   if(url.includes('alt=media')){mailboxMedia++;return {getResponseCode:()=>200,getContent:()=>Array.from(box)};}
   mailboxMetadata++;return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({id:fileId,name:'Portfolio734-KOFIA-NAV-Inbox-v1.json',
    mimeType:'application/json',ownedByMe:true,shared:false,trashed:false,spaces:['drive'],version:'1',size:String(box.length),sha256Checksum:hash(box)})};
  };
 }
 const run=role=>x._ownerC46Runtime734_().callback(role,{triggerUid:roles[role]},assert.fail)
 assert.equal(run('CONTROL').status,'INERT')
 if(exercise&&exercise!=='form-rollback'){
  const a=run('DISPATCH'),b=run('BACKUP'),d=run('DISPATCH');assert.equal(a.status,'CONTROLLED');
  if(mixed)assert.ok(['RESUME','BACKED_UP'].includes(b.financial.status));else assert.equal(b.financial.status,'BACKED_UP');assert.equal(d.status,'CONTROLLED');
  if(mixed){
   const rootIndex=JSON.parse(db.get(base+'index')),body=JSON.parse(f.client().readLocal(rootIndex.index)).body;
   const days=body.months.flatMap(m=>JSON.parse(f.client().readLocal(m.ref)).body.days.map(d=>JSON.parse(f.client().readLocal(d.ref)).body));
   assert.deepEqual(days.map(d=>d.date).sort(),[required[0],required[1],required[2],required[5]]);
   assert.equal(days.find(d=>d.date===required[2]).publicationHolds[0].state,'CLOSED');
   assert.ok(days.find(d=>d.date===required[5]).publicationHolds.some(x=>x.asset==='005930'&&x.state==='NO_CONTRACT'));
   if(!official)assert.ok(days.find(d=>d.date===required[5]).publicationHolds.some(x=>x.asset==='F00001'&&x.state==='UNVERIFIED'));
   assert.equal(days.find(d=>d.date===required[0]).items[0].state,'VERIFIED');
   assert.ok(days.filter(d=>d.publicationHolds?.length).every(d=>d.finance.status==='WAIT_UNTIL'&&d.valuation.status==='WAIT_UNTIL'&&!d.noDemandProof));
   assert.deepEqual(read('confirmed_input_v1_'+legacy.epoch+'_head'),head);
   assert.deepEqual(read(route).roles,roles);assert.equal(env.listBackupCollectionReceipts().length,38);
   if(official){
    const adopted=read(base+'control').calendarRef;assert.ok(adopted,JSON.stringify({mailboxMedia,mailboxMetadata,control:read(base+'control')}));
    const successor=JSON.parse(f.client().readLocal(adopted)).body;
    assert.equal(successor.changes.length,1);assert.equal(successor.changes[0].date,required[5]);
    assert.ok(successor.changes[0].publicationRef);assert.equal(successor.rules.sessions.find(s=>s.date===required[5]).markets['NAV:F00001'].session,'PUBLISHED');
    assert.ok(days.find(d=>d.date===required[5]).items.some(i=>i.spec.asset==='F00001'));
    assert.equal(mailboxMedia,1);assert.equal(mailboxMetadata,2);assert.deepEqual(read('confirmed_input_v1_'+legacy.epoch+'_head'),head);
    return;
   }

   const newer=JSON.parse(c(oldPlanBody)),j=newer.jobs.find(j=>j.runDate===required[5]&&j.kind==='NAV');
   Object.assign(j,{runDayStatus:'OPEN',code:'F00001',from:required[5],to:required[5],navCalendarEvidenceSha:h('new official calendar'),sameDayObservation:true});
   // An unrelated new source/asset and a purported closed-date reopen are
   // outside the original approved rights; neither can become a query.
   newer.jobs.push({...j,code:'F99999',navCalendarEvidenceSha:h('foreign source')});
   newer.jobs.push({...j,runDate:required[3],from:required[3],to:required[3],navCalendarEvidenceSha:h('closed date conflict')});
   const newPlanRef=f.file('market-source-plan',newer),newActivationRef=f.file('rolling-domestic-activation-734',{newPlanRef});
   db.set(prefix+'market_source_plan_ref',c(newPlanRef));
   let calendarReads=0;
   x._readActiveRollingDomesticPlan734_=()=>{calendarReads++;return {eligible:true,policyRef,planRef:newPlanRef,
    activationRef:newActivationRef,plan:newer,expiresAt:now+900000}};
   assert.equal(run('DISPATCH').status,'CONTROLLED');
   const adopted=read(base+'control').calendarRef;assert.ok(adopted);
   const adoption=JSON.parse(f.client().readLocal(adopted)).body;
   assert.equal(adoption.generation,1);assert.deepEqual(adoption.changes.map(v=>v.asset).sort(),['F00001']);
   assert.ok(adoption.changes.every(v=>v.date===required[5]));assert.equal(adoption.rules.authority.length,2);
   const afterIndex=JSON.parse(f.client().readLocal(read(base+'index').index)).body;
   const afterDays=afterIndex.months.flatMap(m=>JSON.parse(f.client().readLocal(m.ref)).body.days.map(d=>JSON.parse(f.client().readLocal(d.ref)).body));
   const beforeDay=days.find(d=>d.date===required[5]),afterDay=afterDays.find(d=>d.date===required[5]);
   assert.equal(afterDay.generation,beforeDay.generation+1);assert.ok(afterDay.items.some(i=>i.spec.asset==='F00001'&&i.spec.source==='KOFIA'));
   assert.ok(!afterDay.items.some(i=>i.spec.asset==='F99999'));assert.ok(!afterDays.some(d=>d.date===required[3]));
   assert.equal(run('DISPATCH').status,'CONTROLLED');assert.equal(calendarReads,1);assert.deepEqual(read(base+'control').calendarRef,adopted);
   assert.deepEqual(read('confirmed_input_v1_'+legacy.epoch+'_head'),head);

  }
  assert.throws(()=>transfer('PROPOSE_ROLLBACK'),/ROUTE|EFFECT/);return
 }
 const roll=transfer('PROPOSE_ROLLBACK');approve(203,roll,0);req.comment=formMode?'FORM_FIND':203
 assert.equal(transfer('ROLLBACK').status,'LEGACY')
})

test('calendar successor scope is immutable, duplicate, wrong policy and expiry cannot add a source',()=>{
 const f=setup(),{x,c,h,now}=f,day='2027-01-04',policyRef={sha:h('standing')},approvalRef={sha:h('approval')};
 const r={asset:'F00001',source:'KOFIA',classId:'008942',market:'NAV:F00001',route:'nav',from:day,through:day,until:now+60000,
  retryMs:900000,costMs:5000,approvalRef,policyRef,provider:'HANWHA_2045_CRPE',channel:'OFFICIAL_INBOX',sameDay:true,publicationEvidence:'EXACT_OFFICIAL_INBOX_ONLY'};
 const base={schema:'C46_CALENDAR_V1',from:day,through:day,financeVersion:h('finance'),masterSha:h('master'),calendarEvidenceSha:h('old'),
  authority:[r],assetMarkets:{F00001:r.market},retainedBlocks:[],catalog:[],sessions:[{date:day,kind:'VALUATION',markets:{[r.market]:{date:day,session:'UNVERIFIED'}}}]};
 const j={kind:'NAV',handler:'runPortfolioMorningKrxBackfill0845',runDate:day,runDayStatus:'OPEN',code:r.asset,from:day,to:day,sameDayObservation:true,
  calendarEvidenceSha:h('calendar'),navCalendarEvidenceSha:h('nav')};
 const active={eligible:true,planRef:{sha:h('plan')},activationRef:{sha:h('activation')},policyRef,expiresAt:now+120000,
  plan:{ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',jobs:[j]}};
 const apply=(p=active,at=now)=>x._c46ApplyReviewedCalendar734_(base,base,p,at,hash);
 const out=apply();assert.equal(out.changes.length,1);assert.equal(x._c46VerifyCalendarScope734_(base,out.rules,hash),true);
 const widened=JSON.parse(c(out.rules));widened.catalog[0].contract.asset='F99999';assert.equal(x._c46VerifyCalendarScope734_(base,widened,hash),false);
 assert.equal(apply(active,now+60001).changes.length,0);
 assert.throws(()=>apply({...active,policyRef:{sha:h('other')}}),/POLICY/);
 assert.throws(()=>apply({...active,plan:{...active.plan,jobs:[j,j]}}),/SCOPE/);
 assert.equal(apply({...active,plan:{...active.plan,jobs:[{...j,navCalendarEvidenceSha:null}]}}).changes.length,0);
});
