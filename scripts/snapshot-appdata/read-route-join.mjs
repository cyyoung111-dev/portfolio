import vm from 'node:vm';
import {buildWriterIntegration} from './core-writer-join.mjs';
const directReaders=new Set([
 'handleGetHistory','handleGetHistoryDetail','_fundDerivedState','_inspectPriceHistoryRepair',
 '_readRawSnapshotRowsByDate','_readSnapshotRowsByDate','_latestConfirmedSnapshotDate',
 '_getLatestLifecycleValidSnapshotDate','_getAutomationStatusData','checkDailyAutomationStatus',
 '_krxReadOnlyStoredCoverage_','_verifyCompletedKrxPendingDate_'
]);
export function composeReadAndCoreWrite() {
 const x=buildWriterIntegration();
 const lines=x.gas.split('\n');let current='', counts={};
 for(let i=0;i<lines.length;i++){
   const fn=lines[i].match(/^function\s+([\w$]+)\b/);if(fn)current=fn[1];
   if(!directReaders.has(current)||!lines[i].includes('ss.getSheetByName(CONFIG.SHEET_SNAPSHOT)'))continue;
   lines[i]=lines[i].replace('ss.getSheetByName(CONFIG.SHEET_SNAPSHOT)',
      '_readBoundSnapshotSheetForExecution_(ss, '+JSON.stringify(current)+')');
   counts[current]=(counts[current]||0)+1;
 }
 if([...directReaders].some(k=>counts[k]!==1))throw Error('DIRECT_SNAPSHOT_READER_ANCHOR_DRIFT');
 const source=lines.join('\n');
 new vm.Script(source);
 return {source,counts,base:x.base};
}
