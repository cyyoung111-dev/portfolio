import{createHash}from'node:crypto';import assert from 'node:assert/strict';import{assessSheetsDependencyOnly}from'./gas-manifest-settings-review.mjs';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

// Inspect only the pure guard helpers from checked-in deployment code, never its CLI.
const deploySource = readFileSync(new URL('./deploy-gas.mjs', import.meta.url), 'utf8');
const guardNames = ['sanitizeFiles', 'sameSource', 'assertGasProjectFileSet'];
const guardSources = guardNames.map(name => {
  const pattern = new RegExp(String.raw`^(?:export )?(function ${name}\([^
]*\) \{[\s\S]*?^\})`, 'gm');
  const matches = [...deploySource.matchAll(pattern)];
  assert.equal(matches.length, 1, 'expected exactly one deployment guard: ' + name);
  return matches[0][1];
});
const assertGasProjectFileSet = runInNewContext(
  guardSources.join('\n') + '\nassertGasProjectFileSet', {}, {timeout: 1000});

const manifest={timeZone:'Asia/Seoul',exceptionLogging:'STACKDRIVER',runtimeVersion:'V8',
  dependencies:{libraries:[{userSymbol:'sample',libraryId:'fixture-only',version:'1'}]},
  oauthScopes:['https://www.googleapis.com/auth/spreadsheets','https://www.googleapis.com/auth/script.external_request'],
  webapp:{executeAs:'USER_DEPLOYING',access:'MYSELF'}};
const added=structuredClone(manifest);
const service={userSymbol:'Sheets',version:'v4',serviceId:'sheets'};
added.dependencies.enabledAdvancedServices=[service];
const serialize=o=>typeof o==='string'?o:JSON.stringify(o);
const hash=s=>createHash('sha256').update(s.replace(/\r\n/g,'\n')).digest('hex');
const review=(before,head,claims={})=>{
 const publishedSource=serialize(before),headSource=serialize(head);
 return assessSheetsDependencyOnly({publishedSource,headSource,expectedPublishedSha:hash(publishedSource),
   expectedHeadSha:hash(headSource),...claims});
};
const bundle=m=>[{name:'appsscript',type:'JSON',source:serialize(m)},{name:'Code',type:'SERVER_JS',source:'// synthetic existing source'}];
let n=0;function test(_name,f){f();n++;}
test('exact existing deployed manifest passes current real gate',()=>assert.equal(assertGasProjectFileSet(bundle(manifest),'Code',bundle(manifest)),true));
test('real current gate intentionally refuses exact dependency-only change',()=>assert.throws(()=>assertGasProjectFileSet(bundle(added),'Code',bundle(manifest)),/GAS_PROJECT_MANIFEST_DRIFT/));
test('exact Sheets addition classified but never authorized for deploy',()=>{
 const x=review(manifest,added);assert.equal(x.status,'EXACT_SHEETS_V4_ADDITION_REVIEW_ONLY');assert.equal(x.deployAuthorized,false);
 assert.ok(Object.values(x.unchanged).every(Boolean));
});
test('adding first dependency object works',()=>{
 const base=structuredClone(manifest);delete base.dependencies;const next=structuredClone(base);next.dependencies={enabledAdvancedServices:[service]};
 assert.equal(review(base,next).status,'EXACT_SHEETS_V4_ADDITION_REVIEW_ONLY');
});
test('existing Drive and empty arrays are preserved without reorder',()=>{
 const old=structuredClone(manifest);old.dependencies.enabledAdvancedServices=[{userSymbol:'Drive',version:'v3',serviceId:'drive'}];
 const next=structuredClone(old);next.dependencies.enabledAdvancedServices.push(service);
 assert.equal(review(old,next).status,'EXACT_SHEETS_V4_ADDITION_REVIEW_ONLY');
});
test('identical service already in both',()=>assert.equal(review(added,added).status,'NO_MANIFEST_CHANGE'));
test('formatting only reviewed separately',()=>assert.equal(review(added,JSON.stringify(added,null,2)).status,'FORMATTING_ONLY_REVIEW'));
for(const edit of [
 x=>x.oauthScopes.push('https://www.googleapis.com/auth/drive'),
 x=>x.oauthScopes.reverse(),
 x=>x.webapp.access='ANYONE',
 x=>x.webapp.executeAs='USER_ACCESSING',
 x=>x.runtimeVersion='DEPRECATED_ES5',
 x=>x.timeZone='Etc/UTC',
 x=>x.dependencies.libraries[0].version='2',
 x=>x.exceptionLogging='NONE',
 x=>x.dependencies.newDependency={},
 x=>delete x.dependencies.libraries,
 x=>x.urlFetchWhitelist=['https://example.com/']
])test('unrelated setting blocked',()=>{const z=structuredClone(added);edit(z);const r=review(manifest,z);assert.equal(r.reason,'UNRELATED_MANIFEST_CHANGE');assert.equal(r.deployAuthorized,false);});
for(const edit of [x=>x.version='v3',x=>x.userSymbol='Sheet',x=>x.serviceId='drive',x=>x.extras='x']){
 test('wrong identifier, type, extra field or API version',()=>{const z=structuredClone(added);edit(z.dependencies.enabledAdvancedServices[0]);assert.equal(review(manifest,z).reason,'NOT_EXACT_SHEETS_V4_ADDITION');});
}
test('new Drive service alongside named Sheets blocked',()=>{
 const x=structuredClone(added);x.dependencies.enabledAdvancedServices.push({userSymbol:'Drive',serviceId:'drive',version:'v3'});
 assert.equal(review(manifest,x).reason,'OTHER_SERVICE_CHANGES');
});
test('stale HEAD or deployed hash cannot pass',()=>{
 assert.equal(review(manifest,added,{expectedHeadSha:'wrong'}).reason,'IMMUTABLE_SOURCE_PAIR_UNVERIFIED');
 assert.equal(review(manifest,added,{expectedPublishedSha:'wrong'}).reason,'IMMUTABLE_SOURCE_PAIR_UNVERIFIED');
});
test('duplicate plain or escaped manifest keys block',()=>{
 assert.equal(review(manifest,'{"timeZone":"UTC","timeZone":"Asia/Seoul"}').reason,'DUPLICATE_MANIFEST_KEY');
 assert.equal(review(manifest,'{"x":{"webapp":1,"we\\u0062app":2}}').reason,'DUPLICATE_MANIFEST_KEY');
});
test('modified existing Sheets service cannot use an addition path',()=>{
 const x=structuredClone(added);x.dependencies.enabledAdvancedServices[0].version='v5';
 assert.equal(review(added,x).reason,'EXISTING_SHEETS_SERVICE_DIFF_NOT_ADDITION');
});
test('duplicate advanced names are rejected',()=>{
 const x=structuredClone(added);x.dependencies.enabledAdvancedServices.push({...service});
 assert.equal(review(manifest,x).reason,'MANIFEST_ADVANCED_SERVICE_DUPLICATE');
});
test('unsafe prototype and interrupted JSON do not parse into approval',()=>{
 assert.equal(review(manifest,'{"__proto__":{}}').reason,'UNSAFE_MANIFEST_KEY');
 assert.equal(review(manifest,'{').status,'BLOCKED');
});
test('large, rounded, exponent, and signed-zero numbers cannot mask unrelated changes',()=>{
 for (const atom of ['9007199254740993','1e400','1.0000000000000001','-0']){
  const raw=JSON.stringify({...added,unknownNumericSetting:'fixture'}).replace('"fixture"',atom);
  assert.equal(review(manifest,raw).reason,'MANIFEST_UNSUPPORTED_NUMBER');
 }
});
test('safe integer setting drift is blocked and a preserved safe integer is accepted',()=>{
 assert.equal(review({...manifest,numericSetting:1},{...added,numericSetting:2}).reason,'UNRELATED_MANIFEST_CHANGE');
 assert.equal(review({...manifest,numericSetting:1},{...added,numericSetting:1}).status,'EXACT_SHEETS_V4_ADDITION_REVIEW_ONLY');
});
console.log(JSON.stringify({tests:n,exactProductionGateReproduced:true,serviceOnlyClassified:true,unsafeDiffsDenied:true,liveApiCalls:0,deployAuthorized:false}));
