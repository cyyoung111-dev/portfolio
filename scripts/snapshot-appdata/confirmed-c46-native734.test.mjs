import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {compileC46Callbacks,reverseC46Callbacks,compileC46TransitionHooks,reverseC46TransitionHooks} from './confirmed-c46-callbacks734.mjs';
const load=n=>readFileSync(new URL(n+'.gs.txt',import.meta.url),'utf8');
const hash=x=>createHash('sha256').update(x).digest('hex');
const cfg={projectId:'p',epoch:'isolated_native',candidateSha:hash('candidate'),externalFolderId:'external_folder_id',integration:'C46',commonConnection:true};
const names=['runConfirmedC15Dispatcher734','runConfirmedPortableBackup2230','ownerRefreshSingleWriterClock734'];
const roles={DISPATCH:'d',BACKUP:'b',CONTROL:'c'};
function fixture(){
 const db=new Map(),state={busy:false,loss:false,writes:0};
 const props={getProperties:()=>Object.fromEntries(db),getProperty:k=>db.get(k)??null,setProperty(k,v){db.set(k,v);state.writes++;if(state.loss)throw Error('ACK')},deleteProperty:k=>db.delete(k)};
 const triggers=names.map((handler,i)=>({handler,uid:Object.values(roles)[i],eventType:'CLOCK'}));
 const x=vm.createContext({ScriptApp:{getScriptId:()=>cfg.projectId},PropertiesService:{getScriptProperties:()=>props},
  LockService:{getScriptLock:()=>({tryLock:()=>!state.busy,releaseLock(){}})},Utilities:{newBlob:t=>({getBytes:()=>Buffer.from(t)})},
  _snapshotGasOwnerTriggerInventory_:()=>triggers});
 for(const n of ['confirmed-input-manifest','confirmed-portable-backup','confirmed-c4-control734','confirmed-c4-backup734','confirmed-c4-storage734','confirmed-c46-independent-lanes734','confirmed-c46-native734','confirmed-c46-dependency-plan734'])vm.runInContext(load(n),x);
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
 x._makeConfirmedInstalledOwnerPorts_=()=>({cfg:legacy,operatingIo:{},ownerIo:{}});
 pin(release);assert.throws(read,/PRIVATE_BUSINESS_PORTS_REQUIRED/);
 x._makeConfirmedInstalledOwnerPorts_=()=>({cfg:legacy,operatingIo:{},ownerIo:{c46:{operatingRoute:{roles}}}});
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
  backup:{read:r=>{extReads++;return external.get(r.id)},verifyEvidenceVersions:(xs,drift,reason)=>{versions+=Math.ceil(xs.length/8);
   const changed=[];
   for(const x of xs){
    const v=external.get(x.ref.id);
    if(!v||v.name!==x.ref.name){reason?.('MISSING_OR_HIDDEN');return false}
    if(x.version!==v.version)changed.push({ref:x.ref,version:v.version});
   }
   if(changed.length){drift?.(changed);return false}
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
 const archived=f.external.get(f.groups[0].files[1].ref.id);archived.version='5';archived.text+='tampered';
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
 const traffic={readBytes:0,writeBytes:0,gets:0,puts:0};
 const storage={readLocal:r=>{traffic.gets++;traffic.readBytes+=Buffer.byteLength(files.get(r.id));return files.get(r.id)},ensureLocal(r,text){
  traffic.puts++;traffic.writeBytes+=Buffer.byteLength(text);
  const ref={...r,id:r.sha.slice(0,32)};files.set(ref.id,text);return {ref,text,verified:true};
 }};
 const run=(write=true,extra={})=>f.x._c46RetainedHandoff734_(cfg,conf,route,()=>storage).run(f.e,{...io,...extra},write);
 return {f,g,files,run,storage,traffic};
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

function previousSet(f,groups,previousSetRef=null){
 const proofIndex=f.x._confirmedEvidenceProofIndex734_(cfg,null,groups);
 const payload={schema:'portfolio-evidence-set-v1',epoch:cfg.epoch,readOnly:true,continuation:{proofIndex,previousSetRef}};
 const sha=f.h(payload),id=sha.slice(0,24),name='portfolio-evidence-set-'+cfg.epoch+'-'+sha+'.json';
 f.external.set(id,{name,text:f.c({sha,payload})});return {name,id,sha};
}
test('commission history 2 current + 36 historical pins, bounded resume, no history sweep on warm review',()=>{
 const {run,f,g}=handoff({width:10,negative:true,limit:344});
 const prior=previousSet(f,f.groups),current=previousSet(f,f.groups.slice(0,2),prior);
 f.e.checkpointRef=current;
 for(let i=0;i<5;i++){const r=run();assert.ok(r.metrics.historySets<=4&&r.metrics.historyGroups<=8)}
 const staged=f.stats(),r=run(false);
 console.log({staged,final:f.stats(),metrics:r.metrics});
 assert.equal(r.counts.archiveMatched,38);assert.equal(r.metrics.historySets,0);assert.equal(r.metrics.rawReads+r.metrics.receiptReads,0);
 for(let i=0;i<5;i++)run(true,{page:i});
 const rev=g.route.read().revision;assert.equal(run().status,'UNCHANGED');assert.equal(g.route.read().revision,rev);
 Object.assign(f.external.get(f.groups[10].files[0].ref.id),{version:'999',text:'{}'});
 assert.equal(run(false).counts.waiting,1);
});
test('commission history bounded four-link resume, damaged and absent predecessor cannot certify coverage',()=>{
 const {run,f}=handoff({n:2,width:2});
 let p=previousSet(f,[f.groups[1]]);
 for(let i=0;i<5;i++)p=previousSet(f,[f.groups[0]],p);
 f.e.checkpointRef=p;
 assert.equal(run().metrics.historySets,4);assert.equal(run().counts.archiveMatched,2);
 const changed=previousSet(f,[f.groups[0]],p);f.e.checkpointRef=changed;
 assert.equal(run().metrics.historySets,0);
 f.e.checkpointRef=previousSet(f,[],p);
 f.external.get(p.id).text='{}';assert.throws(()=>run(),/HISTORY/);
 f.external.delete(p.id);assert.throws(()=>run(),/HISTORY/);
 f.e.checkpointRef=previousSet(f,[f.groups[0]]);assert.equal(run().counts.waiting,1);
});
test('commission native C15 CLEAN mismatch, absent route, inactive seed, actual CAS retry and expiry',()=>{
 const f=retainedFixture({n:1,width:1}),g=fixture(),{x,db,key,c}=g;
 for(const n of ['confirmed-c-process734-c15','confirmed-c15-source-frontier734'])vm.runInContext(load(n),x);
 const now=Date.now(),until=now+300000,legacy={...cfg,triggers:{runConfirmedC15Dispatcher734:{uid:'d'},runConfirmedPortableBackup2230:{uid:'b'}}};
 const config={...cfg,epoch:'candidate_734_test',idBinding:{schema:'C46_FIXED_ID_V2',seedSha:f.h([])},verifierSha:f.io.verifierSha};
 const root='confirmed_install_'+cfg.epoch+'_',input='confirmed_input_v1_'+cfg.epoch+'_';
 const put=(k,v)=>db.set(root+k,c(v)),ref=n=>({sha:hash(n)}),head={input:{seq:16}},plan={targetSha:hash('target'),target:g.triggers};
 const a={ref:ref('approval'),workRef:ref('work'),registryRef:ref('registry'),active:ref('plan'),activation:ref('activation'),consumerSha:hash('consumer'),expiresAt:until};
 const proposal={schema:'C46_INACTIVE_GRANT_PROPOSAL_V1',scope:'C46_INACTIVE_RETAINED_ONLY',projectId:legacy.projectId,legacyEpoch:legacy.epoch,
  approvalSha:a.ref.sha,workSha:a.workRef.sha,registrySha:a.registryRef.sha,headSha:f.h(head),consumerSha:a.consumerSha,roles,config,inventory:[],until,replaces:null};
 const grant={...proposal,proposalSha:f.h(proposal),ownerApproved:true,approvalReceipt:'issue734-comment-123',approvedAt:now-5};
 db.set('confirmed_install_config_v1',c(legacy));db.set(input+'head',c(head));
 put('renew_uid_734',{uid:'c'});put('control_ref',ref('control'));put('c15_owner_approval_ref',a.ref);put('c15_work_ref',a.workRef);put('c15_registry_ref',a.registryRef);
 put('market_source_plan_ref',a.active);put('rolling_domestic_activation_'+a.active.sha,a.activation);
 put('renew_receipt_734',{outcome:'RENEWED',triggerVerified:true,mode:'CONFIRMED',operatingSchedules:2,controlSha:hash('control'),sourceGeneration:16,expiresAt:until});
 put('c15_projection_v1',{headSha:f.h(head),registryDigest:f.h(legacy.triggers),targetSha:plan.targetSha,consumerSha:a.consumerSha,sourceGeneration:16,sourceSha:hash('source'),changeVersion:1,expiresAt:until});
 const owner={evidenceRegistryVersion:'COMMON_REFERENCE_CALENDAR_V1',withVerifiedReadFence:fn=>fn(),readBackupEvidenceCapture:()=>({...f.e,roots:[],controlChanged:()=>false}),readBackupPolicy:()=>({folderId:cfg.externalFolderId}),openExternalBackup:()=>f.io.backup};
 x._confirmedInstalledOwnerGasEnv734_=()=>({hash,now:Date.now});x._makeConfirmedInstalledOwnerPorts_=()=>({ownerIo:owner});
 x._confirmedC15OwnerState734_=()=>({approval:a,plan,controlSha:hash('control'),controlUntil:until});
 x._readJointCashRecord734_=()=>grant;
 const io=x._confirmedC15GasPorts734_(legacy,plan,{hash}),pointerSha=x._makeConfirmedC15Adapter734_(legacy,plan,io).pointers(io.batch(root+'c15_due_v1'));
 const body={state:'CLEAN',generation:1,version:1,pointerSha,expiresAt:until,view:{auditAt:until}};
 Object.assign(x.Utilities,{DigestAlgorithm:{SHA_256:1},Charset:{UTF_8:1},computeDigest:(_,t)=>Array.from(Buffer.from(hash(t),"hex"))});
 const run=x._c46Commission734_;
 assert.equal(run().status,'C15_RECONCILE_REQUIRED');
 put('c15_due_v1',{body,sha:f.h(body)});assert.equal(run().status,'COMMISSION_GRANT_REQUIRED');
 put('c15_change_epoch',1);
 assert.equal(run().preparationEligible,false);assert.equal(run().dueStatus,'POINTER_MISMATCH');
 put('c46_release_ref',ref('grant'));assert.equal(run().status,'INACTIVE_ROUTE_NOT_PROVISIONED');
 assert.equal(run().preparationEligible,true);
 const originalDue=db.get(root+'c15_due_v1');
 g.state.busy=true;assert.throws(()=>run('SEED'),/ROUTE_ACK/);assert.equal(db.has(key),false);
 g.state.busy=false;assert.equal(run('SEED').status,'INACTIVE_READY');
 const writes=g.state.writes;assert.equal(run('SEED').status,'INACTIVE_READY');assert.equal(g.state.writes,writes);
 x._c46LocalPinMetadata734_=f.io.metadata;assert.equal(run('VERIFY').counts.archiveMatched,1);
 const env={hash,now:Date.now,get:k=>db.get(k)},route=x._c46NativeRouteStore734_(config,roles);
 const gate=action=>{assert.ok(route.pin({until}));return x._c46FenceTransition734_(action,env,legacy,{ownerIo:owner},config,route,route.read())};
 for(const action of ['DRAIN','ACTIVATE'])assert.equal(gate(action),false);
 assert.equal(db.get(root+'c15_due_v1'),originalDue);
 const docs=new Map();let seq=0;
 x.Utilities.newBlob=t=>({getBytes:()=>Buffer.from(t),getDataAsString:()=>Buffer.from(t).toString()});
 x.ScriptApp.getOAuthToken=()=> 'isolated';
 x.Drive={Files:{list:q=>({files:[...docs.values()].map(x=>x.meta).filter(m=>q.q.includes(m.name))}),
  get:id=>docs.get(id).meta,generateIds:({count})=>({ids:Array.from({length:count},()=>hash(String(++seq)).slice(0,24))}),
  create:({id,name},blob)=>{assert.ok(!docs.has(id));const meta={id,name,spaces:['appDataFolder'],trashed:false};
   docs.set(id,{meta,text:blob.getDataAsString()});return meta}}};
 x.UrlFetchApp={fetch:url=>({getResponseCode:()=>200,getContent:()=>Array.from(Buffer.from(docs.get(url.split('/').pop().split('?')[0]).text))})};
 assert.equal(run('ADVANCE').status,'CHECKPOINTED');assert.equal(run('ADVANCE').status,'UNCHANGED');
 assert.equal(docs.size,2);assert.equal(db.get(root+'c15_due_v1'),originalDue);
 const staged=db.get(key);db.delete(root+'c15_change_epoch');
 assert.equal(run().dueStatus,'CURRENT');assert.equal(gate('DRAIN'),true);
 const setDue=b=>put('c15_due_v1',{body:b,sha:f.h(b)});
 for(const [fields,status] of [[{expiresAt:now-1},'DUE_EXPIRED'],[{view:{auditAt:now-1}},'AUDIT_DUE']]){
  setDue({...body,...fields});assert.equal(run('VERIFY').dueStatus,status);assert.equal(gate('DRAIN'),false);
 }
 setDue({...body,state:'DIRTY'});assert.equal(run('ADVANCE').preparationEligible,false);
 put('c15_due_v1',{body,sha:hash('tamper')});assert.equal(run('SEED').status,'C15_RECONCILE_REQUIRED');
 setDue(body);const open=owner.openExternalBackup;
 owner.openExternalBackup=p=>{db.set(input+'pending','{}');return open(p)};
 assert.throws(()=>run('ADVANCE'),/PIN_DRIFT|CHANGED|STALE|AUTHORITY/);
 db.delete(input+'pending');owner.openExternalBackup=open;
 assert.equal(db.get(key),staged);assert.equal(docs.size,2);
 db.set(key,c({...route.read(),claims:{DISPATCH:{id:hash('active'),startedAt:now}}}));
 assert.throws(()=>run('ADVANCE'),/ROUTE/);db.set(key,staged);
 assert.equal(run('VERIFY').activationAuthorized,false);
 grant.until=now-1;assert.throws(()=>run('ADVANCE'),/GRANT/);assert.equal(x._c46NativeRouteStore734_(config,roles).read().mode,'LEGACY');
});

test('private owner grant proposal to immutable issue + seed, exact replay and fail closed',()=>{
 const f=retainedFixture({n:1,width:1}),g=fixture(),{x,db,key,c,state}=g;
 for(const n of ['confirmed-c-process734-c15','confirmed-c15-source-frontier734'])vm.runInContext(load(n),x);
 for(const name of ['_readJointCashRecord734_','_issueJointCashRecord734_']){
  const text=load('confirmed-source-publication'),start=text.indexOf('function '+name+'(');
  vm.runInContext(text.slice(start,text.indexOf('\n}',start)+2),x);
 }
 const now=Date.now(),until=now+300000,legacy={...cfg,cloudAppId:'cloud',packageSha:hash('pkg'),
  triggers:{runConfirmedC15Dispatcher734:{uid:'d'},runConfirmedPortableBackup2230:{uid:'b'}}};
 const config={...cfg,epoch:'candidate_734_grant',idBinding:{schema:'C46_FIXED_ID_V2',seedSha:f.h([])},verifierSha:f.io.verifierSha};
 const root='confirmed_install_'+legacy.epoch+'_',input='confirmed_input_v1_'+legacy.epoch+'_',pinKey=root+'c46_release_ref',dueKey=root+'c15_due_v1';
 const put=(k,v)=>db.set(root+k,c(v)),ref=n=>({sha:hash(n)}),head={input:{seq:16}},plan={targetSha:hash('target'),target:g.triggers};
 const a={ref:ref('approval'),workRef:ref('work'),registryRef:ref('registry'),active:ref('plan'),activation:ref('activation'),consumerSha:hash('consumer'),expiresAt:until};
 db.set('confirmed_install_config_v1',c(legacy));db.set(input+'head',c(head));
 put('renew_uid_734',{uid:'c'});put('control_ref',ref('control'));put('c15_owner_approval_ref',a.ref);put('c15_work_ref',a.workRef);put('c15_registry_ref',a.registryRef);
 put('market_source_plan_ref',a.active);put('rolling_domestic_activation_'+a.active.sha,a.activation);
 put('renew_receipt_734',{outcome:'RENEWED',triggerVerified:true,mode:'CONFIRMED',operatingSchedules:2,controlSha:hash('control'),sourceGeneration:16,expiresAt:until});
 put('c15_projection_v1',{headSha:f.h(head),registryDigest:f.h(legacy.triggers),targetSha:plan.targetSha,consumerSha:a.consumerSha,sourceGeneration:16,sourceSha:hash('source'),changeVersion:1,expiresAt:until});
 const owner={evidenceRegistryVersion:'COMMON_REFERENCE_CALENDAR_V1',withVerifiedReadFence:fn=>fn(),readBackupPolicy:()=>({folderId:cfg.externalFolderId}),openExternalBackup:()=>({})};
 const docs=new Map();let creates=0,hidden=false,ownerEmail='owner@example.invalid',duringCreate=null;
 x.Session={getActiveUser:()=>({getEmail:()=>ownerEmail}),getEffectiveUser:()=>({getEmail:()=> 'owner@example.invalid'})};
 Object.assign(x.Utilities,{DigestAlgorithm:{SHA_256:1},Charset:{UTF_8:1},computeDigest:(_,t)=>Array.from(Buffer.from(hash(t),'hex')),
  newBlob:t=>({getBytes:()=>Buffer.from(t),getDataAsString:()=>Buffer.from(t).toString()})});
 x.Drive={Files:{list(q){
   if(q.q.includes('name contains'))return {files:hidden&&q.spaces==='appDataFolder'?[{name:'portfolio-c4-'+config.epoch+'-test.json',id:'hidden_namespace_id',spaces:['appDataFolder'],trashed:false}]:[]};
   return {files:[...docs.values()].map(d=>d.meta).filter(m=>q.q.includes(m.name))};
  },create({name,parents},blob){assert.deepEqual(Array.from(parents),['appDataFolder']);assert.match(name,/c46-release-734/);
   const meta={id:hash(name).slice(0,24),name,spaces:['appDataFolder']};assert.ok(!docs.has(meta.id));
   docs.set(meta.id,{meta,text:blob.getDataAsString()});creates++;duringCreate?.();return meta;
  }}};
 x._confirmedInstalledOwnerGasEnv734_=()=>({hash,now:Date.now,readAppData:r=>({name:docs.get(r.id).meta.name,text:docs.get(r.id).text})});
 x._makeConfirmedInstalledOwnerPorts_=()=>({ownerIo:owner});x._confirmedC15OwnerState734_=()=>({approval:a,plan,controlSha:hash('control'),controlUntil:until});
 const io=x._confirmedC15GasPorts734_(legacy,plan,{hash}),pointerSha=x._makeConfirmedC15Adapter734_(legacy,plan,io).pointers(io.batch(dueKey));
 const body={state:'CLEAN',generation:1,version:1,pointerSha,expiresAt:until,view:{auditAt:until}};
 put('c15_due_v1',{body,sha:f.h(body)});put('c15_change_epoch',1);
 const originalDue=db.get(dueKey),originalHead=db.get(input+'head'),base={config,inventory:[],until,replaces:null};
 const run=(action,request)=>x._c46Commission734_(action,request);
 ownerEmail='other@example.invalid';assert.throws(()=>run('PROPOSE_GRANT',base),/OWNER_EDITOR/);
 ownerEmail='owner@example.invalid';hidden=true;assert.throws(()=>run('PROPOSE_GRANT',base),/NAMESPACE_INVENTORY/);hidden=false;
 const proposal=run('PROPOSE_GRANT',base);assert.equal(proposal.status,'GRANT_REVIEW_REQUIRED');assert.equal(proposal.dueStatus,'POINTER_MISMATCH');
 assert.equal(proposal.activationAuthorized,false);assert.equal(creates,0);assert.equal(db.has(pinKey),false);
 const approval={approvalReceipt:'issue734-comment-123456',approvedAt:now-1,proposalSha:proposal.proposalSha};
 const reviewed={...base,approval};
 assert.throws(()=>run('ISSUE_SEED',{...reviewed,approval:{...approval,proposalSha:hash('forged')}}),/REVIEW/);
 assert.throws(()=>run('ISSUE_SEED',{...reviewed,approval:{...approval,approvalReceipt:'forged'}}),/REVIEW/);
 assert.throws(()=>run('ISSUE_SEED',{...reviewed,config:{...config,epoch:'alternate_734_grant'}}),/REVIEW/);
 assert.throws(()=>run('ISSUE_SEED',{...reviewed,until:until+1}),/CONFIG/);
 db.set(input+'pending','{}');assert.throws(()=>run('ISSUE_SEED',reviewed),/LIVE/);db.delete(input+'pending');
 state.busy=true;assert.throws(()=>run('ISSUE_SEED',reviewed),/BUSY/);state.busy=false;
 assert.equal(creates,0);assert.equal(db.has(pinKey),false);assert.equal(db.has(key),false);
 // Create may succeed just as a claim/pending state changes: no pin or route.
 duringCreate=()=>db.set(input+'pending','{}');assert.throws(()=>run('ISSUE_SEED',reviewed),/DRIFT/);
 assert.equal(creates,1);assert.equal(db.has(pinKey),false);assert.equal(db.has(key),false);
 db.delete(input+'pending');duringCreate=null;
 // Pointer lost ACK is read back. A subsequent partial seed remains resumable.
 state.loss=true;assert.throws(()=>run('ISSUE_SEED',reviewed),/ACK/);state.loss=false;
 assert.equal(creates,1);assert.equal(db.has(pinKey),true);assert.equal(db.has(key),false);
 const result=run('ISSUE_SEED',reviewed);assert.equal(result.status,'INACTIVE_READY');assert.equal(result.activationAuthorized,false);
 assert.equal(creates,1);assert.equal(db.has(pinKey),true);assert.equal(JSON.parse(db.get(key)).mode,'LEGACY');
 assert.equal(db.get(dueKey),originalDue);assert.equal(db.get(input+'head'),originalHead);
 const writes=state.writes;assert.equal(run('ISSUE_SEED',reviewed).status,'INACTIVE_READY');
 assert.equal(state.writes,writes);assert.equal(creates,1);
 assert.throws(()=>run('ISSUE_SEED',{...reviewed,approval:{...approval,approvalReceipt:'issue734-comment-987654'}}),/RETRY/);
 assert.throws(()=>run('ACTIVATE',reviewed),/SCOPE/);
 const former=JSON.parse(db.get(pinKey)),replacement={...base,replaces:former.sha};
 const next=run('PROPOSE_GRANT',replacement);assert.notEqual(next.proposalSha,proposal.proposalSha);
 const reviewedNext={...replacement,approval:{approvalReceipt:'issue734-comment-123457',approvedAt:now,proposalSha:next.proposalSha}};
 assert.throws(()=>run('ISSUE_SEED',{...reviewedNext,approval:{...reviewedNext.approval,approvedAt:now-1}}),/REVIEW/);
 assert.equal(run('ISSUE_SEED',reviewedNext).status,'INACTIVE_READY');assert.equal(creates,2);
 assert.equal(JSON.parse(db.get(key)).retainedPermit.releaseSha,JSON.parse(db.get(pinKey)).sha);
 assert.deepEqual(JSON.parse(db.get(key)).claims,{});
 assert.equal(run('ISSUE_SEED',reviewedNext).status,'INACTIVE_READY');assert.equal(creates,2);
 assert.equal(db.get(dueKey),originalDue);assert.equal(db.get(input+'head'),originalHead);
 assert.equal(JSON.parse(db.get(key)).mode,'LEGACY');
});

test('unified registry 38 pins 36 predecessor sets visits each once, survives rollover and late append',()=>{
 const {run,f,traffic}=handoff({width:10,negative:true,limit:344});
 let prior=null;
 for(const group of f.groups.slice(2).reverse())prior=previousSet(f,[group],prior);
 const root=previousSet(f,f.groups.slice(0,2),prior);f.e.checkpointRef=root;
 const read=f.io.backup.read,visited=new Set();let bytes=0;
 f.io.backup.read=(r,...args)=>{
  const v=read(r,...args);bytes+=Buffer.byteLength(v.text);
  if(r.id!==root.id&&r.name.includes('evidence-set-')){assert.ok(!visited.has(r.id));visited.add(r.id)}
  return v;
 };
 const t=performance.now();
 for(let i=0;i<9;i++)assert.equal(run().metrics.historySets,4);
 assert.equal(visited.size,36);
 const result=run(false);
 assert.equal(result.metrics.historySets,0);assert.equal(result.counts.archiveMatched,38);
 console.log({traffic,sets:visited.size,bytes,stats:f.stats(),ms:performance.now()-t});
 f.e.checkpointRef=previousSet(f,[f.groups[1]],root);
 const after=run(false);assert.equal(after.metrics.historySets,0);assert.equal(after.counts.archiveMatched,38);
});
test('unified registry exact drift repairs one object and one manifest, sealed reuse and tamper hold',()=>{
 const f=retainedFixture({n:3,width:3}),w=f.groups[0],media=w.files.slice(0,2).map(q=>f.external.get(q.ref.id));
 media.forEach(q=>q.version='9');
 const a=f.audit();assert.equal(a.metrics.physical.reboundFiles,2);assert.equal(a.metrics.physical.manifestRebound,1);assert.equal(a.counts.waiting,0);
 const warm={prior:a.audit,priorSha:f.h(a.audit)},b=f.audit(warm);
 assert.equal(b.metrics.physical.reboundFiles,0);assert.equal(b.metrics.externalReads,1);
 media[0].text='{}';media[0].version='10';
 assert.equal(f.audit(warm).counts.waiting,1);
 assert.throws(()=>f.audit({backup:{...f.io.backup,verifyEvidenceVersions:(xs,cb)=>{cb([{ref:{...xs[0].ref,id:'wrong'},version:'4'}]);return false}}}),/DRIFT_ID/);
});
test('unified registry five unverified metadata groups never retried as drift or acknowledged',()=>{
 const f=retainedFixture({n:5,width:72});
 let calls=0;
 const errors=['INCOMPLETE','MISSING_OR_HIDDEN','DUPLICATE','IDENTITY_OR_SCOPE','C46_ACCESS_DENIED'];
 const r=f.audit({maxRaw:0,backup:{...f.io.backup,verifyEvidenceVersions:(xs,cb,why)=>{
  const k=errors[calls++];if(k==='C46_ACCESS_DENIED')throw Error(k);why(k);return false;
 }}});
 assert.equal(calls,5);assert.equal(r.metrics.physical.metadataRejected,5);
 assert.equal(r.metrics.externalReads,1);assert.equal(r.counts.waiting,5);
 assert.deepEqual(Object.keys(r.metrics.physical.issues),errors);
});

test('unified registry 74 version objects repair in bounded segments without false completion',()=>{
 const {run,f}=handoff({n:1,width:72});
 for(const q of f.groups[0].files)f.external.get(q.ref.id).version='12';
 let repaired=0;
 for(let i=0;i<10;i++){
  const r=run();assert.ok(r.metrics.physical.reboundFiles<=8);
  repaired+=r.metrics.physical.reboundFiles;assert.equal(r.counts.waiting,i<9?1:0);
 }
 assert.equal(repaired,74);const warm=run(false);
 assert.equal(warm.metrics.externalReads,1);assert.equal(warm.metrics.physical.reboundFiles,0);
});

test('required legacy roots traverse real immutable approval/receipt/RAW edges and never expand to all pending receipts',()=>{
 const {x,c}=fixture(),files=new Map(),pins=[],reads=[];
 function put(kind,body){const text=c({...cfg,kind,...body}),sha=hash(text),ref={id:sha.slice(0,24),sha,name:'portfolio-owner-'+cfg.epoch+'-'+kind+'-'+sha+'.json'};files.set(ref.id,{name:ref.name,text});return ref}
 const bytes=Buffer.from('source original'),rawSha=hash(bytes),raw=put('market-raw',{base64:bytes.toString('base64'),meta:{rawSha}});
 for(let i=0;i<38;i++){
  const job={kind:'NAV',index:i},jobSha=hash(c(job)),outcome='RETAINED';
  const ref=put('market-source-result',{scope:'SOURCE_COLLECTION_ONLY',job,jobSha,result:{retained:[{ref:c(raw),rawSha}]},outcome,confirmed:false,sourceEvidenceVerified:false});
  pins.push({ref,jobSha})
 }
 const replay=put('market-source-replay',{jobSha:pins[0].jobSha,receiptSha:pins[0].ref.sha});
 const extract=put('market-date-extract',{replayRef:replay}),review=put('publication-review',{policyApproval:{extractRefs:[extract]}}),publication=put('publication',{sourceReviewRef:review});
 const capture={roots:[publication,publication],pendingMarketReceipts:[...pins,pins[0]],hash,hashBase64:b=>hash(Buffer.from(b,'base64')),resolveMarketReceipt:(j,s)=>pins.find(p=>p.jobSha===j&&p.ref.sha===s)?.ref,read:r=>{reads.push(r.sha);return files.get(r.id)}};
 const graph=x._c46RequiredDependencyPlan734_(cfg,capture);
 assert.equal(graph.rows.length,38);assert.equal(graph.rows.filter(r=>r.required).length,1);
 assert.equal(graph.requiredCount,6);assert.equal(reads.length,6);assert.equal(new Set(reads).size,6);
 assert.equal(graph.activationAuthorized,false);
 const report={readOnly:true,dependencySha:hash('independent proof fixture'),rows:pins.map((p,i)=>({...p,type:'RETAINED',localStatus:i===37?'WAIT':'RETAINED',status:i===0||i===1?'VERIFIED':'WAIT',archiveProofSha:i===0||i===1?hash('proof'+i):null,raw:[[raw,rawSha]]}))};
 const out=x._c46ClassifyDependencyPlan734_(cfg,graph,report,hash);
 assert.deepEqual(JSON.parse(JSON.stringify(out.counts)),{requiredVerified:1,requiredWaiting:0,archived:1,retainedOriginal:35,originalWaiting:1});
 assert.equal(out.activationAuthorized,false);
 const finalReport={...report,rows:report.rows.map((r,i)=>({...r,localStatus:'RETAINED',status:i===37?'WAIT':'VERIFIED',archiveProofSha:i===37?null:hash('backed'+i)}))};
 const v=x._c46ClassifyDependencyPlan734_(cfg,graph,finalReport,hash);
 const entries=v.rows.map((r,i)=>({key:hash(c([r.jobSha,r.ref])),parents:[],jobSha:r.jobSha,receiptRef:r.ref,...(r.status==='RETAINED_ORIGINAL'?{status:'WAIT',date:'2027-01-04',rawJobSha:hash('native queue fixture'),retentionProofSha:hash('retained fixture')}:{status:'VERIFIED',receiptProofSha:r.archiveProofSha})})).sort((a,b)=>a.key.localeCompare(b.key));
 const requiredKey=entries.find(e=>e.receiptRef.sha===pins[0].ref.sha).key,alternate=entries.find(e=>e.receiptRef.sha===pins[1].ref.sha).key;
 const wait=entries.find(e=>e.status==='WAIT');
 const summary=roots=>({schema:'C46_LINEAGE_COVERAGE_V2',total:entries.length,verified:37,waiting:1,inventorySha:hash(c(entries.map(e=>e.key).sort())),requiredRootsSha:hash(c(roots)),requiredKeysSha:hash(c(roots)),requiredCount:roots.length,coverageSha:hash(c(entries)),retainedPendingSha:hash(c([[wait.key,wait.jobSha,wait.receiptRef.sha,wait.rawJobSha,wait.date,wait.retentionProofSha]])),retainedRawJobsSha:hash(c([[wait.date,wait.rawJobSha]])),retainedRawJobsCount:1});
 const cap={evidence:{pendingMarketReceipts:pins},retainedReport:finalReport,dependencyClassification:v};
 assert.equal(x._verifyC46CommonCoverage734_({hash},cap,summary([requiredKey]),{entries,requiredRoots:[requiredKey]}).rawJobsCount,1);
 assert.throws(()=>x._verifyC46CommonCoverage734_({hash},cap,summary([alternate]),{entries,requiredRoots:[alternate]}),/NATIVE_REQUIRED_RECEIPT/);
 assert.throws(()=>x._verifyC46CommonCoverage734_({hash},{...cap,dependencyClassification:{...v,classificationSha:hash('tampered')}},summary([requiredKey]),{entries,requiredRoots:[requiredKey]}),/NATIVE_DEPENDENCY/);
 assert.throws(()=>x._c46ClassifyDependencyPlan734_(cfg,graph,{...report,rows:report.rows.slice(1)},hash),/INVENTORY/);
 const legacyRetention={anchorSha:hash('bounded archive'),pin:{inventorySha:hash(c(pins.map(p=>c([p.jobSha,p.ref])).sort()))}};
 const le=entries.map(e=>e!==wait?e:{key:e.key,parents:[],jobSha:e.jobSha,receiptRef:e.receiptRef,lane:'LEGACY',status:'WAIT',retentionProofSha:legacyRetention.anchorSha});
 const ls={...summary([requiredKey]),coverageSha:hash(c(le)),retainedPendingSha:hash(c([[wait.key,wait.jobSha,wait.receiptRef,'LEGACY',legacyRetention.anchorSha]])),retainedRawJobsSha:hash(c([])),retainedRawJobsCount:0};
 assert.equal(x._verifyC46CommonCoverage734_({hash},{...cap,legacyRetention},ls,{entries:le,requiredRoots:[requiredKey]}).rawJobsCount,0);
 assert.throws(()=>x._verifyC46CommonCoverage734_({hash},cap,ls,{entries:le,requiredRoots:[requiredKey]}),/RETAINED_RECEIPT/);
 const changed={...report,rows:report.rows.map((r,i)=>i===0?{...r,status:'WAIT',archiveProofSha:null}:r)};
 assert.equal(x._c46ClassifyDependencyPlan734_(cfg,graph,changed,hash).counts.requiredWaiting,1);
 const missing=x._c46RequiredDependencyPlan734_(cfg,{...capture,resolveMarketReceipt:()=>null});
 assert.deepEqual([...missing.missingRequired],[pins[0].ref.sha]);
 assert.throws(()=>x._c46RequiredDependencyPlan734_(cfg,{...capture,pendingMarketReceipts:[...pins,{...pins[0],ref:{...pins[0].ref,id:'different-id-1234567'}}]}),/COLLISION/);
});

test('prior review 38 immutable pins across releases, no write or inherited grant',()=>{
 const {f,g,storage,traffic,run}=handoff({width:10,negative:true,limit:344});
 for(let i=0;i<7;i++)run();
 const {x,c,route}=g,verifierSha=f.io.verifierSha,idBinding={schema:'C46_FIXED_ID_V2',seedSha:hash('seed')};
 const next={...cfg,candidateSha:hash('new release'),verifierSha,idBinding};
 const pin={fromSha:cfg.candidateSha,toSha:next.candidateSha,indexRef:route.read().retainedRef,verifierSha,idBinding};
 const read=(p=pin)=>x._c46PriorEvidence734_(cfg,next,route,()=>storage,p);
 const io={...f.io,stable:()=>!g.state.busy},before={...traffic},t=performance.now();
 const report=read().run(f.e,io);
 console.log({warmMs:performance.now()-t,gets:traffic.gets-before.gets,bytes:traffic.readBytes-before.readBytes,raw:report.metrics.rawReads,receipt:report.metrics.receiptReads});
 assert.equal(report.rows.length,38);assert.equal(report.metrics.rawReads+report.metrics.receiptReads,0);
 assert.equal(traffic.puts,before.puts);
 assert.throws(()=>read().run(f.e,io,true),/PRIOR_SCOPE/);
 for(const k of ['fromSha','toSha','indexRef','verifierSha','idBinding'])assert.throws(()=>read({...pin,[k]:hash('other')}).run(f.e,io),/PRIOR_SCOPE/);
 g.state.busy=true;assert.throws(()=>read().run(f.e,io),/PRIOR_SCOPE/);
});
test('prior review authenticated private owner evidence refuses expiry, pointer substitution and execution phases',()=>{
 const {x,c}=fixture();
 vm.runInContext(load('confirmed-source-publication'),x);
 const legacy={...cfg,cloudAppId:'isolated',packageSha:hash('package')};
 const h=v=>hash(c(v)),head={input:{seq:16}},a={ref:{sha:hash('approval')},workRef:{sha:hash('work')},expiresAt:200};
 const basis={view:{raw:'clean',sourceSha:hash('source'),head},a,until:150,clean:s=>s==='clean'};
 const db=new Map(),save=v=>{
  const text=c({...v,kind:'c46-review-734',...legacy}),sha=hash(text),id=sha.slice(0,24),name='portfolio-owner-'+cfg.epoch+'-c46-review-734-'+sha+'.json';
  db.set(id,{text,name});return {id,name,sha};
 };
 const node={name:'HISTORY',subject:hash('h'),key:hash('key')},evidence={name:node.name,subject:node.subject,dependencySha:h([]),proofSha:hash('proof')};
 const sections={HISTORY:save({scope:'C46_SECTION_ONLY',nodeKey:node.key,configSha:h(cfg),evidence})};
 const ref=save({scope:'C46_READ_EVIDENCE_ONLY',configSha:h(cfg),headSha:h(head),sourceSha:basis.view.sourceSha,approvalSha:a.ref.sha,workSha:a.workRef.sha,sections,from:1,until:120});
 let pin=c(ref),now=5;
 const env={get:()=>pin,readAppData:r=>db.get(r.id),hash,now:()=>now};
 const r={...cfg,purpose:'C46_COMMON_TRANSITION_READ_ONLY',phase:'REVIEW'};
 const owner=x._c46ReviewOwner734_(env,legacy,cfg,basis);
 assert.equal(owner.verifyReadPermit(r),true);
 assert.equal(owner.verifySection(owner.readSection(r,{},node,[]),r,{},node,[]),true);
 assert.throws(()=>owner.readSection(r,{},node,['wrong']),/SECTION_SCOPE/);
 for(const phase of ['CUTOVER','PREPARE'])assert.equal(owner.verifyReadPermit({...r,phase}),false);
 now=120;assert.equal(owner.verifyReadPermit(r),false);
 now=10;pin='null';assert.equal(owner.verifyReadPermit(r),false);
 pin=c(ref);db.get(ref.id).text+=' ';assert.throws(()=>x._c46ReviewOwner734_(env,legacy,cfg,basis),/DIGEST/);
});

test('prior review bounded archive queue separates missing originals from required 12/29 and 12/30 pins',()=>{
 const {x,e,c,h,files,pins,audit,meta,raw}=retainedFixture({width:1,negative:true,omit:37});
 const indexRef={id:'legacy-immutable-index',kind:'migrationManifest',sha:hash('index')};
 function put(kind,body){
  const text=c({...cfg,kind,...body}),sha=hash(text),ref={id:sha.slice(0,24),sha,name:'portfolio-owner-'+cfg.epoch+'-'+kind+'-'+sha+'.json'};
  files.set(ref.id,{text,name:ref.name});return ref;
 }
 const roots=['2026-12-29','2026-12-30'].map((date,i)=>{
  const p=pins[i+1],replayRef=put('market-source-replay',{jobSha:p.jobSha,receiptSha:p.ref.sha});
  const extract=put('market-date-extract',{date,replayRef});
  return put('publication',{date,sourceReviewRef:put('publication-review',{policyApproval:{extractRefs:[extract]}})});
 });
 const plan=x._c46RequiredDependencyPlan734_(cfg,{...e,roots,resolveMarketReceipt:(j,s)=>pins.find(p=>p.jobSha===j&&p.ref.sha===s)?.ref});
 const run=report=>x._c46RetentionPage734_(plan,report,cfg,hash,indexRef);
 const stamp=meta.get(raw[0].id);meta.delete(raw[0].id);
 const first=audit({maxRaw:0}),held=run(first);
 assert.equal(held.requiredReady,false);
 meta.set(raw[0].id,stamp);
 const final=audit({maxRaw:128,prior:first.audit,priorSha:h(first.audit)}),ready=run(final);
 assert.equal(ready.requiredReady,true);assert.equal(ready.classification.rows.length,38);
 assert.equal(ready.queue.length,1);assert.equal(ready.queue[0][0],pins[37].jobSha);
 assert.equal(ready.activationAuthorized,false);
 assert.equal(run(final).anchorSha,ready.anchorSha);
 assert.throws(()=>run({...final,rows:[...final.rows,final.rows[0]]}),/DUPLICATE/);
 assert.throws(()=>run({...final,rows:final.rows.slice(1)}),/INVENTORY/);
});

function legacyArchiveFixture(linked=false){
 const {x,c}=fixture(),h=v=>hash(c(v));
 for(const n of ['confirmed-financial-calculator','confirmed-c4-raw-pack734','confirmed-c45-unified-process734'])vm.runInContext(load(n),x);
 const target={...cfg,scope:'C45_ISOLATED734',epoch:'candidate_retention734',idBinding:{schema:'C46_FIXED_ID_V2'},verifierSha:h('verifier')};
 const pin={fromSha:h('old'),checkpointRef:{sha:h('checkpoint')}},local=new Map(),external=new Map(),old=new Map();
 const scope=h(['C46_RETAINED_V1',cfg.projectId,cfg.epoch,target.epoch,pin.fromSha,target.verifierSha,target.idBinding]);
 const save=(kind,body)=>{
  const text=c({...cfg,kind,...body}),sha=hash(text),ref={sha,id:sha.slice(0,24),name:'portfolio-owner-'+cfg.epoch+'-'+kind+'-'+sha+'.json'};
  local.set(ref.id,{text,name:ref.name});return ref;
 };
 const page=(label,body)=>{
  const text=c({kind:'migrationManifest',epoch:target.epoch,scope,label,body}),sha=hash(text);
  local.set(sha,text);return {kind:'migrationManifest',id:sha,sha};
 };
 const rows=[];
 for(let i=0;i<38;i++){
  const raw=[],job={kind:'NAV',date:i%2?'2026-12-29':'2026-12-30',i},base64=Buffer.from('fx'+i).toString('base64');
  const type=i<15?'STANDALONE':i===15?'RESULT_ONLY':'RETAINED';
  for(let j=0;j<(i>15?(i<36?21:20):0);j++){
   const bytes=Buffer.from(i+'-'+j),sha=hash(bytes);
   raw.push([save('market-raw',{base64:bytes.toString('base64'),meta:{rawSha:sha}}),sha]);
  }
  const outcome=raw.length?'RETAINED':'PROVIDER_UNAVAILABLE';
  let linkedReceipt;
  if(linked&&i===0){
   const policyRef=save('dividend-monthly-policy',{scope:'SEIBRO_MONTHLY_READ_ONLY',ownerReviewed:true,sourceEvidenceVerified:true,readOnly:true,registeredMasterSha:h('master')});
   const executionBindingRef=save('dividend-monthly-execution',{scope:'SEIBRO_MONTHLY_SOURCE_ONLY',ownerReviewed:true,sourceRetentionApproved:true,legacyEtfExcluded:true,legacyEtfExclusionEvidenceSha:h('exclude'),policyRef});
   const previousHistoryRef=save('dividend-history',{rows:[]}),rawSha=hash(Buffer.from(base64,'base64')),rowsSha=h([]);
   const key={code:'fixture',isin:'mock'},dates={from:'2026-12-30',to:'2027-01-04'};
   linkedReceipt=save('dividend-monthly-source',{scope:'SEIBRO_MONTHLY_SOURCE_ONLY',executionBindingRef,policyRef,previousHistoryRef,
    dividendProvenanceVersion:1,executionBindingSha:executionBindingRef.sha,policySha:policyRef.sha,source:{manifestSha:h('source')},
    registeredMasterSha:h('master'),status:'UNCHANGED',capturedAt:1,targetCount:1,results:[{...key,...dates,rawSha,candidateRowsSha:rowsSha}],
    sources:[{identity:key,...dates,rawSha,rowsSha,base64,responseBytes:Buffer.from(base64,'base64').length}]});
  }
  const ref=linkedReceipt??(i<15?save('kmb-fx-source',{base64,rawSha:hash(Buffer.from(base64,'base64')),scope:'KMB_MAR_SOURCE_ONLY',provider:'KMB_MAR_2026'}):
   save('market-source-result',{scope:'SOURCE_COLLECTION_ONLY',confirmed:false,sourceEvidenceVerified:false,job,jobSha:h(job),outcome,
   result:raw.length?{retained:raw.map(([r,rawSha])=>({ref:c(r),rawSha}))}:{outcome,reason:'INDEPENDENT_NAV_FALLBACK_UNAVAILABLE'}}));
  rows.push({ref,jobSha:i<15?ref.sha:h(job),type,raw,status:i<3?'VERIFIED':'WAIT'});
 }
 const inventory=rows.map(({jobSha,ref})=>({jobSha,ref})),keys=inventory.map(p=>c([p.jobSha,p.ref])).sort();
 pin.inventorySha=h(keys);
 const groups=Array.from({length:5},(_,i)=>({receipts:inventory.slice(i,i===4?6:i+1),files:Array.from({length:17},(_,j)=>({ref:{id:i+'-'+j,name:'e'+i+'-'+j},version:'1'}))}));
 const slots=[];
 for(let i=0;i<38;i+=8){
  const part=keys.slice(i,i+8),key=h(part),receipts=part.map(k=>rows.find(r=>c([r.jobSha,r.ref])===k));
  slots.push({key,pending:true,ref:page(key,{projectId:cfg.projectId,epoch:cfg.epoch,verifierSha:target.verifierSha,checkpoint:pin.checkpointRef,
   receipts,rebound:i?[]:Array.from({length:8},(_,n)=>n)})});
 }
 pin.indexRef=page('INDEX',{slots,scan:{checkpoint:pin.checkpointRef,inventorySha:pin.inventorySha,current:groups.slice(0,1),refs:[page('GROUPS',groups.slice(1))],next:null}});
 for(const r of rows.slice(0,6))old.set(r.ref.sha,{name:'portfolio-evidence-object-'+cfg.epoch+'-'+r.ref.sha+'.json',version:'1',text:local.get(r.ref.id).text});
 const state={root:{revision:0},now:0,reads:0,writes:0,expiry:200000,checkpoint:pin.checkpointRef};
 const io={hash,hashBase64:b=>hash(Buffer.from(b,'base64')),inventory:()=>inventory,checkpoint:()=>state.checkpoint,readLocal:r=>local.get(r.id),
  now:()=>state.now,canBackup:g=>g==='grant'&&state.now<state.expiry,readRoot:()=>state.root,
  casRoot(a,b){if(state.conflict||a!==state.root)return false;state.root=b;if(state.lost)throw Error('ACK')},
  original:r=>{state.reads++;return local.get(r.id)},oldFind:r=>old.has(r.sha)?{id:r.sha,name:old.get(r.sha).name}:null,oldRead:r=>old.get(r.id),
  ensureExternal(r,t){if(!external.has(r.sha)){external.set(r.sha,t);state.writes++}
   if(state.interrupt){state.interrupt=false;throw Error('UPLOAD_LOST')}
   return {ref:r,text:external.get(r.sha),externalId:r.sha,externalVersion:'1',verified:external.get(r.sha)===t}},
  readExternal:r=>external.get(r.sha)};
 const inventoryView=()=>x._c46LegacyInventory734_(cfg,target,io,pin);
 io.anchorSha=inventoryView().anchorSha;
 const lane=()=>x._c46LegacyBackup734_(cfg,target,io,pin);
 const forbidden=()=>{throw Error('unexpected financial effect')};
 const ports=Object.fromEntries('readGate verifySeed readPointer casPointer ensureLocal verifyPlan verifyQuery queryBatch verifyObservation readAttempt saveAttempt verifyAttempt verifyAbsence routeState noteRoute verifyRouteRecovery dueDates financeFrontier financeWork verifyFinanceWork finishFinance verifyRaw findVerifiedMember verifyMember dailyProjection verifyDailyProjection rawBackup verifyRawBackup saveCaptureIntent recoverCapture'.split(' ').map(n=>[n,forbidden]));
 io.oldBatch=refs=>refs.map(r=>old.has(r.sha)?{id:r.sha,name:old.get(r.sha).name}:null).filter(Boolean);
 const run=()=>{const current=lane();return x._makeC45Unified734_({...ports,...io,bytes:Buffer.byteLength,verifyScope:(g,s)=>s.op==='BACKUP'&&io.canBackup(g),
  legacyDue:()=>!state.root.preservation?.done,backupDates:()=>{if(state.rawFailure)throw Error('raw');return []},preserveLegacy:(g,end)=>current.step(g,end)},target,{apply:forbidden,backupStep:limit=>{state.moneyLimit=limit;return {status:'IDLE'}}})
  .run('grant',{role:'BACKUP'},{hardEnd:190000,claimUntil:190000,leaseUntil:190000,saveReserveMs:15000})};
 return {inventoryView,run,io,state,old,external,local,inventory,lane};
}
test('shared BACKUP legacy 38/460 immutable originals, independent restore, lost upload and CAS ACK',()=>{
 const {inventoryView,run,state,external,local,lane,old}=legacyArchiveFixture(),inv=inventoryView();
 assert.deepEqual([inv.rows.length,inv.rows.reduce((n,r)=>n+r.raw.length,0),inv.mapped,inv.objects],[38,460,6,85]);
 state.interrupt=true;assert.equal(run().preservation.status,'HELD');assert.equal(state.root.revision,0);
 state.lost=true;let calls=0;
 while(!state.root.preservation?.done&&calls++<200){
  const r=run();assert.ok(['RESUME','CHECKPOINTED'].includes(r.preservation.status),JSON.stringify(r));
 }
 assert.equal(state.root.preservation.row,38);
 assert.equal(state.writes,state.root.revision+1);
 const reads=state.reads;assert.equal(run().preservation.status,'IDLE');assert.equal(state.reads,reads);
 local.clear();assert.equal(lane().recover(state.root.preservation).total,498);let ref=state.root.preservation.ref,count=0,existingPage;
 while(ref){const p=lane().restore(ref);count+=p.items.length;if(p.items.some(i=>i.existing))existingPage=ref;ref=p.previous}
 assert.equal(count,498);
 const oldPage=lane().restore(existingPage),existing=oldPage.items.find(i=>i.existing).existing;
 old.get(existing.ref.id).version='2';
 assert.throws(()=>lane().restore(existingPage),/VERSION/);
 console.log({calls,reads,writes:state.writes,restored:count});
 external.set(state.root.preservation.ref.sha,'{}');assert.throws(()=>lane().restore(state.root.preservation.ref),/EXTERNAL/);
});
test('shared BACKUP legacy blocks duplicate, changed pointer, lost lock, expiry and version drift',()=>{
 const {run,state,inventory,inventoryView,lane,old}=legacyArchiveFixture();
 inventory.push(inventory[0]);assert.throws(inventoryView,/DRIFT/);inventory.pop();
 state.checkpoint={sha:hash('moved')};assert.equal(run().preservation.status,'HELD');state.checkpoint=undefined;
 const f=legacyArchiveFixture();f.state.conflict=true;assert.equal(f.run().preservation.status,'HELD');assert.equal(f.state.root.revision,0);
 f.state.expiry=0;assert.equal(f.run().status,'BLOCKED');
 f.state.expiry=200000;f.state.conflict=false;f.state.now=174000;assert.equal(f.run().preservation,null);
});

test('preservation V2 isolates one missing original, crosses year with linked dividend closure, recovers from external only',()=>{
 const f=legacyArchiveFixture(true),{io,inventoryView,run,state,local,lane}=f;
 const first=inventoryView().rows.find(r=>r.raw.length>0).raw[0][0],file=local.get(first.id);
 local.delete(first.id);state.rawFailure=true;
 const start=run();assert.equal(start.raw.status,'HELD');
 for(let i=0;i<8&&!state.root.preservation?.retrying;i++)run();
 assert.equal(state.root.preservation.row,37);assert.equal(state.root.preservation.done,false);
 assert.ok(state.root.preservation.retry);local.set(first.id,file);state.rawFailure=false;
 const resume=run();assert.equal(resume.preservation.status,'CHECKPOINTED',JSON.stringify(resume));
 const root=state.root;assert.ok(Buffer.byteLength(JSON.stringify(root))<=4096);
 assert.equal(run().preservation.status,'IDLE');assert.equal(state.moneyLimit,8);
 assert.equal(state.root,root);local.clear();
 const result=lane().recoverExternal(root.preservation.externalAnchor);assert.equal(result.receipts,38);assert.equal(result.total,498);
 assert.throws(()=>lane().recover({...root.preservation,row:37}),/LOCATOR|INVENTORY/);
 assert.throws(()=>lane().recover({...root.preservation,done:false}),/LOCATOR/);
 assert.throws(()=>lane().recover({...root.preservation,ref:lane().restore(root.preservation.ref).previous}),/LOCATOR|GAP|LINK|INVENTORY/);
});

test('preservation fixed-ID collision, UTF-8 root reserve and restart without stale locator',()=>{
 const f=legacyArchiveFixture(),{x}=fixture();
 assert.equal(x._c46PreservationFits734_(f.state.root,Buffer.byteLength),true);
 assert.equal(x._c46PreservationFits734_({payload:'한'.repeat(1200)},Buffer.byteLength),false);
 const find=f.io.oldBatch;
 f.io.oldBatch=refs=>[0,1].map(n=>({name:'portfolio-evidence-object-'+cfg.epoch+'-'+refs[0].sha+'.json',id:hash('id'+n)}));
 const r=f.run();assert.equal(r.preservation.waiting,8);assert.equal(r.preservation.completed,0);
 f.io.oldBatch=find;
 for(let i=0;i<10&&!f.state.root.preservation.done;i++)f.run();
 assert.equal(f.lane().recoverExternal(f.state.root.preservation.externalAnchor).receipts,38);
 const anchor=f.state.root.preservation.externalAnchor;
 f.external.set(anchor.sha,'{}');assert.throws(()=>f.lane().recoverExternal(anchor),/EXTERNAL/);
});

test('exact hook bundle preserves old economic consumer source during partial attachment and reverses',async()=>{
 const {commissionUnit}=await import('./confirmed-c46-commission734.mjs'),{text,manifest}=commissionUnit(true);
 const {x,db,c,key,initial,triggers}=fixture();
 const original=Object.fromEntries(names.map((n,i)=>[n,'function '+n+'(event){return {outcome:"LEGACY",role:"'+Object.keys(roles)[i]+'"};}']));
 const expected=Object.fromEntries(names.map(n=>[n,hash(original[n])]));
 const consumer="function _rollingPublicationConsumerSha734_(hash){return hash(JSON.stringify([typeof runConfirmedC15Dispatcher734==='function'?runConfirmedC15Dispatcher734:'C15_ENTRY_MISSING'].map(fn=>String(fn))));}";
 const bundle=compileC46TransitionHooks(original,expected,consumer,hash(consumer),manifest.sha256);
 for(const n of names)vm.runInContext(original[n],x);
 vm.runInContext(consumer,x);const old=x._rollingPublicationConsumerSha734_(hash);
 // The compiled runtime may be installed before any callback is changed.
 vm.runInContext(text,x);vm.runInContext(bundle.support+'\n'+bundle.consumer.code,x);
 assert.equal(x._rollingPublicationConsumerSha734_(hash),old);
 const legacy={projectId:cfg.projectId,cloudAppId:'cloud',epoch:'legacy',triggers:{runConfirmedC15Dispatcher734:{uid:'d'},runConfirmedPortableBackup2230:{uid:'b'}}};
 db.set('confirmed_install_config_v1',c(legacy));db.set('confirmed_install_legacy_renew_uid_734',c({uid:'c',epoch:'legacy',projectId:cfg.projectId,cloudAppId:'cloud'}));
 // No passive route: exact LEGACY callback still runs, but cannot create an
 // unbound candidate or leave a successful execution claim behind.
 vm.runInContext(bundle.callbacks[names[0]].code,x);
 assert.equal(x._rollingPublicationConsumerSha734_(hash),old);
 assert.equal(x[names[0]]({triggerUid:'d'}).outcome,'LEGACY');assert.equal(db.has('portfolio_c46_unbound_legacy_claim_DISPATCH'),false);
 assert.throws(()=>x[names[0]]({triggerUid:'wrong'}),/UID/);
 db.set(key,'malformed');assert.throws(()=>x[names[0]]({triggerUid:'d'}));db.delete(key);
 for(const n of names.slice(1))vm.runInContext(bundle.callbacks[n].code,x);
 assert.equal(x._rollingPublicationConsumerSha734_(hash),old);
 assert.deepEqual(reverseC46TransitionHooks({support:bundle.support,consumer:bundle.consumer.code,callbacks:Object.fromEntries(names.map(n=>[n,bundle.callbacks[n].code]))},bundle),{consumer,callbacks:original});
 const current=x._ownerC46Runtime734_();
 // full source verifier tested through generated runtime export below.
 assert.equal(current.verifyHooks({hash,now:()=>Date.now()},roles).manifestSha,hash(c(bundle.manifest)));
 assert.equal(current.hooksQuiescent({maximumLegacyExecutionMs:360000},1000,360999),false);
 assert.equal(current.hooksQuiescent({maximumLegacyExecutionMs:360000},1000,361000),true);
 vm.runInContext('function ownerRefreshSingleWriterClock734(){return 9;}',x);assert.throws(()=>current.verifyHooks({hash},roles),/HOOK_CALLBACK/);
});

test('common historical intake independently reconciles both retained PERSISTED schemas and full archive side linkage',()=>{
 const x=vm.createContext({});
 for(const n of ['confirmed-input-manifest','confirmed-financial-calculator','independent-writer-gate','confirmed-source-publication','confirmed-c46-historical-effects734'])vm.runInContext(load(n),x);
 const c=x._confirmedInputCanonical_,h=v=>hash(c(v)),legacy={epoch:'legacy',projectId:'project',cloudAppId:'app',packageSha:hash('package')};
 const root='confirmed_install_'+legacy.epoch+'_',db=new Map(),files=new Map(),now=Date.parse('2027-01-02T00:00:00Z'),date=['2026-11-10','2026-11-11','2026-11-12','2026-11-13'];
 const src=n=>({ledgerSha:hash('ledger'+n),navSha:hash('nav'+n),manifestSha:hash('source'+n),sourceGeneration:n});
 const rows=date.map((d,i)=>[d,'005930','Stock',1,2,3,4,5,6,i+7,'KRW','a']),journal=[];
 for(let i=0;i<rows.length;i++){
  const source=src(i+2),beforeDigest=hash(JSON.stringify(rows.slice(0,i))),afterDigest=hash(JSON.stringify(rows.slice(0,i+1))),eventId=x._confirmedInputWorkKey_(legacy.epoch,'DAILY_CLOSE',date[i],source,hash),
   batch=[{date:date[i],rows:[rows[i]]}],generation=i+2;
  journal.push({eventId,source,generation,dates:[date[i]],beforeDigest,afterDigest,outcome:'PERSISTED',batchSha:hash(JSON.stringify(batch)),
   payloadSha:hash(JSON.stringify([legacy.epoch,eventId,generation-1,beforeDigest,source,batch]))});
 }
 const snapshot={generation:5,rows,journal,source:src(5),digest:hash(JSON.stringify(rows))},live={pending:false,snapshotGeneration:5,source:src(5)};
 const put=(kind,body)=>{const text=c({...legacy,kind,...body}),sha=hash(text),ref={id:sha.slice(0,24),sha,name:'portfolio-owner-'+legacy.epoch+'-'+kind+'-'+sha+'.json'};
  files.set(ref.id,{text,name:ref.name});return ref};
 const set=(k,v)=>db.set(root+k,c(v)),env={hash,get:k=>db.get(k)??null,now:()=>now,readAppData:r=>files.get(r.id)};
 const d=date[0],before=src(1),after=src(2),controlSha=h('control'),policySha=h('policy'),rowsSha=h([rows[0]]),impactSha=h([{date:d,rowsSha}]);
 const kinds=['closingPrices','fundUnits','fx','ledger','nav','referenceData'],nonMarket=['ledger','fundUnits','referenceData'],data={},evidence={},refs=[],proofs=[];
 for(const k of kinds){data[k]=[k];evidence[k]={confirmed:true,contentSha:h(data[k])};}
 const close=put('joint-closeout-evidence-734',{scope:'EXACT_INDEPENDENT_CLOSEOUT734',ownerReviewed:true,targetDate:d,expectedSource:before,
  components:Object.fromEntries(nonMarket.map(k=>[k,{sha:evidence[k].contentSha}]))});
 for(const k of kinds){const status=nonMarket.includes(k)?'UNCHANGED_VERIFIED':'CHANGED_VERIFIED',proofSha=nonMarket.includes(k)?close.sha:h(k);
  const ref=put('joint-input-evidence-734',{ownerReviewed:true,component:k,targetDate:d,coverageThrough:d,controlSha,expectedSource:before,
   independentEvidenceSha:proofSha,status,data:data[k],evidence:evidence[k],evidenceRefs:nonMarket.includes(k)?[close]:[]});
  refs.push({kind:k,ref});proofs.push({kind:k,status,receiptSha:ref.sha,proofSha});
 }
 const reviewSha=h({date:d,source:before,controlSha,next:after,proofs,impactSha});
 const ready=put('operating-readiness-review',{scope:'EXACT_SOURCE_DATE_REGULAR_ROUTE_LEASE_REBIND',sourceEvidenceVerified:true,date:d,source:after,rowsSha});
 const reviewRef=put('publication-review',{ownerReviewed:true,sourceEvidenceVerified:true,expectedSource:before,data,evidence,
  jointMarketReview734:{scope:'EXACT_JOINT_MARKET_DAY734',date:d,controlSha,refs,reviewSha,impactSha},
  targets:[{route:'DEVICE',date:d,source:after,confirmed:true,reviewSha}],operatingReadinessRef:ready});
 set('joint_market734_'+d,{state:'PERSISTED',targetDate:d,controlSha,policySha,followupPlanSha:h('followup'),expectedSource:before,
  source:after,reviewRef,closeoutRefSha:close.sha,impactDates:[d]});
 const d2=date[1],impacts=[{date:d2,rowsSha:h([rows[1]])}],pRef=put('joint-cash-policy-734',{ownerApproved:true}),
  evidenceRef=put('joint-cash-evidence-734',{date:d2,policyRef:pRef,controlSha,source:src(2),nextSource:src(3)});
 const approval={sourceKind:'JOINT_CASH',date:d2,policyRef:pRef,jointEvidenceRef:evidenceRef,controlSha,impactSha:h(impacts),expectedSource:src(2),nextSource:src(3)};
 const ref2=put('publication-review',{sourceEvidenceVerified:true,expectedSource:src(2),policyApproval:approval,
  targets:[{route:'DEVICE',date:d2,source:src(3),confirmed:true,reviewSha:evidenceRef.sha}]});
 const intent={date:d2,policySha:pRef.sha,evidenceSha:evidenceRef.sha,controlSha,reviewRef:ref2,reviewSha:ref2.sha,
  expectedSource:src(2),nextSource:src(3),impacts};
 set('joint_market734_'+d2,{state:'PERSISTED',intent,claimedAt:now-10000,persistedAt:now-8000,publicationSha:h('original publication')});
 // The existing full policy verifier is an independent already-tested
 // boundary. The common intake must require it, never infer approval.
 let verifyCalls=0;x._verifyJointCashRecord734_=(e,cfg,v,active)=>{verifyCalls++;return active===false&&c(v.policyApproval)===c(approval)&&
  x._readJointCashRecord734_(e,cfg,pRef,'joint-cash-policy-734').ownerApproved===true};
 const d3=date[2],link=put('archive-day-734',{scope:'ARCHIVE_REPLAY_ONLY',ownerReviewed:true,date:d3,expectedSource:src(3),controlSha});
 const p={date:d3,base:src(3),source:src(4),controlSha,archiveSha:link.sha,rowsSha:h([rows[2]]),
  head:{generation:journal[2].generation-1,digest:journal[2].beforeDigest}};
 const archiveRef={sha:h('archive bytes')},restoreRef=put('archive-day-restore-734',{scope:'EXACT_ARCHIVE_DAY_734',ownerReviewed:true,
  action:'restore',date:d3,proof:p,restored:p,readbackVerified:true,archiveRef});
 const consentRef=put('archive-day-consent-734',{scope:'ARCHIVE_EXACT_RECOVERY_CONSENT_734',ownerReviewed:true,date:d3,
  proof:p,linkRef:link,restoreRef,backupSha:archiveRef.sha,approvalReceipt:'exact approval',reviewedAt:now-10000,expiresAt:now-1000});
 set('archive_day_'+d3,link);set('archive_day_'+d3+'_restore',restoreRef);set('archive_day_'+d3+'_consent',consentRef);
 for(const action of ['publish','save'])set('archive_day_'+d3+'_'+action,put('archive-day-'+action+'-734',{scope:'EXACT_ARCHIVE_DAY_734',ownerReviewed:true,
  action,date:d3,proof:p,archiveSha:archiveRef.sha,consentRef,reviewedAt:now-9000,notBefore:now-8000,expiresAt:now-2000}));
 let baselineReads=0;
 const open=(s=snapshot,base=()=>{baselineReads++;return snapshot})=>x._c46HistoricalEffects734_(env,legacy,s,live,Object.fromEntries(db),base);
 const prior=c([...db]),intake=open();assert.equal(intake.effects.length,3);
 assert.ok(intake.result(d).proof&&intake.result(d2).proof&&intake.result(d3).proof);assert.equal(verifyCalls,1);
 assert.ok(intake.result(date[3]).proof);assert.equal(baselineReads,1);intake.stable();assert.equal(c([...db]),prior);
 assert.throws(()=>open(snapshot,()=>null).result(date[3]),/DETACHED_RESULT/);
 const changed=JSON.parse(c(snapshot));changed.rows[0][3]++;changed.digest=hash(JSON.stringify(changed.rows));
 assert.throws(()=>open(changed),/ROW_JOURNAL/);
 const oldReview=files.get(ref2.id);files.set(ref2.id,{...oldReview,text:oldReview.text+' '});assert.throws(open,/EVIDENCE_DIGEST/);files.set(ref2.id,oldReview);
 const old=db.get(root+'joint_market734_'+d2);set('joint_market734_'+d2,{state:'STARTED',intent});assert.throws(open,/FINANCE_UNCERTAIN/);db.set(root+'joint_market734_'+d2,old);
 const saveKey=root+'archive_day_'+d3+'_save',saved=db.get(saveKey);db.delete(saveKey);assert.throws(open,/ARCHIVE_MEMBER/);db.set(saveKey,saved);
});
