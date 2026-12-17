import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {initProgress} from './dungeon.js';
import {randomBytes,randomUUID,createHash,createHmac,timingSafeEqual} from 'node:crypto';

export const BOX_LIMIT=200000;
export const PAGE_SIZE=50;
const AUTO_MAX=600000;
const AUTO_COUNT=200;
const MAX_STREAM=4000000000;
const tokenPattern=/^[0-9a-f]{64}$/;
const keyOf=token=>createHash('sha256').update(token).digest('hex');
const rankOf=m=>m.rank==='禁忌'?2:m.rank==='異常'?1:0;
const searchOf=m=>[m.catalogId,m.name,m.species,m.rank||'通常',...(m.elements||[]),...(m.words||[]),...(m.passives||[m.passive]).map(x=>x?.name),...(m.skills||[]).map(x=>x.name)].filter(Boolean).join(' ');
const MONSTER_TABLE=`
CREATE TABLE IF NOT EXISTS monsters(
 seq INTEGER PRIMARY KEY AUTOINCREMENT,owner TEXT NOT NULL,id TEXT NOT NULL,
 hp INTEGER NOT NULL,atk INTEGER NOT NULL,spd INTEGER NOT NULL,rank INTEGER NOT NULL,
 search TEXT NOT NULL,data TEXT NOT NULL,UNIQUE(owner,id));
`;
const INDEXES=`
CREATE INDEX IF NOT EXISTS box_new ON monsters(owner,seq DESC);
CREATE INDEX IF NOT EXISTS box_hp ON monsters(owner,hp DESC,seq DESC);
CREATE INDEX IF NOT EXISTS box_atk ON monsters(owner,atk DESC,seq DESC);
CREATE INDEX IF NOT EXISTS box_spd ON monsters(owner,spd DESC,seq DESC);
CREATE INDEX IF NOT EXISTS box_rank ON monsters(owner,rank DESC,seq DESC);
`;
const INSERT='INSERT INTO monsters(owner,id,hp,atk,spd,rank,search,data) VALUES(?,?,?,?,?,?,?,?)';
const insertMonster=(stmt,owner,m)=>stmt.run(owner,m.id,m.hp,m.atk,m.spd,rankOf(m),searchOf(m),JSON.stringify(m));
const cloneProfile=u=>{const {box,...p}=u;return p;};
const safeMac=(actual,provided)=>typeof provided==='string'&&/^[0-9a-f]{64}$/.test(provided)&&timingSafeEqual(actual,Buffer.from(provided,'hex'));
const safeToken=t=>typeof t==='string'&&tokenPattern.test(t);
const parseProfile=row=>row?initProgress(JSON.parse(row.profile)):null;
const legacyBox=u=>Array.isArray(u.box)?u.box:[];
function validProfile(p){return p&&typeof p.id==='string'&&/^[0-9a-f-]{36}$/i.test(p.id)&&Array.isArray(p.party)&&p.party.length<=5&&Array.isArray(p.pending)&&p.pending.length<=10&&Number.isSafeInteger(p.tickets)&&p.tickets>=0&&p.stats&&typeof p.name==='string';}
function validMonster(m){return m&&typeof m.id==='string'&&/^[0-9a-f-]{36}$/i.test(m.id)&&typeof m.name==='string'&&[m.hp,m.atk,m.spd].every(Number.isSafeInteger)&&Array.isArray(m.elements)&&Array.isArray(m.weaknesses)&&Array.isArray(m.skills);}
async function* lines(stream){
 let buf=Buffer.alloc(0),total=0;
 for await(const chunkRaw of stream){
  const chunk=Buffer.isBuffer(chunkRaw)?chunkRaw:Buffer.from(chunkRaw);total+=chunk.length;
  if(total>MAX_STREAM)throw Error('引き継ぎファイルが大きすぎます');
  buf=Buffer.concat([buf,chunk]);let n;
  while((n=buf.indexOf(10))!==-1){const line=buf.subarray(0,n);buf=buf.subarray(n+1);if(line.length>500000)throw Error('保存形式が不正です');yield line;}
  if(buf.length>500000)throw Error('保存形式が不正です');
 }
 if(buf.length)throw Error('保存ファイルが途中で終了しています');
}
export class Store{
 constructor(dir=process.env.DATA_DIR||'data'){
  this.dir=path.resolve(dir);fs.mkdirSync(this.dir,{recursive:true,mode:0o700});this.file=path.join(this.dir,'arena.sqlite');
  this.db=new DatabaseSync(this.file);try{fs.chmodSync(this.file,0o600);}catch{}
  this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS users(key TEXT PRIMARY KEY,id TEXT UNIQUE NOT NULL,profile TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY,value TEXT NOT NULL);
    `+MONSTER_TABLE+INDEXES);
  this.ins=this.db.prepare(INSERT);
  // Existing Ver.1–2.1 saves are imported atomically, without changing any ID or ability.
  const old=path.join(this.dir,'arena.json');
  if(fs.existsSync(old)&&!this.db.prepare("SELECT 1 FROM meta WHERE key='legacy_imported'").get()){
   const data=JSON.parse(fs.readFileSync(old,'utf8'));
   this.tx(()=>{
    for(const [key,u] of Object.entries(data.users||{})){
     if(!tokenPattern.test(key)||!validProfile(u)||legacyBox(u).length>BOX_LIMIT)throw Error('旧版セーブの形式または容量が不正です');
     if(this.db.prepare('SELECT 1 FROM users WHERE key=? OR id=?').get(key,u.id))continue;
     const profile={...cloneProfile(u),boxCount:legacyBox(u).length};this.db.prepare('INSERT INTO users VALUES(?,?,?)').run(key,u.id,JSON.stringify(profile));
     for(const m of legacyBox(u))insertMonster(this.ins,u.id,m);
    }
    this.db.prepare("INSERT OR REPLACE INTO meta VALUES('aiUsage',?)").run(JSON.stringify(data.aiUsage||{date:'',count:0}));
    this.db.prepare("INSERT INTO meta VALUES('legacy_imported','1')").run();
   });
  }
 }
 close(){this.db.close();}
 tx(fn){this.db.exec('BEGIN IMMEDIATE');try{const r=fn();this.db.exec('COMMIT');return r;}catch(e){try{this.db.exec('ROLLBACK');}catch{}throw e;}}
 byToken(token){return safeToken(token)?parseProfile(this.db.prepare('SELECT profile FROM users WHERE key=?').get(keyOf(token))):null;}
 byId(id){return parseProfile(this.db.prepare('SELECT profile FROM users WHERE id=?').get(id));}
 userCount(){return this.db.prepare('SELECT COUNT(*) AS n FROM users').get().n;}
 create(name){
  const token=randomBytes(32).toString('hex'),id=randomUUID(),user={id,name:name||'召喚士',tickets:10,party:[],pending:[],initial:true,stats:{bossWins:0,pvpWins:0,cpuWins:0,draws:0,summons:0},created:Date.now(),boxCount:0};
  initProgress(user);this.db.prepare('INSERT INTO users VALUES(?,?,?)').run(keyOf(token),id,JSON.stringify(user));return {token,user};
 }
 save(u){this.db.prepare('UPDATE users SET profile=? WHERE id=?').run(JSON.stringify(cloneProfile(u)),u.id);}
 add(u,m){if(u.boxCount>=BOX_LIMIT)throw Error('BOX上限に達しました');insertMonster(this.ins,u.id,m);u.boxCount++;}
 updateMonster(u,m){const r=this.db.prepare('UPDATE monsters SET hp=?,atk=?,spd=?,rank=?,search=?,data=? WHERE owner=? AND id=?').run(m.hp,m.atk,m.spd,rankOf(m),searchOf(m),JSON.stringify(m),u.id,m.id);if(!r.changes)throw Error('所有モンスターが見つかりません');}
 remove(u,id){const r=this.db.prepare('DELETE FROM monsters WHERE owner=? AND id=?').run(u.id,id);if(!r.changes)return false;u.boxCount--;return true;}
 get(u,id){if(typeof id!=='string')return null;const row=this.db.prepare('SELECT data FROM monsters WHERE owner=? AND id=?').get(u.id,id);return row?JSON.parse(row.data):null;}
 team(u){return u.party.map(id=>this.get(u,id)).filter(Boolean).slice(0,5);}
 all(u){return this.db.prepare('SELECT data FROM monsters WHERE owner=? ORDER BY seq ASC').all(u.id).map(x=>JSON.parse(x.data));}
 page(u,{page=1,sort='new',filter=''}={}){
  const orders={new:'seq DESC',hp:'hp DESC,seq DESC',atk:'atk DESC,seq DESC',spd:'spd DESC,seq DESC',rank:'rank DESC,seq DESC'};
  const order=Object.hasOwn(orders,sort)?orders[sort]:orders.new;
  const q=String(filter||'').slice(0,100).trim(),where='owner=?'+(q?' AND instr(search,?)>0':'');
  const params=q?[u.id,q]:[u.id];const total=q?this.db.prepare('SELECT COUNT(*) AS n FROM monsters WHERE '+where).get(...params).n:u.boxCount;
  const pages=Math.max(1,Math.ceil(total/PAGE_SIZE)),p=Math.max(1,Math.min(pages,Math.floor(Number(page)||1)));
  const rows=this.db.prepare('SELECT data FROM monsters WHERE '+where+' ORDER BY '+order+' LIMIT ? OFFSET ?').all(...params,PAGE_SIZE,(p-1)*PAGE_SIZE);
  return {items:rows.map(x=>JSON.parse(x.data)),total,page:p,pages,pageSize:PAGE_SIZE};
 }
 backup(token){
  const secret=process.env.SAVE_SECRET||'',u=this.byToken(token);
  if(secret.length<32||!u||u.boxCount>AUTO_COUNT)return null;
  const {boxCount,...profile}=u;const user={...profile,box:this.all(u)};
  const payload=Buffer.from(JSON.stringify({v:1,key:keyOf(token),user}),'utf8').toString('base64url');if(payload.length+65>AUTO_MAX)return null;
  return payload+'.'+createHmac('sha256',secret).update(payload).digest('hex');
 }
 restore(token,backup){
  if(!safeToken(token))return null;
  const existing=this.byToken(token);if(existing)return existing;
  const secret=process.env.SAVE_SECRET||'';
  if(secret.length<32||typeof backup!=='string'||backup.length>AUTO_MAX)return null;
  const [payload,mac,extra]=backup.split('.');if(extra||!payload||!safeMac(createHmac('sha256',secret).update(payload).digest(),mac))return null;
  let d;try{d=JSON.parse(Buffer.from(payload,'base64url').toString('utf8'));}catch{return null;}
  if(d.v!==1||d.key!==keyOf(token)||!validProfile(d.user)||legacyBox(d.user).length>BOX_LIMIT||this.byId(d.user.id))return null;
  const u={...cloneProfile(d.user),boxCount:legacyBox(d.user).length};
  this.tx(()=>{this.db.prepare('INSERT INTO users VALUES(?,?,?)').run(keyOf(token),u.id,JSON.stringify(u));for(const m of legacyBox(d.user))insertMonster(this.ins,u.id,m);});return u;
 }
 // A read transaction on its own connection makes a consistent, bounded-memory snapshot.
 *exportLines(token){
  const secret=process.env.SAVE_SECRET||'';if(!safeToken(token)||secret.length<32)throw Error('SAVE_SECRETを設定してください');
  const db=new DatabaseSync(this.file,{readOnly:true});db.exec('PRAGMA busy_timeout=5000; BEGIN');
  try{
   const u=parseProfile(db.prepare('SELECT profile FROM users WHERE key=?').get(keyOf(token)));if(!u)throw Error('セーブがありません');
   const h=createHmac('sha256',secret);
   const line=x=>{const l=JSON.stringify(x)+'\n';h.update(l);return l;};
   yield line({format:'monster-forge-transfer-v2',token,profile:u,boxCount:u.boxCount,exportedAt:new Date().toISOString()});
   for(const row of db.prepare('SELECT data FROM monsters WHERE owner=? ORDER BY seq ASC').iterate(u.id)){const l=row.data+'\n';h.update(l);yield l;}
   yield JSON.stringify({mac:h.digest('hex')})+'\n';
  }finally{try{db.exec('ROLLBACK');}catch{}db.close();}
 }
 async importStream(token,stream){
  if(!safeToken(token))throw Error('接続キーが不正です');
  const existing=this.byToken(token);if(existing)return existing;
  const secret=process.env.SAVE_SECRET||'';if(secret.length<32)throw Error('SAVE_SECRETを設定してください');
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'forge-transfer-')),file=path.join(temp,'rows.sqlite');
  const stage=new DatabaseSync(file);stage.exec('PRAGMA journal_mode=DELETE; PRAGMA synchronous=OFF;'+MONSTER_TABLE);
  const ins=stage.prepare(INSERT),h=createHmac('sha256',secret);
  let head=null,count=0,verified=false;
  try{
   stage.exec('BEGIN');
   for await(const line of lines(stream)){
    let d;try{d=JSON.parse(line.toString('utf8'));}catch{throw Error('引き継ぎファイルが不正です');}
    if(verified)throw Error('引き継ぎファイルが不正です');
    if(!head){if(d.format!=='monster-forge-transfer-v2'||d.token!==token||!validProfile(d.profile)||!Number.isInteger(d.boxCount)||d.boxCount<0||d.boxCount>BOX_LIMIT||d.profile.boxCount!==d.boxCount)throw Error('引き継ぎファイルのヘッダーが不正です');head=d;h.update(line);h.update('\n');continue;}
    if(count===head.boxCount){if(!safeMac(h.digest(),d.mac))throw Error('引き継ぎファイルの署名が一致しません');verified=true;continue;}
    if(!validMonster(d))throw Error('モンスターのデータが不正です');
    h.update(line);h.update('\n');insertMonster(ins,head.profile.id,d);count++;
   }
   if(!verified||!head||count!==head.boxCount)throw Error('引き継ぎファイルが途中で終了しています');
   stage.exec('COMMIT');stage.close();
   const latest=this.byToken(token);if(latest)return latest;
   if(this.byId(head.profile.id))throw Error('同じアカウントが既に存在します');
   const u=cloneProfile(head.profile);
   this.db.prepare('ATTACH DATABASE ? AS transfer_db').run(file);
   try{this.tx(()=>{
    this.db.prepare('INSERT INTO users VALUES(?,?,?)').run(keyOf(token),u.id,JSON.stringify(u));
    this.db.exec('INSERT INTO monsters(owner,id,hp,atk,spd,rank,search,data) SELECT owner,id,hp,atk,spd,rank,search,data FROM transfer_db.monsters ORDER BY seq ASC');
   });}finally{this.db.exec('DETACH DATABASE transfer_db');}
   return u;
  }finally{try{stage.close();}catch{}fs.rmSync(temp,{recursive:true,force:true});}
 }
 canUseAI(){
  if(!process.env.OPENAI_API_KEY)return false;
  const date=new Date().toISOString().slice(0,10),old=this.db.prepare("SELECT value FROM meta WHERE key='aiUsage'").get();
  let usage=old?JSON.parse(old.value):{date,count:0};if(usage.date!==date)usage={date,count:0};
  const lim=Number(process.env.AI_DAILY_LIMIT??100);if(!Number.isFinite(lim)||usage.count>=lim)return false;
  usage.count++;this.db.prepare("INSERT OR REPLACE INTO meta VALUES('aiUsage',?)").run(JSON.stringify(usage));return true;
 }
}
export function publicUser(u,store){
 initProgress(u);return {id:u.id,name:u.name,tickets:u.tickets,inventory:u.inventory,dungeon:u.dungeon,dungeonStats:u.dungeonStats,boxCount:u.boxCount,boxLimit:BOX_LIMIT,box:u.boxCount<=PAGE_SIZE?store.all(u):[],party:u.party,partyMons:store.team(u),pending:u.pending,initial:u.initial,stats:u.stats};
}
