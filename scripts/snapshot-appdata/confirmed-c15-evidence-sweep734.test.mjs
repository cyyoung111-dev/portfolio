import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';
const hash=s=>createHash('sha256').update(s).digest('hex'),date='2026-12-29',prev='2026-12-28',now=Date.parse('2026-12-30T21:29:00+09:00'),cfg={epoch:'fixture',projectId:'fixture'};
const read=n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8');
function fixture(scenario='valid'){
 const g=vm.createContext({});for(const n of ['confirmed-input-manifest','confirmed-c15-evidence-sweep734'])vm.runInContext(read(n),g);
 const c=g._confirmedInputCanonical_,h=x=>hash(c(x)),source={sourceGeneration:16,manifestSha:hash('current')},oldSource={sourceGeneration:15,manifestSha:hash('old')};
 const prior={inputs:{fx:{origin:'KMB_MAR_2026',marketDates:{FX:prev},data:[[prev,'USD',1400,'KMB','MAR_2026']]}}};
 const rate=[date,'USD',1410,'KMB','MAR_2026'],rawBytes=Buffer.from('fixture RAW'),rawRef={id:'fx',name:'portfolio-owner-fixture-kmb-fx-source-'+hash('record')+'.json',sha:hash('record')},policyRef={sha:hash('policy')},dateProofRef={sha:hash('date')};
 const pin={date,observedSource:oldSource,rawRef,policyRef,dateProofRef},raw={target:date,scope:'KMB_MAR_SOURCE_ONLY',provider:'KMB_MAR_2026',sourceMode:'KMB_DATED_HTML_MAR_2026',expectedSource:oldSource,observedAt:new Date(Date.parse(date+'T20:00:00+09:00')).toISOString(),rawSha:hash(rawBytes),calendarEvidenceSha:dateProofRef.sha,base64:'fixture',closed:[],first:prev,responseBytes:rawBytes.length};
 const predecessor={date:prev,nextSource:source,expectedSource:oldSource,publicationSha:hash('pub'),rowsSha:hash('saved')},context={previous:predecessor,predecessorReviewSha:hash('review'),stable:()=>scenario!=='head-drift'};
 const root='confirmed_install_fixture_',key=root+'joint_auto_kmb_'+date,backup=root+'backup_standalone_'+rawRef.sha,props=new Map([[key,c(pin)],[backup,c(rawRef)]]);
 let proofReads=0,rawReads=0,plannerCalls=0,providerCalls=0,writerCalls=0;
 const env={hash,now:()=>now,get:k=>props.get(k)??null,readAppData:()=>{throw Error('unrelated read')}};
 const io={openPreviousClose:()=>scenario==='no-predecessor'?null:context};
 const policy={rolling:true,body:{expiresAt:now+60000,draft:{targets:[{date}]}}};
 const codec={decodeRaw:()=>rawBytes,hashBytes:hash};
 if(scenario==='wrong-source'){pin.observedSource={...oldSource,sourceGeneration:14};props.set(key,c(pin))}
 if(scenario==='bad-raw-sha')raw.rawSha=hash('wrong');
 if(scenario==='wrong-date')raw.target='2026-12-30';
 if(scenario==='wrong-policy')raw.calendarEvidenceSha=hash('wrong');
 if(scenario==='missing-archive')props.delete(backup);
 if(scenario==='expired')policy.body.expiresAt=now;
 if(scenario==='wrong-current')predecessor.nextSource={...source,manifestSha:hash('wrong')};
 if(scenario==='origin-transition')prior.inputs.fx.origin='ARCHIVE_EXACT_734';
 if(scenario==='existing-date')prior.inputs.fx.data.push(rate);
 if(scenario==='no-target')policy.body.draft.targets=[];
 Object.assign(g,{_confirmedInputManifest_:()=>({source}),_readJointCashRecord734_:()=>{rawReads++;return raw},
 _decodeKmbDatedEnvelope734_:()=>[['header'],[prev,'1400'],[date,'1410']],
 _planKmbMarCatchup734_:()=>{plannerCalls++;return scenario==='overlap-conflict'?{status:'FX_BASELINE_CONFLICT'}:scenario==='batch'?{status:'APPEND_BATCH_CANDIDATE_ONLY',candidates:[rate]}:{status:'APPEND_CANDIDATE_ONLY',candidate:rate}},
 _verifyJointRetainedKmb734_:(_env,_cfg,proof,input,reader)=>{proofReads++;assert.equal(c(input.data),c(prior.inputs.fx.data));assert.equal(c(proof.historicalSource),c(oldSource));assert.equal(reader(rawRef,'kmb-fx-source'),raw);if(scenario==='pin-drift')props.set(key,'null');return scenario!=='policy-invalid'},
 _verifyJointMorningKmb734_:()=>{proofReads++;return true}});
 if(scenario==='morning'){pin.morningObservationRef={sha:hash('morning')};delete pin.dateProofRef;props.set(key,c(pin))}
 return {g,c,env,prior,policy,io,codec,source,oldSource,rawRef,rate,counts:()=>({proofReads,rawReads,plannerCalls,providerCalls,writerCalls})};
}
test('exact 15 -> 16 previous FX receipt: one stored-object read, one historical review, no provider/writer',()=>{
 const f=fixture(),v=f.g._readC15RetainedPredecessorFx734_(f.env,cfg,f.prior,date,f.policy,f.io,f.codec);
 assert.equal(v.status,'CHANGED_VERIFIED');assert.equal(f.c(v.data.at(-1)),f.c(f.rate));assert.equal(v.sourceRebinding.mode,'EXACT_VERIFIED_PREDECESSOR_FX_REPLAY_734');assert.equal(f.c(v.sourceRebinding.oldSource),f.c(f.oldSource));assert.equal(f.c(v.sourceRebinding.currentSource),f.c(f.source));assert.equal(v.proof.retainedFxRef.sha,f.rawRef.sha);assert.deepEqual(f.counts(),{proofReads:1,rawReads:1,plannerCalls:1,providerCalls:0,writerCalls:0});assert.equal(f.prior.inputs.fx.data.length,1);
});
for(const scenario of ['no-predecessor','head-drift','wrong-source','bad-raw-sha','wrong-date','wrong-policy','missing-archive','expired','wrong-current','origin-transition','existing-date','no-target','overlap-conflict','batch','pin-drift','policy-invalid'])test('fail closed: '+scenario,()=>{
 const f=fixture(scenario);assert.equal(f.g._readC15RetainedPredecessorFx734_(f.env,cfg,f.prior,date,f.policy,f.io,f.codec),null);assert.equal(f.counts().writerCalls,0);
});
test('separate morning immutable approval is preserved',()=>{const f=fixture('morning');const v=f.g._readC15RetainedPredecessorFx734_(f.env,cfg,f.prior,date,f.policy,f.io,f.codec);assert.ok(v.proof.morningObservationRef);assert.equal(f.counts().proofReads,1);});
test('only immutable verified exact identity memoized; mutable pointer reads remain live; bad reads never cached',()=>{
 const f=fixture(),text='immutable',sha=hash(text),sameRef={id:'one',name:'portfolio-owner-fixture-evidence-'+sha+'.json',sha},bad={...sameRef,id:'bad'},invalid={...sameRef,name:'mutable'},n={read:0,get:0},env={hash,get:k=>++n.get,readAppData:r=>{n.read++;return {name:r.name,text:r.id==='bad'?'modified':text}}};
 const local=f.g._c15JointImmutableReadEnv734_(env,cfg);
 assert.equal(local.readAppData(sameRef).text,text);assert.equal(local.readAppData({...sameRef}).text,text);assert.equal(n.read,1);
 local.readAppData(bad);local.readAppData(bad);local.readAppData(invalid);local.readAppData(invalid);assert.equal(n.read,5);assert.equal(local.get('x'),1);assert.equal(local.get('x'),2);
 const later=f.g._c15JointImmutableReadEnv734_(env,cfg);later.readAppData(sameRef);assert.equal(n.read,6);
});
test('rolling candidate validates domestic and FX/closeout even if domestic held; legacy fast-skip stays',()=>{
 const f=fixture(),g=f.g,base=f.prior,source=f.source,seen=[];
 const dates=[prev],prior={...base,inputs:base.inputs},io={inspect:()=>({source,pending:false,singleWriter:true,controlSha:hash('control'),snapshotDates:dates,priorAttempt:'NOT_STARTED'}),calculate:()=>{throw Error('must not calculate')},verifyCloseoutContinuity:()=>null,openPreviousClose:()=>null};
 const env={...f.env,hourlyRolling734:true,jointMark734:(p,s)=>seen.push([p,s])};
 const dom=()=>({source,date,missing:[{kind:'closingPrices',reason:'RAW_REPLAY_REQUIRED'}]}),art=()=>({source,date,missing:[{kind:'fx',reason:'SOURCE_REPLAY_REQUIRED'}]});
 const result=g._prepareJointScheduledCashCandidate734_(env,cfg,prior,date,{},io,dom,art);assert.deepEqual(JSON.parse(JSON.stringify(result.missing)),[{kind:'closingPrices',reason:'RAW_REPLAY_REQUIRED'},{kind:'fx',reason:'SOURCE_REPLAY_REQUIRED'}]);assert.equal(result.publicationAuthorized,false);assert.ok(seen.some(x=>x[0]==='JOINT_FX_CLOSEOUT'&&x[1]==='RETURNED'));
 const legacy={...io};delete legacy.openPreviousClose;const held=g._prepareJointScheduledCashCandidate734_(env,cfg,prior,date,{},legacy,dom,()=>{throw Error('legacy must skip')});assert.equal(held.fxCloseoutSkipped,true);
});
test('year-end wrapper promotes only the exact verified old FX result and preserves current closeout',()=>{
 const f=fixture(),g=f.g,closeout={source:f.source,archiveRef:{sha:hash('archive')},date},current={ledger:{status:'UNCHANGED_VERIFIED'},fundUnits:{status:'UNCHANGED_VERIFIED'},referenceData:{status:'UNCHANGED_VERIFIED'}};
 let candidate=0,predecessor=0,backup=0;
 Object.assign(g,{_planJointRollingContinuity734_:()=>({outcome:'JOINT_YEAR_END_AWAITING_OFFICIAL_EVIDENCE',window:'fixture'}),
 _readJointScheduledArtifacts734_:()=>({date,source:f.source,missing:[{kind:'fx',reason:'SOURCE_REPLAY_REQUIRED'}],continuity:closeout,components:current}),
 _prepareJointScheduledCashCandidate734_:(_e,_c,_p,_d,_b,io,_dom,readArtifacts)=>{candidate++;const a=readArtifacts(f.env,cfg,f.prior,date,{},f.codec);assert.equal(a.outcome,'RETAINED_EVIDENCE_READY');assert.equal(a.missing.length,0);assert.equal(a.continuity,closeout);assert.equal(a.components.fx.sourceRebinding.mode,'EXACT_VERIFIED_PREDECESSOR_FX_REPLAY_734');assert.equal(a.components.ledger,current.ledger);return {outcome:'JOINT_SCHEDULED_CANDIDATE_NOT_APPROVED'};}});
 const oldOpen=f.io.openPreviousClose;f.io.openPreviousClose=()=>{predecessor++;return oldOpen()};f.io.openRollingBridge=()=>{backup++;return null};
 const v=g._prepareJointYearEndCashCandidate734_(f.env,cfg,f.prior,date,{},f.io,{scope:'JOINT_ROLLING_CONTINUITY_DRAFT_734'},f.policy);
 assert.equal(v.outcome,'JOINT_YEAR_END_SIX_INPUT_CANDIDATE_NOT_APPROVED');assert.equal(v.publicationAuthorized,false);assert.equal(candidate,1);assert.equal(predecessor,1);assert.equal(backup,0);
});
test('mixed install exactly matches prior 21-declaration runtime and seven-function change manifest',()=>{
 const manifest=JSON.parse(readFileSync(new URL('./confirmed-c15-evidence-sweep734.json',import.meta.url),'utf8')),base=vm.createContext({}),next=vm.createContext({});
 const modules=['confirmed-input-manifest','confirmed-input-authority','confirmed-source-publication','confirmed-portable-backup','confirmed-c-process734-c15','confirmed-operating-entry','confirmed-c-process734-c15-owner','confirmed-c15-dependency734','confirmed-c15-market-valuation734','confirmed-c15-predecessor-receipt734'];
 for(const f of modules)for(const ctx of [base,next])vm.runInContext(read(f),ctx);
 vm.runInContext(read('confirmed-c15-evidence-sweep734'),next);
 for(const d of manifest.declarations){assert.equal(base[d.name]?hash(String(base[d.name])):null,d.before);assert.equal(hash(String(next[d.name])),d.after);vm.runInContext(String(next[d.name]),base)}
 assert.equal(manifest.declarations.length,7);assert.equal(manifest.declarations.filter(d=>d.before===null).length,2);
 for(const d of manifest.declarations)assert.equal(hash(String(base[d.name])),d.after);
});
