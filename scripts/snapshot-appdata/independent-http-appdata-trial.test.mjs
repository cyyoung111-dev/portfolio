import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
const load=n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8');
const sha=s=>createHash('sha256').update(s).digest('hex');
const project='synthetic_http_appdata_123456789',epoch='http-trial-b3fixture-1210';
const credential='independent-b3-fixture-'.repeat(3),legacy='legacy-b3-fixture-'.repeat(3);
const configKey='independent_http_b3_1210_config',pointerKey='independent_http_b3_1210_pointer',pendingKey='independent_http_b3_1210_pending';
const date='2026-12-09';
const row=n=>[date,'SYNTHETIC','HTTP_TRIAL',1,10,10,n,n,n-10,0,'TRIAL',''];
function fixture(){
 const props=new Map([[configKey,JSON.stringify({epoch,credentialSha:sha(credential),legacyCredentialSha:sha(legacy)})],['unrelated','keep']]);
 const files=new Map(),calls=[];
 let created=0,locked=false,loseCreate=false,losePointer=false;
 const ctx=vm.createContext({
  ScriptApp:{getScriptId:()=>project,getOAuthToken:()=> 'private-fixture-token'},
  Utilities:{DigestAlgorithm:{SHA_256:'sha'},Charset:{UTF_8:'utf8'},getUuid:randomUUID,computeDigest:(_a,s)=>Array.from(Buffer.from(sha(s),'hex'))},
  LockService:{getScriptLock:()=>({tryLock(){assert.equal(locked,false);locked=true;return true;},releaseLock(){locked=false;}})},
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k)??null,
    setProperty(k,v){assert.equal(locked,true);props.set(k,v);if(k===pointerKey&&losePointer){losePointer=false;throw Error('simulated lost pointer acknowledgement');}},
    deleteProperty(k){assert.equal(locked,true);props.delete(k);}})},
  ContentService:{MimeType:{JSON:'json'},createTextOutput:s=>({setMimeType:()=>s})},
  UrlFetchApp:{fetch(url,opt){
    assert.equal(locked,true);assert.equal(opt.followRedirects,false);assert.equal(opt.headers.Authorization,'Bearer private-fixture-token');
    const u=new URL(url);assert.equal(u.origin,'https://www.googleapis.com');calls.push(opt.method+':'+u.pathname);
    let status=200,data='';
    const meta=f=>({id:f.id,name:f.name,spaces:['appDataFolder']});
    if(opt.method==='post'){
      assert.equal(u.pathname,'/upload/drive/v3/files');assert.ok(props.has(pendingKey));
      const parts=opt.payload.split('\r\n'),m=JSON.parse(parts[3]),text=parts[7];
      assert.deepEqual(m.parents,['appDataFolder']);assert.match(m.name,/^portfolio-b3-http-trial-/);
      const id='private_b3_fixture_object_'+(++created),f={id,name:m.name,text};files.set(id,f);
      if(loseCreate){loseCreate=false;throw Error('simulated unknown create result');}
      data=JSON.stringify(meta(f));
    }else if(u.pathname==='/drive/v3/files'){
      assert.equal(opt.method,'get');assert.equal(u.searchParams.get('spaces'),'appDataFolder');
      const prefix=u.searchParams.get('q').split("'")[1];
      data=JSON.stringify({files:[...files.values()].filter(f=>f.name.startsWith(prefix)).map(meta)});
    }else{
      const id=u.pathname.split('/').at(-1),f=files.get(id);
      assert.ok(f,'only known fixture object accessed');
      if(opt.method==='delete'){files.delete(id);status=204;}
      else{assert.equal(opt.method,'get');data=u.searchParams.get('alt')==='media'?f.text:JSON.stringify(meta(f));}
    }
    return {getResponseCode:()=>status,getContentText:()=>data};
  }}
 });
 vm.runInContext(load('independent-writer-gate')+'\n'+load('independent-appdata-store')+'\n'+
   load('independent-http-appdata-trial').replace('@PRIVATE_TEST_SCRIPT_ID@',project),ctx);
 const call=name=>ctx[name]();
 const post=req=>JSON.parse(ctx.doPost({postData:{type:'application/json',contents:JSON.stringify(req)}}));
 const readReq={action:'read',credential,epoch};
 const read=()=>post(readReq).result;
 const save=(head,id,n)=>({action:'save',credential,epoch,eventId:'http-trial-'+id,expectedGeneration:head.generation,
   expectedDigest:head.digest,source:head.source,batch:[{confirmed:true,date,rows:[row(n)]}]});
 return {call,post,read,readReq,save,props,files,calls,created:()=>created,
  loseCreate:()=>{loseCreate=true;},losePointer:()=>{losePointer=true;}};
}
const init=f=>f.call('initializeIndependentHttpAppDataTrial1210');
const inspect=f=>f.call('inspectIndependentHttpAppDataTrial1210');
const cleanup=f=>f.call('cleanupIndependentHttpAppDataTrial1210');
test('actual B3 route with mock Drive commits immutable state and journal, denies old auth before provider calls, retains predecessors',()=>{
 const f=fixture();init(f);const n=f.calls.length;
 assert.equal(f.post({...f.readReq,credential:legacy}).error,'INDEPENDENT_WRITER_AUTH_DENIED');
 assert.equal(f.post({...f.readReq,access_token:legacy}).error,'BAD_REQUEST');
 assert.equal(f.calls.length,n);
 const start=f.read(),r1=f.save(start,'first',12),a=f.post(r1);
 assert.equal(a.result.generation,2);const r2=f.save(f.read(),'second',13);f.post(r2);
 const before=f.props.get(pointerKey),count=f.created();
 assert.equal(f.post(r2).result.generation,3);assert.deepEqual(f.post(r1),a);
 assert.equal(f.created(),count);assert.equal(f.props.get(pointerKey),before);
 assert.equal(f.post({...r2,eventId:'http-trial-old'}).error,'INDEPENDENT_WRITER_STALE_HEAD');
 const stale=f.save(f.read(),'new',14);stale.source.navSha=sha('stale');
 assert.equal(f.post(stale).error,'INDEPENDENT_WRITER_SOURCE_CHANGED');
 const final=inspect(f);assert.equal(final.generation,3);assert.equal(final.objects,3);
 assert.equal(final.journal.length,2);assert.equal(final.journal[0].beforeDigest,start.digest);
 assert.equal(final.journal[1].beforeDigest,final.journal[0].afterDigest);
 assert.equal(final.journal[1].afterDigest,final.digest);assert.equal(final.pending,false);
 assert.equal(cleanup(f).objectsRemoved,3);assert.equal(f.files.size,0);
 assert.deepEqual([...f.props.entries()],[['unrelated','keep']]);
});
test('uncertain create cannot be retried blindly; active state and predecessor remain readable',()=>{
 const f=fixture();init(f);const req=f.save(f.read(),'first',12),pointer=f.props.get(pointerKey);
 f.loseCreate();assert.equal(f.post(req).ok,false);assert.equal(f.props.get(pointerKey),pointer);
 assert.equal(f.read().generation,1);assert.equal(inspect(f).pending,true);assert.equal(f.created(),2);
 assert.equal(f.post(req).error,'APPDATA_PENDING_UNCERTAIN');assert.equal(f.created(),2);
 assert.equal(cleanup(f).objectsRemoved,2);
});
test('lost pointer acknowledgement resolves through exact retry without another object',()=>{
 const f=fixture();init(f);const req=f.save(f.read(),'first',12);
 f.losePointer();assert.equal(f.post(req).ok,false);
 assert.equal(f.read().generation,2);assert.equal(inspect(f).pending,true);
 assert.equal(f.post(req).result.generation,2);assert.equal(f.created(),2);
 assert.equal(f.post(f.save(f.read(),'second',13)).result.generation,3);
 assert.equal(inspect(f).pending,false);assert.equal(f.created(),3);
});
test('tampered object denies reads, writes and cleanup rather than deleting unverifiable state',()=>{
 const f=fixture();init(f);const req=f.save(f.read(),'first',12);
 const active=JSON.parse(f.props.get(pointerKey));f.files.get(active.id).text+=' ';
 assert.equal(f.post(f.readReq).error,'APPDATA_OBJECT_UNVERIFIED');
 assert.equal(f.post(req).error,'APPDATA_OBJECT_UNVERIFIED');
 assert.throws(()=>cleanup(f),/APPDATA_OBJECT_UNVERIFIED/);
 assert.equal(f.files.size,1);assert.equal(f.created(),1);assert.ok(f.props.has(pointerKey));
});
