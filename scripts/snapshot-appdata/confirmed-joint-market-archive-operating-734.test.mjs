import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const read=name=>readFileSync(new URL('./'+name,import.meta.url),'utf8');
const hash=text=>createHash('sha256').update(text).digest('hex');
const canonical=v=>JSON.stringify(v),plain=v=>JSON.parse(JSON.stringify(v));
const overlay='confirmed-joint-market-archive-operating-734';
const market=read('confirmed-source-publication.gs.txt'),operating=read(overlay+'.gs.txt');
const manifest=JSON.parse(read(overlay+'.json'));
const decl=(text,name)=>[...text.matchAll(new RegExp('^function '+name+'\\([^\\n]*\\)\\s*\\{\\n[\\s\\S]*?^\\}','gm'))].map(m=>m[0]);

test('operating archive manifest pins exactly nine functions without introducing a new entry point',()=>{
 assert.equal(manifest.functions.length,9);
 assert.equal(new Set(manifest.functions.map(v=>v.name)).size,9);
 assert.equal(manifest.functions.filter(v=>v.originalSha256===null).length,2);
 const two=manifest.functions.filter(v=>v.candidateFile===overlay+'.gs.txt');
 assert.deepEqual(two.map(v=>v.name),['_readJointScheduledDomesticCoverage734_','_prepareJointScheduledLiveCandidate734_']);
 assert.equal([...operating.matchAll(/^function /gm)].length,2);
 for(const item of manifest.functions){
  const f=decl(read(item.candidateFile),item.name);
  assert.equal(f.length,1);assert.equal(hash(f[0]),item.candidateSha256);
  if(item.originalSha256!==null)assert.match(item.originalSha256,/^[a-f0-9]{64}$/);
 }
 const originalDispatcher=decl(read('confirmed-joint-recovery-operating-dec17.gs.txt'),'_prepareJointScheduledLiveCandidate734_')[0];
 const amendedDispatcher=decl(operating,'_prepareJointScheduledLiveCandidate734_')[0];
 assert.equal(hash(originalDispatcher),two[1].originalSha256);
 assert.equal(amendedDispatcher.replace(
  / \/\/ Backup permits[\s\S]*?const archive=direct[^\n]*;\n/,''
 ).replace('backup,io,direct,archive);','backup,io,direct);'),originalDispatcher);
 assert.ok(!amendedDispatcher.includes('_prepareJointYearEndCashCandidate734_'));
 assert.ok(market.includes('_prepareJointYearEndCashCandidate734_(env,cfg,captured.prior,date,backup,io,policy.body.draft)'));
});

function domesticFixture(){
 const date='2026-12-17',observed=Date.parse(date+'T19:25:00+09:00'),now=Date.parse('2026-12-20T07:10:00+09:00');
 const cfg={epoch:'fixture',projectId:'fictional-project'},source={sourceGeneration:9,manifestSha:hash('fixture source')},
  prior={inputs:{referenceData:{data:{registrationJournal734:[{rowKey:'000222'},{rowKey:'000333'}],codeRows:[
   ['005930',0,0,0,'KRW','KRX'],['000222',0,0,0,'KRW','KRX'],['000333',0,0,0,'KRW','KRX'],
   ['F00001',0,0,0,'KRW','KRX'],['000555',0,0,0,'USD','US']]}},
   ledger:{data:[[date,0,0,0,'000333']]}}};
 const codes=['000333','005930'],sessionSha=hash('market-session'),contract=hash('market-contract');
 const planRef={sha:hash('immutable old plan')},freshRef={sha:hash('new plan')},receiptRef={sha:hash('receipt')},replayRef={sha:hash('replay')},extractRef={sha:hash('one extract')};
 const spec={kind:'CLOSE',date,codes,sessionSha,nhContractSha:contract},jobSha=hash(canonical(spec));
 const plan={expiresAt:observed+90000,jobs:[{kind:'CLOSE',handler:'runDailyPortfolioClose1900',runDayStatus:'OPEN',runDate:date,targetDate:date,
  session:{market:'KRX',date,status:'OPEN',verified:true,evidenceSha:sessionSha},nhUnadjustedReviewed:true,nhContractSha:contract,calendarEvidenceSha:hash('calendar')}]};
 const rows=codes.map(code=>[date,code,0,500,0,'NH_CLOSE']);
 const extract={kind:'closingPrices',sourceDate:date,rows,rawSha:hash('raw'),rowsSha:hash(canonical(rows))};
 const record={planSha:planRef.sha,source,jobSha,job:spec,scope:'SOURCE_COLLECTION_ONLY',confirmed:false,sourceEvidenceVerified:false,outcome:'SOURCE_ONLY',observedAt:observed};
 let scheduledPolicyReads=0;
 const env={hash,now:()=>now,projectId:()=>cfg.projectId,get:k=>k.endsWith('market_source_plan_ref')?JSON.stringify(freshRef):
  k.endsWith('market_source_'+jobSha)?JSON.stringify(receiptRef):k.endsWith('market_replay_'+jobSha)?JSON.stringify(replayRef):null};
 const archive={date,planRef,expectedSource:source,expiresAt:now+30000};
 const context=vm.createContext({_confirmedInputCanonical_:canonical,testManifest:()=>({source}),
  testPlan:(_e,_cfg,_s,a)=>({planSha:(a?.planRef??freshRef).sha,stillCurrent:()=>true,
   read:(ref,kind)=>kind==='market-source-plan'?plan:kind==='market-source-result'?record:{jobSha,receiptSha:receiptRef.sha,source},
   readPilotBinding:()=>({extract,planSha:planRef.sha,jobSha,sourceReceiptSha:receiptRef.sha,runDate:date,handler:'runDailyPortfolioClose1900'})}),
  testExactExtracts:()=>[{sourceDate:date,kind:'closingPrices',ref:extractRef}],
  testActivePolicy:()=>{scheduledPolicyReads++;return null;}});
 vm.runInContext(market+'\n'+operating+
  '\n_confirmedInputManifest_=testManifest;_makeVerifiedScheduledMarketExtractReader734_=testPlan;'+
  '_ownerIssueMarketDateExtracts734_=testExactExtracts;_readDec18UnattendedPolicy734_=testActivePolicy;',context);
 return {context,env,cfg,prior,date,archive,extract,record,plan,observed,scheduledPolicyReads:()=>scheduledPolicyReads};
}

test('operating domestic reader keeps held-code and row checks while reading the permit-pinned original plan',()=>{
 const f=domesticFixture();
 const read=(approval=f.archive)=>plain(f.context._readJointScheduledDomesticCoverage734_(f.env,f.cfg,f.prior,f.date,true,approval));
 const result=read();
 assert.equal(result.outcome,'HELD');assert.equal(result.publicationAuthorized,false);
 assert.deepEqual(result.missing,[{kind:'F00001',reason:'NO_EXACT_REVIEWED_JOB'},{kind:'F00002',reason:'NO_EXACT_REVIEWED_JOB'}]);
 assert.deepEqual(result.refs[0].rows.map(r=>r[1]),['000333','005930']);
 assert.deepEqual(Object.keys(result.refs[0]).sort(),['kind','ref','receiptRef','replayRef','planRef','jobSha','rowsSha','runDate','rows','unchanged'].sort());
 assert.equal(f.scheduledPolicyReads(),0);
 assert.throws(()=>read(null),/PLAN_AUTHORITY/);assert.equal(f.scheduledPolicyReads(),1);
 assert.throws(()=>read({...f.archive,expiresAt:f.env.now()}),/ARCHIVE_APPROVAL/);
 f.extract.rows.pop();assert.throws(()=>read(),/CLOSE_COVERAGE/);
 f.extract.rows.push([f.date,'005930']);f.record.observedAt=f.plan.expiresAt;
 assert.throws(()=>read(),/RECEIPT/);
});

test('operating candidate threads historical access only from distinct backup or manual publication lanes',()=>{
 const held={outcome:'HELD',publicationAuthorized:false},seen=[];
 const source={sourceGeneration:9,manifestSha:hash('archived source')},now=20;
 const context=vm.createContext({_confirmedInputCanonical_:canonical,
  stubManifest:()=>({source}),stubRebind:(...args)=>{seen.push([args[8],args[9]]);return null;}, stubFinance:()=>null,
  stubPlain:()=>held});
 vm.runInContext(market+'\n'+operating+'\n_jointRebindReadPorts734_=stubRebind;'+
  '_confirmedInputManifest_=stubManifest;_makeConfirmedFinancialCalculator_=stubFinance;_prepareJointScheduledCashCandidate734_=stubPlain;',context);
 const authority={io:{lock:f=>f(),readCommittedInputs:()=>({}),readState:()=>({rows:[]})}};
 const run=(p,date='2026-12-17')=>context._prepareJointScheduledLiveCandidate734_({now:()=>now}, {epoch:'fixture'},authority,{},date,{},null,p);
 const permit={scope:'OWNER_EXACT_DEC17_BACKUP_RECOVERY_734',date:'2026-12-17'};
 assert.deepEqual(plain(run(null)),held);
 assert.equal(run({exactDec17ArchiveReplay:true}).outcome,'HELD');
 assert.equal(run({exactDec17ArchiveReplay:true,exactDec17BackupRecovery:true,body:permit}).outcome,'HELD');
 const archive={date:'2026-12-17',expectedSource:source,planRef:{sha:hash('archived plan')},expiresAt:now+10};
 const policy={exactDec17ArchiveReplay:true,dec17PublicationArchiveRead:archive};
 assert.equal(run(policy).outcome,'HELD');
 for(const p of [{...policy,exactDec17ArchiveReplay:false},{...policy,exactDec17BackupRecovery:true},
  {...policy,dec17PublicationArchiveRead:{...archive,expiresAt:now}},
  {...policy,dec17PublicationArchiveRead:{...archive,expectedSource:{...source,sourceGeneration:8}}}])
  assert.throws(()=>run(p),/MANUAL_PUBLICATION_ARCHIVE_READ/);
 assert.throws(()=>run(policy,'2026-12-18'),/MANUAL_PUBLICATION_ARCHIVE_READ/);
 assert.deepEqual(seen,[[false,null],[true,null],[true,permit],[true,archive]]);
});

test('integrated Dec17 selective patch pins only the eight changed operational functions',()=>{
 const plan=JSON.parse(read('confirmed-dec17-publication-integrated-selective-734.json'));
 assert.equal(plan.installed,false);
 assert.equal(plan.liveSourceMustMatch,true);
 assert.equal(plan.readbackCannotRepublish,true);
 assert.equal(plan.functions.length,8);
 assert.equal(new Set(plan.functions.map(x=>x.name)).size,8);
 assert.deepEqual(plan.functions.filter(x=>x.expectedPreviousCandidateSha256===null).map(x=>x.name),
  ['_qualifyDec17PublicationArchiveRead734_','_dec17PublicationArchivedPlanMatches734_','_matchDec17PublicationJournal734_']);
 for(const x of plan.functions){
  const functions=decl(read(x.candidateFile),x.name);
  assert.equal(functions.length,1);
  assert.equal(hash(functions[0]),x.candidateSha256);
  if(x.expectedPreviousCandidateSha256!==null)assert.match(x.expectedPreviousCandidateSha256,/^[0-9a-f]{64}$/);
 }
});
