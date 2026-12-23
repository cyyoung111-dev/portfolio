import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const repoRoot=process.cwd(),webRoot=path.join(repoRoot,'src/web'),indexPath=path.join(webRoot,'index.html');
const failOnUnreferenced=process.argv.includes('--fail-on-unreferenced');
const allowedUnreferencedJs=new Set(['src/web/sw.js','src/web/domain/market/market_briefing_qc.js','src/web/domain/market/market_briefing_continuity.js','src/web/domain/market/market_briefing_master.js','src/web/domain/market/market_briefing_adapters.js','src/web/domain/market/market_briefing_kis_wire.js','src/web/domain/market/market_briefing_kis_ingest.js','src/web/domain/market/market_briefing_snapshot_store.js','src/web/domain/market/morning_briefing_readiness.js','src/web/domain/market/market_briefing_operational_gate.js','src/web/domain/market/market_briefing_provider_normalizer.js','src/web/domain/market/market_briefing_provider_collector.js','src/web/domain/market/market_briefing_runtime_store.js','src/web/domain/market/market_briefing_runtime.js']);
const fail=msg=>{console.error(`❌ ${msg}`);process.exitCode=1;},warn=msg=>console.warn(`⚠️  ${msg}`),ok=msg=>console.log(`✅ ${msg}`);
if(!fs.existsSync(indexPath)){fail('src/web/index.html not found');process.exit(process.exitCode??1);}const html=fs.readFileSync(indexPath,'utf8'),scriptRe=/<script\s+defer\s+src="([^"]+)"\s*><\/script>/g,srcs=[];let m;while((m=scriptRe.exec(html))!==null)srcs.push(m[1]);if(srcs.length===0)fail('No deferred script tags found in src/web/index.html');const localSrcs=srcs.filter(s=>!/^https?:\/\//.test(s)),normalizedLocalSrcs=localSrcs.map(s=>s.split('?')[0]),missing=normalizedLocalSrcs.filter(s=>!fs.existsSync(path.join(webRoot,s)));if(missing.length>0)for(const p of missing)fail(`Missing include target: src/web/${p}`);if(missing.length===0)ok(`All local includes exist (${normalizedLocalSrcs.length} files)`);
const collect=dir=>{const out=[];if(!fs.existsSync(dir))return out;const stack=[dir];while(stack.length){const cur=stack.pop();for(const ent of fs.readdirSync(cur,{withFileTypes:true})){const full=path.join(cur,ent.name);if(ent.isDirectory())stack.push(full);else if(ent.isFile()&&ent.name.endsWith('.js'))out.push(full);}}return out;};const allJs=collect(webRoot),hashMap=new Map();for(const f of allJs){const hash=crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex'),rel=path.relative(repoRoot,f).replace(/\\/g,'/');if(!hashMap.has(hash))hashMap.set(hash,[]);hashMap.get(hash).push(rel);}const duplicateGroups=[...hashMap.values()].filter(g=>g.length>1);if(duplicateGroups.length>0){for(const group of duplicateGroups)warn(`Duplicate-content JS files:\n  - ${group.join('\n  - ')}`);fail(`Found ${duplicateGroups.length} duplicate-content group(s)`);}else ok('No duplicate-content JS files detected under src/web');const loadedSet=new Set(normalizedLocalSrcs.map(s=>path.join('src/web',s).replace(/\\/g,'/'))),unreferenced=allJs.map(f=>path.relative(repoRoot,f).replace(/\\/g,'/')).filter(rel=>!loadedSet.has(rel)&&!allowedUnreferencedJs.has(rel));if(unreferenced.length>0){warn(`Unreferenced JS files from index.html includes: ${unreferenced.length}`);for(const rel of unreferenced)warn(`  - ${rel}`);if(failOnUnreferenced)fail('Unreferenced JS files detected in strict mode');}if(process.exitCode&&process.exitCode!==0)process.exit(process.exitCode??1);ok('Web structure check passed');


// check market briefing cache coherency: runtime dependency changes must reach browser entrypoint.
const briefingRelease='20261027-3';
const bootstrapPath=path.join(webRoot,'app/bootstrap.js'),swPath=path.join(webRoot,'sw.js');
const bootstrap=fs.readFileSync(bootstrapPath,'utf8'),sw=fs.readFileSync(swPath,'utf8');
for(const file of ['market_briefing_operational_gate.js','market_briefing_provider_collector.js']){
  if(!bootstrap.includes(`domain/market/${file}?v=${briefingRelease}`))fail(`Stale market briefing runtime include: ${file}`);
}
// Bootstrap contains app mode guards as well as briefing runtime includes;
// its own cache revision may advance independently of the briefing modules.
const bootstrapInclude=html.match(/app\/bootstrap\.js\?v=(\d{8}-\d+)/)?.[1];
if(!bootstrapInclude||!sw.includes(`'./app/bootstrap.js?v=${bootstrapInclude}'`))fail('Stale index/bootstrap precache reference');
const swCacheRelease=sw.match(/const CACHE_NAME\s*=\s*'portfolio-cache-(\d{8}-\d+)'/)?.[1];
if(!swCacheRelease)fail('Missing versioned service worker cache name');
if(!html.includes(`sw.js?v=${swCacheRelease}`))fail('Stale service worker registration');
if(!sw.includes(`portfolio-cache-${swCacheRelease}`))fail('Stale service worker cache name');
// Version both changed mobile CSS layers: cached legacy media rules must
// never outlive the deployed unified styles on installed mobile PWAs.
const mobileResponsiveAsset=html.match(/<link rel="stylesheet" href="(styles\/responsive\.css\?v=\d{8}-\d+)">/);
if(!mobileResponsiveAsset)fail('Missing versioned responsive viewer stylesheet');
else if(!sw.includes("'./"+mobileResponsiveAsset[1]+"'"))
  fail('Responsive CSS version drift between viewer HTML and PWA precache');
const unifiedCssTag=html.match(/<link rel="stylesheet" href="(styles\/ui-unified\.css\?v=\d{8}-\d+)">/);
if(!unifiedCssTag) fail('Unified viewer stylesheet missing or unversioned');
else {
  const uiPath=unifiedCssTag[1];
  if(!fs.existsSync(path.join(webRoot,uiPath.split('?')[0])))
    fail('Unified viewer stylesheet file missing');
  if(!sw.includes("'./"+uiPath+"'"))
    fail('Unified viewer stylesheet not aligned with offline PWA precache');
  const typographyIndex=html.indexOf('styles/typography-roles.css?v=');
  const unifiedIndex=html.indexOf(uiPath);
  if(typographyIndex<0 || unifiedIndex<=typographyIndex)
    fail('Unified visual overrides must load after typography/density rules');
}
// UI rollout must never pin one settings_fetch URL in HTML while offline
// PWA precache continues to serve a different source revision.
const pricePollVersion=html.match(/<script defer src="(features\/settings\/settings_fetch\.js\?v=[^"]+)"/); 
if(!pricePollVersion)fail('Missing versioned price polling script in viewer HTML');
else if(!sw.includes(`'./${pricePollVersion[1]}'`))fail('Stale price polling asset in offline PWA cache');
if(process.exitCode&&process.exitCode!==0)process.exit(process.exitCode);
ok('Market briefing bootstrap, dynamic module and service worker release versions aligned');
