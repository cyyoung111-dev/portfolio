import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import vm from 'node:vm';

const src=fs.readFileSync('scripts/snapshot-appdata/confirmed-owner-seibro-dividend734.gs.txt','utf8');
const run=vm.runInNewContext(src+'\n_confirmedSeibroDividendRequest734_;\n_collectConfirmedSeibroDividend734_;',{});

const har=JSON.parse(fs.readFileSync('reference/seibro.or.kr.har.txt','utf8'));
const fixture=har.log.entries.find(x=>x.request.postData?.text?.includes('action="exerInfoDtramtPayStatPlist"'));
const xml=fixture.response.content.text;
const args={instrument:{code:'458730',isin:'KR7458730009',market:'KR',currency:'KRW',assetType:'ETF'},
 from:'2025-08-15',to:'2026-08-14',asOf:'2026-08-18'};
const sha=x=>createHash('sha256').update(Buffer.from(x)).digest('hex');
const bytes=x=>Buffer.from(x,'utf8');
const utf=x=>new TextDecoder('utf-8',{fatal:true}).decode(x);
const calls=[];
const collect=(input=args,payload=xml,status=200)=>run(input,{
 fetch:req=>{calls.push(req);return {status,bytes:bytes(payload)};}, decodeUtf8:utf,encodeUtf8:bytes,sha256Bytes:sha
});
let passed=0;
const t=(name,fn)=>{fn();passed++;console.log('ok - '+name);};
const err=(reason,fn)=>assert.throws(fn, new RegExp('^Error: CONFIRMED_DIVIDEND_'+reason+'$'));
const base=collect();
const edited=xml.replace('<ESTM_STDPRC value="37"/>','<ESTM_STDPRC value="38"/>');
const first=xml.match(/<data\b[^>]*>[\s\S]*?<\/data>/)[0];
const makeXml=(count,rows='')=>'<?xml version="1.0"?><vector result="'+count+'">'+rows+'</vector>';
t('archived provider response: complete coverage, original and canonical row hashes',()=>{
 assert.equal(base.status,'CANDIDATE_ONLY');assert.equal(base.rows.length,12);assert.equal(base.providerRowCount,12);
 assert.equal(base.rawSha,sha(bytes(xml)));assert.equal(base.rowsSha,sha(bytes(JSON.stringify(base.rows))));
 assert.equal(base.actualCashAvailable,false);assert.equal(base.rows.find(x=>x.recordDate==='2026-07-31').perShare,37);
 assert.equal(calls[0].payload,fixture.request.postData.text);assert.equal(calls[0].url,fixture.request.url);
 assert.equal(calls[0].followRedirects,false);assert.equal(calls.length,1);
});
t('same ordered row fingerprint when provider order changes',()=>{
 const reversed=[...xml.matchAll(/<data\b[^>]*>[\s\S]*?<\/data>/g)].map(x=>x[0]).reverse().join('');
 const x=collect(args,makeXml(12,reversed));assert.equal(x.rowsSha,base.rowsSha);assert.notEqual(x.rawSha,base.rawSha);
});
t('unchanged baseline has no candidate additions',()=>assert.equal(collect({...args,previous:base.rows}).status,'UNCHANGED'));
t('provider amount correction requires review',()=>{
 const x=collect({...args,previous:base.rows},edited);assert.equal(x.status,'REVIEW_REQUIRED');
 assert.equal(x.corrected.length,1);assert.equal(x.added.length,0);
});
t('provider disappearance must not erase baseline',()=>{
 const x=collect({...args,previous:base.rows},makeXml(0));assert.equal(x.status,'REVIEW_REQUIRED');assert.equal(x.missing.length,12);
});
t('explicit empty successful response is date-window-only',()=>assert.equal(collect(args,makeXml(0)).status,'NO_EVENTS_IN_WINDOW'));
t('HTTP error and redirect are never interpreted as absence',()=>{
 err('HTTP',()=>collect(args,'unavailable',503));err('HTTP',()=>collect(args,xml,302));
});
t('bad input identity/date or unsupported markets do not fetch',()=>{
 const n=calls.length;err('WINDOW',()=>collect({...args,to:'2026-02-30'}));
 err('IDENTITY',()=>collect({...args,instrument:{...args.instrument,isin:'<bad>'}}));
 assert.equal(collect({...args,instrument:{...args.instrument,market:'US',currency:'USD'}}).status,'UNSUPPORTED_SCOPE');
 assert.equal(collect({...args,instrument:{...args.instrument,assetType:'STOCK'}}).status,'UNSUPPORTED_SCOPE');
 assert.equal(calls.length,n);
});
t('non-XML, DTD, uncounted and contradictory count fail closed',()=>{
 err('XML',()=>collect(args,'<html>error</html>'));err('XML',()=>collect(args,'<?xml version="1.0"?><!DOCTYPE vector><vector result="0"></vector>'));
 err('COUNT',()=>collect(args,makeXml(0,first)));err('COUNT',()=>collect(args,makeXml(2,first)));
});
t('full page is not treated as full history',()=>err('PAGE_LIMIT',()=>collect(args,makeXml(30))));
t('every row matches registered ISIN',()=>err('ISIN_MISMATCH',()=>collect(args,xml.replace(/KR7458730009/,'KR7458730008'))));
t('impossible calendar date and out-of-window row are rejected',()=>{
 err('EVENT_DATE',()=>collect(args,xml.replace('20260731','20260230')));
 err('EVENT_DATE',()=>collect(args,xml.replace('20260731','20240801')));
});
t('malformed amount, duplicate required field and same-event conflict fail closed',()=>{
 err('AMOUNT',()=>collect(args,xml.replace('value="37"','value="37bad"')));
 err('FIELD',()=>collect(args,makeXml(1,first.replace('<ESTM_STDPRC value="37"/>','<ESTM_STDPRC value="37"/><ESTM_STDPRC value="37"/>'))));
 err('CONFLICT',()=>collect(args,makeXml(2,first+first.replace('value="37"','value="38"'))));
});
t('exact duplicate event collapses without losing provider count',()=>{
 const x=collect(args,makeXml(2,first+first));assert.equal(x.providerRowCount,2);assert.equal(x.rows.length,1);
});
t('mismatched previous identity fails rather than comparing other holdings',()=>err('PREVIOUS',()=>collect({...args,previous:[{...base.rows[0],isin:'KR7458730008'}]})));
console.log(passed+' isolated read-only SEIBro dividend checks passed');
