import {EFFECTS,SELECTORS,CONDITIONS,TRIGGERS,normalizeCombo,normalizeScript,comboText,randomSteps} from './chaos.js';
import {CATALOG,CATALOG_BY_ID} from './catalog.js';
import {randomUUID,createHash} from 'node:crypto';
export const ELEMENTS=['炎','氷','雷','岩','影','光','鋼','水','風','草','毒','無','時','夢','音','重力','混沌','食','宇宙'];
export const SPECIES=['竜','狼','鳥','巨人','霊','妖精','獣','蛇'];
export const TARGETS=['enemy','enemies','ally','allies','self'];
const E=['enemy','enemies'], A=['self','ally','allies'];
export const RULES={
 damage:{targets:E,max:1000,text:(p,t)=>t+'にATKの'+p+'%ダメージ'},
 heal:{targets:A,max:1000,text:(p,t)=>t+'のHPを'+p+'回復'},
 shield:{targets:A,max:1000,text:(p,t)=>t+'にバリア'+p+'付与'},
 buff_atk:{targets:A,max:300,text:(p,t)=>t+'のATK +'+p+'（戦闘中）'},
 buff_spd:{targets:A,max:300,text:(p,t)=>t+'のSPD +'+p+'（次ラウンド反映）'},
 poison:{targets:E,max:150,text:(p,t)=>t+'に毒'+p+'ダメージ×3行動'},
 stun:{targets:E,max:1,text:(p,t)=>t+'の次の行動を無効化'},
 revive:{targets:['ally','allies'],max:1000,text:(p,t)=>t+'をHP'+p+'で復活（戦闘不能者のみ）'},
 drain:{targets:E,max:700,text:(p,t)=>t+'にATKの'+p+'%ダメージ、与ダメージの半分を回復'},
 chaos_hit:{targets:['self'],max:600,text:p=>'敵も味方も含むランダムな生存者にATKの1〜'+p+'%ダメージを3回'},
 execute:{targets:['enemy'],max:75,text:p=>'敵1体を'+p+'%の確率で即死させる（失敗時は何も起きない）'},
 hp_swap:{targets:['enemy','ally'],max:1,text:(p,t)=>t+'と自身の現在HPを交換（それぞれの最大HPまで）'},
 stat_swap:{targets:['enemy','ally'],max:1,text:(p,t)=>t+'と自身の基礎ATK・SPDを交換（戦闘中）'},
 steal:{targets:['enemy'],max:200,text:p=>'敵1体からATKを最大'+p+'奪う（戦闘中）'},
 blast:{targets:['enemies'],max:300,text:p=>'敵全体に自身の最大HPの'+p+'%ダメージ。その後自身は戦闘不能（復活特性は有効）'},
 reflect:{targets:A,max:100,text:(p,t)=>t+'に反射'+p+'%（次の被ダメージ2回、攻撃者に返す）'},
 copy:{targets:['enemy','ally'],max:1,text:(p,t)=>t+'の技を丸ごとコピー（戦闘中。自分自身は対象外）'},
 reset_cd:{targets:A,max:1,text:(p,t)=>t+'の技のクールダウンを解除（この技自体を除く）'},
 extra_turn:{targets:['self'],max:1,text:()=>'直後にもう一度行動（自身につき1ラウンド1回まで）'},
 mutate:{targets:['self'],max:300,text:p=>'自身のATK・SPDをそれぞれ- '+p+'〜+ '+p+'ランダム変化（戦闘中）'},
 multi_hit:{targets:['enemy'],max:300,text:p=>'敵1体にATKの'+p+'%ダメージを3回'},
 gravity:{targets:E,max:90,text:(p,t)=>t+'の現在HPの'+p+'%を直接削る（バリア無視）'},
 silence:{targets:E,max:3,text:(p,t)=>t+'の通常攻撃以外の技を封じる（次の'+p+'行動）'},
 dispel:{targets:['enemy','enemies','ally','allies'],max:1,text:(p,t)=>t+'のバリア・反射・ATK/SPD変化・毒・行動不能・封印を解除（基礎値交換は残る）'},
 roulette:{targets:['self'],max:250,text:p=>'運試し：敵味方のランダム1体に'+p+'ダメージ／回復／ATK上昇／毒のいずれか'},
};
export const TYPES=Object.keys(RULES);
export const PASSIVES=['none','ally_element','ally_species','same_name','low_hp','on_ally_death','heal_turn','guard','rebirth','death_blast','counter','rage','death_rage','random_turn','enemy_swarm','dodge','lucky_start','doom_link','last_stand','lifesteal'];
export const RANKS=['通常','異常','禁忌'];
const prefixes=['紅蓮','氷晶','雷鳴','黒曜','月影','白銀','深海','星屑','翠風','黄金','静寂','虚空','砂嵐','幻夢','霧雨','魔導','永劫','夜明け','古代','極光','流星','蒼炎','花霞','鋼鉄','毒霧','深緑','冥界','水晶','残業','宇宙','逆さま','絶対','無限','終末','領収書','無重力','爆発','いちご','深夜','冷蔵庫','味噌汁','バグ','お昼寝','自販機','茶碗','消しゴム','月曜日','布団','電子レンジ','落書き','課題','鍋','透明','踊る','虹色','虚無','プリン','ラーメン','無職','カレー','Wi-Fi','非常口','悪夢','おにぎり','裁判所','メトロノーム','無限列車','迷子','拍手','曜日','給食','歯車','目覚まし','黒歴史','消滅','未定','エラー','じゃんけん'];
const suffixes=['ドラゴン','ウルフ','グリフォン','ゴーレム','レイス','フェアリー','ガーディアン','サーペント'];
const absurd=['無限増殖','昨日の','エラー','動く','さかさまの','爆睡','謎の','反逆の','時空の','究極の','給食','第三の','うっかり','無重力','禁断の'];
export const rand=(a,b)=>Math.floor(Math.random()*(b-a+1))+a;
export const pick=a=>a[rand(0,a.length-1)];
function sample(a,n){const r=[...a];for(let i=r.length-1;i>0;i--){let j=rand(0,i);[r[i],r[j]]=[r[j],r[i]];}return r.slice(0,n);}
export const clean=(v,max=40)=>typeof v==='string'?v.trim().slice(0,max):'';
const clamp=(n,a,b,d)=>Number.isFinite(Number(n))?Math.max(a,Math.min(b,Math.round(Number(n)))):d;
const enumVal=(v,arr,d)=>arr.includes(v)?v:d;
export function baseStats(name){
 const h=createHash('sha256').update(name.normalize('NFKC')).digest();
 // Ver.1 compatibility: exactly the same calculation for all existing and new names.
 return {hp:100+h.readUInt16BE(0)%141,atk:20+h.readUInt16BE(2)%51};
}
const targetLabel={enemy:'敵1体',enemies:'敵全体',ally:'味方1体',allies:'味方全体',self:'自身'};
export function skillText(s){if(s.type==='combo')return comboText(s.steps||[]);return RULES[s.type]?.text(s.power,targetLabel[s.target])||'効果なし';}
export function passiveText(p){
 switch(p.type){
 case 'ally_element':return '味方の'+p.value+'属性1体につきATK +'+p.power;
 case 'ally_species':return '味方の'+p.value+'種族1体につきATK +'+p.power;
 case 'same_name':return '同名の味方1体につきATK +'+p.power;
 case 'low_hp':return 'HP半分以下でATK +'+p.power;
 case 'on_ally_death':return '味方が倒れるたびにHP '+p.power+'回復';
 case 'heal_turn':return '行動開始時にHP '+p.power+'回復';
 case 'guard':return '味方へのダメージの'+p.power+'%を肩代わり';
 case 'rebirth':return '戦闘不能時、戦闘中1回だけHP '+p.power+'で復活';
 case 'death_blast':return '戦闘不能時に敵全体に'+p.power+'のダメージ';
 case 'counter':return '攻撃によるHPダメージの'+p.power+'%を攻撃者に返す';
 case 'rage':return '行動開始時にATK +'+p.power+'（戦闘中）';
 case 'death_rage':return '味方が倒れるたびにATK +'+p.power+'（戦闘中）';
 case 'random_turn':return '行動開始時、HP回復・自傷ダメージ・ATK上昇のいずれかが'+p.power+'発生';
 case 'enemy_swarm':return '生存する敵1体につきATK +'+p.power;
 case 'dodge':return '直接攻撃によるダメージを'+p.power+'%で回避';
 case 'lucky_start':return '戦闘開始時、ランダムな味方1体にバリア'+p.power;
 case 'doom_link':return '戦闘不能時、生存中の敵1体のSPD -'+p.power;
 case 'last_stand':return '最後の生存者になっている間、ATK +'+p.power;
 case 'lifesteal':return '直接攻撃で与えたHPダメージの'+p.power+'%を回復';
 default:return 'なし';
 }
}
function normalizeSkill(raw){
 if(!raw||typeof raw!=='object')return null;
 if(raw.type==='combo')return normalizeCombo(raw);
 const type=enumVal(raw.type,TYPES,'damage'),rule=RULES[type],valid=rule.targets;
 const target=enumVal(raw.target,valid,valid[0]);
 const power=clamp(raw.power,1,rule.max,Math.min(rule.max,30));
 const s={name:clean(raw.name,26)||'異界の技',type,target,power,cooldown:clamp(raw.cooldown,0,5,1)};
 return {...s,description:skillText(s)};
}
function normalizePassive(raw,element,species){
 if(raw?.type==='script')return normalizeScript(raw)||normalizePassive(null,element,species);
 const type=enumVal(raw?.type,PASSIVES,'none');
 const max={guard:75,dodge:65,counter:100,lifesteal:100,death_blast:250,lucky_start:500,rebirth:1000}[type]||200;
 const power=type==='none'?0:clamp(raw?.power,1,max,18);
 const value=type==='ally_element'?enumVal(raw?.value,ELEMENTS,element||'炎'):type==='ally_species'?enumVal(raw?.value,SPECIES,species):'';
 const p={type,power,value,name:type==='none'?'なし':clean(raw?.name,26)||'異界の加護'};
 return {...p,description:passiveText(p)};
}
export function normalizeMonster(raw,source='local'){
 if(!raw||typeof raw!=='object')throw Error('生成形式が不正');
 const name=clean(raw.name,30).normalize('NFKC')||pick(prefixes)+pick(suffixes);
 const species=enumVal(raw.species,SPECIES,pick(SPECIES)),rank=enumVal(raw.rank,RANKS,'通常');
 const elements=[...new Set(Array.isArray(raw.elements)?raw.elements.filter(x=>ELEMENTS.includes(x)).slice(0,4):[])];
 const weaknesses=[...new Set(Array.isArray(raw.weaknesses)?raw.weaknesses.filter(x=>ELEMENTS.includes(x)).slice(0,4):[])];
 const skills=(Array.isArray(raw.skills)?raw.skills:[]).slice(0,6).map(normalizeSkill).filter(Boolean);
 let passives=(Array.isArray(raw.passives)?raw.passives:[raw.passive]).slice(0,3).map(p=>normalizePassive(p,elements[0],species)).filter(p=>p.type!=='none');
 passives=passives.filter((p,i)=>p.type==='script'||passives.findIndex(q=>q.type===p.type&&q.value===p.value)===i);
 const passive=passives[0]||normalizePassive(null);
 return {id:randomUUID(),...(CATALOG_BY_ID.has(raw.catalogId)?{catalogId:raw.catalogId}:{}),name,words:(Array.isArray(raw.words)?raw.words:[]).filter(x=>typeof x==='string').map(x=>clean(x,12)).filter(Boolean).slice(0,5),species,elements,weaknesses,...baseStats(name),spd:clamp(raw.spd,1,300,rand(15,180)),passive,passives,skills,source,rank,art:SPECIES.indexOf(species)+(rank==='通常'?0:8),lore:clean(raw.lore,160)||'異界より召喚された謎多き存在。',created:Date.now()};
}
const NAMES={damage:'終焉撃',heal:'生命の無限おかわり',shield:'絶対結界',buff_atk:'限界突破',buff_spd:'超加速',poison:'世界汚染',stun:'時の封鎖',revive:'死者蘇生',drain:'命脈吸収',chaos_hit:'無差別乱射',execute:'存在抹消',hp_swap:'命の物々交換',stat_swap:'魂の取り違え',steal:'強奪',blast:'最後の花火',reflect:'逆襲鏡',copy:'完全模倣',reset_cd:'時間巻き戻し',extra_turn:'俺のターン',mutate:'突然変異',multi_hit:'三重災害',gravity:'時空圧縮',silence:'言論封鎖',dispel:'全部なかったことに',roulette:'異界ルーレット'};
export function procedural(){
 const i=rand(0,7),el=pick(ELEMENTS),prefix=pick(prefixes),first=pick(absurd);
 const roll=Math.random(),rank=roll<.48?'通常':roll<.84?'異常':'禁忌';
 const name=(rank==='通常'?prefix:first+prefix)+suffixes[i];
 const count=rank==='禁忌'?rand(3,6):rank==='異常'?rand(2,5):rand(1,4);
 const types=sample(TYPES,count);
 if(rank!=='通常'&&!types.some(t=>TYPES.indexOf(t)>=9))types[0]=pick(TYPES.slice(9));
 const skills=types.map(type=>{
   const rule=RULES[type];
   const high=Math.max(1,rank==='禁忌'?rule.max:Math.round(rule.max*(rank==='異常'?.68:.35)));
   let power=rule.max===1?1:rand(Math.min(high,rank==='禁忌'?40:8),high);
   return {name:prefix+NAMES[type],type,target:pick(rule.targets),power,cooldown:rand(0,rank==='禁忌'?2:4)};
 });
 const pcount=rank==='禁忌'?3:rank==='異常'?rand(1,2):rand(0,1);
 const passives=sample(PASSIVES.slice(1),pcount).map(type=>({type,name:prefix+'・'+({rebirth:'何度でも',death_blast:'置き土産',counter:'倍返し',rage:'無限成長',random_turn:'賭け事',guard:'壁役',dodge:'すり抜け',doom_link:'呪い',last_stand:'孤独の極み'}[type]||'異界契約'),power:rand(8,rank==='禁忌'?170:rank==='異常'?100:45),value:type==='ally_species'?pick(SPECIES):pick(ELEMENTS)}));
 return normalizeMonster({name,rank,words:[first,prefix,el,SPECIES[i]],species:SPECIES[i],elements:Math.random()<.12?[]:sample(ELEMENTS,rand(1,rank==='禁忌'?4:2)),weaknesses:Math.random()<.28?[]:sample(ELEMENTS,rand(1,3)),spd:rand(1,rank==='禁忌'?300:180),skills,passives,lore:first+prefix+'の力を宿した'+SPECIES[i]+'。'+pick(['自身の存在理由を知らない。','異界の常識を破壊する。','戦いのたびに世界が歪む。','敵か味方かもよく分からない。','ごはん時にはとても凶暴になる。'])});
}
const rollRank=()=>{const n=Math.random();return n<.42?'通常':n<.78?'異常':'禁忌';};
function combo(name,steps,target='self',cooldown=1){return {name,type:'combo',target,steps,cooldown};}
function signature(c){return combo(c.signature,c.steps,c.steps.some(s=>s.target==='selected')?'enemy':'self',2);}
function script(name,steps,trigger=pick(Object.keys(TRIGGERS))){return {type:'script',name,trigger,chance:rand(70,100),limit:rand(1,4),steps};}
function catalogMonster(c,raw=null,source='local'){
 const rank=raw&&RANKS.includes(raw.rank)?raw.rank:rollRank(),base=raw||procedural();
 const generatedSkills=Array.isArray(base.skills)?base.skills.slice(0,4):[];
 const extra=combo(c.word+'の大異変',randomSteps(rank==='禁忌'?4:3,rank),'enemy',rand(0,3));
 const passives=Array.isArray(base.passives)?base.passives.slice(0,2):[];
 return normalizeMonster({...base,name:c.name,catalogId:c.id,words:[c.word,c.species,...(Array.isArray(base.words)?base.words:[])],species:c.species,rank,elements:Array.isArray(raw?.elements)?[c.element,...raw.elements]:[c.element,pick(ELEMENTS)],weaknesses:Array.isArray(raw?.weaknesses)?raw.weaknesses:[c.weakness],skills:[signature(c),...generatedSkills,extra],passives:[script(c.word+'の予兆',randomSteps(2,rank,Math.random,{passive:true})),...passives],lore:raw?.lore||c.word+'と'+c.species+'が融合した異界の生命体。固有技「'+c.signature+'」を持つ。'},source);
}
export function chaosProcedural(c=null){
 if(c)return catalogMonster(c);
 const base=procedural(),rank=base.rank;
 return normalizeMonster({...base,skills:[combo(base.words[0]+'・因果崩壊',randomSteps(rank==='禁忌'?4:3,rank),'enemy',rand(0,3)),...base.skills.slice(0,4),combo(base.words[1]+'の世界改変',randomSteps(3,rank),'self',2)],passives:[script(base.words[0]+'の法則',randomSteps(2,rank,Math.random,{passive:true})),...base.passives.slice(0,2)]});
}
export function summonPlan(count){return Array.from({length:count},()=>Math.random()<.8?pick(CATALOG):null);}
export function catalogPreview(){return CATALOG.map(c=>{const s=normalizeCombo(signature(c));return {id:c.id,name:c.name,species:c.species,element:c.element,weakness:c.weakness,icon:c.icon,rank:c.rank,signature:c.signature,description:s.description,steps:s.steps,target:s.target,...baseStats(c.name)};});}
const format='{"monsters":[{"name":"日本語名","rank":"禁忌","words":["冷蔵庫","時間","竜"],"species":"竜","elements":["時"],"weaknesses":["食"],"spd":220,"passives":[{"type":"script","name":"死後の再起動","trigger":"death","chance":100,"limit":2,"steps":[{"effect":"revive","target":"fallen_ally","power":100,"chance":100,"condition":"always","repeat":1}]}],"skills":[{"name":"技名","type":"combo","target":"enemy","cooldown":1,"steps":[{"effect":"hp_swap","target":"selected","power":1,"chance":100,"condition":"always","repeat":1},{"effect":"pierce","target":"all_enemies","power":90,"chance":75,"condition":"self_low","repeat":2}]}],"lore":"短い説明"}]}';
export async function generate(count,allowAI=true){
 const plan=summonPlan(count);
 const fallback=()=>plan.map(c=>chaosProcedural(c));
 if(!process.env.OPENAI_API_KEY||!allowAI)return fallback();
 try{
 const rules=Object.entries(RULES).map(([t,r])=>t+': target='+r.targets.join('/')+', power=1..'+r.max).join('; ');
 const effects=Object.entries(EFFECTS).map(([k,r])=>k+': '+r.desc(Math.min(r.max,50))+' power=1..'+r.max+' targets='+r.targets.join('/')).join('; ');
 const prompt='オリジナル日本語モンスター生成。著名既存キャラクター禁止。指定された図鑑名の個体はその名前を使い、自由枠は日用品・概念・宇宙・感情など異質な単語1〜5個を組み合わせた完全オリジナル名を創造。ゲームバランス不要。HP/ATKは別途決定。JSONのみ。種族 '+SPECIES.join('/')+' 属性・弱点 '+ELEMENTS.join('/')+' SPD1〜300、ランク 通常/異常/禁忌。技は0〜4個、特性0〜2個。各技は既存単体効果またはtype=combo（steps1〜4段階、target enemy/ally/self、cooldown0〜5）。各step: effect, target, power, chance1〜100, condition, repeat1〜3。特性はtype=script（trigger,limit1〜8,chance1〜100,steps）または既存特性。script内extra_turn/copy不可。限界を攻める極端で奇怪な組合せを優先。技ルール '+rules+'; 組合せ効果 '+effects+'; 条件 '+Object.keys(CONDITIONS).join('/')+'; 特性発動 '+Object.keys(TRIGGERS).join('/')+'; 既存特性 '+PASSIVES.join('/')+'; 出力形式 '+format;
 const names=plan.map((c,i)=>(i+1)+': '+(c?c.name+'（'+c.word+'・'+c.species+'）':'自由創造枠')).join(' / ');
 const res=await fetch('https://api.openai.com/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+process.env.OPENAI_API_KEY,'Content-Type':'application/json'},signal:AbortSignal.timeout(28000),body:JSON.stringify({model:process.env.OPENAI_MODEL||'gpt-4.1-mini',response_format:{type:'json_object'},max_completion_tokens:12000,messages:[{role:'system',content:prompt},{role:'user',content:count+'体生成。monstersの長さは必ず'+count+'。順番を守る：'+names+'。乱数 '+randomUUID()}]})});
 if(!res.ok)throw Error('HTTP '+res.status);
 const result=await res.json(),data=JSON.parse(result.choices[0].message.content);
 if(!Array.isArray(data.monsters)||data.monsters.length!==count)throw Error('生成数が不一致');
 return data.monsters.map((m,i)=>{if(!m||typeof m!=='object')return chaosProcedural(plan[i]);if(plan[i])return catalogMonster(plan[i],m,'ai');
 const normalized=normalizeMonster(m,'ai');if(!normalized.skills.some(s=>s.type==='combo'))normalized.skills=[normalizeCombo(combo('因果崩壊',randomSteps(3,normalized.rank),'enemy')),...normalized.skills.slice(0,5)];if(!normalized.passives.some(p=>p.type==='script'))normalized.passives=[normalizeScript(script('異変条件',randomSteps(2,normalized.rank,Math.random,{passive:true}))),...normalized.passives.slice(0,2)];normalized.passive=normalized.passives[0];return normalized;});
 }catch(e){console.warn('AI generation fallback:',e.message);return fallback();}
}
export {catalogMonster};
