import {randomInt,randomUUID} from 'node:crypto';
import {ELEMENTS,generate,pick} from './generator.js';
import {normalizeCombo,normalizeScript,randomSteps,TRIGGERS} from './chaos.js';

// Exactly 3% of ALL rolls award 100–500 tickets, equally likely among 401 integers.
export const ITEMS={
 skill_reroll:{name:'技変異チップ',icon:'🧬',weight:1700,description:'対象の技1つをランダムな新しい連鎖技に入れ替える。技がなければ1つ追加。'},
 skill_swap:{name:'技交換装置',icon:'🔀',weight:1200,description:'所有する異なる2体の技を1つずつ選び、効果ごと交換する。'},
 trait_reroll:{name:'特性改造コア',icon:'💠',weight:900,description:'対象の特性1つを新しい条件付き連鎖特性に変える。特性がなければ1つ追加。'},
 speed_reroll:{name:'クロックジャマー',icon:'⌚',weight:700,description:'対象のSPDを1〜300の別の数値にランダム変更。'},
 element_reroll:{name:'異界プリズム',icon:'🌈',weight:600,description:'対象の属性と弱点をそれぞれランダムに再生成する。'},
 clone:{name:'複製鏡',icon:'🪞',weight:400,description:'対象と同じ能力のモンスターをもう1体生成する。新しい個体IDでBOXに収容。'}
};
export const REWARD_SLOTS=[
 {key:'jackpot',name:'100〜500枚',icon:'🎰',weight:300,min:100,max:500,color:'#f4cb58'},
 {key:'tickets',name:'1〜5枚',icon:'🎟',weight:2700,min:1,max:5,color:'#88cbee'},
 {key:'tickets_medium',name:'6〜15枚',icon:'🎟',weight:1000,min:6,max:15,color:'#5699db'},
 {key:'tickets_large',name:'16〜49枚',icon:'🎟',weight:400,min:16,max:49,color:'#426ac3'},
 {key:'tickets_rare',name:'50〜99枚',icon:'🎟',weight:100,min:50,max:99,color:'#384b98'},
 ...Object.entries(ITEMS).map(([key,item],i)=>({key,name:item.name,icon:item.icon,weight:item.weight,color:['#67d5ba','#ed91aa','#b49ae7','#f0856e','#e7c877','#a0b8c8'][i]}))
];
const TOTAL=10000;
if(REWARD_SLOTS.reduce((a,r)=>a+r.weight,0)!==TOTAL)throw Error('報酬確率が不正です');
export function initProgress(u){
 u.inventory??={};
 for(const k of Object.keys(ITEMS)){if(!Number.isSafeInteger(u.inventory[k])||u.inventory[k]<0)u.inventory[k]=0;}
 u.dungeonStats??={bestPhase:0,totalClears:0,runs:0};
 for(const k of ['bestPhase','totalClears','runs'])if(!Number.isSafeInteger(u.dungeonStats[k])||u.dungeonStats[k]<0)u.dungeonStats[k]=0;
 u.dungeon??=null;
 return u;
}
// Move 1 percentage point per depth from small-ticket to better ticket slots.
// Jackpot and total ticket/item odds never change.
export function rewardOffer(phase=1){
 const shift=Math.min(1800,Math.max(0,Math.floor(phase-1))*100);
 const medium=Math.floor(shift*.45),large=Math.floor(shift*.40),rare=shift-medium-large;
 const deltas={tickets:-shift,tickets_medium:medium,tickets_large:large,tickets_rare:rare};
 const slots=REWARD_SLOTS.map(s=>({...s,weight:s.weight+(deltas[s.key]||0)}));
 const itemQuantity=phase>=40?5:phase>=20?4:phase>=10?3:phase>=5?2:1;
 const bonusQuantity=phase%5===0?Math.min(3,1+Math.floor(phase/20)):0;
 return {phase,slots,itemQuantity,bonusQuantity};
}
export function rollReward(rng=randomInt,phase=1){
 const offer=rewardOffer(phase),n=rng(0,TOTAL);let end=0;
 const slot=offer.slots.find(s=>{end+=s.weight;return n<end;});
 if(!slot)throw Error('ルーレット抽選値が不正です');
 const reward=Number.isInteger(slot.min)?{key:slot.key,kind:'tickets',amount:rng(slot.min,slot.max+1)}:{key:slot.key,kind:'item',item:slot.key,amount:offer.itemQuantity};
 if(offer.bonusQuantity){
  const keys=Object.keys(ITEMS);
  reward.bonus={item:keys[rng(0,keys.length)],amount:offer.bonusQuantity};
 }
 return reward;
}
export const newDungeon=()=>({id:randomUUID(),phase:1,cleared:0,status:'ready',attemptId:null,lastReward:null,interrupted:false,created:Date.now()});
// Dungeon-only difficulty. The old caps are now soft knees: growth continues
// at 35% of the previous rate beyond them, up to safe engine limits.
const softGrowth=(v,knee,max)=>Math.min(max,v<=knee?v:knee+(v-knee)*.35);
export const phaseInfo=phase=>({
 phase,elite:phase%5===0,
 minEnemies:phase>=5?5:phase>=3?4:3,
 maxEnemies:phase>=3?5:4,
 hpScale:softGrowth(2+.45*(phase-1),35,500),
 atkScale:softGrowth(1.5+.18*(phase-1),15,200),
 spdScale:softGrowth(1.1+.04*(phase-1),2.8,10),
 bossHpScale:2,bossAtkScale:1.6,bossSpdScale:1.2
});
export function boostDungeonEnemy(m,info,boss=false){
 const scale=(value,factor)=>Math.max(1,Math.round(value*factor));
 return {...m,name:boss?'階層主：'+m.name:m.name,
  hp:scale(m.hp,info.hpScale*(boss?info.bossHpScale:1)),
  atk:scale(m.atk,info.atkScale*(boss?info.bossAtkScale:1)),
  spd:scale(m.spd,info.spdScale*(boss?info.bossSpdScale:1)),
  ...(boss?{boss:true}:{})};
}
export async function dungeonEnemies(phase){
 const i=phaseInfo(phase),n=i.minEnemies===i.maxEnemies?i.minEnemies:randomInt(i.minEnemies,i.maxEnemies+1);
 // Local procedural generation keeps the full random skills and traits of Ver.3.
 const enemies=await generate(n,false);
 return enemies.map((m,index)=>boostDungeonEnemy(m,i,i.elite&&index===0));
}
// Caller persists this inside a single DB transaction. Attempt IDs make settlement idempotent.
export function settleDungeon(u,b,roll=rollReward){
 initProgress(u);const d=u.dungeon;
 if(!d||d.status!=='fighting'||d.id!==b.dungeonRunId||d.attemptId!==b.id||d.phase!==b.dungeonPhase||b.status!=='finished')return null;
 const phase=d.phase;d.attemptId=null;d.interrupted=false;
 if(b.winner!==0){d.status='defeated';d.ended=Date.now();return null;}
 const reward={id:randomUUID(),phase,battleId:b.id,at:Date.now(),...roll(randomInt,phase),
  odds:Object.fromEntries(rewardOffer(phase).slots.map(s=>[s.key,s.weight]))};
 if(reward.kind==='tickets')u.tickets+=reward.amount;else u.inventory[reward.item]+=reward.amount;
 if(reward.bonus)u.inventory[reward.bonus.item]+=reward.bonus.amount;
 d.status='ready';d.cleared=phase;d.phase=phase+1;d.lastReward=reward;
 u.dungeonStats.totalClears++;u.dungeonStats.bestPhase=Math.max(u.dungeonStats.bestPhase,phase);
 return reward;
}
const validSlot=(slot,list,allowEmpty=false)=>Number.isInteger(slot)&&slot>=0&&(slot<list.length||allowEmpty&&list.length===0&&slot===0);
const traits=m=>Array.isArray(m.passives)?m.passives:m.passive&&m.passive.type!=='none'?[m.passive]:[];
const slotError=()=>{throw Error('交換・変更する技または特性を選択してください。');};
const none=()=>({type:'none',name:'なし',power:0,value:'',description:'なし'});
const rank=m=>['通常','異常','禁忌'].includes(m.rank)?m.rank:'通常';
export function applyItem(store,u,d){
 initProgress(u);
 const type=d.item;
 if(typeof type!=='string'||!Object.hasOwn(ITEMS,type)||u.inventory[type]<1)throw Error('使用できるアイテムがありません。');
 const a=store.get(u,d.id);if(!a)throw Error('所有モンスターを選択してください。');
 // The caller wraps all changes (both monsters, inventory, pending clone) in one transaction.
 let message='',changed=[a];
 switch(type){
 case 'skill_reroll':{
  if(!validSlot(d.slot,a.skills,true))slotError();
  const prev=a.skills[d.slot];
  const s=normalizeCombo({type:'combo',name:pick(['因果再編','虚空の失敗','裏返った運命','深淵の衝突','反則発動','異常再起動'])+'・'+randomInt(1,10000),target:'enemy',cooldown:randomInt(0,4),steps:randomSteps(rank(a)==='禁忌'?4:3,rank(a))});
  a.skills[d.slot]=s;message=a.name+'：'+(prev?.name||'空き枠')+' → '+s.name;store.updateMonster(u,a);break;
 }
 case 'skill_swap':{
  const b=store.get(u,d.otherId);if(!b||b.id===a.id)throw Error('異なる所有モンスターを2体選択してください。');
  if(!validSlot(d.slot,a.skills)||!validSlot(d.otherSlot,b.skills))slotError();
  const x=a.skills[d.slot],y=b.skills[d.otherSlot];
  a.skills[d.slot]=y;b.skills[d.otherSlot]=x;store.updateMonster(u,a);store.updateMonster(u,b);
  changed=[a,b];message=a.name+'「'+x.name+'」 ↔ '+b.name+'「'+y.name+'」';break;
 }
 case 'trait_reroll':{
  const ps=traits(a);if(!validSlot(d.slot,ps,true))slotError();
  const prev=ps[d.slot];
  const p=normalizeScript({type:'script',name:pick(['異界契約','連鎖の予言','時空の残響','死亡保険','因果の呪い'])+'・'+randomInt(1,10000),trigger:pick(Object.keys(TRIGGERS)),chance:randomInt(40,101),limit:randomInt(1,9),steps:randomSteps(3,rank(a),Math.random,{passive:true})});
  ps[d.slot]=p;a.passives=ps;a.passive=ps[0]||none();message=a.name+'：'+(prev?.name||'空き枠')+' → '+p.name;store.updateMonster(u,a);break;
 }
 case 'speed_reroll':{
  const old=a.spd,n=randomInt(1,300);a.spd=n>=old?n+1:n;
  if(old<1||old>300)a.spd=randomInt(1,301);
  store.updateMonster(u,a);message=a.name+'：SPD '+old+' → '+a.spd;break;
 }
 case 'element_reroll':{
  const sample=()=>{const pool=[...ELEMENTS],n=randomInt(1,5),arr=[];while(arr.length<n)arr.push(pool.splice(randomInt(0,pool.length),1)[0]);return arr;};
  a.elements=sample();a.weaknesses=sample();store.updateMonster(u,a);message=a.name+'：属性 '+a.elements.join('・')+'／弱点 '+a.weaknesses.join('・');break;
 }
 case 'clone':{
  const b={...structuredClone(a),id:randomUUID(),created:Date.now()};changed=[b];
  // Respect BOX boundary: use the same explicit discard-or-replace workflow as summoning.
  if(u.boxCount>=200000)u.pending.push(b);else store.add(u,b);
  message=a.name+'を複製しました！';break;
 }
 }
 u.inventory[type]--;return {message,changed,item:type};
}
