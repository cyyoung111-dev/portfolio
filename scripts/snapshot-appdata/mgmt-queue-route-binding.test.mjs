import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const src=readFileSync(new URL('../../src/web/features/management/mgmt_editor.js',import.meta.url),'utf8');
function extract(name){
 const start=src.indexOf('function '+name+'('),end=src.indexOf('\n}',start);
 assert.ok(start>=0&&end>start,name);
 return src.slice(start,end+2);
}
function fixture(){
 let generation=1,ready=true,timerId=0;
 const timers=new Map(),calls=[],warnings=[];
 const ctx=vm.createContext({
  GSHEET_API_URL:'https://script.google.com/macros/s/fixture-A/exec',
  getGsheetConnectionGeneration:()=>generation,
  isGsheetConnectionCurrent:(url,g)=>url===ctx.GSHEET_API_URL&&g===generation,
  isGsheetPortfolioWriteReady:opts=>ready&&ctx.isGsheetConnectionCurrent(opts.targetUrl,opts.generation),
  setTimeout(fn){const id=++timerId;timers.set(id,fn);return id;},
  clearTimeout:id=>timers.delete(id),
  console:{warn(){}},showToast:(...args)=>warnings.push(args)
 });
 let after=null;
 for(const [fn,kind] of [['syncCodesToGsheet','codes'],['saveSettings','settings'],['syncHoldingsToGsheet','holdings'],['syncTradesToGsheet','trades']]){
  ctx[fn]=async(...args)=>{
   const c=kind==='settings'?args[1]:args[0];
   assert.equal(ctx.isGsheetConnectionCurrent(c.targetUrl,c.generation),true);
   assert.equal(Object.isFrozen(c),true);
   calls.push({kind,url:c.targetUrl,generation:c.generation});
   if(after)await after(kind);
   return true;
  };
 }
 vm.runInContext('let _mgmtGsheetSyncTimer=null;\n'+['_editorGsheetConnection','_isEditorGsheetConnectionCurrent','queueMgmtGsheetSync'].map(extract).join('\n'),ctx);
 const switchRoute=(url=ctx.GSHEET_API_URL)=>{ctx.GSHEET_API_URL=url;generation++;};
 return {calls,warnings,ctx,switchRoute,setReady:v=>{ready=v;},after:fn=>{after=fn;},queue:()=>ctx.queueMgmtGsheetSync(false),
  async flush(){const pending=[...timers.values()];timers.clear();for(const fn of pending)await fn();}};
}
test('unchanged ready connection preserves all four existing ordered saves and pins options',async()=>{
 const f=fixture();f.queue();f.queue();await f.flush();
 assert.deepEqual(f.calls.map(c=>c.kind),['codes','settings','holdings','trades']);
 assert.ok(f.calls.every(c=>c.generation===1));assert.equal(f.warnings.length,0);
});
test('URL change, credential-only generation change, and A-B-A change cancel a queued write',async()=>{
 for(const mode of ['url','credential','round-trip']){
  const f=fixture(),old=f.ctx.GSHEET_API_URL;f.queue();
  f.switchRoute(mode==='credential'?old:'https://script.google.com/macros/s/fixture-B/exec');
  if(mode==='round-trip')f.switchRoute(old);
  await f.flush();assert.deepEqual(f.calls,[]);
  f.queue();await f.flush();assert.equal(f.calls.length,4);
 }
});
test('route or readiness changes after an awaited stage prevent every later stage',async()=>{
 const kinds=['codes','settings','holdings','trades'];
 for(let i=0;i<kinds.length;i++){
  const f=fixture();f.after(kind=>{if(kind===kinds[i])f.switchRoute();});f.queue();await f.flush();
  assert.deepEqual(f.calls.map(c=>c.kind),kinds.slice(0,i+1));assert.equal(f.warnings.length,0);
 }
 const f=fixture();f.after(kind=>{if(kind==='codes')f.setReady(false);});f.queue();await f.flush();
 assert.deepEqual(f.calls.map(c=>c.kind),['codes']);
});
test('not restored at registration or execution does not send automatic saves',async()=>{
 const f=fixture();f.setReady(false);f.queue();f.setReady(true);await f.flush();assert.deepEqual(f.calls,[]);
 f.queue();f.setReady(false);await f.flush();assert.deepEqual(f.calls,[]);
});
