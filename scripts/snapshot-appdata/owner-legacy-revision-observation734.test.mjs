import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const ctx=vm.createContext({});
vm.runInContext(readFileSync(new URL('./owner-legacy-revision-observation734.gs.txt',import.meta.url),'utf8'),ctx);
function suite(read,matches,eq,throws){
 const N=1797089890010,id='fixture_old_finance_123456789',time=new Date(N-120000).toISOString();
 const rows=[{id:'55124',modifiedTime:new Date(N-240000).toISOString()},{id:'55135',modifiedTime:new Date(N-200000).toISOString()}];
 function f(opt={}){
  let reads=0,meta=0,requests=[];
  const env={sourceId:id,now:()=>N,hash:()=> 'a'.repeat(64),get(path){
   requests.push(path);
   if(path.includes('/revisions?')){
    reads++;
    if(opt.badPage)return {revisions:rows,nextPageToken:123};
    if(opt.duplicate)return {revisions:[...rows,rows[0]]};
    if(opt.order)return {revisions:[{...rows[0],modifiedTime:rows[1].modifiedTime},{...rows[1],modifiedTime:rows[0].modifiedTime}]};
    if(opt.short)return {revisions:rows.slice(0,1)};
    if(opt.page)return reads===1?{revisions:[rows[0]],nextPageToken:'next+page'}:{revisions:[rows[1]]};
    return {revisions:[...rows].reverse()};
   }
   meta++;
   return {id:opt.wrongId?'other':id,ownedByMe:!opt.unowned,trashed:false,mimeType:'application/vnd.google-apps.spreadsheet',version:meta===2&&opt.drift?'12493':'12492',modifiedTime:new Date(N-60000).toISOString(),contentRestrictions:[{readOnly:!opt.unlocked,restrictionTime:meta===2&&opt.relock?new Date(N-100000).toISOString():time}]};
  }};
  return {env,stats:()=>({reads,meta,requests})};
 }
 let n=0;function check(a,b,label){eq(a,b,label);n++;}
 let v=f(),r=read(v.env);check(r.currentRevision,'55135','current');check(r.previousRevision,'55124','previous');check(r.lockObservation.metadata.version,'12492','version');check(v.stats().meta,2,'two metadata reads');check(v.stats().reads,1,'one revision page');check(matches(r,r),true,'baseline match');
 for(const key of ['fileSha','lockSince','currentRevision','previousRevision','currentModifiedTime','previousModifiedTime'])check(matches({...r,[key]:'different'},r),false,'baseline '+key);
 v=f({page:true});r=read(v.env);check(r.revisionCount,2,'pagination');check(v.stats().requests.some(s=>s.includes('pageToken=next%2Bpage')),true,'encoded token');
 for(const [opt,p] of [[{wrongId:true},/METADATA/],[{unowned:true},/METADATA/],[{unlocked:true},/LOCK/],[{drift:true},/OBSERVATION_DRIFT/],[{relock:true},/OBSERVATION_DRIFT/],[{duplicate:true},/REVISION_IDENTITY/],[{order:true},/REVISION_ORDER/],[{short:true},/REVISION_PAIR/],[{badPage:true},/PAGE_TOKEN/]]){throws(()=>read(f(opt).env),p);n++;}
 return n;
}
test('read-only revision observer and baseline comparison',()=>assert.equal(suite(ctx._ownerReadLegacyContentRevision734_,ctx._ownerRevisionMatchesBaseline734_,(a,b,l)=>assert.equal(a,b,l),(fn,p)=>assert.throws(fn,p)),23));

function additional(read,check,throws){
 const N=1797095410000,id='fixture_old_finance_123456789',lock=new Date(N-3600000).toISOString(),modified=new Date(N-120000).toISOString();
 const rows=[{id:'55124',modifiedTime:new Date(N-900000).toISOString()},{id:'55135',modifiedTime:new Date(N-800000).toISOString()}];
 const make=(pages,opt={})=>{let i=0,m=0;const paths=[];return {paths,env:{sourceId:id,now:()=>N,hash:()=> 'a'.repeat(64),get(path){paths.push(path);if(path.includes('/revisions?'))return pages[i++];m++;return {id,ownedByMe:true,trashed:false,mimeType:'application/vnd.google-apps.spreadsheet',version:'12502',modifiedTime:opt.noModified?undefined:opt.drift&&m===2?new Date(N-110000).toISOString():modified,contentRestrictions:[{readOnly:true,restrictionTime:lock}]};}}};};
 let n=0;const eq=(a,b)=>{check(a,b);n++};
 const f=make([{revisions:[],nextPageToken:'first'},{revisions:[rows[0]],nextPageToken:'second'},{revisions:[rows[1]]}]);
 const r=read(f.env);eq(r.currentRevision,'55135');eq(r.previousRevision,'55124');eq(r.lockObservation.metadata.modifiedTime,modified);eq(f.paths.length,5);
 const bad=[
  [make([{revisions:rows}],{drift:true}),/OBSERVATION_DRIFT/],
  [make([{revisions:rows}],{noModified:true}),/METADATA_MODIFIED_TIME/],
  [make([null]),/REVISIONS_RESPONSE/],
  [make([{}]),/REVISIONS_LIST/],
  [make([{revisions:[{...rows[0],id:55124},rows[1]]}]),/REVISION_IDENTITY_ID/],
  [make([{revisions:[{...rows[0],modifiedTime:'bad'},rows[1]]}]),/REVISION_IDENTITY_TIME/],
  [make([{revisions:[rows[0]],nextPageToken:'a'},{revisions:[rows[1]],nextPageToken:'b'},{revisions:[],nextPageToken:'a'}]),/PAGE_TOKEN_CYCLE/]
 ];
 for(const [f,p] of bad){throws(()=>read(f.env),p);n++;}
 return n;
}
test('revision response diagnostics, full pagination and file modified-time drift',()=>assert.equal(additional(ctx._ownerReadLegacyContentRevision734_,(a,b)=>assert.equal(a,b),(fn,p)=>assert.throws(fn,p)),11));
