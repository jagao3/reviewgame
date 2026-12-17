import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {normalizeCombo,normalizeScript,EFFECTS,CONDITIONS,SELECTORS,stepText} from '../lib/chaos.js';
import {normalizeMonster,catalogPreview,RULES} from '../lib/generator.js';
import {createBattle,battleView} from '../lib/battle.js';

function browserFixture(){
 const nodes={},listeners={};
 const doc={querySelector:s=>nodes[s]??={innerHTML:'',textContent:'',className:'',addEventListener(){},scrollHeight:0},addEventListener(type,fn){(listeners[type]??=[]).push(fn);}};
 const ctx=vm.createContext({document:doc,localStorage:{getItem:()=>null,setItem(){}},setInterval(){},setTimeout(){},console,window:{scrollTo(){}},Date,Math});
 vm.runInContext(fs.readFileSync('public/app.js','utf8'),ctx);
 return {ctx,nodes,click(action,index){for(const fn of listeners.click)fn({target:{closest:selector=>selector==='[data-action="reload"]'?null:{dataset:{action,index:String(index)}}},preventDefault(){}});}};
}
test('全33連鎖効果・旧25技の配色と全文、条件・発動率・反復回数を表示',()=>{
 const {ctx}=browserFixture(),escape=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 for(const [effect,rule] of Object.entries(EFFECTS)){
  ctx.skill=normalizeCombo({name:'<script>悪意</script>',type:'combo',target:'enemy',cooldown:2,steps:[{effect,target:rule.targets[0],power:rule.max,chance:65,condition:'target_shield',repeat:2}]});
  const shown=vm.runInContext('skillDetails(skill)',ctx),family=vm.runInContext('skillFamily(skill)',ctx);
  assert.ok(['attack','heal','guard','buff','debuff','special'].includes(family),effect);
  assert.ok(shown.includes(escape(rule.desc(ctx.skill.steps[0].power))),effect);
  assert.match(shown,/65%/);assert.match(shown,/条件：対象にバリアあり/);assert.match(shown,/×2回/);
  const open=vm.runInContext('skillDisclosure(skill)',ctx);assert.ok(!open.includes('<script>'));assert.match(open,/&lt;script&gt;/);
 }
 for(const [type,rule] of Object.entries(RULES)){
  const m=normalizeMonster({name:'旧個体',skills:[{name:'旧技',type,target:rule.targets[0],power:rule.max,cooldown:1}]});
  ctx.skill=m.skills[0];assert.ok(vm.runInContext('skillDetails(skill)',ctx).includes(escape(ctx.skill.description)));
  assert.match(vm.runInContext('skillChips(skill)',ctx),/effect-chip tone-/);
 }
 for(const [condition,text] of Object.entries(CONDITIONS)){
  ctx.skill=normalizeCombo({steps:[{effect:'damage',target:'selected',power:100,condition}]});
  const shown=vm.runInContext('skillDetails(skill)',ctx);
  if(condition!=='always')assert.match(shown,/条件：/);else assert.doesNotMatch(shown,/条件：/);
 }
 ctx.skill=normalizeScript({name:'反応',trigger:'death',chance:70,limit:3,steps:[{effect:'revive',target:'fallen_ally',power:150}]});
 const trait=vm.runInContext('skillDisclosure(skill,true)',ctx);
 assert.match(trait,/自身の戦闘不能時/);assert.match(trait,/70%/);assert.match(trait,/戦闘中3回まで/);assert.match(trait,/HP150で復活/);
});
test('対戦中は短いカードを表示、選択すると詳細を分離、CT中の技は閲覧のみ',()=>{
 const {ctx,nodes,click}=browserFixture();
 const combo=normalizeCombo({name:'非常に長い名称の異界必殺技テスト',target:'enemy',cooldown:3,steps:[
  {effect:'damage',target:'selected',power:450,chance:65,condition:'target_shield',repeat:2},
  {effect:'heal',target:'self',power:150},
  {effect:'silence',target:'all_enemies',power:2},
  {effect:'stat_swap',target:'lowest_enemy'}]});
 const player=normalizeMonster({name:'プレイヤー',spd:300,skills:[combo],passives:[]}),enemy=normalizeMonster({name:'敵',spd:1,skills:[],passives:[]});
 const b=createBattle({mode:'cpu',players:['me',null],names:['自分','CPU'],teams:[[player],[enemy]]});
 const view=battleView(b,'me');assert.equal(view.isTurn,true);
 const u={id:'me',name:'自分',tickets:0,box:[player],party:[player.id],pending:[],initial:false,stats:{bossWins:0}};
 ctx.fixture={user:u};ctx.view=view;
 vm.runInContext('state=fixture;battle=view;page="battle";selectedSkill=0;render()',ctx);
 const card=vm.runInContext('battleSkillCard(view.skills[1])',ctx);
 assert.match(card,/tone-mixed/);assert.match(card,/攻撃 450%/);assert.match(card,/回復 150/);assert.match(card,/\+2/);
 assert.doesNotMatch(card,/対象にバリアがあるなら/);assert.doesNotMatch(card,/基礎ATK・SPDを交換/);
 click('choose-skill',1);
 let html=nodes['#app'].innerHTML;
 assert.match(html,/選択中の技の詳細/);assert.match(html,/ATKの450%ダメージ/);assert.match(html,/HPを150回復/);
 assert.match(html,/技を2行動封じる/);assert.match(html,/自身と基礎ATK・SPDを交換/);assert.match(html,/条件：対象にバリアあり/);
 assert.match(html,/CT 3/);assert.equal(vm.runInContext('selectedTarget',ctx),view.skills[1].targets[0]);
 assert.doesNotMatch(html,/data-action="attack"[^>]*disabled/);
 vm.runInContext('view.skills[1].remaining=2;render()',ctx);
 click('choose-skill',1);
 html=nodes['#app'].innerHTML;
 assert.match(html,/CT 残2/);assert.match(html,/使用できません/);assert.match(html,/data-action="attack"[^>]*disabled/);
 assert.match(html,/ATKの450%ダメージ/);assert.equal(vm.runInContext('selectedTarget',ctx),null);
 vm.runInContext('showDetail(state.user.box[0])',ctx);assert.match(nodes['#modal-root'].innerHTML,/<details class="skill-disclosure tone-mixed"/);assert.match(nodes['#modal-root'].innerHTML,/技一覧/);
 ctx.catalog=catalogPreview();assert.ok(ctx.catalog.every(c=>c.steps.length&&c.target));
});
