import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeMonster,baseStats,procedural,RULES,TYPES,PASSIVES,skillText} from '../lib/generator.js';
import {createBattle,act,autoAct,applyPhenomenon,battleView,attackStat,PHENOMENA,availableSkills,targetsFor} from '../lib/battle.js';
const make=(name,extra={})=>({...normalizeMonster({name,species:'竜',elements:[],weaknesses:[],spd:100,...extra}),hp:400,atk:50});
const skill=(type,target='enemy',power=1,cooldown=0)=>({name:type,type,target,power,cooldown});
const btl=(a,c,mode='pvp')=>createBattle({mode,players:['a','b'],teams:[a,c],names:['A','B']});
const active=b=>b.sides.flatMap(s=>s.mons).find(m=>m.uid===b.actor);
const controlled=(fn,v=0)=>{const old=Math.random;Math.random=()=>v;try{return fn();}finally{Math.random=old;}};
test('Ver.1互換: HP/ATK固定・旧個体の特性が動作・新個体の上限',()=>{
 const old=make('同じ名前',{passive:{type:'ally_species',value:'竜',power:30}});
 delete old.passives;delete old.rank;
 const b=btl([old,make('仲間')],[make('敵',{spd:5})]);
 assert.equal(attackStat(b,b.sides[0].mons[0]),80);
 const x=normalizeMonster({name:'同じ名前',rank:'禁忌',spd:9999,skills:Array(10).fill(skill('execute','enemies',9999,-3)),passives:Array(6).fill({type:'dodge',power:999})});
 assert.deepEqual({hp:x.hp,atk:x.atk},baseStats('同じ名前'));
 assert.equal(x.skills.length,6);assert.equal(x.skills[0].power,75);assert.equal(x.skills[0].target,'enemy');assert.equal(x.spd,300);assert.equal(x.passives.length,1);assert.equal(x.passives[0].power,65);assert.ok(x.art>=8);
});
test('HP交換・ATK/SPD交換・ATK強奪・技コピー',()=>{
 const a=make('交換',{spd:250,skills:[skill('hp_swap'),skill('stat_swap'),skill('steal','enemy',35),skill('copy')]});
 const t=make('交換対象',{spd:10,skills:[skill('heal','self',50)]});
 for(const idx of [1,2,3,4]){
  const b=btl([a],[t]),m=b.sides[0].mons[0],n=b.sides[1].mons[0];m.hp=110;n.hp=300;n.baseAtk=80;
  act(b,0,idx,n.uid);
  if(idx===1){assert.equal(m.hp,300);assert.equal(n.hp,110);}
  if(idx===2){assert.equal(m.baseAtk,80);assert.equal(n.baseAtk,50);assert.equal(m.baseSpd,10);assert.equal(n.baseSpd,250);}
  if(idx===3){assert.equal(m.atkBuff,35);assert.equal(n.atkBuff,-35);}
  if(idx===4)assert.equal(m.skills[0].type,'heal');
 }
});
test('即死と復活特性、その後の死亡時爆発',()=>{
 const a=make('即死',{spd:250,skills:[skill('execute','enemy',75)]}),d=make('復活',{spd:10,passives:[{type:'rebirth',power:100},{type:'death_blast',power:80}]});
 const b=btl([a],[d]),m=b.sides[0].mons[0],n=b.sides[1].mons[0];
 controlled(()=>act(b,0,1,n.uid));assert.equal(n.hp,100);assert.equal(n.reborn,true);assert.equal(m.hp,400);
 controlled(()=>act(b,1,0,m.uid)); // round 2 may apply a phenomenon, so explicitly ensure we're acting before testing death again.
 const before=m.hp;n.hp=1;b.phenomenon='normal';b.actor=m.uid;m.silencedNow=false;m.cooldowns={};
 controlled(()=>act(b,0,1,n.uid));assert.equal(n.hp,0);assert.equal(m.hp,Math.max(0,before-80));assert.equal(b.winner,0);
});
test('反射・無差別攻撃・自爆は停止し、HP上限を守る',()=>{
 const r=make('反射',{spd:250,skills:[skill('reflect','self',100)]}),a=make('攻撃',{spd:10});
 let b=btl([r],[a]);act(b,0,1,null);controlled(()=>act(b,1,0,'0-0'));assert.equal(b.sides[0].mons[0].hp,350);assert.equal(b.sides[1].mons[0].hp,350);
 const c=make('暴走',{spd:250,skills:[skill('chaos_hit','self',600),skill('blast','enemies',300)]});
 b=btl([c],[a]);controlled(()=>act(b,0,1,null),.0);assert.ok(b.status==='active'||b.status==='finished');
 b=btl([c],[a]);act(b,0,2,null);assert.equal(b.sides[0].mons[0].hp,0);assert.equal(b.sides[1].mons[0].hp,0);assert.equal(b.winner,null);
});
test('追加行動は1ラウンドに1回・封印中は通常攻撃のみ',()=>{
 const a=make('時間',{spd:250,skills:[skill('extra_turn','self'),skill('silence','enemy',2)]});
 const b=btl([a],[make('封印対象',{spd:10,skills:[skill('damage','enemy',500)]})]);
 act(b,0,1,null);assert.equal(b.actor,'0-0');assert.equal(b.order.filter(x=>x==='0-0').length,2);assert.throws(()=>act(b,0,1,null));
 act(b,0,2,'1-0');assert.equal(b.actor,'1-0');assert.equal(availableSkills(active(b),b)[1].blocked,true);assert.throws(()=>act(b,1,1,'0-0'));act(b,1,0,'0-0');
});
test('全世界異変が動作し表示される・逆転世界の行動順',()=>{
 for(const k of Object.keys(PHENOMENA)){
 const b=btl([make('速い',{spd:250}),make('死亡A')],[make('遅い',{spd:10}),make('死亡B')]);b.sides[0].mons[1].hp=0;b.sides[1].mons[1].hp=0;
 applyPhenomenon(b,k);assert.equal(battleView(b,'a').phenomenon.key,k);for(const m of b.sides.flatMap(s=>s.mons)){assert.ok(m.hp>=0&&m.hp<=m.maxHp);}
 }
 // Force the reverse phenomenon for round 2 (first key in list).
 const b=btl([make('速',{spd:250})],[make('遅',{spd:10})]);act(b,0,0,'1-0');controlled(()=>act(b,1,0,'0-0'),0);assert.equal(b.phenomenon,'reverse');assert.equal(b.actor,'1-0');
});
test('ボスの第二形態は一度だけ発動、致死ダメージなら即勝利',()=>{
 const a=make('勇者',{spd:250,skills:[skill('damage','enemy',500)]}),boss={...make('ボス',{spd:5}),boss:true};
 const b=btl([a],[boss],'boss');act(b,0,1,'1-0');const t=b.sides[1].mons[0];assert.equal(t.phase,2);assert.ok(t.shield>0);const buff=t.atkBuff; b.actor='0-0';b.sides[0].mons[0].cooldowns={};controlled(()=>act(b,0,0,'1-0'));assert.equal(t.atkBuff,buff);
 const lethal=btl([{...a,atk:1000}],[boss],'boss');act(lethal,0,0,'1-0');assert.equal(lethal.winner,0);
});
test('全25種類の技を実際に使用できる（対象がいる場合）',()=>{
 for(const type of TYPES){
 const rule=RULES[type],s=skill(type,rule.targets[0],Math.min(30,rule.max));
 const a=make('A',{spd:250,skills:[s]}),friend=make('F',{spd:20}),c=make('C',{spd:5,skills:[skill('damage','enemy',100)]});
 const b=btl([a,friend],[c]);if(type==='revive')b.sides[0].mons[1].hp=0;
 const m=active(b),t=targetsFor(b,m,availableSkills(m,b)[1])[0];assert.ok(t,type);
 assert.doesNotThrow(()=>act(b,0,1,t.uid),type);assert.ok(b.logs.some(x=>x.includes('「'+type+'」')),type);
 }
});
test('大量のランダム戦闘・全技/特性の検証',()=>{
 const seen=new Set(),seenPassives=new Set(),original=Math.random;let seed=34212;
 Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 try{for(let i=0;i<160;i++){
 const team=()=>Array.from({length:1+i%5},procedural),a=team(),c=team();
 for(const m of [...a,...c]){for(const s of m.skills){seen.add(s.type);assert.ok(skillText(s));assert.ok(s.power<=RULES[s.type].max);}for(const p of m.passives)seenPassives.add(p.type);}
 const b=btl(a,c);
 for(let n=0;n<1400&&b.status==='active';n++){
  autoAct(b,Number(b.actor.split('-')[0]));
  for(const m of b.sides.flatMap(s=>s.mons)){assert.ok(Number.isFinite(m.hp)&&m.hp>=0&&m.hp<=m.maxHp);assert.ok(Number.isFinite(attackStat(b,m)));}
 }
 assert.equal(b.status,'finished');
 }
 assert.equal(seen.size,TYPES.length);assert.equal(seenPassives.size,PASSIVES.length-1);
 }finally{Math.random=original;}
});
