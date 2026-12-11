// Local owner-only B2+B3 HTTP trial runner. Never run in CI or against production.
// Playwright is an optional local dependency; importing this module performs no I/O.
import {createHash,randomBytes} from 'node:crypto';
import {createInterface} from 'node:readline/promises';
import {stdin,stdout} from 'node:process';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const sha=s=>createHash('sha256').update(s).digest('hex');
const fail=code=>{throw Error(code);};
const date='2026-12-09',row=n=>[date,'SYNTHETIC','HTTP_TRIAL',1,10,10,n,n,n-10,0,'TRIAL',''];
const digest=n=>sha(JSON.stringify([row(n)]));
export function validateEndpoint(raw){
 let u;try{u=new URL(raw);}catch{fail('INVALID_TRIAL_URL');}
 if(u.origin!=='https://script.google.com'||u.username||u.password||u.search||u.hash||
    !/^\/macros\/s\/[A-Za-z0-9_-]{20,250}\/exec$/.test(u.pathname))
   fail('INVALID_TRIAL_URL');
 return u.href;
}
function responseRedirect(raw){
 let u;try{u=new URL(raw);}catch{fail('UNVERIFIED_REDIRECT');}
 if(u.origin!=='https://script.googleusercontent.com'||u.username||u.password||u.hash||
    u.pathname!=='/macros/echo')fail('UNVERIFIED_REDIRECT');
 return u.href;
}
export function makeTransport(authenticated,anonymous,raw){
 const endpoint=validateEndpoint(raw);
 return async function request(method='POST',body={},variant='json'){
  const options={maxRedirects:0,maxRetries:0,timeout:45000,failOnStatusCode:false};
  let res,echo;
  try{
   if(method==='GET')res=await authenticated.get(endpoint,options);
   else{
    const url=variant==='query'?endpoint+'?probe=synthetic':endpoint;
    const form=variant==='form';
    res=await authenticated.post(url,{...options,headers:{'content-type':form?'application/x-www-form-urlencoded':'application/json'},
      data:form?'probe=synthetic':JSON.stringify(body)});
   }
   if([401,403].includes(res.status()))fail('GOOGLE_AUTH_DENIED');
   let final=res;
   if([302,303].includes(res.status())){
    const target=responseRedirect(res.headers().location);
    // The one-time content URL is fetched in a fresh cookie-free API context.
    // No initial request body, authorization header or Google cookies forwarded.
    echo=await anonymous.get(target,options);final=echo;
   }
   if([401,403].includes(final.status()))fail('GOOGLE_AUTH_DENIED');
   if(final.status()!==200)fail('HTTP_STATUS_UNVERIFIED');
   if(!/^application\/json(?:\s*;|$)/i.test(final.headers()['content-type']||''))fail('NON_JSON_RESPONSE');
   let value;try{value=await final.json();}catch{fail('INVALID_JSON_RESPONSE');}
   if(!value||typeof value!=='object'||typeof value.ok!=='boolean')fail('INVALID_APP_ENVELOPE');
   return value;
  }catch(e){
   // Playwright error strings may contain endpoint/redirect URLs. Never print them.
   const allowed=['GOOGLE_AUTH_DENIED','UNVERIFIED_REDIRECT','HTTP_STATUS_UNVERIFIED','NON_JSON_RESPONSE','INVALID_JSON_RESPONSE','INVALID_APP_ENVELOPE'];
   fail(allowed.includes(e?.message)?e.message:'HTTP_RESULT_UNCERTAIN');
  }finally{
   if(echo)await echo.dispose().catch(()=>{});
   if(res)await res.dispose().catch(()=>{});
  }
 };
}
export function newTrialCredentials(){
 const credential=randomBytes(32).toString('hex'),old=randomBytes(32).toString('hex');
 const epoch='http-trial-'+randomBytes(16).toString('hex');
 return {credential,old,epoch,config:{epoch,credentialSha:sha(credential),legacyCredentialSha:sha(old)}};
}
const reject=(r,error)=>{if(r?.ok!==false||r.error!==error)fail('EXPECTED_'+error);};
const accept=r=>{if(r?.ok!==true||!r.result)fail('EXPECTED_SUCCESS');return r.result;};
const same=(a,b,code)=>{if(JSON.stringify(a)!==JSON.stringify(b))fail(code);};
export async function preflight(request){
 reject(await request('POST',{}),'BAD_REQUEST'); // no config, no seed, no mutation
 reject(await request('GET'),'POST_REQUIRED');
 reject(await request('POST',{},'query'),'BAD_REQUEST');
 reject(await request('POST',{},'form'),'BAD_REQUEST');
}
export async function runTrial(request,{credential,old,epoch}){
 const readReq={action:'read',credential,epoch};
 const read=async()=>accept(await request('POST',readReq));
 const checked=(head,g,n)=>{
  if(head.epoch!==epoch||head.generation!==g||head.digest!==digest(n)||
     head.source?.ledgerSha!==sha('http-trial-ledger')||head.source?.navSha!==sha('http-trial-nav'))
   fail('READBACK_MISMATCH');
  same(head.rows,[row(n)],'ROW_MISMATCH');return head;
 };
 const save=(head,id,n)=>({action:'save',credential,epoch,eventId:'http-trial-'+id,
   expectedGeneration:head.generation,expectedDigest:head.digest,source:head.source,
   batch:[{confirmed:true,date,rows:[row(n)]}]});
 const start=checked(await read(),1,11),first=save(start,'first',12);
 reject(await request('POST',{...readReq,credential:old}),'INDEPENDENT_WRITER_AUTH_DENIED');
 reject(await request('POST',{...first,credential:old}),'INDEPENDENT_WRITER_AUTH_DENIED');
 reject(await request('POST',{...first,epoch:'old-epoch'}),'INDEPENDENT_WRITER_EPOCH_MISMATCH');
 reject(await request('POST',{...readReq,access_token:'synthetic-rejected'}),'BAD_REQUEST');
 same(await read(),start,'DENIAL_MUTATED');
 const a=accept(await request('POST',first));
 if(a.generation!==2||a.beforeDigest!==start.digest||a.afterDigest!==digest(12)||a.outcome!=='PERSISTED')fail('RECEIPT_MISMATCH');
 const head=checked(await read(),2,12),second=save(head,'second',13);
 // Intentionally discard a successful response at the client, not a real network failure.
 // A genuine transport timeout stops the runner for owner inspection, no blind retry.
 accept(await request('POST',second));
 const b=accept(await request('POST',second));
 if(b.generation!==3||b.beforeDigest!==head.digest||b.afterDigest!==digest(13)||b.outcome!=='PERSISTED')fail('RECEIPT_MISMATCH');
 same(accept(await request('POST',first)),a,'HISTORICAL_REPLAY_MISMATCH');
 const final=checked(await read(),3,13);
 reject(await request('POST',{...first,eventId:'http-trial-stale'}),'INDEPENDENT_WRITER_STALE_HEAD');
 reject(await request('POST',{...first,batch:[{confirmed:true,date,rows:[row(15)]}]}),'INDEPENDENT_WRITER_EVENT_REUSED');
 const stale=save(final,'stale-source',14);stale.source={...stale.source,navSha:sha('stale')};
 reject(await request('POST',stale),'INDEPENDENT_WRITER_SOURCE_CHANGED');
 const nonSynthetic=save(final,'invalid-row',14);nonSynthetic.batch[0].rows[0][1]='NOT_SYNTHETIC';
 reject(await request('POST',nonSynthetic),'BAD_REQUEST');
 same(await read(),final,'DENIAL_OR_REPLAY_MUTATED');
 return {status:'HTTP_SYNTHETIC_CONTRACT_PASS_PENDING_OWNER_INSPECTION',generation:3,digest:final.digest,
   expectedObjects:3,expectedJournal:2,financialWrites:0,productionCutoverAuthorized:false};
}
// The manual option avoids automatic navigation only; it does not reuse any
// profile, waive Google authentication, or change the required HTTP preflight.
export function parseTrialArgs(args){
 const flags=args.join(' ');
 if(flags==='--synthetic-only')return {manualLogin:false};
 if(flags==='--synthetic-only --manual-login')return {manualLogin:true};
 fail('SYNTHETIC_ONLY_FLAG_REQUIRED');
}
export async function localStage(code,fn){
 try{return await fn();}catch{fail(code);}
}
export async function prepareOwnerLogin(page,question,{manualLogin}){
 if(!manualLogin)await localStage('LOGIN_NAVIGATION',()=>page.goto('https://accounts.google.com/'));
 // Manual mode leaves the newly created page blank. The owner navigates and
 // signs in using that same isolated browser. No URL, cookie or token input.
 const prompt=manualLogin
  ? 'Owner: in the new isolated browser open https://accounts.google.com/ yourself and sign in. Then press Enter here. '
  : 'Owner: sign in directly in the new browser, then press Enter here. ';
 await localStage('LOGIN_CONFIRMATION',()=>question(prompt));
}
async function main(){
 const mode=parseTrialArgs(process.argv.slice(2));
 // No persistent profile, CDP connection, storageState, trace or cookie export.
 const rl=createInterface({input:stdin,output:stdout});let browser,context,anonymous;
 try{
  const url=validateEndpoint((await rl.question('Approved B3 owner-only temporary /exec URL: ')).trim());
  if((await rl.question('Confirm reviewed main CI, B3-only source and owner approval. Type B3-APPROVED: ')).trim()!=='B3-APPROVED')fail('APPROVAL_REQUIRED');
  const {chromium,request}=await import('playwright').catch(()=>fail('LOCAL_PLAYWRIGHT_REQUIRED'));
  browser=await localStage('LOCAL_BROWSER_LAUNCH',()=>chromium.launch({headless:false}));
  context=await localStage('LOCAL_BROWSER_CONTEXT',()=>browser.newContext());
  anonymous=await localStage('LOCAL_ANONYMOUS_CONTEXT',()=>request.newContext());
  const page=await localStage('LOCAL_BROWSER_PAGE',()=>context.newPage());
  await prepareOwnerLogin(page,prompt=>rl.question(prompt),mode);
  const send=makeTransport(context.request,anonymous,url);
  await preflight(send);
  console.log('HTTP_PREFLIGHT_PASS: POST/GET/query/form verified; no fixture initialized.');
  const cfg=newTrialCredentials();
  console.log('Local B3 config (hashes only): '+JSON.stringify(cfg.config));
  if((await rl.question('Owner: set the B3 config, run initialization once, verify generation 1. Type INITIALIZED: ')).trim()!=='INITIALIZED')fail('INITIALIZATION_UNVERIFIED');
  console.log(JSON.stringify(await runTrial(send,cfg)));
  console.log('Owner must inspect journal/objects/pending, archive deployment, clean scoped data and restore original source/scopes. Not a final B3 PASS.');
 }finally{rl.close();if(anonymous)await anonymous.dispose().catch(()=>{});if(context)await context.close().catch(()=>{});if(browser)await browser.close().catch(()=>{});}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 // Only fixed error code, never an exception stack, URL, token, body or browser state.
 main().catch(e=>{const code=typeof e?.message==='string'&&/^[A-Z][A-Z0-9_]{2,100}$/.test(e.message)?e.message:'LOCAL_TRIAL_UNVERIFIED';
   console.error(JSON.stringify({status:'STOP_NO_AUTOMATIC_RETRY',code,ownerCleanupRequired:true}));process.exitCode=1;});
}
