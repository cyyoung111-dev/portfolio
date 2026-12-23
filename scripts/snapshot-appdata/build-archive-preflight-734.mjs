// Offline only. Emit one private editor function to stdout. No installation.
// Keep owner checks and calculation identical to the integrated candidate.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const read=name=>readFileSync(new URL('./confirmed-'+name+'.gs.txt',import.meta.url),'utf8');
function section(s,left,right){
 const i=s.indexOf(left),j=s.indexOf(right,i+left.length);
 if(i<0||j<0||i!==s.lastIndexOf(left)||j!==s.lastIndexOf(right))throw Error('ARCHIVE_TEMPLATE_DRIFT '+left);
 return s.slice(i,j);
}
function fn(name,s=read('archive-day')){
 const a='function '+name+'(';
 if(s.indexOf(a)<0||s.indexOf(a)!==s.lastIndexOf(a))throw Error('ARCHIVE_FUNCTION_DRIFT');
 const t=s.slice(s.indexOf(a)),end=t.indexOf('\n}');
 if(end<0)throw Error('ARCHIVE_FUNCTION_END');
 return t.slice(0,end+2);
}
export function build(){
 const resume=fn('_resumeArchiveDay734_'),joint=fn('_archiveDayJointPorts734_');
 const preflight=section(resume,'function _resumeArchiveDay734_', '  const a=io.readVerifiedApproval')+
  "  fail('READ_ONLY');\n }\n"+section(resume,' const published=same(start.head.source',' function recheck(action)')+
  " fail('READ_ONLY');\n}";
 const ports=section(joint,'function _archiveDayJointPorts734_', ' let locked=false')+
  ' const locked=false,authority=_makeConfirmedInputAuthority_(port,cfg);\n'+
  section(joint,' const key=', ' function publishSnapshotLocked')+
  ' return {store:authority.io,readJoint,assertSettled:()=>{if(port.getPending()!==null)fail("UNRESOLVED");},inspectAuthority:inspect};\n}';
 const runtimeOwner=fn('_runConfirmedArchivedDay734_');
 // The standalone diagnostic has no scheduled entry or admission path.
 const owner=runtimeOwner.replace(section(runtimeOwner,'  if(scheduled!==null){','  const joint=_archiveDayJointPorts734_'),'')
  .replace(',stage,scheduled=null){',',stage){')
  .replace(/  const execution=\(scheduled===null[^;]+;/,'  const execution=null;')
  .replace("!['preview','preflight','backup-review','publish','save'].includes(stage)","stage!=='preflight'");
 const source=`function ownerInspectArchivedClose734ReadOnly(){
 if(arguments.length)throw Error('ARCHIVE_ARGUMENTS');
 ${fn('_archiveDayCandidate734_')}
 ${fn('_verifyArchiveBackup734_')}
 ${fn('_archiveDayNonmarketCoverage734_')}
 ${fn('_reviewArchiveBackupLineage734_')}
 ${fn('_replayArchiveKbOriginal734_')}
 ${fn('_archiveKbOriginalBinding734_',read('portable-backup'))}
 ${preflight}
 ${fn('_archiveDayEvidencePorts734_')}
 ${ports}
 ${owner}
 const ports=_confirmedInstalledPorts_(),env=_ownerControlRecordGasEnv1680_();
 const deny=()=>{throw Error('ARCHIVE_READ_ONLY');};
 const original=_confirmedInputGasPort_(ports.cfg);
 const port={hash:original.hash,bytes:original.bytes,lock:original.lock,getHead:original.getHead,
  getPending:original.getPending,readObject:original.readObject,setHead:deny,setPending:deny,createObject:deny};
 const raw=_ownerIndependentMarketGasIo734_(env,{session:deny,krxReleased:deny});
 const retained={readPrivateRaw:raw.readPrivateRaw,hashBytes:raw.hashBytes,decodeRaw:raw.decodeRaw};
 const result=_runConfirmedArchivedDay734_(env,ports,port,retained,
  {hashBytes:raw.hashBytes,decodeRaw:s=>Utilities.base64Decode(s)},'2026-12-18','preflight');
 if(!['READY','INPUT_COMMITTED','ALREADY_SAVED'].includes(result?.status))deny();
 const summary={kind:'CONFIRMED_ARCHIVE_PREFLIGHT',date:'2026-12-18',status:result.status};
 console.info(JSON.stringify(summary));
 return summary;
}`;
 if(/\.(?:setHead|setPending|createObject|dispatch|publishInputs|publish|fetch|setProperty)\s*\(|publishJointLocked|publishSnapshotLocked|stage==='save'|stage==='publish'/.test(source)||
    !source.includes("stage!=='preflight'"))throw Error('ARCHIVE_READ_BOUNDARY');
 return source;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)process.stdout.write(build());
