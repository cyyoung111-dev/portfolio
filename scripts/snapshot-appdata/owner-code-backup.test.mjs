import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {exactOwnerPairSha,readOwnerRecipient,sealOwnerCodePair,openOwnerCodePair} from './owner-code-backup.mjs';
import {ownerCodePairReceipt} from './dormant-owner-port.mjs';

const keys=generateKeyPairSync('rsa',{modulusLength:2048});
const privateKey=keys.privateKey.export({type:'pkcs8',format:'pem'});
const recipient=readOwnerRecipient(keys.publicKey.export({type:'spki',format:'der'}).toString('base64url'));
const manifest=(source)=>({name:'appsscript',type:'JSON',source});
const server={name:'Code',type:'SERVER_JS',source:'// private fixture source\r\nfunction test() {} \n'};
const owner={name:'SnapshotMaintenanceOps',type:'SERVER_JS',source:'// exact fixture owner\n'};
const pair={version:376,editor:[owner,server,manifest('{\r\n  "dependencies": {"fixture": true}\n}\n')],
 published:[server,manifest('{"webapp":{"fixture":true}}\n')]};
const context={project:'fixture-owner-project',deployment:'fixture-web-deployment',pair,recipient};

test('sealed transport preserves exact source, both manifests and canonical owner receipt',()=>{
 const pairSha=exactOwnerPairSha(pair);
 assert.equal(pairSha,ownerCodePairReceipt(pair));
 const sealed=sealOwnerCodePair(context);
 assert.ok(!JSON.stringify(sealed).includes('private fixture source'));
 assert.ok(!JSON.stringify(sealed).includes('dependencies'));
 assert.equal(sealed.recipientSha,recipient.recipientSha);
 const restored=openOwnerCodePair(sealed,privateKey,pairSha);
 assert.equal(restored.project,context.project);
 assert.equal(restored.deployment,context.deployment);
 assert.deepEqual(restored.pair.editor.find(f=>f.name==='appsscript'),pair.editor.find(f=>f.name==='appsscript'));
 assert.deepEqual(restored.pair.published.find(f=>f.name==='appsscript'),pair.published.find(f=>f.name==='appsscript'));
 assert.equal(restored.pair.editor.find(f=>f.name==='Code').source,server.source);
 assert.equal(restored.pairSha,pairSha);
 assert.notEqual(sealOwnerCodePair(context).ciphertext,sealed.ciphertext);
});

test('wrong recipient, ciphertext tamper, wrong pair receipt and noncanonical input cannot open',()=>{
 const sealed=sealOwnerCodePair(context),pairSha=exactOwnerPairSha(pair);
 const other=generateKeyPairSync('rsa',{modulusLength:2048});
 assert.throws(()=>openOwnerCodePair(sealed,other.privateKey.export({type:'pkcs8',format:'pem'}),pairSha),/RECIPIENT_MISMATCH/);
 const tampered=Buffer.from(sealed.ciphertext,'base64url');tampered[0]^=1;
 assert.throws(()=>openOwnerCodePair({...sealed,ciphertext:tampered.toString('base64url')},privateKey,pairSha));
 assert.throws(()=>openOwnerCodePair(sealed,privateKey,'a'.repeat(64)),/PAIR_MISMATCH/);
 assert.throws(()=>readOwnerRecipient('not a public key'));
 assert.throws(()=>readOwnerRecipient(keys.publicKey.export({type:'spki',format:'der'}).toString('base64url')+'='));
});

test('missing owner helper, extra published helper and wrong version fail closed',()=>{
 assert.throws(()=>sealOwnerCodePair({...context,pair:{...pair,editor:pair.published}}),/FILE_SET/);
 assert.throws(()=>sealOwnerCodePair({...context,pair:{...pair,published:[...pair.published,owner]}}),/FILE_SET/);
 assert.throws(()=>sealOwnerCodePair({...context,pair:{...pair,version:377}}),/VERSION/);
});
