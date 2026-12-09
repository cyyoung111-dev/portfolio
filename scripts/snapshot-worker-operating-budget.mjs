import assert from 'node:assert/strict';

function change(source,name,rewrite){
 const find='\nfunction '+name+'(', start=source.indexOf(find), end=source.indexOf('\nfunction ',start+1);
 assert.ok(start>0&&end>start&&source.indexOf(find,start+1)<0,name);
 return source.slice(0,start)+rewrite(source.slice(start,end))+source.slice(end);
}
function exact(s,a,b){assert.equal(s.split(a).length,2,a);return s.replace(a,()=>b);}

// Applies only to the pinned, reviewed Snapshot runtime. An old version is
// not modified. A budget yield must leave the existing replay cursor intact.
export function withSnapshotWorkerOperatingBudget(source){
 source=change(source,'_assessTradeSnapshotWorkerDate_',s=>{
  s=exact(s,'(ss, target, markPhase) {','(ss, target, markPhase, deadline) {');
  s=exact(s,"  phase('DATE_PRECHECK');",`  var canSpend=function(ms){return !Number.isFinite(deadline)||deadline-Date.now()>=ms;};
  var yieldLater=function(){return {state:'RETRY_LATER',reason:'WORKER_BUDGET'};};
  if(!canSpend(60000))return yieldLater();
  phase('DATE_PRECHECK');`);
  s=exact(s,"  if (beforeEmpty) return {state:'VALID'};",`  if (beforeEmpty) return {state:'VALID'};
  // Rounded status alone does not establish equality. The strict shortcut
  // is only for scheduled, non-fund days with identical stored and expected fields.
  if(Number.isFinite(deadline)&&before.status==='VALID'&&
     ['duplicateKeys','sourceDataErrors','conflictKeys'].every(function(k){
       return Array.isArray(before[k])&&before[k].length===0;
     })) {
    var strict=function(rows,count){
      if(!Array.isArray(rows)||!rows.length||rows.length!==count)return null;
      var values=Object.create(null);
      for(var i=0;i<rows.length;i++){
        var r=rows[i];
        if(!Array.isArray(r)||r.length<11||_normalizeDate(r[0])!==target)return null;
        var code=_cleanCode(r[1]);
        if(!code||_isFundCode(code)||Object.prototype.hasOwnProperty.call(values,code)||
           r.slice(3,10).some(function(v){return typeof v!=='number'||!isFinite(v);}))return null;
        values[code]=JSON.stringify(r.slice(1,11));
      }
      return values;
    };
    var expected=strict(before.expectedRows,before.expectedRowCount);
    var stored=strict(before.storedRows,before.storedRowCount);
    if(expected&&stored&&before.expectedRowCount===before.storedRowCount&&
       Object.keys(expected).every(function(code){return stored[code]===expected[code];})){
      phase('DATE_EXACT_MATCH');return {state:'VALID'};
    }
  }`);
  s=exact(s,"  phase('DATE_REBUILD');","  if(!canSpend(140000))return yieldLater();\n  phase('DATE_REBUILD');");
  return exact(s,"  phase('DATE_REBUILD_COMPLETE');","  phase('DATE_REBUILD_COMPLETE');\n  if(!canSpend(60000))return yieldLater();");
 });
 return change(source,'runPendingTradeSnapshotRebuild',s=>{
  s=exact(s,"_assessTradeSnapshotWorkerDate_(ss,next,markPhase);",`_assessTradeSnapshotWorkerDate_(ss,next,markPhase,deadline);
      if(retry.state==='RETRY_LATER')return _markTradeSnapshotWorkerResult_({status:'PENDING',processed:0,blockedDate:next});`);
  return exact(s,"_assessTradeSnapshotWorkerDate_(ss,target,markPhase);",`_assessTradeSnapshotWorkerDate_(ss,target,markPhase,deadline);
      if(attempt.state==='RETRY_LATER')return _markTradeSnapshotWorkerResult_({status:'PENDING',processed:processed,blockedDate:target,deferred:deferredCount});`);
 });
}
