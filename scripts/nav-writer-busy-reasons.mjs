// Public log labels only. Preserve each collector's published admission gate,
// including its existing fail-closed versus deferred behavior. No date,
// response body, token, counts, or financial data is printed.
export function navWriterBusyReasons(a){
 if(!a)return {hard:['STATUS_UNVERIFIED'],fund:false};
 const hard=[];
 if(a.closeRun?.state==='RUNNING')hard.push('CLOSE_RUNNING');
 if(a.tradeSnapshotWorkerLastResult?.status==='RUNNING')hard.push('SNAPSHOT_RUNNING');
 if(a.tradeLedgerWriteUnverified)hard.push('LEDGER_WRITE_UNVERIFIED');
 if(a.pendingTradeSnapshotRebuildFrom)hard.push('SNAPSHOT_REBUILD_PENDING');
 if(a.tradeSnapshotDeferredCount>0)hard.push('SNAPSHOT_DEFERRED');
 return {hard,fund:['RUNNING','IN_PROGRESS'].includes(a.fundAttempt?.state)};
}
export function reportNavWriterBusy(code,{hard,fund},apply){
 if(apply&&['F00001','F00002'].includes(code))
  console.error('FUND_NAV_BUSY code='+code+' reasons='+[...hard,...(fund?['FUND_RUNNING']:[])].join(','));
}
