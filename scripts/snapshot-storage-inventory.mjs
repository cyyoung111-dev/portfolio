import {createHash} from 'node:crypto';

const sourcePin='34534ecdb9a0a2568211cafb178ab98ef0280fe8e8cf103495c1c0d3b7d59ebe';
const potentialWriters=new Set(['_reconcileFundUnitDerivedRows','handleRepairOct08FundSourceOnly',
 '_updateTodaySnapshotSource','_backfillExecute','writeSnapshotRows','_cleanupSnapshotDuplicatesLocked',
 'clearPriceAndSnapshotRows','issue507F00001SnapshotRepair_']);

// Inventory for planning only. Follow delegated Sheet/range handles and Apps
// Script workflow calls independently; absence from this result is not proof
// that a component cannot write snapshots.
export function inventorySnapshotStorageRoots(source){
 const hash=createHash('sha256').update(source).digest('hex');
 if(hash!==sourcePin)throw Error('SNAPSHOT_PIN_CHANGED_REAUDIT_REQUIRED');
 const lines=source.split('\n');
 const starts=lines.flatMap((l,i)=>{const m=l.match(/^function ([\w$]+)\(/);return m?[{i,name:m[1]}]:[];});
 const roots=starts.flatMap(({i,name},n)=>{
   const body=lines.slice(i,starts[n+1]?.i??lines.length);
   const hits=body.map((line,j)=>/CONFIG\.SHEET_SNAPSHOT\b/.test(line)&&
    /(?:getSheetByName|insertSheet|scan)\s*\(/.test(line)?i+j+1:0).filter(Boolean);
   return hits.length?[{name,lines:hits,kind:potentialWriters.has(name)?'POSSIBLE_WRITE':'READ_OR_DELEGATED'}]:[];
 });
 if(roots.filter(x=>x.kind==='POSSIBLE_WRITE').length!==potentialWriters.size)throw Error('INVENTORY_MISMATCH');
 return {roots,sourceSha256:hash,includesExternalWriters:false,includesAllDelegates:false,writesPerformed:0};
}
