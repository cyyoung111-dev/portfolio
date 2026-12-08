import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {test} from 'node:test';
const target='2026-02-02,2026-02-03,2026-02-04,2026-02-05,2026-02-06,2026-02-09,2026-02-10,2026-02-11,2026-02-12,2026-02-13,2026-02-19,2026-02-20,2026-02-23,2026-02-24,2026-02-25,2026-02-26,2026-02-27,2026-04-10';
const source=readFileSync(new URL('./owner-kodex-cached-token.review.gs.txt',import.meta.url),'utf8');
const expectedDigest=source.match(/hex\(digest\(dates\.join\(','\)\)\)!=='([a-f0-9]{64})'/)?.[1];
assert.ok(expectedDigest,'bound incident scope');
function fixture(f={}){
 const args=[],hash=s=>createHash('sha256').update(s).digest(),scope=hash(JSON.stringify(['NH_PLUG','api.nhplug.com:8443','KEY','SECRET'])).toString('base64url');
 const p={ISSUE734_KODEX_OWNER_EMAIL:'owner@example.test',ISSUE734_KODEX_SCRIPT_ID:'PRIVATE_FIXTURE',
 MARKET_DATA_PROVIDER:'NH',NHPLUG_APP_KEY:'KEY',NHPLUG_APP_SECRET:'SECRET',
 NHPLUG_AUTH_RECORD_V1:JSON.stringify({scope:f.unscoped?'wrong':scope,token:'VALID_FIXTURE',expiresAt:Date.now()+(f.expire?20:300000)})};
 const b={Output_0:{iem_cd:'102970'},Output_1:target.split(',').map((x,i)=>({bsop_date:x.replaceAll('-',''),stck_prpr:x==='2026-02-23'?'29310':String(20000+i)}))};
 if(f.duplicate)b.Output_1.push(b.Output_1.splice(2,1)[0],b.Output_1[0]);
 const c=vm.createContext({PropertiesService:{getScriptProperties:()=>({getProperty:k=>p[k]})},Session:{getEffectiveUser:()=>({getEmail:()=>p.ISSUE734_KODEX_OWNER_EMAIL}),getActiveUser:()=>({getEmail:()=>f.wrongOwner?'other@example.test':p.ISSUE734_KODEX_OWNER_EMAIL})},
 ScriptApp:{getScriptId:()=>f.wrongScript?'NOT_BOUND':p.ISSUE734_KODEX_SCRIPT_ID},Utilities:{DigestAlgorithm:{SHA_256:'SHA_256'},Charset:{UTF_8:'UTF_8'},computeDigest:(_,s)=>Array.from(s===target?Buffer.from(expectedDigest,'hex'):hash(s)),base64EncodeWebSafe:a=>Buffer.from(a).toString('base64url')},UrlFetchApp:{fetch:(url,o)=>{args.push([url,o]);return {getResponseCode:()=>f.http||200,getContentText:()=>JSON.stringify(b)};}}});
 new vm.Script(source).runInContext(c);return {args,run:(d=target)=>c.issue734ReadKodexExistingTokenOnce(d)};
}
test('one existing-token quote only, normal basis not inferred',()=>{const f=fixture();const r=f.run();assert.equal(f.args.length,1);
 assert.equal(f.args[0][0],'https://api.nhplug.com:8443/krstock/quote/v1/period');
 assert.equal(r.observed.length,18);assert.equal(r.existingKrxReference,'MATCH');assert.equal(r.financialWrites,0);
 assert.equal(r.authorizedForSnapshotWrite,false);assert(!JSON.stringify(r).includes('VALID_FIXTURE'));});
test('wrong owner/project, invalid existing token or unexpected dates produce zero calls',()=>{
 for(const [key,err] of Object.entries({wrongOwner:/OWNER_SCOPE/,wrongScript:/OWNER_SCOPE/,unscoped:/EXISTING_TOKEN/,expire:/EXISTING_TOKEN/})){
   const f=fixture({[key]:true});assert.throws(f.run,err);assert.equal(f.args.length,0);
 }
 const f=fixture();assert.throws(()=>f.run(target.replace('2026-02-02','2026-02-04')),/DATES/);assert.equal(f.args.length,0);
});
test('401 and ambiguous candles do not reissue or retry',()=>{for(const f of [fixture({http:401}),fixture({duplicate:true})]){assert.throws(f.run,/READ_REJECTED|DUPLICATE_OR_IDENTITY/);assert.equal(f.args.length,1);}});
