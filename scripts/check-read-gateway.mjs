import assert from 'node:assert/strict';
import {buildReadOnlyGateway} from './read-gateway.mjs';

const origin='https://portfolio-fixture.invalid',edge='https://portfolio-read-fixture.invalid',key='fixture-release-777';
const upstream='https://script.google.com/macros/s/'+('A'.repeat(45))+'/exec';
const legacy=upstream.replace('A'.repeat(45),'B'.repeat(45)), url=edge+'/portfolio/read/'+key;
const ticket='https://script.googleusercontent.com/macros/echo?user_content_key=fake-ticket&lib=fixture';
const combo=JSON.stringify({status:'ok',routeProtocol:'portfolio-isolated-read-v1',deploymentKey:key,rows:[]});
const auth='Bearer fixture-oauth-token';
const intent=new URLSearchParams({action:'readStoredPriceLookup',date:'2026-12-08',deploymentKey:key,accessToken:'fixture-user-token'});
const response=(s=combo)=>new Response(s,{headers:{'Content-Type':'application/json'}});
function rig(mode='good'){
  const calls=[];
  const gateway=buildReadOnlyGateway({key,clientOrigin:origin,edgeOrigin:edge,upstreamUrl:upstream,legacyWriterUrl:legacy,
    authHeaders:async()=>mode==='noAuth'?null:{authorization:auth},fetchImpl:async(dest,opts)=>{
      calls.push({dest,opts});
      if(dest===upstream||dest.startsWith(upstream+'?')){
        if(mode==='direct')return response();
        const redirects={other:'https://evil.invalid/echo?user_content_key=fake&lib=x',
          googleOther:'https://script.googleusercontent.com/private?user_content_key=fake&lib=x',
          spoof:ticket.replace('.com/','.com@other.invalid/'),write:legacy,
          authFlow:'https://accounts.google.com/signin',duplicate:ticket+'&lib=x'};
        return new Response(null,{status:mode==='status307'?307:302,headers:{location:redirects[mode]??ticket}});
      }
      assert.equal(dest,ticket);
      if(mode==='loop')return new Response(null,{status:302,headers:{location:legacy}});
      if(mode==='wrongVersion')return response(combo.replace(key,'foreign-key'));
      if(mode==='tooLarge')return response(' '.repeat(180001));
      if(mode==='nonjson')return new Response('<html>Login</html>',{headers:{'Content-Type':'text/html'}});
      return response();
    }});
  const post=(body=intent.toString(), extra={})=>gateway(new Request(extra.url??url,{method:'POST',
    body,headers:{Origin:extra.origin??origin,'Content-Type':extra.type??'application/x-www-form-urlencoded'}}));
  return {gateway,calls,post};
}
let n=0;
for(const mode of ['good','direct']){
  const x=rig(mode),a=await x.post();
  assert.equal(a.status,200);assert.equal(a.headers.get('access-control-allow-origin'),origin);
  assert.equal(x.calls[0].dest,upstream);assert.equal(x.calls[0].opts.method,'POST');
  assert.equal(x.calls[0].opts.redirect,'manual');assert.equal(x.calls[0].opts.headers.Authorization,auth);
  assert.equal(new URLSearchParams(x.calls[0].opts.body).get('accessToken'),'fixture-user-token');
  assert.equal(x.calls.length,mode==='good'?2:1);
  if(mode==='good'){
    const f=x.calls[1];assert.equal(f.opts.method,'GET');assert.equal(f.opts.redirect,'error');
    assert.equal(f.opts.credentials,'omit');assert.equal(f.opts.headers,undefined);assert.equal(f.opts.body,undefined);
  }
  assert.equal(x.calls.some(y=>y.dest===legacy),false);n++;
}
{
  const x=rig();const r=await x.gateway(new Request(url+'?action=capabilities&deploymentKey='+key,{headers:{Origin:origin}}));
  assert.equal(r.status,200);assert.equal(x.calls[0].opts.body,undefined);assert.ok(!x.calls[0].dest.includes('accessToken'));n++;
}
for(const mode of ['other','googleOther','spoof','write','status307','authFlow','duplicate','loop','wrongVersion','tooLarge','nonjson','noAuth']){
  const x=rig(mode),r=await x.post();assert.ok(r.status>=400,mode);
  assert.equal(x.calls.length,['loop','wrongVersion','tooLarge','nonjson'].includes(mode)?2:mode==='noAuth'?0:1,mode);
  assert.equal(x.calls.some(y=>y.dest===legacy),false);n++;
}
for(const [body,extra] of [
  [intent.toString(),{origin:'https://wrong.invalid'}],[intent.toString(),{url:url+'?writer='+legacy}],
  [intent.toString(),{type:'application/json'}],[intent.toString().replace(key,'foreign-release'),{}],
  [intent.toString()+'&action=saveSettings',{}],[intent.toString().replace('readStoredPriceLookup','syncTradesV2'),{}],
  [intent.toString()+'&x='+('a'.repeat(800000)),{}],
]){
  const x=rig(),r=await x.post(body,extra);assert.ok(r.status>=400);assert.equal(x.calls.length,0);n++;
}
assert.throws(()=>buildReadOnlyGateway({clientOrigin:origin,edgeOrigin:edge,key,upstreamUrl:legacy,legacyWriterUrl:legacy,authHeaders:async()=>null}),/INVALID_GATEWAY_BINDING/);n++;
console.log('FIXED_READ_GATEWAY_REVIEW_PASS cases='+n+' productionCalls=0');
