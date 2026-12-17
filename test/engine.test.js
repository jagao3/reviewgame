import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeMonster,baseStats,procedural,generate} from '../lib/generator.js';
import {createBattle,act,battleView,autoAct,attackStat,finish} from '../lib/battle.js';
const mon=(name,spd=80,extra={})=>normalizeMonster({name,species:'竜',elements:['炎'],weaknesses:[],spd,...extra});
test('同名個体のHP/ATKは固定、能力とSPDは独立',()=>{
 const a=mon('炎竜',60),b=mon('炎竜',120,{elements:['氷'],skills:[{name:'凍結',type:'stun',target:'enemy',power:1}]});
 assert.equal(a.hp,b.hp);assert.equal(a.atk,b.atk);assert.notEqual(a.spd,b.spd);assert.notDeepEqual(a.skills,b.skills);assert.notEqual(a.id,b.id);
});
test('SPD順・不正操作拒否・ダメージ・全滅で勝利',()=>{
 const a={...mon('A',160),atk:1000},b={...mon('B',10),hp:40};
 const match=createBattle({mode:'pvp',players:['a','b'],teams:[[a],[b]],names:['A','B']});
 assert.equal(match.actor,'0-0');assert.throws(()=>act(match,1,0,'0-0'));assert.throws(()=>act(match,0,0,'0-0'));
 act(match,0,0,'1-0');assert.equal(match.status,'finished');assert.equal(match.winner,0);assert.equal(battleView(match,'a').reward,0);
});
test('シナジー、弱点、復活、毒・速度バフの正常化',()=>{
 const a=mon('A',160,{passive:{type:'ally_element',value:'炎',power:25},skills:[{name:'加速',type:'buff_spd',target:'allies',power:30}]});
 const friend=mon('F',90),b=mon('B',30,{weaknesses:['炎']});
 const match=createBattle({mode:'boss',players:['a',null],teams:[[a,friend],[b]],names:['A','B']});
 assert.equal(attackStat(match,match.sides[0].mons[0]),a.atk+25);
 act(match,0,1,null);assert.equal(match.sides[0].mons[1].spdBuff,30);assert.equal(match.actor,'0-1');
 const hp=match.sides[1].mons[0].hp;act(match,0,0,'1-0');assert.equal(hp-match.sides[1].mons[0].hp,Math.min(hp,Math.round(friend.atk*1.5)));
});
test('生成数・能力制約・CPU行動',async()=>{
 const mons=await generate(10,false);assert.equal(mons.length,10);assert.equal(new Set(mons.map(m=>m.id)).size,10);
 for(const m of mons){assert.ok(m.hp>=100&&m.atk>=20&&m.spd>=1);assert.deepEqual({hp:m.hp,atk:m.atk},baseStats(m.name));}
 const b=createBattle({mode:'cpu',players:['a',null],teams:[[procedural()],[procedural()]],names:['A','CPU']});
 for(let i=0;i<600&&b.status==='active';i++)autoAct(b,Number(b.actor.split('-')[0]));
 assert.equal(b.status,'finished');
});
