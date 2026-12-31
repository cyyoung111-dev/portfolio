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
