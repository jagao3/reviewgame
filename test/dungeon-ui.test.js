import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {ITEMS,REWARD_SLOTS,rewardOffer,phaseInfo,newDungeon} from '../lib/dungeon.js';
import {procedural} from '../lib/generator.js';

test('ダンジョン・アイテム・実際の報酬ルーレット画面のテンプレートと状態遷移',()=>{
 const nodes={},timers=[];
 const doc={querySelector:s=>nodes[s]??={innerHTML:'',textContent:'',className:'',addEventListener(){},scrollHeight:0},addEventListener(){}};
 const ctx=vm.createContext({document:doc,localStorage:{getItem:()=>null,setItem(){}},setInterval(){},setTimeout(fn){timers.push(fn)},clearTimeout(){},console,window:{scrollTo(){}},Date,Math});
 vm.runInContext(fs.readFileSync('public/app.js','utf8'),ctx);
 const m=procedural(),d=newDungeon();d.phase=5;d.cleared=4;d.lastReward={id:'r1',phase:4,key:'jackpot',kind:'tickets',amount:455};
 ctx.fixture={user:{id:'test',name:'テスト',tickets:455,box:[m],boxCount:1,party:[m.id],pending:[],initial:false,stats:{bossWins:0},dungeon:d,dungeonStats:{bestPhase:4,totalClears:4},inventory:{skill_reroll:2,skill_swap:1}},itemCatalog:ITEMS,rewardSlots:REWARD_SLOTS,dungeonOffer:{...rewardOffer(5),difficulty:phaseInfo(5)},backupEnabled:true};
 vm.runInContext('state=fixture;page="dungeon";render()',ctx);
 assert.match(nodes['#app'].innerHTML,/PHASE 5/);assert.match(nodes['#app'].innerHTML,/階層主が出現/);assert.match(nodes['#app'].innerHTML,/455枚のチケット/);assert.match(nodes['#app'].innerHTML,/100〜500枚/);assert.match(nodes['#app'].innerHTML,/HP ×3.8/);assert.match(nodes['#app'].innerHTML,/アイテム当選時 × 2個/);assert.match(nodes['#app'].innerHTML,/追加アイテム 1個確定/);
 vm.runInContext('page="items";render()',ctx);assert.equal((nodes['#app'].innerHTML.match(/inventory-card/g)||[]).length,6);assert.match(nodes['#app'].innerHTML,/技交換装置/);
 vm.runInContext('itemSelection={item:"skill_swap",first:null};page="box";render();showItemTarget(state.user.box[0])',ctx);
 assert.match(nodes['#app'].innerHTML,/対象にする/);assert.match(nodes['#modal-root'].innerHTML,/交換先を選ぶ/);
 vm.runInContext('showDungeonReward(state.user.dungeon.lastReward)',ctx);
 assert.match(nodes['#modal-root'].innerHTML,/roulette-wheel spinning/);assert.match(nodes['#modal-root'].innerHTML,/報酬ルーレット回転中/);
 assert.match(nodes['#modal-root'].innerHTML,/演出をスキップ/);
 assert.equal((nodes['#modal-root'].innerHTML.match(/data-wheel-key=/g)||[]).length,11);
 assert.doesNotMatch(nodes['#modal-root'].innerHTML,/wheel-sector[^"]* chosen/);
 assert.match(nodes['#modal-root'].innerHTML,/マスは演出用の等分表示/);
 timers.at(-1)();assert.match(nodes['#modal-root'].innerHTML,/JACKPOT!/);assert.match(nodes['#modal-root'].innerHTML,/455枚のチケット/);assert.match(nodes['#modal-root'].innerHTML,/次のフェーズへ/);
 assert.match(nodes['#modal-root'].innerHTML,/wheel-sector chosen gold-sector/);
 const prior=nodes['#modal-root'].innerHTML;vm.runInContext('showDungeonReward(state.user.dungeon.lastReward)',ctx);assert.equal(nodes['#modal-root'].innerHTML,prior);
 // All winning sectors must stop under the twelve-o'clock pointer and show real odds.
 for(const slot of REWARD_SLOTS){
  ctx.reward={id:'test-'+slot.key,phase:7,key:slot.key,...(slot.min?{kind:'tickets',amount:slot.min}:{kind:'item',item:slot.key,amount:1})};
  const wheel=vm.runInContext('wheelMarkup(reward,false)',ctx);
  const chosen=wheel.match(/class="wheel-sector[^"]* chosen[^"]*" style="[^"]*--angle:([\d.]+)deg" data-wheel-key="([^"]+)"/);
  const rotation=Number(wheel.match(/--stop:([\d.]+)deg/)[1]);
  assert.ok(chosen,slot.key);assert.equal(chosen[2],slot.key);
  assert.ok(Math.abs((Number(chosen[1])+rotation)%360)<1e-8||Math.abs((Number(chosen[1])+rotation)%360-360)<1e-8);
  vm.runInContext('showDungeonReward(reward);rewardReveal()',ctx);
  assert.match(nodes['#modal-root'].innerHTML,new RegExp('当選確率 '+slot.weight/100+'%'));
  const after=nodes['#modal-root'].innerHTML;timers.at(-1)();assert.equal(nodes['#modal-root'].innerHTML,after);
 }
 // The last reward has its own historical odds and its own guaranteed bonus.
 ctx.reward={id:'elite-test',phase:20,key:'tickets',kind:'tickets',amount:4,odds:Object.fromEntries(rewardOffer(20).slots.map(s=>[s.key,s.weight])),bonus:{item:'clone',amount:2}};
 vm.runInContext('showDungeonReward(reward)',ctx);assert.doesNotMatch(nodes['#modal-root'].innerHTML,/階層主撃破ボーナス/);
 vm.runInContext('rewardReveal()',ctx);
 assert.match(nodes['#modal-root'].innerHTML,/当選確率 9%/);assert.match(nodes['#modal-root'].innerHTML,/階層主撃破ボーナス/);assert.match(nodes['#modal-root'].innerHTML,/複製鏡 × 2/);
 // Old saved reward key still maps to the appropriate displayed tier.
 ctx.reward={kind:'tickets',key:'tickets',amount:95};
 assert.equal(vm.runInContext('wheelRewardSlot(reward).key',ctx),'tickets_rare');
});
