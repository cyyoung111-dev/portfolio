import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';

const html=fs.readFileSync('src/web/index.html','utf8'),s=fs.readFileSync('src/web/features/settings/settings_fetch.js','utf8');
const slice=(a,b)=>{const start=s.indexOf(a),end=s.indexOf(b,start+1);assert.ok(start>=0&&end>start);return s.slice(start,end)};
const card=html.match(/<div class="action-update-card">[^]*?<div id="parallel-price-status"[^>]*><\/div>\s*<\/div>/)?.[0];
assert.ok(card);
const source=slice('function setStatusLabel(','function _resolvePriceDateLabel(')+
 slice('let _fullPortfolioUpdateInProgress','function getDateStr(')+
 slice('function _needsServerOnlyPriceLookup()', 'function startPricePolling()');
const cases=String.raw`
const check=(v,label)=>{if(!v)throw Error(label)};
const $el=id=>document.getElementById(id), getDateStr=()=> '2026-12-08';
let GSHEET_API_URL='https://fixture.invalid/exec',generation=1,_gsSettingsLoadEpoch=0;
let fullFinish,priceFinish,auth=true,action=[],polls=0,financeWrites=0,restores=0,run=0;
const getGsheetConnectionGeneration=()=>generation;
const isGsheetConnectionCurrent=(target,g)=>target===GSHEET_API_URL&&g===generation;
const _renderUnavailablePriceBadge=()=>{},refreshAll=()=>{},_priceStatusLayout=(a,b,c,d)=>[a,b,c,d].join(' ');
const _gsBootRestored=true,_gsPortfolioRestoreRequired=false;
const stopWrite=()=>{financeWrites++;throw Error('WRITER_CALL')};const fetchFromGsheet=stopWrite;
const loadSettings=()=>{restores++;_gsSettingsLoadEpoch++;return new Promise(r=>{fullFinish=r})};
const getGsheetSettingsLoadFailure=()=> 'SYNC_RECEIPT_PARTIAL';
const pollCurrentPrices=async()=>{polls++;return true};
async function requestGsheetActionJson(name,data,opts){
 check(opts.retry===0&&opts.targetUrl===GSHEET_API_URL&&opts.generation===generation,'unexpected transport contract');
 action.push(name);
 if(!auth)return {status:'error',errorCode:'AUTH_REQUIRED'};
 if(name==='getHoldings')return {status:'ok',holdings:[{code:'005930',qty:1,assetType:'주식'},{code:'F00001',qty:1,assetType:'펀드'}]};
 if(name!=='getPriceHistory')return stopWrite();
 check(data.codes==='005930,F00001'&&data.to==='2026-12-08','scope');
 await new Promise(r=>{priceFinish=r});
 return {status:'ok',prices:{'005930':[{date:'2026-12-08',price:12345}],F00001:[{date:'2026-12-07',price:87654}]}};
}
`;
const run=String.raw`
const full=$el('quickFetchBtn'), price=$el('quickPriceBtn'), result=$el('parallel-price-status'), sync=$el('price-updated-label'), day=$el('quickDateInput');
const tick=()=>new Promise(r=>setTimeout(r,0));
let f,p;
full.addEventListener('click',()=>{f=quickFetchByDate()});price.addEventListener('click',()=>{p=refreshCurrentPricesOnly()});
day.value=getDateStr(0);day.addEventListener('input',_resetParallelPriceStatus);
(async()=>{
 check((innerWidth>=1000 && !matchMedia('(max-width: 600px)').matches)||(innerWidth<=600&&matchMedia('(max-width: 600px)').matches),'viewport is neither PC nor narrow');
 full.click();await tick();
 check(full.disabled&&!price.disabled&&restores===1,'restore owns only its button');
 price.click();price.click();await tick();
 check(full.disabled&&price.disabled&&action.join(',')==='getHoldings,getPriceHistory','one concurrent read only');
 priceFinish();check(await p,'read resolves while restore active');
 check(full.disabled&&!price.disabled&&action.join(',')==='getHoldings,getPriceHistory,getHoldings','lookup does not unlock restore');
 check(result.textContent.includes('저장 단가')&&result.textContent.includes('저장 총 평가액')&&result.textContent.includes('2026-12-07'),'labels and date');
 check(sync.textContent.includes('복원 중')&&!sync.textContent.includes('서버 저장값'),'separate status');
 fullFinish(false);await f;
 check(!full.disabled&&!price.disabled&&sync.textContent.includes('재계산 완료를 확인하지 못했습니다')&&!result.hidden,'restore warning survives');
 day.value='2026-12-07';day.dispatchEvent(new Event('input'));check(result.hidden&&!result.textContent,'date invalidates result');
 day.value=getDateStr(0);await refreshCurrentPricesOnly();check(polls===1,'non-restore current quote preserved');
 full.click();await tick();price.click();await tick();
 fullFinish(false);await f;check(price.disabled&&!full.disabled,'restore finishing first does not unlock lookup');
 generation++;priceFinish();check(await p===false&&result.hidden,'stale source never appears');
 full.click();await tick();auth=false;price.click();await p;
 check(result.textContent.includes('서버 저장값 확인 불가')&&full.disabled&&!price.disabled,'auth error fail closed');
 fullFinish(false);await f;
 check(financeWrites===0&&restores===3,'no extra starts or finance mutations');
 document.body.dataset.result='PASS_'+(innerWidth<=600?'MOBILE':'PC');
})().catch(e=>{document.body.dataset.result='FAIL';document.body.append('FAIL '+e.message)});
`;
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'price-read-restore-'));
try{
 const loc=path.join(dir,'trial.html');fs.writeFileSync(loc,'<!doctype html><html><head><meta charset=utf-8><meta name=viewport content="width=device-width, initial-scale=1"></head><body>'+card+'<script>'+cases+'\n'+source+'\n'+run+'</script></body></html>');
 const chrome=[process.env.CHROME_BIN,'google-chrome','chromium','chromium-browser'].filter(Boolean).find(c=>spawnSync(c,['--version'],{timeout:5000}).status===0);
 assert.ok(chrome,'Chromium required for both viewport checks');
 for(const [width,view]of [[1440,'PC'],[500,'MOBILE']]){
   const r=spawnSync(chrome,['--headless','--no-sandbox','--no-first-run','--disable-background-networking','--disable-renderer-backgrounding','--disable-background-timer-throttling','--virtual-time-budget=2200','--dump-dom','--window-size='+width+',900','--user-data-dir='+path.join(dir,view),pathToFileURL(loc).href],{encoding:'utf8',timeout:20000});
   assert.equal(r.status,0,r.stderr?.slice(-1200));
   assert.ok(r.stdout.includes('data-result="PASS_'+view+'"'),(r.stdout.match(/FAIL [^<]+/g)||[]).at(-1)||'Browser did not complete '+view);
 }
 console.log('PRICE_RESTORE_PARALLEL_PASS PC-and-mobile-Chromium network=0 financeWrites=0');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
