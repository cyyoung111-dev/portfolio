import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';
import {composePortfolioMaintenanceStatus,planMaintenanceStatusCutover,verifyMaintenanceStatusCutover} from './compose-portfolio-maintenance-status-review.mjs';
import {fingerprintCanonicalManifest} from './gas-manifest-settings-review.mjs';

const web=readFileSync(new URL('../src/web/features/settings/settings_fetch.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../src/web/index.html',import.meta.url),'utf8');
const sw=readFileSync(new URL('../src/web/sw.js',import.meta.url),'utf8');
const start=web.indexOf('let _snapshotPreparationNotice');
const end=web.indexOf('async function quickFetchByDate');
assert.ok(start>0&&end>start);
assert.match(html,/class="action-update-card"[\s\S]*?id="portfolio-maintenance-status"[^>]*role="status"/);
assert.match(web,/if \(await _readPortfolioMaintenanceStatus\(\)\) \{[\s\S]*?return false;/);
const settingsVersion=html.match(/settings_fetch\.js\?v=(\d{8}-\d+)/)?.[1];
assert.ok(settingsVersion&&sw.includes('settings_fetch.js?v='+settingsVersion)&&sw.includes('portfolio-cache-'+settingsVersion),
 'settings script revision must match the service-worker precache and cache namespace');
const raw=prepareCloseQueueRelease().candidate;
const review=composePortfolioMaintenanceStatus(raw);
const values=new Map([['access_token','secret-fixture']]);
const p={getProperty:k=>values.get(k)??null,getProperties:()=>Object.fromEntries(values),setProperty(){throw Error('UNEXPECTED_WRITE')}};
const lock={hasLock:()=>false,waitLock(){},releaseLock(){}};
const send=(body,type='application/x-www-form-urlencoded')=>server.doPost({postData:{contents:body,type}});
const server=vm.createContext({PropertiesService:{getScriptProperties:()=>p},LockService:{getScriptLock:()=>lock},
  ContentService:{MimeType:{JSON:'JSON'},createTextOutput:t=>({setMimeType:()=>JSON.parse(t)})}});
vm.runInContext(review.source,server);
const releaseId=vm.runInContext('ISSUE507_GATE_RELEASE_ID',server);
const state=mode=>values.set('issue507_writer_gate_v1',JSON.stringify({mode,releaseId,active:{},completed:[],finished:0,barrierAt:0}));
state('DRAINING');
assert.equal(send('action=getWriterGateStatus&accessToken=secret-fixture').writerGate.mode,'DRAINING');
assert.equal(send('accessToken=bad&action=getWriterGateStatus').status,'error');
for(const body of ['action=saveSettings&accessToken=secret-fixture',
  'action=getWriterGateStatus&accessToken=secret-fixture&action=saveSettings',
  'action=getWriterGateStatus&accessToken=%ZZ',
  'action=getWriterGateStatus&accessToken=secret-fixture&data=1']){
 assert.throws(()=>send(body),{message:'GATE_MAINTENANCE'});
}
assert.throws(()=>send('action=getWriterGateStatus&accessToken=secret-fixture','text/plain'),{message:'GATE_MAINTENANCE'});
values.delete('access_token');
assert.throws(()=>send('action=getWriterGateStatus&accessToken=secret-fixture'),{message:'GATE_MAINTENANCE'});
values.set('access_token','secret-fixture');
state('OPEN');
assert.equal(send('action=getWriterGateStatus&accessToken=secret-fixture').writerGate.mode,'OPEN');
let now=0, generation=0, calls=0, response, timer=null;
const view={textContent:'',hidden:true,classList:{toggle(){}}};
const ctx=vm.createContext({GSHEET_API_URL:'fixture',Date:{now:()=>now},document:{hidden:false},
  URL,AbortSignal,location:{href:'https://fixture.example/app/',origin:'https://fixture.example'},
  fetch:async () => ({ok:true,json:async () => ({version:1,kind:'none'})}),
  getGsheetConnectionGeneration:()=>generation,isGsheetConnectionCurrent:(u,g)=>u==='fixture'&&g===generation,
  $el:id=>id==='portfolio-maintenance-status'?view:null,
  setTimeout:(fn,ms)=>(timer={fn,ms},1),clearTimeout(){timer=null;},
  getGsheetAccessToken:()=> 'secret-fixture',
  requestGsheetFormJson:(action,params,opts)=>{assert.equal(action,'getWriterGateStatus');assert.equal(opts.retry,0);calls++;return response;}});
vm.runInContext(web.slice(start,end),ctx);
const read=()=>ctx._readPortfolioMaintenanceStatus();const later=()=>{now+=31000;};
response={status:'ok',writerGate:{mode:'OPEN'}};assert.equal(await read(),false);assert.equal(view.hidden,true);
assert.equal(await read(),false);assert.equal(calls,1);
assert.equal(timer.ms,61000);
now+=timer.ms;response={status:'ok',writerGate:{mode:'DRAINING'}};timer.fn();
assert.equal(await read(),true);assert.match(view.textContent,/점검 중/);assert.equal(timer.ms,31000);
later(); response=null;assert.equal(await read(),true);assert.match(view.textContent,/확인하지 못했습니다/);
later(); response={status:'ok',writerGate:{mode:'OPEN'}};assert.equal(await read(),false);assert.match(view.textContent,/재개됐습니다/);
assert.equal(timer.ms,61000);now+=timer.ms;timer.fn();
assert.equal(await read(),false);assert.equal(view.hidden,true);
generation++; response={status:'error'};assert.equal(await read(),false);assert.equal(view.hidden,true);assert.equal(timer,null);
later(); let resolve;response=new Promise(r=>{resolve=r;});const delayed=read();await Promise.resolve();generation++;
resolve({status:'ok',writerGate:{mode:'DRAINING'}});assert.equal(await delayed,true);assert.equal(view.hidden,true);
const pubManifest=JSON.stringify({timeZone:'Asia/Seoul',runtimeVersion:'V8'});
const editorManifest=JSON.stringify({timeZone:'Asia/Seoul',runtimeVersion:'V8',dependencies:{
  enabledAdvancedServices:[{userSymbol:'Sheets',version:'v4',serviceId:'sheets'}]}});
const pins={published:fingerprintCanonicalManifest(pubManifest),editor:fingerprintCanonicalManifest(editorManifest)};
const make=(manifest,source=raw)=>[{name:'appsscript',type:'JSON',source:manifest},{name:'Code',type:'SERVER_JS',source}];
const original={published:make(pubManifest),editor:make(editorManifest),previousVersion:376,pins};
const plan=planMaintenanceStatusCutover(original);
assert.equal(plan.deployAuthorized,false);
assert.equal(plan.stage[0].source,pubManifest);
assert.equal(plan.restore[0].source,editorManifest);
assert.throws(()=>planMaintenanceStatusCutover({...original,editor:make(editorManifest,raw+' ')}),/editor code differs/);
assert.throws(()=>planMaintenanceStatusCutover({...original,published:make(editorManifest)}),/published manifest changed/);
const receipt={newVersion:377,captured:plan.stage,editorAfter:plan.restore,publishedVersion:376};
assert.equal(verifyMaintenanceStatusCutover(plan,receipt),true);
assert.equal(verifyMaintenanceStatusCutover(plan,{...receipt,captured:make(editorManifest,review.source)}),false);
assert.equal(verifyMaintenanceStatusCutover(plan,{...receipt,editorAfter:make(pubManifest)}),false);
assert.equal(verifyMaintenanceStatusCutover(plan,{...receipt,publishedVersion:377}),false);
console.log('Portfolio update-card maintenance notice: private status, routing and UI regression passed; no deployment or writes.');
