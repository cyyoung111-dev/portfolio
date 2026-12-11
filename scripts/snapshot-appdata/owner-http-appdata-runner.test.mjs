import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {makeTransport,validateEndpoint,newTrialCredentials,preflight,runTrial,parseTrialArgs,localStage,prepareOwnerLogin} from './owner-http-appdata-runner.mjs';
const url='https://script.google.com/macros/s/synthetic_private_deployment_123456789/exec';
const echo='https://script.googleusercontent.com/macros/echo?user_content_key=synthetic';
function res(status,headers,value){
 return {status:()=>status,headers:()=>headers,json:async()=>value,dispose:async()=>{}};
}
const json=value=>res(200,{'content-type':'application/json; charset=utf-8'},value);
test('only exact approved Google exec URL accepted; no arbitrary host, query or credentials',()=>{
 assert.equal(validateEndpoint(url),url);
 for(const x of ['https://evil.example/macros/s/synthetic_private_deployment_123456789/exec',
   url+'?token=x',url+'#x',url.replace('/exec','/dev'),url.replace('https://','http://'),
   url.replace('script.google.com','user@script.google.com')])
  assert.throws(()=>validateEndpoint(x),/INVALID_TRIAL_URL/);
});
test('POST response redirect uses independent GET with no request body or authorization and no retries',async()=>{
 const calls=[];
 const auth={post:async(u,o)=>{calls.push(['POST',u,o]);return res(302,{location:echo});}};
 const anon={get:async(u,o)=>{calls.push(['GET',u,o]);return json({ok:false,error:'BAD_REQUEST'});}};
 const send=makeTransport(auth,anon,url);
 assert.deepEqual(await send('POST',{}),{ok:false,error:'BAD_REQUEST'});
 assert.equal(calls.length,2);assert.equal(calls[0][1],url);
 assert.equal(calls[0][2].data,'{}');assert.equal(calls[0][2].maxRedirects,0);
 assert.equal(calls[0][2].maxRetries,0);assert.equal(calls[1][1],echo);
 assert.equal(calls[1][2].data,undefined);assert.equal(calls[1][2].headers,undefined);
});
test('provider auth, login HTML, unexpected redirects, network uncertainty stop without retry',async()=>{
 const cases=[
  [res(401,{},null),'GOOGLE_AUTH_DENIED'],
  [res(403,{},null),'GOOGLE_AUTH_DENIED'],
  [res(200,{'content-type':'text/html'},null),'NON_JSON_RESPONSE'],
  [res(302,{location:'https://accounts.google.com/login'}),'UNVERIFIED_REDIRECT'],
  [res(307,{location:echo}),'HTTP_STATUS_UNVERIFIED'],
  [res(302,{location:'https://script.googleusercontent.com.evil.example/macros/echo'}),'UNVERIFIED_REDIRECT']
 ];
 for(const [response,code] of cases){
  let n=0;const send=makeTransport({post:async()=>{n++;return response;}},
    {get:async()=>assert.fail('must not redirect')},url);
  await assert.rejects(send('POST',{}),new RegExp(code));assert.equal(n,1);
 }
 let n=0;const send=makeTransport({post:async()=>{n++;throw Error('secret URL or token');}}, {},url);
 await assert.rejects(send('POST',{}),{message:'HTTP_RESULT_UNCERTAIN'});assert.equal(n,1);
});
test('runner drives reviewed B3 HTTP contract without touching real data; preflight precedes seed',async()=>{
 const creds=newTrialCredentials(),sha=s=>createHash('sha256').update(s).digest('hex');
 assert.equal(creds.config.credentialSha,sha(creds.credential));assert.notEqual(creds.credential,creds.old);
 let state=null,writes=0,reads=0;
 const props=new Map();
 const project='synthetic_private_project_123456789';
 const ctx=vm.createContext({
  ScriptApp:{getScriptId:()=>project},
  Utilities:{DigestAlgorithm:{SHA_256:'sha'},Charset:{UTF_8:'utf8'},computeDigest:(_a,s)=>Array.from(Buffer.from(sha(s),'hex'))},
  LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>{}})},
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k)??null})},
  ContentService:{MimeType:{JSON:'json'},createTextOutput:s=>({setMimeType:()=>s})}
 });
 const load=n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8');
 vm.runInContext(load('independent-writer-gate')+'\n'+load('independent-http-appdata-trial').replace('@PRIVATE_TEST_SCRIPT_ID@',project),ctx);
 ctx._independentB3Store_=()=>({
  readState:()=>{reads++;return state;},
  publish:(_old,next)=>{writes++;state=JSON.parse(JSON.stringify(next));}
 });
 const send=async(method,body={},variant='json')=>JSON.parse(method==='GET'?ctx.doGet():ctx.doPost({
  queryString:variant==='query'?'probe=synthetic':'',
  postData:{type:variant==='form'?'application/x-www-form-urlencoded':'application/json',contents:JSON.stringify(body)}
 }));
 await preflight(send);assert.equal(reads,0);assert.equal(writes,0);
 props.set('independent_http_b3_1210_config',JSON.stringify(creds.config));
 const rows=[['2026-12-09','SYNTHETIC','HTTP_TRIAL',1,10,10,11,11,1,0,'TRIAL','']];
 state={schema:1,epoch:creds.epoch,generation:1,digest:sha(JSON.stringify(rows)),
  source:{ledgerSha:sha('http-trial-ledger'),navSha:sha('http-trial-nav')},rows,journal:[]};
 const result=await runTrial(send,creds);
 assert.equal(result.generation,3);assert.equal(writes,2);assert.equal(state.journal.length,2);
 assert.equal(result.status,'HTTP_SYNTHETIC_CONTRACT_PASS_PENDING_OWNER_INSPECTION');
 assert.equal(result.productionCutoverAuthorized,false);
});

test('manual login option is explicit and still requires synthetic-only',()=>{
 assert.equal(parseTrialArgs(['--synthetic-only']).manualLogin,false);
 assert.equal(parseTrialArgs(['--synthetic-only','--manual-login']).manualLogin,true);
 for(const args of [[],['--manual-login'],['--synthetic-only','--manual-login','--production']])
  assert.throws(()=>parseTrialArgs(args),/SYNTHETIC_ONLY_FLAG_REQUIRED/);
});
test('manual mode opens no URL automatically and asks owner to use the new browser',async()=>{
 let navigation=0,prompts=0;
 await prepareOwnerLogin({goto:async()=>{navigation++;throw Error('not expected');}},
  async prompt=>{prompts++;assert.match(prompt,/new isolated browser/);},{manualLogin:true});
 assert.equal(navigation,0);assert.equal(prompts,1);
});
test('default login navigation fails once with only a fixed code',async()=>{
 let navigation=0,prompts=0;
 await assert.rejects(prepareOwnerLogin({goto:async()=>{navigation++;throw Error('private URL/token');}},
  async()=>{prompts++;},{manualLogin:false}),{message:'LOGIN_NAVIGATION'});
 assert.equal(navigation,1);assert.equal(prompts,0);
 await assert.rejects(localStage('LOCAL_BROWSER_CONTEXT',async()=>{throw Error('private details');}),{message:'LOCAL_BROWSER_CONTEXT'});
});
test('successful default navigation and manual confirmation failure remain distinct',async()=>{
 let calls=0;
 await prepareOwnerLogin({goto:async u=>{assert.equal(u,'https://accounts.google.com/');calls++;}},
  async()=>{calls++;},{manualLogin:false});
 assert.equal(calls,2);
 await assert.rejects(prepareOwnerLogin({},async()=>{throw Error('private detail');},{manualLogin:true}),{message:'LOGIN_CONFIRMATION'});
});
