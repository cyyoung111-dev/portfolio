import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const ctx=vm.createContext({});
vm.runInContext(readFileSync(new URL('./confirmed-owner-kmb-collector.gs.txt',import.meta.url),'utf8'),ctx);
const decode=ctx._decodeKmbXls734_,plan=ctx._planKmbMar734_;
const plain=x=>JSON.parse(JSON.stringify(x));
export function fixture(mini=false,financial=false,period=[['2026/12/10',1400],['2026/12/11',1401]]){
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
   UrlFetchApp:{fetch(url,opts){urls.push(url);if(!url.includes('exchange_rate_excel.do')){assert.equal(opts.method,'post');assert.equal(opts.payload.search_value,target);assert.equal(opts.followRedirects,false);}
    const bytes=url.includes('exchange_rate_excel.do')?raw:Buffer.from(body);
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

test('KMB prior approved holiday carry-forward period row requires explicit exact-date no-data proof and independent exact target MAR',()=>{
 const src=readFileSync(new URL('./confirmed-owner-kmb-collector.gs.txt',import.meta.url),'utf8');
 const hashBytes=b=>createHash('sha256').update(b).digest('hex'),day='2026-12-28',holiday='2026-12-25',closed=[holiday];
 const known=[['2026-12-24','USD',1400,'KMB','MAR_2026']],period=[['2026/12/24',1400],['2026/12/25',1400],['2026/12/28',1401]];
 const header='<tr><th>통화</th><th>대미환율</th><th>대원화환율</th></tr>';
 const absent='<dl><dt>기준일자</dt><dd>: '+holiday+'</dd><dt>미화 매매기준율(M.A.R)</dt><dd></dd></dl><table>'+header+'<tr><td colspan="3">해당 데이터가 존재하지 않습니다.</td></tr></table>';
 const target='<dl><dt>기준일자</dt><dd>: '+day+'</dd><dt>미화 매매기준율(M.A.R)</dt><dd>: 1401</dd></dl><table>'+header+'<tr><td>미국 달러(USD)</td><td>1</td><td>1401</td></tr></table>';
 const io={hashBytes,decodeRaw:s=>Buffer.from(s,'base64'),decodeText:b=>Buffer.from(b).toString('utf8')};
 function run(rows=period,closedDates=closed,prior=known,witness=absent,exact=target){
  let retained=null;const calls=[],periodBytes=fixture(false,false,rows);
  const s=vm.createContext({Utilities:{formatDate:()=> '2026-12-29',DigestAlgorithm:{SHA_256:'sha256'},computeDigest:(alg,b)=>Array.from(createHash(alg).update(b).digest()),base64Encode:b=>Buffer.from(b).toString('base64'),base64Decode:s=>Buffer.from(s,'base64'),newBlob:b=>({getBytes:()=>Buffer.from(b),getDataAsString:()=>Buffer.from(b).toString('utf8')})},
   UrlFetchApp:{fetch(url,opts){const d=opts.payload?.search_value||'period';calls.push(d);return {getResponseCode:()=>200,getContent:()=>d==='period'?periodBytes:Buffer.from(d===holiday?witness:exact)};}}});
  vm.runInContext(src,s);let result,error;
  try{result=plain(s._ownerCollectKmbDatedMar734_(day,prior,closedDates,(bytes,meta)=>{assert.equal(retained,null);assert.equal(hashBytes(bytes),meta.rawSha);retained={bytes,meta};}));}catch(e){error=e;}
  return {result,error,calls,retained};
 }
 // Old period-only planner is deliberately strict and still rejects the raw row.
 assert.equal(ctx._planKmbMarCatchup734_(day,known,[['일자','매매기준율'],...period],'2026-12-17',closed,day).status,'CALENDAR_CONFLICT');
 const ok=run();assert.equal(ok.error,undefined);assert.deepEqual(ok.calls,['period',holiday,day]);assert.equal(ok.result.status,'APPEND_CANDIDATE_ONLY');
 assert.deepEqual(ok.result.candidate,[day,'USD',1401,'KMB','MAR_2026']);assert.equal(ok.retained.meta.sourceMode,'KMB_DATED_HTML_MAR_2026');
 const env=JSON.parse(ok.retained.bytes.toString());assert.equal(env.schema,'KMB_DATED_MAR_2026_V2');assert.equal(env.closedRow.date,holiday);
 assert.deepEqual(plain(ctx._decodeKmbDatedEnvelope734_(ok.retained.bytes,day,io,false,closed)),[['일자','매매기준율'],period[0],period[2]]);
 // The real historical FX delta entry must apply the same calendar proof,
 // change only the exact target FX, never add the holiday or publish.
 const hash=x=>createHash('sha256').update(x).digest('hex'),canon=ctx._confirmedInputCanonical_,layouts=vm.runInContext('CONFIRMED_SOURCE_LAYOUT_',ctx);
 const data={ledger:[],nav:[],fundUnits:[],closingPrices:[],fx:known,referenceData:{codeRows:[],settings:{}}};
 const evidence=Object.fromEntries(Object.entries(data).map(([n,v])=>[n,{schema:layouts[n].schema,revision:'test',origin:'test',asOf:day,confirmed:true,marketDates:{KRX:n==='closingPrices'?day:null,US:n==='closingPrices'?day:null,FX:n==='fx'?'2026-12-24':null},contentSha:hash(canon(v))}]));
 const bundle=plain(ctx._prepareConfirmedSourcePublication_(data,evidence,null,hash).bundle);bundle.generation=4;
 const expectedSource=ctx._confirmedInputManifest_(bundle,hash).source,before=canon(bundle),req={expectedSource,rawSha:ok.retained.meta.rawSha,calendarEvidenceSha:hash('approved-closed-dates'),target:day,first:ok.retained.meta.first,closed,today:'2026-12-29',sourceMode:'KMB_DATED_HTML_MAR_2026'};
 const book=plain(ctx._prepareConfirmedKmbFxDelta734_(bundle,['2026-12-24',day],req,ok.retained.bytes,{...io,hash,calculate(a){return {confirmed:true,rows:[[a.date,'TEST']]};}}));
 assert.equal(book.outcome,'PREPARED_NOT_LINKED');assert.equal(book.linked,false);assert.deepEqual(book.data.fx,known.concat([[day,'USD',1401,'KMB','MAR_2026']]));
 for(const n of Object.keys(data).filter(n=>n!=='fx'))assert.equal(canon(book.data[n]),canon(data[n]));assert.equal(canon(bundle),before);
 assert.throws(()=>ctx._prepareConfirmedKmbFxDelta734_(bundle,[day],{...req,closed:[]},ok.retained.bytes,{...io,hash,calculate(){assert.fail('not approved');}}),/CLOSED_POLICY/);
 for(const bad of [[],['2026-12-24'],undefined])assert.throws(()=>ctx._decodeKmbDatedEnvelope734_(ok.retained.bytes,day,io,false,bad),/CLOSED_POLICY/);
 const broken=JSON.parse(ok.retained.bytes.toString());broken.closedRow.html.sha='0'.repeat(64);
 assert.throws(()=>ctx._decodeKmbDatedEnvelope734_(Buffer.from(JSON.stringify(broken)),day,io,false,closed),/CLOSED_HASH/);
 const changed=run([period[0],[period[1][0],1402],period[2]]);assert.equal(changed.result.status,'CALENDAR_CONFLICT');assert.deepEqual(changed.calls,['period']);assert.equal(changed.retained,null);
 const existingHoliday=run(period,closed,known.concat([[holiday,'USD',1400,'KMB','MAR_2026']]));assert.equal(existingHoliday.result.status,'CALENDAR_CONFLICT');assert.deepEqual(existingHoliday.calls,['period']);
 const multi=run([period[0],['2026/12/23',1400],period[1],period[2]],['2026-12-23',holiday]);assert.equal(multi.result.status,'CALENDAR_CONFLICT');assert.deepEqual(multi.calls,['period']);
 for(const witness of [absent.replace(holiday,'2026-12-24'),target.replace(day,holiday),absent.replace('해당 데이터가 존재하지 않습니다.',''),absent.replace('</table>','<tr><td>미국 달러(USD)</td><td>1</td><td>1400</td></tr></table>')]){
  const no=run(period,closed,known,witness);assert.equal(no.result.status,'CALENDAR_CONFLICT');assert.equal(no.retained,null);assert.deepEqual(no.calls,['period',holiday]);
 }
 const stale=run(period,closed,known,absent,target.replace(day,'2026-12-24'));assert.equal(stale.result.status,'FX_SOURCE_ROW_UNVERIFIED');assert.equal(stale.retained,null);
 const conflict=run(period,closed,known,absent,target.replaceAll('1401','1402'));assert.match(conflict.error.message,/RATE_CONFLICT/);assert.equal(conflict.retained,null);
 const exactOpen=run([period[0],period[2]]);assert.deepEqual(exactOpen.calls,['period']);assert.equal(exactOpen.result.status,'APPEND_CANDIDATE_ONLY');assert.equal(JSON.parse(exactOpen.retained.bytes.toString()).schema,'KMB_DATED_MAR_2026_V1');
});

function rollingFixture(){
 const sandbox=vm.createContext({});
 for(const n of ['confirmed-input-manifest','confirmed-source-publication','confirmed-owner-fx-publication734','confirmed-owner-kmb-collector'])
  vm.runInContext(readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8'),sandbox);
 const hash=s=>createHash('sha256').update(s).digest('hex'),cfg={epoch:'fixture',projectId:'owner',cloudAppId:'app',packageSha:hash('pkg')};
 const prop=new Map(),files=new Map();let now=Date.parse('2026-12-21T22:10:00+09:00');
 const identity={...cfg};
 const make=(kind,body)=>{
  const text=JSON.stringify({...body,...identity,kind}),sha=hash(text),name='portfolio-owner-'+cfg.epoch+'-'+kind+'-'+sha+'.json';
  const ref={sha,name,id:'fixture-'+sha.slice(0,16)};files.set(ref.id,{name,text});return ref;
 };
 const env={hash,projectId:()=>cfg.projectId,now:()=>now,get:k=>prop.get(k)??null,
  readAppData:r=>files.get(r.id),set:(k,v)=>prop.set(k,v),withUserLock:f=>f()};
 const closed=d=>({runDate:d,calendarStatus:'CLOSED',calendarDayEvidenceSha:hash(d)});
 const day='2026-12-21',body={ownerApproved:true,approvalReceipt:'issue734-comment-12345678',
  provider:'KMB_MAR_2026',method:'MAR',currency:'USD',handler:'runPortfolioCloseBackfill2210',start:'2026-12-19',end:day,
  expiresAt:Date.parse('2026-12-22T00:00:00+09:00'),calendarEvidenceSha:hash('calendar'),
  days:[closed('2026-12-19'),closed('2026-12-20'),{runDate:day,calendarStatus:'OPEN',calendarDayEvidenceSha:hash(day),
   effectiveDate:day,referenceDate:day,publishedDate:day,effectiveDateProofSha:hash('exact date contract')}]};
 env.set('confirmed_install_config_v1',JSON.stringify(cfg));
 const key=sandbox._rollingKmbPolicyKey734_(cfg),pin=(v=body)=>{const r=make('rolling-kmb-policy',v);env.set(key,JSON.stringify([r]));return r;};
 return {sandbox,env,cfg,body,files,make,pin,hash,day,prop,key,setNow:n=>{now=Date.parse(n);}};
}

test('rolling KMB policy rejects missing, expired, tampered, weekend-open, wrong method and unbound effective date',()=>{
 const h=rollingFixture(),read=()=>h.sandbox._readRollingKmbPolicy734_(h.env,h.cfg);
 assert.equal(read(),null); const ref=h.pin();
 assert.equal(read().policySha,ref.sha); assert.equal(h.sandbox._rollingKmbDay734_(read(),'2026-12-20').body.calendarStatus,'CLOSED');
 h.setNow('2026-12-22T00:00:00+09:00');assert.equal(read(),null);
 h.setNow('2026-12-21T22:10:00+09:00');
 for(const change of [{method:'TWAP'},{days:h.body.days.slice(1)},{days:[{...h.body.days[2],runDate:'2026-12-19'},...h.body.days.slice(1)]},
  {days:[...h.body.days.slice(0,2),{...h.body.days[2],effectiveDate:'2026-12-20'}]},{expiresAt:Date.parse('2027-01-01T00:00:00+09:00')}]){
  h.pin({...h.body,...change});assert.throws(read,/ROLLING_KMB_POLICY_UNVERIFIED/);
 }
 const r=h.pin();h.files.get(r.id).text+=' ';assert.throws(read,/ROLLING_KMB_POLICY_UNVERIFIED/);
});

test('rolling KMB replays exact raw bytes through existing delta without domestic transition, and holds next-day uncertain writes',()=>{
 const h=rollingFixture(),{sandbox:s,hash,day,cfg,env}=h,ref=h.pin(),canonical=s._confirmedInputCanonical_;
 const prev='2026-12-18',data={ledger:[],nav:[],fundUnits:[],closingPrices:[],fx:[[prev,'USD',1400,'KMB','MAR_2026']],referenceData:{codeRows:[],settings:{}}};
 const layouts=vm.runInContext('CONFIRMED_SOURCE_LAYOUT_',s);
 const evidence=Object.fromEntries(Object.entries(data).map(([n,v])=>[n,{schema:layouts[n].schema,revision:'test',origin:'test',asOf:prev,confirmed:true,
  marketDates:{KRX:n==='closingPrices'?prev:null,US:n==='closingPrices'?prev:null,FX:n==='fx'?prev:null},contentSha:hash(canonical(v))}]));
 const bundle=plain(s._prepareConfirmedSourcePublication_(data,evidence,null,hash).bundle);bundle.generation=6;
 const source=s._confirmedInputManifest_(bundle,hash).source,expected={id:'control',sha:hash('control')};
 env.set('confirmed_install_fixture_control_ref',JSON.stringify(expected));
 const period=fixture(false,false,[['2026/12/18',1400],['2026/12/21',1401]]);
 const pack=b=>({base64:b.toString('base64'),sha:hash(b)});
 const raw=Buffer.from(JSON.stringify({schema:'KMB_DATED_MAR_2026_V1',target:day,htmlUrl:'https://www.kmbco.com/kor/rate/financial_rate.do',html:null,periodXls:pack(period)}));
 const makeRaw=(bytes=raw,extra={})=>h.make('kmb-fx-source',{scope:'KMB_MAR_SOURCE_ONLY',provider:'KMB_MAR_2026',target:day,first:prev,
  sourceMode:'KMB_DATED_HTML_MAR_2026',expectedSource:source,calendarEvidenceSha:ref.sha,closed:['2026-12-19','2026-12-20'],
  rawSha:hash(bytes),responseBytes:bytes.length,observedAt:new Date(env.now()).toISOString(),base64:bytes.toString('base64'),...extra});
 const io={hashBytes:hash,decodeRaw:x=>Buffer.from(x,'base64'),decodeText:b=>b.toString('utf8')};
 const authority={inspect:()=>({source,pending:false}),io:{lock:f=>f(),readCommittedInputs:()=>bundle,readState:()=>({rows:[[prev]]})}};
 const replay=r=>s._prepareDec18KmbBatch734_(env,cfg,authority,expected,[r],x=>({confirmed:true,rows:[[x.date,'fixture']]}),io,true);
 const r=makeRaw(),p=replay(r),prepared=p.prepared;assert.equal(p.outcome,'PREPARED_NOT_LINKED');
 assert.equal(prepared.nextSource.sourceGeneration,7);assert.deepEqual(plain(prepared.impactDates),[day]);
 for(const n of Object.keys(data).filter(n=>n!=='fx'))assert.equal(canonical(prepared.data[n]),canonical(data[n]));
 assert.throws(()=>replay(makeRaw(raw,{calendarEvidenceSha:hash('other')})),/DEC18_KMB_BATCH/);
 assert.throws(()=>replay(makeRaw(raw,{rawSha:hash('other')})),/CONFIRMED_KMB_FX_RAW_EVIDENCE/);
 const targets=[{route:'DEVICE',date:day}],v={kind:'publication-review',ownerReviewed:false,approvalOrigin:'ROLLING_KMB_OWNER_POLICY',
  expectedSource:source,data:prepared.data,evidence:prepared.evidence,targets,expiresAt:h.body.expiresAt,
  policyApproval:{policyRef:ref,acceptedAt:env.now(),planSha:ref.sha,controlSha:expected.sha,sourceKind:'FX',fxDateProofRef:ref,
   nextSource:prepared.nextSource,expectedSource:source,extractRefs:[r],dataSha:hash(canonical(prepared.data)),
   evidenceSha:hash(canonical(prepared.evidence)),targetsSha:hash(canonical(targets)),proofsSha:hash(canonical(p.proofs))}};
 assert.equal(s._verifyDec18PolicyRecord734_(env,cfg,v,true),true);
 assert.throws(()=>s._verifyDec18PolicyRecord734_(env,cfg,{...v,policyApproval:{...v.policyApproval,sourceKind:'CLOSE'}},true),/PROVENANCE/);
 const past=s._dec18JournalKey734_(cfg,'2026-12-20',h.body.handler);env.set(past,JSON.stringify({state:'STARTED'}));
 assert.equal(s._rollingKmbPriorUncertain734_(env,cfg,s._readRollingKmbPolicy734_(env,cfg),day),true);
 h.prop.delete(h.key);assert.throws(()=>s._verifyDec18PolicyRecord734_(env,cfg,v,true),/PROVENANCE/);
 assert.equal(s._verifyDec18PolicyRecord734_(env,cfg,v,false),true);
});

test('rolling KMB clock uses a single authenticated call and does not silently reuse MAR in 2027',()=>{
 const h=rollingFixture(),{sandbox:s,cfg,env,hash}=h;
 s.Date=class extends Date{static now(){return env.now();}};
 const calls=[];
 Object.assign(s,{_confirmedInstalledPorts_:()=>({cfg,ownerIo:{withVerifiedReadFence:f=>f(),readOwnerControl:()=>({routeActive:true,newWritersOpen:true,legacyExcluded:true})},operatingIo:{}}),
  _ownerControlRecordGasEnv1680_:()=>env,_makeConfirmedInputAuthority_:()=>({inspect:()=>({source:{sourceGeneration:6},pending:false})}),_confirmedInputGasPort_:()=>({}),
  _confirmExistingSnapshotTrigger_:(_cfg,e,route)=>{assert.equal(e.triggerUid,'clock');assert.equal(route,h.body.handler);calls.push('clock');},
  _dec18VerifyCurrentImpact734_:()=>({source:{sourceGeneration:6}}),_openConfirmedPortfolioGasRuntime_:()=>({}),_dec18KmbGasCodec734_:()=>({hashBytes:hash}),
  _ownerCollectReviewedKmbFx734_:()=>{calls.push('collect');return {outcome:'APPEND_CANDIDATE_ONLY',rawRef:{sha:hash('raw')}};},
  _ownerPublishDec18MarketGas734_:(_route,c)=>{assert.equal(c.outcome,'KMB_ROLLING_SOURCE_CHECKED');calls.push('publish');return {outcome:'ROLLING_KMB_PERSISTED'};}});
 const run=()=>s._ownerRunScheduledKmbFxGas734_(h.body.handler,{triggerUid:'clock'});
 assert.equal(run().outcome,'FX_NO_POLICY');h.pin();
 h.setNow('2026-12-20T22:10:00+09:00');assert.equal(run().outcome,'FX_CLOSED');assert.deepEqual(calls,[]);
 h.setNow('2026-12-21T22:10:00+09:00');assert.equal(run().rollingFxPublication.outcome,'ROLLING_KMB_PERSISTED');assert.deepEqual(calls,['clock','collect','publish']);
 const journal=s._dec18JournalKey734_(cfg,'2026-12-21',h.body.handler);
 env.set(journal,JSON.stringify({state:'STARTED'}));calls.length=0;
 assert.equal(run().outcome,'FX_RECOVERY_REQUIRED');assert.deepEqual(calls,['clock']);
 env.set(journal,JSON.stringify({state:'PERSISTED'}));calls.length=0;
 assert.equal(run().outcome,'FX_ALREADY_ATTEMPTED');assert.deepEqual(calls,['clock']);
 calls.length=0;h.setNow('2027-01-04T22:10:00+09:00');assert.equal(run().outcome,'FX_METHOD_UNVERIFIED');assert.deepEqual(calls,[]);
});

test('rolling KMB catch-up admits exact reviewed open dates only, with no second collection',()=>{
 const h=rollingFixture(),{sandbox:s,hash,cfg,env}=h,first='2026-12-18',d1='2026-12-21',day='2026-12-22';
 h.setNow('2026-12-22T22:10:00+09:00');
 const policy=h.pin({...h.body,end:day,expiresAt:Date.parse('2026-12-23T00:00:00+09:00'),
  days:[...h.body.days,{...h.body.days[2],runDate:day,effectiveDate:day,referenceDate:day,publishedDate:day}]});
 const prior={generation:6},source={sourceGeneration:6},expected={id:'control',sha:hash('control')};
 env.set('confirmed_install_fixture_control_ref',JSON.stringify(expected));
 const raw=Buffer.from('fixture');
 const codec={decodeRaw:x=>Buffer.from(x,'base64')};
 const a={inspect:()=>({source,pending:false}),io:{lock:f=>f(),readCommittedInputs:()=>prior,readState:()=>({rows:[]})}};
 let adds=[[d1],[day]];
 s._confirmedInputManifest_=()=>({source});
 s._prepareConfirmedKmbFxDelta734_=()=>({outcome:'PREPARED_NOT_LINKED',added:adds,evidence:{},impacts:[]});
 const ref=h.make('kmb-fx-source',{scope:'KMB_MAR_SOURCE_ONLY',provider:'KMB_MAR_2026',target:day,first,
  sourceMode:'KMB_DATED_HTML_MAR_2026',expectedSource:source,calendarEvidenceSha:policy.sha,closed:['2026-12-19','2026-12-20'],
  rawSha:hash(raw),responseBytes:raw.length,observedAt:new Date(env.now()).toISOString(),base64:raw.toString('base64')});
 const run=()=>s._prepareDec18KmbBatch734_(env,cfg,a,expected,[ref],()=>{},codec,true);
 assert.deepEqual(plain(run().proofs.map(x=>x.run.targetDate)),[d1,day]);
 adds=[[first],[day]];assert.equal(run().outcome,'FX_HISTORICAL_REVIEW_REQUIRED');
 adds=[['2026-12-20'],[day]];assert.equal(run().outcome,'FX_HISTORICAL_REVIEW_REQUIRED');
});

test('rolling KMB successor is selected at the calendar boundary and retains the previous uncertain journal',()=>{
 const h=rollingFixture(),{sandbox:s,env,cfg}=h,previous=h.pin();
 s._ownerControlRecordGasEnv1680_=()=>env;
 const day='2026-12-22',d={...h.body.days[2],runDate:day,effectiveDate:day,referenceDate:day,publishedDate:day};
 const ref=h.make('rolling-kmb-policy',{...h.body,start:day,end:day,days:[d],expiresAt:Date.parse('2026-12-23T00:00:00+09:00')});
 assert.equal(s._ownerPinRollingKmbPolicyGas734_(ref).outcome,'PINNED');
 assert.equal(s._readRollingKmbPolicy734_(env,cfg).policySha,previous.sha);
 h.setNow('2026-12-22T00:00:00+09:00');const active=s._readRollingKmbPolicy734_(env,cfg);
 assert.equal(active.policySha,ref.sha);assert.equal(active.previous[0].policySha,previous.sha);
 env.set(s._dec18JournalKey734_(cfg,h.day,h.body.handler),JSON.stringify({state:'STARTED'}));
 assert.equal(s._rollingKmbPriorUncertain734_(env,cfg,active,day),true);
 const overlap=h.make('rolling-kmb-policy',{...h.body,approvalReceipt:'issue734-comment-12345679'});
 assert.throws(()=>s._ownerPinRollingKmbPolicyGas734_(overlap),/SUCCESSOR_UNVERIFIED/);
 const scheduler=s._selectRollingKmbPolicy734_;
 const prior={start:'2030-12-31',end:'2030-12-31',expiresAt:Date.parse('2031-01-01T00:00:00+09:00'),policySha:'prior'};
 const next={start:'2031-01-01',end:'2031-01-01',expiresAt:Date.parse('2031-01-02T00:00:00+09:00'),policySha:'next'};
 assert.equal(scheduler([prior,next],Date.parse('2031-01-01T00:00:00+09:00')).policySha,'next');
 assert.equal(scheduler([prior,next],Date.parse('2030-12-31T23:59:59+09:00')).policySha,'prior');
 assert.throws(()=>scheduler([prior,{...next,start:'2030-12-31'}],Date.parse('2031-01-01T00:00:00+09:00')),/OVERLAP/);
});

test('rolling KMB policy history stays bounded without erasing evidence or ignoring uncertain work',()=>{
 const h=rollingFixture(),{sandbox:s,env,cfg}=h,handler=h.body.handler;
 const make=(d,name)=>({start:d,end:d,expiresAt:Date.parse(d+'T00:00:00+09:00')+86400000,
  handler,days:[{runDate:d}],policyRef:{id:name}});
 const ds=['2026-12-19','2026-12-20','2026-12-21','2026-12-22','2026-12-23'];
 const records=ds.map((d,i)=>make(d,'p'+i)),prior=records.slice(0,4),candidate=records[4];
 const now=Date.parse('2026-12-23T00:00:00+09:00');let checks=0;
 const key=s._dec18JournalKey734_(cfg,ds[0],handler),stage=(check=()=>{checks++;})=>s._stageRollingKmbRefs734_(env,cfg,prior,candidate,now,check);
 env.set(key,JSON.stringify({state:'STARTED'}));
 assert.throws(()=>stage(),/ARCHIVE_HELD/);assert.equal(checks,0);
 env.set(key,JSON.stringify({state:'PERSISTED'}));
 assert.throws(()=>stage(()=>{throw Error('impact not verified');}),/impact not verified/);
 assert.deepEqual(plain(stage().map(p=>p.id)),['p1','p2','p3','p4']);assert.equal(checks,1);
 assert.equal(JSON.parse(env.get(key)).state,'PERSISTED');
});

test('next-day joint review verifies pinned historical KMB raw with real workbook and current baseline without refetch',()=>{
 const h=rollingFixture(),{sandbox:s,hash,day,cfg,env}=h,policy=h.pin();
 const prev='2026-12-18',existing=[[prev,'USD',1400,'KMB','MAR_2026']],current=[...existing,[day,'USD',1401,'KMB','MAR_2026']];
 const period=fixture(false,false,[['2026/12/18',1400],['2026/12/21',1401]]),pack=x=>({base64:x.toString('base64'),sha:hash(x)});
 const raw=Buffer.from(JSON.stringify({schema:'KMB_DATED_MAR_2026_V1',target:day,htmlUrl:'https://www.kmbco.com/kor/rate/financial_rate.do',html:null,periodXls:pack(period)}));
 const source={sourceGeneration:6,manifestSha:hash('original')};
 const ref=h.make('kmb-fx-source',{scope:'KMB_MAR_SOURCE_ONLY',provider:'KMB_MAR_2026',target:day,first:prev,
  sourceMode:'KMB_DATED_HTML_MAR_2026',expectedSource:source,calendarEvidenceSha:policy.sha,closed:['2026-12-19','2026-12-20'],
  rawSha:hash(raw),responseBytes:raw.length,observedAt:new Date(env.now()).toISOString(),base64:raw.toString('base64')});
 const pin='confirmed_install_'+cfg.epoch+'_backup_standalone_'+ref.sha;
 env.set(pin,JSON.stringify(ref));h.setNow('2026-12-22T14:00:00+09:00');
 const v={targetDate:day,retainedFxRef:ref,historicalSource:source,historicalPolicyRef:policy,
  data:current,evidence:{origin:'KMB_MAR_2026',marketDates:{FX:day}}};
 const codec={hashBytes:hash,decodeRaw:x=>Buffer.from(x,'base64'),decodeText:x=>x.toString('utf8')};
 const read=r=>JSON.parse(env.readAppData(r).text);
 assert.equal(s._verifyJointRetainedKmb734_(env,cfg,v,{data:existing},read,codec),true);
 assert.throws(()=>s._verifyJointRetainedKmb734_(env,cfg,{...v,historicalSource:{sourceGeneration:7}},{data:existing},read,codec),/OBSERVATION/);
 assert.throws(()=>s._verifyJointRetainedKmb734_(env,cfg,v,{data:[[prev,'USD',1405,'KMB','MAR_2026']]},read,codec),/CURRENT_BASELINE/);
 env.set(pin,JSON.stringify({sha:hash('other')}));
 assert.throws(()=>s._verifyJointRetainedKmb734_(env,cfg,v,{data:existing},read,codec),/RAW_PIN/);
});

test('same-day hourly FX requires admitted policy and real trigger, is source-only, and skips exact pinned RAW',()=>{
 const h=rollingFixture(),{sandbox:s,cfg,env,hash,day}=h,ref=h.pin();
 s.Date=class extends Date{static now(){return env.now();}};const calls=[];
 const source={sourceGeneration:6},fixtureRaw=Buffer.from('exact dated raw'),rawRef={id:'raw',sha:hash('raw')};
 const policy={rolling:true,body:{scope:'JOINT_ROLLING_EXACT_SCHEDULED_734',unstartedRetryScope:'EXACT_REVIEWED_UNSTARTED_TARGET_ONLY',draft:{targets:[{date:day,suppliers:{KMB_MAR_2026:{firstObservationDate:day,lastObservationDate:day}}}]},
  fxPolicyRef:ref,routes:['runPendingTradeSnapshotRebuild'],notBefore:0,expiresAt:h.body.expiresAt}};
 let admitted=[],pending=false;
 Object.assign(s,{_confirmedInstalledPorts_:()=>({cfg,ownerIo:{withVerifiedReadFence:f=>f(),readOwnerControl:()=>({routeActive:true,newWritersOpen:true,legacyExcluded:true})},operatingIo:{}}),
  _ownerControlRecordGasEnv1680_:()=>env,_makeConfirmedInputAuthority_:()=>({inspect:()=>({source,pending})}),_confirmedInputGasPort_:()=>({}),
  _jointRollingAdmittedPolicies734_:()=>admitted,_jointUnstartedRetryAllowed734_:p=>p.rolling===true,
  _confirmExistingSnapshotTrigger_:(_cfg,e,route)=>{assert.equal(e.triggerUid,'clock');calls.push(route);},
  _dec18KmbGasCodec734_:()=>({hashBytes:hash,decodeRaw:s=>Buffer.from(s,'base64')}),
  _ownerCollectReviewedKmbFx734_:()=>{calls.push('collect');return {outcome:'APPEND_CANDIDATE_ONLY',rawRef};},
  _ownerPublishDec18MarketGas734_:()=>{throw Error('UNEXPECTED_WRITER');}});
 const run=()=>s._ownerRunScheduledKmbFxGas734_('runPendingTradeSnapshotRebuild',{triggerUid:'clock'});
 h.setNow(day+'T15:59:00+09:00');assert.equal(run().outcome,'FX_NOT_APPLICABLE');assert.deepEqual(calls,[]);
 h.setNow(day+'T16:59:00+09:00');assert.equal(run().outcome,'FX_NOT_APPLICABLE');assert.deepEqual(calls,['runPendingTradeSnapshotRebuild']);
 admitted=[policy];pending=true;calls.length=0;assert.equal(run().outcome,'FX_INPUT_COMMIT_PENDING');assert.deepEqual(calls,['runPendingTradeSnapshotRebuild']);
 pending=false;calls.length=0;assert.equal(run().outcome,'FX_HELD_OR_UNCERTAIN');assert.deepEqual(calls,['runPendingTradeSnapshotRebuild','collect']);
 const root='confirmed_install_'+cfg.epoch+'_',pin={date:day,rawRef,policyRef:ref,dateProofRef:ref,observedSource:source};
 env.set(root+'joint_auto_kmb_'+day,JSON.stringify(pin));env.set(root+'backup_standalone_'+rawRef.sha,JSON.stringify(rawRef));
 const proof=s._rollingKmbDay734_(s._readRollingKmbPolicy734_(env,cfg),day);
 s._readJointCashRecord734_=()=>({target:day,scope:'KMB_MAR_SOURCE_ONLY',provider:'KMB_MAR_2026',sourceMode:'KMB_DATED_HTML_MAR_2026',expectedSource:source,calendarEvidenceSha:ref.sha,closed:proof.body.closed,observedAt:new Date(env.now()).toISOString(),base64:fixtureRaw.toString('base64'),responseBytes:fixtureRaw.length,rawSha:hash(fixtureRaw)});
 s._decodeKmbDatedEnvelope734_=()=>[['일자','매매기준율'],[day.replace(/-/g,'/'),1401]];
 calls.length=0;assert.equal(run().outcome,'KMB_JOINT_RAW_RETAINED');assert.deepEqual(calls,['runPendingTradeSnapshotRebuild']);
 calls.length=0;h.setNow(day+'T22:10:00+09:00');assert.equal(s._ownerRunScheduledKmbFxGas734_(h.body.handler,{triggerUid:'clock'}).outcome,'KMB_JOINT_RAW_RETAINED');assert.deepEqual(calls,[h.body.handler]);
 env.set(root+'backup_standalone_'+rawRef.sha,JSON.stringify({sha:'wrong'}));assert.throws(()=>s._ownerRunScheduledKmbFxGas734_(h.body.handler,{triggerUid:'clock'}),/REPLAY_HELD/);
});
