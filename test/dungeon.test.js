import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {Readable} from 'node:stream';
import {randomUUID} from 'node:crypto';
import {Store,BOX_LIMIT} from '../lib/store.js';
import {normalizeMonster,procedural} from '../lib/generator.js';
import {ITEMS,REWARD_SLOTS,rewardOffer,rollReward,newDungeon,phaseInfo,boostDungeonEnemy,dungeonEnemies,settleDungeon,applyItem} from '../lib/dungeon.js';

test('全抽選点10,000個：大当たり3%・通常42%・アイテム55%、大当たり401整数の均等抽選範囲',()=>{
 const freq={};
 for(let n=0;n<10000;n++){
  let count=0;const r=rollReward((min,max)=>count++===0?n:min);
  freq[r.key]=(freq[r.key]||0)+1;
  if(r.kind==='tickets')assert.ok(r.amount>=1&&r.amount<=500);
 }
 for(const slot of REWARD_SLOTS)assert.equal(freq[slot.key],slot.weight,slot.key);
 assert.equal(freq.jackpot,300);assert.equal(freq.tickets,2700);assert.equal(freq.tickets_medium,1000);assert.equal(freq.tickets_large,400);assert.equal(freq.tickets_rare,100);
 assert.equal(Object.values(ITEMS).reduce((a,i)=>a+i.weight,0),5500);
 const amounts=new Set();for(let amount=100;amount<=500;amount++){
  let count=0;const r=rollReward((min,max)=>{if(count++===0){assert.equal(min,0);assert.equal(max,10000);return 0;}assert.deepEqual([min,max],[100,501]);return amount;});amounts.add(r.amount);
 }
 assert.equal(amounts.size,401);
 const end=rollReward((min,max)=>max-1);assert.equal(end.key,'clone');
 let cursor=0;
 for(const slot of REWARD_SLOTS){
  if(Number.isInteger(slot.min)){
   for(const amount of [slot.min,slot.max]){
    let count=0;const r=rollReward((min,max)=>{if(count++===0)return cursor;assert.deepEqual([min,max],[slot.min,slot.max+1]);return amount;});
    assert.equal(r.key,slot.key);assert.equal(r.amount,amount);
   }
  }
  cursor+=slot.weight;
 }
 const expected=REWARD_SLOTS.filter(r=>Number.isInteger(r.min)).reduce((n,r)=>n+r.weight/10000*(r.min+r.max)/2,0);
 assert.ok(Math.abs(expected-12.905)<1e-10);
});
test('深層ほど通常チケットが増え、100〜500枚は全フェーズ3%、階層主に追加アイテム',()=>{
 let lastExpected=0;
 for(const phase of [1,2,5,10,19,20,40,100]){
  const offer=rewardOffer(phase),freq={};
  const expected=offer.slots.filter(s=>s.min).reduce((n,s)=>n+(s.min+s.max)/2*s.weight/10000,0);
  assert.ok(expected>=lastExpected-1e-10);lastExpected=expected;
  assert.equal(offer.slots.reduce((n,s)=>n+s.weight,0),10000);
  assert.equal(offer.slots.filter(s=>s.min).reduce((n,s)=>n+s.weight,0),4500);
  for(let n=0;n<10000;n++){
   let i=0;const r=rollReward((min,max)=>i++===0?n:min,phase);
   freq[r.key]=(freq[r.key]||0)+1;
   if(r.kind==='item')assert.equal(r.amount,offer.itemQuantity);
   if(phase%5===0){assert.ok(ITEMS[r.bonus.item]);assert.equal(r.bonus.amount,offer.bonusQuantity);}
   else assert.equal(r.bonus,undefined);
  }
  for(const slot of offer.slots)assert.equal(freq[slot.key],slot.weight);
  assert.equal(freq.jackpot,300);
 }
 assert.deepEqual([1,5,10,20,40].map(p=>rewardOffer(p).itemQuantity),[1,2,3,4,5]);
 assert.deepEqual([1,5,10,20,40].map(p=>rewardOffer(p).bonusQuantity),[0,1,1,2,3]);
 for(let n=100;n<=500;n++){
  let calls=0;const r=rollReward((min,max)=>{if(calls++===0)return 0;if(calls===2){assert.deepEqual([min,max],[100,501]);return n;}return min;},40);
  assert.equal(r.amount,n);assert.equal(r.bonus.amount,3);
 }
});
test('階層主の通常報酬と追加報酬を一度だけ保存（同種アイテムも加算）',()=>{
 const u={tickets:7,dungeon:newDungeon()},d=u.dungeon;d.phase=20;d.status='fighting';d.attemptId='trial';
 const b={id:'trial',dungeonRunId:d.id,dungeonPhase:20,status:'finished',winner:0};
 const r=settleDungeon(u,b,(_rng,phase)=>rollReward((min,max)=>max-1,phase));
 assert.equal(r.item,'clone');assert.equal(r.amount,4);assert.deepEqual(r.bonus,{item:'clone',amount:2});assert.equal(u.inventory.clone,6);
 assert.equal(r.odds.jackpot,300);assert.equal(r.odds.tickets,900);assert.equal(u.tickets,7);
 assert.equal(d.phase,21);assert.equal(settleDungeon(u,b,()=>{throw Error('second roll')}),null);assert.equal(u.inventory.clone,6);
 d.phase=25;d.status='fighting';d.attemptId='lose';
 assert.equal(settleDungeon(u,{...b,id:'lose',dungeonPhase:25,winner:1},()=>{throw Error('lost')}),null);
 assert.equal(u.inventory.clone,6);
});
test('序盤3〜4体、フェーズ5以降5体、5フェーズごとに階層主',async()=>{
 for(const phase of [1,2,5,8,10,50,200]){
  const info=phaseInfo(phase),enemies=await dungeonEnemies(phase);
  assert.ok(enemies.length>=info.minEnemies&&enemies.length<=info.maxEnemies&&enemies.length<=5);
  assert.equal(Boolean(enemies[0].boss),phase%5===0);
  assert.ok(enemies.every(m=>m.skills.some(s=>s.type==='combo')&&m.hp>=1&&m.atk>=1));
 }assert.ok(phaseInfo(8).hpScale>phaseInfo(1).hpScale);
});
test('ダンジョン専用強化：敵のHP/ATK/SPD・階層主・深層の上限、元個体を変更しない',()=>{
 const fixture={name:'試験',hp:200,atk:50,spd:100,skills:[{name:'試験技'}]};
 const p1=phaseInfo(1),p5=phaseInfo(5),p10=phaseInfo(10),end=phaseInfo(1000000);
 assert.deepEqual([p1.minEnemies,p1.maxEnemies],[3,4]);
 assert.deepEqual([phaseInfo(3).minEnemies,phaseInfo(3).maxEnemies],[4,5]);
 assert.deepEqual([p5.minEnemies,p5.maxEnemies],[5,5]);
 assert.deepEqual([p1.hpScale,p1.atkScale,p1.spdScale],[2,1.5,1.1]);
 const first=boostDungeonEnemy(fixture,p1);
 assert.deepEqual([first.hp,first.atk,first.spd],[400,75,110]);
 const normal=boostDungeonEnemy(fixture,p5),boss=boostDungeonEnemy(fixture,p5,true);
 assert.deepEqual([normal.hp,normal.atk,normal.spd],[760,111,126]);
 assert.deepEqual([boss.hp,boss.atk,boss.spd],[1520,178,151]);
 assert.equal(boss.name,'階層主：試験');assert.equal(boss.boss,true);assert.equal(normal.boss,undefined);
 assert.ok(p10.hpScale>p5.hpScale&&p10.atkScale>p5.atkScale&&p10.spdScale>p5.spdScale);
 assert.deepEqual([end.hpScale,end.atkScale,end.spdScale],[500,200,10]);
 for(const k of ['hpScale','atkScale','spdScale'])assert.ok(phaseInfo(201)[k]>phaseInfo(200)[k]);
 assert.deepEqual([fixture.hp,fixture.atk,fixture.spd],[200,50,100]);assert.deepEqual(boss.skills,fixture.skills);
});
test('フェーズの報酬は一回だけ付与され、敗北や再送では報酬を追加しない',()=>{
 const u={tickets:0},d=newDungeon();u.dungeon=d;d.status='fighting';d.attemptId='first';
 const b={id:'first',dungeonRunId:d.id,dungeonPhase:1,status:'finished',winner:0};
 const r=settleDungeon(u,b,()=>({kind:'tickets',key:'jackpot',amount:500}));
 assert.equal(r.amount,500);assert.equal(u.tickets,500);assert.equal(d.phase,2);assert.equal(d.status,'ready');
 assert.equal(u.dungeonStats.bestPhase,1);assert.equal(settleDungeon(u,b,()=>{throw Error('must not roll again')}),null);assert.equal(u.tickets,500);
 d.status='fighting';d.attemptId='second';const next={...b,id:'second',dungeonPhase:2};
 settleDungeon(u,next,()=>({kind:'item',key:'clone',item:'clone',amount:1}));assert.equal(u.inventory.clone,1);assert.equal(d.phase,3);
 d.status='fighting';d.attemptId='third';const lost={...b,id:'third',dungeonPhase:3,winner:1};
 settleDungeon(u,lost,()=>{throw Error('loss must not roll')});assert.equal(d.status,'defeated');assert.equal(d.cleared,2);assert.equal(u.inventory.clone,1);assert.equal(u.tickets,500);
});
test('6種アイテム：技の交換/再抽選・特性・速度・属性・複製、所有権・個体ID・基礎HP/ATKを検証',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mf-items-')),db=new Store(dir);
 const owner=db.create('A'),other=db.create('B'),u=owner.user;
 const m=normalizeMonster({name:'テストA',species:'竜',spd:50,skills:[{name:'A技',type:'damage',target:'enemy',power:200}],passives:[]});
 const n=normalizeMonster({name:'テストB',species:'狼',spd:70,skills:[{name:'B技',type:'heal',target:'self',power:80}]});
 const outsider=procedural();
 const use=d=>db.tx(()=>{const r=applyItem(db,u,d);db.save(u);return r;});
 try{
  db.tx(()=>{db.add(u,m);db.add(u,n);db.add(other.user,outsider);db.save(other.user);for(const k of Object.keys(ITEMS))u.inventory[k]=1;db.save(u);});
  assert.throws(()=>use({item:'skill_swap',id:m.id,slot:0,otherId:outsider.id,otherSlot:0}),/所有/);
  assert.throws(()=>use({item:'skill_swap',id:m.id,slot:12,otherId:n.id,otherSlot:0}),/選択/);
  assert.equal(db.byId(u.id).inventory.skill_swap,1);
  use({item:'skill_swap',id:m.id,slot:0,otherId:n.id,otherSlot:0});
  assert.deepEqual(db.get(u,m.id).skills[0],n.skills[0]);assert.deepEqual(db.get(u,n.id).skills[0],m.skills[0]);
  assert.throws(()=>use({item:'skill_swap',id:m.id,slot:0,otherId:n.id,otherSlot:0}),/ありません/);
  use({item:'skill_reroll',id:m.id,slot:0});assert.equal(db.get(u,m.id).skills[0].type,'combo');
  use({item:'trait_reroll',id:m.id,slot:0});assert.equal(db.get(u,m.id).passives[0].type,'script');
  use({item:'speed_reroll',id:m.id});assert.notEqual(db.get(u,m.id).spd,50);
  use({item:'element_reroll',id:m.id});assert.ok(db.get(u,m.id).elements.length>=1&&db.get(u,m.id).weaknesses.length>=1);
  const before=db.get(u,m.id),clone=use({item:'clone',id:m.id}).changed[0];assert.notEqual(clone.id,m.id);assert.equal(u.boxCount,3);
  assert.deepEqual(clone.skills,before.skills);assert.deepEqual(clone.passives,before.passives);assert.equal(clone.hp,m.hp);assert.equal(clone.atk,m.atk);
  const after=db.get(u,m.id);assert.equal(after.hp,m.hp);assert.equal(after.atk,m.atk);assert.equal(after.id,m.id);
  for(const k of Object.keys(ITEMS))assert.equal(db.byId(u.id).inventory[k],0);
 }finally{db.close();fs.rmSync(dir,{recursive:true,force:true});}
});
test('引き継ぎファイルにダンジョン記録・獲得報酬・アイテムと変更済みカードが保存される',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mf-dungeon-backup-')),oldSecret=process.env.SAVE_SECRET;
 process.env.SAVE_SECRET='unchanged-fixture-secret-only-for-testing';
 const a=new Store(path.join(dir,'a')),b=new Store(path.join(dir,'b')),c=new Store(path.join(dir,'c'));
 try{
  const {token,user:u}=a.create('継承テスト'),m=procedural();
  a.tx(()=>{a.add(u,m);u.party=[m.id];u.dungeon=newDungeon();u.inventory.skill_reroll=2;
   u.dungeon.phase=5;u.dungeon.status='fighting';u.dungeon.attemptId='battle';
   settleDungeon(u,{id:'battle',dungeonRunId:u.dungeon.id,dungeonPhase:5,status:'finished',winner:0},()=>({key:'jackpot',kind:'tickets',amount:311,bonus:{item:'clone',amount:1}}));
   applyItem(a,u,{item:'skill_reroll',id:m.id,slot:0});a.save(u);
  });
  const restored=b.restore(token,a.backup(token));assert.deepEqual(restored.inventory,u.inventory);assert.deepEqual(restored.dungeon,u.dungeon);assert.deepEqual(restored.dungeonStats,u.dungeonStats);assert.equal(restored.tickets,u.tickets);assert.deepEqual(a.all(u),b.all(restored));
  const big=await c.importStream(token,Readable.from([...a.exportLines(token)]));assert.deepEqual(big.inventory,u.inventory);assert.deepEqual(big.dungeon,u.dungeon);assert.deepEqual(a.all(u),c.all(big));
 }finally{a.close();b.close();c.close();if(oldSecret===undefined)delete process.env.SAVE_SECRET;else process.env.SAVE_SECRET=oldSecret;fs.rmSync(dir,{recursive:true,force:true});}
});
test('ダンジョンHTTP: フェーズ勝利と次フェーズ進行、報酬再取得不可、アイテム、停止後に未クリアの階層を再開',{timeout:90000},async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mf-dungeon-api-')),port=35900+Math.floor(Math.random()*500);
 const db=new Store(dir),player=db.create('迷宮テスト'),u=player.user;
 const make=()=>({...procedural(),hp:100000,atk:100000,spd:9999,passives:[],passive:{type:'none'},skills:[{name:'全体試験攻撃',type:'damage',target:'enemies',power:1000,cooldown:0,description:'試験'}]});
 const ms=Array.from({length:5},make);
 db.tx(()=>{u.initial=false;u.tickets=0;u.inventory.skill_swap=1;for(const m of ms)db.add(u,m);u.party=ms.map(m=>m.id);db.save(u);});db.close();
 let child;
 const startServer=async()=>{child=spawn(process.execPath,['server.js'],{env:{...process.env,PORT:String(port),DATA_DIR:dir,OPENAI_API_KEY:'',SAVE_SECRET:'fixture-secret-same-across-restarts'},stdio:['ignore','pipe','pipe']});const r=await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw Error('server exit')})]);assert.match(String(r[0]),/running/);};
 const stopServer=async()=>{if(child){const old=child;child=null;const exited=once(old,'exit');old.kill();await exited;}};
 const req=async(p,d)=>{const r=await fetch('http://127.0.0.1:'+port+'/api/'+p,{headers:{Authorization:'Bearer '+player.token,'Content-Type':'application/json'},...(d===undefined?{}:{method:'POST',body:JSON.stringify(d)})});return {status:r.status,data:await r.json()};};
 try{
  await startServer();
  let result=await req('start',{mode:'dungeon'});assert.equal(result.status,200);assert.equal((await req('battle')).data.battle.dungeonPhase,1);
  let last;
  for(let i=0;i<120;i++){
   last=(await req('battle')).data;
   if(last.battle.status==='finished')break;
   if(last.battle.isTurn){const sk=last.battle.skills.find(x=>x.index===1&&!x.blocked&&!x.remaining&&x.targets.length)||last.battle.skills[0];await req('action',{battleId:last.battle.id,version:last.battle.version,skill:sk.index,target:sk.targets[0]});}
   else await new Promise(r=>setTimeout(r,350));
  }
  assert.equal(last.battle.status,'finished');assert.equal(last.battle.winner,0);
  const reward=last.user.dungeon.lastReward;assert.equal(reward.phase,1);assert.equal(last.user.dungeon.phase,2);assert.equal(last.dungeonOffer.phase,2);assert.equal(last.dungeonOffer.slots.find(s=>s.key==='tickets').weight,2600);assert.equal(reward.odds.tickets,2700);assert.equal(last.user.dungeonStats.totalClears,1);
  const again=(await req('battle')).data;assert.equal(again.user.dungeon.lastReward.id,reward.id);assert.equal(again.user.dungeonStats.totalClears,1);assert.equal(again.user.tickets,last.user.tickets);assert.deepEqual(again.user.inventory,last.user.inventory);
  const swap=await req('item/use',{item:'skill_swap',id:ms[0].id,slot:0,otherId:ms[1].id,otherSlot:0});assert.equal(swap.status,200);
  result=await req('start',{mode:'dungeon'});assert.equal(result.status,200);const phase2=(await req('battle')).data;assert.equal(phase2.battle.dungeonPhase,2);
  // With this durable fixture, stop an unfinished fight; if opening effects won it,
  // verify its durable reward and start another phase before stopping.
  for(let i=0;i<5;i++){const active=(await req('battle')).data.battle;if(active.status!=='finished')break;assert.equal(active.winner,0);result=await req('start',{mode:'dungeon'});assert.equal(result.status,200);}
  const current=(await req('state')).data;assert.equal(current.user.dungeon.status,'fighting');
  const inBattle=await req('item/use',{item:'skill_reroll',id:ms[0].id,slot:0});assert.equal(inBattle.status,409);
  await stopServer();await startServer();
  const recovered=(await req('state')).data;assert.equal(recovered.user.dungeon.phase,current.user.dungeon.phase);assert.equal(recovered.user.dungeon.status,'ready');assert.equal(recovered.user.dungeon.interrupted,true);assert.equal(recovered.user.dungeonStats.totalClears,current.user.dungeonStats.totalClears);assert.equal(recovered.user.tickets,current.user.tickets);
  const retire=await req('dungeon/retire',{});assert.equal(retire.status,200);assert.equal(retire.data.user.dungeon.status,'retired');
  const newRun=await req('start',{mode:'dungeon'});assert.equal(newRun.status,200);assert.equal((await req('battle')).data.battle.dungeonPhase,1);
 }finally{await stopServer();fs.rmSync(dir,{recursive:true,force:true});}
});
