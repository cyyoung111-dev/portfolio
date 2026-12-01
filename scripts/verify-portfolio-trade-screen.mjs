// Isolated browser profiles with synthetic trades. Never configure a remote workbook.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';

const dir=fs.mkdtempSync(path.join(os.tmpdir(),'portfolio-trade-screen-'));
try {
 const root=path.resolve('src/web');
 const page=path.join(dir,'index.html');
 const code='123456', name='격리 ETF';
 const buy={id:'tr_sandbox001',acct:'ISA',name,code,assetType:'ETF',date:'2026-11-24',tradeType:'buy',qty:10,price:100};
 const trades=[buy,{...buy,id:'tr_sandbox002',date:'2026-11-25',tradeType:'sell',qty:4,price:130}];
 const seed=`if(!localStorage.getItem('pf_v6_trades'))localStorage.setItem('pf_v6_trades',JSON.stringify(${JSON.stringify(trades)}));`;
 const setup=`window.addEventListener('load',()=>setTimeout(()=>{
  try{
   const edit=location.hash==='#edit';
   if(edit){
    savedPrices['123456']=140;
    savePriceCache();
    openAddTrade(rawTrades.find(t=>t.tradeType==='buy'));
    document.getElementById('te-qty').value='12';
    document.getElementById('te-price-krw').value='110';
    document.querySelector('[data-te-action="save"]').click();
   }
   const h=rows.find(h=>h.name==='격리 ETF');
   const results=[h.qty,h.costAmt,h.evalAmt,h.pnl,calcRealizedPnl().totalPnl,new Set(rawTrades.map(t=>t.id)).size];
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
   rawTrades.push({...rawTrades[0],acct:'일반',tradeType:'buy',date:'2026-11-24',qty:'2'},
     {...rawTrades[0],acct:'일반',tradeType:'buy',date:'2026-11-25',qty:'3'},
     {...rawTrades[0],acct:'일반',tradeType:'split',date:'2026-11-26',ratio:2});
   if(getQtyAtDate('격리 ETF','2026-11-25')!==13 || getQtyAtDate('격리 ETF','2026-11-26')!==18)
     throw Error('aggregate record date quantity mismatch');
   rawTrades.splice(-3);
   const summary=['s-total','s-pnl'].map(id=>document.getElementById(id).textContent.trim());
   document.getElementById('screen-proof').textContent=JSON.stringify({results,summary,width:innerWidth});
  }catch(e){document.getElementById('screen-proof').textContent='fixture error: '+e.message;}
 },500));`;
 const source=fs.readFileSync(path.join(root,'index.html'),'utf8');
 // Copy local scripts/styles; CSP denies all requests to external origins and all API writes.
 fs.cpSync(root,dir,{recursive:true});
 const html=source.replace('<head>',`<head><meta http-equiv="Content-Security-Policy" content="default-src 'self' file: data:; script-src 'self' file: 'unsafe-inline'; style-src 'self' file: 'unsafe-inline'; connect-src 'none'; worker-src 'none'"><script>${seed}</script>`)
  .replace('</body>',`<output id="screen-proof"></output><script>${setup}</script></body>`);
 fs.writeFileSync(page,html);
 let reference;
 for(const width of [1440,412]){
  for(const stage of ['edit','reopen']){
   const run=spawnSync(process.env.CHROME_BIN||'google-chrome',['--headless=new','--no-sandbox','--disable-gpu',
    '--disable-background-networking','--no-first-run','--no-default-browser-check','--disable-dev-shm-usage',
    '--virtual-time-budget=2000','--allow-file-access-from-files','--window-size='+width+',900','--user-data-dir='+path.join(dir,'profile-'+width),
    '--dump-dom',pathToFileURL(page).href+'#'+stage],{encoding:'utf8',maxBuffer:12*1024*1024,timeout:45000});
   assert.equal(run.status,0,'Isolated Chrome launch failed');
   const body=run.stdout.match(/<output id="screen-proof">([^<]*)<\/output>/)?.[1];
   assert(body && body.startsWith('{'),body||'Missing browser result');
   const proof=JSON.parse(body);
   assert.deepEqual(proof.results,[8,880,1120,240,80,2]);
   assert(proof.summary.every(s=>s&&s!=='-'));
   if(!reference)reference=proof.summary;
   assert.deepEqual(proof.summary,reference);
   console.log(JSON.stringify({stage,...proof,financialWrites:0}));
  }
 }
}finally{fs.rmSync(dir,{recursive:true,force:true});}
