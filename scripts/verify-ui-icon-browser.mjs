// Real-browser rendering check, using synthetic data only. No service worker,
// external resources, authentication, API calls, or financial writes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {spawn, spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {setTimeout as sleep} from 'node:timers/promises';

const root=path.resolve('src/web');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const history=fs.readFileSync(path.join(root,'views/views_history_render.js'),'utf8');
const area={innerHTML:''};
const empty=()=>{};
const ctx=vm.createContext({
  _getHistBenchmarks:()=>['KOSPI','SPX'],HIST_BENCHMARK_TYPES:['KOSPI','SPX'],
  _escapeHtml:s=>String(s),formatBenchmarkLabel:s=>s,
  _initHistState:empty,_applyHistModeUI:empty,_getHistMode:()=> 'day',
  _renderHistBenchmarkButtons:empty,_restoreSuccessfulHistoryView:()=>false,
  _setHistoryStatus:empty,$el:()=>null
});
vm.runInContext(history,ctx);
ctx.renderHistoryView(area);
assert(area.innerHTML.includes('손익 그래프'));
const fixture=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'')
.replace(/<link\b[^>]*>/gi,'')
.replace(/<style id="mobile-toolbar-safety">[\s\S]*?<\/style>/i,'')
.replace(/<div id="view-area" class="fade d4"><\/div>/,
 '<div id="view-area" class="fade d4" data-active-view="history">'+area.innerHTML+'</div>');
assert(fixture.includes('hist-view-title'));
const allStyles=[...html.matchAll(/<link rel="stylesheet" href="(styles\/[^"?]+)(?:\?[^"]*)?">/g)]
 .map(m=>[m[1],fs.readFileSync(path.join(root,m[1]),'utf8')]);
assert(allStyles.some(([f])=>f==='styles/ui-unified.css'));
const safetyStyles=html.match(/<style id="mobile-toolbar-safety">([\s\S]*?)<\/style>/i)?.[1]??'';
function documentWithStyles(includeUnified){
 const css=allStyles.filter(([f])=>includeUnified||f!=='styles/ui-unified.css')
  .map(([f,s])=>f==='styles/ui-unified.css'?safetyStyles+'\n'+s:s).join('\n')+(includeUnified?'':'\n'+safetyStyles);
 return fixture.replace('</head>','<style>'+css+'</style></head>');
}
const acctSource=fs.readFileSync(path.join(root,'views/views_portfolio.js'),'utf8');
const acctArea={innerHTML:''};
const acctCtx=vm.createContext({
 ACCT_ORDER:['전체','미래에셋','신한','우리 (연금)','LS','미래에셋 (IRP)','삼성','유진','우리','미래에셋 (ISA)','NH'],
 lsGet:(_k,d)=>d,lsSave:()=>{},lsRemove:()=>{},document:{querySelector:()=>null},
 renderView:()=>{},rows:[],EDITABLE_PRICES:[],window:{_tableData:new Map(),_tableExtra:new Map()},
 _portfolioDataKey:()=> 'empty',_portfolioAssetType:r=>r.type,
 _fBtnClass:active=>active?'f-btn active':'f-btn',_escapeHtml:v=>String(v),buildTableInner:()=>'<table></table>',
 acctArea
});
vm.runInContext(acctSource.slice(acctSource.indexOf("let acctFilter = '전체';"),acctSource.indexOf('function _portfolioDataKey()'))+
 acctSource.slice(acctSource.indexOf('function renderAcctView(area)'),acctSource.indexOf('function setAcctFilter(f)'))+';renderAcctView(acctArea);',acctCtx);
assert.equal((acctArea.innerHTML.match(/data-portfolio-action="acct-filter"/g)||[]).length,11);
const planSource=fs.readFileSync(path.join(root,'views/views_plan_overview.js'),'utf8');
const itemSource=planSource.split('\n').find(l=>l.includes('const item = (label, value, sub'));
assert(itemSource);
const planMarkup=vm.runInNewContext(itemSource+";item('연간 예상 배당','2,810만','29개 종목');");

function readView(rel){return fs.readFileSync(path.join(root,rel),'utf8')}
function renderer(source,name){
 const begin=source.indexOf('function '+name+'(');
 const end=source.indexOf('\n}',begin);
 assert(begin>=0&&end>begin,'renderer missing '+name);
 return source.slice(begin,end+2);
}
function renderSample(source,name,globals={},extra=''){
 const dest={innerHTML:''};
 const context=vm.createContext({dest,_escapeHtml:v=>String(v??''),...globals});
 vm.runInContext(extra+'\n'+renderer(source,name)+'\n'+name+'(dest);',context);
 assert(dest.innerHTML.trim().length>0,name+' empty markup');
 return dest.innerHTML;
}
const portfolioHelpers=acctSource.slice(acctSource.indexOf('function _portfolioInstrumentKey734_('),acctSource.indexOf('// ── 섹터별 뷰'));
assert(portfolioHelpers.includes('function _portfolioRowVerified734_('));
const sampleHolding={currency:'KRW',name:'합성 종목',type:'주식',sector:'테스트 섹터',code:'000001',evalAmt:3000,costAmt:2000,pnl:1000,qty:2,price:1500,cost:1000,pct:50,acct:'테스트 계좌'};
const sampleTrade={id:'test-1',name:sampleHolding.name,acct:sampleHolding.acct,code:sampleHolding.code,assetType:'주식',tradeType:'buy',date:'2026-11-17',qty:2,price:1000,memo:''};
const renderCommon={rows:[sampleHolding],rawTrades:[sampleTrade],ACCT_COLORS:{'테스트 계좌':'#789abc'},SECTOR_COLORS:{'테스트 섹터':'#789abc'},
 pColor:v=>v>=0?'var(--green)':'var(--red)',pSign:v=>v>=0?'+':'',fmt:String,fmtW:String,fmtDateDot:String,
 getEP:()=>({code:'000001',sector:'테스트 섹터',currency:'KRW',market:'KRX'}),normalizeStockCode:v=>String(v||''),getEPType:()=> '주식',getAcctList:()=>['전체','테스트 계좌'],
 savedPrices:{'000001':1500},getCode:()=> '000001',renderTabSyncPanel:()=>'',_portfolioDataKey:()=> 'sample',
 GSHEET_API_URL:'',EDITABLE_PRICES:[],window:{},localStorage:{getItem:()=>null},$el:()=>null};
const tradeSource=readView('views/views_trades.js'),groupSource=readView('views/views_tradegroup.js'),managementSource=readView('views/views_history.js');
const perfRender=readView('features/settings/settings_perf_monitor.js');
const perfFixture=vm.runInNewContext(perfRender.slice(perfRender.indexOf('function pftelemetry_renderSettingsHtml('),
 perfRender.indexOf('function pftelemetry_status('))+'\n;pftelemetry_renderSettingsHtml();',
 {pftelemetry_enabled:()=>false});
const connectedGsheet=renderSample(managementSource,'renderGsheetView',{
 ...renderCommon,GSHEET_API_URL:'https://script.google.com/macros/s/'+'example'.repeat(9),_gsBootRestored:false,
 getGsheetAccessToken:()=>true,_pendingLegacyJournal:()=>true,_escapeHtml:String,
 _portfolioLocalReceiptSummary:()=>({pending:true,trades:350,holdings:61,attempted:3,unconfirmed:1,receiptProtocol:true,
 reason:'SYNC_RECEIPT_FAILED / PORTFOLIO_SYNC_FAILED'}),_pcFailedTradeReceiptRepairStatus:'서버 저장 결과 확인 필요',
 _repairFailedTradeV2Delta:empty,loadAutomationStatusFromGsheet:empty,
 window:{GAS_API_KEY_STATUS:{requestAuthenticationEnabled:true,krxAuthKeyConfigured:true,publicDataApiKeyConfigured:true},
 PortfolioPerfTelemetry:{renderSettingsHtml:()=>perfFixture}}
});
const wholeViewFixtures={
 acct:acctArea.innerHTML,
 sector:renderSample(acctSource,'renderSectorView',renderCommon,portfolioHelpers),
 merge:renderSample(acctSource,'renderMergeView',{...renderCommon,_mergeListCache:{},mergeSortKey:'eval'},portfolioHelpers),
 trades:renderSample(tradeSource,'renderTradesView',{...renderCommon,_getFilteredTrades:()=>[sampleTrade],_tradeFilter:{name:'',acct:'',type:'all'},_tradeSort:{key:'date',dir:1},
  calcRealizedPnl:()=>({totalPnl:0,totalCost:0,pct:0}),_buildTradeDateRepairHTML:()=>'',_buildTradeRealizedContext:()=>({realizedByTrade:new Map(),currentAvgByKey:{}}),
  _tradeRepairDateIsValid:()=>true,_bindTradesViewEvents:empty,_updateTradeSelBar:empty},
  renderer(tradeSource,'_buildTradesSummaryHTML')+'\n'+renderer(tradeSource,'_buildTradesTableHTML')),
 tradegroup:renderSample(groupSource,'renderTradeGroupView',{...renderCommon,_tgFilter:{name:'',acct:''},_tgSearchKey:()=>'',_tgMatchesFilter:()=>true,
  _bindTradeGroupViewEvents:empty},readView('domain/portfolio/portfolio_service.js')+'\n'+groupSource.slice(groupSource.indexOf('function _tgCalcPosition('),groupSource.indexOf('function renderTradeGroupView('))),
 history:area.innerHTML,
 // Asset/dividend/plan cards use their production role classes; the prior
 // test continues to measure those roles and the actual plan item template.
 asset:'<div class="asset-summary-grid"><div><div class="label-muted-68">시가</div><div class="asset-summary-value">12억</div></div></div><div class="asset-detail-grid"><div class="s2-rounded"><div class="lbl-62-muted-3">취득가</div><div class="fw-600">9억</div></div></div><button class="btn-amber-outline">수정</button>',
 div:'<div class="div-stat-card"><div class="div-stat-label">연간 예상</div><div class="div-stat-value">123,456</div><div class="div-stat-sub">확정 지급액</div></div><div class="div-month-filter"><button class="active">전체</button></div><table class="div-monthly-matrix"><thead><tr><th>월</th></tr></thead><tbody><tr><td>123</td></tr></tbody></table>',
 plan:'<div data-view-section="plan"><div class="plan-subtabs"><button class="plan-subtab is-active">현황</button></div><div class="retire-metric-grid">'+planMarkup+'</div><table class="retirement-cashflow-table"><thead><tr><th>연도</th></tr></thead><tbody><tr><td>123</td></tr></tbody></table></div>',
 stocks:renderSample(managementSource,'renderStocksView',{...renderCommon,BROKER_CODES:['UNCLASSIFIED'],BROKER_LABELS:{UNCLASSIFIED:'미지정'},buildAcctMgmt:empty,buildStockMgmt:empty,buildSectorMgmt:empty}),
 gsheet:renderSample(managementSource,'renderGsheetView',renderCommon)
};
const dialogFixtures={
 trade:vm.runInNewContext(renderer(readView('features/trade/editor/mgmt_trade.js'),'buildTradeEditOverlayHTML')+'\nbuildTradeEditOverlayHTML();'),
 bulk:vm.runInNewContext(renderer(readView('features/import/mgmt_bulk.js'),'buildBulkOverlayHTML')+'\nbuildBulkOverlayHTML();')
};
assert.equal(Object.keys(wholeViewFixtures).length,11);


const divStatusSource=readView('views/views_div_asset.js');
const divStart=divStatusSource.indexOf('  <!-- ── 배당 자동 연동 + 수동 갱신 ── -->');
const divEnd=divStatusSource.indexOf('  <!-- ── 수량 0 숨김',divStart);
assert(divStart>=0&&divEnd>divStart,'dividend panel not found');
const divStatusMarkup=vm.runInNewContext(renderer(divStatusSource,'_renderUsdDividendSection')+'\n\x60'+divStatusSource.slice(divStart,divEnd)+'\x60',{
 usdDivRows:[{name:'시험 미국ETF',taxCode:'VOO',annualDiv:6,actualDiv:2.5,receivedDiv:2.5,netReceivedDiv:2.12,netReceivedCount:1,withheldTaxDiv:0.38,withheldTaxCount:1}],
 _dividendLinkState:{state:'idle',message:'자동 연동 대기 중'},GSHEET_API_URL:'fixture',
 _escapeHtml:String,_tabSyncText:()=>({text:'서버 저장본 불러오기: 최근 성공'}),
 dividendUpdatedLabel:'2026.11.18 09:30',publicKeySaved:true,publicKeyLabel:'공공데이터 키 저장됨'
});
const syncSource=readView('features/settings/settings_tabsync.js');
const syncMarkup=vm.runInNewContext(renderer(syncSource,'_tabSyncLabels')+'\n'+renderer(syncSource,'renderTabSyncPanel')+'\nrenderTabSyncPanel("asset");',{
 GSHEET_API_URL:'fixture',_tabSyncText:()=>({text:'부동산 설정 서버에 저장: 최근 실패 · 테스트',color:'var(--red-lt)'})
});
const feedbackFunctions='let _dividendLinkState={};const GSHEET_API_URL="fixture";'+renderer(readView('features/dividend/mgmt_div.js'),'_setDividendLinkState')+
 renderer(readView('views/views_history_state.js'),'_setHistoryStatus')+';function _historySnapshotGapHtml(){return ""}';

const statusSource=fs.readFileSync(path.join(root,'features/settings/settings_fetch.js'),'utf8');
const statusSlice=statusSource.slice(statusSource.indexOf('function _priceLookupDuration('),statusSource.indexOf('function _pricePortfolioSummary('));
const setterSlice=statusSource.slice(statusSource.indexOf('function setStatusLabel('),statusSource.indexOf('function _resolvePriceDateLabel('));
assert(statusSlice.includes('function _priceLookupDetail(')&&setterSlice.includes('function setStatusLabel('));
const tabSource=fs.readFileSync(path.join(root,'views/views_system.js'),'utf8');
const tabDefs=tabSource.slice(tabSource.indexOf('const TAB_DEFAULTS = ['),tabSource.indexOf('// TAB_ORDER:'));
const tabBuilder=tabSource.slice(tabSource.indexOf('function buildTabBar()'),tabSource.indexOf('// ── 탭 순서 설정 패널'));
assert(tabDefs.includes("label:'계좌별'")&&tabBuilder.includes('vs.appendChild(btn)'));
const navFixture=tabDefs+";let TAB_ORDER=TAB_DEFAULTS.map(t=>({...t}));let currentView='acct';const switchView=v=>{currentView=v;buildTabBar()};const saveTabOrder=()=>{};"+tabBuilder+";buildTabBar();";
const toolbarFixtureScript='<script>const $el=id=>document.getElementById(id);const _escapeHtml=s=>String(s);'+statusSlice+setterSlice+navFixture+feedbackFunctions+'</'+'script>';
const cases=[];
for(const width of [1440,1366,1280,1100,1024,980,768,600,430,390,360,320]){
 for(const unified of ([600,430,360].includes(width)?[false]:[1366,1280,1100,1024,980].includes(width)?[true]:[true,false])){
  cases.push({width,unified,html:documentWithStyles(unified).replace('</body>',toolbarFixtureScript+'</body>')});
 }
}

/* Measure actual production shell/history and representative controls that
   use the production view/dialog classes. The fixture contains no user data
   and deliberately does not call any event handler. */
function auditControlRoles(d,c) {
 if(!c.unified)return {ok:true,samples:[]};
 const host=d.querySelector('#view-area');
 const fixture=d.createElement('section');
 fixture.style.cssText='display:grid;grid-template-columns:minmax(0,1fr);gap:8px;min-width:0';
 fixture.innerHTML='<div class="plan-subtabs"><button class="plan-subtab is-active" aria-selected="true">투자계획</button><button class="plan-subtab">은퇴계획</button></div>'+
 '<div class="div-month-filter"><button class="active">전체</button><button>1월</button></div>'+
 '<div style="display:flex;flex-wrap:wrap;gap:4px"><button class="f-btn active">전체</button><button class="btn-purple-sm">저장</button><button class="btn-edit-sm">수정</button><button class="btn-del-sm">삭제</button><button class="btn-sm-purple">매수</button><button class="btn-buy-lg">매수 추가</button><button class="btn-sell-lg">매도 추가</button><button class="btn-amber-outline">편집</button><button class="btn-danger-lg">초기화</button></div>'+
 '<div class="col-filter-dropdown" style="position:relative;left:auto!important;right:auto!important;top:auto!important;transform:none;max-height:none"><input class="cfd-search" placeholder="검색"><label><input type="checkbox">국내주식</label><div class="cfd-actions"><button class="cfd-btn">전체 선택</button></div></div>';
 host.appendChild(fixture);
 const status=d.querySelector('#price-updated-label');
 status.innerHTML='<div class="price-status-content"><span class="price-status-primary">업데이트 완료</span><details class="price-lookup-summary" open><summary class="price-lookup-summary-head"><span class="price-lookup-summary-title">조회 상세</span></summary><div class="price-lookup-detail"><span class="price-lookup-detail-head">조회 결과</span><button class="price-status-chip">정상</button></div></details></div>';
 status.classList.add('has-price-details');
 const settings=d.querySelector('#tabSettingsOverlay');
 settings.style.display='flex';
 const editor=d.querySelector('#realEstateEditor');
 const sizes=[8,11,12],samples=[],failures=[];
 const g=e=>d.defaultView.getComputedStyle(e);
 for(const size of sizes){
  d.documentElement.setAttribute('data-ui-font-size',String(size));
  const command=d.querySelector('.plan-subtab');
  const controls=[...fixture.querySelectorAll('button'),...settings.querySelectorAll('.settings-tab,.settings-dialog__footer button')];
  const style=g(command),min=32;
  const desktop=e=>c.width>=981&&host.contains(e)&&!e.closest('.col-filter-dropdown');
  const insideCompact=e=>c.width<=600&&host.contains(e);
  const expectedHeight=e=>insideCompact(e)?32:desktop(e)?30:e.matches('.f-btn,.f-btn-sm,.plan-subtab,.div-month-filter button,.settings-tab')?30:e.matches('.btn-purple-sm,.btn-amber,.btn-apply')?36:32;
  for(const e of controls){
   const cs=g(e);
   const font=insideCompact(e)?parseFloat(g(d.getElementById('btn-asset-summary-more')).fontSize):size;
   if(Math.abs(parseFloat(cs.fontSize)-font)>.01||parseFloat(cs.borderRadius)!==8||parseFloat(cs.minHeight)!==expectedHeight(e)||
      (e.getBoundingClientRect().height>0&&Math.abs(e.getBoundingClientRect().height-expectedHeight(e))>1)||
      !cs.fontFamily.includes('Pretendard'))
     failures.push({role:e.className,size,font:cs.fontSize,radius:cs.borderRadius,min:cs.minHeight,actualHeight:e.getBoundingClientRect().height});
  }
  for(const e of [d.querySelector('#histRangeSelect'),d.querySelector('#histStartMonth'),fixture.querySelector('.cfd-search'),editor.querySelector('#re-name')]){
   const cs=g(e);
   if(Math.abs(parseFloat(cs.fontSize)-(size+2))>.01||parseFloat(cs.borderRadius)!==8||parseFloat(cs.minHeight)<(desktop(e)&&e.closest('.hist-controls')?30:min))
    failures.push({role:e.id||e.className,size,font:cs.fontSize,radius:cs.borderRadius,min:cs.minHeight});
  }
  for(const e of status.querySelectorAll('.price-status-primary,.price-lookup-summary-title,.price-lookup-detail,.price-status-chip')){
   const cs=g(e);
   if(Math.abs(parseFloat(cs.fontSize)-size)>.01)failures.push({role:e.className,size,font:cs.fontSize});
  }
  for(const e of [d.querySelector('#histRangeSelect'),d.querySelector('#histStartMonth'),d.querySelector('#btn-history-query')]){
   const cs=g(e),h=desktop(e)?30:insideCompact(e)&&e.tagName==='BUTTON'?32:36;
   if(parseFloat(cs.height)!==h||parseFloat(cs.minHeight)!==h)
    failures.push({role:e.id,size,height:cs.height,min:cs.minHeight});
  }
  const active=[...fixture.querySelectorAll('.plan-subtab.is-active,.div-month-filter button.active,.f-btn.active')];
  const activeBg=e=>insideCompact(e)?d.defaultView.getComputedStyle(e,'::before').backgroundColor:g(e).backgroundColor;
  if(!active.every(e=>activeBg(e)===activeBg(active[0])&&g(e).color===g(active[0]).color))
    failures.push({role:'active tab/filter',size,colors:active.map(e=>[g(e).color,g(e).backgroundColor])});
  const dlg=settings.querySelector('.settings-dialog');
  if(dlg.getBoundingClientRect().width>c.width+1)failures.push({role:'settings width',size});
  samples.push({size,controls:controls.length,commandFont:style.fontSize,filterHeight:style.minHeight,commandHeight:g(fixture.querySelector('.btn-edit-sm')).minHeight,primaryHeight:g(fixture.querySelector('.btn-purple-sm')).minHeight,fieldFont:g(d.querySelector('#histRangeSelect')).fontSize,lookupFont:g(status.querySelector('.price-lookup-detail')).fontSize});
 }
 return {ok:failures.length===0,samples,failures};
}


function auditStableToolbar(d,c) {
 if(!c.unified){
  if(c.width>768)return {ok:true,cases:[]};
  const w=d.defaultView, q=id=>d.getElementById(id);
  const box=e=>e.getBoundingClientRect();
  const card=d.querySelector('.action-update-card'),menu=d.querySelector('.action-menu-stack');
  const nav=q('viewSwitcher'), tools=q('toolbar-utilities'), label=q('price-updated-label');
  const controls=['quickDateInput','quickFetchBtn','quickPriceBtn','btn-price-lookup-toggle'].map(q);
  const failures=[];
  for(const text of ['NH 가격 조회 중…','조회 실패 · 캐시 종가 사용 중 (기준일 미확인) · 3/5개 · 종가 이력 시간 초과']){
   w.setStatusLabel(text,text.endsWith('…')?'loading':'warn');
   const l=box(label), a=box(card), m=box(menu), n=box(nav), t=box(tools);
   const commands=controls.map(box);
   if(l.width<a.width-28||l.height>100||l.top<Math.max(...commands.map(e=>e.bottom))-1||
      a.bottom>m.top+1||t.bottom>n.top+1||n.right>c.width+1||t.right>c.width+1||
      commands.some(b=>b.left<a.left-1||b.right>a.right+1||b.width<44)||
      commands.some((a,i)=>commands.slice(i+1).some(b=>
        Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1)))
    failures.push({role:'mobile layout with optional stylesheet missing',width:c.width,
      status:[l.width,l.height],card:[a.width,a.height],menu:[m.width,m.height],tabs:[n.width,n.height]});
  }
  return {ok:!failures.length,cases:[],failures};
 }
 const w=d.defaultView,sel=id=>d.getElementById(id),button=sel('btn-price-lookup-toggle'),label=sel('price-updated-label');
 const overlay=sel('tabSettingsOverlay');overlay.style.display='none';
 const date=sel('quickDateInput');date.value='2026-11-18';
 const geometry=()=>[date,sel('quickFetchBtn'),sel('quickPriceBtn'),button,...d.querySelectorAll('.toolbar-btn-group .toolbar-btn'),...d.querySelectorAll('#viewSwitcher .vs-btn')].map(e=>{
  const b=e.getBoundingClientRect();return [b.x,b.y,b.width,b.height];
 });
 const same=(a,b,limit)=>a.slice(0,limit).every((r,i)=>r.every((v,j)=>Math.abs(v-b[i][j])<=1));
 const cases=[],failures=[];
 const more=sel('btn-toolbar-more'), utilities=sel('toolbar-utilities');
 const compact=c.width<=600;
 const compactMore=sel('mobileNav').querySelector('.mobile-view-more');
 if(compact){
  const tabs=[...d.querySelectorAll('.mobile-view-primary [data-mobile-view]')];
  const ids=tabs.map(e=>e.dataset.mobileView);
  if(ids.join(',')!=='acct,trades,history,div'||tabs.some(e=>e.getBoundingClientRect().width<44)||
    w.getComputedStyle(utilities).display!=='none'||w.getComputedStyle(sel('viewSwitcher')).display!=='none')
   failures.push({role:'four compact tabs, desktop tabs and utilities hidden',ids});
  compactMore.click();
  if(compactMore.getAttribute('aria-expanded')!=='true'||sel('mobile-view-extras').hidden||
    w.getComputedStyle(utilities).display==='none')
   failures.push({role:'compact more reveals both secondary tabs and utilities'});
  const extra=sel('mobile-view-extras'),reset=sel('btn-open-reset-dialog');
  const extraBox=extra.getBoundingClientRect(),toolsBox=utilities.getBoundingClientRect();
  const resetBox=reset.getBoundingClientRect(),exportBox=sel('btn-export-data').getBoundingClientRect();
  const menuButtons=[...extra.querySelectorAll('button'),...utilities.querySelectorAll('button')];
  const controlLabels=[sel('quickFetchBtn').querySelector('span'),
    sel('btn-price-lookup-toggle').querySelector('span'),...tabs];
  if(Math.abs(extraBox.bottom-toolsBox.top)>1||Math.abs(extraBox.width-toolsBox.width)>1||
     utilities.scrollWidth>utilities.clientWidth+1||resetBox.left<=exportBox.right+4||
     menuButtons.some(btn=>Math.abs(btn.getBoundingClientRect().height-32)>1||btn.scrollWidth>btn.clientWidth+1)||
     new Set(controlLabels.map(el=>w.getComputedStyle(el).fontSize)).size!==1)
   failures.push({role:'one compact panel and consistent non-clipping labels',viewport:c.width,
     gap:toolsBox.top-extraBox.bottom,resetGap:resetBox.left-exportBox.right,
     fonts:controlLabels.map(e=>w.getComputedStyle(e).fontSize),
     heights:menuButtons.map(e=>e.getBoundingClientRect().height)});
  const labelButton=extra.querySelector('.mobile-view-button');
  const normal=w.getComputedStyle(labelButton);
  const menuStyle=['color','backgroundColor','borderTopColor','borderTopWidth','borderRadius',
    'fontSize','fontWeight','lineHeight','letterSpacing','textAlign','height'];
  const managed=[...utilities.querySelectorAll('button')];
  const disclosure=sel('btn-asset-summary-more');
  const disclosureStyle=w.getComputedStyle(disclosure);
  const faceStyle=['backgroundColor','borderTopColor','borderTopWidth','borderRadius','top','bottom','left','right'];
  const disclosureFace=w.getComputedStyle(disclosure,'::before');
  if(!menuButtons.every(e=>{
    const face=w.getComputedStyle(e,'::before');
    const width=e.getBoundingClientRect().width;
    return Math.abs(e.getBoundingClientRect().height-2-parseFloat(face.top)-parseFloat(face.bottom)-24)<.5&&
      width>=32&&face.pointerEvents==='none'&&w.getComputedStyle(e).fontSize===disclosureStyle.fontSize&&
      faceStyle.every(k=>(e===reset&&k==='borderTopColor')||face[k]===disclosureFace[k]);
   }))
   failures.push({role:'more buttons match the compact 24px disclosure face without shrinking targets'});
  if(!managed.filter(e=>e!==reset).every(e=>{
    const box=w.getComputedStyle(e),label=w.getComputedStyle(e.querySelector('span'));
    return menuStyle.every(k=>normal[k]===box[k])&&label.color===normal.color&&label.fontWeight===normal.fontWeight;
   })||managed.some(e=>w.getComputedStyle(e.querySelector('svg')).display!=='none')||
   w.getComputedStyle(reset).color===normal.color||w.getComputedStyle(reset,'::before').borderTopColor===disclosureFace.borderTopColor)
   failures.push({role:'navigation and utilities share one button style while reset stays distinct',
    styles:[labelButton,...managed].map(e=>menuStyle.map(k=>w.getComputedStyle(e)[k]))});
  compactMore.click();
  if(!extra.hidden||w.getComputedStyle(utilities).display!=='none')
   failures.push({role:'closing more conceals its whole panel'});
  compactMore.click();
 }else if(c.width<=768){
  if(w.getComputedStyle(more).display==='none'||w.getComputedStyle(utilities).display!=='none'
    ||!sel('viewSwitcher').getBoundingClientRect().height)
   failures.push({role:'mobile utilities collapsed without hiding main tabs'});
  more.setAttribute('aria-expanded','true');
  if(w.getComputedStyle(utilities).display==='none')failures.push({role:'mobile utilities expanded'});
 }
 for(const size of [8,11,12]){
  d.documentElement.dataset.uiFontSize=String(size);
  w._lastPriceLookup={tossResultCount:37,krxResultCount:0,recentHistoryFallbackCount:2,tossStatus:'SUCCESS',serverElapsedMs:71900,clientRoundTripMs:76200,recentHistoryFallbackItems:[{name:'합성 테스트 종목',code:'F00001',priceDate:'2026-11-17'}]};
  const lookup=w._priceLookupSummary();
  w.setStatusLabel('조회 중...','loading');
  if(!button.disabled||button.getAttribute('aria-expanded')!=='false')failures.push({size,role:'loading button'});
  const badge=sel('dateBadge'),asset=sel('btn-asset-summary-more');
  if(compact){
   const original=badge.getAttribute('style'),initialLabel=badge.textContent;
   if(w.getComputedStyle(badge).display==='none'||initialLabel!=='가격 확인 전')
    failures.push({role:'mobile badge has an honest placeholder before any response'});
   badge.style.display='inline-block';
   for(const status of ['⏳ 종가 조회 중...', '2026.12.03 종가', '2026.12.03 실시간','2026.12.02 기존 종가','가격 확인 불가']){
    badge.textContent=status;
    const a=badge.getBoundingClientRect(),b=asset.getBoundingClientRect();
    const badgeType=parseFloat(w.getComputedStyle(badge).fontSize);
    const commandType=parseFloat(w.getComputedStyle(sel('quickFetchBtn').querySelector('span')).fontSize);
    const face=w.getComputedStyle(asset,'::before');
    const faceHeight=b.height-2-parseFloat(face.top)-parseFloat(face.bottom);
    if(a.right>b.left||Math.abs(a.top+a.height/2-b.top-b.height/2)>.5||a.height!==24||
       b.height!==32||b.width<117||Math.abs(faceHeight-24)>.5||face.pointerEvents!=='none'||
       badgeType!==parseFloat(w.getComputedStyle(asset).fontSize)||Math.abs(commandType-badgeType-1)>.05||
       badge.scrollWidth>badge.clientWidth+1||asset.scrollWidth>asset.clientWidth+1)
      failures.push({size,role:'aligned, matching, unclipped status and asset controls',status,
        boxes:[a.toJSON(),b.toJSON()],fonts:[w.getComputedStyle(badge).fontSize,w.getComputedStyle(asset).fontSize]});
   }
   badge.textContent=initialLabel;
   if(original===null)badge.removeAttribute('style');else badge.setAttribute('style',original);
  }else if(w.getComputedStyle(asset).display!=='none'){
   failures.push({size,role:'asset toggle remains mobile-only'});
  }
  const loading=geometry();
  const markup=w._priceStatusLayout('업데이트 완료 · 39/39개','거래 338건 · 보유 61건 · 미조회 0개','',lookup);
  w.setStatusLabel(markup,'ok');
  const closed=geometry(),detail=label.querySelector('details');
  for(const id of ['quickFetchBtn','quickPriceBtn']){
   const el=sel(id), face=w.getComputedStyle(el,'::before');
   const bounds=el.getBoundingClientRect();
   if(compact && (bounds.width>113 || bounds.width<108 || Math.abs(bounds.height-34)>1 ||
      face.content==='none'||parseFloat(face.top)<1||parseFloat(face.bottom)<1||face.pointerEvents!=='none'))
    failures.push({role:'compact update area is actually smaller',id,size});
   if(!compact&&face.content!=='none')failures.push({role:'desktop must not get compact button styling',id,size});
  }
  if(compact){
   const active=d.querySelector('.mobile-view-button[aria-pressed="true"]');
   const idle=d.querySelector('.mobile-view-button[aria-pressed="false"]');
   const indicate=active&&w.getComputedStyle(active,'::before');
   if(!active||!idle||Math.abs(active.getBoundingClientRect().height-32)>1||Math.abs(idle.getBoundingClientRect().height-32)>1||
      indicate.content==='none'||parseFloat(indicate.borderBlockEndWidth)<2||
      w.getComputedStyle(idle,'::before').content!=='none')
    failures.push({role:'only selected mobile tab is emphasized at compact height',size});
  }
  for(const id of ['quickFetchBtn','quickPriceBtn']){
   const el=sel(id), caption=el.querySelector('span'), a=el.getBoundingClientRect(), b=caption.getBoundingClientRect();
   if(b.top<a.top-1||b.bottom>a.bottom+1||b.left<a.left-1||b.right>a.right+1||caption.scrollWidth>caption.clientWidth+1)
    failures.push({role:'update label fit',id,size,viewport:c.width});
  }

  const headerGeometry=()=>[d.querySelector('.action-bar'),d.querySelector('.action-update-card'),label,label.querySelector('.price-status-primary'),d.querySelector('#view-area')].map(e=>{
    const r=e.getBoundingClientRect();return [r.y,r.height];
  });
  const closedHeader=headerGeometry();
  const stableHeader=()=>headerGeometry().slice(0,4).every((r,i)=>r.every((v,j)=>Math.abs(v-closedHeader[i][j])<=0.5))
    &&Math.abs(headerGeometry()[4][0]-closedHeader[4][0])<=0.5;
  if(button.disabled||detail.open||button.getAttribute('aria-expanded')!=='false')failures.push({size,role:'closed state'});
  // Desktop right controls stay fixed too; on stacked mobile the second row
  // naturally moves downward so it never overlaps the expanded diagnostics.
  const desktop=c.width>=1100;
  const limit=desktop?closed.length:4;
  if(!same(loading,closed,limit))failures.push({size,role:'loading to complete geometry',loading,closed});
  w._priceLookupDetail('toggle-summary');
  const opened=geometry();
  const openDetail=detail.getBoundingClientRect(), openCard=d.querySelector('.action-update-card').getBoundingClientRect(), openMenu=d.querySelector('.action-menu-stack').getBoundingClientRect();
  const command=button.getBoundingClientRect(), primary=label.querySelector('.price-status-primary').getBoundingClientRect();
  const side=c.width>=1360;
  const positionOk=side?(openDetail.left>=command.right-1&&Math.abs(openDetail.top-command.top)<=2&&openDetail.right<=openMenu.left+1&&openCard.right<=openMenu.left+1&&openDetail.width>=180):(openDetail.top>=primary.bottom-1&&openDetail.left>=openCard.left-1&&openDetail.right<=openCard.right+1);
  if(side&&!stableHeader())failures.push({size,role:'open summary changes card/header/body height',closed:closedHeader,opened:headerGeometry()});
  if(!positionOk)failures.push({size,role:'lookup responsive placement',viewport:c.width,detail:[openDetail.left,openDetail.top,openDetail.right,openDetail.bottom],command:[command.left,command.top,command.right],menu:[openMenu.left,openMenu.right],card:[openCard.left,openCard.top,openCard.right,openCard.bottom],panelScrollWidth:detail.scrollWidth});
  if(!detail.open||button.getAttribute('aria-expanded')!=='true'||!same(closed,opened,limit))failures.push({size,role:'open geometry',closed,opened});
  w._priceLookupDetail('timings');
  const nested=geometry();
  const close=label.querySelector('.price-lookup-detail-close')?.getBoundingClientRect();
  if(!close||close.width<43.5||close.height<43.5)failures.push({role:'detail close touch target',size});

  const nestedBox=sel('price-lookup-detail').getBoundingClientRect(), headerBottom=d.querySelector('.action-bar').getBoundingClientRect().bottom;
  if(side) {
    const panel=detail.getBoundingClientRect();
    if(!stableHeader()||panel.bottom>headerBottom+1)failures.push({size,role:'desktop drilldown must not resize header',closed:closedHeader,nested:headerGeometry()});
    // Longer details can scroll within the panel rather than displacing the dashboard.
    detail.scrollTop=detail.scrollHeight;
    const last=sel('price-lookup-detail').querySelector('li:last-child')||sel('price-lookup-detail');
    if(last.getBoundingClientRect().bottom>detail.getBoundingClientRect().bottom+1)
      failures.push({size,role:'desktop drilldown last row not reachable'});
    detail.scrollTop=0;
  } else if(nestedBox.bottom>headerBottom+1)failures.push({size,role:'details stay in header flow',viewport:c.width,detailBottom:nestedBox.bottom,headerBottom});
  if(sel('price-lookup-detail').hidden||!same(closed,nested,limit))failures.push({size,role:'nested detail geometry'});
  w._priceLookupDetail('toggle-summary');
  const reclosed=geometry();
  if(side&&!stableHeader())failures.push({size,role:'close summary changes header height',closed:closedHeader,reclosed:headerGeometry()});
  if(detail.open||button.getAttribute('aria-expanded')!=='false'||!same(closed,reclosed,limit))failures.push({size,role:'close geometry'});
  w.setStatusLabel(w._priceStatusLayout('현재가 갱신 · 39개 · 화면만 반영','','저장 이력/Snapshot 미변경',lookup,'info'),'ok');
  if(!same(closed,geometry(),limit))failures.push({size,role:'price-only geometry'});
  if(compact&&size>=11){
   const info=label.querySelector('.price-status-note.is-info'),main=label.querySelector('.price-status-primary');
   if(!info||!main||parseFloat(w.getComputedStyle(info).fontSize)>=parseFloat(w.getComputedStyle(main).fontSize))
    failures.push({size,role:'secondary status stays smaller than result'});
  }
  if(side){
    const base=headerGeometry();
    w._priceLookupDetail('toggle-summary');
    const expanded=headerGeometry();
    if(!base.slice(0,4).every((r,i)=>r.every((v,j)=>Math.abs(v-expanded[i][j])<=0.5))||Math.abs(base[4][0]-expanded[4][0])>0.5)
      failures.push({size,role:'price-only summary changes header height',base,expanded});
    w._priceLookupDetail('toggle-summary');
  }
  const card=d.querySelector('.action-update-card').getBoundingClientRect();
  const menu=d.querySelector('.toolbar-btn-group').getBoundingClientRect();
  const navEl=sel(compact?'mobileNav':'viewSwitcher');
  const nav=navEl.getBoundingClientRect();
  const navButtons=[...d.querySelectorAll(compact?'.mobile-view-primary [data-mobile-view]':'#viewSwitcher .vs-btn')];
  const first=navButtons[0]?.getBoundingClientRect();
  if(c.width>=981){
   for(const b of [...navButtons,...d.querySelectorAll('#toolbar-utilities .toolbar-btn')]){
    const st=w.getComputedStyle(b);
    if(Math.abs(b.getBoundingClientRect().height-36)>.5||parseFloat(st.borderRadius)!==8)
     failures.push({size,role:'unified desktop menu',label:b.id||b.textContent,height:b.getBoundingClientRect().height,radius:st.borderRadius});
   }
  }
  const managementEl=d.querySelector('.toolbar-btn-group');
  const groups=[...managementEl.querySelectorAll('.toolbar-section')];
  const expectedGroups=[['btn-trigger-import','btn-export-data','btn-open-reset-dialog'],['fixed-btn-stocks','fixed-btn-gsheet','btn-open-tab-settings']];
  const groupIds=groups.map(g=>[...g.querySelectorAll('button')].map(b=>b.id));
  if(JSON.stringify(groupIds)!==JSON.stringify(expectedGroups))failures.push({size,role:'utility grouping',groupIds});
  if(!sel('btn-open-reset-dialog')?.classList.contains('toolbar-btn-danger'))failures.push({size,role:'reset danger treatment'});
  const lastSection=managementEl.querySelector('.toolbar-section-settings').getBoundingClientRect();
  const lastTab=navButtons.at(-1)?.getBoundingClientRect();
  const menuFits=managementEl.scrollWidth<=managementEl.clientWidth+1;
  const navFits=navEl.scrollWidth<=navEl.clientWidth+1;
  // Check visible controls, not just two equally sized invisible containers.
  // At the desktop width boundary overflow must still be reachable by scroll.
  const rightAligned=Math.abs(menu.right-nav.right)<=1&&
    (!menuFits||Math.abs(lastSection.right-menu.right)<=1)&&
    (!navFits||Math.abs(lastTab.right-nav.right)<=1);
  if(navButtons.length!==(compact?4:9)||!first||!navButtons[0].classList.contains('active')||
     (compact?menu.top<nav.bottom-1:nav.top<menu.bottom-1)||
     (desktop&&(Math.min(menu.left,nav.left)<card.right-1||Math.abs(menu.top-card.top)>1||!rightAligned))||
     (!desktop&&(Math.abs(nav.left-menu.left)>1||menu.top<card.bottom-1))||
     nav.right>c.width+1||menu.right>c.width+1)
    failures.push({size,role:'menu stack geometry',desktop,card:[card.left,card.top,card.right,card.bottom],menu:[menu.left,menu.top,menu.right,menu.bottom],nav:[nav.left,nav.top,nav.right,nav.bottom],tabCount:navButtons.length,rightAligned,menuFits,navFits,lastSectionRight:lastSection.right,lastTabRight:lastTab?.right});
  const statusWidth=label.getBoundingClientRect().width;
  if(statusWidth<card.width-20)failures.push({size,role:'status uses card width',statusWidth,cardWidth:card.width});
  const commandSize=compact
   ?(closed[0][2]>=110&&closed[0][3]>=31&&closed[0][3]<=33&&closed.slice(1,3).every(b=>b[2]>=108&&Math.abs(b[3]-34)<=1&&Math.abs(b[1]-closed[1][1])<=1)&&closed[0][1]>closed[1][1])
   :(closed[0][2]===126&&closed[0][3]===44&&closed.slice(1,4).every(b=>b[2]===58&&b[3]===44));
  if(!commandSize||card.right>c.width+1)failures.push({size,role:'command dimensions',closed,cardRight:card.right});
  cases.push({size,dateWidth:closed[0][2],buttonWidth:closed[1][2],buttonHeight:closed[1][3],fixedDesktopToolbar:desktop,stableWideHeader:side?true:null,headerHeight:closedHeader[0][1],navBelowManagement:nav.top>=menu.bottom-1,rightAligned:desktop?rightAligned:null,tabCount:navButtons.length,geometry:!failures.some(f=>f.size===size)});
 }
 if(compact)compactMore.click();else if(c.width<=768)more.setAttribute('aria-expanded','false');
 return {ok:failures.length===0,cases,failures};
}


/* Actual account markup from renderAcctView plus representative detail cards
   using the production plan overview item template and view class names. */
function auditCompactDetails(d,c,acctMarkup,planMarkup) {
 if(!c.unified)return {ok:true,cases:[]};
 const host=d.querySelector('#view-area'),prior=host.dataset.activeView,oldSize=d.documentElement.dataset.uiFontSize;
 const box=d.createElement('section');host.appendChild(box);
 const failures=[],cases=[],w=d.defaultView;
 const px=e=>parseFloat(w.getComputedStyle(e).fontSize);
 const check=(ok,info)=>{if(!ok)failures.push(info)};
 for(const size of [8,9,10,11,12]){
  d.documentElement.dataset.uiFontSize=String(size);
  host.dataset.activeView='acct';box.innerHTML=acctMarkup;
  const track=box.querySelector('.acct-filter-track'),buttons=[...track.querySelectorAll('.acct-filter-btn')];
  const rects=buttons.map(b=>b.getBoundingClientRect());
  if(c.width<=600){
   const active=buttons.find(b=>b.getAttribute('aria-pressed')==='true'||b.classList.contains('active'));
   const idle=buttons.find(b=>b!==active);
   check(Boolean(active&&idle&&parseFloat(w.getComputedStyle(active,'::before').borderBlockEndWidth)>=2&&
     w.getComputedStyle(idle,'::before').content==='none'),{size,role:'mobile account filter selection remains visible'});
  }
  check(buttons.length===11&&rects.every(b=>Math.abs(b.height-(c.width<=600?32:c.width>=981?30:44))<=1&&Math.abs(b.y-rects[0].y)<=1),{size,role:'account height/row',heights:rects.map(b=>b.height)});
  for(const b of buttons){
   const r=b.getBoundingClientRect();
   check([...b.children].every(e=>{const z=e.getBoundingClientRect();return z.top>=r.top&&z.bottom<=r.bottom+1&&e.scrollWidth<=e.clientWidth+1}),{size,role:'account label fit',account:b.getAttribute('aria-label')});
  }
  const sample=[];
  for(const view of ['plan','asset','div']){
   host.dataset.activeView=view;
   box.innerHTML=view==='plan'?'<div data-view-section="plan"><h4 class="h3-card">투자계획</h4><div class="retire-metric-grid">'+planMarkup+'</div></div>':view==='asset'?'<h4 class="h3-card">부동산</h4><div class="asset-summary-grid"><div><div class="label-muted-68">시가</div><div class="asset-summary-value">12억</div></div></div><div class="asset-detail-grid"><div class="s2-rounded"><div class="lbl-62-muted-3">취득가</div><div class="fw-600">9억</div></div></div>':'<h4 class="h3-card">배당</h4><div class="div-stat-card"><div class="div-stat-label">연간 예상 배당</div><div class="div-stat-value">28,099,251</div><div class="div-stat-sub">확정 지급액</div></div>';
   const value=box.querySelector(view==='plan'?'.lbl-62-muted-3+div':view==='asset'?'.asset-summary-value':'.div-stat-value');
   const caption=box.querySelector(view==='plan'?'.caption-text':view==='asset'?'.label-muted-68':'.div-stat-sub');
   const heading=box.querySelector('.h3-card');
   const v=px(value),s=px(caption),h=px(heading),weight=Number(w.getComputedStyle(caption).fontWeight);
   check(v===size+2&&s===size&&h===size+2&&weight<=500,{size,role:'detail typography',view,value:v,caption:s,heading:h,weight});
   if(view==='asset')check(px(box.querySelector('.asset-detail-grid .fw-600'))===size+2,{size,role:'asset detail value'});
   sample.push({view,value:v,caption:s,heading:h,captionWeight:weight});
  }
  cases.push({size,accountHeight:rects[0]?.height,metrics:sample});
 }
 box.remove();host.dataset.activeView=prior;
 if(oldSize===undefined)delete d.documentElement.dataset.uiFontSize;else d.documentElement.dataset.uiFontSize=oldSize;
 return {ok:failures.length===0,cases,failures};
}


/* UI matrix: actual renderers for main views with isolated dummy dependencies,
   representative financial-detail cards and actual dynamic overlay builders. */
function auditViewMatrix(d,c,fixtures,dialogs,divStatus,syncPanel) {
 if(!c.unified)return {ok:true,views:[],dialogs:[]};
 const host=d.querySelector('#view-area'),prior=host.dataset.activeView,oldSize=d.documentElement.dataset.uiFontSize;
 const f=d.createElement('section');f.style.minWidth='0';host.appendChild(f);
 const w=d.defaultView,style=e=>w.getComputedStyle(e),visible=e=>e.getClientRects().length>0;
 const errors=[],views=[],dialogResults=[];
 const closeTo=(a,b)=>Math.abs(a-b)<=.5;
 const assertFont=(e,size,role,view)=>{if(!e||!closeTo(parseFloat(style(e).fontSize),size))errors.push({view,role,expected:size,actual:e?style(e).fontSize:null})};
 const assertButton=(e,size,h,role,view)=>{if(!e){errors.push({view,role,missing:true});return}const b=style(e);const compact=c.width<=600&&host.contains(e);
  if(view==='gsheet'){size=Math.max(10,size);h=compact?32:30}
  else if(compact){size=parseFloat(style(d.getElementById('btn-asset-summary-more')).fontSize);h=32}
  else if(c.width>=981&&host.contains(e))h=30;
  if(!closeTo(parseFloat(b.fontSize),size)||!closeTo(parseFloat(b.minHeight),h)||!closeTo(parseFloat(b.borderRadius),8))errors.push({view,role,size,height:h,actual:[b.fontSize,b.minHeight,b.borderRadius]});};
 const sample={
  sector:['.sector-hdr h4','.sector-hdr .sval'],trades:['.trade-stat-value'],tradegroup:['.tg-name'],
  asset:['.asset-summary-value','.asset-detail-grid .fw-600'],div:['.div-stat-value'],
  plan:['.s2-rounded>.lbl-62-muted-3+div']
 };
 for(const [view,markup] of Object.entries(fixtures)){
  host.dataset.activeView=view;f.innerHTML=markup+
   (view==='div'?divStatus:['trades','asset'].includes(view)?syncPanel:'');
  if(view==='tradegroup')f.querySelector('.tg-detail').style.display='block';
  if(view==='stocks')f.querySelector('#acctMgmtNewWrap').style.display='block';
  const viewErrors=errors.length;
  for(const size of [8,9,10,11,12]){
   d.documentElement.dataset.uiFontSize=String(size);
   for(const sel of sample[view]||[])assertFont(f.querySelector(sel),size+2,sel,view);
   // All visible financial table header/cells follow caption/body; a nested
   // badge or secondary text may intentionally retain its own caption role.
   for(const e of f.querySelectorAll('table th,table td'))if(visible(e))assertFont(e,e.tagName==='TH'?size:size+2,e.tagName,view);
   for(const e of f.querySelectorAll('.h3-card,.h3-section,.section-title,.card-title,.tbl-head h3'))if(visible(e)) {
    const mainTitle=c.width>=981&&(e.matches('.h3-section')||view==='merge'&&e.matches('.tbl-head h3'));
    assertFont(e,size+(mainTitle?4:2),'section heading',view);
   }
   if(c.width>=981){
    for(const e of f.querySelectorAll('button,summary,label.btn-amber-outline')){
     if(!visible(e)||e.matches('.btn-link,.btn-link-blue,.btn-close-icon,.editor-close,.btn-move-icon,.price-status-chip,[role="switch"]')||
        e.closest('.editor-overlay,.settings-overlay,[role="dialog"],.col-filter-dropdown'))continue;
     const b=style(e),r=e.getBoundingClientRect();
     if(!closeTo(r.height,30)||!closeTo(parseFloat(b.fontSize),view==='gsheet'?Math.max(10,size):size)||e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+1)
      errors.push({view,size,role:'compact desktop command',label:e.id||e.textContent.trim(),height:r.height,font:b.fontSize,scroll:[e.clientWidth,e.scrollWidth,e.clientHeight,e.scrollHeight]});
    }
    for(const e of f.querySelectorAll('.acct-filter-name,.acct-filter-type'))if(visible(e)&&e.scrollWidth>e.clientWidth+1)
     errors.push({view,size,role:'desktop account label fit',label:e.textContent});
   }
   if(view==='trades'){
    assertButton(f.querySelector('[data-trade-action="bulk"]'),size,36,'bulk entry',view);
    assertButton(f.querySelector('[data-trade-action="add-sell"]'),size,32,'sell',view);
    assertFont(f.querySelector('#tradeNameFilter'),size+2,'search input',view);
   }
   if(view==='tradegroup'){
    assertButton(f.querySelector('.btn-buy-sm'),size,32,'buy',view);
    assertButton(f.querySelector('.btn-sell-sm'),size,32,'sell',view);
   }
   if(view==='stocks')assertButton(f.querySelector('#btn-acct-add'),size,36,'account add',view);
   if(view==='gsheet')assertButton(f.querySelector('[data-status-action="automation-refresh"]'),size,36,'automation refresh',view);
   if(c.width<=600&&view!=='gsheet'){
    const disclosure=d.getElementById('btn-asset-summary-more'),font=style(disclosure).fontSize;
    const neutral=w.getComputedStyle(disclosure,'::before');
    const covered=[...f.querySelectorAll('button:not([hidden]):not(:where(.acct-filter-btn,.btn-link,.btn-link-blue,.btn-close-icon,.editor-close,.btn-move-icon,[role="switch"],[role="dialog"] button,.editor-overlay button,.settings-overlay button))')].filter(visible);
    for(const e of covered){
     const p=w.getComputedStyle(e,'::before'),r=e.getBoundingClientRect();
     if(style(e).fontSize!==font||!closeTo(r.height,32)||p.content==='none'||
        p.top!==neutral.top||p.bottom!==neutral.bottom||p.borderRadius!==neutral.borderRadius||
        p.pointerEvents!=='none'||e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+1)
      errors.push({view,size,role:'visible compact button',label:e.id||e.textContent.trim(),font:style(e).fontSize,
        height:r.height,scroll:[e.clientWidth,e.scrollWidth,e.clientHeight,e.scrollHeight],inset:[p.top,p.bottom]});
    }
   }
   if(view==='trades'&&(c.width<=600||c.width>=981)){
    const [bulk,buy,sell]=['bulk','add-buy','add-sell'].map(action=>f.querySelector('[data-trade-action="'+action+'"]'));
    if(new Set([bulk,buy,sell].map(e=>style(e).color)).size!==3)
     errors.push({view,size,role:'bulk, buy and sell remain visually distinct'});
   }
  }
  views.push({view,ok:errors.length===viewErrors});
 }
 f.remove();host.dataset.activeView=prior;
 for(const [kind,markup] of Object.entries(dialogs)){
  const shell=d.createElement('div');d.body.appendChild(shell);shell.innerHTML=markup;
  const overlay=shell.firstElementChild;overlay.style.display='flex';
  const initialErrors=errors.length;
  for(const size of [8,9,10,11,12]){
   d.documentElement.dataset.uiFontSize=String(size);
   assertFont(overlay.querySelector('.h3-95'),size+2,'dialog title',kind);
   assertButton(overlay.querySelector('.btn-amber'),size,36,'primary',kind);
   assertButton(overlay.querySelector('.btn-ghost-muted'),size,32,'cancel',kind);
   const panel=overlay.firstElementChild.getBoundingClientRect();
   if(panel.left<-1||panel.right>c.width+1)errors.push({kind,role:'dialog viewport',size,panel:[panel.left,panel.right]});
   if(kind==='trade'){
    for(const el of overlay.querySelectorAll('.te-type-btn'))assertFont(el,size,'trade type',kind);
    for(const el of overlay.querySelectorAll('input:not([type="hidden"])'))if(visible(el))assertFont(el,size+2,'trade input',kind);
   }else for(const el of overlay.querySelectorAll('[data-bulk-action="tab"]'))assertFont(el,size,'bulk tab',kind);
  }
  dialogResults.push({kind,ok:errors.length===initialErrors});
  shell.remove();
 }
 if(oldSize===undefined)delete d.documentElement.dataset.uiFontSize;else d.documentElement.dataset.uiFontSize=oldSize;
 return {ok:errors.length===0,views,dialogs:dialogResults,errors:errors.slice(0,80),errorCount:errors.length};
}


function auditStatusTypography(d,c,divMarkup,syncMarkup,fixtures,dialogs) {
 if(!c.unified)return {ok:true,checks:0,errors:[]};
 const w=d.defaultView,host=d.querySelector('#view-area'),prior=host.dataset.activeView,oldSize=d.documentElement.dataset.uiFontSize;
 const f=d.createElement('section');f.style.minWidth='0';host.appendChild(f);
 const errors=[];let checks=0;
 const verify=(el,size,weight,role)=>{
  checks++;if(!el){errors.push({role,missing:true});return}
  const s=w.getComputedStyle(el);
  if(Math.abs(parseFloat(s.fontSize)-size)>.1||Number(s.fontWeight)!==weight)
   errors.push({role,size,weight,actual:[s.fontSize,s.fontWeight]});
 };
 for(const size of [8,9,10,11,12]){
  d.documentElement.dataset.uiFontSize=String(size);
  host.dataset.activeView='div';f.innerHTML=divMarkup;
  const status=f.querySelector('#dividendLinkStatus'),colors=[];
  for(const state of ['idle','syncing','ok','fail']){
   w._setDividendLinkState(state,'자동 연동 실패 · 공공데이터 조회 또는 GAS 저장 결과 미확인 · 마지막 정상 데이터를 표시합니다.');
   verify(status,size,500,'dividend '+state);
   colors.push(w.getComputedStyle(status).color);
   checks++;
   if(status.dataset.state!==state||status.textContent.length<35||f.querySelector('#divFetchBtn').disabled!==(state==='syncing'))
     errors.push({role:'dividend state',state});
  }
  if(new Set(colors).size!==4)errors.push({role:'state colors',colors});
  verify(f.querySelector('.ui-status-heading'),size,600,'dividend title');
  verify(f.querySelector('#sync-badge-div'),size,400,'dividend sync log');
  verify(f.querySelector('span[title^="현재 화면"]'),size,400,'dividend date log');
  verify(f.querySelector('.div-gas-link-badge'),size,500,'dividend badge');
  // All 11 view scopes share the same explicit status role. Actual sync markup
  // is used even when a particular tab has no sync panel in its normal layout.
  for(const view of Object.keys(fixtures)){
   host.dataset.activeView=view;f.innerHTML=syncMarkup;
   verify(f.querySelector('[id^="sync-badge-"]'),size,500,'sync '+view);
  }
  host.dataset.activeView='history';f.innerHTML='<div class="hist-status" id="fixture-history-status"></div>';
  const hist=f.firstElementChild;hist.id='histStatusMsg';
  for(const type of ['query_ready','loading','summary','error','no_api']){
   w._setHistoryStatus(hist,type,{message:'테스트 오류',step:1,total:2});
   verify(hist,size,500,'history '+type);
   const child=hist.querySelector('.hist-progress-copy span')||hist.querySelector('span');
   verify(child,size,500,'history message '+type);
  }
  host.dataset.activeView='gsheet';f.innerHTML=fixtures.gsheet;
  for(const id of ['automationStatusBody','gsheetTestResult','gsheetAccessTokenStatus','publicDataKeyStatus','krxAuthKeyStatus','krxSourceStatus','nhConfigStatus'])
   verify(f.querySelector('#'+id),Math.max(10,size),500,id);
  host.dataset.activeView='stocks';f.innerHTML=fixtures.stocks;
  for(const id of ['acctMgmtMsg','smMgmtMsg','secMgmtMsg'])verify(f.querySelector('#'+id),size,500,id);
  for(const [kind,markup] of Object.entries(dialogs)){
   f.innerHTML=markup;
   verify(f.querySelector(kind==='trade'?'#te-error':'#bulkError'),size,500,kind+' error');
  }
  verify(d.querySelector('#price-updated-label'),size,500,'price status');
 }
 f.remove();host.dataset.activeView=prior;
 if(oldSize===undefined)delete d.documentElement.dataset.uiFontSize;else d.documentElement.dataset.uiFontSize=oldSize;
 return {ok:errors.length===0,checks,errors:errors.slice(0,24)};
}

/* Compare targeted phone typography with the same shell without the new
   spacing rules. Keep controls, table type, PC and user font choices intact. */
function auditPhoneTypography(d,c,themes) {
 if(!c.unified)return {ok:true};
 const html=d.documentElement,w=d.defaultView,host=d.getElementById('view-area');
 const label=d.getElementById('price-updated-label');
 const prior=[html.dataset.themeMode,html.dataset.uiFontSize,html.getAttribute('style'),host.innerHTML,host.dataset.activeView,label.innerHTML];
 const sheet=d.styleSheets[0];
 const cssRules=[...sheet.cssRules];
 const ruleIndex=cssRules.findIndex(rule=>rule.conditionText?.replaceAll(' ','')==='(max-width:600px)'&&
   rule.cssText.includes('calc(var(--type-caption) - 1px)')&&rule.cssText.includes('.price-status-note:not(.is-info)'));
 if(ruleIndex<0)return {ok:false,reason:'missing phone typography'};
 const phoneRule=cssRules[ruleIndex].cssText;
 const desktopIndex=cssRules.findIndex(rule=>rule.cssText.includes('--desktop-inline-height: 30px'));
 if(desktopIndex<0)return {ok:false,reason:'missing desktop density'};
 host.dataset.activeView='acct';
 host.innerHTML='<div class="acct-filter-controls"><div class="acct-filter-group"></div><div class="acct-type-filter-group"></div></div><div class="tbl-wrap"><table><tbody><tr><td>테스트 종목</td></tr></tbody></table></div>';
 label.innerHTML='<div class="price-status-note">↩ 요청일 2026.12.03 데이터 없음 · 2026.12.02 사용</div>';
 const nodes=['.hdr h1','#s-total','#quickFetchBtn','#mobileNav .mobile-view-button','.price-status-note','td','.action-bar','.acct-filter-controls']
  .map(sel=>d.querySelector(sel));
 const measure=()=>nodes.map(e=>{
  if(!e)return null;
  const s=w.getComputedStyle(e),b=e.getBoundingClientRect();
  return {font:parseFloat(s.fontSize),height:b.height,width:b.width,top:b.top,margin:parseFloat(s.marginBottom)};
 });
 const failures=[];
 for(const theme of ['light','ocean']){
  html.dataset.themeMode=themes[theme].mode;
  for(const [key,value] of Object.entries(themes[theme].vars))html.style.setProperty(key,value);
  let smallest=0;
  for(const size of [undefined,'8','12']){
   if(size)html.dataset.uiFontSize=size;else delete html.dataset.uiFontSize;
   const after=measure();
   if(c.width<=980){
    const css=sheet.cssRules[desktopIndex].cssText;
    sheet.deleteRule(desktopIndex);
    const untouched=measure();
    sheet.insertRule(css,desktopIndex);
    if(JSON.stringify(untouched)!==JSON.stringify(after))
     failures.push({theme,size,role:'desktop density must not affect mobile/tablet'});
   }
   sheet.deleteRule(ruleIndex);
   const before=measure();
   sheet.insertRule(phoneRule,ruleIndex);
   const mismatch=after.some((r,i)=>JSON.stringify(r)!==JSON.stringify(before[i]));
   if(c.width>600){if(mismatch)failures.push({theme,size,role:'desktop unaffected'});continue}
   const scale=after[0].font;
   if(size==='8')smallest=scale;
   const shrink=[1,2,3,4].every(i=>after[i].font<=before[i].font+.01)
    &&before[1].font-after[1].font>=.9;
   const subtitle=parseFloat(w.getComputedStyle(d.querySelector('.hdr p')).fontSize);
   const hierarchy=Math.abs(scale-after[3].font-3)<.05&&subtitle<after[3].font;
   const reducedCaption=size||after[4].font<before[4].font;
   const controls=[2,3].every(i=>after[i].height===before[i].height&&after[i].width===before[i].width);
   const fits=[2,3,4].every(i=>nodes[i].scrollWidth<=nodes[i].clientWidth+1&&nodes[i].scrollHeight<=nodes[i].clientHeight+1);
   const keptTable=after[5].font===before[5].font;
   const spaces=after[6].margin<before[6].margin&&after[7].margin<before[7].margin&&after[5].top<before[5].top;
   if(!hierarchy||!shrink||!reducedCaption||!controls||!fits||!keptTable||!spaces||(size==='12'&&scale<=smallest))
    failures.push({theme,size,hierarchy,subtitle,shrink,reducedCaption,controls,fits,keptTable,spaces,after,before});
  }
 }
 for(const [key,value] of [['themeMode',prior[0]],['uiFontSize',prior[1]]]){
  if(value===undefined)delete html.dataset[key];else html.dataset[key]=value;
 }
 if(prior[2]==null)html.removeAttribute('style');else html.setAttribute('style',prior[2]);
 host.innerHTML=prior[3];host.dataset.activeView=prior[4];label.innerHTML=prior[5];
 return {ok:!failures.length,failures};
}

function auditWarningContrast(d,c,themes) {
 if(!c.unified)return {ok:true,samples:[]};
 const w=d.defaultView,html=d.documentElement;
 const priorMode=html.dataset.themeMode,priorStyle=html.getAttribute('style');
 const label=d.querySelector('#price-updated-label'),original=label.innerHTML;
 label.innerHTML='<span class="price-status-note">기준가 공표 대기</span>';
 const note=label.firstElementChild;
 const panel=d.createElement('div');
 panel.className='fund-nav-import';
 panel.innerHTML='<span class="fund-nav-import-warning">입력 확인 필요</span>';
 d.body.append(panel);
 const lum=css=>{
  const [r,g,b]=css.match(/[0-9.]+/g).slice(0,3).map(x=>x/255)
   .map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
  return .2126*r+.7152*g+.0722*b;
 };
 const ratio=(text,bg)=>{
  const a=lum(text),b=lum(bg);
  return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
 };
 const samples=[];
 for(const name of ['light','light_mint','light_rose','light_contrast','ocean','contrast']){
  const theme=themes[name];html.dataset.themeMode=theme.mode;
  for(const [key,value] of Object.entries(theme.vars))html.style.setProperty(key,value);
  const noteContrast=ratio(w.getComputedStyle(note).color,theme.vars['--s2'].replace(/^#(..)(..)(..)$/,(m,r,g,b)=>'rgb('+[r,g,b].map(s=>parseInt(s,16)).join(',')+')'));
  const navContrast=ratio(w.getComputedStyle(panel.firstElementChild).color,w.getComputedStyle(panel).backgroundColor);
  samples.push({name,noteContrast,navContrast});
 }
 if(priorStyle==null)html.removeAttribute('style');else html.setAttribute('style',priorStyle);
 if(priorMode==null)delete html.dataset.themeMode;else html.dataset.themeMode=priorMode;
 panel.remove();label.innerHTML=original;
 return {ok:samples.every(x=>x.noteContrast>=4.5&&x.navContrast>=4.5),samples};
}
function auditDesktopButtonReadability(d,c,themes) {
 if(!c.unified)return {ok:true};
 const w=d.defaultView,html=d.documentElement,host=d.getElementById('view-area');
 const restore=[html.getAttribute('style'),html.dataset.themeMode,host.innerHTML,host.dataset.activeView];
 const sheet=d.styleSheets[0],idx=[...sheet.cssRules].findIndex(r=>r.cssText.includes('text-wrap: balance'));
 if(idx<0)return {ok:false,reason:'desktop label rules not found'};
 const rule=sheet.cssRules[idx].cssText;
 host.dataset.activeView='acct';
 host.innerHTML='<button class="f-btn">전체</button> <button class="f-btn active" aria-pressed="true">보유 중</button>';
 const bar=d.querySelector('.action-bar.toolbar-stable');
 const nav=bar.querySelector('#viewSwitcher');
 const fixed=bar.querySelector('#fixed-btn-gsheet');
 const lookup=bar.querySelector('.action-lookup-toggle');
 const tabs=[...nav.querySelectorAll('.vs-btn')];
 const st=tabs.map(e=>e.className);
 const fixedClass=fixed.className,expanded=lookup.getAttribute('aria-expanded');
 tabs.forEach((e,i)=>e.classList.toggle('active',i===0));
 fixed.classList.add('active');
 lookup.setAttribute('aria-expanded','true');
 const geometry=()=>[bar,bar.querySelector('.action-update-card'),bar.querySelector('.action-menu-stack'),
   ...bar.querySelectorAll('button')].map(e=>{const b=e.getBoundingClientRect();return [b.x,b.y,b.width,b.height]});
 const after=geometry();
 sheet.deleteRule(idx);
 const before=geometry();
 sheet.insertRule(rule,idx);
 const same=after.every((row,i)=>row.every((a,j)=>Math.abs(a-before[i][j])<.51));
 const noMotion=d.createElement('style');noMotion.textContent='*{transition:none!important}';d.head.append(noMotion);
 const canvas=d.createElement('canvas');canvas.width=canvas.height=1;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 const lum=rgb=>rgb.slice(0,3).map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4)
   .reduce((sum,x,i)=>sum+x*[.2126,.7152,.0722][i],0);
 const ratio=(a,b)=>(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
 const get=e=>w.getComputedStyle(e);
 const results=[];
 if(c.width>=981)for(const [name,theme] of Object.entries(themes)){
  if(!theme?.vars)continue;
  html.dataset.themeMode=theme.mode;
  for(const [k,v] of Object.entries(theme.vars))html.style.setProperty(k,v);
  const checks=[...bar.querySelectorAll('#quickFetchBtn,#quickPriceBtn,.action-lookup-toggle,#toolbar-utilities .toolbar-btn'),
    ...tabs,...host.querySelectorAll('button')];
  for(const button of checks){
   const label=button.querySelector('.vs-btn-label, :scope>span')||button;
   const parents=[];for(let e=button;e;e=e.parentElement)parents.unshift(e);
   ctx.clearRect(0,0,1,1);
   ctx.fillStyle=theme.vars['--bg'];ctx.fillRect(0,0,1,1);
   for(const e of parents){ctx.fillStyle=get(e).backgroundColor;ctx.fillRect(0,0,1,1);}
   const bg=lum([...ctx.getImageData(0,0,1,1).data]);
   ctx.fillStyle=get(label).color;ctx.fillRect(0,0,1,1);
   const contrast=ratio(bg,lum([...ctx.getImageData(0,0,1,1).data]));
   const selected=button.matches('.active,[aria-pressed="true"],[aria-expanded="true"]');
   if(contrast<4.5||selected&&!get(button).boxShadow.includes('inset')||
       label.scrollWidth>label.clientWidth+1&&label!==button)
    results.push({name,label:label.textContent.trim(),contrast,selected,shadow:get(button).boxShadow,fit:[label.scrollWidth,label.clientWidth]});
  }
 }
 noMotion.remove();
 tabs.forEach((e,i)=>{e.className=st[i];});fixed.className=fixedClass;
 if(expanded===null)lookup.removeAttribute('aria-expanded');else lookup.setAttribute('aria-expanded',expanded);
 if(restore[0]===null)html.removeAttribute('style');else html.setAttribute('style',restore[0]);
 if(restore[1]===undefined)delete html.dataset.themeMode;else html.dataset.themeMode=restore[1];
 host.innerHTML=restore[2];
 if(restore[3]===undefined)delete host.dataset.activeView;else host.dataset.activeView=restore[3];
 return {ok:same&&!results.length,same,failures:results.slice(0,30)};
}

function auditExternalConnection(d,c,connected,themes) {
 if(!c.unified)return {ok:true,checks:0};
 const w=d.defaultView,host=d.getElementById('view-area'),html=d.documentElement;
 const prior=[host.innerHTML,host.dataset.activeView,html.dataset.uiFontSize,html.getAttribute('style'),html.dataset.themeMode];
 host.dataset.activeView='gsheet';host.innerHTML=connected;
 const still=d.createElement('style');still.textContent='*{transition:none!important}';d.head.append(still);
 const root=host.querySelector('.gsheet-settings'),cards=[...root.querySelectorAll('.gsheet-card')];
 const g=e=>w.getComputedStyle(e),box=e=>e.getBoundingClientRect(),failures=[];
 const primary=root.querySelector('[data-status-action="portfolio-delta-apply"]');
 const queries=[root.querySelector('[data-status-action="portfolio-delta-preview"]'),
   root.querySelector('#btn-diagnose-nh'),root.querySelector('#btn-save-nh-config'),
   root.querySelector('#btn-clear-gsheet-url')];
 let checks=0;
 for(const key of ['ocean','light']){
  html.dataset.themeMode=themes[key].mode;
  for(const [k,v] of Object.entries(themes[key].vars))html.style.setProperty(k,v);
  for(const size of [8,11,12]){
   html.dataset.uiFontSize=String(size);
   const report=(label,ok)=>{checks++;if(!ok)failures.push({key,size,label});};
   const height=c.width<=600?32:30;
   report('all cards same radius/width',cards.length>=9&&new Set(cards.map(x=>g(x).borderRadius)).size===1
     &&cards.every(x=>Math.abs(box(x).width-box(root).width)<1));
   report('same card headings',new Set([...root.querySelectorAll('.gsheet-card-title')].map(x=>g(x).fontSize)).size===1);
   report('unrestored connection not shown as success',root.querySelector('.gsheet-connection').dataset.tone==='warning');
   report('reviewed-save hidden',g(primary).display==='none');
   report('query/save/destructive have distinct fills',new Set(queries.slice(1).map(x=>g(x).backgroundColor)).size===3);
   for(const e of [...root.querySelectorAll('button:not([hidden]),.gsheet-field,.gsheet-badge,.gsheet-copy')]){
    const r=box(e),b=box(root);
    report(e.id||e.tagName,e.clientWidth===0||(r.left>=b.left-1&&r.right<=b.right+1&&(e.tagName==='INPUT'||e.scrollWidth<=e.clientWidth+1)));
    if(e.tagName==='BUTTON')report('button label and height',parseFloat(g(e).fontSize)===Math.max(10,size)
      &&r.height>=height-.5&&e.scrollHeight<=e.clientHeight+1);
   }
  }
 }
 still.remove();host.innerHTML=prior[0];host.dataset.activeView=prior[1];
 if(prior[2]===undefined)delete html.dataset.uiFontSize;else html.dataset.uiFontSize=prior[2];
 if(prior[3]===null)html.removeAttribute('style');else html.setAttribute('style',prior[3]);
 if(prior[4]===undefined)delete html.dataset.themeMode;else html.dataset.themeMode=prior[4];
 return {ok:!failures.length,checks,failures:failures.slice(0,25)};
}
const themeSource=fs.readFileSync(path.join(root,'shared/theme.js'),'utf8');
const warningThemes=vm.runInNewContext(themeSource.split('const THEME_STORAGE_KEY')[0]+'\nTHEMES');

// The virtual-time DOM dump can finish without waiting for all nested frames.
// Read the actual page state through Chrome's local pipe; a pending render
// is never a pass. Keep the original assertions and viewport matrix.
async function readBrowserReport(bin, url, profile) {
 const proc=spawn(bin,['--headless=new','--no-sandbox','--disable-gpu',
  '--disable-background-networking','--disable-dev-shm-usage',
  '--host-resolver-rules=MAP * ~NOTFOUND','--remote-debugging-pipe',
  '--user-data-dir='+profile,'about:blank'],
  {stdio:['ignore','ignore','pipe','pipe','pipe']});
 const requests=new Map();
 let id=0, buffer='', stderr='', state;
 const finished=new Promise(resolve=>{
  proc.once('error',error=>resolve({error}));
  proc.once('close',(code,signal)=>resolve({code,signal}));
 });
 const rejectPending=err=>{
  for(const req of requests.values())req.reject(err);
  requests.clear();
 };
 const pipes=proc.stdio;
 for(const pipe of [pipes[3],pipes[4]])pipe.on('error',rejectPending);
 void finished.then(result=>rejectPending(result.error??Error('Chrome exited: '+JSON.stringify(result))));
 pipes[2].setEncoding('utf8').on('data',chunk=>{stderr=(stderr+chunk).slice(-1600);});
 pipes[4].setEncoding('utf8').on('data',chunk=>{
  buffer+=chunk;
  let end;
  while((end=buffer.indexOf('\0'))!==-1){
   const msg=JSON.parse(buffer.slice(0,end));
   buffer=buffer.slice(end+1);
   const req=requests.get(msg.id);
   if(!req)continue;
   requests.delete(msg.id);
   if(msg.error)req.reject(Error(req.method+': '+msg.error.message));
   else req.resolve(msg.result);
  }
 });
 const call=(method,params={},sessionId)=>new Promise((resolve,reject)=>{
  const callId=++id;
  requests.set(callId,{resolve,reject,method});
  pipes[3].write(JSON.stringify({id:callId,method,params,sessionId})+'\0');
 });
 const deadline=setTimeout(()=>proc.kill('SIGKILL'),35000);
 try{
  const {targetId}=await call('Target.createTarget',{url:'about:blank'});
  const {sessionId}=await call('Target.attachToTarget',{targetId,flatten:true});
  const nav=await call('Page.navigate',{url},sessionId);
  assert.equal(nav.errorText,undefined,'Could not open the isolated layout fixture');
  const end=Date.now()+25000;
  while(Date.now()<end){
   const {result,exceptionDetails}=await call('Runtime.evaluate',{
    expression:'({result:document.getElementById("result")?.textContent, progress:window.__layoutProgress, errors:window.__layoutErrors})',
    returnByValue:true
   },sessionId);
   assert(!exceptionDetails,exceptionDetails?.text);
   state=result?.value;
   if(state?.errors?.length)throw Error('Layout fixture error: '+state.errors.join('; '));
   if(state?.result&&state.result!=='PENDING')return JSON.parse(state.result);
   await sleep(100);
  }
  throw Error('Layout fixture timed out: '+JSON.stringify(state));
 }catch(error){
  throw Error(error.message+'; progress='+JSON.stringify(state?.progress)+'; Chrome stderr='+stderr,{cause:error});
 }finally{
  clearTimeout(deadline);
  if(proc.exitCode===null&&!proc.killed)proc.kill('SIGKILL');
  await finished;
 }
}

const dir=fs.mkdtempSync(path.join(os.tmpdir(),'portfolio-ui-browser-'));
try{
 const htmlPath=path.join(dir,'check.html');
 const runner='<!DOCTYPE html><meta charset="utf-8"><pre id="result">PENDING</pre><script>'+
 'window.__layoutErrors=[];window.__layoutProgress={count:0,finished:[]};'+
 'window.addEventListener("error",e=>window.__layoutErrors.push(e.message));'+
 'const cases='+JSON.stringify(cases).replace(/</g,'\\u003c')+';'+
 'const auditControlRoles='+auditControlRoles.toString()+';'+
 'const auditExternalConnection='+auditExternalConnection.toString()+';const connectedGsheet='+JSON.stringify(connectedGsheet).replace(/</g,'\\u003c')+';'+
 'const auditDesktopButtonReadability='+auditDesktopButtonReadability.toString()+';'+
 'const auditStableToolbar='+auditStableToolbar.toString()+';'+
 'const auditCompactDetails='+auditCompactDetails.toString()+';'+
 'const auditViewMatrix='+auditViewMatrix.toString()+';'+
 'const auditStatusTypography='+auditStatusTypography.toString()+';'+
 'const auditPhoneTypography='+auditPhoneTypography.toString()+';'+
 'const auditWarningContrast='+auditWarningContrast.toString()+';const warningThemes='+JSON.stringify(warningThemes)+';'+
 'const divStatusMarkup='+JSON.stringify(divStatusMarkup).replace(/</g,'\\u003c')+';const syncMarkup='+JSON.stringify(syncMarkup).replace(/</g,'\\u003c')+';'+
 'const wholeViewFixtures='+JSON.stringify(wholeViewFixtures).replace(/</g,'\\u003c')+';const dialogFixtures='+JSON.stringify(dialogFixtures).replace(/</g,'\\u003c')+';'+
 'const acctMarkup='+JSON.stringify(acctArea.innerHTML).replace(/</g,'\\u003c')+';const planMarkup='+JSON.stringify(planMarkup).replace(/</g,'\\u003c')+';'+
 'const results=[]; let done=0;window.__layoutProgress.count=cases.length;'+
 'for(const c of cases){const f=document.createElement("iframe");f.style.cssText="width:"+c.width+"px;height:1100px;border:0";'+
 'f.onload=()=>{f.onload=null;try{const d=f.contentDocument;const icons=[...d.querySelectorAll("svg.ui-brand-icon,svg.ui-label-icon,svg.hist-query-icon")];'+
 'const compact=c.unified&&c.width<=600;const boxes=icons.filter(e=>!compact||!e.closest("#sum-row-2")).map(e=>({w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height}));'+
 'const cards=[...d.querySelectorAll(".sum-row .sc")].map(e=>e.getBoundingClientRect().height);'+
 'const header=d.querySelector(".hdr").getBoundingClientRect().height;const title=d.querySelector(".hist-view-title").getBoundingClientRect().height;'+
 'const controls=auditControlRoles(d,c);'+
 'const toolbar=auditStableToolbar(d,c);'+
 'const detail=auditCompactDetails(d,c,acctMarkup,planMarkup);'+
 'const matrix=auditViewMatrix(d,c,wholeViewFixtures,dialogFixtures,divStatusMarkup,syncMarkup);'+
 'const feedback=auditStatusTypography(d,c,divStatusMarkup,syncMarkup,wholeViewFixtures,dialogFixtures);'+
 'const warning=auditWarningContrast(d,c,warningThemes);const phone=auditPhoneTypography(d,c,warningThemes);'+
 'const readability=auditDesktopButtonReadability(d,c,warningThemes);'+
 'const external=auditExternalConnection(d,c,connectedGsheet,warningThemes);'+
 'const ok=external.ok&&readability.ok&&phone.ok&&warning.ok&&feedback.ok&&matrix.ok&&detail.ok&&toolbar.ok&&controls.ok&&icons.length===9&&boxes.every(b=>b.w>=12&&b.w<=20&&b.h>=12&&b.h<=20)&&cards.length===6&&cards.every((h,i)=>(compact&&i>=4)?h===0:h>0&&h<=200)&&header<=120&&title<=60;'+
 'results.push({width:c.width,unified:c.unified,ok,boxes,maxCard:Math.max(...cards),header,title,controls,toolbar,detail,matrix,feedback,warning,phone,readability,external});'+
 '}catch(e){results.push({width:c.width,unified:c.unified,ok:false,error:String(e)});}'+
 'window.__layoutProgress.finished.push([c.width,c.unified]);'+
 'if(++done===cases.length)document.getElementById("result").textContent=JSON.stringify(results);};'+
 'f.srcdoc=c.html;document.body.appendChild(f);}</script>';
 fs.writeFileSync(htmlPath,runner);
 const candidates=[process.env.CHROME_BIN,'google-chrome','chromium','chromium-browser'].filter(Boolean);
 const bin=candidates.find(c=>spawnSync(c,['--version'],{encoding:'utf8'}).status===0);
 assert(bin,'CI requires a real Chromium browser; do not silently skip layout testing');
 const report=await readBrowserReport(bin,pathToFileURL(htmlPath).href,path.join(dir,'profile'));
 const keys=entries=>entries.map(({width,unified})=>width+':'+unified).sort();
 assert.deepEqual(keys(report),keys(cases),'Browser report must cover each viewport and CSS mode exactly once');
 assert(report.every(r=>r.ok),JSON.stringify(report.filter(r=>!r.ok)));
 console.log('UI_REAL_BROWSER_LAYOUT_PASS '+JSON.stringify(report.map(r=>({
   viewport:r.width,unifiedCss:r.unified,maxIcon:Math.max(...r.boxes.map(b=>Math.max(b.w,b.h))),
   maxCard:r.maxCard,header:r.header,title:r.title,controls:r.controls.samples,toolbar:r.toolbar.cases,detail:r.detail.cases,viewMatrix:r.matrix.views,dialogMatrix:r.matrix.dialogs,statusChecks:r.feedback.checks,externalChecks:r.external.checks
 }))));
}finally{fs.rmSync(dir,{recursive:true,force:true});}
