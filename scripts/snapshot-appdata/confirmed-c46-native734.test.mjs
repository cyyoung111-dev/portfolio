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
