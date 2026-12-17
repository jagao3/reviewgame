// Ver.3 bounded effect language. AI returns DATA, never executable code.
export const SELECTORS={
 selected:'選択した対象',self:'自身',all_enemies:'敵全体',all_allies:'味方全体',
 random_enemy:'ランダムな敵1体',random_ally:'ランダムな味方1体',random_any:'敵味方ランダム1体',
 lowest_enemy:'最もHPが少ない敵',lowest_ally:'最もHPが少ない味方',
 fallen_ally:'戦闘不能の味方1体',fallen_allies:'戦闘不能の味方全体',
 all:'全生存者'
};
export const CONDITIONS={always:'',self_low:'自身のHPが半分以下なら',self_high:'自身のHPが半分より多いなら',target_low:'対象のHPが半分以下なら',target_shield:'対象にバリアがあるなら',ally_down:'味方が戦闘不能なら',outnumbered:'敵の生存数が多いなら',even_round:'偶数ラウンドなら',odd_round:'奇数ラウンドなら'};
export const TRIGGERS={start:'戦闘開始時',turn_start:'行動開始時',after_skill:'技使用直後',death:'自身の戦闘不能時',ally_death:'味方の戦闘不能時',damaged:'HPダメージを受けた時'};
const living=Object.keys(SELECTORS).filter(x=>!x.startsWith('fallen'));
const dead=['fallen_ally','fallen_allies'];
const self=['self'];
const swappable=living.filter(x=>!['self','all','all_allies','all_enemies'].includes(x));
const def=(max,desc,targets=living)=>({max,desc,targets});
// These rules are all interpreted by the authoritative battle engine.
export const EFFECTS={
 damage:def(1400,p=>'ATKの'+p+'%ダメージ'),
 pierce:def(850,p=>p+'の固定ダメージ（バリア無視）'),
 heal:def(1000,p=>'HPを'+p+'回復'),
 heal_percent:def(100,p=>'最大HPの'+p+'%回復'),
 shield:def(2500,p=>'バリア+'+p),
 buff_atk:def(500,p=>'ATK+'+p),
 buff_spd:def(500,p=>'SPD+'+p),
 weaken:def(500,p=>'ATK-'+p),
 slow:def(500,p=>'SPD-'+p),
 poison:def(300,p=>'毒'+p+'×3行動'),
 stun:def(3,p=>p+'行動を封じる'),
 silence:def(5,p=>'技を'+p+'行動封じる'),
 revive:def(1000,p=>'HP'+p+'で復活',dead),
 execute:def(95,p=>p+'%で即死（バリア無視）'),
 gravity:def(99,p=>'現在HPの'+p+'%を削る（バリア無視）'),
 hp_swap:def(1,()=> '自身と現在HPを交換',swappable),
 stat_swap:def(1,()=> '自身と基礎ATK・SPDを交換',swappable),
 steal:def(500,p=>'自身がATKを最大'+p+'奪う',swappable),
 reflect:def(200,p=>'被ダメージの'+p+'%を2回反射'),
 dispel:def(1,()=> '状態変化を全解除'),
 reset_cd:def(1,()=> 'クールダウン解除'),
 invert:def(1,()=> 'ATKとSPDのバフ・デバフを反転'),
 expand:def(600,p=>'最大HP+'+p+'、HPも'+p+'回復'),
 shrink:def(90,p=>'最大HPを'+p+'%縮小（最低1）'),
 one_hp:def(1,()=> '現在HPを1にする'),
 barricade:def(1,()=> '現在のバリアを2倍＋1'),
 detonate:def(300,p=>'バリアの'+p+'%を固定ダメージにし、バリア消失'),
 sacrifice:def(100,p=>'最大HPの'+p+'%を支払う（致死あり）',self),
 roulette:def(500,p=>'ランダムな効果（威力'+p+'）'),
 swap_elements:def(1,()=> '属性と弱点を入れ替える'),
 scramble:def(1,()=> '属性・弱点をランダム化'),
 extra_turn:def(1,()=> '追加行動（1ラウンド1回）',self),
 copy:def(1,()=> '自身が対象の技をコピー',swappable),
};
const clean=(x,n=32)=>typeof x==='string'?x.trim().slice(0,n):'';
const own=(o,k)=>typeof k==='string'&&Object.hasOwn(o,k);
const number=(x,min,max,otherwise)=>Number.isFinite(Number(x))?Math.max(min,Math.min(max,Math.round(Number(x)))):otherwise;
export function normalizeSteps(raw,{passive=false}={}){
 if(!Array.isArray(raw))return [];
 return raw.slice(0,4).flatMap(s=>{
  if(!s||!own(EFFECTS,s.effect))return [];
  if(passive&&['extra_turn','copy'].includes(s.effect))return [];
  const r=EFFECTS[s.effect],target=r.targets.includes(s.target)?s.target:r.targets[0];
  return [{effect:s.effect,target,power:number(s.power,1,r.max,Math.min(40,r.max)),chance:number(s.chance,1,100,100),condition:own(CONDITIONS,s.condition)?s.condition:'always',repeat:number(s.repeat,1,3,1)}];
 });
}
export function stepText(s){
 const e=EFFECTS[s.effect];if(!e)return '';
 return [CONDITIONS[s.condition],s.chance<100?s.chance+'%で':'',SELECTORS[s.target]+'：'+e.desc(s.power),s.repeat>1?'×'+s.repeat:''].filter(Boolean).join(' ');
}
export const comboText=steps=>steps.map(stepText).join(' → ');
export function normalizeCombo(raw){
 const steps=normalizeSteps(raw?.steps);if(!steps.length)return null;
 const requested=['enemy','ally','self'].includes(raw.target)?raw.target:'enemy';
 const target=steps.some(s=>s.target==='selected')?requested:'self';
 const s={name:clean(raw.name,26)||'因果崩壊',type:'combo',target,power:1,cooldown:number(raw.cooldown,0,5,2),steps};
 return {...s,description:comboText(steps)};
}
export function normalizeScript(raw){
 const steps=normalizeSteps(raw?.steps,{passive:true});if(!steps.length)return null;
 const trigger=own(TRIGGERS,raw.trigger)?raw.trigger:'turn_start';
 const p={type:'script',name:clean(raw.name,26)||'異変条件',power:1,value:'',trigger,limit:number(raw.limit,1,8,2),chance:number(raw.chance,1,100,100),steps};
 return {...p,description:TRIGGERS[trigger]+'、'+p.chance+'%・戦闘中'+p.limit+'回まで：'+comboText(steps)};
}
const rnd=(a,b,rng=Math.random)=>Math.floor(rng()*(b-a+1))+a;
const pick=(a,rng=Math.random)=>a[rnd(0,a.length-1,rng)];
const commonEffects=['damage','pierce','heal','heal_percent','shield','buff_atk','buff_spd','weaken','slow','poison','stun','silence','revive','execute','gravity','hp_swap','stat_swap','steal','reflect','dispel','reset_cd','invert','expand','shrink','one_hp','barricade','detonate','sacrifice','roulette','swap_elements','scramble','extra_turn','copy'];
export function randomSteps(n=3,rank='異常',rng=Math.random,{passive=false}={}){
 const list=commonEffects.filter(x=>!passive||!['extra_turn','copy'].includes(x));
 return Array.from({length:n},()=>{
  const effect=pick(list,rng),r=EFFECTS[effect],max=Math.max(1,Math.round(r.max*(rank==='禁忌'?1:rank==='異常'?.65:.3)));
  const target=pick(r.targets.filter(x=>!passive||x!=='selected'),rng);
  return {effect,target,power:rnd(Math.min(max,10),max,rng),chance:pick([45,65,85,100,100,100],rng),condition:pick(['always','always','always',...Object.keys(CONDITIONS).slice(1)],rng),repeat:rank==='禁忌'&&rng()<.2?rnd(2,3,rng):1};
 });
}
