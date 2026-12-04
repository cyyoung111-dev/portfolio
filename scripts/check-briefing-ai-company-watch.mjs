import assert from 'node:assert/strict';
import {readAiCompanyWatch,parseAiCompanyNews,appendAiCompanyWatch} from './briefing-ai-company-watch.mjs';
const date='2026-12-07',expectedUsDate='2026-12-04',now=new Date('2026-12-07T07:40:00+09:00');
const htmlA='<article><time datetime="2026-12-07">Dec 7, 2026</time><a href="/news/new-model"><h2>Anthropic launches a new model</h2></a></article>';
const htmlO='<a href="/index/compute-partner"><h3>OpenAI announces compute agreement</h3><time datetime="2026-12-07"></time></a>';
const quote={symbol:'ANT',date:expectedUsDate,source:'YAHOO_DAILY_REFERENCE',unit:'USD',value:90,changePercent:1};
assert.equal(parseAiCompanyNews('anthropic',htmlA,date)[0]?.url,'https://www.anthropic.com/news/new-model');
assert.equal(parseAiCompanyNews('openai',htmlO,date)[0]?.company,'openai');
assert.equal(parseAiCompanyNews('openai',htmlO.replace('openai.com','other.org').replace('/index','https://other.org/index'),date).length,0);
assert.equal(parseAiCompanyNews('openai',htmlO.replaceAll('2026-12-07','2026-12-08'),date).length,0);
assert.equal(parseAiCompanyNews('openai',htmlO.replaceAll('2026-12-07','2026-12-04'),date).length,0);
assert.equal(parseAiCompanyNews('openai',htmlO.replace('compute agreement','community artwork'),date).length,0);
assert.equal(parseAiCompanyNews('openai',htmlO+htmlO,date).length,1);
assert.equal(parseAiCompanyNews('anthropic',htmlA.replace('</article>','<a href="/news/other">other article</a></article>'),date).length,0);
const watch=await readAiCompanyWatch({date,expectedUsDate,now,fetchImpl:async url=>({ok:true,text:async()=>url.includes('anthropic')?htmlA:htmlO}),fetchDaily:async (...args)=>{assert.equal(args[1],'ANT');assert.equal(args[3].requireUsd,true);return quote;}});
assert.equal(watch.items.length,2);
const common={date,expectedUsDate,watch}, message='기존 필수 시황';
for(const [mode,lens] of [['morning','한국장 관전'],['close','오늘 밤 미국장 관전']]){
 const out=appendAiCompanyWatch(message,{...common,mode});
 assert(out.startsWith(message)&&out.includes(lens)&&out.includes('USD 90.00')&&out.includes('OpenAI 공식 발표'));
 assert.equal(appendAiCompanyWatch(message,{...common,mode,maxLength:20}),message);
 assert(!appendAiCompanyWatch(message,{...common,mode,watch:{...watch,quote:{...quote,unit:'KRW'}}}).includes('USD 90'));
 assert.equal(appendAiCompanyWatch(message,{...common,mode,watch:{...watch,asOfKst:'2026-12-06'}}),message);
}
let aborted=false;
const partial=await readAiCompanyWatch({date,expectedUsDate,now,budgetMs:10,fetchImpl:(url,{signal})=>url.includes('openai')?Promise.resolve({ok:true,text:async()=>htmlO}):new Promise(r=>signal.addEventListener('abort',()=>{aborted=true;r({ok:false})}))});
assert.equal(partial.items.length,1);assert(aborted);
console.log('18 isolated checks: official URL + date, optional quote, rendering, budget and no blocking');
