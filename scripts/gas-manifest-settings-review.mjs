// Offline review only. This module does not deploy or grant a bypass.
import {createHash} from 'node:crypto';
const exactSheets={userSymbol:'Sheets',version:'v4',serviceId:'sheets'};
const fingerprint=s=>createHash('sha256').update(s).digest('hex');
const failure=code=>({status:'BLOCKED',reason:code,deployAuthorized:false});
const byteSource=s=>s.replace(/\r\n/g,'\n');

// JSON.parse would silently overwrite duplicate manifest keys. Tokenize the
// already valid JSON and track property identities (including escaped keys).
function strict(s){
 if(typeof s!=='string'||s.length<2||s.length>65536)throw Error('MANIFEST_SIZE_OR_TYPE');
 const value=JSON.parse(s);
 let i=0;
 const ws=()=>{while(i<s.length&&/[\x20\t\r\n]/.test(s[i]))i++;};
 const readString=()=>{const start=i++;for(;i<s.length;i++){if(s[i]==='\\'){i++;continue;}if(s[i]==='"'){i++;return JSON.parse(s.slice(start,i));}}throw Error('MANIFEST_SYNTAX');};
 function visit(depth){
  if(depth>40)throw Error('MANIFEST_DEPTH');
  ws();const ch=s[i];
  if(ch==='{'){
   i++;ws();const seen=new Set();
   while(s[i]!=='}'){
    ws();const k=readString();
    if(seen.has(k))throw Error('DUPLICATE_MANIFEST_KEY');
    if(['__proto__','prototype','constructor'].includes(k))throw Error('UNSAFE_MANIFEST_KEY');
    seen.add(k);ws();i++;visit(depth+1);ws();if(s[i]!==',')break;i++;
   }i++;
  }else if(ch==='['){
   i++;ws();while(s[i]!==']'){visit(depth+1);ws();if(s[i]!==',')break;i++;}i++;
  }else if(ch==='"'){readString();}
  else{
   const start=i;
   while(i<s.length&&!/[\x20\t\r\n,\]}]/.test(s[i]))i++;
   const atom=s.slice(start,i);
   if(/^[\d-]/.test(atom)&&
      (!/^(?:0|-?[1-9][0-9]*)$/.test(atom)||!Number.isSafeInteger(Number(atom))))
     throw Error('MANIFEST_UNSUPPORTED_NUMBER');
  }
 }
 visit(0);ws();
 if(i!==s.length||!value||Array.isArray(value)||typeof value!=='object')throw Error('MANIFEST_ROOT');
 return value;
}
function stable(v){
 if(Array.isArray(v))return '['+v.map(stable).join(',')+']';
 if(v&&typeof v==='object')return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}';
 return JSON.stringify(v);
}
export function fingerprintCanonicalManifest(source) {
 return fingerprint(stable(strict(source)));
}
const same=(x,y)=>stable(x)===stable(y);
const obj=x=>x&&typeof x==='object'&&!Array.isArray(x);
const referencesSheets=x=>obj(x)&&(String(x.userSymbol||'').toLowerCase()==='sheets'||String(x.serviceId||'').toLowerCase()==='sheets');
function adv(v){
 if(v.dependencies===undefined)return [];
 if(!obj(v.dependencies))throw Error('MANIFEST_DEPENDENCIES_INVALID');
 const x=v.dependencies.enabledAdvancedServices;
 if(x===undefined)return [];
 if(!Array.isArray(x)||!x.every(s=>obj(s)&&typeof s.userSymbol==='string'&&typeof s.serviceId==='string'&&typeof s.version==='string'))
  throw Error('MANIFEST_ADVANCED_SERVICES_INVALID');
 if(new Set(x.map(z=>z.userSymbol.toLowerCase())).size!==x.length||
    new Set(x.map(z=>z.serviceId.toLowerCase())).size!==x.length)throw Error('MANIFEST_ADVANCED_SERVICE_DUPLICATE');
 return x;
}
export function assessSheetsDependencyOnly({publishedSource,headSource,expectedPublishedSha,expectedHeadSha}={}){
 let published,head,a,b;
 try{published=strict(publishedSource);head=strict(headSource);a=adv(published);b=adv(head);}
 catch(e){return failure(/^[A-Z_]+$/.test(e.message)?e.message:'MANIFEST_PARSE_FAILED');}
 const publishedSha=fingerprint(byteSource(publishedSource)),headSha=fingerprint(byteSource(headSource));
 if(publishedSha!==expectedPublishedSha||headSha!==expectedHeadSha)return failure('IMMUTABLE_SOURCE_PAIR_UNVERIFIED');
 if(same(published,head))return {status:byteSource(publishedSource)===byteSource(headSource)?'NO_MANIFEST_CHANGE':'FORMATTING_ONLY_REVIEW',
   sheetsV4AlreadyPresent:a.some(x=>same(x,exactSheets)),deployAuthorized:false};
 if(a.some(referencesSheets))return failure('EXISTING_SHEETS_SERVICE_DIFF_NOT_ADDITION');
 if(b.filter(referencesSheets).length!==1||!b.some(s=>same(s,exactSheets)))return failure('NOT_EXACT_SHEETS_V4_ADDITION');
 const rebuilt=structuredClone(head), rest=b.filter(s=>!referencesSheets(s));
 const oldDeps=published.dependencies;
 if(oldDeps?.enabledAdvancedServices===undefined){if(rest.length)return failure('OTHER_SERVICE_CHANGES');delete rebuilt.dependencies.enabledAdvancedServices;}
 else{rebuilt.dependencies.enabledAdvancedServices=rest;}
 if(oldDeps===undefined&&!Object.keys(rebuilt.dependencies).length)delete rebuilt.dependencies;
 if(!same(rebuilt,published))return failure('UNRELATED_MANIFEST_CHANGE');
 return {status:'EXACT_SHEETS_V4_ADDITION_REVIEW_ONLY',addedService:'Sheets v4',
   unchanged:{oauthScopes:true,webapp:true,runtime:true,timezone:true,otherDependencies:true},
   publishedSha,headSha,deployAuthorized:false};
}
