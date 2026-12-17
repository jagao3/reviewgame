// 管理者専用。自分で旧版サーバーから取得したデータのみを署名する。
// ゲームサーバーは未署名ファイルを受け付けない。第三者の未署名ファイルを信頼しないこと。
import fs from 'node:fs';
import {createHash,createHmac} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {RULES,PASSIVES,ELEMENTS,SPECIES,RANKS,baseStats} from '../lib/generator.js';
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const text=(x,n)=>typeof x==='string'&&x.length<=n;
const int=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
function check(x,msg){if(!x)throw Error('旧版データ形式エラー：'+msg);}
function checkedPassive(p){
 check(p&&PASSIVES.includes(p.type)&&text(p.name,100)&&text(p.description,300)&&text(p.value,30)&&int(p.power,0,1000),'特性');
 return {type:p.type,power:p.power,value:p.value,name:p.name,description:p.description};
}
function checkedMonster(m){
 check(m&&uuid(m.id)&&text(m.name,60)&&m.name.length>0&&SPECIES.includes(m.species),'モンスター基本情報');
 const base=baseStats(m.name);check(m.hp===base.hp&&m.atk===base.atk&&int(m.spd,1,300),'HP・ATK・SPD');
 check(Array.isArray(m.words)&&m.words.length<=5&&m.words.every(w=>text(w,24)),'生成単語');
 check([m.elements,m.weaknesses].every(a=>Array.isArray(a)&&a.length<=4&&a.every(e=>ELEMENTS.includes(e))),'属性・弱点');
 check(text(m.lore,320)&&['ai','local'].includes(m.source)&&int(m.art,0,15)&&int(m.created,0,Number.MAX_SAFE_INTEGER),'外見・説明');
 check(Array.isArray(m.skills)&&m.skills.length<=6,'技一覧');
 const skills=m.skills.map(s=>{
 const rule=typeof s?.type==='string'&&Object.hasOwn(RULES,s.type)?RULES[s.type]:null;
 check(rule&&rule.targets.includes(s.target)&&int(s.power,1,rule.max)&&int(s.cooldown,0,5)&&text(s.name,100)&&text(s.description,500),'技');
 return {type:s.type,target:s.target,power:s.power,cooldown:s.cooldown,name:s.name,description:s.description};
 });
 const passive=checkedPassive(m.passive);
 const out={id:m.id,name:m.name,words:m.words,species:m.species,elements:m.elements,weaknesses:m.weaknesses,hp:m.hp,atk:m.atk,spd:m.spd,passive,skills,source:m.source,art:m.art,lore:m.lore,created:m.created};
 if(m.passives!==undefined){check(Array.isArray(m.passives)&&m.passives.length<=3,'複数特性');out.passives=m.passives.map(checkedPassive);}
 if(m.rank!==undefined){check(RANKS.includes(m.rank),'個体区分');out.rank=m.rank;}
 return out;
}
export function signLegacy(data,secret){
 if(typeof secret!=='string'||secret.length<32)throw Error('SAVE_SECRETを32文字以上で設定してください。');
 check(data?.format==='monster-forge-legacy-v1'&&typeof data.token==='string'&&/^[0-9a-f]{64}$/.test(data.token),'ファイル形式');
 const u=data.user;
 check(u&&uuid(u.id)&&text(u.name,20)&&u.name.length>0&&int(u.tickets,0,100000000)&&typeof u.initial==='boolean','プレイヤー情報');
 check(Array.isArray(u.box)&&u.box.length<=50&&Array.isArray(u.pending)&&u.pending.length<=10,'BOX・未処理');
 const box=u.box.map(checkedMonster),pending=u.pending.map(checkedMonster),ids=[...box,...pending].map(m=>m.id);
 check(new Set(ids).size===ids.length,'モンスターID重複');
 check(Array.isArray(u.party)&&u.party.length<=5&&new Set(u.party).size===u.party.length&&u.party.every(id=>box.some(m=>m.id===id)),'パーティー');
 const keys=['bossWins','pvpWins','cpuWins','draws','summons'];
 check(u.stats&&keys.every(k=>int(u.stats[k],0,100000000)),'戦績');
 const user={id:u.id,name:u.name,tickets:u.tickets,box,party:u.party,pending,initial:u.initial,stats:Object.fromEntries(keys.map(k=>[k,u.stats[k]])),created:int(u.created,0,Number.MAX_SAFE_INTEGER)?u.created:Date.now()};
 const key=createHash('sha256').update(data.token).digest('hex'),payload=Buffer.from(JSON.stringify({v:1,key,user}),'utf8').toString('base64url');
 const mac=createHmac('sha256',secret).update(payload).digest('hex');
 const backup=payload+'.'+mac;check(backup.length<=600000,'保存サイズ');
 return {format:'monster-forge-transfer-v1',gameVersion:'2.1.0',token:data.token,backup,exportedAt:new Date().toISOString(),playerName:user.name};
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===fs.realpathSync(process.argv[1])){
 try{
 const [input,output,confirm]=process.argv.slice(2);
 if(!input||!output||confirm!=='--confirm-owner')throw Error('使い方: node --env-file-if-exists=.env tools/sign-legacy-save.js 旧版.json 引き継ぎ.json --confirm-owner');
 if(fs.statSync(input).size>750000)throw Error('ファイルが大きすぎます');
 const signed=signLegacy(JSON.parse(fs.readFileSync(input,'utf8')),process.env.SAVE_SECRET);
 fs.writeFileSync(output,JSON.stringify(signed,null,2),{mode:0o600,flag:'wx'});console.log('引き継ぎファイル作成完了：'+output);
 }catch(e){console.error(e.message);process.exitCode=1;}
}
