// Isolated browser profiles with synthetic trades. Never configure a remote workbook.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {setTimeout as sleep} from 'node:timers/promises';
import {createServer} from 'node:http';

// Don't use --dump-dom's virtual clock to exit immediately after editing:
// DOM writes and the profile's on-disk Local Storage commit are separate.
// A graceful Browser.close preserves the restart test without seeding the edited state.
async function readFixtureInChrome({profile,width,url}) {
 const browser=spawn(process.env.CHROME_BIN||'google-chrome',[
  '--headless=new','--no-sandbox','--disable-gpu','--disable-background-networking',
  '--no-first-run','--no-default-browser-check','--disable-dev-shm-usage',
  '--remote-debugging-pipe','--window-size='+width+',900',
  '--user-data-dir='+profile,'about:blank'
 ],{stdio:['ignore','ignore','ignore','pipe','pipe']});
 const pending=new Map();
 let nextId=0, buffer='';
 const finished=new Promise(resolve=>{
  browser.once('error',error=>resolve({error}));
  browser.once('exit',(code,signal)=>resolve({code,signal}));
 });
 const deadline=setTimeout(()=>browser.kill('SIGKILL'),30000);
 const finishPending=reason=>{
  for(const {reject} of pending.values())reject(Error(reason));
  pending.clear();
 };
 void finished.then(()=>finishPending('Browser exited before fixture proof'));
 browser.stdio[3].on('error',()=>finishPending('Browser command pipe closed'));
 browser.stdio[4].on('error',()=>finishPending('Browser reply pipe closed'));
 browser.stdio[4].setEncoding('utf8');
 browser.stdio[4].on('data',chunk=>{
  buffer+=chunk;
  for(let i;(i=buffer.indexOf('\0'))>=0;){
   const data=JSON.parse(buffer.slice(0,i));buffer=buffer.slice(i+1);
   const call=pending.get(data.id);
   if(!call)continue;
   pending.delete(data.id);
   if(data.error)call.reject(Error('Browser fixture command failed: '+call.method));
   else call.resolve(data.result);
  }
 });
 const call=(method,params={},sessionId)=>new Promise((resolve,reject)=>{
  const id=++nextId;
  pending.set(id,{resolve,reject,method});
  browser.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0');
 });
 try {
  const {targetId}=await call('Target.createTarget',{url:'about:blank'});
  const {sessionId}=await call('Target.attachToTarget',{targetId,flatten:true});
  await call('Emulation.setDeviceMetricsOverride',{width,height:width<=600?844:900,deviceScaleFactor:1,mobile:false},sessionId);
  const nav=await call('Page.navigate',{url},sessionId);
  assert.equal(nav.errorText,undefined,'Isolated fixture could not navigate');
  let proof;
  for(let n=0;n<100&&!proof;n++){
   try {
    const reply=await call('Runtime.evaluate',{
     expression:'document.getElementById("screen-proof")?.textContent',
     returnByValue:true
    },sessionId);
    proof=reply?.result?.value;
   } catch(e) {
    // A native reload can replace the execution context between polls.
    if(browser.exitCode!==null||browser.killed)throw e;
   }
   if(!proof)await sleep(100);
  }
  assert.ok(proof,'Missing browser result');
  browser.stdio[3].write(JSON.stringify({id:++nextId,method:'Browser.close'})+'\0');
  const outcome=await finished;
  assert.equal(outcome.code,0,'Isolated Chrome did not close the profile cleanly');
  return proof;
 } finally {
  clearTimeout(deadline);
  if(browser.exitCode===null&&!browser.killed)browser.kill('SIGKILL');
  await finished;
 }
}

const dir=fs.mkdtempSync(path.join(os.tmpdir(),'portfolio-trade-screen-'));
const served=path.join(dir,'site');
let server;
try {
 const root=path.resolve('src/web');
 const page=path.join(served,'index.html');
 const code='123456', name='격리 ETF';
 const buy={id:'tr_sandbox001',acct:'ISA',name:'이전 격리 ETF',code,assetType:'ETF',date:'2026-11-24',tradeType:'buy',qty:10,price:100};
 const trades=[buy,{...buy,name,id:'tr_sandbox002',date:'2026-11-25',tradeType:'sell',qty:4,price:130}];
 const master=[{name,code,assetType:'ETF',sector:'격리 검증',currency:'KRW',market:'KRX'}];
 const seed=`if(!localStorage.getItem('pf_v6_trades'))localStorage.setItem('pf_v6_trades',JSON.stringify(${JSON.stringify(trades)}));if(!localStorage.getItem('pf_v6_editables'))localStorage.setItem('pf_v6_editables',JSON.stringify(${JSON.stringify(master)}));`;
 const setup=`window.addEventListener('load',()=>setTimeout(async()=>{
  try{
   const edit=location.hash==='#edit';
   if(location.hash==='#reload'&&!sessionStorage.getItem('trade-screen-reloaded')){
    sessionStorage.setItem('trade-screen-reloaded','1');
    location.reload();
    return;
   }
   if(edit){
    savedPrices['123456']=140;
    savePriceCache();
    openAddTrade(rawTrades.find(t=>t.tradeType==='buy'));
    document.getElementById('te-qty').value='12';
    document.getElementById('te-price-krw').value='110';
    document.querySelector('[data-te-action="save"]').click();
   }
   const h=rows.find(h=>h.name==='격리 ETF');
   if(!h)throw Error('Canonical holding missing '+location.hash+' '+JSON.stringify({rows:rows.map(r=>({name:r.name,code:r.code,qty:r.qty,currency:r.currency})),master:EDITABLE_PRICES.map(r=>({name:r.name,code:r.code,currency:r.currency})),issues:typeof _portfolioLedgerIssues!=='undefined'?_portfolioLedgerIssues:[]}));
   // Missing currency must remain unverified even with a positive price cache.
   savedPrices['UNKNOWNX']=140;
   const unknown=computeRows([{name:'격리 미확인 통화',code:'UNKNOWNX',qty:8,cost:110,costAmt:880,type:'ETF',acct:'ISA'}])[0];
   if(!unknown||unknown.priceUnverified!==true||unknown.evalAmt!==880)throw Error('Unknown currency was incorrectly treated as verified');
   delete savedPrices['UNKNOWNX'];
   const realized=calcRealizedPnl();
   const results=[h.qty,h.cost,h.costAmt,h.evalAmt,h.pnl,realized.totalPnl,new Set(rawTrades.map(t=>t.id)).size];
   if(Math.abs(h.pct-240/880*100)>1e-8 || Math.abs(realized.pct-80/440*100)>1e-8)
     throw Error('return mismatch after edit: '+location.hash+' '+innerWidth+' '+JSON.stringify({results,hasFixturePrice:savedPrices['123456']===140}));
   const index=_buildCashflowAdjustedReturnIndex([
     {date:'2026-11-24',evalAmt:1320},{date:'2026-11-25',evalAmt:1120},
     {date:'2026-11-26',evalAmt:''},{date:'2026-11-27',evalAmt:1008}
   ],rawTrades);
   const mdd=_calcHistoryMdd(index,'returnIndex');
   if(index.length!==3 || Math.abs(mdd.pct+10)>1e-8 || mdd.troughDate!=='2026-11-27')
     throw Error('cashflow-adjusted MDD with missing snapshot mismatch');
   const recordDateQty=getQtyAtDate('격리 ETF','2026-11-25','ISA');
   if(recordDateQty!==8)throw Error('record date quantity '+recordDateQty);
   // Isolated additional account: old imports stored numeric quantities as strings.
   rawTrades.push({...rawTrades[0],id:'tr_sandbox003',acct:'일반',tradeType:'buy',date:'2026-11-24',qty:'2'},
     {...rawTrades[0],id:'tr_sandbox004',acct:'일반',tradeType:'buy',date:'2026-11-25',qty:'3'},
     {...rawTrades[0],id:'tr_sandbox005',acct:'일반',tradeType:'split',date:'2026-11-26',ratio:2});
   if(getQtyAtDate('격리 ETF','2026-11-25')!==13 || getQtyAtDate('격리 ETF','2026-11-26')!==18)
     throw Error('aggregate record date quantity mismatch');
   rawTrades.splice(-3);
   if(innerWidth===390){
    const cell=document.querySelector('#view-area table tbody tr');
    if(!cell||cell.getBoundingClientRect().bottom>innerHeight)throw Error('First holding must fit in the compact viewport');
    const primary=Array.from(document.querySelectorAll('.mobile-view-primary [data-mobile-view]'),x=>x.dataset.mobileView);
    if(primary.join(',')!=='acct,trades,history,div')throw Error('Missing mobile primary tabs');
    const more=document.querySelector('.mobile-view-more');
    more.click();
    if(document.getElementById('mobile-view-extras').hidden||getComputedStyle(document.getElementById('toolbar-utilities')).display==='none')
      throw Error('More must expose secondary tabs and existing management tools');
    more.click();
    const assetToggle=document.getElementById('btn-asset-summary-more'), asset=document.getElementById('sum-row-2');
    const face=getComputedStyle(assetToggle,'::before'),closedArrow=getComputedStyle(assetToggle,'::after').transform;
    if(getComputedStyle(asset).display!=='none'||assetToggle.getAttribute('aria-expanded')!=='false'||
       !assetToggle.textContent.includes('펼치기')||assetToggle.getAttribute('aria-controls')!==asset.id||
       face.borderTopStyle!=='solid'||face.borderTopColor==='rgba(0, 0, 0, 0)'||closedArrow==='none'||
       Math.abs(assetToggle.getBoundingClientRect().height-32)>1||assetToggle.scrollWidth>assetToggle.clientWidth+1)
      throw Error('Closed assets disclosure: '+JSON.stringify([innerWidth,getComputedStyle(asset).display,assetToggle.getAttribute('aria-expanded'),assetToggle.textContent,face.borderTopStyle,face.borderTopColor,closedArrow,assetToggle.getBoundingClientRect().height,assetToggle.scrollWidth,assetToggle.clientWidth]));
    const hit=assetToggle.getBoundingClientRect();
    if(document.elementFromPoint(hit.x+hit.width/2,hit.y+2)!==assetToggle)
      throw Error('Asset disclosure top touch area must remain available beyond its smaller face');
    assetToggle.click();
    if(getComputedStyle(asset).display==='none'||assetToggle.getAttribute('aria-expanded')!=='true'||
       !assetToggle.textContent.includes('접기')||getComputedStyle(assetToggle,'::after').transform===closedArrow)
      throw Error('Asset summary must expand through its real button');
    assetToggle.click();
    if(getComputedStyle(asset).display!=='none'||assetToggle.getAttribute('aria-expanded')!=='false'||
       !assetToggle.textContent.includes('펼치기'))throw Error('Asset summary must collapse again');
   }

   // Owner-only projected display: exercise the real compact renderer without
   // connecting to any financial service or replacing the stored trade data.
   const priorUrl=GSHEET_API_URL, priorDisplay=_operatingDisplay734;
   GSHEET_API_URL=_OPERATING_PROJECTION_LEGACY734;_operatingDisplay734={};
   _renderOwnerTradeLink734_();
   const sampleRows=Array.from({length:39},(_,i)=>({account:'검사용',code:'F'+String(i).padStart(5,'0'),name:'검사용 종목 '+i,qty:1,cost:1000,price:1000,value:1000,pnl:0,source:i<37?'NH_CLOSE':'FUND_NAV_CARRY@2026-12-22'}));
   const display={date:'2026-12-22',latest:{count:39},accountRows:sampleRows,closeOverlay:{date:'2026-12-23',count:37,prices:sampleRows.slice(0,37).map(r=>({code:r.code,price:1200})),provisional:{scope:'PROVISIONAL_DISPLAY_ONLY734',confirmed:false,financialWrites:0,sourceGeneration:1,date:'2026-12-23',count:39,cost:39000,value:46800,pnl:7800,fxAsOf:'2026-12-22',positions:sampleRows.map(r=>({...r,value:1200,pnl:200}))}}};
   const priorRows=rows,priorDate=document.getElementById('quickDateInput').value;
   document.getElementById('quickDateInput').value=getDateStr(0);
   _operatingDisplay734={target:GSHEET_API_URL,connection:getGsheetConnectionGeneration(),payload:display};
   rows=_operatingDisplayRows734();renderSummary();
   if(document.getElementById('s-total').textContent!==fmt(46800)||rows.some(r=>r.evalAmt!==1000)||!document.getElementById('s-total-sub').textContent.includes('잠정 평가'))throw Error('Provisional main summary must not mutate confirmed rows');
   _setOperatingSummaryBadge734_(display,_operatingProvisionalSummary734_());
   if(!document.getElementById('dateBadge').textContent.includes('잠정 평가'))throw Error('Provisional badge missing');
   _operatingDisplay734={..._operatingDisplay734,payload:{...display,date:'2026-12-23',closeOverlay:null}};
   renderSummary();_setOperatingSummaryBadge734_(_operatingDisplay734.payload,_operatingProvisionalSummary734_());
   if(document.getElementById('s-total').textContent!==fmt(39000)||!document.getElementById('dateBadge').textContent.includes('확정 평가')||document.getElementById('sum-row-1').classList.contains('provisional-summary734'))throw Error('Confirmed automatic summary restoration failed');
   _operatingDisplay734={..._operatingDisplay734,payload:display};renderSummary();
   setStatusLabel('2026-12-22 저장 평가 · 39종목','ok');
   _renderOperatingCloseOverlay734_(display);
   const card=document.querySelector('.action-update-card'), toolbar=document.querySelector('.action-bar');
   const owner=document.getElementById('ownerTradeLink734'), close=document.getElementById('confirmedClosePanel734'),sourcePanel=document.getElementById('operatingSourceStatus734');
   const overview=close.querySelector('.source-close-overview734'), bounds=card.getBoundingClientRect(), bar=toolbar.getBoundingClientRect();
   if(bounds.width<bar.width-3||owner.getBoundingClientRect().right>bounds.right+1||owner.getBoundingClientRect().left<bounds.left-1||
      owner.getAttribute('aria-label')!=='거래 등록·수정 (소유자 원장)'||getComputedStyle(owner).backgroundColor==='rgb(255, 255, 255)'||
      !overview||overview.open||!overview.querySelector('summary').textContent.includes('이전 원천 2종목')||
      sourcePanel.open||card.scrollWidth>card.clientWidth+2)
    throw Error('Operating compact toolbar overflow or missing status '+JSON.stringify({width:innerWidth,card:bounds.width,bar:bar.width,scroll:card.scrollWidth,client:card.clientWidth}));
   if(innerWidth>=1200&&toolbar.getBoundingClientRect().height>190)throw Error('Desktop toolbar leaves unused vertical space');
   overview.querySelector('summary').click();if(!overview.open||!overview.textContent.includes('확정 이력 미저장')||overview.querySelectorAll('.source-status-row734').length!==2||overview.textContent.includes('검사용 종목 0')||[...overview.querySelectorAll('.source-meta734')].some(row=>row.textContent.includes('환율')))throw Error('Missing or duplicated provisional-only details');
   _renderOperatingCloseOverlay734_(display);if(!close.querySelector('.source-close-overview734').open)throw Error('Refresh unexpectedly collapsed details');
   close.querySelector('.source-close-overview734 summary').click();if(close.querySelector('.source-close-overview734').open)throw Error('Cannot collapse provisional details');
   sourcePanel.querySelector('summary').click();if(!sourcePanel.open||!sourcePanel.textContent.includes('원/달러 환율'))throw Error('Source disclosure inaccessible');
   sourcePanel.querySelector('summary').click();

   // Regression: operating route must display verified server trades in both
   // real render entry points, not the unrelated mutable local fixture ledger.
   const tradeArea=document.getElementById('view-area'),priorLocal=JSON.stringify(rawTrades);
   const serverTrade=(date,tradeType,acct,name,code,qty,price,ratio='')=>({date,tradeType,acct,name,code,qty,price,ratio});
   const serverTrades=[serverTrade('2026-12-19','buy','ISA','서버 ETF','005930',2,100),
    serverTrade('2026-12-20','sell','ISA','서버 ETF','005930',1,120),
    serverTrade('2026-12-20','sell','ISA','서버 ETF','005930',1,120),
    serverTrade('2026-12-21','split','일반','서버 주식','000660',2,'',2)];
   _operatingDisplay734={target:GSHEET_API_URL,connection:getGsheetConnectionGeneration(),payload:{...display,generation:14,trades:serverTrades}};
   renderTradesView(tradeArea);
   if(tradeArea.querySelectorAll('[data-operating-trade-row734]').length!==4||
      !tradeArea.textContent.includes('전체 4건')||!tradeArea.textContent.includes('분할')||
      tradeArea.querySelector('[data-trade-action],#sync-btn-trades,input[type=checkbox]'))
     throw Error('Operating trade list missing, duplicate collapsed, or mutable controls exposed');
   const tradeSearch=tradeArea.querySelector('[data-operating-trade-filter734=query]');
   tradeSearch.value='005930';tradeSearch.dispatchEvent(new Event('input',{bubbles:true}));
   if(tradeArea.querySelectorAll('[data-operating-trade-row734]').length!==3||document.activeElement===null)
     throw Error('Operating trade code filter incorrect');
   const tradeAcct=tradeArea.querySelector('[data-operating-trade-filter734=account]');
   tradeAcct.value='일반';tradeAcct.dispatchEvent(new Event('change',{bubbles:true}));
   if(tradeArea.querySelectorAll('[data-operating-trade-row734]').length!==0||!tradeArea.textContent.includes('검색 결과가 없습니다'))throw Error('Operating trade account filter');
   renderTradeGroupView(tradeArea);
   if(tradeArea.querySelectorAll('[data-operating-trade-group734]').length!==2||
      tradeArea.querySelectorAll('[data-operating-trade-row734]').length!==4||
      tradeArea.querySelector('[data-tg-action]'))throw Error('Operating grouped trade list incorrect or editable');
   const details=tradeArea.querySelector('[data-operating-trade-group734]');
   details.querySelector('summary').click();if(!details.open)throw Error('Operating grouped trade details do not open');
   _operatingDisplay734={..._operatingDisplay734,connection:getGsheetConnectionGeneration()+1};
   renderTradesView(tradeArea);
   if(!tradeArea.textContent.includes('조회 자료가 아직 없습니다')||tradeArea.querySelector('[data-operating-trade-row734]')||JSON.stringify(rawTrades)!==priorLocal)
     throw Error('Operating connection mismatch must not expose stale or local trade rows');
   _operatingDisplay734={target:GSHEET_API_URL,connection:getGsheetConnectionGeneration(),payload:{...display,generation:14,trades:[{...serverTrades[0],date:'2026-12-30'}]}};
   renderTradeGroupView(tradeArea);
   if(!tradeArea.textContent.includes('검증 실패')||tradeArea.querySelector('[data-operating-trade-row734]'))throw Error('Operating future transaction not rejected');
   _operatingTradeFilters734.trades.query='';_operatingTradeFilters734.trades.account='';

   // Integrated managed read context: verified projection, no legacy ledger
   // mutation or incomplete local backup. Real PC/mobile renderers.
   const priorAux=_operatingAux734;
   const verifiedServerTrades=[serverTrade('2026-12-19','buy','ISA','서버 ETF','005930',5,100),serverTrade('2026-12-20','sell','ISA','서버 ETF','005930',1,120)];
   const officialDiv=[{code:'005930',name:'서버 ETF',recordDate:'2026-12-20',payDate:'2026-12-22',perShareKrw:25,source:'SEIBRO'}];
   _operatingDisplay734={target:GSHEET_API_URL,connection:getGsheetConnectionGeneration(),payload:{...display,generation:14,latest:{date:display.date,count:39,value:39000,cost:39000,pnl:0},trades:verifiedServerTrades,dividends:officialDiv,history:[{date:'2026-12-19',value:1000,cost:1000,pnl:0},{date:'2026-12-20',value:900,cost:900,pnl:0}]}};
   _operatingAux734=null;
   const rr=_operatingReadContext734_();
   if(rr.state!=='verified'||rr.trades.length!==2||rr.dividends.length!==1||_operatingDividendRows734_(rr)[0].qtyBasis!==4||
      _operatingCashflowSource734_().length!==2)throw Error('Common source or record quantity mismatch');
   renderDivView(tradeArea);
   if(!tradeArea.textContent.includes('공시 분배금 1건 / 1종목')||!tradeArea.textContent.includes('실입금')||tradeArea.textContent.includes('보유 종목이 없어요'))throw Error('Operating dividend source not rendered');
   renderSummary();
   if(document.getElementById('s-net').textContent!=='통합 확인 필요'||document.getElementById('loan-summary-bal').textContent!=='미확인')throw Error('Missing assets fabricated as zero');
   renderAssetView(tradeArea);
   if(!tradeArea.textContent.includes('미확인 · 0원으로 계산하지 않음')||tradeArea.querySelector('[data-asset-action]'))throw Error('Unverified assets unsafe controls or zero');
   const partial=_operatingReport734_();
   if(partial.restorableBackup!==false||partial.trades.length!==2||partial.dividends.length!==1||partial.assetSettings!==null||partial.trades.some(x=>x._displayOrder!==undefined))throw Error('Unsafe projection export');
   _operatingAux734={target:GSHEET_API_URL,connection:getGsheetConnectionGeneration(),..._operatingAuxFromSettings734_({REAL_ESTATE:{currentValue:1000},LOAN:{balance:100,originalAmt:200,remainingMonths:5},ACCT_TAX_TYPES:{ISA:'ISA'}})};
   renderSummary();if(document.getElementById('s-net').textContent!==fmt(47700))throw Error('Verified settings reference net worth mismatch');
   renderAssetView(tradeArea);if(!tradeArea.textContent.includes('기존 저장 설정 조회')||tradeArea.textContent.includes('미확인 · 0원으로 계산하지 않음'))throw Error('Verified asset setting not rendered');
   if(!_renderOperatingMaster734_(tradeArea)||!tradeArea.textContent.includes('보유 39종목')||tradeArea.querySelector('[data-stock-action]'))throw Error('Managed master not projected');
   renderPlanView(tradeArea);
   if(!tradeArea.textContent.includes('계산 보류')||!tradeArea.textContent.includes('확정 금융자산')||tradeArea.querySelector('[data-plan-action=save-weights]'))throw Error('Managed plan silently calculates unknown values');

   // Deep menu audit: source account filters, actual click dispatch, link, pending date,
   // managed failures and hypothetical calculations. All data are isolated fixtures.
   const originalView=currentView,oldAcct=acctFilter,oldType=typeFilter,oldGroup={..._operatingTradeFilters734.tradegroup};
   renderAcctView(tradeArea);
   if(!tradeArea.querySelector('[data-portfolio-action="acct-filter"][data-value="검사용"]'))throw Error('Managed account shortcut missing');
   const accountHeader=tradeArea.querySelector('[data-table-action="open-filter"][data-col="acct"]');
   accountHeader.click();const drop=tradeArea.querySelector('.col-filter-dropdown');
   if(!drop)throw Error('Account column filter did not open');
   drop.querySelector('[data-cfd-action="toggle-all"][data-checked="0"]').click();
   if(!drop.isConnected||drop.querySelector('input[type=checkbox]:checked'))throw Error('Column filter toggle intercepted by header');
   drop.querySelector('[data-cfd-action="apply"]').click();
   if(tradeArea.querySelectorAll('tbody tr').length!==0)throw Error('Empty account selection must not mean all');
   clearAllTableFilters('tbl_acct');
   goToTradeGroup('서버 ETF','005930');
   if(tradeArea.querySelectorAll('[data-operating-trade-row734]').length!==2||!tradeArea.querySelector('[data-operating-trade-group734]').open)throw Error('Selected code did not open its own trade group');

   // Query date before any graph/benchmark snapshots exist: independently
   // confirmed owner summary, latest detailed rows and pending day are distinct.
   const historyPrior=_operatingDisplay734.payload.history,prevHist=__histState.snapshots;
   _operatingDisplay734.payload={..._operatingDisplay734.payload,history:[...historyPrior,{date:display.date,value:39000,cost:39000,pnl:0}]};
   renderHistoryView(tradeArea);__histState.snapshots=[];
   document.getElementById('histDetailDate').value=display.date;_renderHistoryDateDetail([]);
   if(!document.getElementById('histDateDetail').textContent.includes('확정 저장 평가')||document.querySelectorAll('#histDateItems tbody tr').length!==39)throw Error('Latest detail depends on graph loading');
   document.getElementById('histDetailDate').value='2026-12-20';_renderHistoryDateDetail([]);
   if(!document.getElementById('histDateDetail').textContent.includes('확정 저장 평가'))throw Error('Past stored date depends on graph range');
   document.getElementById('histDetailDate').value='2026-12-23';_renderHistoryDateDetail([]);
   if(!document.getElementById('histDateDetail').textContent.includes('잠정 평가 · 확정 원천 대기'))throw Error('Pending day not separated before query');
   _operatingDisplay734.payload={..._operatingDisplay734.payload,history:historyPrior};__histState.snapshots=prevHist;__histState.detailDate='';
   // Verify the actual download button creates a non-restorable report Blob,
   // without saving any private fixture or invoking browser download consent.
   const originalClick=HTMLAnchorElement.prototype.click,originalCreate=URL.createObjectURL,originalRevoke=URL.revokeObjectURL;let capturedBlob=null,downloadName='';
   HTMLAnchorElement.prototype.click=function(){downloadName=this.download;};
   URL.createObjectURL=function(blob){capturedBlob=blob;return 'blob:fixture';};URL.revokeObjectURL=function(){};
   _exportOperatingReport734_();HTMLAnchorElement.prototype.click=originalClick;URL.createObjectURL=originalCreate;URL.revokeObjectURL=originalRevoke;
   const captured=capturedBlob?JSON.parse(await capturedBlob.text()):null;
   if(!downloadName.endsWith('.json')||captured?.restorableBackup!==false||captured.trades.length!==2||captured.dividends.length!==1)throw Error('Actual JSON report blob mismatch');
   const filtered=_operatingDividendFilteredRows734_(rr,{year:'2026',code:'005930',account:'ISA'});
   if(filtered.length!==1||filtered[0].qtyBasis!==4||_operatingDividendFilteredRows734_(rr,{year:'2025',code:'',account:''}).length!==0)throw Error('Dividend account/year filter');
   if(_operatingScenarioBuy734_(rr,{}).error===undefined||_operatingScenarioBuy734_(rr,{cash:'1000',['w:'+rr.accountRows[0].code]:50}).error)throw Error('Buying scenario input gate');
   if(_operatingScenarioTax734_({foreign:'3500000'}).foreign!==220000||_operatingScenarioTax734_({}).error===undefined)throw Error('Hypothetical tax input gate');
   const ret=_operatingScenarioRetire734_(rr,{start:'100000',age:'50',target:'50',years:'1',monthly:'0',living:'100',other:'0',pre:'0',post:'0',inflation:'0',loanAnnual:'0'});
   if(ret.error||ret.rows[0].endingAssets!==98800||_operatingScenarioRetire734_(rr,{}).error===undefined)throw Error('Retirement explicit-input scenario');
   if(!_renderOperatingConnection734_(tradeArea)||tradeArea.querySelector('#btn-open-fund-nav-recovery,#btn-save-nh-config,#btn-clear-gsheet-url')||!tradeArea.textContent.includes('인증 검증 완료'))throw Error('Managed external connection routes legacy controls');
   if(isGsheetPortfolioWriteReady({targetUrl:GSHEET_API_URL,allowDuringRestore:true})!==false)throw Error('Managed write guard allowed bypass');
   const savedRefresh=_refreshOperatingDisplay734, savedLoad=loadSettings;let refreshes=0,legacyLoads=0;
   _refreshOperatingDisplay734=async()=>{refreshes++;return false};loadSettings=async()=>{legacyLoads++;throw Error('legacy write route')};
   document.getElementById('quickDateInput').value='2026-12-19';await quickFetchByDate();await autoLoadPrices();await pollCurrentPrices();
   _refreshOperatingDisplay734=savedRefresh;loadSettings=savedLoad;
   if(refreshes!==3||legacyLoads!==0||!document.getElementById('quickDateInput').disabled)throw Error('Managed route failure escaped to legacy');
   const savedRequest=requestGsheetActionJson;let auxReads=0;_operatingAux734=null;currentView='history';
   requestGsheetActionJson=async()=>{auxReads++;throw Error('fixture failure')};await _refreshOperatingAux734_();
   await _refreshOperatingAux734_();if(auxReads!==1)throw Error('Rapid auxiliary retry not coalesced');
   _operatingAux734.attemptAt='2000-01-01T00:00:00.000Z';
   requestGsheetActionJson=async()=>{auxReads++;return {status:'ok',settings:{REAL_ESTATE:{currentValue:1000},LOAN:{balance:100,originalAmt:200,remainingMonths:5},ACCT_TAX_TYPES:{ISA:'ISA'}}}};
   await _refreshOperatingAux734_();if(_operatingAux734.state!=='verified'||auxReads!==2)throw Error('Auxiliary retry did not recover');
   requestGsheetActionJson=async()=>{auxReads++;throw Error('fixture failure')};await _refreshOperatingAux734_(true);
   if(!_operatingAux734.stale||_operatingAux734.loan.balance!==100)throw Error('Auxiliary latest good data lost');
   requestGsheetActionJson=savedRequest;
   currentView=originalView;acctFilter=oldAcct;typeFilter=oldType;_operatingTradeFilters734.tradegroup=oldGroup;
   _operatingDisplay734={..._operatingDisplay734,connection:getGsheetConnectionGeneration()+1};
   if(_operatingCashflowSource734_()!==null||_operatingReport734_()!==null)throw Error('Cross-connection data leaked');
   _operatingAux734=priorAux;
   GSHEET_API_URL=priorUrl;_operatingDisplay734=priorDisplay;rows=priorRows;document.getElementById('quickDateInput').value=priorDate;renderSummary();
   owner.remove();close.remove();sourcePanel.remove();
   const summary=['s-total','s-pnl'].map(id=>document.getElementById(id).textContent.trim());
   document.getElementById('screen-proof').textContent=JSON.stringify({results,summary,width:innerWidth});
  }catch(e){document.getElementById('screen-proof').textContent='fixture error: '+e.message+' at '+String(e.stack||'').split('\\n')[1];}
 },500));`;
 const source=fs.readFileSync(path.join(root,'index.html'),'utf8');
 // Copy local scripts/styles; CSP denies all requests to external origins and all API writes.
 fs.cpSync(root,served,{recursive:true});
 const html=source.replace('<head>',`<head><meta http-equiv="Content-Security-Policy" content="default-src 'self' data:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'none'; worker-src 'none'"><script>${seed}</script>`)
  .replace('</body>',`<output id="screen-proof"></output><script>${setup}</script></body>`);
 fs.writeFileSync(page,html);
 // file:// localStorage behavior is undefined across browser processes. Use one
 // real loopback origin throughout; CSP still denies every connection from the app.
 const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8',
   '.css':'text/css; charset=utf-8','.json':'application/json','.svg':'image/svg+xml',
   '.png':'image/png','.woff2':'font/woff2','.webmanifest':'application/manifest+json'};
 server=createServer((req,res)=>{
   try{
    const origin='http://127.0.0.1:'+server.address().port;
    if(req.method!=='GET'||req.headers.host!==new URL(origin).host||!req.url?.startsWith('/'))
      throw Error('Invalid fixture request');
    const url=new URL(req.url,origin);
    const target=path.resolve(served,'.'+decodeURIComponent(url.pathname));
    if(url.origin!==origin||!target.startsWith(served+path.sep)||!fs.statSync(target).isFile())
      throw Error('Invalid fixture asset');
    res.writeHead(200,{'content-type':types[path.extname(target)]||'application/octet-stream','cache-control':'no-store'});
    res.end(fs.readFileSync(target));
   }catch{
    res.writeHead(404);res.end();
   }
 });
 await new Promise((resolve,reject)=>{
   server.once('error',reject);
   server.listen(0,'127.0.0.1',resolve);
 });
 const pageUrl='http://127.0.0.1:'+server.address().port+'/index.html';
 let reference;
 for(const width of [1440,500,412,390]){
  for(const stage of ['edit','reopen','reload']){
   const body=await readFixtureInChrome({profile:path.join(dir,'profile-'+width),
     width,url:pageUrl+'#'+stage});
   assert(body && body.startsWith('{'),body||'Missing browser result');
   const proof=JSON.parse(body);
   assert.equal(proof.width,width,'Expected exact isolated viewport');
   assert.deepEqual(proof.results,[8,110,880,1120,240,80,2]);
   assert(proof.summary.every(s=>s&&s!=='-'));
   if(!reference)reference=proof.summary;
   assert.deepEqual(proof.summary,reference);
   console.log(JSON.stringify({stage,...proof,financialWrites:0}));
  }
 }
}finally{
 if(server?.listening)await new Promise(resolve=>server.close(resolve));
 fs.rmSync(dir,{recursive:true,force:true});
}
