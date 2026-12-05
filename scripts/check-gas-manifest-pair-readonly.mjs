import assert from 'node:assert/strict';import {inspectManifestPair} from './gas-manifest-pair-readonly.mjs';
const scriptId='mock-script-abcdefghi',deploymentId='mock-depl-abcdefghi',accessToken='fixture_secret_never_printed';
const base={timeZone:'Asia/Seoul',runtimeVersion:'V8',oauthScopes:['https://www.googleapis.com/auth/spreadsheets'],webapp:{access:'MYSELF'}};
const withSheets={...base,dependencies:{enabledAdvancedServices:[{serviceId:'sheets',version:'v4',userSymbol:'Sheets'}]}};
let n=0;
const run=async(fault='')=>{
 let seen=[],reads=0,publishedVersionReads=0;
 const mk=source=>({scriptId,files:[{name:'appsscript',type:'JSON',source:JSON.stringify(source)},{name:'Code',type:'SERVER_JS',source:'function fixture(){}'}]});
 const out=await inspectManifestPair({scriptId,deploymentId,accessToken,fetchImpl:async(url,o)=>{
   const p=new URL(url);seen.push(p.pathname+p.search);
   assert.equal(o.method,'GET');assert.equal(o.redirect,'error');assert.equal(p.origin,'https://script.googleapis.com');
   if(fault==='network')throw Error('fixture_secret_never_printed');
   if(fault==='denied')return {ok:false,status:403};
   if(p.pathname.endsWith('/deployments/'+deploymentId)){
     publishedVersionReads++;
     return {ok:true,json:async()=>({deploymentId, deploymentConfig:{scriptId,manifestFileName:'appsscript',
       versionNumber:fault==='published-changed'&&publishedVersionReads===2?102:101}})};
   }
   if(p.search){assert.equal(p.search,'?versionNumber=101'); return {ok:true,json:async()=>mk(base)};}
   reads++;
   const x=mk(fault==='head-changed'&&reads===2?base:withSheets);
   if(fault==='code-changed')x.files[1].source='function other(){}';
   if(fault==='extra-file')x.files.push({name:'Other',type:'SERVER_JS',source:'private'});
   return {ok:true,json:async()=>x};
 }});
 assert.doesNotMatch(JSON.stringify(out),/fixture_secret|function (fixture|other)|mock-script/);
 assert.equal(out.deployAuthorized,false);assert.equal(out.mode,'READ_ONLY');return {out,seen};
};
const s=await run();assert.equal(s.out.status,'EXACT_SHEETS_V4_ADDITION_REVIEW_ONLY');assert.equal(s.seen.length,5);n++;
for(const [f,r] of [['network','MANIFEST_READ_UNAVAILABLE'],['denied','MANIFEST_READ_ACCESS_REQUIRED'],['published-changed','SOURCE_MOVED_DURING_READ'],
 ['head-changed','SOURCE_MOVED_DURING_READ'],['code-changed','SERVER_SOURCE_DIFF_REQUIRES_SEPARATE_REVIEW'],['extra-file','PROJECT_FILE_SCOPE_UNVERIFIED']]){
 const s=await run(f);assert.equal(s.out.reason,r);n++;
}
console.log(JSON.stringify({mockGetChecks:n,configWrites:0,releaseGateChanged:false,actualManifestPairRead:false}));
