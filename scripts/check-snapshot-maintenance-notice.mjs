import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync('src/web/features/settings/settings_fetch.js','utf8');
const start=source.indexOf('let _snapshotPreparationNotice');
const end=source.indexOf('async function quickFetchByDate',start);
assert.ok(start>=0&&end>start);
let now=1e12, mode=null, requests=0, scheduled=0, token=true, posts=0, expire;
const view={hidden:true,textContent:'',classList:{toggle(){}}};
const ctx=vm.createContext({Date:{now:()=>now},$el:()=>view,requestGsheetFormJson:()=>{posts++;return {status:'ok',writerGate:{mode}};},
  getGsheetAccessToken:()=>token,getGsheetConnectionGeneration:()=>1,isGsheetConnectionCurrent:()=>true,
  GSHEET_API_URL:'https://script.google.com/test',location:{href:'https://portfolio.example/app/',origin:'https://portfolio.example'},
  URL,AbortSignal,fetch:async (u,o)=>{
   requests++;assert.equal(u,'https://portfolio.example/app/snapshot-maintenance-window.json');
   assert.equal(o.credentials,'omit');assert(!o.headers);
   return {ok:true,json:()=>({version:1,kind:'snapshot-preparation',start:1e12-1,end:1e12+180000})};
  },document:{hidden:false},clearTimeout(){},setTimeout(fn){expire=fn;scheduled++;return scheduled}});
vm.runInContext(source.slice(start,end),ctx);
const read=()=>vm.runInContext('_readPortfolioMaintenanceStatus()',ctx);
assert.equal(await read(),false);assert.match(view.textContent,/준비 중/);assert.equal(requests,1);assert.equal(scheduled,1);
now+=31000;mode='DRAINING';assert.equal(await read(),true);assert.match(view.textContent,/멈췄습니다/);assert.equal(requests,1);
now+=31000;mode=null;assert.equal(await read(),true);assert.match(view.textContent,/확인하지 못했습니다/);
now+=31000;mode='OPEN';assert.equal(await read(),false);assert.match(view.textContent,/재개됐습니다/);
now+=100000;mode=null;assert.equal(await read(),false);assert.equal(view.hidden,true);
token=false;mode=null;now=1e12;
vm.runInContext('_snapshotPreparationNotice={checkedAt:0,until:0}',ctx);
const beforePosts=posts;
assert.equal(await read(),false);assert.match(view.textContent,/준비 중/);assert.equal(posts,beforePosts);
expire();assert.equal(view.hidden,true);
now+=31000;mode='OPEN';token=true;
assert.equal(await read(),false);assert.match(view.textContent,/준비 중/);
console.log('App preparation is not a lock; authenticated pause and resume take priority; expired notice clears.');
