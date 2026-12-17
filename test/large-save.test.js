import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {Readable} from 'node:stream';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {Store} from '../lib/store.js';
import {procedural} from '../lib/generator.js';

test('Ver.2.1のArena JSONからSQLiteにデータを維持して移行する',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'forge-migrate-'));
 let s;
 try{
  const token=randomBytes(32).toString('hex'),key=createHash('sha256').update(token).digest('hex'),m=procedural(),pending=procedural();
  const user={id:randomUUID(),name:'旧ユーザー',tickets:123,box:[m],party:[m.id],pending:[pending],initial:false,stats:{bossWins:5,cpuWins:1,pvpWins:2,draws:3,summons:51},created:1};
  fs.writeFileSync(path.join(dir,'arena.json'),JSON.stringify({users:{[key]:user},aiUsage:{date:'',count:0}}));
  s=new Store(dir);const u=s.byToken(token);assert.equal(u.boxCount,1);assert.equal(u.tickets,123);assert.deepEqual(s.team(u),[m]);assert.deepEqual(u.pending,[pending]);assert.deepEqual(u.stats,user.stats);
  u.tickets=200;s.save(u);s.close();s=new Store(dir);assert.equal(s.byToken(token).tickets,200);assert.equal(s.userCount(),1);
 }finally{s?.close();fs.rmSync(dir,{recursive:true,force:true});}
});

test('大容量引き継ぎの署名・改ざん拒否・既存データ維持',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'forge-large-save-')),old=process.env.SAVE_SECRET;
 process.env.SAVE_SECRET='large-save-test-secret-kept-unmodified';
 const a=new Store(path.join(dir,'a')),b=new Store(path.join(dir,'b')),c=a.create('大容量');
 try{
  a.tx(()=>{for(let i=0;i<201;i++)a.add(c.user,procedural());c.user.party=[a.all(c.user)[0].id];c.user.tickets=123;a.save(c.user);});
  assert.equal(a.backup(c.token),null);
  const chunks=[...a.exportLines(c.token)];
  const tampered=[...chunks];tampered[1]=tampered[1].replace(/"hp":\d+/,'"hp":999999');
  await assert.rejects(b.importStream(c.token,Readable.from(tampered)),/署名/);
  assert.equal(b.userCount(),0);
  await assert.rejects(b.importStream(c.token,Readable.from(chunks.slice(0,-1))),/途中/);
  const u=await b.importStream(c.token,Readable.from(chunks));assert.equal(u.boxCount,201);assert.equal(u.tickets,123);assert.deepEqual(a.all(c.user),b.all(u));assert.deepEqual(b.team(u),a.team(c.user));
  u.tickets=999;b.save(u);assert.equal((await b.importStream(c.token,Readable.from(chunks))).tickets,999);
 }finally{a.close();b.close();if(old===undefined)delete process.env.SAVE_SECRET;else process.env.SAVE_SECRET=old;fs.rmSync(dir,{recursive:true,force:true});}
});
