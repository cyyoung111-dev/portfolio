import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
const hash=s=>createHash('sha256').update(s).digest('hex');
const hf='https://www.hanwhafund.co.kr/api/fund/dailyPrice',kf='https://dis.kofia.or.kr/websquare/index.jsp?w2xPath=/wq/fundann/DISFundStdPrice.xml&divisionId=MDIS01004001000000&serviceId=SDIS01004001000';
const f1='F00001',f2='F00002',date='2026-12-15',later='2026-12-16';
const line=(d,p)=>'케이비자산운용 KB밸류포커스소득공제증권전환형자투자신탁(주식)S-T 주식형 2014/04/23 740 '+p+' 1,016.72 0 0 0 KR5223AQ0185 A01031 '+d.replace(/-/g,'');
const expectedText=readFileSync(new URL('./fixtures/20261215-16-hanwha-retained-public.json',import.meta.url),'utf8');
const p=(d=date)=>({targetDate:d,hanwha:{scope:'RETAINED_OFFICIAL_RESPONSE',url:hf,classId:'008942',text:expectedText},
 kb:{scope:'OFFICIAL_DISPLAY_TRANSCRIPTION_ONLY',url:kf,classId:'KR5223AQ0185',observedMinuteKst:'2026-12-17 12:06',
 checkpoint:'issue734-comment-7793799182',displayLine:line(d,d===date?'1,973.36':'1,931.12')}});
const code=readFileSync(new URL('./confirmed-historical-nav-recovery.gs.txt',import.meta.url),'utf8');
test('historical NAV proofs retain exact two provider formats; no schedule/date fabrication',()=>{
 const c=vm.createContext();vm.runInContext(code,c);
 const f=(q,d=date)=>c._historicalDec1516NavEvidence734_(q,d,{hash});
 assert.equal(f(p())[f1].value,1800.76);assert.equal(f(p())[f2].value,1973.36);
 assert.equal(f(p(later),later)[f1].value,1798.68);assert.equal(f(p(later),later)[f2].value,1931.12);
 assert.equal(f(p())[f2].evidenceKind,'OFFICIAL_DISPLAY_TRANSCRIPTION_ONLY');
 for(const q of [
  {...p(),targetDate:later},{...p(),hanwha:{...p().hanwha,text:expectedText.replace('1800.76','1810.76')}},
  {...p(),hanwha:{...p().hanwha,scope:'SCHEDULED_RECEIPT'}},{...p(),kb:{...p().kb,displayLine:p(later).kb.displayLine}},
  {...p(),kb:{...p().kb,classId:'KR5223AQ0177'}},{...p(),kb:{...p().kb,observedMinuteKst:'2026-12-15 09:00'}}
 ])assert.throws(()=>f(q),/HISTORICAL_NAV_DEC1516_EVIDENCE/);
});
test('historical registration under owner fence creates two separately identified receipts but no financial or schedule write',()=>{
 const root='confirmed_install_test_',generation={manifestSha:hash('source'),sourceGeneration:7};
 const policy={ref:{sha:hash('policy')},body:{planSha:hash('plan')}};
 const initial=new Map([[root+'control_ref',JSON.stringify({sha:hash('ctl')})],[root+'market_source_plan_ref',JSON.stringify({sha:hash('plan')})]]);
 const records=new Map();
 const statuses=[{kind:f1,reason:'SOURCE_RECEIPT_MISSING'},{kind:f2,reason:'SOURCE_RECEIPT_MISSING'}];
 let owner=true,pending=false,canClose=true,fxMissing=false,source=generation,now=Date.parse('2026-12-17T17:12:00+09:00'),created=[],writes=[],attempts=0;
 const cfg={epoch:'test',projectId:'project'};
 initial.set('confirmed_install_config_v1',JSON.stringify(cfg));
 const state=()=>({source,pending,head:{sha:hash('head')}});
 const env={hash,now:()=>now,projectId:()=>cfg.projectId,withUserLock:fn=>fn(),get:k=>initial.get(k)??null,
  set(k,v){assert.match(k,/^confirmed_install_test_joint_historical_nav_recovery_/);writes.push(k);initial.set(k,v);}};
 const receipt=(kind,body)=>{const ref={id:'fixture-immutable-ref-'+created.length,sha:hash(JSON.stringify(body))};created.push({kind,body,ref});records.set(ref.sha,body);return ref;};
 const plan={jobs:[date,later].flatMap(d=>[f1,f2].map(code=>({kind:'NAV',code,handler:'runPortfolioMorningKrxBackfill0845',
  runDayStatus:'OPEN',from:d,to:d,runDate:d===date?later:'2026-12-17',calendarEvidenceSha:hash('calendar'+d+code),closed:[]})))};
 const prior={inputs:{}};const authority={inspect:state,io:{lock:fn=>fn(),readCommittedInputs:()=>prior,readState:()=>({rows:[]})}};
 const mocks={_confirmedInputCanonical_:JSON.stringify,_ownerControlRecordGasEnv1680_:()=>env,
  _jointCashPolicy734_:()=>policy,_makeConfirmedInstalledOwnerPorts_:()=>({ownerIo:{
   withVerifiedReadFence:fn=>fn(),readOwnerControl:()=>({ownerVerified:owner,routeActive:true,newWritersOpen:true,legacyExcluded:true}),
   openExternalBackup:()=>({}),readBackupPolicy:()=>({})}}),
  _confirmedInputGasPort_:()=>({}),_makeConfirmedInputAuthority_:()=>authority,
  _readJointCashRecord734_:(_e,_c,ref,kind)=>kind==='market-source-plan'?plan:records.get(ref.sha),
  _issueJointCashRecord734_:(_e,_c,kind,v)=>receipt(kind,v),
  _jointDuePilotCashDates734_:()=>[date,later],_confirmedInputManifest_:()=>({source}),
  _readJointScheduledDomesticCoverage734_:()=>({outcome:'HELD',missing:statuses,refs:[{kind:'closingPrices'}]}),
  _readJointScheduledArtifacts734_:()=>({missing:fxMissing?[{kind:'fx',reason:'HELD'}]:[],continuity:{}}),
  _readJointCloseoutContinuity734_:()=>({verified:canClose}),_verifiedFirstManualJointDay734_:()=>false,
  _normalizeIndependentNavExtract734_:(_p,q)=>({rows:[[q.rows[0].date,q.code,q.provider,q.rows[0].nav]],identical:[],
   rowsSha:hash(JSON.stringify([q.rows[0].date,q.code,q.provider,q.rows[0].nav]))}),
  _ownerIssueReviewedPublication1680_(){attempts++;throw Error('no financial write');},
  _publishConfirmedReviewedInputs_(){attempts++;throw Error('no financial write');}
 };
 const c=vm.createContext({});
 vm.runInContext(readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8')+'\n'+code,c);
 Object.assign(c,mocks);
 const run=(d=date)=>c._ownerRegisterHistoricalDec1516Nav734_({scope:'OWNER_REVIEWED_DEC1516_NAV_RECOVERY_734',targetDate:d,payload:p(d)});
 owner=false;assert.throws(()=>run(),/REGISTER734_FENCE/);owner=true;
 pending=true;assert.throws(()=>run(),/REGISTER734_FENCE/);pending=false;
 assert.throws(()=>run(later),/REGISTER734_PREDECESSOR/);
 canClose=false;assert.equal(run().outcome,'HISTORICAL_NAV_HOLD_OTHER_EVIDENCE');canClose=true;
 fxMissing=true;assert.equal(run().outcome,'HISTORICAL_NAV_HOLD_OTHER_EVIDENCE');fxMissing=false;
 assert.equal(writes.length,0);assert.equal(created.length,0);
 const r=run();assert.equal(r.receiptCount,2);assert.equal(r.financialWrite,false);
 assert.equal(writes.length,1);assert.equal(created.filter(x=>x.kind==='joint-historical-nav-receipt-734').length,2);
 assert.equal(created[2].body.proof.evidenceKind,'OFFICIAL_DISPLAY_TRANSCRIPTION_ONLY');
 assert.equal(created.every(x=>x.body.recordedAt===now),true);
 assert.equal(run().outcome,'HISTORICAL_NAV_RECEIPTS_REUSED');
 source={manifestSha:hash('changed'),sourceGeneration:8};assert.throws(()=>run(),/REGISTER734_EXISTING_PIN/);
 assert.equal(writes.length,1);assert.equal(attempts,0);
});
