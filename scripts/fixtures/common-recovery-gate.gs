/** Isolated source only. No route/trigger, approval writer, production workbook or fallback. */
function _isolatedRecoveryCommon_(lane, planFactory, io) {
  const BOOK='ISOLATED_SHARED_RECOVERY_TEST_ONLY_2026';
  const scopes={
    ETF14:{counts:[6,8],dates:['2026-01-12','2026-01-13','2026-01-15','2026-01-16','2026-01-17','2026-01-18','2026-01-19','2026-01-20']},
    SNAP23:{counts:[0,23],dates:['2026-10-12','2026-10-13','2026-10-27','2026-11-05','2026-12-01']}
  };
  const rule=scopes[lane];
  const key='isolated_financial_recovery_common_v1';
  const revisionKey='snapshot_integrity_source_revision_v1';
  function must(x,reason){if(!x)throw new Error(reason);}
  function canonical(x){return x===null||typeof x!=='object'?x:Array.isArray(x)?x.map(canonical):
    Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])]));}
  function json(x){return JSON.stringify(canonical(x));}
  function hash(x){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,json(x))
    .map(n=>(('0'+((n+256)%256).toString(16)).slice(-2))).join('');}
  function exact(a,b){return json(a)===json(b);}
  function digest(x){return typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);}
  function format(phase,submitted){return {phase,submitted,lane,isolated:true,operationalWrites:0,queueWrites:0};}
  if(!rule||io?.kind!=='ISOLATED_RECOVERY_HOST'||io?.workbookId!==BOOK) return format('NO_LIVE_BINDING',0);
  const props=PropertiesService.getScriptProperties();
  if(props.getProperty('SS_ID')!==BOOK) return format('NO_LIVE_BINDING',0);
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(1000))return format('LOCK_BUSY',0);
  let writes=0;
  try{
    function liveFence(){
      const gate=_issue507AssertDrain_();
      const external=io.editorEvidence();
      must(lock.hasLock()&&gate?.proof==='ADMISSION_BARRIER_AND_COMPLETION_RECEIPTS'&&
        gate.activeCount===0&&!props.getProperty(TRADE_LEDGER_WRITE_JOURNAL_KEY)&&
        !props.getProperty('issue507_target23_write_journal_v1'),'WRITER_FENCE');
      must(external?.workbookId===BOOK&&external.directEditorsExcluded===true&&
        external.otherApiEditorsExcluded===true&&Number.isSafeInteger(external.until)&&
        external.until-Date.now()>=5000&&typeof external.evidenceId==='string'&&external.evidenceId.length>0,'EDITOR_FENCE');
      return {releaseId:gate.releaseId,barrierAt:gate.barrierAt,evidenceId:external.evidenceId};
    }
    const fence=liveFence();
    function guard(){must(exact(liveFence(),fence),'FENCE_MOVED');}
    function around(f){guard();const result=f();guard();return result;}
    const propKey=key+'_'+lane;
    const read=()=>around(()=>io.read(lane));
    const protectedHash=()=>around(()=>hash(io.protectedState()));
    const get=(k)=>{const raw=props.getProperty(k);return raw===null?null:JSON.parse(raw);};
    function mark(k,r){guard();props.setProperty(k,json(r));must(exact(get(k),r),'JOURNAL_READBACK');guard();}
    function checkBackup(r){
      const b=around(()=>io.getBackup(r.backupId));
      must(b?.binding===r.intent&&hash(b.before)===r.before,'BACKUP_READBACK');
    }
    function classify(r){
      checkBackup(r);
      const a=hash(read()), b=hash(read());
      if(a!==b||protectedHash()!==r.protectedHash)return 'POSTIMAGE_MOVED';
      if(a===r.after)return 'POSTIMAGE_CONFIRMED';
      return a===r.before?'PREIMAGE_ONLY':'MIXED_OR_DRIFT';
    }
    function settle(r){
      const c=classify(r);
      if(c!=='POSTIMAGE_CONFIRMED')return format(c,writes);
      // APPLY_UNKNOWN is durable. An ambiguous revision must not run again.
      const revisionReceipt=get(propKey+'_revision');
      if(revisionReceipt?.intent===r.intent&&revisionReceipt.phase==='VERIFIED'&&revisionReceipt.revision){
        const ds=around(()=>_snapshotIntegrityDateRevisions(rule.dates));
        if(!rule.dates.every(d=>ds[d]===revisionReceipt.revision))return format('REVISION_DRIFT',writes);
        if(r.phase==='VERIFIED')return format('ALREADY_VERIFIED',writes);
        mark(propKey,{...r,phase:'VERIFIED'});return format('VERIFIED',writes);
      }
      if(revisionReceipt!==null||r.phase==='VERIFIED')return format('REVISION_ACK_PENDING',writes);
      // Require existing valid state before calling the GAS implementation.
      // A missing state causes global revision migration, which is out of scope.
      const stored=get(revisionKey);
      must(stored&&Number.isSafeInteger(stored.revision)&&Number.isSafeInteger(stored.all)&&
        stored.dates&&stored.ranges&&Array.isArray(stored.ranges)&&
        _peekSnapshotIntegritySourceRevisionReadonly_()===String(stored.revision),'REVISION_PREIMAGE');
      mark(propKey+'_revision',{phase:'APPLY_UNKNOWN',intent:r.intent});
      const revision=around(()=>_touchSnapshotIntegritySourceRevision({dates:rule.dates}));
      const ds=around(()=>_snapshotIntegrityDateRevisions(rule.dates));
      must(rule.dates.every(d=>ds[d]===revision)&&String(revision)!==String(stored.revision),'REVISION_READBACK');
      must(classify(r)==='POSTIMAGE_CONFIRMED','POST_REVISION_DRIFT');
      mark(propKey+'_revision',{phase:'VERIFIED',intent:r.intent,revision});
      mark(propKey,{...r,phase:'VERIFIED'});
      return format('VERIFIED',writes);
    }
    const prior=get(propKey);
    if(prior!==null){
      must(prior.lane===lane&&['WRITE_UNKNOWN','VERIFIED'].includes(prior.phase)&&
        digest(prior.before)&&digest(prior.after)&&prior.before!==prior.after&&
        digest(prior.intent)&&prior.backupId&&exact(prior.fence,fence),'JOURNAL_SCOPE');
      return settle(prior); // reconcile only; never submit again
    }
    // A different unresolved operation also blocks. Two scopes are never
    // applied in one call and never compete for this workbook's lock.
    const other=get(key+'_'+(lane==='ETF14'?'SNAP23':'ETF14'));
    must(other===null||other.phase==='VERIFIED','OTHER_RECOVERY_PENDING');
    const before=read(), protectedBefore=protectedHash();
    const plan=around(()=>planFactory(before));
    must(plan&&exact(plan.dates,rule.dates)&&exact(plan.counts,rule.counts)&&
      hash(before)!==hash(plan.after)&&_isolatedRecoveryValidateBatch_(lane,before,plan,exact),'LANE_PLAN_INVALID');
    const claim={lane,book:BOOK,fence,before:hash(before),after:hash(plan.after),protectedHash:protectedBefore,requests:hash(plan.requests)};
    const intent=hash(claim);
    const approval=around(()=>io.readApproval(lane));
    must(approval?.intent===intent&&approval?.book===BOOK&&approval?.lane===lane&&
      Number.isSafeInteger(approval.until)&&approval.until-Date.now()>=5000,'APPROVAL_MISMATCH');
    const backupId=around(()=>io.putBackupOnce({binding:intent,before}));
    const record={...claim,phase:'WRITE_UNKNOWN',intent,backupId};
    checkBackup(record);
    must(hash(read())===claim.before&&protectedHash()===protectedBefore,'PREIMAGE_DRIFT');
    mark(propKey,record);
    must(around(()=>io.consumeApproval(lane,intent))===true&&
      around(()=>io.readApproval(lane))===null&&approval.until-Date.now()>=5000,'CONSUME_FAILED');
    // A thrown response is ambiguous, not permission to retry.
    guard();writes=1;
    try{io.sendBatch(BOOK,plan.requests);}catch(_ignored){}
    return settle(record);
  }catch(e){
    const reason=String(e&&e.message||'');
    return {...format('HOLD',writes),reason:/^[A-Z_]{3,55}$/.test(reason)?reason:'UNVERIFIED'};
  }finally{lock.releaseLock();}
}

/** Rebuild the expected image only from bounded value/format changes. */
function _isolatedRecoveryValidateBatch_(lane,before,plan,same){
  const E=lane==='ETF14', codes=new Set(), targets=new Map();
  const wanted=E?{'2026-01-12':1,'2026-01-13':1,'2026-01-15':1,'2026-01-16':1,'2026-01-17':1,
    '2026-01-18':1,'2026-01-19':1,'2026-01-20':1}:
    {'2026-10-12':2,'2026-10-13':4,'2026-10-27':5,'2026-11-05':6,'2026-12-01':6};
  const priceDates=['2026-01-12','2026-01-13','2026-01-15','2026-01-16','2026-01-19','2026-01-20'];
  const entered=c=>c?.v??null, at=(t,r,c)=>t?.rows[r]?.[c]??null;
  const scalar=c=>c?.stringValue??c?.numberValue;
  const fmt={type:'DATE',pattern:'yyyy-MM-dd'};
  const date=x=>Number.isSafeInteger(x)&&x>=1&&x<100000?new Date((x-25569)*86400000).toISOString().slice(0,10):x;
  const tidy=t=>{while(t.rows.length&&t.rows[t.rows.length-1].every(x=>x===null))t.rows.pop();};
  if(!Array.isArray(before?.tabs)||before.tabs.length!==2||!Array.isArray(plan.requests)||
     plan.requests.length!==(E?10:46))return false;
  const after=JSON.parse(JSON.stringify(before));
  const [prices,snap]=after.tabs;
  if(prices.name!=='가격이력'||snap.name!=='스냅샷'||prices.id===snap.id)return false;
  const push=(t,r,c,val,format)=>{
    if(!t.rows[r])t.rows[r]=Array(t===prices?6:12).fill(null);
    t.rows[r][c]={v:val,f:format??at(t,r,c)?.f??null};
  };
  const filled=before.tabs[0].rows.reduce((n,r,i)=>r.some(c=>entered(c)!==null)?i:n,0);
  let gotFormats=false;
  for(let i=0;i<plan.requests.length;i++){
    const one=plan.requests[i];
    if(!one||Object.keys(one).length!==1)return false;
    if(E&&i===1){
      const rr=one.repeatCell, g=rr?.range;
      if(!g||g.sheetId!==prices.id||g.startRowIndex!==filled+1||g.endRowIndex!==filled+7||
         g.startColumnIndex!==0||g.endColumnIndex!==1||
         rr.fields!=='userEnteredFormat.numberFormat'||!same(rr.cell,{userEnteredFormat:{numberFormat:fmt}}))return false;
      for(let j=g.startRowIndex;j<g.endRowIndex;j++)after.tabs[0].rows[j][0].f=fmt;
      gotFormats=true;continue;
    }
    const x=one.updateCells, q=x?.start, r=q?.rowIndex, col=q?.columnIndex;
    if(!q||!Number.isSafeInteger(r)||r<1||x.fields!=='userEnteredValue'||!Array.isArray(x.rows))return false;
    const row=(b,n)=>Array.isArray(b?.values)&&b.values.length===n&&b.values.every(c=>
      c&&Object.keys(c).length===1&&c.userEnteredValue&&Object.keys(c.userEnteredValue).length===1&&
      (typeof c.userEnteredValue.stringValue==='string'||Number.isFinite(c.userEnteredValue.numberValue)));
    if(E&&i===0){
      if(q.sheetId!==prices.id||col!==0||r!==filled+1||x.rows.length!==6||r+6>prices.gridRows)return false;
      for(let j=0;j<6;j++){
        if(!row(x.rows[j],6))return false;
        const v=x.rows[j].values.map(c=>c.userEnteredValue);
        if(date(v[0].numberValue)!==priceDates[j]||scalar(v[1])!=='102970'||
           !Number.isSafeInteger(v[3].numberValue)||v[3].numberValue<=0||
           scalar(v[5])!=='ISSUER_PUBLISHED_CLOSE')return false;
        for(let c=0;c<6;c++){if(entered(at(prices,r+j,c))!==null)return false;push(prices,r+j,c,v[c]);}
      }
      continue;
    }
    if(q.sheetId!==snap.id||r>=snap.rows.length||x.rows.length!==1||
       !(E?col===6:col===3||col===7)||!row(x.rows[0],E?5:3))return false;
    const d=date(scalar(entered(at(snap,r,0)))), code=String(scalar(entered(at(snap,r,1)))??'');
    if(!wanted[d]||!(E?code==='102970':/^[0-9A-Z]{6}$/.test(code)))return false;
    const k=d+'|'+code;
    let seen=targets.get(r);
    if(!seen){if(codes.has(k))return false;codes.add(k);seen={d,cols:new Set()};targets.set(r,seen);}
    if(seen.cols.has(col))return false;
    seen.cols.add(col);
    for(let j=0;j<x.rows[0].values.length;j++){
      const prior=entered(at(snap,r,col+j)), v=x.rows[0].values[j].userEnteredValue;
      if(prior?.formulaValue||(!(E&&j===4)&&!Number.isFinite(v.numberValue))||
         (E&&j===4&&!/^ISSUER_PUBLISHED_CLOSE(?:_CARRY@2026-01-16)?$/.test(v.stringValue??'')))return false;
      push(snap,r,col+j,v);
    }
  }
  const counts={};
  for(const t of targets.values()){if(t.cols.size!==(E?1:2))return false;counts[t.d]=(counts[t.d]??0)+1;}
  if(!same(counts,wanted)||(E&&!gotFormats))return false;
  after.tabs.forEach(tidy);
  return same(after,plan.after);
}
