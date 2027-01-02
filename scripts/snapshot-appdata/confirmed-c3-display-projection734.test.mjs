import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
const hash=s=>createHash('sha256').update(s).digest('hex');
const clone=x=>JSON.parse(JSON.stringify(x));
const canonical=x=>JSON.stringify(x,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const load=n=>fs.readFileSync(new URL(n,import.meta.url),'utf8');
const context=vm.createContext({_confirmedInputCanonical_:canonical});
for(const file of ['confirmed-c3-display-projection734.gs.txt','existing-app-display-owner734.gs.txt','existing-app-display-standalone734.gs.txt'])vm.runInContext(load('./'+file),context);
const d='2026-12-28',n='2026-12-29',now=Date.parse(n+'T10:00:00+09:00');
function fixture(){
 let head=null,basis={basisSha:hash('source-basis'),baseGeneration:13,now},fault=null;
 const objects=new Map(),receipts=new Map(),calls={reads:0,creates:0,cas:0,verify:0,financial:0,raw:0,provider:0};
 const io={hash,readHead:()=>head&&clone(head),readObject:r=>{calls.reads++;return objects.has(r)?clone(objects.get(r)):null},
  putObject:(r,v)=>{calls.creates++;if(objects.has(r))assert.deepEqual(objects.get(r),clone(v));else objects.set(r,clone(v));if(fault==='lost-object-ack')throw Error('lost')},
  verifyProducer:(k,r)=>{calls.verify++;const v=receipts.get(r);return v?.kind===k?clone(v.proof):null},
  compareAndSetHead:(old,next,k,receipt,pin)=>{calls.cas++;const v=receipts.get(receipt);if(!v||v.kind!==k||v.proof.producerSha!==pin.producerSha||canonical(head)!==canonical(old)||fault==='cas-denied')return false;head=clone(next);if(fault==='lost-cas-ack')throw Error('lost');return true},
  currentObservationBasis:()=>basis&&clone(basis)};
 const pub=context._makeC3DisplayProjection734_(io,{epoch:'synthetic'}),readOnly=context._makeC3DisplayProjection734_({hash,readHead:io.readHead,readObject:io.readObject,currentObservationBasis:io.currentObservationBasis},{epoch:'synthetic'});
 function issue(kind,value,version,date=d){const r=kind+'-'+version;receipts.set(r,{kind,proof:{producerSha:hash(r),version,date,value:clone(value)}});return r}
 function financial(generation=13,date=d){
  const cp=['synthetic',generation,hash('rows'+generation),generation,hash('manifest'+generation)];
  return context._operatingDisplayEnvelope734_({latest:{date,count:1,cost:10,value:12,pnl:2},checkpoint:cp,lastCommitInputMatchesCurrent:true,positions:[[date,'000001','Fixture',1,10,10,12,12,2,20,'NH_CLOSE','private ignored']],history:[{date,count:1,cost:10,value:12,pnl:2}]},
   {scope:'STORED_DATE_RECONCILED_ACCOUNT_READ_ONLY',date,checkpoint:cp,unverifiedCodes:[],verifiedCodes:['000001'],accountRows:[{code:'000001',account:'Fixture',name:'Fixture',qty:1,cost:10,price:12,value:12,pnl:2}]},
   [[date,'buy','Fixture','Fixture','000001',1,10,'ETF','',0,0,'','','private-trade-id']],[]);
 }
 const observation=()=>({date:n,basisSha:hash('source-basis'),baseGeneration:13,validUntil:now+60000,overlay:{scope:'VERIFIED_DOMESTIC_CLOSE_ONLY734',date:n,count:1,prices:[{code:'000001',price:14,currency:'KRW'}],financialWrites:0}});
 return {io,pub,readOnly,calls,objects,receipts,issue,financial,observation,head:()=>head,basis:v=>basis=v,fault:v=>fault=v};
}
test('existing verified display envelope becomes independent v1 read-only view; no RAW or financial port',()=>{
 const f=fixture();f.pub.publish('financial',f.issue('financial',f.financial(),13));
 f.pub.publish('observation',f.issue('observation',f.observation(),1,n));
 f.pub.publish('dividend',f.issue('dividend',{rows:[{code:'000001',amount:1}],status:'VERIFIED'},1));
 const v=f.readOnly.legacyChunks(),token='synthetic-token-00001',request={action:['getOperatingProjection734'],accessToken:[token]};
 const out=context._displayApi734_(request,{hash,tokenHash:()=>hash(token),readHeader:()=>v.header,readChunks:()=>v.chunks});
 assert.equal(out.status,'ok');assert.equal(out.projection.date,d);assert.equal(out.projection.closeOverlay,undefined);assert.equal(f.readOnly.read().view.closeOverlay.date,n);
 assert.equal(out.projection.dividends.length,1);assert.equal(out.projection.generation,13);
 assert.doesNotMatch(JSON.stringify(out),/private-trade-id|private ignored|producerSha|basisSha/);
 assert.equal(f.calls.raw+f.calls.financial+f.calls.provider,0);
});
test('12 repeated read-only queries never invoke producer verification, create, CAS or RAW',()=>{
 const f=fixture();f.pub.publish('financial',f.issue('financial',f.financial(),13));
 const before={...f.calls};for(let i=0;i<12;i++)assert.equal(f.readOnly.read().view.date,d);
 assert.equal(f.calls.verify,before.verify);assert.equal(f.calls.creates,before.creates);assert.equal(f.calls.cas,before.cas);assert.equal(f.calls.reads-before.reads,12);
});
test('new NAV/source observation version touches only observation lane and preserves financial data and dividend',()=>{
 const f=fixture();f.pub.publish('financial',f.issue('financial',f.financial(),13));f.pub.publish('dividend',f.issue('dividend',{rows:[],status:'VERIFIED'},1));
 const old=clone(f.head());f.pub.publish('observation',f.issue('observation',f.observation(),1,n));
 assert.deepEqual(f.head().financial,old.financial);assert.deepEqual(f.head().dividend,old.dividend);
 assert.equal(f.readOnly.read().view.generation,13);
});
test('stale or expired observation and financial generation changes cannot promote or retain provisional overlay',()=>{
 const f=fixture();f.pub.publish('financial',f.issue('financial',f.financial(),13));f.pub.publish('observation',f.issue('observation',f.observation(),1,n));
 assert.ok(f.readOnly.read().view.closeOverlay);f.basis(null);assert.equal(f.readOnly.read().view.closeOverlay,undefined);
 f.basis({basisSha:hash('source-basis'),baseGeneration:13,now:now+60000});assert.equal(f.readOnly.read().view.closeOverlay,undefined);
 f.basis({basisSha:hash('different'),baseGeneration:13,now});assert.equal(f.readOnly.read().view.closeOverlay,undefined);
 f.basis({basisSha:hash('source-basis'),baseGeneration:13,now});
 f.pub.publish('financial',f.issue('financial',f.financial(14,n),14,n));assert.equal(f.readOnly.read().view.closeOverlay,undefined);
 assert.equal(f.readOnly.read().view.date,n);
});
test('unknown producer, regression, same version collision, raw-bearing content rejected before effect',()=>{
 const f=fixture();assert.throws(()=>f.pub.publish('financial','unverified'),/PRODUCER/);assert.equal(f.calls.creates,0);
 f.pub.publish('financial',f.issue('financial',f.financial(),13));const before=f.calls.creates;
 assert.throws(()=>f.pub.publish('financial',f.issue('financial',f.financial(12),12)),/REGRESSION/);
 const collide=f.financial();collide.trades=[];assert.throws(()=>f.pub.publish('financial',f.issue('financial',collide,13)),/VERSION_COLLISION/);
 const raw={...f.observation(),overlay:{...f.observation().overlay,rawRef:{sha:hash('raw')}}};assert.throws(()=>f.pub.publish('observation',f.issue('observation',raw,1,n)),/OVERLAY/);
 assert.equal(f.calls.creates,before);
});
test('projection-only response loss reconciles exact object and pointer; stale/denied CAS leaves old snapshot',()=>{
 const f=fixture();f.fault('lost-object-ack');let receipt=f.issue('financial',f.financial(),13);assert.equal(f.pub.publish('financial',receipt).outcome,'PUBLISHED_READBACK');
 f.fault('lost-cas-ack');receipt=f.issue('financial',f.financial(14,n),14,n);assert.equal(f.pub.publish('financial',receipt).outcome,'PUBLISHED_READBACK');
 const before=f.calls.creates;assert.equal(f.pub.publish('financial',receipt).outcome,'UNCHANGED');assert.equal(f.calls.creates,before);
 f.fault('cas-denied');assert.throws(()=>f.pub.publish('financial',f.issue('financial',f.financial(15,n),15,n)),/CAS_UNCERTAIN/);
 assert.equal(f.readOnly.read().view.generation,14);
});
test('tampered display artifact rejects and fails closed without financial fallback',()=>{
 const f=fixture();f.pub.publish('financial',f.issue('financial',f.financial(),13));const ref=f.head().financial.ref;f.objects.get(ref).value.latest.value=999;
 assert.throws(()=>f.readOnly.read(),/READBACK/);assert.equal(f.calls.raw+f.calls.financial+f.calls.provider,0);
});
test('read-only port cannot publish',()=>{const f=fixture();assert.throws(()=>f.readOnly.publish('financial','x'),/LANE/);assert.equal(f.calls.creates,0)});

test('private GAS store only writes read-model namespace; CAS rejects live producer drift and duplicate lookup',()=>{
 const files=new Map(),properties=new Map();let producerCurrent=true,locked=false,created=0;
 const env={hash,projectId:()=> 'synthetic-project',withUserLock:fn=>fn(),find:name=>[...files.values()].filter(f=>f.name===name),create:(name,text)=>{let f={id:'synthetic-file-'+String(++created).padStart(16,'0'),name,text};files.set(f.id,f);return f},readAppData:ref=>files.get(ref.id)};
 const props={getProperty:k=>properties.get(k)||null,setProperty(k,v){assert.equal(locked,true);assert.match(k,/_c3_read_model_head_v1$/);properties.set(k,v)}};
 const lock=fn=>{assert.equal(locked,false);locked=true;try{return fn()}finally{locked=false}};
 const f=fixture(),value=f.financial(),proof={producerSha:hash('actual producer fixture'),version:13,date:d,value};
 const io=context._makeC3PrivateProjectionStore734_(env,{epoch:'synthetic_epoch_01',projectId:'synthetic-project'},props,lock,()=>proof,()=>{assert.equal(locked,true);return producerCurrent},()=>null);
 const model=context._makeC3DisplayProjection734_(io,{epoch:'synthetic_epoch_01'});assert.equal(model.publish('financial','verified').outcome,'PUBLISHED_READBACK');assert.equal(model.read().view.date,d);
 assert.ok([...files.values()].every(f=>/portfolio-owner-synthetic_epoch_01-c3-display-projection-[a-f0-9]{64}\.json$/.test(f.name)));
 proof.version=14;proof.value=f.financial(14);proof.producerSha=hash('second producer');producerCurrent=false;
 assert.throws(()=>model.publish('financial','stale'),/CAS_UNCERTAIN/);assert.equal(model.read().view.generation,13);
 const ref=JSON.parse([...properties.values()][0]).financial.ref;const target=[...files.values()].find(f=>f.name.endsWith(ref+'.json'));files.set('synthetic-duplicate-0000001',{...target,id:'synthetic-duplicate-0000001'});
 assert.throws(()=>model.read(),/AMBIGUOUS/);
});

test('existing sheet copy atomically publishes composed read model; lost ACK reconciles, unchanged avoids rewrite',()=>{
 const f=fixture();f.pub.publish('financial',f.issue('financial',f.financial(),13));
 const first=f.readOnly.legacyChunks(),head0=['PORTFOLIO734_DISPLAY_ONLY',12,hash('old'),1,'2026-12-27'];let header=head0,chunks=['v1:old'],writes=0,inside=false;
 const io={hash,readHeader:()=>clone(header),readChunks:()=>clone(chunks),stillCurrent:(s,r)=>f.head().sha===s&&f.head().revision===r,
  withPrivateCopyFence:fn=>{inside=true;try{return fn()}finally{inside=false}},
  writeAtomic:(h,c)=>{assert.ok(inside);writes++;header=clone(h);chunks=clone(c);throw Error('lost response')}};
 assert.equal(context._publishC3DisplayCopy734_(f.readOnly,io).outcome,'PUBLISHED_READBACK');assert.deepEqual(header,clone(first.header));
 assert.equal(context._publishC3DisplayCopy734_(f.readOnly,io).outcome,'UNCHANGED');assert.equal(writes,1);
 f.pub.publish('observation',f.issue('observation',f.observation(),1,n));io.stillCurrent=()=>false;
 assert.throws(()=>context._publishC3DisplayCopy734_(f.readOnly,io),/DRIFT/);assert.equal(writes,1);
});

test('source basis changes during composition cannot expose provisional values',()=>{
 const f=fixture();f.pub.publish('financial',f.issue('financial',f.financial(),13));f.pub.publish('observation',f.issue('observation',f.observation(),1,n));
 let reads=0;const read=context._makeC3DisplayProjection734_({hash,readHead:f.io.readHead,readObject:f.io.readObject,currentObservationBasis:()=>({basisSha:hash(++reads===1?'source-basis':'changed'),baseGeneration:13,now})},{epoch:'synthetic'});
 assert.equal(read.read().view.closeOverlay,undefined);assert.equal(reads,2);
});
test('actual candidate existing sheet port targets only configured private Display sheet',()=>{
 const f=fixture();f.pub.publish('financial',f.issue('financial',f.financial(),13));
 const id='synthetic-private-file-123456',header0=['PORTFOLIO734_DISPLAY_ONLY',12,hash('old'),'1','2026-12-27'];let header=header0,chunks=['v1:old'],writes=0;
 const g=vm.createContext({_confirmedInputCanonical_:canonical,Drive:{Files:{get:(target)=>{assert.equal(target,id);return {id,mimeType:'application/vnd.google-apps.spreadsheet',ownedByMe:true,trashed:false,permissions:[{type:'user',role:'owner'}]}}}},
  Sheets:{Spreadsheets:{Values:{get:(target,range)=>{assert.equal(target,id);return {values:range==='Display!A1:E1'?[header]:chunks.map(x=>[x])}}},get:target=>{assert.equal(target,id);return {sheets:[{properties:{sheetId:7,title:'Display'}}]}},batchUpdate:(req,target)=>{assert.equal(target,id);const u=req.requests[0].updateCells;assert.equal(u.range.sheetId,7);writes++;const rows=u.rows.map(row=>row.values.map(c=>c.userEnteredValue.stringValue??c.userEnteredValue.numberValue));header=rows[0];chunks=rows.slice(1).map(r=>r[0])}}}});
 vm.runInContext(load('./confirmed-c3-display-projection734.gs.txt'),g);
 const io=g._makeC3ExistingDisplayCopyPort734_({getProperty:k=>k==='issue734_display_copy_id_v1'?id:null},{readHead:()=>f.head()},{hash},fn=>fn());
 assert.equal(g._publishC3DisplayCopy734_(f.readOnly,io).outcome,'PUBLISHED_READBACK');assert.equal(writes,1);
 assert.equal(g._publishC3DisplayCopy734_(f.readOnly,io).outcome,'UNCHANGED');assert.equal(writes,1);
 g.Drive.Files.get=()=>({id,mimeType:'application/vnd.google-apps.spreadsheet',ownedByMe:true,permissions:[{type:'anyone',role:'reader'}]});
 assert.throws(()=>g._publishC3DisplayCopy734_(f.readOnly,io),/ACL/);assert.equal(writes,1);
});

test('frozen v1 sheet cannot retain expired or invalidated provisional values',()=>{
 const f=fixture();f.pub.publish('financial',f.issue('financial',f.financial(),13));f.pub.publish('observation',f.issue('observation',f.observation(),1,n));
 assert.equal(f.readOnly.read().view.closeOverlay.date,n);
 const frozen=f.readOnly.legacyChunks(),token='synthetic-token-00001',request={action:['getOperatingProjection734'],accessToken:[token]};
 const api=()=>context._displayApi734_(request,{hash,tokenHash:()=>hash(token),readHeader:()=>frozen.header,readChunks:()=>frozen.chunks});
 for(const change of [{basisSha:hash('source-basis'),baseGeneration:13,now:now+60000},{basisSha:hash('new-source'),baseGeneration:13,now}]){
  f.basis(change);assert.equal(f.readOnly.read().view.closeOverlay,undefined);
  const v=api();assert.equal(v.status,'ok');assert.equal(v.projection.date,d);assert.equal(v.projection.closeOverlay,undefined);assert.equal(v.projection.history.length,1);
 }
 assert.equal(f.calls.raw+f.calls.financial+f.calls.provider,0);
});

test('candidate financial projection matches actual UI accounting validator; invalid values rejected before head or object write',()=>{
 const f=fixture(),valid=f.financial();
 const w=vm.createContext({getDateStr:()=> '2026-12-31'});vm.runInContext(load('../../src/web/features/settings/operating_display734.js'),w);
 f.pub.publish('financial',f.issue('financial',valid,13));assert.equal(w._validateOperatingDisplay734(f.readOnly.read().view).latest.value,12);
 const before=f.calls.creates,old=clone(f.head());
 for(const bad of [{...f.financial(14),latest:{...f.financial(14).latest,value:999}},{...f.financial(14),accountRows:[{account:'Fixture',code:'000001'}]},{...f.financial(14),history:[]}]){
  assert.throws(()=>f.pub.publish('financial',f.issue('financial',bad,14)),/C3_DISPLAY_/);
  assert.deepEqual(f.head(),old);assert.equal(f.calls.creates,before);
 }
});
