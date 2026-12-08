import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash,X509Certificate} from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {setTimeout as delay} from 'node:timers/promises';
import {composePcMobileRouteIsolationReview as build} from './compose-pc-mobile-route-isolation-review.mjs';

const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root=path.resolve('src/web');
const certDir=fs.mkdtempSync(path.join(os.tmpdir(),'portfolio-browser-'));
const date='2026-12-08', priceDay='2026-12-07';
const writer='https://writer.invalid/exec', origin='https://reader.invalid';
const key='browser-fixture-377', workbook='synthetic-browser-workbook', route='/portfolio/read/'+key;
const token='synthetic-browser-token';
const binding={writer,origin,key,workbook,endpoint:origin+route};
const candidate=build({binding});
const overrides=new Map([
  ['/features/settings/settings_fetch.js',candidate.webPrice],
  ['/views/views_history.js',candidate.webReceipt],
]);
const trades=[
  {id:'tr_fixture0001',date:priceDay,tradeType:'매수',acct:'SYNTHETIC',name:'Fixture ETF',code:'VT',qty:2,price:100,assetType:'ETF'},
  {id:'tr_fixture0002',date:priceDay,tradeType:'매수',acct:'SYNTHETIC',name:'Fixture fund',code:'F00001',qty:3,price:12000,assetType:'펀드'},
];
const record={action:'syncTradesV2',id:'fixture-receipt-0001',attempted:true,completed:false,params:{
  data:JSON.stringify(trades),tradeLedgerProtocolVersion:'2',intents:'[]',expectedLedgerRevision:'a'.repeat(64)
}};
const dirty={target:writer,epoch:1,receiptProtocol:1,trades,holdings:trades};
const header=['날짜','매수/매도','계좌','종목명','종목코드','수량','단가','자산유형','메모','비율','단주정산','외화단가','매입환율','거래ID'];
const traffic=[];
let reads=0, wrongReads=0, ordinaryAdmissions=0, writes=0, source='pinned', locked=false;
let active=false, revision=0, hold, forceRedirect=false, dispatches=0;
const failWrite=()=>{writes++;throw Error('Unexpected fixture write');};
const sheet=table=>({
  getLastRow:()=>table.length,getLastColumn:()=>table[0].length,
  getRange(r,c,n,w){return {getValues(){
    reads++;
    return table.slice(r-1,r-1+n).map(row=>row.slice(c-1,c-1+w));
  },setValues:failWrite};}
});
function book(id) {
  return {getId:()=>id,getSheetByName(name){
    const wrong=id!==workbook;
    if(wrong)wrongReads++;
    if(name===gas.CONFIG.SHEET_HOLD)
      return sheet([Array(7).fill('header'),...trades.map(t=>[t.code,t.name,t.qty,'',0,t.assetType,''])]);
    if(name===gas.CONFIG.SHEET_PH)
      return sheet([Array(5).fill('header'),[priceDay,'VT','Fixture ETF',wrong?999:150,''],[priceDay,'F00001','Fixture fund',32000,'']]);
    if(name===gas.CONFIG.SHEET_TRADES)
      return sheet([header,...trades.map(t=>[t.date,t.tradeType,t.acct,t.name,t.code,t.qty,t.price,t.assetType,'','','','','',t.id])]);
    throw Error('Unexpected fixture sheet: '+name);
  }};
}
let receiptKey, receipt;
const gas=vm.createContext({
  Logger:{log(){}},Utilities:{formatDate:()=>date,DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},
    computeDigest:(_,s)=>[...createHash('sha256').update(s).digest()]},
  PropertiesService:{getScriptProperties:()=>({getProperty(k){
    if(k==='access_token')return token;
    if(k==='issue507_writer_gate_v1')return JSON.stringify({
      releaseId:gas.ISSUE507_GATE_RELEASE_ID,mode:'OPEN',active:{},completed:[],finished:0,barrierAt:1});
    return k===receiptKey?JSON.stringify(receipt):null;
  },setProperty:failWrite,deleteProperty:failWrite})},
  LockService:{getScriptLock:()=>({tryLock(){assert(!locked);locked=true;return true;},releaseLock(){locked=false;}})},
  ContentService:{MimeType:{JSON:'application/json'},createTextOutput:s=>({setMimeType:()=>({getContent:()=>s})})},
  SpreadsheetApp:{
    getActiveSpreadsheet:()=>book(source==='pinned'?workbook:'wrong-synthetic-workbook'),
    openById(id){assert.equal(id,workbook);return book(source==='mismatched-open'?'wrong-synthetic-workbook':id);}
  },
});
vm.runInContext(candidate.gas,gas);
gas._issue507GateInvoke_=()=>{ordinaryAdmissions++;throw Error('Unexpected ordinary admission');};
gas._issue507GateInside_=true;
const input=gas._tradeV2ReceiptInput_({...record.params,operationId:record.id});
gas._issue507GateInside_=false;
receiptKey=input.key;
receipt={operationId:record.id,id:record.id,kind:record.action,sourceId:workbook,
  requestHash:input.requestHash,contentHash:input.contentHash,targetRevision:input.targetRevision,
  state:'PARTIAL',at:date+'T00:00:00.000Z'};

function listen(server) {
  return new Promise(resolve=>server.listen(0,'127.0.0.1',()=>resolve(server.address().port)));
}
function activate(value) { active=value;revision++; }
function observed(promise,message){
  return Promise.race([promise,delay(10000,null,{ref:false}).then(()=>{throw Error(message);})]);
}
function arm(phase) {
  assert(!hold);
  const blocked=Promise.withResolvers(), proceed=Promise.withResolvers();
  hold={phase,reached:blocked.resolve,proceed:proceed.promise};
  return {blocked:blocked.promise,release:proceed.resolve};
}
async function pause(phase) {
  if(hold?.phase!==phase)return;
  const pending=hold;
  hold=null;
  pending.reached();
  await pending.proceed;
}
function reply(res,status,body,extra={}) {
  res.writeHead(status,{'Cache-Control':'no-store','Content-Type':'application/json',...extra});
  res.end(body===undefined?undefined:typeof body==='string'?body:JSON.stringify(body));
}
let app, gateway, browser;
try {
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=reader.invalid',
    '-addext','subjectAltName=DNS:reader.invalid','-keyout',certDir+'/key','-out',certDir+'/cert'],{stdio:'ignore'});
  app=http.createServer((req,res)=>{
    const requested=new URL(req.url,'http://localhost').pathname;
    const file=path.resolve(root,'.'+(requested==='/'?'/index.html':requested));
    if(!file.startsWith(root+'/')||!fs.existsSync(file)||!fs.statSync(file).isFile())return reply(res,404);
    const mime={'.js':'text/javascript','.html':'text/html; charset=utf-8','.css':'text/css','.json':'application/json'};
    res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});
    res.end(overrides.get(requested)??fs.readFileSync(file));
  });
  const web='http://127.0.0.1:'+await listen(app);
  const cert=fs.readFileSync(certDir+'/cert');
  const spki=createHash('sha256').update(new X509Certificate(cert).publicKey.export({type:'spki',format:'der'})).digest('base64');
  gateway=https.createServer({key:fs.readFileSync(certDir+'/key'),cert},async(req,res)=>{
    try{
      const u=new URL(req.url,origin);
      if(u.pathname!==route)return reply(res,404);
      if(req.headers.origin!==web){
        traffic.push({stage:'origin-denied'});
        return reply(res,403);
      }
      const headers={'Access-Control-Allow-Origin':web,Vary:'Origin'};
      if(!['GET','POST'].includes(req.method))return reply(res,405,undefined,headers);
      const chunks=[];
      for await(const chunk of req)chunks.push(chunk);
      const body=Buffer.concat(chunks).toString();
      assert.ok(!u.search.includes(token)&&!req.headers.cookie);
      const action=(req.method==='GET'?u.searchParams:new URLSearchParams(body)).get('action');
      const sample={action,stage:'gate'};traffic.push(sample);
      const acceptedRevision=revision;
      if(req.method==='POST')await pause('before-dispatch');
      if(!active||acceptedRevision!==revision){sample.stage='inactive';return reply(res,410,undefined,headers);}
      if(forceRedirect&&req.method==='POST'){
        sample.stage='redirect';return reply(res,307,undefined,{...headers,Location:writer});
      }
      dispatches++;
      const result=req.method==='GET'
        ?gas.doGet({parameters:Object.fromEntries([...u.searchParams.keys()].map(k=>[k,u.searchParams.getAll(k)]))})
        :gas.doPost({postData:{contents:body}});
      sample.stage=JSON.parse(result.getContent()).errorCode||'read-reply';
      if(req.method==='POST')await pause('before-response');
      if(!active||acceptedRevision!==revision){sample.stage='response-suppressed';return reply(res,410,undefined,headers);}
      return reply(res,200,result.getContent(),headers);
    }catch(error){console.error(error.message);return reply(res,500);}
  });
  const port=await listen(gateway);
  browser=await chromium.launch({executablePath:process.env.CHROMIUM || '/usr/bin/chromium',args:[
    '--no-sandbox','--no-proxy-server','--ignore-certificate-errors-spki-list='+spki,
    '--host-resolver-rules=MAP reader.invalid 127.0.0.1:'+port+', MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
  ]});
  for(const [name,width,height] of [['PC',1440,900],['mobile',390,844]]){
    const context=await browser.newContext({viewport:{width,height},isMobile:name==='mobile',hasTouch:name==='mobile',
      serviceWorkers:'block',timezoneId:'Asia/Seoul'});
    const writerAttempts=[];
    const bootstrap=Promise.withResolvers(), releaseBootstrap=Promise.withResolvers();
    const marketHistory=Promise.withResolvers();
    await context.route('**/*',async network=>{
      const req=network.request();
      const url=new URL(req.url());
      if(url.origin===web||url.origin===origin)return network.continue();
      if(url.origin===new URL(writer).origin){
        const action=new URLSearchParams(req.postData()||url.search).get('action');
        writerAttempts.push(action);
        if(action==='getPriceHistory')marketHistory.resolve();
        if(action==='getBootstrap'){
          bootstrap.resolve();
          await releaseBootstrap.promise;
        }
      }
      return network.abort();
    });
    await context.addInitScript(({writer,token,dirty,record})=>{
      if(!localStorage.getItem('gsheet_api_url')){
        localStorage.setItem('gsheet_api_url',JSON.stringify(writer));
        localStorage.setItem('gsheet_access_token',JSON.stringify(token));
        localStorage.setItem('pf_v6_portfolio_remote_dirty',JSON.stringify({[writer]:dirty}));
        localStorage.setItem('portfolio_recovery_receipts_v1',JSON.stringify({[writer]:{[record.id]:record}}));
      }
    },{writer,token,dirty,record});
    activate(false);
    const page=await context.newPage();
    page.setDefaultTimeout(9000);
    await page.clock.setFixedTime(new Date(date+'T03:00:00Z'));
    await page.goto(web);
    await page.locator('#quickDateInput').fill(date);
    const before=await page.evaluate(()=>[GSHEET_KEY,PORTFOLIO_REMOTE_DIRTY_KEY,PORTFOLIO_RECOVERY_RECEIPTS_KEY]
      .map(k=>localStorage.getItem(k)));
    assert.deepEqual(before.map(JSON.parse),[writer,{[writer]:dirty},{[writer]:{[record.id]:record}}]);
    const status=page.locator('#price-updated-label');
    const click=()=>page.locator('#quickPriceBtn').click();
    const waitText=(locator,pattern)=>page.waitForFunction(([selector,regexp])=>
      new RegExp(regexp).test(document.querySelector(selector)?.textContent||''),[locator,pattern]);
    async function waitStatus(pattern) {
      try {await waitText('#price-updated-label',pattern);}
      catch(error){
        console.error(name,await status.textContent(),await page.evaluate(()=>({
          date:document.getElementById('quickDateInput').value,hidden:document.hidden,
          disabled:document.getElementById('quickPriceBtn').disabled
        })),traffic.slice(-3));
        throw error;
      }
    }
    const expected=/VT · 150/;
    await observed(bootstrap.promise,'Synthetic bootstrap did not start');
    await click();await waitStatus('아직 적용되지 않았습니다');
    activate(true);
    await click();await waitStatus('서버 저장값 2/2건');
    assert.match(await status.textContent(),expected);
    assert.match(await status.textContent(),/F00001 · 32,000/);
    releaseBootstrap.resolve();
    await page.waitForFunction(()=>Boolean(_pricePollingTimer));
    assert.match(await status.textContent(),expected,'late startup restore hid a completed explicit lookup');
    await observed(marketHistory.promise,'Synthetic market bootstrap did not settle');
    const bootWriterAttempts=writerAttempts.length;

    source='wrong-active';
    await click();await waitStatus('서버 저장값 2/2건');
    assert.match(await status.textContent(),expected,'unrelated active workbook was read');
    assert.equal(wrongReads,0);
    source='mismatched-open';
    await click();await waitStatus('서버 저장값 확인 불가');
    assert.equal(traffic.at(-1).stage,'READ_UNAVAILABLE');
    assert.equal(wrongReads,0);
    source='pinned';

    await page.evaluate(()=>localStorage.removeItem('gsheet_access_token'));
    const count=traffic.length;
    await click();await waitStatus('접속 인증');
    assert.equal(traffic.length,count);
    await page.evaluate(token=>localStorage.setItem('gsheet_access_token',JSON.stringify(token)),token);

    const held=arm('before-dispatch');
    await click();await observed(held.blocked,'Gateway did not receive the delayed request');
    const beforeRollback=dispatches;
    activate(false);held.release();
    await waitStatus('아직 적용되지 않았습니다');
    assert.equal(dispatches,beforeRollback);
    assert.equal(traffic.at(-1).stage,'inactive');

    activate(true);
    const late=arm('before-response');
    await click();await observed(late.blocked,'Gateway did not reach the delayed response');
    activate(false);activate(true);late.release();
    await waitStatus('아직 적용되지 않았습니다');
    assert.equal(traffic.at(-1).stage,'response-suppressed');

    forceRedirect=true;
    await click();await waitStatus('아직 적용되지 않았습니다');
    assert.equal(traffic.at(-1).stage,'redirect');
    forceRedirect=false;
    assert.equal(writerAttempts.length,bootWriterAttempts,JSON.stringify(writerAttempts));

    const more=page.locator('#mobileNav .mobile-view-more');
    const utilities=page.locator('#btn-toolbar-more');
    if(await more.isVisible())await more.click();
    else if(await utilities.isVisible())await utilities.click();
    const mobileConnection=page.locator('#mobileNav [data-mobile-view=gsheet]');
    await (await mobileConnection.isVisible()?mobileConnection:page.locator('#fixed-btn-gsheet')).click();
    await page.locator('[data-status-action=portfolio-receipt-readonly]').click();
    await waitText('#portfolioReceiptDiagnosis','일부 완료');
    await page.locator('[data-status-action=portfolio-partial-stored-prices]').click();
    await waitText('#portfolioPartialStoredPriceStatus','서버 저장값 2건');
    assert.match(await page.locator('#portfolioPartialStoredPriceStatus').textContent(),expected);
    await page.evaluate(()=>localStorage.removeItem('gsheet_access_token'));
    const previousTraffic=traffic.length;
    await page.locator('[data-status-action=portfolio-receipt-readonly]').click();
    await waitText('#portfolioReceiptDiagnosis','접속 인증 정보가 없어');
    await page.locator('[data-status-action=portfolio-partial-stored-prices]').click();
    await waitText('#portfolioPartialStoredPriceStatus','확인하지 못했습니다');
    assert.equal(traffic.length,previousTraffic);
    await page.evaluate(token=>localStorage.setItem('gsheet_access_token',JSON.stringify(token)),token);
    assert.deepEqual(await page.evaluate(()=>[GSHEET_KEY,PORTFOLIO_REMOTE_DIRTY_KEY,PORTFOLIO_RECOVERY_RECEIPTS_KEY]
      .map(k=>localStorage.getItem(k))),before);
    assert.ok(writerAttempts.slice(bootWriterAttempts).every(action=>action==='getAutomationStatus'),JSON.stringify(writerAttempts));
    assert.equal(writes+ordinaryAdmissions,0);
    console.log(name+' '+width+'x'+height+' PASS price=150,fund=32000 receipt=PARTIAL partial-proof=2 boot-status=preserved auth=blocked rollback=blocked late=discarded redirect=blocked local=preserved');
    await context.close();
  }

  const otherServer=http.createServer((_req,res)=>{res.end('<!doctype html><title>Untrusted synthetic origin</title>');});
  try{
    const other='http://127.0.0.1:'+await listen(otherServer);
    const context=await browser.newContext({serviceWorkers:'block'});
    await context.route('**/*',network=>[other,origin].includes(new URL(network.request().url()).origin)
      ?network.continue():network.abort());
    const page=await context.newPage();
    await page.goto(other);
    const visible=await page.evaluate(url=>fetch(url).then(()=>true,()=>false),origin+route+'?action=capabilities&deploymentKey='+key);
    assert.equal(visible,false);
    assert.equal(traffic.at(-1).stage,'origin-denied');
    await context.close();
  }finally{otherServer.close();}
  console.log('CORS PASS trusted and untrusted origins; sheetReads='+reads+' wrongWorkbookReads='+wrongReads+' ordinaryAdmissions='+ordinaryAdmissions+' writes='+writes);
}finally{
  await browser?.close();
  gateway?.close();
  app?.close();
  fs.rmSync(certDir,{recursive:true,force:true});
}
