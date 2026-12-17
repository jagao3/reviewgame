import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {Store,BOX_LIMIT} from '../lib/store.js';
import {procedural} from '../lib/generator.js';

test('API: 初回10連・上限200000・削除・オンライン対戦・ボス報酬', {timeout:90000},async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'forge-api-'));
 const db=new Store(dir);
 const strong=db.create('ボス検証');
 strong.user.initial=false;strong.user.tickets=0;
 const superMon={...procedural(),hp:100000,atk:100000,spd:9999,passive:{type:'none',power:0,name:'なし',description:'なし'},passives:[],skills:[]};
 const full=db.create('BOX検証'),cross=db.create('旧上限検証');
 const sample={name:'テストモンスター',species:'竜',rank:'通常',hp:100,atk:20,spd:10,elements:[],weaknesses:[],words:[],skills:[],passives:[]};
 const oldId='00000000-0000-4000-8000-000000000000';
 db.tx(()=>{
   db.add(strong.user,superMon);strong.user.party=[superMon.id];db.save(strong.user);
   full.user.initial=false;full.user.tickets=2;full.user.inventory.clone=2;
   for(let i=0;i<BOX_LIMIT;i++)db.add(full.user,{...sample,id:'00000000-0000-4000-8000-'+i.toString(16).padStart(12,'0')});
   full.user.party=[oldId];db.save(full.user);
   cross.user.initial=false;cross.user.tickets=1;
   for(let i=0;i<50;i++)db.add(cross.user,procedural());db.save(cross.user);
 });db.close();
 const port=31350+Math.floor(Math.random()*1000);
 const seeded='let s=7631;Math.random=()=>((s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296);';
 const child=spawn(process.execPath,['--import','data:text/javascript,'+encodeURIComponent(seeded),'server.js'],{env:{...process.env,PORT:String(port),DATA_DIR:dir,OPENAI_API_KEY:''},stdio:['ignore','pipe','pipe']});
 try{
  const ready=await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw Error('server exited');})]);assert.match(String(ready[0]),/running/);
  async function req(p,token='',body){
    const r=await fetch('http://127.0.0.1:'+port+'/api/'+p,{headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)})});
    const data=await r.json();return {status:r.status,data};
  }
  const newA=(await req('guest','',{name:'Alice'})).data;
  const newB=(await req('guest','',{name:'Bob'})).data;
  const catalog=(await req('catalog',newA.token)).data;assert.equal(catalog.count,384);assert.equal(new Set(catalog.cards.map(c=>c.id)).size,384);
  for(const player of [newA,newB]){
    assert.equal(player.user.tickets,10);assert.equal((await req('summon',player.token,{count:1})).status,400);
    const r=(await req('summon',player.token,{count:10})).data;
    assert.equal(r.user.tickets,0);assert.equal(r.user.box.length,10);assert.equal(r.user.party.length,5);assert.equal(r.generated.length,10);
    assert.equal((await req('party',player.token,{ids:r.user.box.slice(0,6).map(m=>m.id)})).status,400);
  }
  const crossed=(await req('summon',cross.token,{count:1})).data;assert.equal(crossed.user.boxCount,51);assert.equal(crossed.user.pending.length,0);
  const pg=(await req('box?page=4000&q='+encodeURIComponent('テストモンスター'),full.token)).data;assert.equal(pg.total,BOX_LIMIT);assert.equal(pg.items.length,50);assert.equal(pg.page,4000);
  let f=(await req('summon',full.token,{count:1})).data;assert.equal(f.user.boxCount,BOX_LIMIT);assert.equal(f.user.pending.length,1);assert.equal(f.user.box.length,0);assert.equal(f.user.partyMons[0].id,oldId);
  f=(await req('discard',full.token,{id:f.user.pending[0].id})).data;assert.equal(f.user.pending.length,0);assert.equal(f.user.boxCount,BOX_LIMIT);
  f=(await req('summon',full.token,{count:1})).data;const newId=f.user.pending[0].id;
  f=(await req('discard',full.token,{id:oldId})).data;assert.equal(f.user.boxCount,BOX_LIMIT);assert.ok(!f.user.party.includes(oldId));assert.equal(f.user.pending.length,0);
  const newest=(await req('box?page=1',full.token)).data;assert.equal(newest.items[0].id,newId);
  f=(await req('delete',full.token,{id:newId})).data;assert.equal(f.user.boxCount,BOX_LIMIT-1);
  const copyId=pg.items[0].id;
  let copy=await req('item/use',full.token,{item:'clone',id:copyId});assert.equal(copy.status,200);assert.equal(copy.data.user.boxCount,BOX_LIMIT);
  copy=await req('item/use',full.token,{item:'clone',id:copyId});assert.equal(copy.status,200);assert.equal(copy.data.user.boxCount,BOX_LIMIT);assert.equal(copy.data.user.pending.length,1);
  const discarded=await req('discard',full.token,{id:copy.data.user.pending[0].id});assert.equal(discarded.data.user.boxCount,BOX_LIMIT);assert.equal(discarded.data.user.pending.length,0);
  const q=(await req('queue',newA.token,{})).data;assert.equal(q.queue,true);
  const matched=(await req('queue',newB.token,{})).data;assert.equal(matched.battleStatus,'active');
  const ba=(await req('battle',newA.token)).data.battle,bb=(await req('battle',newB.token)).data.battle;assert.equal(ba.id,bb.id);assert.notEqual(ba.self,bb.self);
  const wrong=ba.isTurn?newB:newA;assert.equal((await req('action',wrong.token,{battleId:ba.id,version:ba.version,skill:0,target:'x'})).status,400);
  const turn=ba.isTurn?newA:newB,view=ba.isTurn?ba:bb;
  const action=(await req('action',turn.token,{battleId:view.id,version:view.version,skill:0,target:view.skills[0].targets[0]}));assert.equal(action.status,200);
  assert.equal((await req('action',turn.token,{battleId:view.id,version:view.version,skill:0,target:view.skills[0].targets[0]})).status,409);
  await req('forfeit',newA.token,{});assert.equal((await req('battle',newB.token)).data.battle.winner,bb.self);
  await req('leave',newA.token,{});await req('leave',newB.token,{});
  const room=(await req('room',newA.token,{})).data.room;assert.ok(room);assert.equal((await req('join',newB.token,{code:room})).data.battleStatus,'active');
  await req('forfeit',newB.token,{});
  const boss=await req('start',strong.token,{mode:'boss'});assert.equal(boss.status,200);
  const bv=(await req('battle',strong.token)).data.battle;assert.equal(bv.isTurn,true);
  const result=(await req('action',strong.token,{battleId:bv.id,version:bv.version,skill:0,target:bv.skills[0].targets[0]})).data;
  assert.equal(result.battle.status,'finished');assert.equal(result.user.tickets,3);assert.equal(result.battle.reward,3);
  assert.equal((await req('battle',strong.token)).data.user.tickets,3);
  const persisted=new Store(dir).byToken(strong.token);assert.equal(persisted.tickets,3);
  const html=await fetch('http://127.0.0.1:'+port+'/');assert.equal(html.status,200);assert.match(await html.text(),/MONSTER FORGE/);
 }finally{child.kill();await once(child,'exit').catch(()=>{});fs.rmSync(dir,{recursive:true,force:true});}
});
