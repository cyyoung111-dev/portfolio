// Review-only server adapter. No hosting, credentials, production URL, or auto deploy.
const parseUrl=s=>{try{return new URL(s);}catch{return null;}};
const normal=u=>u&&u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash;
const keyRE=/^[a-z0-9][a-z0-9-]{7,62}$/;
const allowed={
  readStoredPriceLookup:['date'],
  readPortfolioLedgerDigest:['expectedDigest','projection'],
  getPortfolioSyncReceipt:['data','rebuildFrom','explicitEmpty','tradeLedgerProtocolVersion','intents',
    'expectedLedgerRevision','kind','operationId','includePartialReason'],
};
const bodyCap=800000, responseCap=180000;
function unique(params){const seen=new Set;for(const [k] of params){if(seen.has(k))return false;seen.add(k);}return true;}
async function boundedBody(stream,max){
  if(!stream)return '';
  const reader=stream.getReader(), decoder=new TextDecoder('utf-8',{fatal:true});
  let bytes=0,s='';
  try{
    for(;;){
      const {value,done}=await reader.read();if(done)return s+decoder.decode();
      bytes+=value.byteLength;if(bytes>max)throw Error('BODY_LIMIT');
      s+=decoder.decode(value,{stream:true});
    }
  }catch(e){await reader.cancel().catch(()=>{});throw e;}
}
function googleResponseTicket(value){
  const u=parseUrl(value);
  // This is Google's one-time response object only, never a destination chosen by a caller.
  if(!normal(u)||u.origin!=='https://script.googleusercontent.com'||u.pathname!=='/macros/echo'
    ||!unique(u.searchParams)||[...u.searchParams.keys()].sort().join(',')!=='lib,user_content_key'
    ||!u.searchParams.get('lib')||!u.searchParams.get('user_content_key')||u.href.length>8192)return null;
  return u.href;
}
export function buildReadOnlyGateway({clientOrigin,edgeOrigin,key,upstreamUrl,legacyWriterUrl,authHeaders,fetchImpl=fetch}){
  const c=parseUrl(clientOrigin),e=parseUrl(edgeOrigin),u=parseUrl(upstreamUrl),w=parseUrl(legacyWriterUrl);
  if(![c,e,u,w].every(normal)||c.origin!==clientOrigin||e.origin!==edgeOrigin||c.origin===e.origin
    ||!keyRE.test(key)||u.origin!=='https://script.google.com'||u.search||u.href!==upstreamUrl
    ||!/^\/macros\/s\/[A-Za-z0-9_-]{30,180}\/exec$/.test(u.pathname)
    ||w.origin!=='https://script.google.com'||w.search||w.href!==legacyWriterUrl
    ||!/^\/macros\/s\/[A-Za-z0-9_-]{30,180}\/exec$/.test(w.pathname)||w.href===u.href||typeof authHeaders!=='function')
    throw Error('INVALID_GATEWAY_BINDING');
  const path='/portfolio/read/'+key;
  return async function readGateway(req){
    const parsed=parseUrl(req.url), origin=req.headers.get('origin');
    const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Origin'};
    if(origin===c.origin)headers['Access-Control-Allow-Origin']=origin;
    const err=(status,code)=>new Response(JSON.stringify({status:'error',errorCode:code}),{status,headers});
    if(!normal(parsed)||parsed.origin!==e.origin||parsed.pathname!==path||origin!==c.origin)
      return err(403,'READ_ROUTE_NOT_ALLOWED');
    if(req.method==='OPTIONS'&&!parsed.search){
      const m=req.headers.get('access-control-request-method'),h=req.headers.get('access-control-request-headers');
      if(!['GET','POST'].includes(m)||h?.split(',').some(v=>v.trim().toLowerCase()!=='content-type'))
        return err(403,'READ_ROUTE_NOT_ALLOWED');
      return new Response(null,{status:204,headers:{...headers,'Access-Control-Allow-Methods':'GET, POST','Access-Control-Allow-Headers':'Content-Type'}});
    }
    let form, initial=u.href, opts={redirect:'manual',credentials:'omit',cache:'no-store'};
    try{
      if(req.method==='GET'){
        form=parsed.searchParams;
        if(!unique(form)||[...form.keys()].sort().join(',')!=='action,deploymentKey'
          ||form.get('action')!=='capabilities'||form.get('deploymentKey')!==key)return err(400,'INVALID_REQUEST');
        initial+='?'+form.toString();
      }else if(req.method==='POST'){
        if(parsed.search||!/^application\/x-www-form-urlencoded(?:;\s*charset=utf-8)?$/i.test(req.headers.get('content-type')||''))
          return err(400,'INVALID_REQUEST');
        form=new URLSearchParams(await boundedBody(req.body,bodyCap));
        const action=form.get('action');
        if(!unique(form)||form.get('deploymentKey')!==key||!Object.hasOwn(allowed,action)
          ||!form.get('accessToken')||form.get('accessToken').length>512
          ||[...form.keys()].some(k=>!['action','deploymentKey','accessToken',...allowed[action]].includes(k))
          ||(action==='getPortfolioSyncReceipt'&&(form.get('includePartialReason')!=='1'
            ||!['syncTrades','syncTradesV2','syncHoldings'].includes(form.get('kind')))))return err(400,'INVALID_REQUEST');
        opts={...opts,method:'POST',body:form.toString()};
      }else return err(405,'INVALID_METHOD');
    }catch(_){return err(400,'INVALID_REQUEST');}
    try{
      // Auth integration is intentionally an injected, separately approved dependency.
      // It never receives caller payload and must only authenticate the one private deployment.
      const auth=await authHeaders();
      if(!auth||typeof auth.authorization!=='string'||!/^Bearer [A-Za-z0-9._~-]{6,8192}$/.test(auth.authorization))
        return err(503,'PRIVATE_UPSTREAM_NOT_AUTHORIZED');
      opts.headers={Authorization:auth.authorization,...(req.method==='POST'?{'Content-Type':'application/x-www-form-urlencoded'}:{})};
      opts.signal=AbortSignal.timeout(12000);
      let response=await fetchImpl(initial,opts);
      if(response.status===302||response.status===303){
        const location=googleResponseTicket(response.headers.get('location'));
        if(!location)return err(502,'INVALID_PROVIDER_REDIRECT');
        await response.body?.cancel().catch(()=>{});
        // Never replay a POST, token, cookie, Origin, or Authorization to another host.
        response=await fetchImpl(location,{method:'GET',redirect:'error',credentials:'omit',cache:'no-store',signal:opts.signal});
      }
      if(!response.ok||response.redirected||!/^application\/json(?:;|$)/i.test(response.headers.get('content-type')||''))
        return err(502,'INVALID_PROVIDER_RESPONSE');
      const x=JSON.parse(await boundedBody(response.body,responseCap));
      if(x?.routeProtocol!=='portfolio-isolated-read-v1'||x.deploymentKey!==key||!['ok','error'].includes(x.status))
        return err(502,'INVALID_PROVIDER_VERSION');
      return new Response(JSON.stringify(x),{status:200,headers});
    }catch(_){return err(502,'READ_UNAVAILABLE');}
  };
}
