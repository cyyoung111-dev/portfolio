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
 pins.push(pins[0]);assert.throws(read,/DUPLICATE/);pins.pop();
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
