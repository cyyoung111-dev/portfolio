import {createHash} from 'node:crypto';
import {Script} from 'node:vm';
const pin='34534ecdb9a0a2568211cafb178ab98ef0280fe8e8cf103495c1c0d3b7d59ebe';
const ids=/^[a-zA-Z0-9_-]{15,180}$/;
const cols=['날짜','종목코드','종목명','수량','매수단가','매수원금','평가단가','평가금액','손익','수익률(%)','평가단가소스','저장일시'];
// Never opens a shared book or returns a writer. This verifier only accepts
// already-created read ports whose identity was proven by the caller.
export function verifySeparateSnapshotReader({binding,readSummary,readDetails,identity,source}={}){
 if(!binding||!ids.test(binding.sourceId??'')||!ids.test(binding.snapshotId??'')||binding.sourceId===binding.snapshotId||
    !Number.isSafeInteger(binding.snapshotSheetId)||binding.snapshotSheetId<=0||
    typeof readSummary!=='function'||typeof readDetails!=='function'||
    !identity||identity.documentId!==binding.snapshotId||identity.sheetId!==binding.snapshotSheetId||identity.title!=='스냅샷'||
    JSON.stringify(identity.header)!==JSON.stringify(cols)||
    typeof source!=='string'||createHash('sha256').update(source).digest('hex')!==pin)
   throw Error('SNAPSHOT_READER_BINDING_UNVERIFIED');
 const needles=['handleGetHistory','handleGetHistoryDetail'];
 const built=needles.reduce((code,name)=>{
   const re=new RegExp('(^function '+name+'\\([^\\n]*\\{[\\s\\S]*?var ss = getss\\(\\);\\n    var sh = )ss\\.getSheetByName\\(CONFIG\\.SHEET_SNAPSHOT\\);','m');
   if(!re.test(code))throw Error('SNAPSHOT_HISTORY_READER_DRIFT');
   return code.replace(re,'$1__portfolioShadowReadOnly_(ss);');
 },source);
 new Script(built);
 return {source:built,reviewOnly:true,setupReadOnly(){return Object.freeze({
   summary:(range)=>readSummary(binding.snapshotId,binding.snapshotSheetId,range),
   detail:(day)=>readDetails(binding.snapshotId,binding.snapshotSheetId,day),
   sourceContextId:binding.sourceId
 });},financialWrites:0,legacyFallback:false};
}
