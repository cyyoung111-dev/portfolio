import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const ctx=vm.createContext({});
vm.runInContext(readFileSync(new URL('./confirmed-owner-kmb-collector.gs.txt',import.meta.url),'utf8'),ctx);
const decode=ctx._decodeKmbXls734_,plan=ctx._planKmbMar734_;
const plain=x=>JSON.parse(JSON.stringify(x));
function fixture(mini=false,financial=false,period=[['2026/12/10',1400],['2026/12/11',1401]]){
 const word=n=>{const b=Buffer.alloc(2);b.writeUInt16LE(n);return b;};
 const dword=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n>>>0);return b;};
 const rec=(id,body)=>Buffer.concat([word(id),word(body.length),body]);
 const bof=type=>rec(0x809,Buffer.concat([word(0x600),word(type),Buffer.alloc(12)]));
 const eof=rec(0xa,Buffer.alloc(0)),s=financial?['통화명','통화코드','대미환율','대원화환율','미국 달러','USD']:['일자','매매기준율',...period.map(r=>r[0])];
 const sst=rec(0xfc,Buffer.concat([dword(s.length),dword(s.length),...s.map(x=>Buffer.concat([word(x.length),Buffer.from([1]),Buffer.from(x,'utf16le')]))]));
 const name=financial?'재정환율 (일자별)':'외환환율 (일자별)',bound=o=>rec(0x85,Buffer.concat([dword(o),Buffer.from([0,0,name.length,1]),Buffer.from(name,'utf16le')]));
 const label=(r,c,i)=>rec(0xfd,Buffer.concat([word(r),word(c),word(0),dword(i)]));
 const number=(r,c,n)=>{const a=Buffer.alloc(8);a.writeDoubleLE(n);return rec(0x203,Buffer.concat([word(r),word(c),word(0),a]));};
 const global=Buffer.concat([bof(5),bound(0),sst,eof]);
 const book=Buffer.concat([bof(5),bound(global.length),sst,eof,bof(0x10),...(financial?[label(0,0,0),label(0,1,1),label(0,2,2),label(0,3,3),label(1,0,4),label(1,1,5),number(1,2,1),number(1,3,1401)]:[label(0,0,0),label(0,1,1),...period.flatMap((r,i)=>[label(i+1,0,i+2),number(i+1,1,r[1])])]),eof]);
 const sectors=mini?4:10,b=Buffer.alloc((sectors+1)*512),E=0xfffffffe,F=0xffffffff;
 Buffer.from('d0cf11e0a1b11ae1','hex').copy(b);b.writeUInt16LE(3,26);b.writeUInt16LE(0xfffe,28);b.writeUInt16LE(9,30);b.writeUInt16LE(6,32);b.writeUInt32LE(1,44);b.writeUInt32LE(1,48);b.writeUInt32LE(4096,56);b.writeUInt32LE(mini?2:E,60);b.writeUInt32LE(mini?1:0,64);b.writeUInt32LE(E,68);b.fill(255,76,512);b.writeUInt32LE(0,76);
 const fat=b.subarray(512,1024);fat.fill(255);fat.writeUInt32LE(0xfffffffd,0);fat.writeUInt32LE(E,4);
 function dir(off,n,t,start,size){const a=Buffer.from(n+'\0','utf16le');a.copy(b,off);b.writeUInt16LE(a.length,off+64);b[off+66]=t;b.writeUInt32LE(start,off+116);b.writeUInt32LE(size,off+120);}
 if(mini){
  const count=Math.ceil(book.length/64);fat.writeUInt32LE(E,8);fat.writeUInt32LE(E,12);dir(1024,'Root Entry',5,3,count*64);dir(1152,'Workbook',2,0,book.length);
  const mf=b.subarray(1536,2048);mf.fill(255);for(let i=0;i<count;i++)mf.writeUInt32LE(i===count-1?E:i+1,i*4);book.copy(b,2048);
 }else{
  dir(1024,'Root Entry',5,E,0);dir(1152,'Workbook',2,2,4096);for(let i=2;i<10;i++)fat.writeUInt32LE(i===9?E:i+1,i*4);book.copy(b,1536);
 }
 return b;
}
const source=[['일자','매매기준율'],['2026/12/10',1400],['2026/12/11',1401]];
const existing=[['2026-12-10','USD',1400,'KMB','MAR_2026']];
test('BIFF8 regular and mini stream parse the two exact columns',()=>{
 for(const mini of [false,true])assert.deepEqual(plain(decode(fixture(mini))),source);
});
test('corrupt OLE/sector chains fail closed',()=>{
 const a=fixture();a[0]=0;assert.throws(()=>decode(a),/MAGIC/);
 const b=fixture();b.writeUInt32LE(2,512+2*4);assert.throws(()=>decode(b),/CHAIN/);
});
test('candidate append never writes; weekends and unpublished rates do not create rows',()=>{
 const p=(target,rows=source,known=existing,closed=[])=>plain(plan(target,known,rows,'2026-12-04',closed,'2026-12-12'));
 const a=p('2026-12-11');assert.equal(a.status,'APPEND_CANDIDATE_ONLY');assert.equal(a.write,false);assert.deepEqual(a.candidate,['2026-12-11','USD',1401,'KMB','MAR_2026']);
 assert.equal(p('2026-12-12').status,'FX_CLOSED_NO_ROW');
 assert.equal(p('2026-12-11',source.slice(0,2)).status,'FX_SOURCE_ROW_UNVERIFIED');
 assert.equal(p('2026-12-11',[source[0],['2026/12/10',1402],source[2]]).status,'EXISTING_RATE_CONFLICT');
 assert.equal(p('2026-12-11',source,[['2026-12-09','USD',1400,'KMB','MAR_2026']]).status,'EXISTING_OVERLAP_UNVERIFIED');
 assert.throws(()=>p('2026-12-11',[...source,source[2]]),/SOURCE_DATE/);
});


test('multi-day KMB catch-up returns only contiguous reviewed business dates without mutating inputs',()=>{
 const target='2026-12-15',first='2026-12-04',today='2026-12-15';
 const rows=[...source,['2026/12/14',1402],['2026/12/15',1403]];
 const before=JSON.stringify({rows,existing});
 const p=(r=rows,e=existing,c=[])=>plain(ctx._planKmbMarCatchup734_(target,e,r,first,c,today));
 const a=p();assert.equal(a.status,'APPEND_BATCH_CANDIDATE_ONLY');assert.equal(a.write,false);
 assert.deepEqual(a.candidates,[['2026-12-11','USD',1401,'KMB','MAR_2026'],['2026-12-14','USD',1402,'KMB','MAR_2026'],['2026-12-15','USD',1403,'KMB','MAR_2026']]);
 assert.equal(JSON.stringify({rows,existing}),before);
 const missing=p(rows.filter(r=>r[0]!=='2026/12/14'));assert.equal(missing.status,'FX_CATCHUP_INCOMPLETE');assert.equal(missing.firstUnverified,'2026-12-14');assert.equal(missing.candidates,undefined);
 const closed=p(rows.filter(r=>r[0]!=='2026/12/14'),existing,['2026-12-14']);assert.deepEqual(closed.candidates.map(r=>r[0]),['2026-12-11','2026-12-15']);
 assert.equal(p(rows,existing,['2026-12-14']).status,'CALENDAR_CONFLICT');
 assert.equal(p([rows[0],['2026/12/10',1405],...rows.slice(2)]).status,'EXISTING_RATE_CONFLICT');
 assert.throws(()=>p([...rows,rows[3]]),/SOURCE_DATE/);
 const exact=p(rows,a.candidates.concat(existing));assert.equal(exact.status,'UNCHANGED_EXACT_MATCH');
 assert.equal(ctx._planKmbMarCatchup734_('2026-12-15',[['2026-10-01','USD',1400,'KMB','MAR_2026']],
  [['일자','매매기준율'],['2026/10/01',1400],['2026/12/15',1403]],'2026-10-01',[],today).status,'FX_CATCHUP_RANGE_REVIEW_REQUIRED');
});


test('general KMB preparation replays exact XLS bytes for gen4, changes only FX, and refuses unverifiable impacts',()=>{
 const names=['confirmed-input-manifest','confirmed-source-publication','confirmed-owner-fx-publication734'];
 for(const n of names)vm.runInContext(readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8'),ctx);
 const hash=s=>createHash('sha256').update(s).digest('hex'),canonical=ctx._confirmedInputCanonical_;
 const layouts=vm.runInContext('CONFIRMED_SOURCE_LAYOUT_',ctx),target='2026-12-11',prev='2026-12-10';
 const data={ledger:[],nav:[],fundUnits:[],closingPrices:[],fx:existing,referenceData:{codeRows:[],settings:{}}};
 const evidence=Object.fromEntries(Object.entries(data).map(([n,v])=>[n,{schema:layouts[n].schema,revision:'test',origin:'test',asOf:target,confirmed:true,marketDates:{KRX:n==='closingPrices'?target:null,US:n==='closingPrices'?target:null,FX:n==='fx'?prev:null},contentSha:hash(canonical(v))}]));
 const bundle=plain(ctx._prepareConfirmedSourcePublication_(data,evidence,null,hash).bundle);bundle.generation=4;
 const expectedSource=ctx._confirmedInputManifest_(bundle,hash).source,raw=fixture(),before=canonical(bundle);
 const req={expectedSource,rawSha:hash(raw),calendarEvidenceSha:hash('calendar'),target,first:'2026-12-04',closed:[],today:'2026-12-14'};
 let calls=0;const io={hash,hashBytes:hash,calculate(a){calls++;return {confirmed:true,rows:[[a.date,'NVDA']]};}};
 const run=(r=req,dates=[prev,target],bytes=raw)=>plain(ctx._prepareConfirmedKmbFxDelta734_(bundle,dates,r,bytes,io));
 const p=run();assert.equal(p.outcome,'PREPARED_NOT_LINKED');assert.equal(p.nextSource.sourceGeneration,5);assert.equal(p.linked,false);
 assert.deepEqual(p.impactDates,[target]);assert.equal(calls,1);assert.equal(p.data.fx.length,2);assert.equal(p.evidence.fx.marketDates.FX,target);
 for(const n of Object.keys(data).filter(n=>n!=='fx')){assert.equal(canonical(p.data[n]),canonical(data[n]));assert.equal(canonical(p.evidence[n]),canonical(evidence[n]));}
 assert.equal(canonical(bundle),before);
 assert.throws(()=>run({...req,rawSha:hash('wrong')}),/RAW_EVIDENCE/);
 assert.throws(()=>run({...req,expectedSource:{...expectedSource,sourceGeneration:3}}),/STALE_SOURCE/);
 assert.equal(run(req,[prev]).outcome,'FX_IMPACT_REVIEW_REQUIRED');assert.equal(calls,1);
 const next=ctx._prepareConfirmedSourcePublication_(p.data,p.evidence,bundle,hash).bundle;
 const noChange=ctx._prepareConfirmedKmbFxDelta734_(next,[target],{...req,expectedSource:ctx._confirmedInputManifest_(next,hash).source},raw,io);
 assert.equal(noChange.outcome,'UNCHANGED');assert.equal(calls,1);
 assert.throws(()=>ctx._prepareConfirmedKmbFxDelta734_(bundle,[target],req,raw,{...io,calculate:()=>({confirmed:false,rows:[]})}),/CALCULATION/);
});

test('indexed KMB catch-up matches sequential single-day decisions across a 29-day interval',()=>{
 const first='2026-11-16',target='2026-12-15',closed=['2026-11-23','2026-12-01'];
 const baseline=[[first,'USD',1400,'KMB','MAR_2026']];
 const rows=[['일자','매매기준율']];
 for(let ms=Date.parse(first+'T00:00:00Z');ms<=Date.parse(target+'T00:00:00Z');ms+=86400000){
  const d=new Date(ms).toISOString().slice(0,10);
  if([0,6].includes(new Date(ms).getUTCDay())||closed.includes(d))continue;
  rows.push([d.replace(/-/g,'/'),d===first?1400:1400+rows.length/10]);
 }
 // Use decimal strings with two digits exactly, as the official source may.
 for(const r of rows.slice(1))r[1]=Number(r[1]).toFixed(2);
 const before=JSON.stringify({baseline,rows,closed}),expected=[],known=baseline.map(r=>r.slice());
 for(const [d] of rows.slice(2)){
  const date=d.replace(/\//g,'-');
  const step=plain(ctx._planKmbMar734_(date,known,[rows[0],...rows.slice(1).filter(r=>r[0]<=d)],first,closed,target));
  assert.equal(step.status,'APPEND_CANDIDATE_ONLY');expected.push(step.candidate);known.push(step.candidate);
 }
 const a=plain(ctx._planKmbMarCatchup734_(target,baseline,rows,first,closed,target));
 assert.equal(a.status,'APPEND_BATCH_CANDIDATE_ONLY');assert.deepEqual(a.candidates,expected);
 assert.equal(JSON.stringify({baseline,rows,closed}),before);
 for(const [missing] of rows.slice(2,-1)){
  const x=plain(ctx._planKmbMarCatchup734_(target,baseline,rows.filter(r=>r[0]!==missing),first,closed,target));
  assert.equal(x.status,'FX_CATCHUP_INCOMPLETE');assert.equal(x.firstUnverified,missing.replace(/\//g,'-'));
  assert.equal(x.reason,'FX_SOURCE_ROW_UNVERIFIED');assert.equal(x.candidates,undefined);
 }
});

test('date-less financial XLS requires exact official HTML date, MAR and USD rate, plus dated period bytes',()=>{
 const hashBytes=b=>createHash('sha256').update(b).digest('hex'),decodeRaw=s=>Buffer.from(s,'base64'),decodeText=b=>Buffer.from(b).toString('utf8');
 const io={hashBytes,decodeRaw,decodeText},target='2026-12-11';
 const html='<dl><dt>기준일자</dt><dd>2026-12-11</dd><dt>미화 매매기준율(M.A.R)</dt><dd>1,401.00</dd></dl><table><tr><td>미국 달러(USD)</td><td>1</td><td>1401</td></tr></table>';
 const pack=b=>({base64:b.toString('base64'),sha:hashBytes(b)}),raw={schema:'KMB_FINANCIAL_MAR_2026_V1',target,htmlUrl:'https://www.kmbco.com/kor/rate/financial_rate.do',html:pack(Buffer.from(html)),financialXls:pack(fixture(false,true)),periodXls:pack(fixture())};
 const run=v=>plain(ctx._decodeKmbFinancialEnvelope734_(Buffer.from(JSON.stringify(v)),target,io));
 assert.equal(decode(fixture(false,true),true),1401);
 assert.throws(()=>decode(fixture(false,true)),/SHEET_MISSING/);
 assert.deepEqual(run(raw),source);
 assert.throws(()=>run({...raw,html:pack(Buffer.from(html.replace('2026-12-11','2026-12-10')))}),/DATE_OR_MAR/);
 assert.throws(()=>run({...raw,html:pack(Buffer.from(html.replace('1,401.00','1,402.00')))}),/USD_MATCH/);
 assert.throws(()=>run({...raw,html:pack(Buffer.from(html.replace('1,401.00','1,402.00').replace('>1401<','>1402<')))}),/RATE_CONFLICT/);
 assert.throws(()=>run({...raw,financialXls:{...raw.financialXls,sha:'0'.repeat(64)}}),/HASH/);
});

test('actual KMB collector returns the final catch-up outcome from one retained official response',()=>{
 const src=readFileSync(new URL('./confirmed-owner-kmb-collector.gs.txt',import.meta.url),'utf8');
 const period=[['2026/12/10',1400],['2026/12/11',1401],['2026/12/14',1402],['2026/12/15',1403]];
 function collect(rows){
  const raw=fixture(false,false,rows);let requests=0,retained=0;
  const sandbox=vm.createContext({Utilities:{formatDate:()=> '2026-12-15',DigestAlgorithm:{SHA_256:'sha256'},
   computeDigest:(algorithm,b)=>Array.from(createHash(algorithm).update(b).digest())},
   UrlFetchApp:{fetch(url){requests++;assert.ok(url.includes('dType=USD')&&url.includes('eDate=2026-12-15'));
    return {getResponseCode:()=>200,getContent:()=>raw};}}});
  vm.runInContext(src,sandbox);
  const result=plain(sandbox._ownerCollectKmbMar734_('2026-12-15',existing,[],(bytes,meta)=>{
   retained++;assert.equal(bytes,raw);assert.equal(meta.rawSha,createHash('sha256').update(raw).digest('hex'));
  }));
  assert.equal(requests,1);assert.equal(retained,1);assert.equal(result.write,false);
  return result;
 }
 const ok=collect(period);
 assert.equal(ok.status,'APPEND_BATCH_CANDIDATE_ONLY');assert.deepEqual(ok.candidates,[
  ['2026-12-11','USD',1401,'KMB','MAR_2026'],['2026-12-14','USD',1402,'KMB','MAR_2026'],['2026-12-15','USD',1403,'KMB','MAR_2026']]);
 assert.deepEqual(ok.catchup.candidates,ok.candidates);
 const missing=collect(period.filter(r=>r[0]!=='2026/12/14'));
 assert.equal(missing.status,'FX_CATCHUP_INCOMPLETE');assert.equal(missing.firstUnverified,'2026-12-14');assert.equal(missing.candidates,undefined);
});

test('direct dated KMB collector falls back to exact official HTML only when the period target is missing',()=>{
 const src=readFileSync(new URL('./confirmed-owner-kmb-collector.gs.txt',import.meta.url),'utf8');
 const hashBytes=b=>createHash('sha256').update(b).digest('hex');
 const html='<dl><dt>기준일자</dt><dd>2026-12-11</dd><dt>미화 매매기준율(M.A.R)</dt><dd>1,401.00</dd></dl><table><tr><td>미국 달러(USD)</td><td>1</td><td>1401</td></tr></table>';
 function run(rows,body=html,known=existing,target='2026-12-11'){
  const urls=[],raw=fixture(false,false,rows);let retained;
  const sandbox=vm.createContext({Utilities:{formatDate:()=> '2026-12-15',DigestAlgorithm:{SHA_256:'sha256'},
   computeDigest:(algorithm,b)=>Array.from(createHash(algorithm).update(b).digest()),
   base64Encode:b=>Buffer.from(b).toString('base64'),base64Decode:s=>Buffer.from(s,'base64'),
   newBlob:b=>({getBytes:()=>Buffer.from(b),getDataAsString:()=>Buffer.from(b).toString('utf8')})},
   UrlFetchApp:{fetch(url){urls.push(url);const bytes=url.includes('exchange_rate_excel.do')?raw:Buffer.from(body);
    return {getResponseCode:()=>200,getContent:()=>bytes};}}});
  vm.runInContext(src,sandbox);
  const result=plain(sandbox._ownerCollectKmbDatedMar734_(target,known,[],(bytes,meta)=>{
   assert.equal(retained,undefined);assert.equal(hashBytes(bytes),meta.rawSha);retained={bytes,meta};
  }));
  return {result,urls,retained};
 }
 const complete=run([['2026/12/10',1400],['2026/12/11',1401]]);
 assert.equal(complete.urls.length,1);assert.equal(complete.result.status,'APPEND_CANDIDATE_ONLY');
 assert.equal(JSON.parse(complete.retained.bytes.toString()).html,null);
 const fallback=run([['2026/12/10',1400]]);
 assert.equal(fallback.urls.length,2);assert.equal(fallback.urls[1],'https://www.kmbco.com/kor/rate/financial_rate.do');
 assert.deepEqual(fallback.result.candidate,['2026-12-11','USD',1401,'KMB','MAR_2026']);
 assert.equal(fallback.retained.meta.sourceMode,'KMB_DATED_HTML_MAR_2026');
 const io={hashBytes,decodeRaw:s=>Buffer.from(s,'base64'),decodeText:b=>Buffer.from(b).toString('utf8')};
 assert.deepEqual(plain(ctx._decodeKmbDatedEnvelope734_(fallback.retained.bytes,'2026-12-11',io)),source);
 const stale=run([['2026/12/10',1400]],html.replace('2026-12-11','2026-12-10'));
 assert.equal(stale.result.status,'FX_SOURCE_ROW_UNVERIFIED');assert.equal(stale.retained,undefined);
 assert.equal(stale.urls.length,2);
 assert.throws(()=>ctx._decodeKmbFinancialHtml734_(html.replace('2026-12-11','2026-12-10'),'2026-12-11'),/DATE_OR_MAR/);
 assert.throws(()=>run([['2026/12/10',1400]],html.replace('2026-12-11','2026-12-14')),/DATE_OR_MAR/);
 assert.throws(()=>run([['2026/12/10',1400]],html.replace('2026-12-11','2026-11-31')),/DATE_OR_MAR/);
 assert.throws(()=>run([['2026/12/10',1400]],html.replace('>1401<','>1402<')),/USD_MATCH/);
 const missing=run([['2026/12/10',1400]],html,[['2026-12-09','USD',1400,'KMB','MAR_2026']]);
 assert.equal(missing.result.status,'EXISTING_OVERLAP_UNVERIFIED');assert.equal(missing.retained,undefined);
 const weekend=run([['2026/12/10',1400]],html,existing,'2026-12-12');
 assert.equal(weekend.urls.length,0);assert.equal(weekend.result.status,'FX_CLOSED_NO_ROW');
 const tampered=JSON.parse(fallback.retained.bytes.toString());tampered.periodXls.sha='0'.repeat(64);
 assert.throws(()=>ctx._decodeKmbDatedEnvelope734_(Buffer.from(JSON.stringify(tampered)),'2026-12-11',io),/HASH/);
});
