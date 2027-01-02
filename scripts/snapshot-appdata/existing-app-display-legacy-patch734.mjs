// Offline v378 exact deployed source patch, never edits or deploys by itself.
import fs from 'node:fs';
export function patchLegacyDisplay734(source,bridge=fs.readFileSync(new URL('./existing-app-display-legacy734.gs.txt',import.meta.url),'utf8')){
 const normalized=source.replace(/\r\n/g,'\n');
 if(!normalized.includes("if (_issue734LegacyReadOnlyMode_()) return _issue734LegacyReadDispatch_(params,\"POST\");")||
    !normalized.includes("if (!_issue507GateInside_) return jsonError('LEGACY_READ_ONLY_NOT_ADMITTED');"))throw Error('LEGACY_V378_READ_FENCE_REQUIRED');
 const old='  if(p.action==="getPortfolioSyncReceipt")return method==="POST"';
 const dispatch="    switch(p.action) {\n      case 'getBootstrap': out=handleGetBootstrap();break;";
 const replaceOnce=(s,a,b)=>{if(s.split(a).length!==2)throw Error('LEGACY_EXACT_ANCHOR');return s.replace(a,b);};
 if(normalized.includes('getOperatingProjection734')||normalized.includes('function _issue734ReadConfirmedAppDisplay_'))throw Error('LEGACY_ALREADY_PATCHED');
 let result=replaceOnce(normalized,old,'  if(p.action==="getOperatingProjection734")return method==="POST";\n'+old);
 result=replaceOnce(result,dispatch,"    switch(p.action) {\n      case 'getOperatingProjection734': return _issue734ReadConfirmedAppDisplay_(p);\n      case 'getBootstrap': out=handleGetBootstrap();break;");
 return result+'\n'+bridge;
}
