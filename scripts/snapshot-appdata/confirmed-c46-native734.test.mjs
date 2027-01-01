import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {compileC46Callbacks,reverseC46Callbacks} from './confirmed-c46-callbacks734.mjs';
const load=n=>readFileSync(new URL(n+'.gs.txt',import.meta.url),'utf8');
const hash=x=>createHash('sha256').update(x).digest('hex');
const cfg={projectId:'p',epoch:'isolated_native',candidateSha:hash('candidate'),externalFolderId:'external_folder_id',integration:'C46',commonConnection:true};
const names=['runConfirmedC15Dispatcher734','runConfirmedPortableBackup2230','ownerRefreshSingleWriterClock734'];
const roles={DISPATCH:'d',BACKUP:'b',CONTROL:'c'};
function fixture(){
 const db=new Map(),state={busy:false,loss:false,writes:0};
 const props={getProperties:()=>Object.fromEntries(db),getProperty:k=>db.get(k)??null,setProperty(k,v){db.set(k,v);state.writes++;if(state.loss)throw Error('ACK')}};
 const triggers=names.map((handler,i)=>({handler,uid:Object.values(roles)[i],eventType:'CLOCK'}));
 const x=vm.createContext({ScriptApp:{getScriptId:()=>cfg.projectId},PropertiesService:{getScriptProperties:()=>props},
  LockService:{getScriptLock:()=>({tryLock:()=>!state.busy,releaseLock(){}})},Utilities:{newBlob:t=>({getBytes:()=>Buffer.from(t)})},
  _snapshotGasOwnerTriggerInventory_:()=>triggers});
 for(const n of ['confirmed-input-manifest','confirmed-portable-backup','confirmed-c4-control734','confirmed-c4-backup734','confirmed-c4-storage734','confirmed-c46-independent-lanes734','confirmed-c46-native734'])vm.runInContext(load(n),x);
 const c=x._confirmedInputCanonical_,route=x._c46NativeRouteStore734_(cfg,roles),key='portfolio_c46_operating_route_v1';
 const initial={schema:'C46_SINGLE_ROUTE_V1',projectId:cfg.projectId,epoch:cfg.epoch,candidateSha:cfg.candidateSha,roles,revision:0,mode:'LEGACY',binding:null,claims:{}};
 return {x,db,state,c,route,key,initial,triggers};
}
test('physical route requires exact inventory and existing state, serializes competing claims and lost ACK',()=>{
 const {x,db,state,c,route,key,initial,triggers}=fixture();
 assert.throws(route.read,/UNBOUND/);db.set(key,c(initial));
 const after={...initial,revision:1,claims:{BACKUP:{id:hash('job'),startedAt:1}}};
 state.busy=true;assert.equal(route.cas(initial,after),false);state.busy=false;state.loss=true;
 assert.equal(route.cas(initial,after),true);assert.equal(route.cas(initial,after),false);
 assert.equal(state.writes,1);triggers[2].uid='other';assert.throws(()=>x._c46NativeRouteStore734_(cfg,roles),/INVENTORY/);
});
test('38 synthetic pins remain separate from 37 retained jobs and one negative observation',()=>{
 const {x,c}=fixture(),files=new Map(),pins=[];let reads=0;
 function put(kind,body){
  const text=c({...cfg,kind,...body}),sha=hash(text),ref={id:sha.slice(0,24),sha,name:'portfolio-owner-'+cfg.epoch+'-'+kind+'-'+sha+'.json'};
  files.set(ref.id,{name:ref.name,text});return ref;
 }
 const bytes=Buffer.from('original'),rawSha=hash(bytes),raw=put('market-raw',{base64:bytes.toString('base64'),meta:{rawSha}});
 for(let i=0;i<38;i++){
  const job={kind:'NAV',index:i},jobSha=hash(c(job)),outcome=i?'RETAINED':'PROVIDER_UNAVAILABLE';
  const result=i?{retained:[{ref:c(raw),rawSha}]}:{outcome,reason:'INDEPENDENT_NAV_FALLBACK_UNAVAILABLE'};
  const ref=put('market-source-result',{scope:'SOURCE_COLLECTION_ONLY',job,jobSha,result,outcome,confirmed:false,sourceEvidenceVerified:false});
  pins.push({ref,jobSha});
 }
 const read=()=>x._c46ReadRetained734_(cfg,{hash,hashBase64:b=>hash(Buffer.from(b,'base64')),pendingMarketReceipts:pins,read:r=>{reads++;return files.get(r.id)}});
 const inventory=read();assert.equal(inventory.length,38);assert.equal(reads,39);
 assert.equal(inventory.filter(i=>i.type==='RETAINED').length,37);assert.equal(inventory[0].type,'RESULT_ONLY');
 pins.push(pins[0]);assert.equal(read().length,38);pins.pop();
 files.get(raw.id).text+=' ';assert.throws(read,/HASH/);
});
test('actual dispatcher and backup declarations + synthetic private renewal reverse exactly and reject missing owner inputs',()=>{
 const {x}=fixture(),original={};
 for(const [i,file] of ['confirmed-c-process734-c15-owner','confirmed-installation-entry'].entries()){
  const src=load(file),start=src.indexOf('function '+names[i]+'(');
  original[names[i]]=src.slice(start,src.indexOf('\n}',start)+2);
 }
 original[names[2]]='function ownerRefreshSingleWriterClock734(e){return e.triggerUid;}';
 const expected=Object.fromEntries(names.map(n=>[n,hash(original[n])]));
 const combined=compileC46Callbacks(original,expected),current={};
 for(const n of names){current[n]=combined[n].code;vm.runInContext(current[n],x);assert.throws(()=>x[n]({triggerUid:'d'}),/OWNER_INPUTS_REQUIRED/);}
 assert.deepEqual(reverseC46Callbacks(current,combined),original);
 current[names[2]]+=' ';assert.throws(()=>reverseC46Callbacks(current,combined),/DRIFT/);
 delete original[names[2]];assert.throws(()=>compileC46Callbacks(original,expected),/SOURCE/);
});
test('native financial pointer needs the exact outer claim and live inner lease at CAS, response loss does not publish twice',()=>{
 const {x,c,db,key,initial,state,route}=fixture(),outer=hash('claim'),workSha=hash('work');
 const active={...initial,mode:'C46',claims:{DISPATCH:{id:outer,startedAt:1}},binding:{seedSha:hash('seed'),preparedSha:hash('prepared'),proofSha:hash('proof')}};
 db.set(key,c(active));
 const base='portfolio_c4_'+cfg.epoch+'_',lease={uid:'d',state:'ACTIVE',epoch:cfg.epoch,role:'DISPATCH',expires:Date.now()+30000};
 const kind='monthCommit',text=c({epoch:cfg.epoch,kind,body:{previous:null,workSha}}),r={kind,sha:hash(text),id:'exact_local_file_id'};
 const io={hash,getMetadata:id=>({id,spaces:['appDataFolder'],trashed:false,name:'portfolio-c4-'+cfg.epoch+'-'+kind+'-'+r.sha+'.json'}),
  readBytes:()=>text,findExact:assert.fail,findBatch:assert.fail,create:assert.fail,...x._c46NativeProofPort734_(cfg)};
 let race=true;
 const f=x._c46NativeFinancial734_(cfg,roles,route,io,{verifyLocalFence:()=>true,verifyCommitScope:()=>true,
  verifyFinancialFence(){if(race)db.set(key,c({...active,claims:{}}));return true;}});
 const apply=()=>f.commitHead(null,r,{backup:r,workSha});
 f.bindRun(lease,outer);assert.throws(apply,/COMMIT_SCOPE/);
 db.set(base+'c45_run_DISPATCH',c(lease));assert.equal(apply(),false);assert.equal(f.readHead(),null);
 race=false;db.set(key,c(active));state.loss=true;assert.equal(apply(),true);assert.equal(apply(),true);
 assert.equal(state.writes,1);assert.equal(c(f.readHead()),c(r));
 f.bindRun({...lease,expires:0},outer);assert.throws(apply,/COMMIT_SCOPE/);
});
test('mode CAS rejects grant expiry, competing legacy head, active lease and stale reverse transfer',()=>{
 const {db,key,initial,c,route}=fixture(),grant={until:Date.now()+30000};
 db.set(key,c(initial));
 const after={...initial,mode:'DRAINING',revision:1,binding:{seedSha:hash('seed'),preparedSha:hash('prepared'),proofSha:hash('proof')}};
 assert.equal(route.pin({until:1}),false);assert.equal(route.cas(initial,after),false);
 assert.equal(route.pin(grant),true);db.set('confirmed_input_v1_old_head','changed');assert.equal(route.cas(initial,after),false);
 const lease='portfolio_c4_'+cfg.epoch+'_c45_run_BACKUP';
 db.set(lease,c({state:'ACTIVE'}));assert.equal(route.pin(grant),false);
 db.set(lease,c({state:'CLOSED'}));assert.equal(route.pin(grant),true);assert.equal(route.cas(initial,after),true);
 assert.equal(route.pin(grant),true);db.set('portfolio_c4_'+cfg.epoch+'_control','changed');
 assert.equal(route.cas(after,{...initial,revision:2}),false);
});

function ownerFixture(){
 const f=fixture(),{x,c,db,initial,key}=f;
 const legacy={...cfg,epoch:'legacy_native',cloudAppId:'cloud',packageSha:hash('pkg'),triggers:{
  runConfirmedC15Dispatcher734:{uid:'d'},runConfirmedPortableBackup2230:{uid:'b'}}};
 const prefix='confirmed_install_'+legacy.epoch+'_',files=new Map(),env={hash,get:k=>db.get(k)??null,now:Date.now,readAppData:r=>files.get(r.id)};
 db.set('confirmed_install_config_v1',c(legacy));db.set(prefix+'renew_uid_734',c({...legacy,uid:'c'}));
 db.set(key,c(initial));
 x._confirmedInstalledOwnerGasEnv734_=()=>env;
 const src=load('confirmed-source-publication'),a=src.indexOf('function _readJointCashRecord734_');
 vm.runInContext(src.slice(a,src.indexOf('\n}',a)+2),x);
 function put(k,kind,body){
  const text=c({...legacy,kind,...body}),sha=hash(text),id=sha.slice(0,24),name='portfolio-owner-'+legacy.epoch+'-'+kind+'-'+sha+'.json';
  files.set(id,{text,name});db.set(prefix+k,c({sha,id,name}));
 }
 const state=()=>JSON.parse(db.get(key));
 const active=()=>db.set(key,c({...initial,mode:'C46',binding:{proofSha:hash('proof'),seedSha:hash('seed'),preparedSha:hash('prep')}}));
 function approve(to,override={}){
  const s=state(),observed=Object.fromEntries(f.triggers.map(t=>[Object.keys(roles)[names.indexOf(t.handler)],t.uid]));
  put('c46_inventory_approval_ref','c46-inventory-approval-734',{from:s.inventory?.phase??'ATTACHED',to,
   routeSha:hash(c(s)),observed,ownerApproved:true,scope:'C46_EXACT_INVENTORY_ONLY',approvalReceipt:'synthetic',
   approvedAt:Date.now()-10,until:Date.now()+30000,...override});
 }
 return {...f,state,active,approve,put,legacy,move:()=>x._c46InventoryTransition734_(cfg,legacy)};
}
test('C46 retirement and recovery require separately approved edges, physical observation and a new verified C15 graph',()=>{
 const {x,active,approve,move,state,triggers}=ownerFixture();active();
 assert.equal(move().status,'HELD');approve('RETIRING',{until:1});assert.equal(move().status,'HELD');
 approve('RETIRING');assert.equal(move().status,'RETIRING');assert.equal(move().status,'HELD');
 approve('RETIRED');assert.equal(move().status,'HELD');
 const old=triggers.pop();assert.equal(move().status,'HELD');
 approve('RETIRED');assert.equal(move().status,'RETIRED');
 assert.equal(x._c46NativeRouteStore734_(cfg,roles).read().mode,'C46');
 assert.equal(x._c46Callback734_('CONTROL',{triggerUid:'c'},assert.fail).status,'INERT');
 approve('RESTORING');assert.equal(move().status,'RESTORING');
 assert.equal(x._c46Callback734_('DISPATCH',{triggerUid:'d'},assert.fail).status,'INERT');
 triggers.push({...old,uid:'new'});
 const recoveryApprovalSha=hash('replacement'),controlSha=hash('control');
 x._makeConfirmedInstalledOwnerPorts_=()=>({});
 x._confirmedC15OwnerState734_=()=>({approval:{ref:{sha:recoveryApprovalSha},expiresAt:Date.now()+5000},controlUntil:Date.now()+5000,controlSha});
 approve('RESTORED',{recoveryApprovalSha:hash('old'),controlSha});assert.equal(move().status,'HELD');
 approve('RESTORED',{recoveryApprovalSha,controlSha});assert.equal(move().status,'RESTORED');
 assert.equal(state().roles.CONTROL,'new');assert.equal(state().inventory.previousControl,'c');
 assert.throws(()=>x._c46Callback734_('CONTROL',{triggerUid:'c'},assert.fail),/UID/);
});
test('C46 unapproved removal, wrong backup UID, duplicate UID and physical source fail closed',()=>{
 const {x,active,triggers}=ownerFixture();active();
 const check=()=>x._c46NativeRouteStore734_(cfg,roles);
 const t=triggers.pop();assert.throws(check,/INVENTORY/);triggers.push(t);
 for(const patch of [{uid:'d'},{uid:'changed'},{uid:'b',source:'spreadsheet'}]){
  Object.assign(triggers[1],patch);assert.throws(check,/INVENTORY/);
 }
});
test('legacy callback holds on throw, suppresses nested call and does not infer C46 authority',()=>{
 const {x,state,active}=ownerFixture(),e={triggerUid:'d'},run=fn=>x._c46Callback734_('DISPATCH',e,fn);
 assert.equal(run(event=>{assert.equal(e,event);assert.equal(run(assert.fail).status,'BUSY_OR_HELD');return 'C15'}),'C15');
 assert.deepEqual(state().claims,{});
 assert.throws(()=>run(()=>{throw Error('uncertain')}),/uncertain/);
 assert.equal(run(assert.fail).status,'BUSY_OR_HELD');
 active();assert.throws(()=>run(assert.fail),/RELEASE_REQUIRED/);
});
test('C46 active release reads exact owner envelope, immutable preparation and finite lease before private ports',()=>{
 const {x,db,c,key,active,state,put,legacy}=ownerFixture();active();
 const now=Date.now(),policySha=hash('policy'),config={...cfg,verifierSha:hash('verifier')};
 const proof={candidateSha:cfg.candidateSha,seedSha:state().binding.seedSha,verifierSha:config.verifierSha};
 const binding={...state().binding,proofSha:hash(c(proof))};
 db.set(key,c({...state(),binding}));
 const write=(k,b)=>db.set('portfolio_c4_'+cfg.epoch+'_c45_'+k,c({...b,checksum:hash(c(b))}));
 write('index',{epoch:cfg.epoch,schema:'C45_INDEX_ROOT_V1',preflight:{proofSha:binding.proofSha,body:proof}});
 const control=until=>write('control',{epoch:cfg.epoch,schema:'C45_CONTROL_V1',policySha,lease:{until,policySha,refSha:hash('lease')}});
 control(now+60000);
 const release={scope:'C46_REVIEWED_RELEASE_ONLY',ownerApproved:true,approvalReceipt:'synthetic',approvedAt:now-1,until:now+90000,
  binding,dispatchUid:'d',backupUid:'b',policySha,config,budgetMs:80000,saveReserveMs:10000};
 const pin=b=>put('c46_release_ref','c46-release-734',b);
 const read=()=>x._c46ReviewedOwnerInputs734_('DISPATCH',{triggerUid:'d'},now);
 x._confirmedInstalledPorts_=()=>({cfg:legacy,ownerIo:{}});
 pin(release);assert.throws(read,/PRIVATE_BUSINESS_PORTS_REQUIRED/);
 x._confirmedInstalledPorts_=()=>({cfg:legacy,ownerIo:{c46:{operatingRoute:{roles}}}});
 assert.throws(read,/PRIVATE_BUSINESS_PORTS_REQUIRED/); // A roles-only object is not an executable owner factory.
 pin({...release,policySha:hash('different')});assert.throws(read,/RELEASE_DRIFT/);
 pin(release);control(now-1);assert.throws(read,/RELEASE_DRIFT/);
 db.set('portfolio_c4_'+cfg.epoch+'_c45_index','{}');assert.throws(read,/ROOT/);
});
test('C46 retired inventory cannot roll back before recovery and does not dispatch during physical changes',()=>{
 const {x,active,approve,move,state,triggers}=ownerFixture();active();
 const auth={until:Date.now()+60000},config={...cfg,roles};
 function engine(){
  const store=x._c46NativeRouteStore734_(cfg,roles);
  return x._makeC46OperatingRoute734_({...store,hash,verifyTransition:assert.fail,checkPrepared:assert.fail,verifyClosed:assert.fail,
   verifyRollback:assert.fail,legacy:assert.fail,candidate:assert.fail},config);
 }
 approve('RETIRING');assert.equal(move().status,'RETIRING');
 assert.equal(engine().run('BACKUP',{triggerUid:'b'}).status,'INERT');
 triggers.pop();approve('RETIRED');assert.equal(move().status,'RETIRED');
 assert.equal(engine().rollback(state().binding,auth).status,'HELD');
 approve('RESTORING');assert.equal(move().status,'RESTORING');
 assert.equal(engine().run('DISPATCH',{triggerUid:'d'}).status,'INERT');
 approve('RETIRED');assert.equal(move().status,'RETIRED');
});

function retainedFixture({n=38,width=21,limit=Infinity,negative=false,omit=-1,wrongJob=-1,badManifest=false}={}){
 const {x,c}=fixture(),h=v=>hash(c(v)),files=new Map(),external=new Map(),pins=[],groups=[],raw=[],meta=new Map();
 let reads=0,batches=0,versions=0,extReads=0;
 function local(kind,body){
  const text=c({...cfg,kind,...body}),sha=hash(text),ref={id:sha.slice(0,24),sha,name:'portfolio-owner-'+cfg.epoch+'-'+kind+'-'+sha+'.json'};
  files.set(ref.id,{name:ref.name,text});
  meta.set(ref.id,{id:ref.id,name:ref.name,version:'1',sha256Checksum:sha,spaces:['appDataFolder'],trashed:false});return ref;
 }
 function remote(type,sha,text){
  const name='portfolio-evidence-'+type+'-'+cfg.epoch+'-'+sha+'.json',id=hash(name).slice(0,24);
  external.set(id,{name,text,version:'2'});return {name,id};
 }
 function pack(type,payload){
  const sha=h(payload);return {...remote(type,sha,c({sha,payload})),sha};
 }
 for(let i=0;i<n;i++){
  const empty=negative&&(i===0||raw.length>=limit),job={kind:'NAV',index:i},jobSha=h(job),retained=[],refs=[];
  for(let j=0;j<(empty?0:width)&&raw.length<limit;j++){
   const bytes=Buffer.from('synthetic-'+i+'-'+j),rawSha=hash(bytes);
   const ref=local('market-raw',{base64:bytes.toString('base64'),meta:{rawSha}});
   retained.push({ref:c(ref),rawSha});refs.push(ref);raw.push(ref);
  }
  const outcome=empty?'PROVIDER_UNAVAILABLE':'RETAINED',result=empty?{outcome,reason:'INDEPENDENT_NAV_FALLBACK_UNAVAILABLE'}:{retained};
  const ref=local('market-source-result',{scope:'SOURCE_COLLECTION_ONLY',job,jobSha,result,outcome,confirmed:false,sourceEvidenceVerified:false});
  pins.push({jobSha,ref});if(i===omit)continue;
  refs.push(ref);
  const items=refs.map(original=>({original,kind:x._confirmedPortableEvidenceKind734_(cfg,original),archived:remote('object',original.sha,files.get(original.id).text)}));
  if(badManifest&&i===0)items[0].original={...items[0].original,id:hash('substitution')};
  const {sha,...member}=pack('manifest',{schema:'portfolio-evidence-manifest-v1',epoch:cfg.epoch,readOnly:true,
   financialArchiveSha:h('financial'),source:{manifestSha:h('source'),sourceGeneration:14},refs:items,missing:[]});
  groups.push({receipts:[{jobSha:i===wrongJob?h('other'):jobSha,ref}],member:{ref:member,sha},
   files:[member,...items.map(q=>q.archived)].map(ref=>({ref,version:'2'})),...(empty?{receiptOnlyShas:[ref.sha]}:{})});
 }
 const proofIndex=x._confirmedEvidenceProofIndex734_(cfg,null,groups);
 const checkpointRef=pack('set',{schema:'portfolio-evidence-set-v1',epoch:cfg.epoch,readOnly:true,continuation:{proofIndex}});
 const e={checkpointRef,hash,hashBase64:b=>hash(Buffer.from(b,'base64')),pendingMarketReceipts:pins,read:r=>{reads++;return files.get(r.id)}};
 const io={maxRaw:24,now:()=>0,until:180000,permit:()=>true,verifierSha:h('verifier'),sourceGeneration:16,
  backup:{read:r=>{extReads++;return external.get(r.id)},verifyEvidenceVersions:xs=>{versions+=Math.ceil(xs.length/8);
   return xs.every(f=>external.get(f.ref.id)?.version===f.version&&external.get(f.ref.id).name===f.ref.name)}},
  metadata:rs=>{batches++;return rs.map(r=>meta.get(r.id)).filter(Boolean)}};
 return {x,c,h,e,io,files,meta,groups,pins,raw,external,stats:()=>({reads,batches,versions,extReads}),
  audit:(options={})=>x._c46ReadRetained734_(cfg,e,{...io,...options})};
}
test('bounded retained 38 x 21 via the actual HISTORY reader, all tuples and exact local digests',()=>{
 const f=retainedFixture(),t=performance.now();
 assert.equal(f.x._c46ReadRetained734_(cfg,f.e).length,38);
 const before=f.stats(),mid=performance.now();
 f.pins.push(f.pins[0]);const r=f.audit(),end=performance.now();
 assert.equal(before.reads,836);assert.equal(r.counts.archiveMatched,38);assert.equal(r.counts.waiting,0);
 assert.equal(r.metrics.rawReads,0);assert.equal(r.metrics.reused,798);
 console.log({before,after:f.stats(),metrics:r.metrics,oldMs:mid-t,newMs:end-mid});
});
test('bounded retained 344 originals distinguish receipt only, omitted and wrong job, duplicate and conflict',()=>{
 const f=retainedFixture({width:10,limit:344,negative:true,omit:1,wrongJob:2}),r=f.audit({maxRaw:4});
 console.log({objects:f.raw.length,stats:f.stats(),metrics:r.metrics});assert.equal(f.raw.length,344);assert.equal(r.counts.resultOnly,3);assert.equal(r.counts.archiveMatched,36);assert.equal(r.counts.waiting,2);assert.equal(r.metrics.rawReads,4);
 const next=f.audit({prior:r.audit,priorSha:f.h(r.audit),maxRaw:16});
 assert.equal(next.metrics.rawReads,16);assert.equal(next.counts.localWaiting,0);assert.equal(next.counts.waiting,2);
 assert.equal(next.rows.filter(row=>!row.archiveProofSha).length,2);
 f.pins.push({...f.pins[0],ref:{...f.pins[0].ref,id:f.pins[2].ref.id}});assert.throws(()=>f.audit(),/COLLISION/);
});
test('bounded retained exact archive and local version drift, interruption and invalid prior',()=>{
 const f=retainedFixture({n:3,width:2}),a=f.audit();
 const m=f.meta.get(f.raw[0].id);m.version='3';assert.notEqual(a.dependencySha,f.audit().dependencySha);
 delete m.version;assert.equal(f.audit().counts.waiting,1);m.version='4';
 const archived=f.external.get(f.groups[0].files[1].ref.id);archived.version='5';
 const p=f.audit({maxRaw:1});assert.equal(p.counts.archiveMatched,2);assert.equal(p.counts.waiting,1);
 assert.equal(f.audit({prior:p.audit,priorSha:f.h('wrong'),maxRaw:1}).counts.waiting,1);
 const next=f.audit({prior:p.audit,priorSha:f.h(p.audit),maxRaw:1});assert.equal(next.counts.localWaiting,0);assert.equal(next.counts.waiting,1);
 assert.equal(next.rows.filter(r=>r.archiveProofSha===null).length,1);
 let scans=0;
 assert.throws(()=>f.audit({metadata:rs=>{if(++scans===3)m.version='7';return f.io.metadata(rs)}}),/DRIFT/);
 assert.throws(()=>f.audit({permit:()=>false}),/DRIFT/);
 m.sha256Checksum=f.h('wrong');assert.throws(()=>f.audit(),/LOCAL_DIGEST/);
 assert.throws(()=>retainedFixture({n:1,width:1,badManifest:true}).audit(),/MANIFEST_CLOSURE/);
});
test('bounded retained sealed review survives renewal without rereading RAW or receipts, changed version invalidates history',()=>{
 const f=retainedFixture({width:10,negative:true,limit:344});
 const a=f.audit(),warm={prior:a.audit,priorSha:f.h(a.audit),lease:'renewed'},b=f.audit(warm);
 assert.equal(a.dependencySha,b.dependencySha);assert.equal(b.metrics.receiptReads+b.metrics.rawReads,0);assert.equal(b.metrics.externalReads,1);
 console.log({warm:b.metrics});
 f.meta.get(f.pins[2].ref.id).version='7';
 const d=f.audit(warm);assert.equal(d.metrics.receiptReads,1);assert.notEqual(d.dependencySha,b.dependencySha);
 const damaged=structuredClone(a.audit);damaged.receipts.pop();
 assert.equal(f.audit({...warm,prior:damaged}).metrics.receiptReads,38);
 const orig=f.io.backup.verifyEvidenceVersions;let count=0;
 assert.throws(()=>f.audit({...warm,backup:{...f.io.backup,verifyEvidenceVersions:xs=>++count<=5&&orig(xs)}}),/EXTERNAL_DRIFT/);
});
test('bounded retained repeated unreadable original cannot starve later work, lease refresh and rollback',()=>{
 const f=retainedFixture({width:3,n:1,omit:0}),first=f.raw.map(r=>r.id).sort()[0];
 const get=f.e.read,attempted=[];
 f.e.read=r=>{if(r.name.includes('market-raw'))attempted.push(r.id);if(r.id===first)throw Error('unavailable');return get(r)};
 let prior;
 for(let step=0;step<4;step++){
  const p=f.audit({maxRaw:1,...(prior?{prior,priorSha:f.h(prior)}:{})});prior=p.audit;
  assert.equal(p.counts.waiting,1);
 }
 assert.equal(new Set(attempted.slice(0,3)).size,3);assert.equal(attempted[3],first);
 f.e.read=get;const p=f.audit({prior,priorSha:f.h(prior),maxRaw:1});
 assert.equal(p.counts.localWaiting,0);assert.equal(p.counts.archiveMatched,0);
 assert.equal(f.audit({maxRaw:0}).counts.localWaiting,1);
});

function handoff(options){
 const f=retainedFixture(options),g=fixture(),{route,db,key,c}=g;
 const conf={...cfg,verifierSha:f.io.verifierSha,idBinding:{schema:'C46_FIXED_ID_V2',seedSha:hash('seed')}},files=new Map();
 const grant={purpose:'C46_RETAINED_CACHE_ONLY',scope:f.h(['C46_RETAINED_V1',cfg.projectId,cfg.epoch,cfg.epoch,cfg.candidateSha,f.io.verifierSha,conf.idBinding]),from:0,until:Date.now()+300000};
 db.set(key,c({...g.initial,retainedPermit:grant}));
 const io={...f.io,now:Date.now,until:Date.now()+180000,stable:()=>true};
 const storage={readLocal:r=>files.get(r.id),ensureLocal(r,text){
  const ref={...r,id:r.sha.slice(0,32)};files.set(ref.id,text);return {ref,text,verified:true};
 }};
 const run=(write=true,extra={})=>f.x._c46RetainedHandoff734_(cfg,conf,route,()=>storage).run(f.e,{...io,...extra},write);
 return {f,g,files,run,storage};
}
test('durable retained 38 pins reload from private route after restart, receipts and RAW never reread on warm review',()=>{
 for(const opts of [{},{width:10,negative:true,limit:344}]){
  const {run,f,g,files}=handoff(opts);
  for(let i=0;i<5;i++)assert.equal(run().page,i);
  const stats=f.stats(),writes=g.state.writes,n=files.size,t=performance.now(),r=run(false);
  assert.equal(r.counts.waiting,0);assert.equal(r.metrics.rawReads+r.metrics.receiptReads,0);
  console.log({objects:f.raw.length,staging:stats,warmMs:performance.now()-t,total:f.stats(),documents:n});
  assert.equal(run().status,'UNCHANGED');assert.equal(g.state.writes,writes);assert.equal(files.size,n);
  f.meta.get(f.pins[0].ref.id).version='17';assert.equal(run(false).metrics.receiptReads,1);
  const ref=g.route.read().retainedRef;files.set(ref.id,'{}');assert.throws(()=>run(false),/DIGEST/);
 }
});
test('durable retained interrupt between immutable writes and CAS, lost ACK, scope loss and competing pins',()=>{
 const {run,g,files,storage}=handoff({n:10,width:2}),old=g.route.read(),put=storage.ensureLocal;
 storage.ensureLocal=(r,t)=>{if(files.size)throw Error('INTERRUPTED');return put(r,t)};
 assert.throws(()=>run(),/INTERRUPTED/);assert.deepEqual(g.route.read(),old);
 storage.ensureLocal=put;g.state.loss=true;assert.equal(run().page,0);
 const checkpoint=g.route.read();let calls=0;
 assert.throws(()=>run(true,{stable:()=>{if(++calls===2)g.db.set('pin','changed');return true}}),/CAS/);
 assert.deepEqual(g.route.read(),checkpoint);
 assert.equal(run().page,1);
 assert.throws(()=>run(true,{permit:()=>false}),/AUTHORITY/);
 g.db.set(g.key,g.c({...g.route.read(),retainedPermit:null}));
 assert.throws(()=>run(),/AUTHORITY/);assert.equal(run(false).metrics.receiptReads,0);
});
test('durable retained local fallback resumes exact originals across page boundaries without promoting missing backup',()=>{
 const {run,f}=handoff({n:10,width:4});f.e.checkpointRef=null;
 for(let i=0;i<3;i++)run();
 const r=run(false);assert.equal(r.metrics.rawReads,0);assert.equal(r.counts.localWaiting,0);assert.equal(r.counts.waiting,10);
 f.meta.get(f.raw[0].id).version='9';assert.equal(run(false).metrics.rawReads,1);
});
