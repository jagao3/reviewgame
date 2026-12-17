import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {Store} from '../lib/store.js';
import {procedural} from '../lib/generator.js';
test('署名付き保存データは同じ接続キーでのみ復元でき、既存データを上書きしない',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'forge-restore-'));
 const old=process.env.SAVE_SECRET;process.env.SAVE_SECRET='test-secret-must-be-at-least-thirty-two-characters';
 try {
  const a=new Store(path.join(root,'old')),created=a.create('召喚士');a.tx(()=>{a.add(created.user,procedural());created.user.tickets=7;a.save(created.user);});
  const backup=a.backup(created.token);
  const b=new Store(path.join(root,'new'));
  assert.equal(b.restore('a'.repeat(64),backup),null);
  assert.equal(b.restore(created.token,backup.slice(0,-1)+(backup.endsWith('a')?'b':'a')),null);
  const u=b.restore(created.token,backup);assert.equal(u.id,created.user.id);assert.equal(u.tickets,7);assert.equal(u.boxCount,1);
  u.tickets=1;b.save(u);assert.equal(b.restore(created.token,backup).tickets,1);
 }finally{if(old===undefined)delete process.env.SAVE_SECRET;else process.env.SAVE_SECRET=old;fs.rmSync(root,{recursive:true,force:true});}
});
