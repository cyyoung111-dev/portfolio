import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
const blob=s=>createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
export function composeSnapshotRepair734(source,runtime){
 assert.equal(blob(source),'bb3034c4689379bb8c035fe8287e8de76fe6a829','exact v376 required');
 const anchor="function issue507ResumeWriters_() {\n  return _issue507GateAtomic_(function(props){\n";
 assert.equal(source.split(anchor).length,2,'resume anchor');
 const out=source.replace(anchor,anchor+"    if(props.getProperty('issue734_snapshot_batch_active_v1'))throw Error('SNAPSHOT_REPAIR_NOT_SETTLED');\n")+'\n'+runtime+'\n';
 new vm.Script(out);
 return {source:out,gitBlob:blob(out),productionEnabled:false};
}
