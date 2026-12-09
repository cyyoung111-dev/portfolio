import assert from 'node:assert/strict';
import vm from 'node:vm';
import {prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';
import {composeScopedLookup} from './compose-gas9319-scoped-lookup.mjs';
const baseline=prepareCloseQueueRelease().candidate;
const {source,manifest}=composeScopedLookup(baseline);
assert.deepEqual(manifest.changedFunctions,['handleGetPricesCompat','handleGetPriceHistory']);
assert.equal(manifest.deploymentAuthorized,false);
assert.throws(()=>composeScopedLookup(baseline+'\n'),/exact 9.319/);
const section=(s,n)=>{
 const a=s.indexOf('function '+n+'('), b=s.indexOf('\n}',a);
 assert.ok(a>=0&&b>a,n);return s.slice(a,b+2);
};
const helper=['_normalizeDate','_normalizeDatetime','_cleanCode','_buildCodeAliasMap','_legacyDigitsCode']
 .filter(n=>baseline.includes('function '+n+'(')).map(n=>section(baseline,n)).join('\n');
const dates=Array.from({length:900},(_,i)=>new Date(Date.UTC(2024,0,1+i)));
const rows=Array.from({length:45000},(_,i)=>{
 const date=dates[Math.floor(i/50)];
 return [date,String(100000+i%50),'Fixture',i+10,new Date(date.getTime()+i%50*1000),'KRX'];
});
rows.push(['2026-06-16','A100003','Fixture',200,new Date('2026-06-16T02:30:00Z'),'MANUAL'],
 ['2026-06-16','100003','Fixture',190,'','KRX'],
 ['2026-06-15','100003','Fixture',0,'','KRX'],
 ['2026-06-16','','No-code fixture',12,'2026-06-16 17:00:03','MANUAL'],
 ['2026-06-16','','No-code fixture',9,'','KRX']);
function read(code,args,width) {
 let calls=0,cells=0;
 const ctx=vm.createContext({Date,CONFIG:{SHEET_PH:'TEST',TIMEZONE:'Asia/Seoul'},args,
  getss:()=>({getSheetByName:()=>({getLastRow:()=>rows.length+1,getLastColumn:()=>width,getRange:(r,c,n,w)=>({
    getValues:()=>{assert.deepEqual([r,c,n,w],[2,1,rows.length,width]);cells+=n*w;return rows.map(x=>x.slice(0,w));}
  })})}),Logger:{log(){}},
  Utilities:{formatDate:(d,zone,pattern)=>{assert.equal(zone,'Asia/Seoul');calls++;const iso=new Date(+d+324e5).toISOString();return pattern==='yyyy-MM-dd'?iso.slice(0,10):iso.slice(0,19).replace('T',' ');}},
  jsonOk:x=>x,jsonError:x=>{throw Error(x);} });
 return {data:JSON.parse(JSON.stringify(vm.runInContext(helper+'\n'+section(code,'handleGetPriceHistory')+'\nhandleGetPriceHistory(...args)',ctx))),calls,cells};
}
for(const [from,to,codes,width] of [
 ['2026-06-12','2026-06-19','',6],['2026-06-16','2026-06-16','100003',6],
 ['2026-06-12','2026-06-19','100001,100003',6],['2024-02-01','','',5],
 ['','','',4],['','','',6],['2027-01-01','2027-01-07','100002',6]
]) {
 const old=read(baseline,[from,to,codes],width), next=read(source,[from,to,codes],width);
 assert.deepEqual(next.data,old.data);
 assert.equal(next.cells,old.cells);
 if(from==='2026-06-12'&&!codes)assert.ok(next.calls<old.calls/10);
}
console.log('Scoped lookup: exact source and seven history response contracts verified; no writes or deployment.');

