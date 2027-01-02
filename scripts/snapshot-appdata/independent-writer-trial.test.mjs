import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';

const gate=readFileSync(new URL('./independent-writer-gate.gs.txt',import.meta.url),'utf8');
const trial=readFileSync(new URL('./independent-writer-trial.gs.txt',import.meta.url),'utf8');
const sha=s=>createHash('sha256').update(s).digest('hex'),clone=x=>JSON.parse(JSON.stringify(x));
const epoch='fixture-epoch',credential='new-fixture-key-'.repeat(4),oldCredential='old-fixture-key-'.repeat(4);
const date='2026-12-09';
const row=n=>[date,'SYNTHETIC','TRIAL',1,10,10,n,n,n-10,0,'TRIAL',''];
const make=vm.runInNewContext(gate+'\n_makeIndependentSnapshotWriter_');
function fixture(){
 let source={ledgerSha:sha('ledger'),navSha:sha('nav')},reads=0,writes=0,locked=false,driftOnRead=false,dropAck=false;
 let state={schema:1,epoch,generation:1,digest:sha(JSON.stringify([row(11)])),source:clone(source),rows:[row(11)],journal:[]};
 const io={hash:sha,lock(fn){assert.equal(locked,false);locked=true;try{return fn();}finally{locked=false;}},
  readSource(){assert.equal(locked,true);if(driftOnRead){reads++;if(reads===2)source={...source,navSha:sha('changed')};}return clone(source);},
  readState(){assert.equal(locked,true);return clone(state);},
  publish(before,next,input){assert.equal(locked,true);assert.deepEqual(clone(before),state);assert.deepEqual(clone(input),source);
   state=clone(next);writes++;if(dropAck){dropAck=false;throw Error('ACK_LOST');}}
 };
 const cfg={epoch,credentialSha:sha(credential),legacyCredentialSha:sha(oldCredential)};
 const g=make(io,cfg);
 const read=()=>g.dispatch({action:'read',credential,epoch});
 const request=(head,eventId,n)=>({action:'save',credential,epoch,eventId,expectedGeneration:head.generation,expectedDigest:head.digest,
  source:clone(head.source),batch:[{date,rows:[row(n)],confirmed:true}]});
 return {g,io,cfg,read,request,writes:()=>writes,state:()=>clone(state),changeSource:()=>{source={...source,navSha:sha('changed')};},
  drift:()=>{driftOnRead=true;reads=0;},loseAck:()=>{dropAck=true;}};
}
test('independent credential denial and epoch mismatch happen before storage or lock access',()=>{
 const f=fixture();
 const noAccess={...f.io,lock(){assert.fail('unauthorized store access');}};
 const g=make(noAccess,f.cfg);
 assert.throws(()=>g.dispatch({action:'read',credential:oldCredential,epoch}),/AUTH_DENIED/);
 assert.throws(()=>g.dispatch({action:'save',credential:'',epoch}),/AUTH_DENIED/);
 assert.throws(()=>g.dispatch({action:'save',credential,epoch:'legacy'}),/EPOCH_MISMATCH/);
 assert.throws(()=>make(f.io,{...f.cfg,legacyCredentialSha:f.cfg.credentialSha}),/CREDENTIAL_SEPARATION/);
 assert.equal(f.writes(),0);
});
test('exact retries and historical retries preserve generation and immutable journal after lost response',()=>{
 const f=fixture(),start=f.read(),first=f.request(start,'first',12);
 const r1=clone(f.g.dispatch(first)),second=f.request(f.read(),'second',13);
 f.loseAck();assert.throws(()=>f.g.dispatch(second),/ACK_LOST/);
 const r2=clone(f.g.dispatch(second));
 assert.equal(f.writes(),2);assert.equal(r2.generation,3);
 assert.deepEqual(clone(f.g.dispatch(first)),r1);
 assert.equal(f.writes(),2);
 assert.throws(()=>f.g.dispatch({...first,expectedGeneration:3,expectedDigest:f.read().digest}),/EVENT_REUSED/);
 assert.throws(()=>f.g.dispatch({...first,eventId:'stale'}),/STALE_HEAD/);
 const unchanged=clone(f.g.dispatch(f.request(f.read(),'no-change',13)));
 assert.equal(unchanged.outcome,'UNCHANGED');assert.equal(unchanged.generation,4);
 assert.equal(f.state().journal.length,3);
 assert.equal(f.state().journal[1].beforeDigest,r1.afterDigest);
 assert.equal(f.state().journal[2].afterDigest,r2.afterDigest);
});
test('source mismatch, in-lock source drift, malformed rows and unconfirmed empty batch prevent publication',()=>{
 const f=fixture(),request=f.request(f.read(),'write',12);
 f.changeSource();assert.throws(()=>f.g.dispatch(request),/SOURCE_CHANGED/);
 const fresh=f.request(f.read(),'fresh',12);f.drift();
 // Use a second fixture because drift changes the source from its original value.
 const f2=fixture(),r=f2.request(f2.read(),'drift',12);f2.drift();
 assert.throws(()=>f2.g.dispatch(r),/SOURCE_CHANGED/);
 assert.throws(()=>f.g.dispatch({...fresh,batch:[{date,rows:[row(12),row(13)],confirmed:true}]}),/DUPLICATE_ROW/);
 assert.throws(()=>f.g.dispatch({...fresh,batch:[{date,rows:[],confirmed:true}]}),/BATCH/);
 assert.equal(f.writes(),0);assert.equal(f2.writes(),0);
});
function gasFixture({wrongProject=false,cleanupFailure=false}={}){
 const project='synthetic_private_project_123456789',files=new Map(),properties=new Map(),calls=[],logs=[];
 let counter=0,locked=false;
 const context={
  ScriptApp:{getScriptId:()=>wrongProject?'other-private-project':project,getOAuthToken:()=> 'fixture-bearer-never-log'},
  Utilities:{DigestAlgorithm:{SHA_256:'sha'},Charset:{UTF_8:'utf8'},getUuid:randomUUID,
   computeDigest:(_algo,s)=>Array.from(Buffer.from(sha(s),'hex'))},
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>properties.get(k)??null,setProperty:(k,v)=>properties.set(k,v),deleteProperty:k=>properties.delete(k)})},
  LockService:{getScriptLock:()=>({tryLock(){assert.equal(locked,false);locked=true;return true;},releaseLock(){assert.equal(locked,true);locked=false;}})},
  UrlFetchApp:{fetch(url,opt){
   const u=new URL(url);assert.equal(u.origin,'https://www.googleapis.com');
   assert.equal(opt.headers.Authorization,'Bearer fixture-bearer-never-log');assert.equal(opt.followRedirects,false);
   const method=opt.method;calls.push(method);
   let code=200,body='';
   if(method==='post'){
    assert.equal(locked,true);assert.equal(u.pathname,'/upload/drive/v3/files');
    const pieces=opt.payload.split('\r\n'),meta=JSON.parse(pieces[3]),raw=pieces[7];
    assert.deepEqual(meta.parents,['appDataFolder']);assert.match(meta.name,/^portfolio-independent-writer-trial-/);
    assert.equal(JSON.parse(raw).rows[0][1],'SYNTHETIC');
    const id='synthetic_appdata_id_'+(++counter);
    files.set(id,raw);body=JSON.stringify({id,name:meta.name,spaces:['appDataFolder']});
   }else{
    const id=u.pathname.split('/').at(-1);assert.ok(files.has(id),'only trial IDs accessed');
    if(method==='get')body=files.get(id);
    else if(method==='delete'){if(cleanupFailure)code=403;else{files.delete(id);code=204;}}
    else assert.fail('unexpected method');
   }
   return {getResponseCode:()=>code,getContentText:()=>body};
  }},
  console:{log:x=>logs.push(x)}
 };
 const run=()=>vm.runInNewContext(gate+'\n'+trial.replace('@PRIVATE_TEST_SCRIPT_ID@',project)+'\nrunIndependentSnapshotWriterTrial1210()',context);
 return {run,calls,logs,files,properties};
}
test('owner trial runs the actual GAS source end to end with synthetic provider and cleans only created objects',()=>{
 const f=gasFixture(),result=clone(f.run());
 assert.equal(result.status,'INDEPENDENT_SYNTHETIC_WRITER_TRIAL_PASS');
 assert.equal(result.committedEvents,3);assert.equal(result.finalGeneration,4);
 assert.equal(result.syntheticObjectsCreated,4);assert.equal(result.syntheticObjectsRemoved,4);
 assert.equal(result.externalHttpProxyVerified,false);assert.equal(result.productionCutoverAuthorized,false);
 assert.equal(f.files.size,0);assert.equal(f.properties.size,0);
 assert.equal(f.calls.filter(x=>x==='post').length,4);
 assert.equal(f.calls.filter(x=>x==='delete').length,4);
 assert.ok(!f.logs.join('').includes('fixture-bearer-never-log'));
});
test('wrong project fails before API use; incomplete cleanup does not claim success',()=>{
 const f=gasFixture({wrongProject:true});assert.throws(f.run,/WRONG_PROJECT/);assert.equal(f.calls.length,0);
 const g=gasFixture({cleanupFailure:true});assert.throws(g.run,/CLEANUP_UNVERIFIED/);assert.equal(g.logs.length,0);
});

test('snapshot row validation checks canonical dates once per distinct day, without weakening row or duplicate checks',()=>{
 let parses=0;
 class CountDate extends Date{static parse(v){parses++;return Date.parse(v);}}
 const verify=vm.runInNewContext(gate+'\n_verifyIndependentSnapshotRows_', {Date:CountDate});
 const rows=Array.from({length:1000},(_,i)=>new Date(Date.UTC(2023,0,i+1)).toISOString().slice(0,10))
  .flatMap(d=>Array.from({length:39},(_,i)=>[d,'CODE'+i,'TEST',1,10,10,11,11,1,10,'TEST','']));
 const before=sha(JSON.stringify(rows));
 assert.equal(verify(rows),rows);assert.equal(parses,1000);
 assert.equal(sha(JSON.stringify(rows)),before);
 assert.equal(verify(rows.slice(0,39)).length,39);assert.equal(parses,1001,'no cross-call cache');
 const bad=(idx,value)=>{const a=rows[0].slice();a[idx]=value;return a;};
 for(const [idx,value] of [[0,'2026-02-30'],[0,'2026-1-01'],[0,null],[1,null],[2,42],[3,NaN],[4,Infinity],[5,'10'],[6,null],[7,undefined],[8,{}],[9,-Infinity],[10,1],[11,null]]){
  assert.throws(()=>verify([rows[0],bad(idx,value)]),/INDEPENDENT_WRITER_ROWS/);
 }
 assert.throws(()=>verify([rows[0],bad(1,' code0 ')]),/DUPLICATE_ROW/);
 assert.throws(()=>verify([rows[0],rows[0].slice(0,11)]),/ROWS/);
 assert.throws(()=>verify([bad(0,'2026-02-30')]),/ROWS/);
 assert.equal(verify([]).length,0);
});
