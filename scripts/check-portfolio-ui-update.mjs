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
