import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';

const html=fs.readFileSync('src/web/index.html','utf8'),s=fs.readFileSync('src/web/features/settings/settings_fetch.js','utf8');
const slice=(a,b)=>{const start=s.indexOf(a),end=s.indexOf(b,start+1);assert.ok(start>=0&&end>start);return s.slice(start,end)};
const toolbar=html.split('<!-- ACTION BAR -->')[1]?.split('<!-- TAB SETTINGS OVERLAY -->')[0];
assert.ok(toolbar?.includes('id="parallel-price-status"')&&toolbar.includes('id="viewSwitcher"'));
const styles = Array.from(html.matchAll(/href="(styles\/[^"?]+\.css)\?/g),
  ([, f]) => fs.readFileSync('src/web/'+f,'utf8')).join('\n');

const source=slice('function _priceStatusLayout(', 'function _pricePortfolioSummary(')+
 slice('function setStatusLabel(','function _resolvePriceDateLabel(')+
 slice('let _fullPortfolioUpdateInProgress','function getDateStr(')+
 slice('function _needsServerOnlyPriceLookup()', 'function startPricePolling()');
const cases=String.raw`
const check=(v,label)=>{if(!v)throw Error(label)};
const $el=id=>document.getElementById(id), getDateStr=()=> '2026-12-08';
let GSHEET_API_URL='https://fixture.invalid/exec',generation=1,_gsSettingsLoadEpoch=0;
let fullFinish,priceFinish,auth=true,emptyPrices=false,omitStock=false,fault='',action=[],polls=0,financeWrites=0,restores=0,run=0;
const getGsheetConnectionGeneration=()=>generation;
const isGsheetConnectionCurrent=(target,g)=>target===GSHEET_API_URL&&g===generation;
const _renderUnavailablePriceBadge=()=>{},refreshAll=()=>{};
const _gsBootRestored=true;let _gsPortfolioRestoreRequired=false;
const stopWrite=()=>{financeWrites++;throw Error('WRITER_CALL')};const fetchFromGsheet=stopWrite;
const loadSettings=()=>{restores++;_gsSettingsLoadEpoch++;return new Promise(r=>{fullFinish=r})};
const getGsheetSettingsLoadFailure=()=> 'SYNC_RECEIPT_PARTIAL';
const pollCurrentPrices=async()=>{polls++;return true};
async function requestGsheetActionJson(name,data,opts){
 check(opts.retry===0&&opts.targetUrl===GSHEET_API_URL&&opts.generation===generation,'unexpected transport contract');
 action.push(name);
 if(!auth)return {status:'error',message:'인증 실패'};
 if(fault==='quota'&&name==='getHoldings')return {status:'error',errorCode:'HTTP_429'};
 if(fault==='malformed'&&name==='getHoldings')return {status:'ok',holdings:'<b>private-fixture-token</b>'};
 if(fault==='timeout'&&name==='getPriceHistory')return {status:'error',errorCode:'CLIENT_TIMEOUT',message:'private-fixture-token'};
 if(fault==='throw'&&name==='getPriceHistory')throw new Error('private-fixture-token');
 if(fault==='verifyDenied'&&name==='getHoldings'&&action.at(-2)==='getPriceHistory')return {status:'error',errorCode:'HTTP_403'};
 if(fault==='moved'&&name==='getHoldings'&&action.at(-2)==='getPriceHistory')return {status:'ok',holdings:[]};
 if(name==='getHoldings')return {status:'ok',holdings:[{code:'005930',qty:1,assetType:'주식'},{code:'F00001',qty:1,assetType:'펀드'}]};
 if(name!=='getPriceHistory')return stopWrite();
 check(data.codes==='005930,F00001'&&data.to==='2026-12-08','scope');
 await new Promise(r=>{priceFinish=r});
 return {status:'ok',prices:emptyPrices?{}:{...(omitStock?{}:{'005930':[{date:'2026-12-08',price:12345}]}),F00001:[{date:'2026-12-07',price:87654}]}};
}
`;
const run=String.raw`
const full=$el('quickFetchBtn'), price=$el('quickPriceBtn'), result=$el('parallel-price-status'), sync=$el('price-updated-label'), day=$el('quickDateInput');
const tick=()=>new Promise(r=>setTimeout(r,0));
// The actual application generates these view tabs at startup. Use labels of
// the same lengths while keeping this rendering fixture independent of app I/O.
const views=$el('viewSwitcher');
views.innerHTML=['종목별','섹터별','계좌별','거래 관리','종목별 거래','손익 그래프','배당','부동산','투자 계획']
  .map(x=>'<button class="vs-btn" type="button"><span class="vs-btn-label">'+x+'</span></button>').join('');
const card=document.querySelector('.action-update-card'), menu=document.querySelector('.action-menu-stack');
const rect=e=>e.getBoundingClientRect(), nearly=(a,b)=>Math.abs(a-b)<=1;
function checkToolbarGeometry(){
 const front=rect($el('toolbar-utilities')), tabs=rect(views), top=rect(card), right=rect(menu);
 const buttonSizes=[rect(full).height,rect(price).height];
 check(buttonSizes.every(n=>n>0),'both lookup buttons are visible');
 if(matchMedia('(min-width: 1100px)').matches){
   check(nearly(top.top,right.top)&&nearly(top.bottom,tabs.bottom)&&nearly(tabs.bottom,right.bottom),
    'normal desktop cards align with the two right rows: '+top.bottom+' / '+tabs.bottom);
   check(front.bottom<tabs.top&&nearly(front.right,tabs.right),'right rows and edge stable');
   const width=rect(full).width, menuTop=right.top, saved=sync.innerHTML, savedClass=sync.className;
   setStatusLabel('⚠️ '+('복원 미확인 거래는 원본을 보호합니다. ').repeat(14),'warn');
   check(rect(card).bottom>rect(views).bottom&&nearly(rect(menu).top,menuTop),'long warning grows without shifting right menu');
   check(rect(sync).bottom<=rect(card).bottom&&nearly(rect(full).width,width)&&nearly(rect(full).height,buttonSizes[0])&&nearly(rect(price).height,buttonSizes[1]),'warning not clipped and button sizes unchanged');
   const open='<details class="price-lookup-summary" open><summary class="price-lookup-summary-head">조회 상세</summary>'+
     ('<p>확인한 조회 상세 단계</p>').repeat(14)+'</details>';
   setStatusLabel(_priceStatusLayout('복원 중','','',open),'warn');
   const panel=sync.querySelector('details');
   check(panel.open&&rect(panel).height>0&&rect(panel).bottom<=rect(card).bottom
     &&nearly(rect(menu).top,menuTop)&&nearly(rect(full).width,width),'expanded detail stays visible and right menu anchored');
   setStatusLabel(saved,savedClass.includes('sl-idle')?'idle':'loading');
 }else{
   check(right.top>=top.bottom&&rect(card).height!==right.height,'mobile preserves stacked intrinsic layout');
 }
}

let f,p;
full.addEventListener('click',()=>{f=quickFetchByDate()});price.addEventListener('click',()=>{p=refreshCurrentPricesOnly()});
day.value=getDateStr(0);day.addEventListener('input',_resetParallelPriceStatus);
(async()=>{
 check((innerWidth>=1000 && !matchMedia('(max-width: 600px)').matches)||(innerWidth<=600&&matchMedia('(max-width: 600px)').matches),'viewport is neither PC nor narrow');
 const visible=el=>!!el && el.getClientRects().length>0 && getComputedStyle(el).visibility==='visible';
 check(result.hidden&&!visible(result)&&result.getBoundingClientRect().height===0,'initial hidden panel reserves no space');
 checkToolbarGeometry();
 full.click();await tick();
 check(full.disabled&&!price.disabled&&restores===1,'restore owns only its button');
 price.click();price.click();await tick();
 check(full.disabled&&price.disabled&&action.join(',')==='getHoldings,getPriceHistory','one concurrent read only');
 priceFinish();check(await p,'read resolves while restore active');
 check(full.disabled&&!price.disabled&&action.join(',')==='getHoldings,getPriceHistory,getHoldings','lookup does not unlock restore');
 check(result.classList.contains('sl-ok')&&result.textContent==='✅ 서버 저장값 2/2건 · 실시간 아님'&&!result.querySelector('details'),'complete is compact and has no box or warning');
 omitStock=true;price.click();await tick();priceFinish();check(await p,'partial read resolves');
 check(result.classList.contains('sl-warn')&&result.textContent.includes('서버 저장값 1/2건 · 누락 1건'),'partial has explicit warning');
 check(!result.textContent.includes('저장 단가')&&result.textContent.includes('저장 총 평가액')&&result.textContent.includes('2026-12-07'),'partial details preserve type and date');
 check(sync.textContent.includes('복원 중')&&!sync.textContent.includes('서버 저장값'),'separate status');
 // The original toolbar toggle can be enabled while the second result is visible.
 const mainToggle=$el('btn-price-lookup-toggle');
 const mainDetail='<details class="price-lookup-summary"><summary class="price-lookup-summary-head">기존 조회 상세</summary>기존 내용</details>';
 const native=result.querySelector('details'), trigger=native?.querySelector('summary');
 check(visible(trigger),'stored detail is visible before original toggle is enabled');
 setStatusLabel(_priceStatusLayout('복원 중','','',mainDetail),'warn');
 check(!mainToggle.disabled&&!visible(sync.querySelector('summary')),'existing toolbar owns only its own native trigger');
 check(visible(trigger),'stored detail trigger visible while original toolbar toggle enabled');
 check(trigger.textContent.trim()==='서버 저장값 상세 보기','clear detail label');
 check(!native.open&&native.getBoundingClientRect().height<=trigger.getBoundingClientRect().height+2,'detail collapsed by default');
 trigger.click();
 check(native.open&&visible(native.querySelector('li'))&&!sync.querySelector('details').open,'stored detail opens alone');
 const bounds=result.getBoundingClientRect(), details=native.getBoundingClientRect();
 check(details.left>=bounds.left-1&&details.right<=bounds.right+1&&details.bottom<=bounds.bottom+1,'detail expands inside its own status area');
 trigger.click();check(!native.open,'stored detail closes');

 fullFinish(false);await f;
 check(!full.disabled&&!price.disabled&&sync.textContent.includes('재계산 완료를 확인하지 못했습니다')&&!result.hidden&&visible(sync),'restore warning survives');
 day.value='2026-12-07';day.dispatchEvent(new Event('input'));check(result.hidden&&!result.textContent&&!visible(result)&&result.getBoundingClientRect().height===0,'date invalidates result without blank box');
 day.value=getDateStr(0);await refreshCurrentPricesOnly();check(polls===1,'non-restore current quote preserved');
 full.click();await tick();price.click();await tick();
 fullFinish(false);await f;check(price.disabled&&!full.disabled,'restore finishing first does not unlock lookup');
 generation++;priceFinish();check(await p===false&&result.hidden,'stale source never appears');
 full.click();await tick();auth=false;price.click();await p;
 check(result.textContent.includes('보유 목록 조회: 인증 또는 권한 거부')&&full.disabled&&!price.disabled&&visible(result)&&!result.querySelector('details'),'auth error visible without an empty box');
 fullFinish(false);await f;
 auth=true;omitStock=false;emptyPrices=true;full.click();await tick();price.click();await tick();priceFinish();await p;
 check(visible(result)&&result.textContent.includes('서버 저장값 없음')&&!result.querySelector('details'),'no data text visible without empty details');
 fullFinish(false);await f;
 const savedWarning=sync.textContent;
 _gsPortfolioRestoreRequired=true;auth=false;
 price.click();check(await p===false,'standalone stored read failure');
 check(visible(result)&&result.textContent.includes('서버 저장값 확인 불가')
   &&!result.querySelector('details')&&sync.textContent===savedWarning,'standalone error no blank box, keeps restore warning');
 auth=true;emptyPrices=false;price.click();await tick();priceFinish();check(await p,'standalone stored read success');
 check(result.classList.contains('sl-ok')&&result.textContent.includes('2/2건')
   &&!result.querySelector('details')&&sync.textContent===savedWarning,'standalone success compact, keeps restore warning');
 for (const [kind,label,entersPrice,sequence] of [
   ['quota','보유 목록 조회: 서버 요청 한도',false,['getHoldings']],
   ['malformed','보유 목록 조회: 응답 형식 불일치',false,['getHoldings']],
   ['timeout','가격이력 조회: 응답 시간 초과',false,['getHoldings','getPriceHistory']],
   ['throw','가격이력 조회: 서버 응답 확인 불가',false,['getHoldings','getPriceHistory']],
   ['verifyDenied','보유 목록 재확인: 인증 또는 권한 거부',true,['getHoldings','getPriceHistory','getHoldings']],
   ['moved','보유 목록 재확인: 조회 중 보유 목록 변경',true,['getHoldings','getPriceHistory','getHoldings']]
 ]) {
   fault=kind;action=[];price.click();
   if(entersPrice){await tick();priceFinish();}
   check(await p===false,'fail-closed '+kind);
   check(result.textContent.includes(label)&&!result.textContent.includes('private-fixture-token')
     &&!result.querySelector('details')&&sync.textContent===savedWarning,'local-only failure label '+kind);
   check(action.join()===sequence.join(),'no extra read or retry '+kind);
 }
 check(financeWrites===0&&restores===4,'no extra starts or finance mutations');
 document.body.dataset.result='PASS_'+(innerWidth<=600?'MOBILE':'PC');
})().catch(e=>{document.body.dataset.result='FAIL';document.body.append('FAIL '+e.message)});
`;
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'price-read-restore-'));
try{
 const loc=path.join(dir,'trial.html');fs.writeFileSync(loc,'<!doctype html><html><head><meta charset=utf-8><meta name=viewport content="width=device-width, initial-scale=1"><style>'+styles+'</style></head><body><div class="wrap">'+toolbar+'</div>'+'<script>'+cases+'\n'+source+'\n'+run+'</script></body></html>');
 const chrome=[process.env.CHROME_BIN,'google-chrome','chromium','chromium-browser'].filter(Boolean).find(c=>spawnSync(c,['--version'],{timeout:5000}).status===0);
 assert.ok(chrome,'Chromium required for both viewport checks');
 for(const [width,view]of [[1440,'PC'],[1280,'PC'],[500,'MOBILE']]){
   const r=spawnSync(chrome,['--headless','--no-sandbox','--no-first-run','--disable-background-networking','--disable-renderer-backgrounding','--disable-background-timer-throttling','--virtual-time-budget=2200','--dump-dom','--window-size='+width+',900','--user-data-dir='+path.join(dir,view),pathToFileURL(loc).href],{encoding:'utf8',timeout:20000});
   assert.equal(r.status,0,r.stderr?.slice(-1200));
   assert.ok(r.stdout.includes('data-result="PASS_'+view+'"'),(r.stdout.match(/FAIL [^<]+/g)||[]).at(-1)||'Browser did not complete '+view);
 }
 console.log('PRICE_RESTORE_PARALLEL_PASS PC-and-mobile-Chromium network=0 financeWrites=0');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
