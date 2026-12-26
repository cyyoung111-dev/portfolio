import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
const web=vm.createContext({normalizeStockCode:v=>String(v||''),getCode:()=>'',getEP:()=>({currency:'KRW',market:'KRX'}),getEPType:(_e,t)=>t||'주식'});
vm.runInContext(fs.readFileSync('src/web/domain/portfolio/portfolio_service.js','utf8'),web);
const gas=vm.createContext({CONFIG:{TIMEZONE:'Asia/Seoul'},Utilities:{formatDate:d=>d.toISOString().slice(0,10)},_cleanCode:x=>String(x),_normalizeDate:x=>String(x)});
vm.runInContext(fs.readFileSync('scripts/snapshot-appdata/muse-trade-reducer-v2.gs.txt','utf8'),gas);
const row=(id,date,type,qty,price,extra={})=>({id,date,tradeType:type,acct:'A',code:'X',name:'SYNTH',qty,price,...extra});
const gasRow=t=>[t.date,t.tradeType,t.acct,t.name,t.code,t.qty,t.price,'주식','',t.ratio??'',t.fractionalCash??'','','',t.id];
const buy=row('b','2026-01-01','buy',1,1000000);
const tiny=[buy,row('s','2026-01-02','sell',0.9999,1000000)];
const cash=[buy,row('p','2026-01-02','reverse_split',1,0,{ratio:3,fractionalCash:200})];
const zeroSplit=[row('p','2026-01-01','split',1,0,{ratio:2})];
const op=vm.createContext({});vm.runInContext(fs.readFileSync("src/web/features/settings/operating_display734.js","utf8"),op);
const cases=[
 ['invalid deletion proposal preserves visible ledger and never calls commit',()=>{
  const raw=[row('b','2026-01-01','buy',10,100),row('s','2026-01-02','sell',8,120)],before=JSON.stringify(raw);
  let commits=0,warning='';
  const c=vm.createContext({rawTrades:raw,normalizeStockCode:v=>String(v||''),getCode:()=>'',getEP:()=>({currency:'KRW',market:'KRX'}),getEPType:(_e,t)=>t,document:{querySelectorAll:()=>[{dataset:{id:'b'}}]},confirm:()=>true,showToast:v=>{warning=v},_commitTrades:()=>{commits++}});
  vm.runInContext(fs.readFileSync('src/web/domain/portfolio/portfolio_service.js','utf8'),c);
  const source=fs.readFileSync('src/web/views/views_trades.js','utf8'),a=source.indexOf('function deleteSelectedTrades('),b=source.indexOf('\n}',a)+2;
  vm.runInContext(source.slice(a,b),c);c.deleteSelectedTrades();
  assert.equal(JSON.stringify(raw),before);assert.equal(commits,0);assert.match(warning,/기존 거래/);
 }],
 ['renamed instrument cannot replace verified code-master currency or create duplicate master',()=>{
  const master={name:'CURRENT',code:'X',currency:'KRW',market:'KRX',assetType:'주식'};
  const editables=[master],raw=[row('b','2026-01-01','buy',10,100,{name:'FORMER'}),row('s','2026-01-02','sell',4,130,{name:'FORMER'})];
  const c=vm.createContext({rawTrades:raw,rawHoldings:[],EDITABLE_PRICES:editables,normalizeStockCode:v=>String(v||''),getCode:()=>'',getEP:n=>editables.find(e=>e.name===n)||null,getEPByCode:code=>editables.filter(e=>e.code===code).at(-1)||null,getEPType:(_e,t)=>t||'주식',normName:v=>v,STOCK_CODE:{},fundDirect:{},savedPrices:{X:140},exchangeRates:{},migrateLegacyTrades(){},epPush:(name,code,assetType)=>editables.push({name,code,assetType})});
  vm.runInContext(fs.readFileSync('src/web/domain/portfolio/portfolio_service.js','utf8'),c);
  assert.equal(c.syncHoldingsFromTrades(),true);assert.equal(editables.length,1);assert.equal(c.rawHoldings[0].name,'CURRENT');
  const h=c.computeRows(c.rawHoldings)[0];assert.equal(h.currency,'KRW');assert.equal(h.priceUnverified,false);assert.equal(h.evalAmt,840);
  assert.equal(raw[0].name,'FORMER');
 }],
 ['web exact 0.0001 remains',()=>assert.ok(Math.abs([...web._portfolioReduceLedger(tiny).positions.values()][0].qty-0.0001)<1e-10)],
 ['GAS exact 0.0001 remains',()=>assert.equal(gas.calcHoldingsAtDate(tiny.map(gasRow),'2026-01-02',{}).X?.qty,0.0001)],
 ['GAS as-of series exact 0.0001 remains',()=>assert.equal(gas._buildHoldingsByRequestedDate(tiny.map(gasRow),['2026-01-02'],{})['2026-01-02'].X?.qty,0.0001)],
 ['web fractional cash preserved as unverified reference',()=>{const r=web._portfolioReduceLedger(cash);assert.equal(r.issues[0].reason,'FRACTIONAL_CASH_REFERENCE_ONLY');assert.equal([...r.positions.values()][0].qty,1/3);}],
 ['GAS fractional cash held',()=>assert.throws(()=>gas.calcHoldingsAtDate(cash.map(gasRow),'2026-01-02',{}),/FRACTIONAL_CASH/)],
 ['web split with no holding held',()=>assert.equal(web._portfolioReduceLedger(zeroSplit).blocked.size,1)],
 ['GAS split with no holding held',()=>assert.throws(()=>gas.calcHoldingsAtDate(zeroSplit.map(gasRow),'2026-01-02',{}),/SPLIT_WITHOUT_HOLDING/)],
 ['managed dividend split with no holding unverified',()=>assert.equal(op._operatingDividendQty734_(zeroSplit,'X','2026-01-02','A'),null)],
 ['managed dividend fractional cash unverified',()=>assert.equal(op._operatingDividendQty734_(cash,'X','2026-01-02','A'),null)],
 ['GAS true below-contract precision held',()=>assert.throws(()=>gas.calcHoldingsAtDate([row('b','2026-01-01','buy',0.00005,1000000)].map(gasRow),'2026-01-02',{}),/QUANTITY_PRECISION_UNVERIFIED/)],
 ['web full disposal removes position',()=>assert.equal([...web._portfolioReduceLedger([buy,row('s','2026-01-02','sell',1,1100000)]).positions.values()][0].qty,0)],
 ['GAS full disposal removes position',()=>assert.equal(Object.keys(gas.calcHoldingsAtDate([buy,row('s','2026-01-02','sell',1,1100000)].map(gasRow),'2026-01-02',{})).length,0)],

];
let fail=0;
for(const [label,fn] of cases){try{fn();console.log('PASS',label)}catch(e){fail++;console.log('FAIL',label,e.message)}}
console.log(`${cases.length-fail}/${cases.length}`);process.exitCode=fail?1:0;
