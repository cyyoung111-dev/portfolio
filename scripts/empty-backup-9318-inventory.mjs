// Owner-approved, read-only inventory. Output contains only counts and opaque
// fingerprints. This is not a deletion authorization or a Sheets metadata audit.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const DAY=86400000;
const digest=name=>createHash('sha256').update('empty-backup-review:v1:'+name).digest('hex');
const allowed=/^(스냅샷|가격이력|펀드기준가격)_백업_(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})_[0-9a-f]{6}$/;
function guard(good,reason){if(!good)throw Error('EMPTY_BACKUP_READONLY_'+reason);}
function timeEligible(name,now){
 const m=allowed.exec(name);
 if(!m)return false;
 const iso=m[2]+'-'+m[3]+'-'+m[4]+'T'+m[5]+':'+m[6]+':'+m[7];
 const ms=Date.parse(iso+'+09:00');
 return Number.isFinite(ms)&&new Date(ms+9*3600000).toISOString().slice(0,19)===iso&&now-ms>=7*DAY;
}
export function classify(p,now){
 const inv=p?.workbook?.sheets;
 guard(p?.status==='ok'&&Array.isArray(inv)&&inv.length>0&&inv.length<=250,'INVENTORY_SCHEMA');
 guard(inv.every(row=>typeof row?.name==='string'&&row.name.length),'SHEETS_SCHEMA');
 const names=new Set(inv.map(row=>row.name));
 guard(names.size===inv.length,'DUPLICATE_NAMES');
 const counts={candidate:0,registered:0,referenced:0,unverified:0},fingerprints=[];
 for(const s of inv){
  if(!timeEligible(s.name,now)||s.lastRow!==0||s.lastColumn!==0||s.maxRows!==1000||s.maxColumns!==26)continue;
  if(s.systemGeneratedBackup===true||s.orphanAdopted===true||s.backupStatus||s.operationId){counts.registered++;continue;}
  if(Number.isInteger(s.formulaReferenceCount)&&s.formulaReferenceCount>0){counts.referenced++;continue;}
  const source=s.name.split('_백업_')[0];
  if(s.systemGeneratedBackup!==false||s.backup!==true||s.role!=='BACKUP'||
     s.backupClassification!=='ORPHAN_LIKELY_SYSTEM'||s.orphanAdopted!==false||
     s.signatureMatch!==null||s.gasReferenced!==false||s.formulaReferenceCount!==0||
     s.backupSource!==source||!names.has(source)) {counts.unverified++;continue;}
  counts.candidate++;
  fingerprints.push(digest(s.name));
 }
 return {status:'REGISTRY_DIRECT_FORMULA_SCREEN',gasVersion:'9.318',counts,fingerprints:fingerprints.sort(),
  otherMetadataVerified:false,deleteAllowed:false,writes:0};
}
function idleGate(p){const g=p?.writerGate;guard(p?.status==='ok'&&p?.gasVersion==='9.318'&&g?.mode==='OPEN'&&g.activeCount===0&&g.repairAuthorized===false&&g.timeoutRetirementCandidates===0&&
 Array.isArray(g.activeOwners)&&!g.activeOwners.length,'WRITER_GATE_UNVERIFIED');return g;}
function idleStatus(p){
 // closeRun owns the normalized stage; portfolioClose is a separate receipt.
 const a=p?.automation, stage=a?.closeRun?.stage??a?.portfolioClose?.stage;
 guard(p?.status==='ok','AUTOMATION_RESPONSE');
 guard(p.gasVersion==='9.318'&&a?.gasVersion==='9.318','AUTOMATION_VERSION');
 guard(typeof stage==='string'&&stage.length>0,'AUTOMATION_STAGE_MISSING');
 guard(!['PRICE','FUND','RUNNING','START','STARTED','IN_PROGRESS','FUND_PENDING','BACKUP','SNAPSHOT','NAV_WRITE','RETRYING'].includes(stage)&&
 !['IN_PROGRESS','RUNNING','START','STARTED','RETRYING'].includes(a?.fundAttempt?.state),'AUTOMATION_BUSY');
 return JSON.stringify([stage,a?.fundAttempt?.state??null]);
}
export async function inspect({url,token,transport=fetch,now=Date.now()}={}){
 let endpoint;
 try{endpoint=new URL(url);}catch{guard(false,'ENDPOINT');}
 guard(endpoint.protocol==='https:'&&endpoint.hostname==='script.google.com'&&!endpoint.port&&!endpoint.username&&!endpoint.password&&!endpoint.search&&!endpoint.hash&&/^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(endpoint.pathname),'ENDPOINT');
 guard(typeof token==='string'&&token.length>=12,'AUTH_REQUIRED');
 async function read(action,timeout){
  let response;
  const params=new URLSearchParams({action,accessToken:token}), target=new URL(endpoint);
  const options={method:'POST',redirect:'follow',body:params,signal:AbortSignal.timeout(timeout)};
  if(action==='getWriterGateStatus'||action==='getAutomationStatus'){target.search=params;options.method='GET';delete options.body;}
  try{response=await transport(target.toString(),options);}
  catch{guard(false,'NETWORK_'+action.toUpperCase());}
  guard(response?.ok===true,'HTTP_'+action.toUpperCase());
  try{return await response.json();}catch{guard(false,'JSON_'+action.toUpperCase());}
 }
 // Recheck the Writer gate and close state. Never retry the workbook scan.
 const g=idleGate(await read('getWriterGateStatus',30000));
 const state=idleStatus(await read('getAutomationStatus',45000));
 const result=classify(await read('diagnoseWorkbookCells',180000),now);
 const after=idleGate(await read('getWriterGateStatus',30000));
 // The existing inventory POST may take and close its own gate receipt.
 // Do not infer deletion readiness from this screening result.
 guard(Number.isSafeInteger(g.finished)&&[g.finished,g.finished+1].includes(after.finished)&&
       after.barrierAt===g.barrierAt,'GATE_CHANGED');
 guard(idleStatus(await read('getAutomationStatus',45000))===state,'AUTOMATION_CHANGED');
 return result;
}

async function test(){
 const nm='스냅샷_백업_20261117_010101_abcdef';
 const row={name:nm,lastRow:0,lastColumn:0,maxRows:1000,maxColumns:26,systemGeneratedBackup:false,
  orphanAdopted:false,backupStatus:'',operationId:'',backup:true,role:'BACKUP',
  backupClassification:'ORPHAN_LIKELY_SYSTEM',signatureMatch:null,gasReferenced:false,formulaReferenceCount:0,backupSource:'스냅샷'};
 const wrap=r=>({status:'ok',workbook:{sheets:[{name:'스냅샷'},r]}});
 const now=Date.parse('2026-12-03T17:15:00+09:00');
 const x=classify(wrap(row),now);assert.equal(x.counts.candidate,1);assert.deepEqual(x.fingerprints,[digest(nm)]);assert.equal(x.deleteAllowed,false);
 assert.ok(!JSON.stringify(x).includes(nm));
 for(const change of [{systemGeneratedBackup:true},{orphanAdopted:true},{backupStatus:'WRITE_FAILED'},{operationId:'op'},
  {formulaReferenceCount:1},{formulaReferenceCount:null},{lastRow:1},{gasReferenced:true},{name:'스냅샷_백업_20261130_010101_abcdef'},{backupClassification:'UNKNOWN'}]){
  assert.equal(classify(wrap({...row,...change}),now).counts.candidate,0);
 }
 const gate={status:'ok',gasVersion:'9.318',writerGate:{mode:'OPEN',activeCount:0,activeOwners:[],repairAuthorized:false,timeoutRetirementCandidates:0,finished:7}};
 const auto={status:'ok',gasVersion:'9.318',automation:{gasVersion:'9.318',closeRun:{stage:'COMPLETE'},portfolioClose:{priceOk:true}}};
 const cfg={url:'https://script.google.com/macros/s/fixture/exec',token:'test-not-live-token',now};
 const called=[];
 const transport=async(_url,opts)=>{const a=(opts.body??new URL(_url).searchParams).get('action');called.push(a);return {ok:true,json:async()=>a==='getWriterGateStatus'?gate:a==='getAutomationStatus'?auto:wrap(row)}};
 assert.equal((await inspect({...cfg,transport})).counts.candidate,1);
 assert.deepEqual(called,['getWriterGateStatus','getAutomationStatus','diagnoseWorkbookCells','getWriterGateStatus','getAutomationStatus']);
 called.length=0;gate.writerGate.activeCount=1;
 await assert.rejects(()=>inspect({...cfg,transport}),/WRITER_GATE_UNVERIFIED/);assert.deepEqual(called,['getWriterGateStatus']);
 console.log('EMPTY_BACKUP_9318_READONLY_SELF_TEST_PASS');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  if(process.argv[2]==='--self-test')await test();
  else{
   guard(process.env.GITHUB_REPOSITORY==='cyyoung111-dev/portfolio'&&process.env.GITHUB_REF==='refs/heads/main'&&process.env.GITHUB_RUN_ATTEMPT==='1','MAIN_ONLY');
   console.log(JSON.stringify(await inspect({url:process.env.GAS_WEB_APP_URL,token:process.env.GAS_ACCESS_TOKEN})));
  }
 }catch(e){console.error(/^EMPTY_BACKUP_READONLY_[A-Z_]+$/.test(e?.message)?e.message:'EMPTY_BACKUP_READONLY_UNVERIFIED');process.exitCode=2;}
}
