import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const load=n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8');
const sha=s=>createHash('sha256').update(s).digest('hex');
const project='synthetic_http_private_123456789',epoch='http-trial-synthetic-1210';
const credential='independent-fixture-'.repeat(3),legacy='legacy-fixture-'.repeat(4);
const configKey='independent_http_trial_1210_config',stateKey='independent_http_trial_1210_state';
const date='2026-12-09';
const row=n=>[date,'SYNTHETIC','HTTP_TRIAL',1,10,10,n,n,n-10,0,'TRIAL',''];
function fixture({wrongProject=false}={}){
 const cfg={epoch,credentialSha:sha(credential),legacyCredentialSha:sha(legacy)};
 const props=new Map([[configKey,JSON.stringify(cfg)],['unrelated','keep']]);
 let writes=0,stateReads=0,locked=false;
 const ctx=vm.createContext({
  ScriptApp:{getScriptId:()=>wrongProject?'wrong_project':project},
  Utilities:{DigestAlgorithm:{SHA_256:'sha'},Charset:{UTF_8:'utf8'},computeDigest:(_a,s)=>Array.from(Buffer.from(sha(s),'hex'))},
  LockService:{getScriptLock:()=>({tryLock(){assert.equal(locked,false);locked=true;return true;},releaseLock(){assert.equal(locked,true);locked=false;}})},
  PropertiesService:{getScriptProperties:()=>({getProperty(k){if(k===stateKey){assert.equal(locked,true);stateReads++;}return props.get(k)??null;},
    setProperty(k,v){assert.equal(locked,true);if(k===stateKey)writes++;props.set(k,v);},
    deleteProperty(k){assert.equal(locked,true);props.delete(k);}})},
  ContentService:{MimeType:{JSON:'json'},createTextOutput:s=>({setMimeType:()=>s})}
 });
 vm.runInContext(load('independent-writer-gate')+'\n'+load('independent-http-trial').replace('@PRIVATE_TEST_SCRIPT_ID@',project),ctx);
 const call=(name,arg)=>ctx[name](arg);
 const readReq={action:'read',credential,epoch};
 const post=(req,extra={})=>JSON.parse(call('doPost',{postData:{type:'application/json',contents:JSON.stringify(req)},...extra}));
 const read=()=>post(readReq).result;
 const save=(head,id,n)=>({action:'save',credential,epoch,eventId:'http-trial-'+id,expectedGeneration:head.generation,
  expectedDigest:head.digest,source:head.source,batch:[{confirmed:true,date,rows:[row(n)]}]});
 return {call,post,read,save,readReq,props,writes:()=>writes,stateReads:()=>stateReads};
}
test('HTTP route denies old credential, old epoch, legacy form and URL credentials before state access',()=>{
 const f=fixture();f.call('initializeIndependentHttpTrial1210');
 const n=f.stateReads(),head=f.read(),req=f.save(head,'first',12),baseline=f.stateReads();
 assert.ok(baseline>n);
 assert.deepEqual(f.post({...f.readReq,credential:legacy}),{ok:false,error:'INDEPENDENT_WRITER_AUTH_DENIED'});
 assert.equal(f.post({...req,credential:legacy}).error,'INDEPENDENT_WRITER_AUTH_DENIED');
 assert.equal(f.post({...req,epoch:'old'}).error,'INDEPENDENT_WRITER_EPOCH_MISMATCH');
 assert.equal(f.post({...f.readReq,access_token:legacy}).error,'BAD_REQUEST');
 assert.equal(f.post(f.readReq,{queryString:'access_token=x'}).error,'BAD_REQUEST');
 assert.equal(f.post(f.readReq,{parameter:{access_token:'x'}}).error,'BAD_REQUEST');
 assert.equal(f.post(f.readReq,{postData:{type:'application/x-www-form-urlencoded',contents:'x'}}).error,'BAD_REQUEST');
 assert.deepEqual(JSON.parse(f.call('doGet')),{ok:false,error:'POST_REQUIRED'});
 assert.equal(f.stateReads(),baseline);assert.equal(f.writes(),1);
});
test('HTTP JSON dispatch stores once, lost client response and historical replay do not publish again',()=>{
 const f=fixture();f.call('initializeIndependentHttpTrial1210');
 const first=f.save(f.read(),'first',12),r1=f.post(first);
 assert.equal(r1.ok,true);assert.equal(r1.result.generation,2);
 const second=f.save(f.read(),'second',13);
 f.post(second); // client discards acknowledged response and retries exact body
 const saved=f.props.get(stateKey),retry=f.post(second);
 assert.equal(retry.result.generation,3);
 assert.deepEqual(f.post(first),r1);assert.equal(f.props.get(stateKey),saved);assert.equal(f.writes(),3);
 assert.equal(f.post({...first,eventId:'http-trial-stale'}).error,'INDEPENDENT_WRITER_STALE_HEAD');
 assert.equal(f.post({...first,batch:[{confirmed:true,date,rows:[row(14)]}]}).error,'INDEPENDENT_WRITER_EVENT_REUSED');
 assert.equal(f.read().rows[0][6],13);assert.equal(JSON.parse(saved).journal.length,2);
});
test('rejects non-synthetic financial input and stale source without committing; no exception text leaks',()=>{
 const f=fixture();f.call('initializeIndependentHttpTrial1210');
 const req=f.save(f.read(),'first',12),bad=row(12);bad[1]='REAL';
 assert.equal(f.post({...req,batch:[{confirmed:true,date,rows:[bad]}]}).error,'BAD_REQUEST');
 assert.equal(f.post({...req,source:{...req.source,navSha:sha('old')}}).error,'INDEPENDENT_WRITER_SOURCE_CHANGED');
 const invalid=JSON.parse(f.call('doPost',{postData:{type:'application/json',contents:'invalid '+credential}}));
 assert.deepEqual(invalid,{ok:false,error:'BAD_REQUEST'});assert.equal(f.writes(),1);
});
test('project pin, fixture collision and scoped cleanup fail closed',()=>{
 const wrong=fixture({wrongProject:true});assert.throws(()=>wrong.call('initializeIndependentHttpTrial1210'),/WRONG_PROJECT/);
 assert.equal(wrong.post(wrong.readReq).error,'WRONG_PROJECT');assert.equal(wrong.writes(),0);
 const f=fixture();f.call('initializeIndependentHttpTrial1210');
 assert.throws(()=>f.call('initializeIndependentHttpTrial1210'),/FIXTURE_EXISTS/);
 assert.equal(f.call('cleanupIndependentHttpTrial1210').cleaned,true);
 assert.deepEqual([...f.props.entries()],[['unrelated','keep']]);
 assert.equal(f.post(f.readReq).error,'CONFIG_UNVERIFIED');
});
