/* Isolated actual browser interactions. All non-fixture URLs are blocked.
 * Set PLAYWRIGHT_CHROMIUM_EXECUTABLE to a separately installed Chromium.
 * No user profile, credentials or remote financial input. */
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const executablePath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
 const browser=await chromium.launch({executablePath,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 let total=0;
 try{
 for(const width of [1280,390]){
   const context=await browser.newContext({serviceWorkers:'block',viewport:{width,height:844}});
   const root=path.resolve('src/web'),origin='http://portfolio-fixture.test',blocked=[];
   await context.route('**/*',r=>{
      const u=new URL(r.request().url());
      if(u.origin!==origin){blocked.push(u.origin);return r.abort();}
      const p=path.resolve(root,u.pathname.slice(1)||'index.html');
      if(!p.startsWith(root+'/')||!fs.existsSync(p)||fs.statSync(p).isDirectory())return r.fulfill({status:404,body:''});
      return r.fulfill({path:p});
   });
   const p=await context.newPage(),errors=[];
   p.on('pageerror',e=>errors.push(e.message));
   await p.goto(origin+'/',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>typeof renderView==='function'&&typeof switchView==='function');
   await p.waitForTimeout(250);
   const cards=await p.evaluate(()=>['s-total','s-cost','s-pnl','s-pnl-pct','s-net'].map(i=>document.getElementById(i).textContent.trim()));
   assert(cards.every(x=>x==='—'||x==='미확인'||x.includes('확인 필요')),JSON.stringify(cards));total++;
   // Switch entry point via the public UI tab if possible, only synthetic empty state.
   async function view(id){
     const fixed=p.locator('#fixed-btn-'+id);
     if(await fixed.isVisible()){await fixed.click();return;}
     if(['stocks','gsheet'].includes(id)&&await p.locator('.mobile-view-more').isVisible()){await p.locator('.mobile-view-more').click();if(await fixed.isVisible()){await fixed.click();return;}}
     const desktop=p.locator('[data-tab-id="'+id+'"]');
     if(await desktop.isVisible()){await desktop.click();return;}
     const mobile=p.locator('[data-mobile-view="'+id+'"]');
     if(!(await mobile.isVisible()))await p.locator('.mobile-view-more').click();
     await mobile.click();
   }
   await view('plan');
   await p.locator('[data-plan-tab="export"]').click();
   const exportBtn=p.locator('[data-plan-action="export-excel"]');
   await exportBtn.click();
   const exportNotice=await p.locator('[data-portfolio-export-status]').innerText();
   assert(/없습니다|미확인|실패/.test(exportNotice),exportNotice);total++;
   await p.locator('[data-plan-tab="retirement"]').click();
   await p.locator('#retire-monthly-expense').fill('4200000');
   const draft=await p.locator('#retirement-draft-status').innerText();
   assert.match(draft,/미반영/);total++;
   await p.locator('[data-plan-action="save-retirement"]').click();
   assert.match(await p.locator('#retirement-draft-status').innerText(),/마지막 저장 기준/);total++;
   // Actual loan editor click and apply: all data is synthetic and local to this context.
   await view('asset');
   const edit=p.locator('[data-asset-action="loan-editor"]');
   await edit.click();
   assert.match(await p.locator('[data-loan-schedule-note]').innerText(),/CSV/);
   await p.locator('#le-originalAmt').fill('100000000');await p.locator('#le-balance').fill('80000000');await p.locator('#le-annualRate').fill('4.4');await p.locator('#le-totalMonths').fill('480');await p.locator('#le-remainingMonths').fill('400');
   await p.locator('#btn-apply-loan').click();
   const vals=await p.evaluate(()=>({balance:LOAN.balance,summary:document.getElementById('loan-summary-bal').textContent,view:document.getElementById('view-area').innerText}));
   assert.equal(vals.balance,80000000);assert.match(vals.summary,/8,000|8000|80,000,000/);assert.match(vals.view,/8,000|8000|80,000,000/);assert.match(vals.view,/CSV|스케줄|상환 일정/);total++;
   // Managed mode: inject an independently validated synthetic projection, never
   // a real server response. Exercise actual navigation and input listeners.
   await p.evaluate(()=>{
     saveGsheetUrl(_OPERATING_PROJECTION_LEGACY734);
     const date='2026-12-22',connection=getGsheetConnectionGeneration();
     const projection={schema:1,scope:'CONFIRMED_STORED_DISPLAY_ONLY',date,generation:1,latest:{date,cost:100,value:120,pnl:20,count:1},
       history:[{date,cost:100,value:120,pnl:20,count:1}],positions:[[date,'X','synthetic',2,50,100,60,120,20,20,'fixture']],
       accountRows:[{account:'A',code:'X',name:'synthetic',type:'주식',currency:'KRW',qty:2,cost:100,price:60,value:120,pnl:20}],
       trades:[{date:'2026-12-20',tradeType:'buy',acct:'A',name:'synthetic',code:'X',qty:2,price:50}],
       dividends:[{code:'X',name:'synthetic',recordDate:'2026-12-21',payDate:'2026-12-22',perShareKrw:1,source:'fixture'},
         {code:'X',name:'synthetic',recordDate:'2026-12-23',payDate:'2026-12-24',perShareKrw:1,source:'fixture'}],dividendReadStatus:'VERIFIED'};
     _operatingDisplay734={target:GSHEET_API_URL,connection,payload:_validateOperatingDisplay734(projection)};
     const prev=_mergeOperatingAux734_(null,{property:{value:1000},loan:{balance:400,annualRate:4.4,remainingMonths:400},schedule:[{date:'2026-12',balance:400,principal:1,interest:1}],taxTypes:{A:'일반'}},GSHEET_API_URL,connection,'2026-12-21');
     _operatingAux734=_mergeOperatingAux734_(prev,{property:{value:1100}},GSHEET_API_URL,connection,'2026-12-22');
     _operatingReadRevision734++;recomputeRows();renderSummary();renderView(true);
   });
   const blockedWrite=await p.evaluate(()=>requestGsheetActionJson('saveHoldings',{},{}));
   assert.equal(blockedWrite.errorCode,'LEGACY_READ_ONLY');total++;
   await view('asset');
   const stale=await p.locator('#view-area').innerText();
   assert.match(stale,/이전 설정 유지/);assert.match(stale,/대출/);total++;
   await view('div');
   await p.locator('[data-operating-div-filter734="account"]').selectOption('A');
   const div=await p.locator('#view-area').innerText();
   assert.match(div,/검색 결과 1건/);assert.match(div,/권리수량 미확인 1건/);total++;
   await view('plan');await p.locator('[data-plan-tab="retirement"]').click();
   for(const [key,value] of Object.entries({start:1000000,age:40,target:60,years:2,monthly:0,living:100000,other:0,pre:0,post:0,inflation:0,loanAnnual:0}))
     await p.locator('[data-operating-plan-input734="'+key+'"]').fill(String(value));
   await p.locator('[data-operating-scenario734="retirement"]').click();
   assert.match(await p.locator('[data-operating-scenario-result734="retirement"]').innerText(),/은퇴 시작 가정 자산/);
   await p.locator('[data-operating-plan-input734="living"]').fill('120000');
   assert.match(await p.locator('[data-operating-scenario-result734="retirement"]').innerText(),/입력 변경/);total++;
   // Whole-menu review after the MUSE candidate: all actual navigation
   // controls, with the same validated isolated projection; no user data.
   for(const id of ['acct','sector','merge','trades','tradegroup','history','div','asset','plan','stocks','gsheet']){
     await view(id);
     assert.equal(await p.locator('#view-area').getAttribute('data-rendered-view'),id);
     assert((await p.locator('#view-area').innerText()).trim().length>0,id);
     if(id==='history'){
       const date=p.locator('#histDetailDate');if(await date.count()){
         if(!(await date.isVisible()))await p.locator('.hist-detail-panel summary').click();
         await date.fill('2026-12-22');await date.dispatchEvent('change');
         assert.match(await p.locator('#histDateDetail').innerText(),/확정 저장 평가/);
       }
     }
     total++;
   }
   assert.equal(errors.length,0,errors.join('\n'));
   console.log(JSON.stringify({width,emptyCards:cards,exportNotice,retirementDraft:draft,loanBalance:vals.balance,javascriptErrors:errors.length,fixtureOnly:true,externalRequestsBlocked:blocked.length,checks:20}));
   await context.close();
 }
 console.log('MUSE_BROWSER_PASS checks='+total+' financialWrites=0 remoteRequests=0');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
