// Offline, owner-reviewed C2 release compiler. Never writes GAS or remote storage.
import { createHash } from 'node:crypto';
import { parse } from 'acorn';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {renderOwnerOperatorContract734} from './confirmed-c2-operator-plan734.mjs';
const sha=s=>createHash('sha256').update(s,'utf8').digest('hex');
const lf=s=>s.replace(/\r\n/g,'\n');
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const id=s=>typeof s==='string'&&/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(s);
const fail=(code,detail='')=>{throw Error('C2_RELEASE_'+code+(detail?':'+detail:''))};
const check=(ok,code,detail)=>{if(!ok)fail(code,detail)};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export const RELEASE_ENTRIES=Object.freeze(['runConfirmedC15Dispatcher734','runConfirmedPortableBackup2230','ownerRefreshSingleWriterClock734','_makeConfirmedInputAuthority_']);
export const sha256=sha;
function parser(){return parse;}
function top(source,label){
 try{return parser()(source,{ecmaVersion:'latest',sourceType:'script',allowHashBang:false}).body}
 catch(e){fail('PARSE',label+' '+e.message)}
}
function walk(node,fn){
 if(!node||typeof node!=='object')return;
 if(typeof node.type==='string')fn(node);
 for(const [k,v] of Object.entries(node))if(k!=='start'&&k!=='end'&&k!=='loc'){
  if(Array.isArray(v))for(const x of v)walk(x,fn);else if(v&&typeof v==='object')walk(v,fn);
 }
}
// Initializers execute on factory creation. Only demonstrably local values are
// accepted. Unknown init must be redesigned/reviewed, not whitelisted blindly.
function inert(n,known){
 if(!n)return true;
 switch(n.type){
 case 'Literal':case 'FunctionExpression':case 'ArrowFunctionExpression':return true;
 case 'Identifier':return known.has(n.name)||['undefined','NaN','Infinity'].includes(n.name);
 case 'ArrayExpression':return n.elements.every(x=>inert(x,known));
 case 'ObjectExpression':return n.properties.every(p=>p.type==='Property'&&!p.computed&&p.kind==='init'&&!p.method&&inert(p.value,known));
 case 'UnaryExpression':return ['+','-','!','~','void','typeof'].includes(n.operator)&&inert(n.argument,known);
 case 'BinaryExpression':case 'LogicalExpression':return inert(n.left,known)&&inert(n.right,known);
 case 'ConditionalExpression':return inert(n.test,known)&&inert(n.consequent,known)&&inert(n.alternate,known);
 case 'NewExpression':return ['WeakMap','Map','Set','WeakSet'].includes(n.callee.name)&&n.arguments.length===0;
 case 'CallExpression':return n.callee.type==='MemberExpression'&&!n.callee.computed&&n.callee.object.name==='Object'&&n.callee.property.name==='freeze'&&n.arguments.length===1&&inert(n.arguments[0],known);
 default:return false;
 }
}
function normalized(files){
 check(Array.isArray(files)&&files.length>0,'FILES');
 const seen=new Set();
 return files.map(f=>{
  check(f&&typeof f.name==='string'&&f.name&&!seen.has(f.name)&&['SERVER_JS','HTML','JSON'].includes(f.type)&&typeof f.source==='string','FILE',f?.name);
  seen.add(f.name);return {name:f.name,type:f.type,source:lf(f.source)};
 });
}
export function fileWitness(files){
 return normalized(files).map(f=>({name:f.name,type:f.type,sha:sha(f.source)})).sort((a,b)=>a.name.localeCompare(b.name));
}
function project(files,{safe=true,allowReserved=false}={}){
 const out=new Map(),names=new Set(),known=new Set(),nodes=[],js=files.filter(f=>f.type==='SERVER_JS');
 // Whole-project lexical namespace: never pick the last duplicate definition.
 for(const f of js){
  const ast=top(f.source,f.name);
  for(const n of ast){
   if(n.type==='FunctionDeclaration'){
    const name=n.id?.name;check(id(name)&&!names.has(name),'SYMBOL_COLLISION',name);
    names.add(name);known.add(name);out.set(name,{file:f.name,start:n.start,end:n.end,text:f.source.slice(n.start,n.end)});
    nodes.push({names:[name],node:n,text:f.source.slice(n.start,n.end)});
   }else if(n.type==='VariableDeclaration'){
    for(const d of n.declarations){
     check(d.id.type==='Identifier'&&!names.has(d.id.name),'SYMBOL_COLLISION',d.id.name);
     check(!safe||inert(d.init,known),'EFFECTFUL_INITIALIZER',f.name+':'+d.id.name);
     names.add(d.id.name);known.add(d.id.name);
    }
    nodes.push({names:n.declarations.map(d=>d.id.name),node:n,text:f.source.slice(n.start,n.end)});
   }else check(!safe||n.type==='EmptyStatement'||n.type==='ExpressionStatement'&&typeof n.directive==='string','EFFECTFUL_TOP_LEVEL',f.name+':'+n.type);
  }
  if(safe)for(const n of ast)walk(n,x=>{
   if((x.type==='CallExpression'||x.type==='NewExpression')&&['eval','Function'].includes(x.callee?.name))fail('DYNAMIC_CODE',f.name);
   if(x.type==='Identifier'&&x.name==='globalThis')fail('DYNAMIC_GLOBAL',f.name);
  });
 }
 check(allowReserved||![...names].some(n=>n.startsWith('__c2Release')||n.startsWith('_ownerC2Release')),'RESERVED_SYMBOL');
 return {functions:out,names,js,nodes};
}

function lexicalClosure(image,roots,helper){
 const byName=new Map();
 for(const n of image.nodes)for(const name of n.names)byName.set(name,n);
 const queue=[],picked=new Set();
 function add(name){const n=byName.get(name);if(n&&!picked.has(n)){picked.add(n);queue.push(n);}}
 function refs(n){walk(n,x=>{if(x.type==='Identifier')add(x.name)});}
 for(const name of roots){check(byName.has(name),'CLOSURE_ROOT',name);add(name);}
 if(helper)for(const n of top(helper,'rebind core'))refs(n);
 for(let i=0;i<queue.length;i++)refs(queue[i].node);
 // Conservative AST identifier closure; comments/string literals don't create
 // dependencies. Shared declaration initializers retain original source order.
 // No actual project reference can silently resolve to an older global.
 const chosen=image.nodes.filter(n=>picked.has(n)),included=chosen.flatMap(n=>n.names).sort();
 return {body:chosen.map(n=>n.text).join('\n;\n'),included,excluded:[...image.names].filter(n=>!included.includes(n)).sort()};
}

function overlayDecl(source,name){
 check(typeof source==='string','MISSING_OVERLAY',name);
 const s=lf(source),matches=top(s,name).filter(n=>n.type==='FunctionDeclaration'&&n.id?.name===name);
 check(matches.length===1,'OVERLAY_DECLARATION',name);
 return s.slice(matches[0].start,matches[0].end);
}
function manifestRows(manifest){
 const rows=manifest?.integratedSelection?.declarations,dependencies=manifest?.dependencies;
 check(manifest?.candidateOnly===true&&manifest.integratedSelection.requiresWholeMixedImage===true&&rows?.length===29&&Object.keys(dependencies||{}).length===52,'MANIFEST');
 const seen=new Set();for(const row of rows){
  check(id(row.name)&&!seen.has(row.name)&&hex(row.after)&&(row.before===null||hex(row.before))&&typeof row.overlay==='string','MANIFEST_ROW',row.name);
  seen.add(row.name);
 }
 check(rows.filter(x=>x.before!==null).length===12,'MANIFEST_COUNT');
 return {rows,dependencies};
}
export function verifyCandidateDeclarations(manifest,overlays){
 const {rows}=manifestRows(manifest);
 return rows.map(row=>{const code=overlayDecl(overlays[row.overlay],row.name);
  check(sha(code)===row.after,'AFTER_SHA',row.name);return {...row,code};
 });
}
export function compileC2Release({files,originalWitness,manifest,overlays,entries=RELEASE_ENTRIES,rawConsumerSha,rawCodeSha,rebindTemplate=null}){
 const old=normalized(files);check(same(fileWitness(old),originalWitness),'ORIGINAL_FILE_WITNESS');
 check(old.filter(f=>f.type==='JSON'&&f.name==='appsscript').length===1,'APP_MANIFEST');
 const original=project(old);if(rebindTemplate)check(!['_ownerRebindC15ConsumerGas734_','_confirmedC15Rebind734_','_ownerStagePreparedC15AndFenceGas734_'].some(n=>original.names.has(n)),'TEMPORARY_HELPER_PRESENT');
 const {rows,dependencies}=manifestRows(manifest),selected=verifyCandidateDeclarations(manifest,overlays),byFile=new Map(),add=[];
 for(const row of selected){
  const found=original.functions.get(row.name);
  if(row.before===null){check(!original.names.has(row.name),'NEW_COLLISION',row.name);add.push(row.code)}
  else{
   check(found&&sha(found.text)===row.before,'BEFORE_SHA',row.name);
   if(!byFile.has(found.file))byFile.set(found.file,[]);byFile.get(found.file).push({...found,code:row.code});
  }
 }
 const next=old.map(f=>{let source=f.source;for(const r of (byFile.get(f.name)||[]).sort((a,b)=>b.start-a.start))source=source.slice(0,r.start)+r.code+source.slice(r.end);return {...f,source}});
 const additionName='OwnerC2ReleaseSelected734';check(!old.some(f=>f.name===additionName),'NEW_FILE_COLLISION');
 next.push({name:additionName,type:'SERVER_JS',source:add.join('\n\n')+'\n'});
 const mixed=project(next);
 for(const row of rows)check(sha(mixed.functions.get(row.name)?.text||'')===row.after,'MIXED_SHA',row.name);
 for(const [name,dep] of Object.entries(dependencies)){
  check(hex(dep.sha)&&sha(mixed.functions.get(name)?.text||'')===dep.sha,'DEPENDENCY_SHA',name);
 }
 for(const [name,f] of original.functions)if(!rows.some(r=>r.name===name))
  check(sha(mixed.functions.get(name)?.text||'')===sha(f.text),'UNSELECTED_CHANGED',name);
 const entryNames=[...new Set([...entries,...rows.filter(r=>r.before!==null).map(r=>r.name)])].sort();
 check(entryNames.every(n=>id(n)&&original.functions.has(n)&&mixed.functions.has(n)),'ENTRY_CLOSURE');
 check(hex(rawConsumerSha)&&hex(rawCodeSha),'RAW_CONSUMER_CODE');
 const originalFiles=fileWitness(old),mixedFiles=fileWitness(next);
 const imageSha=sha(JSON.stringify([mixedFiles,rows.map(r=>[r.name,r.after]),Object.entries(dependencies).sort().map(([n,d])=>[n,d.sha])]));
 const factoryName='_ownerC2ReleaseBundle734_'+imageSha.slice(0,24)+'_';
 // All original names are LOCAL, including functions referenced indirectly
 // through unchanged callers. No top-level replacement or global registration.
 // Factory initialization is reviewed inert; its implementation isn't invoked
 // by loading the file, and it exposes no generic dispatch from the editor.
 const core=rebindTemplate?buildRebindCore(rebindTemplate,originalFiles):null;
 const closure=lexicalClosure(mixed,[...entryNames,...rows.map(r=>r.name),...Object.keys(dependencies),'_confirmedInstalledPorts_','_c2Transition734_','_c2CommitRoute734_'],core);
 const body=closure.body+(core?'\n;\n'+core:'');
 const exportList=entryNames.map(n=>JSON.stringify(n)+':'+n).join(',');
 const factory='function '+factoryName+'(__c2ReleaseBinding){\n'+body+
  '\nconst __c2ReleaseRawConsumer=_rollingPublicationConsumerSha734_;\n'+
  'const __c2ReleaseRawCode=_c2CodeSha734_;\n'+
  '_rollingPublicationConsumerSha734_=function(hash){const raw=__c2ReleaseRawConsumer(hash);if(raw!==__c2ReleaseBinding.rawConsumerSha)throw Error("C2_RELEASE_RAW_CONSUMER");return __c2ReleaseBinding.consumerSha;};\n'+
  'const __c2ReleaseOwnerRoute=function(env,cfg,phase,grantRef){const port=_confirmedInputGasPort_(cfg),ports=_confirmedInstalledPorts_(),props=PropertiesService.getScriptProperties();if(phase===\"PREVIEW\"&&grantRef===null)return _c2Transition734_(env,cfg,props,port,ports,null);if((phase===\"COMMIT\"||phase===\"ROLLBACK\")&&/^[a-f0-9]{64}$/.test(grantRef?.sha||\"\"))return _c2CommitRoute734_(env,cfg,props,port,ports,grantRef,phase===\"ROLLBACK\");throw Error(\"C2_RELEASE_ROUTE_PHASE\");};\n'+
  'return Object.freeze({entries:Object.freeze({'+exportList+'}),rawConsumer:__c2ReleaseRawConsumer,rawCode:__c2ReleaseRawCode,ownerRoute:__c2ReleaseOwnerRoute'+(core?',ownerOpenCore:_confirmedC15Rebind734_':'')+'});\n}';
 new vm.Script(factory,{filename:factoryName});
 const descriptor={releaseId:imageSha,factoryName,factorySha:sha(factory),rawConsumerSha,rawCodeSha,entries:entryNames,originalFiles,mixedFiles,
  manifestSha:sha(JSON.stringify([rows.map(r=>[r.name,r.before,r.after]),Object.entries(dependencies).sort().map(([n,d])=>[n,d.sha])])),dependencyNames:Object.keys(dependencies).sort(),selectedNames:rows.map(r=>r.name).sort(),closureNames:closure.included,excludedNames:closure.excluded,rebindCoreSha:core?sha(core):null,rebindTemplateSha:rebindTemplate?sha(lf(rebindTemplate)):null};
 return {descriptor,inactiveGs:factory+'\n',originalFiles,mixedFiles,
  // Private output: full original images are held by the operator, not committed.
  originalImage:old,mixedImage:next,rebindCore:core,changedFiles:[...byFile.keys()].sort(),newFile:additionName};
}
export function buildBridgeWrappers(descriptor,allNames){
 // A one-time bridge only; prior active release is never obtained by
 // redefining duplicate GAS globals. Replace exact declarations after fencing.
 const names=[...new Set(allNames||descriptor.entries)].sort();
 check(same(names,descriptor.entries),'BRIDGE_ENTRIES');
 return names.map(name=>'function '+name+'(...args){return _ownerC2ReleaseDispatch734_('+JSON.stringify(name)+',args);}').join('\n\n')+'\n';
}
export function descriptorBinding(descriptor,bridgeSha){
 check(hex(bridgeSha)&&hex(descriptor?.factorySha)&&hex(descriptor?.rawConsumerSha)&&hex(descriptor?.rawCodeSha)&&hex(descriptor?.releaseId)&&hex(descriptor?.manifestSha),'BINDING');
 return sha(JSON.stringify(['C2_RELEASE_BRIDGE_734',descriptor.releaseId,descriptor.factorySha,descriptor.rawConsumerSha,descriptor.rawCodeSha,descriptor.manifestSha,descriptor.entries,bridgeSha]));
}

export function buildRegistry(descriptors){
 check(Array.isArray(descriptors)&&descriptors.length>0&&descriptors.length<=8,'REGISTRY');
 const first=descriptors[0].entries,seen=new Set();
 for(const d of descriptors){
  check(d.entries&&same(first,d.entries)&&hex(d.releaseId)&&hex(d.factorySha)&&hex(d.rawConsumerSha)&&hex(d.rawCodeSha)&&hex(d.manifestSha)&&id(d.factoryName)&&!seen.has(d.releaseId),'REGISTRY_DESCRIPTOR');
  seen.add(d.releaseId);
 }
 const compact=d=>({releaseId:d.releaseId,factoryName:d.factoryName,factorySha:d.factorySha,rawConsumerSha:d.rawConsumerSha,
  rawCodeSha:d.rawCodeSha,manifestSha:d.manifestSha,entries:d.entries});
 const src='function _ownerC2ReleaseRegistry734_(){return [\n'+descriptors.map(d=>'{descriptor:'+JSON.stringify(compact(d))+',factory:'+d.factoryName+'}').join(',\n')+
  '\n];}\nfunction _ownerC2ReleaseWrappers734_(){return {'+first.map(n=>JSON.stringify(n)+':'+n).join(',')+'};}\n';
 new vm.Script(src);return src;
}

function oneReplace(s,re,newText,label){
 const matches=s.match(re);check(matches?.length===1,'TEMPLATE_DRIFT',label);return s.replace(re,()=>newText);
}
export function buildRebindCore(template,originalFiles){
 let core=overlayDecl(template,'_confirmedC15Rebind734_');
 // All named original files in canonical order, supplied from the independent
 // server reread; no hard-coded historical 3-file rollback witness.
 check(Array.isArray(originalFiles)&&originalFiles.length>0&&originalFiles.every(f=>hex(f.sha)),'ROLLBACK_INVENTORY');
 core=oneReplace(core,/if\(phase==='ROLLBACK'\)must\(same\(idle\.originalReadbackShas,\[[\s\S]*?\]\),'ROLLBACK_SOURCE_WITNESS'\);/g,
  "if(phase==='ROLLBACK')must(same(idle.originalReadbackShas,"+JSON.stringify(originalFiles.map(f=>f.sha))+
  "),'ROLLBACK_SOURCE_WITNESS');",'rollback inventory');
 return core;
}
export function buildBootstrap(bundle,bridgeSource){
 // Normalize once before AST offsets, file witnesses and both guard vectors.
 bridgeSource=lf(bridgeSource);
 check(bundle?.descriptor&&bundle?.rebindCore&&hex(bundle.descriptor.rebindCoreSha),'BOOTSTRAP_REBIND_CORE');
 const d=bundle.descriptor,wrappersText=buildBridgeWrappers(d),orig=project(bundle.originalImage),refs=new Map();
 for(const n of d.entries){const before=orig.functions.get(n),after=overlayDecl(wrappersText,n);
  check(before,'BOOTSTRAP_ENTRY',n);refs.set(n,{...before,code:after});
 }
 const bridgeNames=['_ownerC2ReleaseBridgeSha734_','_ownerC2ReleaseResolve734_','_ownerC2ReleaseDispatch734_','_ownerC2ReleaseProbe734_','_ownerC2ReleaseActive734_','_ownerC2ReleaseRoute734_'];
 const bridgeSha=sha(JSON.stringify([bridgeNames.map(n=>sha(overlayDecl(bridgeSource,n))),d.entries.map(n=>[n,sha(refs.get(n).code)])]));
 const bound=descriptorBinding(d,bridgeSha),registry=buildRegistry([d]);
 const newStage=[
  {name:'OwnerC2ReleaseInactive734_'+d.releaseId.slice(0,16),type:'SERVER_JS',source:bundle.inactiveGs},
  {name:'OwnerC2ReleaseBridge734',type:'SERVER_JS',source:bridgeSource+'\n'+registry}];
 check(newStage.every(s=>!bundle.originalImage.some(f=>f.name===s.name)),'STAGE_FILE_COLLISION');
 const staged=[...bundle.originalImage,...newStage];project(staged,{allowReserved:true});
 const changed=new Set([...refs.values()].map(r=>r.file));
 const final=bundle.originalImage.map(f=>{
  let source=f.source;for(const r of [...refs.values()].filter(r=>r.file===f.name).sort((a,b)=>b.start-a.start))
   source=source.slice(0,r.start)+r.code+source.slice(r.end);
  return {...f,source};
 }).concat(newStage);
 const after=project(final,{allowReserved:true}),before=project(staged,{allowReserved:true});
 const guards=[...before.functions.keys()].map(n=>[n,sha(before.functions.get(n).text),sha(after.functions.get(n)?.text||'')]);
 // Guard all operationally changed globals plus known semantic dependencies
 // and staged factory/module, not every unrelated function on each call.
 const clockNames=['_ownerLease734Renew_','ownerRefreshSingleWriterClock734','runConfirmedC15Dispatcher734','_refreshConfirmedC15Projection734_','runConfirmedPortableBackup2230','_runConfirmedScheduledBackup_','_makeConfirmedInstalledOwnerPorts_'];
 check(clockNames.every(n=>before.functions.has(n)&&after.functions.has(n)),'CLOCK_GUARDS');
 const guardNames=new Set([...d.entries,...d.dependencyNames,...d.selectedNames,...clockNames,...bridgeNames,d.factoryName,'_ownerC2ReleaseRegistry734_','_ownerC2ReleaseWrappers734_','_makeConfirmedPortfolioRuntime_']);
 const selectedGuards=[...guardNames].sort().map(n=>[n,before.functions.has(n)?sha(before.functions.get(n).text):null,after.functions.has(n)?sha(after.functions.get(n).text):null]);
 check(before.functions.has('_makeConfirmedPortfolioRuntime_'),'RUNTIME_GUARD');
 return {consumerSha:bound,bridgeSha,stagedImage:staged,bootstrapImage:final,rollbackImage:staged,
  originalFiles:fileWitness(bundle.originalImage),stagedFiles:fileWitness(staged),bootstrapFiles:fileWitness(final),
  // Exact prior files are restored; the dormant staged file remains inert.
  // New files are explicitly recorded and may only be cleaned on approval.
  changedFiles:[...changed].sort(),codeGuards:selectedGuards,clockGuards:guards.filter(([n])=>clockNames.includes(n))};
}
export function buildOwnerBootstrapHelper(template,bundle,boot){
 check(bundle.rebindCore&&sha(bundle.rebindCore)===bundle.descriptor.rebindCoreSha&&sha(lf(template))===bundle.descriptor.rebindTemplateSha,'BOOTSTRAP_REBIND_CORE');
 let outer=overlayDecl(template,'_ownerRebindC15ConsumerGas734_'),stage=overlayDecl(template,'_ownerStagePreparedC15AndFenceGas734_');
 const row=([name,before,after])=>'[typeof '+name+"==='function'?"+name+':null,'+JSON.stringify(before)+','+JSON.stringify(after)+']';
 outer=oneReplace(outer,/ const code=\[[\s\S]*?\n \];/g,' const code=[\n  '+boot.codeGuards.map(row).join(',\n  ')+'\n ];','code guards');
 outer=oneReplace(outer,/if\(code\.some\(row=>sha\(row\[0\]\)!==row\[column\]\)\|\|\s*sha\(_makeConfirmedPortfolioRuntime_\)!=='[a-f0-9]{64}'\)throw Error\('REBIND_CODE'\);/g,
  "if(code.some(row=>sha(row[0])!==row[column]))throw Error('REBIND_CODE');",'runtime guard');
 outer=oneReplace(outer,/ const guards=\[[\s\S]*?\n \];/g,' const guards=[\n  '+boot.clockGuards.map(row).join(',\n  ')+'\n ];','clock guards');
 outer=oneReplace(outer,/const clockFence=guards\.every\(\(\[fn,d\]\)=>sha\(fn\)===d\)\?env\.hash\(guards\.map\(r=>r\[1\]\)\.join\('\/'\)\):null;/g,
  "const clockFence=guards.every(r=>sha(r[0])===r[column])?env.hash(guards.map(r=>r[1]+':'+r[2]).join('/')):null;",'clock fence');
 // Move port creation after exact global guard verification. The OPEN core
 // runs wholly inside the verified inactive factory, not through a closed
 // public wrapper or a temporarily weakened gate. Other phases use original.
 outer=oneReplace(outer,/ const input=_confirmedInputGasPort_\(cfg\),authority=_makeConfirmedInputAuthority_\(input,cfg\);/g,'','old ports');
 outer=oneReplace(outer,/ return env\.withUserLock\(\(\)=>_confirmedC15Rebind734_\(env,cfg,input,authority,phase,grantRef,idleRef,operationSha,priorClockRaw,resultMode,clockFence\)\);/g,
  " const opened=phase==='OPEN'?_readJointCashRecord734_(env,cfg,grantRef,'c15-consumer-rebind-734'):null;\n"+
  " if(opened&&opened.consumerSha!=="+JSON.stringify(boot.consumerSha)+")throw Error('C2_RELEASE_BOOTSTRAP_GRANT');\n"+
  " const chosen=opened?_ownerC2ReleaseResolve734_(env,opened.consumerSha,_ownerC2ReleaseRegistry734_(),_ownerC2ReleaseWrappers734_()):null;\n"+
  " const input=chosen?chosen.release.entries._confirmedInputGasPort_(cfg):_confirmedInputGasPort_(cfg),authority=chosen?chosen.release.entries._makeConfirmedInputAuthority_(input,cfg):_makeConfirmedInputAuthority_(input,cfg);\n"+
  " const core=chosen?chosen.release.ownerOpenCore:_confirmedC15Rebind734_;\n"+
  " if(typeof core!=='function'||sha(core)!==sha(_confirmedC15Rebind734_))throw Error('C2_RELEASE_BOOTSTRAP_CORE');\n"+
  " return env.withUserLock(()=>core(env,cfg,input,authority,phase,grantRef,idleRef,operationSha,priorClockRaw,resultMode,clockFence));",'open routing');
 const source=outer+'\n\n'+bundle.rebindCore+'\n\n'+stage+'\n\n'+renderOwnerOperatorContract734()+'\n'+lf(readFileSync(new URL('./confirmed-c2-operator-adapter734.gs.txt',import.meta.url),'utf8'));new vm.Script(source);return source;
}
