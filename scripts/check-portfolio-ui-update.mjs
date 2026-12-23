import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const web = rel => fs.readFileSync('src/web/' + rel, 'utf8');
const index = web('index.html');
const worker = web('sw.js');
assert.doesNotMatch(index, /xlsx\.full\.min\.js/);
assert.doesNotMatch(worker, /xlsx\.full\.min\.js/);

const fetched = [];
let toast;
const loader = web('core/core_ui.js').split('// 필터 버튼 클래스 헬퍼')[0];
const ctx = vm.createContext({
  window:{}, setTimeout, clearTimeout, showToast:text=>{toast=text;},
  document:{
    createElement:()=>({remove(){this.removed=true;}}),
    head:{appendChild:node=>fetched.push(node)},
  },
});
vm.runInContext(loader,ctx);
assert.equal(fetched.length,0,'starting the app must not fetch Excel');
const first=ctx.loadPortfolioXlsx(), concurrent=ctx.loadPortfolioXlsx();
assert.equal(first,concurrent);
assert.equal(fetched.length,1);
assert.match(fetched[0].integrity,/^sha384-[A-Za-z0-9+/]+$/);
assert.equal(fetched[0].crossOrigin,'anonymous');
const firstOutcome=assert.rejects(first,/엑셀 기능을 불러오지 못했습니다/);
fetched[0].onerror();
await firstOutcome;
assert.equal(fetched[0].removed,true);
const retry=ctx.loadPortfolioXlsxForAction();
assert.equal(fetched.length,2);
fetched[1].onload(); // A successful fetch with no library global must fail closed.
assert.equal(await retry,null);
assert.match(toast,/연결을 확인/);
const final=ctx.loadPortfolioXlsx();
const mock={utils:{},read(){},writeFile(){}};
ctx.window.XLSX=mock;
fetched[2].onload();
assert.equal(await final,mock);
assert.equal(await ctx.loadPortfolioXlsx(),mock);
assert.equal(fetched.length,3,'once loaded, no duplicate download');

for (const [file,name] of [
 ['views/views_plan_export.js','exportPortfolioExcel'],
 ['views/views_asset_schedule_data.js','downloadScheduleTemplate'],
 ['features/master/stock/mgmt_stock.js','smCsvDownloadTemplate'],
 ['features/master/stock/mgmt_stock.js','parseUploadFile'],
 ['features/master/sector/mgmt_sector.js','secCsvDownloadTemplate'],
 ['features/management/mgmt_editor.js','downloadFundNavTemplate'],
 ['features/management/mgmt_editor.js','handleFundNavImportFile'],
]) {
  const text=web(file), start=text.indexOf('async function '+name+'(');
  assert.ok(start>=0,name);
  const section=text.slice(start).split(/\n(?:async )?function /)[0];
  assert.ok(/await loadPortfolioXlsx(?:ForAction)?\(\)/.test(section),name);
}

const settings=web('features/settings/settings.js'), pricing=web('features/settings/settings_fetch.js');
const versions=pricing.slice(pricing.indexOf('const EXPECTED_GAS_VERSION'),pricing.indexOf('async function autoLoadPrices'));
const bootstrap='async function bootstrapGsheetSettings'+settings.split('async function bootstrapGsheetSettings')[1].split('\nasync function ')[0];
for (const [version,warning] of [['9.318',false],['9.310',false],['9.319',false],['9.320',false],['9.321',false],['9.322',true],['9.321-dev',true]]) {
 const toasts=[];
 const context=vm.createContext({window:{_lastGasVersion:version},GSHEET_API_URL:'fixture',
  _gsBootRestored:false,_gsBootPromise:null,getGsheetConnectionGeneration:()=>1,
  loadSettings:async()=>true,isGsheetConnectionCurrent:()=>true,
  showToast:message=>toasts.push(message),console:{warn:()=>{}}});
 vm.runInContext(versions+bootstrap,context);
 assert.equal(await vm.runInContext('bootstrapGsheetSettings()',context),true);
 assert.equal(toasts.length,warning?1:0,version);
}
console.log('PORTFOLIO_UPDATE_UI_PASS optional Excel, no duplicate loads, safe retry, all entry points, and verified GAS version');

/* Issue #734: owner-only GAS navigation is not the legacy form/GET API.
 * Test the real module with an isolated DOM/localStorage, including hostile
 * URLs, persisted mode on re-entry, offline state, and no legacy requests. */
const ownerSource = web('features/settings/settings_net.js');
const ownerKey = 'portfolio_owner_operating_read_v1';
const fixture = 'https://script.google.com/macros/s/AAAAAAAAAAAAAAAAAAAA/exec';
const validOwner = fixture + '?view=portfolio';
const ids = ['owner-operating-panel','owner-operating-details','owner-operating-url','owner-operating-open',
  'owner-operating-status','owner-operating-save','owner-operating-legacy','owner-operating-apply'];
function ownerFixture(storage = new Map(), offline = false, failStorage = false) {
 const elem = () => ({ attrs:{}, handlers:{}, value:'',hidden:false,open:false,textContent:'',
  setAttribute(k,v){this.attrs[k]=v;}, removeAttribute(k){delete this.attrs[k];},
  addEventListener(k,v){this.handlers[k]=v;} });
 const dom = Object.fromEntries(ids.map(id=>[id,elem()]));
 const body=elem(), old={inert:false};
 let requests=0;
 const ctx=vm.createContext({URL,URLSearchParams,console,window:{
  navigator:{onLine:!offline},addEventListener(){},
  localStorage:{getItem:k=>storage.get(k)??null,setItem(k,v){if(failStorage)throw Error('quota');storage.set(k,v);}}
 },document:{getElementById:k=>dom[k],body,querySelector:()=>old},
 fetch(){requests++;throw Error('unexpected network');}});
 vm.runInContext(ownerSource,ctx);
 return {ctx,dom,body,old,storage,requests:()=>requests};
}
const ownerStore = new Map([['legacy_data','keep'],['gsheet_access_token','never-touch']]);
let owner = ownerFixture(ownerStore);
assert.equal(owner.ctx.window.PortfolioOwnerReadMode.isActive(),false);
assert.equal(owner.dom['owner-operating-open'].hidden,true);
for (const bad of ['javascript:alert(1)','http://script.google.com/macros/s/AAAAAAAAAAAAAAAAAAAA/exec',
 'https://script.google.com.evil.example/macros/s/AAAAAAAAAAAAAAAAAAAA/exec',
 'https://example.com@script.google.com/macros/s/AAAAAAAAAAAAAAAAAAAA/exec',
 fixture+'?view=prepared',fixture+'?view=portfolio&accessToken=bad',fixture+'#token',
 'https://script.google.com/macros/s/AAAAAAAAAAAAAAAAAAAA/dev']) {
 owner.dom['owner-operating-url'].value=bad;
 owner.dom['owner-operating-save'].handlers.click();
 assert.equal(ownerStore.has(ownerKey),false,bad);
 assert.equal(owner.dom['owner-operating-open'].hidden,true,bad);
}
owner.dom['owner-operating-url'].value=fixture;
owner.dom['owner-operating-save'].handlers.click();
assert.deepEqual(JSON.parse(ownerStore.get(ownerKey)),{url:validOwner,enabled:true});
assert.equal(owner.dom['owner-operating-open'].attrs.href,validOwner);
assert.equal(owner.ctx.window.PortfolioOwnerReadMode.isActive(),false,'do not interrupt the current legacy page');
assert.equal(owner.dom['owner-operating-apply'].hidden,false);
assert.equal(owner.requests(),0);
owner=ownerFixture(ownerStore,true);
assert.equal(owner.ctx.window.PortfolioOwnerReadMode.isActive(),true);
assert.equal(owner.old.inert,true);
assert.equal(owner.body.attrs['data-owner-operating-read'],'1');
assert.match(owner.dom['owner-operating-status'].textContent,/오프라인/);
for (const call of ["requestGsheetActionJson('getSettings',{})","requestGsheetFormJson('saveTrades',{})","requestJsonWithPolicy('https://example.com',{})"]) {
 const result=await vm.runInContext(call,owner.ctx);
 assert.equal(result.errorCode,'OWNER_OPERATING_READ_ONLY');
}
assert.equal(owner.requests(),0,'legacy API must not send any request in independent mode');
owner.dom['owner-operating-legacy'].handlers.click();
assert.equal(JSON.parse(ownerStore.get(ownerKey)).enabled,false);
assert.equal(owner.ctx.window.PortfolioOwnerReadMode.isActive(),true,'mode applies only after explicit reload');
assert.equal(ownerFixture(ownerStore).ctx.window.PortfolioOwnerReadMode.isActive(),false);
assert.equal(ownerStore.get('legacy_data'),'keep');
assert.equal(ownerStore.get('gsheet_access_token'),'never-touch');
const blockedStorage=ownerFixture(new Map(),false,true);
blockedStorage.dom['owner-operating-url'].value=fixture;
blockedStorage.dom['owner-operating-save'].handlers.click();
assert.equal(blockedStorage.dom['owner-operating-open'].hidden,true);
assert.match(blockedStorage.dom['owner-operating-status'].textContent,/저장할 수 없습니다/);
assert.match(index, /id="owner-operating-open" target="_blank" rel="noopener noreferrer" hidden/);
assert.match(index, /body\[data-owner-operating-read="1"\] > \.wrap \{ display:none!important;/);
assert.match(web('app/bootstrap.js'), /DOMContentLoaded[\s\S]*?PortfolioOwnerReadMode\?\.isActive\(\) === true\) return;/);
assert.match(pricing, /function startPricePolling\(\) \{\s*if \(typeof window !== 'undefined' && window\.PortfolioOwnerReadMode\?\.isActive\(\) === true\) return;/);
console.log('OWNER_OPERATING_READ_UI_PASS exact owner-only URL, local mode, non-interference, no legacy read/write, offline and reload');

assert.match(index,/id="pwa-update-notice"/);
assert.match(index,/controllerchange[\s\S]*?PortfolioOwnerReadMode\?\.isActive\(\) === true/);
assert.match(index,/window\.confirm\('진행 중인 저장·동기화와 입력을 마쳤습니까\?/);
assert.match(index,/visibilitychange[\s\S]*?reg\.update\(\)/);
console.log('Safe PWA update signal and explicit legacy reload confirmed');
