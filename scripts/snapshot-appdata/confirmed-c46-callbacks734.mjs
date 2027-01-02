// Offline only. Input declarations are the exact approved private sources.
// Do not substitute repository snapshots for a missing owner callback.
import {createHash} from 'node:crypto';
import {Script} from 'node:vm';
const sha=s=>createHash('sha256').update(s).digest('hex');
const roles={runConfirmedC15Dispatcher734:'DISPATCH',runConfirmedPortableBackup2230:'BACKUP',ownerRefreshSingleWriterClock734:'CONTROL'};
export function compileC46Callbacks(original,expected){
 const out={};
 for(const [name,role] of Object.entries(roles)){
  const text=original[name],privateName='_c46Original'+role+'734_';
  if(typeof text!=='string'||expected[name]!==sha(text)||!text.startsWith('function '+name+'(')||
   new RegExp(name+'\\s*\\(').test(text.slice(text.indexOf('(')))||text.includes(privateName))throw Error('C46_CALLBACK_SOURCE');
  const prior=text.replace('function '+name+'(','function '+privateName+'(');
  const code=prior+'\nfunction '+name+'(event){return _c46Callback734_("'+role+'",event,'+privateName+');}';
  new Script(code);
  out[name]={code,sha:sha(code),oldSha:expected[name],original:text};
 }
 return out;
}
export function reverseC46Callbacks(current,bundle){
 const originals={};
 for(const name of Object.keys(roles)){
  const item=bundle[name];
  if(sha(current[name])!==item.sha||sha(item.original)!==item.oldSha)throw Error('C46_CALLBACK_DRIFT');
  originals[name]=item.original;
 }
 return originals;
}

// Actual private originals and the exact live consumer declaration are
// supplied offline by the approved source capture, not repository guesses.
export function compileC46TransitionHooks(original,expected,consumer,expectedConsumerSha,runtimeSha){
 if(typeof consumer!=='string'||sha(consumer)!==expectedConsumerSha||
    !consumer.startsWith('function _rollingPublicationConsumerSha734_(')||!/^[a-f0-9]{64}$/.test(runtimeSha))throw Error('C46_HOOK_CONSUMER');
 const old="typeof runConfirmedC15Dispatcher734==='function'?runConfirmedC15Dispatcher734:'C15_ENTRY_MISSING'";
 const next="_c46LegacyDispatcherSource734_(hash)";
 if(consumer.split(old).length!==2||consumer.includes(next))throw Error('C46_HOOK_CONSUMER_SHAPE');
 const callbacks=compileC46Callbacks(original,expected),patched=consumer.replace(old,next),bindings={};
 for(const [name,role] of Object.entries(roles)){
  const item=callbacks[name],privateName='_c46Original'+role+'734_';
  const originalRenamed=original[name].replace('function '+name+'(','function '+privateName+'(');
  const wrapper='function '+name+'(event){return _c46Callback734_("'+role+'",event,'+privateName+');}';
  bindings[role]={name,privateName,originalSha:expected[name],renamedSha:sha(originalRenamed),wrapperSha:sha(wrapper),combinedSha:item.sha};
 }
 const manifest={schema:'C46_EXACT_HOOK_BUNDLE_V1',runtimeSha,callbacks:bindings,consumerOriginalSha:expectedConsumerSha,consumerSha:sha(patched)};
 // This helper returns the exact original economic consumer declaration.
 // It validates both actual wrapper and original function, no toString spoof.
 const support=`function _c46TransitionHookManifest734_(){return ${JSON.stringify(manifest)};}
function _c46TransitionHookRuntimeSha734_(hash){return hash(String(_ownerC46Runtime734_)+'\\n'+String(_c46Callback734_)+'\\n');}
function _c46LegacyDispatcherSource734_(hash){
 const m=_c46TransitionHookManifest734_().callbacks.DISPATCH,actual=typeof runConfirmedC15Dispatcher734==="function"?String(runConfirmedC15Dispatcher734):null;
 if(actual&&hash(actual)===m.originalSha)return actual;
 if(!actual||hash(actual)!==m.wrapperSha||typeof _c46OriginalDISPATCH734_!=="function")throw Error("C46_LEGACY_DISPATCHER_DRIFT");
 const renamed=String(_c46OriginalDISPATCH734_),old=renamed.replace("function "+m.privateName+"(","function "+m.name+"(");
 if(hash(renamed)!==m.renamedSha||hash(old)!==m.originalSha)throw Error("C46_LEGACY_DISPATCHER_DRIFT");return old;
}
`;
 new Script(support+'\n'+patched+'\n'+Object.values(callbacks).map(x=>x.code).join('\n'));
 return {manifest,support,supportSha:sha(support),consumer:{code:patched,sha:sha(patched),original:consumer,oldSha:expectedConsumerSha},callbacks};
}
export function reverseC46TransitionHooks(current,bundle){
 if(sha(current.support)!==bundle.supportSha||sha(current.consumer)!==bundle.consumer.sha||
    sha(bundle.consumer.original)!==bundle.consumer.oldSha)throw Error('C46_HOOK_DRIFT');
 return {consumer:bundle.consumer.original,callbacks:reverseC46Callbacks(current.callbacks,bundle.callbacks)};
}
