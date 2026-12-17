import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {Readable} from 'node:stream';
import {CATALOG} from '../lib/catalog.js';
import {EFFECTS,CONDITIONS,TRIGGERS,normalizeCombo,normalizeScript} from '../lib/chaos.js';
import {generate,catalogMonster,catalogPreview,chaosProcedural,baseStats,normalizeMonster} from '../lib/generator.js';
import {createBattle,act,autoAct,battleView,attackStat,availableSkills,targetsFor,PHENOMENA} from '../lib/battle.js';
import {Store} from '../lib/store.js';
const combo=(name,steps,target='enemy')=>({type:'combo',name,target,cooldown:0,steps});
const step=(effect,target,power=1,more={})=>({effect,target,power,chance:100,condition:'always',repeat:1,...more});
const script=(trigger,steps,more={})=>({type:'script',name:'試験特性',trigger,limit:2,chance:100,steps,...more});
const make=(name,more={})=>({...normalizeMonster({name,species:'竜',spd:10,...more}),hp:400,atk:50});
const btl=(a,c)=>createBattle({mode:'pvp',players:['a','b'],teams:[a,c],names:['A','B']});
function controlled(fn,v=0){const old=Math.random;Math.random=()=>v;try{return fn();}finally{Math.random=old;}}
test('384種類の図鑑ID・名前・固有技が一意で、すべて実際の生成対象',()=>{
 assert.equal(CATALOG.length,384);assert.equal(new Set(CATALOG.map(c=>c.id)).size,384);assert.equal(new Set(CATALOG.map(c=>c.name)).size,384);
 assert.equal(new Set(CATALOG.map(c=>c.signature)).size,384);
 for(const c of CATALOG){
  const a=catalogMonster(c),b=catalogMonster(c);
  assert.equal(a.catalogId,c.id);assert.equal(a.name,c.name);assert.equal(a.skills[0].name,c.signature);
  assert.equal(a.skills[0].steps.length,3);assert.equal(a.skills[0].type,'combo');assert.equal(a.passives[0].type,'script');
  assert.deepEqual({hp:a.hp,atk:a.atk},baseStats(c.name));assert.deepEqual({hp:a.hp,atk:a.atk},{hp:b.hp,atk:b.atk});assert.notEqual(a.id,b.id);
  assert.ok(a.skills.length<=6&&a.passives.length<=3);
  for(const st of a.skills[0].steps){assert.ok(EFFECTS[st.effect]);assert.ok(EFFECTS[st.effect].targets.includes(st.target));}
 }
 assert.equal(catalogPreview().length,384);
 const wild=chaosProcedural();assert.equal(wild.skills[0].type,'combo');assert.equal(wild.passives[0].type,'script');
});
test('連鎖技は条件・確率・複数対象・反復を順番どおり処理',()=>{
 const a=make('A',{spd:250,skills:[combo('三段崩壊',[step('shield','selected',100),step('detonate','selected',200,{condition:'target_shield'}),step('pierce','all_enemies',20,{repeat:2}),step('pierce','selected',999,{condition:'self_low'})])]}),c=make('C'),d=make('D');
 const b=btl([a],[c,d]),m=b.sides[0].mons[0],x=b.sides[1].mons[0],y=b.sides[1].mons[1];
 controlled(()=>act(b,0,1,x.uid));assert.equal(x.hp,160);assert.equal(y.hp,360);assert.equal(x.shield,0);assert.equal(m.hp,400);
 assert.match(b.logs.join('\n'),/バリアが爆発/);
 const p=btl([make('P',{spd:250,skills:[combo('確率',[step('pierce','selected',300,{chance:1})]) ]})],[c]);
 controlled(()=>act(p,0,1,'1-0'),.99);assert.equal(p.sides[1].mons[0].hp,400);
});
test('6種類の特性トリガーと回数制限、死亡後復活',()=>{
 // Battle-start, turn-start, and after-skill all fire; damaged and ally-death react to actual battle events.
 const a=make('A',{spd:250,passives:[script('start',[step('shield','self',70)],{limit:1}),script('turn_start',[step('buff_atk','self',10)],{limit:1}),script('after_skill',[step('pierce','selected',20)],{limit:1})]});
 const d=make('D',{spd:5,passives:[script('damaged',[step('heal','self',10)],{limit:1}),script('death',[step('revive','fallen_ally',20)],{limit:1})]});
 const c=make('C',{spd:1,passives:[script('ally_death',[step('buff_atk','self',33)],{limit:1})]});
 const b=btl([a],[d,c]),m=b.sides[0].mons[0],n=b.sides[1].mons[0],friend=b.sides[1].mons[1];
 assert.equal(m.shield,70);assert.equal(m.atkBuff,10);act(b,0,0,n.uid);assert.equal(n.hp,330); // 60 + 20 damage, once heal 10
 assert.equal(m.scriptCounts[2],1);assert.equal(n.scriptCounts[0],1);
 b.actor=m.uid;m.cooldowns={};n.hp=1;controlled(()=>act(b,0,0,n.uid));assert.equal(n.hp,20);assert.equal(n.scriptCounts[1],1);assert.equal(friend.atkBuff,33);
 b.actor=m.uid;m.cooldowns={};n.hp=1;controlled(()=>act(b,0,0,n.uid));assert.equal(n.hp,0);assert.equal(friend.atkBuff,33);
});
test('全組合せプリミティブを実戦で実行可能（33種類）',()=>{
 assert.equal(Object.keys(EFFECTS).length,33);
 for(const [effect,r] of Object.entries(EFFECTS)){
  const target=r.targets.includes('selected')?'selected':r.targets[0];
  const a=make('A',{spd:250,skills:[combo('実行 '+effect,[step(effect,target,Math.min(r.max,80))],target==='selected'?'enemy':'self')]}),friend=make('F'),enemy=make('E',{spd:5});
  const b=btl([a,friend],[enemy]);if(target.startsWith('fallen'))b.sides[0].mons[1].hp=0;
  b.sides[1].mons[0].shield=20;
  const m=b.sides[0].mons[0],s=availableSkills(m,b)[1],t=targetsFor(b,m,s)[0];assert.ok(t,effect);
  controlled(()=>assert.doesNotThrow(()=>act(b,0,1,t.uid),effect));
  assert.ok(b.logs.some(str=>str.includes('実行 '+effect)),effect);
  for(const t of b.sides.flatMap(s=>s.mons))assert.ok(Number.isFinite(t.hp)&&t.hp>=0&&t.hp<=t.maxHp,effect);
 }
 assert.equal(Object.keys(CONDITIONS).length,9);assert.equal(Object.keys(TRIGGERS).length,6);
 assert.equal(Object.keys(PHENOMENA).length-1,22);
});
test('悪意のある・異常な生成データを安全な最大値に制限する',()=>{
 const c=normalizeCombo({type:'combo',name:'超暴走',target:'nobody',cooldown:-9,steps:[step('pierce','not a target',1e100,{chance:900,repeat:100,condition:'eval(code)'}),step('eval','self',999),...Array(10).fill(step('expand','self',1e6))]});
 assert.equal(c.target,'enemy');assert.equal(c.cooldown,0);assert.ok(c.steps.length<=4);assert.equal(c.steps[0].power,850);assert.equal(c.steps[0].repeat,3);assert.equal(c.steps[0].condition,'always');assert.equal(c.steps[0].chance,100);assert.ok(!c.steps.some(s=>s.effect==='eval'));
 const p=normalizeScript({trigger:'unknown',limit:Infinity,chance:300,steps:[step('copy','selected'),step('extra_turn','self'),step('shield','self',1)]});assert.equal(p.trigger,'turn_start');assert.equal(p.limit,2);assert.equal(p.steps.length,1);
});
test('反応が連鎖しても停止する：240試合の5対5ランダムCPU対戦',()=>{
 const old=Math.random;let seed=813213;Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 try{
  for(let i=0;i<240;i++){
   const team=()=>Array.from({length:5},()=>Math.random()<.85?catalogMonster(CATALOG[Math.floor(Math.random()*CATALOG.length)]):chaosProcedural());
   const b=btl(team(),team());let steps=0;
   while(b.status==='active'&&steps++<2200){
    assert.ok(b.actor);autoAct(b,Number(b.actor[0]));
    for(const t of b.sides.flatMap(s=>s.mons)){assert.ok(Number.isFinite(t.hp)&&t.hp>=0&&t.hp<=t.maxHp);assert.ok(Number.isFinite(attackStat(b,t)));assert.ok(t.maxHp>=1&&t.maxHp<=1000000);}
   }
   assert.equal(b.status,'finished','battle '+i);assert.ok(steps<=2200);
  }
 }finally{Math.random=old;}
});
test('最大級の死亡連鎖は有限で、戦闘終了判定が整合する',()=>{
 const traits=[script('death',[step('pierce','all_enemies',850,{repeat:3}),step('revive','fallen_allies',200,{repeat:3})],{limit:8})];
 const a=make('A',{spd:250,passives:traits,skills:[combo('世界終了',[step('pierce','all',850,{repeat:3})],'self')]}),c=make('C',{passives:traits});
 const b=btl([a,a,a,a,a],[c,c,c,c,c]);controlled(()=>act(b,0,1,'0-0'));assert.ok(b.logs.length<=150);for(const m of b.sides.flatMap(s=>s.mons))assert.ok(m.hp>=0&&m.hp<=m.maxHp&&(m.scriptCounts[0]||0)<=8);
});
test('AIの返却データを実際の連鎖技に変換し、API失敗時は新仕様で生成する',async()=>{
 const oldFetch=globalThis.fetch,oldKey=process.env.OPENAI_API_KEY;process.env.OPENAI_API_KEY='fixture-only';let called=0;
 globalThis.fetch=async(url,opt)=>{
  called++;const input=JSON.parse(opt.body);assert.equal(input.model,process.env.OPENAI_MODEL||'gpt-4.1-mini');assert.match(input.messages[0].content,/steps1〜4/);
  const monster={name:'AIテスト',rank:'禁忌',species:'竜',spd:100,words:['テスト'],skills:[combo('AI特製',[step('one_hp','selected')])],passives:[script('start',[step('shield','self',12)])]};
  return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({monsters:[monster]})}}]})};
 };
 try{
  const a=await generate(1,true);assert.equal(called,1);assert.equal(a[0].source,'ai');assert.ok(a[0].skills.some(s=>s.name==='AI特製'));assert.ok(a[0].skills.some(s=>s.type==='combo'));
  globalThis.fetch=async()=>({ok:false,status:429});const b=await generate(10,true);assert.equal(b.length,10);assert.ok(b.every(m=>m.source==='local'&&m.skills.some(s=>s.type==='combo')));
 }finally{globalThis.fetch=oldFetch;if(oldKey===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=oldKey;}
});
test('Ver3のカード固有ID・連鎖効果を旧形式署名付き/大容量セーブで保持する',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'forge3-save-')),old=process.env.SAVE_SECRET;process.env.SAVE_SECRET='v3-test-unchanged-secret-1234567890';
 const a=new Store(path.join(dir,'a')),b=new Store(path.join(dir,'b')),c=new Store(path.join(dir,'c'));
 try{
 const user=a.create('v3');const mon=catalogMonster(CATALOG[383]);a.tx(()=>{a.add(user.user,mon);user.user.party=[mon.id];a.save(user.user);});
 const v=b.restore(user.token,a.backup(user.token));assert.deepEqual(b.all(v),[mon]);assert.deepEqual(v.party,[mon.id]);
 const result=await c.importStream(user.token,Readable.from([...a.exportLines(user.token)]));assert.deepEqual(c.all(result),[mon]);
 }finally{a.close();b.close();c.close();if(old===undefined)delete process.env.SAVE_SECRET;else process.env.SAVE_SECRET=old;fs.rmSync(dir,{recursive:true,force:true});}
});
