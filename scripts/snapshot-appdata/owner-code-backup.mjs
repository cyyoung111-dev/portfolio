// Exact source backup transport for the authorized owner. No provider writes.
// The artifact contains encrypted source only; the receiving private key never
// enters GitHub, its logs, or a workflow input.
import {createHash,createPublicKey,createPrivateKey,randomBytes,publicEncrypt,privateDecrypt,createCipheriv,createDecipheriv,constants} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {inspectOperatingAppDataStage} from './production-stage-plan.mjs';
import {buildRuntimeWire} from './runtime-wire.mjs';

const schema='SNAPSHOT_EXACT_OWNER_CODE_PAIR_V1';
const sha=x=>createHash('sha256').update(x).digest('hex');
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{15,180}$/.test(x);
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const require=(ok,reason)=>{if(!ok)throw Error('OWNER_CODE_BACKUP_'+reason);};
const bytes=(x,max)=>{
 require(typeof x==='string'&&x.length>0&&x.length<=max&&/^[A-Za-z0-9_-]+$/.test(x),'ENCODING');
 const b=Buffer.from(x,'base64url');require(b.toString('base64url')===x,'ENCODING');return b;
};
const rsa=k=>k.asymmetricKeyType==='rsa'&&k.asymmetricKeyDetails?.modulusLength>=2048&&k.asymmetricKeyDetails.modulusLength<=4096;
const pairFiles=files=>{
 require(Array.isArray(files)&&files.length>=2&&files.length<=3,'FILE_SET');
 require(files.every(f=>f&&typeof f.name==='string'&&typeof f.type==='string'&&typeof f.source==='string'&&f.source.length<=8*1024*1024)&&
   new Set(files.map(f=>f.name)).size===files.length,'FILE_SHAPE');
 return files.map(({name,type,source})=>({name,type,source})).sort((a,b)=>a.name.localeCompare(b.name));
};
export function exactOwnerCodePair(pair){
 require(pair?.version===376,'VERSION');
 const editor=pairFiles(pair.editor),published=pairFiles(pair.published);
 require(editor.length===3&&published.length===2&&editor.some(f=>f.name==='SnapshotMaintenanceOps'&&f.type==='SERVER_JS')&&
   !published.some(f=>f.name==='SnapshotMaintenanceOps'),'FILE_SET');
 return {version:pair.version,editor,published};
}
export const exactOwnerPairSha=pair=>sha(JSON.stringify(exactOwnerCodePair(pair)));
export function readOwnerRecipient(encoded){
 const der=bytes(encoded,2048),key=createPublicKey({key:der,type:'spki',format:'der'});
 require(rsa(key)&&key.export({type:'spki',format:'der'}).equals(der),'RECIPIENT');
 return {key,recipientSha:sha(der)};
}
const aad=recipientSha=>Buffer.from(schema+':'+recipientSha);
export function sealOwnerCodePair({project,deployment,pair,recipient}){
 require(id(project)&&id(deployment)&&recipient?.key&&rsa(recipient.key)&&hex(recipient.recipientSha)&&
   sha(recipient.key.export({type:'spki',format:'der'}))===recipient.recipientSha,'TARGET');
 const exact=exactOwnerCodePair(pair),pairSha=exactOwnerPairSha(exact);
 const data=JSON.stringify({schema,project,deployment,pairSha,pair:exact});
 const key=randomBytes(32),iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
 cipher.setAAD(aad(recipient.recipientSha));
 const ciphertext=Buffer.concat([cipher.update(data,'utf8'),cipher.final()]);
 const encoded=x=>x.toString('base64url');
 return {schema,recipientSha:recipient.recipientSha,
  encryptedKey:encoded(publicEncrypt({key:recipient.key,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},key)),
  iv:encoded(iv),tag:encoded(cipher.getAuthTag()),ciphertext:encoded(ciphertext)};
}
export function openOwnerCodePair(envelope,privateKey,expectedPairSha){
 require(envelope?.schema===schema&&hex(envelope.recipientSha)&&hex(expectedPairSha),'ENVELOPE');
 const key=createPrivateKey(privateKey),pub=createPublicKey(key);
 require(rsa(pub)&&sha(pub.export({type:'spki',format:'der'}))===envelope.recipientSha,'RECIPIENT_MISMATCH');
 const secret=privateDecrypt({key,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},bytes(envelope.encryptedKey,1024));
 const iv=bytes(envelope.iv,32),tag=bytes(envelope.tag,32);
 require(secret.length===32&&iv.length===12&&tag.length===16,'ENVELOPE');
 const cipher=createDecipheriv('aes-256-gcm',secret,iv);cipher.setAAD(aad(envelope.recipientSha));cipher.setAuthTag(tag);
 const raw=Buffer.concat([cipher.update(bytes(envelope.ciphertext,44*1024*1024)),cipher.final()]);
 const data=JSON.parse(raw.toString('utf8'));
 require(data.schema===schema&&id(data.project)&&id(data.deployment)&&data.pairSha===expectedPairSha&&
   exactOwnerPairSha(data.pair)===expectedPairSha,'PAIR_MISMATCH');
 return {project:data.project,deployment:data.deployment,pair:exactOwnerCodePair(data.pair),pairSha:data.pairSha};
}
// The owner can open the sealed backup on its private computer. Verify the
// pinned live baseline again and keep the exact API source strings intact.
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const [mode,encrypted,privateKeyFile,output,expectedPairSha]=process.argv.slice(2);
  require(mode==='open'&&encrypted&&privateKeyFile&&output&&hex(expectedPairSha),'ARGUMENTS');
  const data=openOwnerCodePair(JSON.parse(readFileSync(encrypted,'utf8')),readFileSync(privateKeyFile),expectedPairSha);
  inspectOperatingAppDataStage({...data.pair,source:buildRuntimeWire().source});
  const serialized=JSON.stringify(data);
  writeFileSync(output,serialized,{flag:'wx',mode:0o600,flush:true});
  require(readFileSync(output,'utf8')===serialized,'READBACK');
  console.log(JSON.stringify({status:'EXACT_OWNER_CODE_PAIR_SAVED',pairSha:data.pairSha,version:376,financialWrites:0}));
 }catch(e){console.error(/^OWNER_CODE_BACKUP_[A-Z_]+$/.test(e?.message??'')?e.message:'OWNER_CODE_BACKUP_UNVERIFIED');process.exitCode=1;}
}
