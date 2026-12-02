import assert from 'node:assert/strict';
import fs from 'node:fs';
import YAML from 'yaml';
import {validateGasEndpoint,fetchNhNightFromGas,fetchNhNightProbeFromGas,classifyGasHtml} from './nh-gas-proxy.mjs';
import {readbackOnce,centralProbeWindow} from './nh-central-probe-20261030.mjs';
import {runCentralNhDiagnostic,isSupportedNhCentralStatus} from './nh-central-diagnostic.mjs';
import {captureMorning} from './nh-morning-capture.mjs';
const url='https://script.google.com/macros/s/EXAMPLE123456/exec', token='TEST-GAS-ACCESS-TOKEN';
for(const bad of ['http://script.google.com/macros/s/TEST/exec',
 'https://evil.example.com/macros/s/TEST/exec',
 'https://script.google.com/macros/s/TEST/exec?token=abc'])
 assert.throws(()=>validateGasEndpoint(bad),/NH_PROXY_CONFIG/);
assert.equal(validateGasEndpoint(url),url);
assert.equal(classifyGasHtml('<html>Sign in - Google Accounts SECRET123</html>'),
 'GOOGLE_SIGN_IN');
assert.equal(classifyGasHtml('<html>You need access to this file SECRET123</html>'),
 'GOOGLE_PERMISSION');
assert.equal(classifyGasHtml('<html>Sorry, unable to open the file at this time</html>'),
 'GOOGLE_FILE_UNAVAILABLE');
assert.equal(classifyGasHtml('<html><img alt="Google Apps Script">Script function not found: doGet</html>'),
 'GOOGLE_ROUTED_POST_TO_DOGET');
assert.equal(classifyGasHtml('<html><img alt="Google Apps Script">Script function not found: doPost</html>'),
 'GOOGLE_DOPOST_NOT_FOUND');
assert.equal(classifyGasHtml('<html>Google Apps Script</html>'),
 'GOOGLE_APPS_SCRIPT_PAGE');
assert.equal(classifyGasHtml('<!DOCTYPE html><body>Custom 200</body>'),
 'OTHER_HTML');
assert.equal(classifyGasHtml('{"status":"ok"}'),'HTML_UNVERIFIED');
assert.equal(classifyGasHtml('x'.repeat(120001)),'HTML_UNVERIFIED');
const now=()=>new Date('2026-10-30T07:35:00+09:00');
const ref={source:'NH',kind:'REFERENCE',tradingDate:'2026-10-30',
 contract:'KA016C000',contractMonth:'2026-12',value:351.5,
 clock:'06:00:00',sourceUpdatedAt:'2026-10-30T06:00:00+09:00',
 receivedAt:'2026-10-30T07:34:59+09:00',officialClose:false};
let calls=0;
const request=async(target,options)=>{
 calls++;
 assert.equal(target,url);assert.equal(options.method,'POST');
 const data=new URLSearchParams(options.body);
 assert.equal(data.get('accessToken'),token);
 assert.ok(!data.has('appkey')&&!data.has('appsecretkey'));
 return {ok:true,json:async()=>data.get('action')==='getNhAuthStatusProxy'
  ?{status:'ok',provider:'NH',readOnly:true,enabled:true,tokenCached:true,tokenIssued:false,gasVersion:'9.282'}
  :data.get('action')==='getNhNightProbe'
   ?{status:'ok',provider:'NH',readOnly:true,bearerExposed:false,diagnosticOnly:true,tokenIssued:false,reference:ref}
   :{status:'ok',provider:'NH',readOnly:true,bearerExposed:false,reference:ref}};
};
// Production-shaped GAS redirects can surface HTTP errors or HTML instead
// of JSON. Classify by fixed facts only; never log the signed content URL,
// payload, private body, credential or server-provided exception string.
for(const fixture of [
 {response:{ok:false,status:401,redirected:false,url,
   headers:{get:()=> 'text/html; charset=utf-8'}},
  expected:{kind:'NH_GAS_TRANSPORT',phase:'HTTP_REJECTED',httpStatus:401,
   redirect:'NO',responseHost:'GAS_WEB_APP',contentType:'HTML'}},
 {response:{ok:false,status:404,redirected:true,
   url:'https://script.googleusercontent.com/macros/echo?user_content_key=PRIVATE_KEY',
   headers:{get:()=> 'text/html'}},
  expected:{kind:'NH_GAS_TRANSPORT',phase:'HTTP_REJECTED',httpStatus:404,
   redirect:'YES',responseHost:'GOOGLE_CONTENT',contentType:'HTML'}},
 {response:{ok:true,status:200,redirected:true,
   url:'https://script.googleusercontent.com/macros/echo?user_content_key=PRIVATE_KEY',
   headers:{get:()=> 'text/html'},json:async()=>{throw Error('PRIVATE_BODY');}},
  expected:{kind:'NH_GAS_TRANSPORT',phase:'JSON_PARSE_FAILED',httpStatus:0,
   redirect:'YES',responseHost:'GOOGLE_CONTENT',contentType:'HTML'}}
]){
 const seen=[];
 await assert.rejects(
  import('./nh-gas-proxy.mjs').then(mod=>mod.callNhGasProxy('getNhAuthStatusProxy',{
    url,token,request:async()=>fixture.response,
    onTransportDiagnostic:x=>seen.push(x)
  })),/NH_PROXY_NETWORK_OR_RESPONSE/);
 assert.deepEqual(seen,[fixture.expected]);
 assert.doesNotMatch(JSON.stringify(seen),/PRIVATE_KEY|PRIVATE_BODY|TEST-GAS-ACCESS-TOKEN|\/exec/);
}
{
 const seen=[];
 await assert.rejects(
  import('./nh-gas-proxy.mjs').then(mod=>mod.callNhGasProxy('getNhAuthStatusProxy',{
    url,token,request:async()=>{throw Object.assign(Error('SECRET'),{name:'TimeoutError'});},
    onTransportDiagnostic:x=>seen.push(x)
  })),/NH_PROXY_NETWORK_OR_RESPONSE/);
 assert.deepEqual(seen,[{kind:'NH_GAS_TRANSPORT',phase:'FETCH_TIMEOUT'}]);
}
{
 const seen=[];
 const status=await import('./nh-gas-proxy.mjs').then(mod=>mod.callNhGasProxy('getNhAuthStatusProxy',{
  url,token,request:async()=>({ok:true,json:async()=>({status:'ok',provider:'NH',
    readOnly:true,enabled:true,tokenCached:true,tokenIssued:false})}),
  onTransportDiagnostic:x=>seen.push(x)
 }));
 assert.equal(status.tokenCached,true);
 assert.deepEqual(seen,[{kind:'NH_GAS_TRANSPORT',phase:'STATUS_OK'}]);
}
const result=await fetchNhNightFromGas('2026-10-30',{now,url,token,request});
assert.equal(result.value,351.5);assert.equal(result.officialClose,false);
// Regression: a real GAS proxy / NH round-trip may take 7 seconds. Its
// receivedAt is after the request began but before the response completed.
// The earlier PRE-request +2s check silently rejected this valid receipt.
const startMs=Date.parse('2026-10-30T07:30:15+09:00');
const makeClockTest=(probe=false,remoteOffsetMs=6000,elapsedMs=7000)=>{
 let clientMs=probe?Date.parse('2026-10-30T10:50:00+09:00'):startMs;
 const start=clientMs;
 let queries=0,action='';
 const fake={...ref,receivedAt:new Date(start+remoteOffsetMs).toISOString()};
 const request=async(_target,opts)=>{
   queries++;action=opts.body.get('action');
   clientMs=start+elapsedMs;
   return {ok:true,json:async()=>({
     status:'ok',provider:'NH',readOnly:true,bearerExposed:false,
     ...(probe?{diagnosticOnly:true,tokenIssued:false}:{}),
     reference:fake
   })};
 };
 const errors=[];
 const options={url,token,now:()=>new Date(clientMs),request,onError:x=>errors.push(x)};
 return {run:()=>probe?fetchNhNightProbeFromGas('2026-10-30',options)
   :fetchNhNightFromGas('2026-10-30',options),
  observed:()=>({queries,action,errors})};
};
for(const probe of [false,true]){
 const valid=makeClockTest(probe,6000,7000);
 const found=await valid.run();
 assert.equal(found?.value,ref.value,'late GAS receipt inside response window must be accepted');
 assert.equal(found?.officialClose,false);
 assert.equal(valid.observed().queries,1,'exactly one protected GAS request');
 assert.equal(valid.observed().action,probe?'getNhNightProbe':'getNhNightProxy');
 assert.deepEqual(valid.observed().errors,[]);
 const ahead=makeClockTest(probe,11000,7000);
 assert.equal(await ahead.run(),null,'GAS receipt later than response completion +2s must be rejected');
 assert.deepEqual(ahead.observed().errors,['NH_NIGHT_RECEIPT_AFTER_RESPONSE']);
 const backwards=makeClockTest(probe,-10000,-1000);
 assert.equal(await backwards.run(),null,'system clock reversal must fail closed');
 assert.deepEqual(backwards.observed().errors,['NH_NIGHT_CLIENT_CLOCK_INVALID']);
}

assert.equal(await fetchNhNightFromGas('2026-10-29',{now,url,token,request}),null);
assert.equal(calls,1);
const invalid=await fetchNhNightFromGas('2026-10-30',{now,url,token,request:async()=>({
 ok:true,json:async()=>({status:'ok',provider:'NH',readOnly:true,bearerExposed:false,
 reference:{...ref,clock:'05:59:59'}})})});
assert.equal(invalid,null);
const leak=await fetchNhNightFromGas('2026-10-30',{now,url,token,request:async()=>({
 ok:true,json:async()=>({status:'ok',provider:'NH',readOnly:true,bearerExposed:false,
 reference:{...ref,access_token:'UNEXPECTED_BEARER'}})})});
assert.equal(leak,null,'unexpected auth fields must never be stored in GH artifacts');
const cap=await captureMorning({now,fetchNight:async()=>result});
assert.equal(cap.status,'CAPTURED');
// Capture failure diagnostics are fixed error codes only: never emit bearer,
// raw provider responses or invent missing 06:00 prices.
const errorCodes=[];
assert.equal(await fetchNhNightFromGas('2026-10-30',{now,url,token,
 request:async()=>{throw Error('PRIVATE_NETWORK_DETAILS');},
 onError:x=>errorCodes.push(x)}),null);
assert.deepEqual(errorCodes,['NH_PROXY_NETWORK_OR_RESPONSE']);
const missingSchema=[];
assert.equal(await fetchNhNightFromGas('2026-10-30',{now,url,token,
 request:async()=>({ok:true,json:async()=>({
   status:'ok',provider:'NH',readOnly:true,bearerExposed:false,
   reference:{...ref,unknown_private_field:'PRIVATE_VALUE'}
 })}),
 onError:x=>missingSchema.push(x)}),null);
assert.deepEqual(missingSchema,['NH_NIGHT_SCHEMA_INVALID']);
const miss=await captureMorning({now,fetchNight:async(_date,{onError})=>{
 onError('NH_PROXY_0600_NOT_VERIFIED');return null;
}});
assert.equal(miss.status,'REFERENCE_UNAVAILABLE');
assert.equal(miss.reason,'NH_PROXY_0600_NOT_VERIFIED');
assert.ok(!JSON.stringify({errorCodes,missingSchema,miss}).includes('PRIVATE_'));
const accepted={status:'ok',provider:'NH',readOnly:true,enabled:true,
 tokenCached:true,tokenIssued:false,gasVersion:'9.282'};
assert.equal(isSupportedNhCentralStatus(accepted),true,'current live GAS is accepted');
assert.equal(isSupportedNhCentralStatus({...accepted,gasVersion:'9.282'}),true,'compatible minor release is accepted');
for(const bad of [{...accepted,gasVersion:'9.280'},{...accepted,gasVersion:'10.281'},
 {...accepted,tokenIssued:true},{...accepted,readOnly:false},{...accepted,enabled:false}]){
 assert.equal(isSupportedNhCentralStatus(bad),false,'unsupported or unsafe status is rejected');
}
await assert.rejects(runCentralNhDiagnostic({mode:'status',url,token,
 request:async()=>({ok:true,json:async()=>({...accepted,gasVersion:'9.280'})}),
 log:()=>{}}),/NH_PROXY_STATUS_INVALID/);
const headlessSource=fs.readFileSync('scripts/run-market-briefing-headless.mjs','utf8');
const morningSource=fs.readFileSync('scripts/telegram-morning-briefing.mjs','utf8');
assert.match(headlessSource,/import \{fetchNhNightFromGas\} from '\.\/nh-gas-proxy\.mjs'/);
assert.match(headlessSource,/result\.prekospiReference = await fetchNhNightFromGas\(args\.tradingDate\)/);
assert.match(morningSource,/return fetchNhNightFromGas\(date,options\)/);
for(const source of [headlessSource,morningSource]){
 assert.doesNotMatch(source,/NHPLUG_APP_KEY|NHPLUG_APP_SECRET|fetchNhNight\(/,
 'scheduled workers must not start a separate NH OAuth request');
}
const logs=[];
assert.equal(await runCentralNhDiagnostic({mode:'status',now,url,token,request,
 log:x=>logs.push(x)}),true);
assert.match(logs.join('\n'),/NO_NH_OAUTH_REQUEST/);
assert.doesNotMatch(logs.join('\n'),/TEST-GAS-ACCESS-TOKEN|Bearer|351/);
assert.equal(await runCentralNhDiagnostic({mode:'night',now,url,token,request,
 log:x=>logs.push(x)}),true);
await assert.rejects(runCentralNhDiagnostic({mode:'combined',url,token,request}),
 /NH_PROXY_MODE_NOT_SUPPORTED/);
await assert.rejects(runCentralNhDiagnostic({mode:'night',now:()=>new Date('2026-10-30T09:00:00+09:00'),
 url,token,request}),/NH_PROXY_NIGHT_WINDOW/);
const captureWorkflow=YAML.parse(fs.readFileSync('.github/workflows/nh-night-capture.yml','utf8'));
assert.equal(captureWorkflow.jobs.capture.environment,'portfolio-production-gas');
const step=captureWorkflow.jobs.capture.steps.find(x=>x.id==='capture');
assert.equal(step.env.GAS_WEB_APP_URL,'$'+'{{ vars.GAS_WEB_APP_URL }}');
assert.equal(step.env.GAS_ACCESS_TOKEN,'$'+'{{ secrets.GAS_ACCESS_TOKEN }}');
assert.equal(step.env.NHPLUG_APP_KEY,undefined);
assert.equal(step.env.NHPLUG_APP_SECRET,undefined);
const diag=YAML.parse(fs.readFileSync('.github/workflows/nhplug-readonly-diagnostic.yml','utf8'));
assert.equal(diag.jobs.readonly.environment,'portfolio-production-gas');
assert.ok(!JSON.stringify(diag).includes('NHPLUG_APP_KEY'));
assert.ok(!JSON.stringify(diag).includes('NHPLUG_APP_SECRET'));
assert.ok(fs.readFileSync('scripts/nh-morning-capture.mjs','utf8')
 .includes('fetchNight=fetchNhNightFromGas'));
assert.equal(centralProbeWindow(new Date('2026-10-30T10:50:00+09:00')).allowed,true);
assert.equal(centralProbeWindow(new Date('2026-10-31T10:50:00+09:00')).allowed,false);
assert.equal(centralProbeWindow(new Date('2026-10-30T07:50:00+09:00')).allowed,false);
const clock=()=>new Date('2026-10-30T10:50:00+09:00');
const probe=await fetchNhNightProbeFromGas('2026-10-30',{now:clock,url,token,request});
assert.equal(probe.value,351.5);
const failureCodes=[];
const noTick=await fetchNhNightProbeFromGas('2026-10-30',{now:clock,url,token,
 onError:x=>failureCodes.push(x),request:async()=>({
 ok:true,json:async()=>({status:'error',message:'NH_PROXY_0600_NOT_VERIFIED'})
 })});
assert.equal(noTick,null);
assert.deepEqual(failureCodes,['NH_PROXY_0600_NOT_VERIFIED']);
const lines=[];
const p=await readbackOnce({now:clock,url,token,request,report:x=>lines.push(x)});
assert.equal(p.ok,true);
assert.match(lines.join('\n'),/NH_CENTRAL_0600_REFERENCE_VERIFIED/);
assert.match(lines.join('\n'),/"issued":false/);
assert.doesNotMatch(lines.join('\n'),/TEST-GAS-ACCESS-TOKEN|Bearer|nh-key/);
let callsWithoutCache=[];
const booted=await readbackOnce({now:clock,url,token,report:x=>callsWithoutCache.push(x),
  request:async(_url,opts)=>{
    const act=new URLSearchParams(opts.body).get('action');
    callsWithoutCache.push(act);
    const body=act==='getNhAuthStatusProxy'
      ?{status:'ok',provider:'NH',readOnly:true,enabled:true,tokenCached:false,
        tokenIssued:false,gasVersion:'9.278'}
      :act==='bootstrapNhTokenOnce20261030'
        ?{status:'ok',provider:'NH',readOnly:true,tokenIssued:true,tokenCached:true}
        :{status:'ok',provider:'NH',readOnly:true,bearerExposed:false,
          diagnosticOnly:true,tokenIssued:false,reference:ref};
    return {ok:true,json:async()=>body};
  }});
assert.equal(booted.ok,true);
assert.deepEqual(callsWithoutCache.filter(x=>typeof x==='string'&&
  ['getNhAuthStatusProxy','bootstrapNhTokenOnce20261030','getNhNightProbe'].includes(x)),
  ['getNhAuthStatusProxy','bootstrapNhTokenOnce20261030','getNhNightProbe']);
assert.match(callsWithoutCache.join('\n'),/"issued":true/);
let rejects=0;
const denied=await readbackOnce({now:clock,url,token,report:()=>{},
  request:async(_url,opts)=>{
    rejects++;
    const act=new URLSearchParams(opts.body).get('action');
    if(act==='getNhAuthStatusProxy')return {ok:true,json:async()=>({
      status:'ok',provider:'NH',readOnly:true,enabled:true,tokenCached:false,
      tokenIssued:false,gasVersion:'9.278'})};
    return {ok:true,json:async()=>({status:'error',message:'NH_PROXY_BOOTSTRAP_ALREADY_ATTEMPTED'})};
  }});
assert.equal(denied.ok,false);
assert.equal(rejects,2,'denied one-time bootstrap must never reach NH price query');
const wf=YAML.parse(fs.readFileSync('.github/workflows/gas-deploy.yml','utf8'));
assert.ok(!wf.jobs.deploy.steps.some(x=>String(x.name||'').includes('central NH 06:00 readback')),
 '2026-10-30 one-time probe must not run on every GAS deployment');
assert.ok(wf.jobs.deploy.steps.some(x=>x.name==='Activate NH current prices after real GAS deployment'
 && x.run==='node scripts/activate-nh-gas-runtime.mjs'),
 'current NH activation step must remain available');

console.log('Central NH GAS no-direct-OAuth, date, bearer isolation, workflows PASS');

 // Early capture is the only ordinary reference call allowed the longer
 // budget. Diagnostics may not mint a token, fake a date or leak payload.
{
 const seen=[];
 assert.equal(await fetchNhNightFromGas('2026-10-30',{now,url,token,earlyPrefetch:true,
  request:async(_url,opts)=>{
   assert.ok(opts.signal instanceof AbortSignal);
   throw Object.assign(Error('private network'),{name:'TimeoutError'});
  },onTransportDiagnostic:x=>seen.push(x)}),null);
 assert.deepEqual(seen,[{kind:'NH_GAS_TRANSPORT',phase:'FETCH_TIMEOUT'}]);
 const bodyTimeout=[];
 await fetchNhNightFromGas('2026-10-30',{now,url,token,
  request:async()=>({ok:true,json:async()=>{throw Object.assign(Error('private body'),{name:'AbortError'});}}),
  onTransportDiagnostic:x=>bodyTimeout.push(x)});
 assert.equal(bodyTimeout[0].phase,'BODY_TIMEOUT');
 assert.doesNotMatch(JSON.stringify([seen,bodyTimeout]),/private|TEST-GAS/);
 const {callNhGasProxy}=await import('./nh-gas-proxy.mjs');
 await assert.rejects(callNhGasProxy('getNhAuthStatusProxy',{url,token,timeoutMs:60000,
  request:async()=>assert.fail('auth budget must not change')}),/NH_PROXY_CONFIG/);
 await assert.rejects(callNhGasProxy('getNhNightProxy',{url,token,timeoutMs:90000,
  request:async()=>assert.fail('unbounded reference budget')}),/NH_PROXY_CONFIG/);
}
{
 const actualDay='2026-11-03',actualClock=()=>new Date(actualDay+'T11:00:00+09:00');
 const validDayRef={...ref,tradingDate:actualDay,sourceUpdatedAt:actualDay+'T06:00:00+09:00',
  receivedAt:actualDay+'T10:59:59+09:00'};
 for(const [cached,at,expected] of [
  [true,()=>new Date(actualDay+'T05:59:59+09:00'),['getNhAuthStatusProxy']],
  [true,()=>new Date(actualDay+'T06:00:00+09:00'),['getNhAuthStatusProxy','getNhNightProbe']],
  [true,actualClock,['getNhAuthStatusProxy','getNhNightProbe']],
  [false,actualClock,['getNhAuthStatusProxy']],
  [true,()=>new Date(actualDay+'T13:00:00+09:00'),['getNhAuthStatusProxy']],
  [true,()=>new Date('2026-11-01T11:00:00+09:00'),['getNhAuthStatusProxy']]
 ]){
  const actions=[],logLines=[];
  assert.equal(await runCentralNhDiagnostic({mode:'daytime',now:at,url,token,log:x=>logLines.push(x),
   request:async(_url,opts)=>{
    const action=opts.body.get('action');actions.push(action);
    assert.ok(expected.includes(action),'never bootstrap or use normal capture route in daytime');
    if(action==='getNhAuthStatusProxy')return {ok:true,json:async()=>({...accepted,tokenCached:cached})};
    assert.equal(opts.body.get('date'),actualDay);
    return {ok:true,json:async()=>({status:'ok',provider:'NH',readOnly:true,bearerExposed:false,
     diagnosticOnly:true,tokenIssued:false,reference:{...validDayRef,receivedAt:at().toISOString()}})};
   }}),true);
  assert.deepEqual(actions,expected);
  assert.match(logLines.join('\n'),expected.length===2?/REFERENCE_VERIFIED/:/attempted":false/);
  assert.doesNotMatch(logLines.join('\n'),/TEST-GAS-ACCESS-TOKEN|351.5|KA016C000/);
 }
}
console.log('NH early-only bounded transport and cached-token daytime readback PASS');
