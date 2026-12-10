import assert from 'node:assert/strict';
import test from 'node:test';
import {preflightOperatingAppData} from './live-preflight.mjs';

function fixture(twoEntryPoints=false){
 const repo='cyyoung111-dev/portfolio', scriptId='fixture-script-id', deploymentId='fixture-deploy-id';
 const url='https://script.google.com/macros/s/'+deploymentId+'/exec';
 const env={GITHUB_REPOSITORY:repo,GITHUB_REF:'refs/heads/main',GITHUB_EVENT_NAME:'workflow_dispatch',
  GITHUB_RUN_ATTEMPT:'1',GITHUB_WORKFLOW_REF:repo+'/.github/workflows/snapshot-stage-live-preflight.yml@refs/heads/main',
  GITHUB_SHA:'a'.repeat(40),GAS_SCRIPT_ID:scriptId,GAS_DEPLOYMENT_ID:deploymentId,GAS_WEB_APP_URL:url};
 const endpoint={deploymentId,deploymentConfig:{scriptId,manifestFileName:'appsscript',versionNumber:376},
  entryPoints:[{entryPointType:'WEB_APP',webApp:{url}},...(twoEntryPoints?[{entryPointType:'EXECUTION_API'}]:[])]};
 const calls=[];
 const run=()=>preflightOperatingAppData({env,verifyMain(){},exchange:()=> 'fixture-secret',
  build:()=>({source:'fixture-source'}),inspect:opts=>{
   assert.equal(opts.version,376);assert.equal(opts.source,'fixture-source');return {normalizedSourceSha:'c'.repeat(64)};
  },fetchImpl:async(path,opts)=>{
    assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');assert.ok(!path.includes('fixture-secret'));
    calls.push(path);return {ok:true,json:()=>path.includes('/deployments/')?endpoint:{scriptId,files:[]}};
  }});
 return {env,calls,run};
}
test('protected AppData workflow only GETs exact release pair and never claims the writer fence',async()=>{
 const f=fixture();const r=await f.run();
 assert.equal(f.calls.length,4);
 assert.equal(r.status,'APPDATA_RELEASE_PACKAGE_VALIDATED_READ_ONLY');
 assert.equal(r.liveWriterFenceVerified,false);
 assert.equal(r.serverInstallStarted,false);
});
test('workflow from branch and execution-API deployment are refused without attempting mutation',async()=>{
 const f=fixture();f.env.GITHUB_REF='refs/heads/unreviewed';
 await assert.rejects(f.run,/APPDATA_UNTRUSTED_WORKFLOW/);assert.deepEqual(f.calls,[]);
 const x=fixture(true);
 await assert.rejects(x.run,/APPDATA_DEPLOYMENT_DRIFT/);assert.equal(x.calls.length,1);
});
