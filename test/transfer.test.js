import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {Store,publicUser} from '../lib/store.js';
import {normalizeMonster} from '../lib/generator.js';
import {signLegacy} from '../tools/sign-legacy-save.js';
const secret='administrator-keeps-this-stable-secret-for-migration-test';
const legacyMonster=()=>{const m=normalizeMonster({name:'Ver.1 雷竜',species:'竜',elements:['雷'],weaknesses:['水'],words:['雷','竜'],spd:72,skills:[{name:'雷撃',type:'damage',target:'enemy',power:200,cooldown:2}],passive:{type:'low_hp',power:25,name:'逆境'},lore:'古いセーブの個体'});delete m.rank;delete m.passives;return m;};
async function start(dir,secret,port){
 const p=spawn(process.execPath,['server.js'],{env:{...process.env,PORT:String(port),DATA_DIR:dir,OPENAI_API_KEY:'',SAVE_SECRET:secret},stdio:['ignore','pipe','pipe']});
 try{const [line]=await Promise.race([once(p.stdout,'data'),once(p,'exit').then(()=>{throw Error('サーバー起動失敗');})]);assert.match(String(line),/running/);}catch(e){p.kill();throw e;}
 return {p,async stop(){if(p.exitCode!==null)return;const exited=once(p,'exit');p.kill();await exited;},async req(url,token='',body){
  const r=await fetch('http://127.0.0.1:'+port+'/api/'+url,{headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)})});
  return {status:r.status,data:await r.json()};
 }};
}
test('旧版データをエクスポート→同じサーバーと空のサーバーへインポート→改ざん拒否', {timeout:15000},async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'forge-transfer-')),dir1=path.join(root,'old'),dir2=path.join(root,'new');
 const db=new Store(dir1),a=db.create('旧版召喚士'),m=legacyMonster();
 db.add(a.user,m);a.user.party=[m.id];a.user.tickets=17;a.user.initial=false;a.user.stats={pvpWins:6,cpuWins:4,bossWins:9,draws:2,summons:30};db.save(a.user);
 const port=32500+Math.floor(Math.random()*500);let srv;
 try{
  srv=await start(dir1,secret,port);
  const exp=await srv.req('transfer/export',a.token);assert.equal(exp.status,200);assert.equal(exp.data.format,'monster-forge-transfer-v1');assert.equal(exp.data.token,a.token);assert.ok(exp.data.backup);
  assert.equal((await srv.req('transfer/export','bad')).status,401);
  const importBody={format:exp.data.format,backup:exp.data.backup};
  const same=await srv.req('transfer/import',a.token,importBody);assert.equal(same.data.restored,false);assert.deepEqual(same.data.user,publicUser(a.user,db));
  await srv.stop();srv=await start(dir2,secret,port);
  const tamper=exp.data.backup.slice(0,-1)+(exp.data.backup.endsWith('a')?'b':'a');
  assert.equal((await srv.req('transfer/import',a.token,{...importBody,backup:tamper})).status,401);
  assert.equal((await srv.req('transfer/import','a'.repeat(64),importBody)).status,401);
  assert.equal((await srv.req('transfer/import',a.token,{format:'monster-forge-legacy-v1',backup:exp.data.backup})).status,400);
  const recovered=await srv.req('transfer/import',a.token,importBody);assert.equal(recovered.status,200);assert.equal(recovered.data.restored,true);assert.deepEqual(recovered.data.user,publicUser(a.user,db));assert.equal(recovered.data.user.box[0].skills[0].name,'雷撃');
  assert.equal((await srv.req('name',a.token,{name:'最新の名前'})).status,200);
  const repeat=await srv.req('transfer/import',a.token,importBody);assert.equal(repeat.data.user.name,'最新の名前');assert.equal(repeat.data.restored,false);
  assert.equal(new Store(dir2).userCount(),1);
  await srv.stop();srv=await start(dir2,'',port);
  const noSecret=await srv.req('transfer/export',a.token);assert.equal(noSecret.data.backup,null);
  const keyOnly=await srv.req('transfer/import',a.token,{format:'monster-forge-transfer-v1',backup:null});assert.equal(keyOnly.status,200);assert.equal(keyOnly.data.user.name,'最新の名前');
  await srv.stop();srv=await start(path.join(root,'lost-without-secret'),'',port);
  assert.equal((await srv.req('transfer/import',a.token,{format:'monster-forge-transfer-v1',backup:null})).status,401);
 }finally{if(srv)await srv.stop();fs.rmSync(root,{recursive:true,force:true});}
});
test('管理者の旧版未署名エクスポート変換は個体ID・能力・編成・チケットを保持する',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'forge-legacy-'));const oldSecret=process.env.SAVE_SECRET;
 try{
  const db=new Store(path.join(root,'old')),a=db.create('旧版'),m=legacyMonster();
  db.add(a.user,m);a.user.party=[m.id];a.user.tickets=38;a.user.initial=false;a.user.stats.summons=30;
  const legacy={format:'monster-forge-legacy-v1',token:a.token,user:publicUser(a.user,db)};
  const converted=signLegacy(legacy,secret);assert.equal(converted.token,a.token);
  process.env.SAVE_SECRET=secret;
  const newDb=new Store(path.join(root,'new'));const restored=newDb.restore(a.token,converted.backup);
  assert.deepEqual(publicUser(restored,newDb),publicUser(a.user,db));
  const forged=structuredClone(legacy);forged.user.box[0].hp=999999;
  assert.throws(()=>signLegacy(forged,secret),/HP・ATK/);
  assert.throws(()=>signLegacy(legacy,'weak'),/32文字/);
 }finally{if(oldSecret===undefined)delete process.env.SAVE_SECRET;else process.env.SAVE_SECRET=oldSecret;fs.rmSync(root,{recursive:true,force:true});}
});

test('大容量ファイルをHTTPでダウンロードし、別サーバーへ引き継ぐ',{timeout:15000},async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'forge-stream-http-')),dir1=path.join(root,'old'),dir2=path.join(root,'new'),port=34000+Math.floor(Math.random()*500);
 let srv;
 try{
  const db=new Store(dir1),a=db.create('大容量ユーザー');
  db.tx(()=>{for(let i=0;i<201;i++)db.add(a.user,legacyMonster());a.user.party=[db.all(a.user)[0].id];a.user.tickets=55;db.save(a.user);});db.close();
  srv=await start(dir1,secret,port);
  const exp=await srv.req('transfer/export',a.token);assert.equal(exp.data.large,true);assert.equal(exp.data.backup,null);
  const headers={Authorization:'Bearer '+a.token},url='http://127.0.0.1:'+port+'/api/transfer/';
  const download=await fetch(url+'download',{headers});assert.equal(download.status,200);assert.match(download.headers.get('content-type'),/ndjson/);const file=await download.arrayBuffer();
  await srv.stop();srv=await start(dir2,secret,port);
  const response=await fetch(url+'import-stream',{headers:{...headers,'Content-Type':'application/x-ndjson'},method:'POST',body:file});const data=await response.json();
  assert.equal(response.status,200);assert.equal(data.user.boxCount,201);assert.equal(data.user.tickets,55);assert.equal(data.user.partyMons.length,1);assert.equal(data.restored,true);
  const list=await srv.req('box?page=5',a.token);assert.equal(list.data.total,201);assert.equal(list.data.items.length,1);
 }finally{if(srv)await srv.stop();fs.rmSync(root,{recursive:true,force:true});}
});
