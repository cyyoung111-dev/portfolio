import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const h=fs.readFileSync('src/web/index.html','utf8'),sw=fs.readFileSync('src/web/sw.js','utf8'),m=JSON.parse(fs.readFileSync('docs/muse-candidate/WEB_RELEASE_ASSETS_20261226.json','utf8'));
const release=sw.match(/const CACHE_NAME = 'portfolio-cache-(\d{8}-\d+)'/)?.[1];
const versionNumber=v=>{const [d,n]=v.split('-').map(Number);return d*1000+n;};
assert(release&&versionNumber(release)>=versionNumber(m.minimumRelease));
assert(h.includes(`sw.js?v=${release}`));
for(const f of m.changedAssets){
 const tag=h.match(new RegExp(f.replace(/[.*+?^$${}()|[\]\\]/g,'\\$&')+'\\?v=(\\d{8}-\\d+)'));
 assert(tag&&versionNumber(tag[1])>=versionNumber(m.minimumRelease),f+' stale HTML version');
 assert(sw.includes(`'./${f}?v=${tag[1]}'`),f+' missing matching precache asset');
}
const eventHandlers={},removed=[],cacheNames=['portfolio-cache-20261226-4','portfolio-cache-'+release,'sea-dominion-cache','unrelated-app-cache'];
const self={addEventListener:(k,fn)=>{eventHandlers[k]=fn;},clients:{claim:()=>Promise.resolve()},skipWaiting:()=>{},location:{origin:'https://fixture.invalid'}};
vm.runInNewContext(sw,{self,caches:{keys:()=>Promise.resolve(cacheNames),delete:k=>{removed.push(k);return Promise.resolve(true);}},URL});
let promise;eventHandlers.activate({waitUntil:p=>{promise=p;}});await promise;assert.deepEqual(removed,['portfolio-cache-20261226-4']);
let intercepted=false;eventHandlers.fetch({request:{method:'POST',url:'https://fixture.invalid/write'},respondWith(){intercepted=true;}});assert.equal(intercepted,false);
eventHandlers.fetch({request:{method:'GET',url:'https://script.google.com/macros/s/fixture/exec'},respondWith(){intercepted=true;}});assert.equal(intercepted,false);
console.log(`MUSE release: ${m.changedAssets.length}/${m.changedAssets.length} asset revisions; service-worker cache isolation and write/external bypass PASS`);
