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
// Existing PWA always stays in its original screen; no redirect or alternate mode.
const directSource=web('features/settings/operating_display734.js');
const dctx=vm.createContext({getDateStr:()=> '2026-12-23'});
vm.runInContext(directSource,dctx);
const fixtureDisplay={schema:1,scope:'CONFIRMED_STORED_DISPLAY_ONLY',date:'2026-12-22',generation:13,
 latest:{date:'2026-12-22',cost:100,value:120,pnl:20,count:1},
 history:[{date:'2026-12-22',cost:100,value:120,pnl:20,count:1}],
 positions:[['2026-12-22','ABC','example',2,50,100,60,120,20,20,'fixture']],
 accountRows:[{account:'A',code:'ABC',name:'example',qty:2,cost:100,price:60,value:120,pnl:20}],
 trades:[],dividends:[]};
dctx.fixture=fixtureDisplay;
assert.equal(vm.runInContext('_validateOperatingDisplay734(fixture).generation',dctx),13);
for(const bad of [
 {...fixtureDisplay,generation:0},
 {...fixtureDisplay,accountRows:[{...fixtureDisplay.accountRows[0],value:121}]},
 {...fixtureDisplay,history:[{...fixtureDisplay.history[0],pnl:21}]},
 {...fixtureDisplay,positions:[...fixtureDisplay.positions,...fixtureDisplay.positions]},
 {...fixtureDisplay,latest:{...fixtureDisplay.latest,count:2}}
]){
 dctx.fixture=bad;assert.throws(()=>vm.runInContext('_validateOperatingDisplay734(fixture)',dctx),/DISPLAY_UNVERIFIED/);
}
assert.doesNotMatch(index, /id="owner-operating-open"/);
const displayVersion=index.match(/features\/settings\/operating_display734\.js\?v=(\d{8}-\d+)/)?.[1];
assert.ok(displayVersion,'operating display version exists');
assert.equal(worker.match(/features\/settings\/operating_display734\.js\?v=(\d{8}-\d+)/)?.[1],displayVersion,'service worker must precache the exact display version');
assert.match(directSource,/requestGsheetFormJson\('getOperatingProjection734'/);
assert.doesNotMatch(directSource,/localStorage|lsSave|savePriceCache|location\.(?:href|assign)/);
console.log('EXISTING_APP_DISPLAY_VALIDATION_PASS no redirect, verified saved values, no local financial writes');
assert.match(index,/id="pwa-update-notice"/);
assert.match(index,/controllerchange[\s\S]*?PortfolioOwnerReadMode\?\.isActive\(\) === true/);
assert.match(index,/window\.confirm\('진행 중인 저장·동기화와 입력을 마쳤습니까\?/);
assert.match(index,/visibilitychange[\s\S]*?reg\.update\(\)/);
console.log('Safe PWA update signal and explicit legacy reload confirmed');

// New read-only URL is hard-bound to the verified existing legacy URL, never arbitrary config.
assert.equal(vm.runInContext("_operatingProjectionRoute734(_OPERATING_PROJECTION_LEGACY734)",dctx),'https://script.google.com/macros/s/AKfycbyLdmNehBetKe3yq1Uxn9pQ_VX3cMOibkjE4i_ZB76podNeu93QEbRV59eBA5gYGik/exec');
assert.equal(vm.runInContext("_operatingProjectionRoute734('https://untrusted.invalid/')",dctx),'');
assert.match(directSource,/targetUrl:route,accessTokenOverride:token/);
assert.match(directSource,/targetUrl:route,timeoutMs:20000/);
assert.match(directSource,/_issue734LegacyReadTargets_\.add\(target\)/);

const systemSource=web('views/views_system.js');
const gateSource=systemSource.slice(systemSource.indexOf('function _verifiedOperatingPricingRows734_'),systemSource.indexOf('function renderSummary()'));
const quote={acct:'A',code:'X',qty:2,costAmt:100,evalAmt:120,pnl:20};
const gate=vm.createContext({rows:[quote],_operatingDisplayRows734:()=>[quote],GSHEET_API_URL:'legacy',_gsPortfolioRestoreRequired:true,getGsheetSettingsLoadFailure:()=>({error:'GAS_AUTH_REJECTED'})});
vm.runInContext(gateSource,gate);
assert.equal(vm.runInContext('_portfolioPricingUnavailable()',gate),false);
gate.rows=[{...quote,evalAmt:121}];assert.equal(vm.runInContext('_portfolioPricingUnavailable()',gate),true);
gate.rows=[quote];gate._operatingDisplayRows734=()=>null;assert.equal(vm.runInContext('_portfolioPricingUnavailable()',gate),true);
assert.match(systemSource,/부동산·대출 설정 복원 미완료/);
assert.match(index,/views\/views_system\.js\?v=20261224-7/);
assert.match(worker,/views\/views_system\.js\?v=20261224-7/);

const quotePayload={accountRows:[{code:'005930',qty:2,value:100},{code:'F00001',qty:1,value:300}]};dctx.lp=quotePayload;dctx.lq={'005930':{code:'005930',price:70,currency:'KRW',source:'NH',priceType:'REALTIME_INDICATIVE',marketDate:'2026-12-23'}};
assert.equal(vm.runInContext('_liveQuoteEstimate734(lp,lq).estimate',dctx),440);
dctx.lq['005930'].marketDate=null;assert.equal(vm.runInContext('_liveQuoteEstimate734(lp,lq).estimate',dctx),null);
dctx.lq['005930'].marketDate='2026-12-22';assert.equal(vm.runInContext('_liveQuoteEstimate734(lp,lq).estimate',dctx),null);
dctx.lq['005930'].marketDate='2026-02-30';assert.equal(vm.runInContext('_nhQuoteMarketDate734(lq["005930"])',dctx),false);
dctx.lq['005930'].marketDate='2026-12-24';assert.equal(vm.runInContext('_nhQuoteMarketDate734(lq["005930"])',dctx),false);
assert.match(directSource,/거래일.*조회시각/);
assert.match(directSource,/date\?\.value&&date\.value!==today/);
dctx.lq={};assert.equal(vm.runInContext('_liveQuoteEstimate734(lp,lq).estimate',dctx),null);
dctx.lq={'005930':{code:'005930',price:70,currency:'USD',source:'NH',priceType:'REALTIME_INDICATIVE'}};assert.equal(vm.runInContext('_liveQuoteEstimate734(lp,lq).estimate',dctx),null);
assert.match(directSource,/NH 실시간 연결 미활성 · 저장 평가 유지/);
assert.match(directSource,/저장 평가 조회/);
assert.match(directSource,/getOperatingLiveQuotes734/);
assert.match(web('features/settings/settings_fetch.js'),/_operatingProjectionRoute734\(String\(GSHEET_API_URL[\s\S]*?return _refreshOperatingLiveQuotes734/);
assert.match(web('views/views_history.js'),/정규 실행·공동 발행·백업의 실제 영수증은 별도 운영 확인/);

// Mobile source overlays occupy the entire grid row and use compact explicit
// display typography instead of inheriting a large root font or half-width.
assert.match(index,/#pwa-update-notice\[hidden\]\{display:none!important\}/);
assert.match(index,/#pwa-update-notice:not\(\[hidden\]\)\{[\s\S]*?font-size:12px/);
assert.match(index,/#confirmedClosePanel734,#operatingSourceStatus734\)\{[\s\S]*?grid-column:1\/-1[\s\S]*?font-size:12px/);
assert.match(directSource,/source-close-title734/);
assert.match(directSource,/source-status-row734/);
assert.match(directSource,/source-read-time734/);
console.log('MOBILE_SOURCE_INFORMATION_LAYOUT_PASS compact full-width display and update notice');

{
 const els=new Map(),date={value:'2026-12-24',dataset:{},addEventListener(){}},button={disabled:false,setAttribute(){},removeAttribute(){}};
 function node(){return {style:{},children:[],textContent:'',setAttribute(){},replaceChildren(){this.children=[]},append(x){this.children.push(x)},remove(){els.delete(this.id)},insertAdjacentElement(_,x){els.set(x.id,x)}};}
 els.set('quickPriceBtn',button);els.set('quickDateInput',date);els.set('price-updated-label',node());
 const messages=[],requests=[],ctx=vm.createContext({getDateStr:()=> '2026-12-24',getGsheetConnectionGeneration:()=>4,GSHEET_API_URL:'',document:{createElement:node},$el:id=>els.get(id),setStatusLabel:s=>messages.push(s),fmtW:x=>String(x),requestGsheetFormJson:async(...args)=>{requests.push(args);return ctx.reply(args)}});
 vm.runInContext(directSource,ctx);
 ctx.GSHEET_API_URL=vm.runInContext('_OPERATING_PROJECTION_LEGACY734',ctx);
 const payload={generation:9,liveReady:false,accountRows:[{code:'005930',qty:2,value:100},{code:'F00001',qty:1,value:300}]};
 ctx.payload=payload;vm.runInContext('_operatingDisplay734={target:GSHEET_API_URL,connection:4,payload}',ctx);
 assert.equal(await vm.runInContext('_refreshOperatingLiveQuotes734()',ctx),false);assert.equal(requests.length,0);assert.match(els.get('nhLiveQuotePanel734').children[0].textContent,/미활성/);
 payload.liveReady=true;date.value='2026-12-23';assert.equal(await vm.runInContext('_refreshOperatingLiveQuotes734()',ctx),false);assert.equal(requests.length,0);assert.match(messages.at(-1),/오늘 날짜/);
 date.value='2026-12-24';
 ctx.reply=()=>({status:'ok',scope:'NH_INDICATIVE_ONLY734',generation:9,financialWrites:0,triggerChanges:0,prices:{'005930':{code:'005930',source:'NH',priceType:'REALTIME_INDICATIVE',price:70,currency:'KRW',fetchedAt:new Date().toISOString(),marketDate:null}}});
 assert.equal(await vm.runInContext('_refreshOperatingLiveQuotes734()',ctx),true);assert.equal(requests.length,1);assert.equal(requests[0][0],'getOperatingLiveQuotes734');assert.deepEqual(JSON.parse(requests[0][1].codes),['005930']);assert.equal(requests[0][2].retry,0);assert.match(els.get('nhLiveQuotePanel734').children[1].textContent,/추정 보류/);assert.match(els.get('nhLiveQuotePanel734').children[2].children[1].textContent,/거래일 미확인 · 조회 .*KST/);
 ctx.reply=()=>({status:'held',errorCode:'AUTH_REQUIRED'});assert.equal(await vm.runInContext('_refreshOperatingLiveQuotes734()',ctx),false);assert.equal(requests.length,2);assert.match(els.get('nhLiveQuotePanel734').children[0].textContent,/확인 보류/);
 ctx.reply=()=>{date.value='2026-12-23';return {status:'ok',prices:{}}};assert.equal(await vm.runInContext('_refreshOperatingLiveQuotes734()',ctx),false);assert.equal(els.has('nhLiveQuotePanel734'),false);assert.equal(button.disabled,false);
 console.log('NH_DIRECT_QUOTE_DATE_AND_GUARD_PASS inactive, historical, date metadata, single request, denied and stale response');
}
