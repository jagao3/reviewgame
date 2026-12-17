import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes} from 'node:crypto';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {Store,publicUser,BOX_LIMIT} from './lib/store.js';
import {generate,procedural,clean,catalogPreview} from './lib/generator.js';
import {createBattle,battleView,act,autoAct,finish} from './lib/battle.js';
import {ITEMS,REWARD_SLOTS,rewardOffer,phaseInfo,initProgress,newDungeon,dungeonEnemies,settleDungeon,applyItem} from './lib/dungeon.js';

const root=path.dirname(fileURLToPath(import.meta.url)), store=new Store();
const matches=new Map(),active=new Map(),locks=new Set(),rooms=new Map(),queue=new Map(),seen=new Map(),rates=new Map(),guestRates=new Map(),cpuDue=new Map();
let importing=false;
const catalog=catalogPreview();
const PORT=Number(process.env.PORT||3000);
const fail=(message,status=400)=>Object.assign(Error(message),{status});
function send(res,status,body){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(body));}
async function body(req){let content='';for await(const chunk of req){content+=chunk;if(content.length>(['/api/restore','/api/transfer/import'].includes(new URL(req.url,'http://localhost').pathname)?700000:16000))throw fail('リクエストが大きすぎます',413);}try{return content?JSON.parse(content):{};}catch{throw fail('JSON形式が不正です');}}
function current(u){const id=active.get(u.id);return id?matches.get(id):null;}
function assertIdle(u){if(locks.has(u.id))throw fail('処理中です。しばらくお待ちください',409);if(current(u)?.status==='active')throw fail('対戦中は変更できません',409);}
function removeWait(u){queue.delete(u.id);for(const [code,r] of rooms)if(r.user.id===u.id)rooms.delete(code);}
function dungeonPreview(u){
 const phase=u.dungeon&&['ready','fighting'].includes(u.dungeon.status)?u.dungeon.phase:1;
 return {...rewardOffer(phase),difficulty:phaseInfo(phase)};
}
function state(u,token){
  u=store.byId(u.id);
  if(u.pending.length&&u.boxCount<BOX_LIMIT&&!locks.has(u.id)&&current(u)?.status!=='active'){store.tx(()=>{flushPending(u);store.save(u);});}
  const b=current(u);
  if(u.dungeon?.status==='fighting'&&(!b||b.id!==u.dungeon.attemptId)){
    // Server restarts cannot preserve in-memory battles. Replay the unfinished floor,
    // never reset cleared floors or award a reward for the interrupted attempt.
    u.dungeon.status='ready';u.dungeon.attemptId=null;u.dungeon.interrupted=true;store.save(u);
  }
  const backup=store.backup(token);
  const room=[...rooms].find(([,r])=>r.user.id===u.id);
  return {user:publicUser(u,store),backup,autoBackupAvailable:Boolean(backup),match:b?.id||null,battleStatus:b?.status||null,queue:queue.has(u.id),room:room?.[0]||null,aiEnabled:Boolean(process.env.OPENAI_API_KEY),version:'3.1.5',catalogCount:catalog.length,itemCatalog:ITEMS,rewardSlots:REWARD_SLOTS,dungeonOffer:dungeonPreview(u),backupEnabled:(process.env.SAVE_SECRET||'').length>=32};
}
const getTeam=u=>store.team(u);
function ensureParty(u){if(u.pending.length)throw fail('BOX整理を先に完了してください');const team=getTeam(u);if(!team.length)throw fail('パーティーに1体以上編成してください');return team;}
function registerBattle(b){matches.set(b.id,b);for(const id of b.players)if(id)active.set(id,b.id);settle(b);return b;}
function startPvp(a,c){
  a=store.byId(a.id);c=store.byId(c.id);
  const ta=ensureParty(a),tc=ensureParty(c);removeWait(a);removeWait(c);
  return registerBattle(createBattle({mode:'pvp',players:[a.id,c.id],teams:[ta,tc],names:[a.name,c.name]}));
}
function settle(b){
  if(b.status!=='finished'||b.rewarded)return;
  store.tx(()=>{
  for(let i=0;i<b.players.length;i++){
    const uid=b.players[i];if(!uid)continue;
    const u=store.byId(uid);if(!u)continue;
    if(b.mode==='dungeon'){settleDungeon(u,b);store.save(u);continue;}
    if(b.winner===null)u.stats.draws++;
    else if(b.winner===i){
      if(b.mode==='boss'){u.tickets+=3;u.stats.bossWins++;}
      else if(b.mode==='pvp')u.stats.pvpWins++;
      else u.stats.cpuWins++;
    }
    store.save(u);
  }
  });b.rewarded=true;cpuDue.delete(b.id);
}
function flushPending(u){
  while(u.pending.length&&u.boxCount<BOX_LIMIT){
    const m=u.pending.shift();store.add(u,m);if(u.initial&&u.party.length<5)u.party.push(m.id);
  }
  if(!u.pending.length&&u.initial&&u.stats.summons>=10)u.initial=false;
}
function throttle(key,map,limit,window){
  const now=Date.now();let r=map.get(key);if(!r||now-r.at>window)r={at:now,n:0};r.n++;map.set(key,r);
  if(r.n>limit)throw fail('リクエストが多すぎます。少し時間を置いてください',429);
}
function ip(req){return String(req.headers['x-forwarded-for']||req.socket.remoteAddress||'').split(',').pop().trim();}
const files=new Map([['/','index.html'],['/index.html','index.html'],['/style.css','style.css'],['/app.js','app.js']]);
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.webp':'image/webp'};
const server=http.createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://localhost'),p=url.pathname;
    if(p==='/health')return send(res,200,{ok:true});
    if(!p.startsWith('/api/')){
      const file=files.get(p)||(/^\/art\/(?:[0-9]|1[0-5])\.webp$/.test(p)?p.slice(1):null);
      if(!file||!['GET','HEAD'].includes(req.method)){res.writeHead(404);return res.end('Not found');}
      const out=path.join(root,'public',file);
      res.writeHead(200,{'Content-Type':types[path.extname(out)],'Cache-Control':file.endsWith('.webp')?'public, max-age=86400':'no-cache','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'"});
      if(req.method==='HEAD')return res.end();return fs.createReadStream(out).pipe(res);
    }
    if(p==='/api/guest'&&req.method==='POST'){
      throttle(ip(req),guestRates,15,3600000);const data=await body(req);
      const {token,user}=store.create(clean(data.name,20)||'召喚士');
      return send(res,200,{token,...state(user,token)});
    }
    const token=String(req.headers.authorization||'').replace(/^Bearer /,'');
    // A transfer opens the same account, not a second copy. Already saved server data always wins.
    if(p==='/api/transfer/import'&&req.method==='POST'){
      throttle(ip(req),guestRates,30,3600000);const d=await body(req);
      if(d.format!=='monster-forge-transfer-v1'||!/^[0-9a-f]{64}$/.test(token))throw fail('引き継ぎファイルの形式が不正です');
      const existing=store.byToken(token);
      const restored=existing||store.restore(token,d.backup);
      if(!restored){if(!d.backup)throw fail('このファイルには復元データがありません（backup:null）。元のサーバーに保存データが残っている場合のみ接続できます。',401);throw fail('署名付きデータを復元できません。保存時と同じSAVE_SECRETが設定されているか確認してください。',401);}
      seen.set(restored.id,Date.now());
      return send(res,200,{...state(restored,token),restored:!existing});
    }
    if(p==='/api/transfer/import-stream'&&req.method==='POST'){
      throttle(ip(req),guestRates,15,3600000);
      if(!/^[0-9a-f]{64}$/.test(token))throw fail('接続キーが不正です');
      const existing=store.byToken(token);
      let user;
      if(existing){req.resume();user=existing;}else{
        if(importing)throw fail('他の引き継ぎ処理が進行中です。後で再試行してください',429);
        importing=true;try{user=await store.importStream(token,req);}catch(e){throw fail(e.message);}finally{importing=false;}
      }
      return send(res,200,{...state(user,token),restored:!existing});
    }
    if(p==='/api/restore'&&req.method==='POST'){
      throttle(ip(req),guestRates,15,3600000);const d=await body(req);
      const restored=store.restore(token,d.backup);
      if(!restored)throw fail('復元できませんでした。SAVE_SECRETの設定や保存データを確認してください',401);
      return send(res,200,state(restored,token));
    }
    let u=store.byToken(token);if(!u)throw fail('セーブデータに接続できません。新しく開始するか、保存先を確認してください',401);
    seen.set(u.id,Date.now());throttle(u.id,rates,300,60000);
    if(req.method==='GET'&&p==='/api/catalog')return send(res,200,{count:catalog.length,cards:catalog});
    if(req.method==='GET'&&p==='/api/state')return send(res,200,state(u,token));
    if(req.method==='GET'&&p==='/api/transfer/export'){
      if(locks.has(u.id))throw fail('生成中のため保存できません。完了後に再度お試しください',409);
      const b=current(u);if(b)settle(b);
      const backup=store.backup(token);
      return send(res,200,{format:'monster-forge-transfer-v1',gameVersion:'3.1.5',token,backup,large:(process.env.SAVE_SECRET||'').length>=32&&!backup,exportedAt:new Date().toISOString(),playerName:u.name});
    }
    if(req.method==='GET'&&p==='/api/transfer/download'){
      if((process.env.SAVE_SECRET||'').length<32)throw fail('SAVE_SECRETを設定してください');
      if(locks.has(u.id))throw fail('生成中のため保存できません',409);
      const b=current(u);if(b)settle(b);
      res.writeHead(200,{'Content-Type':'application/x-ndjson','Content-Disposition':'attachment; filename="monster-forge-save.mfsave"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
      await pipeline(Readable.from(store.exportLines(token)),res);return;
    }
    if(req.method==='GET'&&p==='/api/box'){
      return send(res,200,store.page(u,{page:url.searchParams.get('page'),sort:url.searchParams.get('sort'),filter:url.searchParams.get('q')}));
    }
    if(req.method==='GET'&&p==='/api/battle'){
      const b=current(u);if(!b)throw fail('対戦が見つかりません',404);settle(b);u=store.byId(u.id);return send(res,200,{battle:battleView(b,u.id),user:publicUser(u,store),dungeonOffer:dungeonPreview(u),backup:b.status==='finished'?store.backup(token):null});
    }
    if(req.method!=='POST')throw fail('未対応の操作です',404);
    const d=await body(req);u=store.byId(u.id);
    if(p==='/api/name'){assertIdle(u);const name=clean(d.name,20);if(!name)throw fail('名前を入力してください');u.name=name;store.save(u);}
    else if(p==='/api/summon'){
      assertIdle(u);removeWait(u);if(u.pending.length)throw fail('先にBOXを整理してください');const n=d.count;
      if(![1,10].includes(n)||u.tickets<n)throw fail('チケットが不足しています');
      if(u.initial&&n!==10)throw fail('最初は無料10連ガチャを引いてください');
      locks.add(u.id);
      try{const mons=await generate(n,store.canUseAI());u=store.byId(u.id);store.tx(()=>{u.tickets-=n;u.stats.summons+=n;u.pending.push(...mons);flushPending(u);store.save(u);});return send(res,200,{...state(u,token),generated:mons});}
      finally{locks.delete(u.id);}
    }
    else if(p==='/api/discard'){
      assertIdle(u);const incoming=u.pending[0];if(!incoming||u.boxCount!==BOX_LIMIT)throw fail('削除選択は不要です');
      store.tx(()=>{
        if(d.id===incoming.id)u.pending.shift();else{
          if(typeof d.id!=='string'||!store.remove(u,d.id))throw fail('モンスターが見つかりません');
          u.party=u.party.filter(id=>id!==d.id);store.add(u,u.pending.shift());
        }
        flushPending(u);store.save(u);
      });
    }
    else if(p==='/api/delete'){
      assertIdle(u);if(u.pending.length)throw fail('先に上限超過を解決してください');removeWait(u);
      store.tx(()=>{if(typeof d.id!=='string'||!store.remove(u,d.id))throw fail('モンスターが見つかりません');
      u.party=u.party.filter(id=>id!==d.id);store.save(u);});
    }
    else if(p==='/api/party'){
      assertIdle(u);removeWait(u);
      if(!Array.isArray(d.ids)||d.ids.length>5||new Set(d.ids).size!==d.ids.length||d.ids.some(id=>!store.get(u,id)))throw fail('編成できないモンスターが含まれています');
      if(u.pending.length)throw fail('先にBOXを整理してください');u.party=d.ids;store.save(u);
    }
    else if(p==='/api/item/use'){
      assertIdle(u);if(u.pending.length)throw fail('先にBOXを整理してください');removeWait(u);
      let result;try{store.tx(()=>{result=applyItem(store,u,d);store.save(u);});}catch(e){throw fail(e.message);}
      return send(res,200,{...state(u,token),itemResult:result});
    }
    else if(p==='/api/dungeon/retire'){
      assertIdle(u);if(u.dungeon?.status==='ready'||u.dungeon?.status==='fighting'){
        u.dungeon.status='retired';u.dungeon.attemptId=null;u.dungeon.ended=Date.now();u.dungeon.interrupted=false;store.save(u);
      }
      if(current(u)?.mode==='dungeon')active.delete(u.id);
    }
    else if(p==='/api/start'){
      assertIdle(u);const team=ensureParty(u);removeWait(u);
      if(!['boss','cpu','dungeon'].includes(d.mode))throw fail('対戦モードが不正です');
      locks.add(u.id);try{
        if(d.mode==='dungeon'){
          initProgress(u);
          const continuing=u.dungeon&&['ready','fighting'].includes(u.dungeon.status);
          const dungeon=continuing?u.dungeon:newDungeon();
          const enemies=await dungeonEnemies(dungeon.phase);
          u=store.byId(u.id);
          const b=createBattle({mode:'dungeon',players:[u.id,null],teams:[team,enemies],names:[u.name,'異界の迷宮 PHASE '+dungeon.phase]});
          b.dungeonRunId=dungeon.id;b.dungeonPhase=dungeon.phase;
          dungeon.status='fighting';dungeon.attemptId=b.id;dungeon.interrupted=false;
          u.dungeon=dungeon;if(!continuing)u.dungeonStats.runs++;
          store.tx(()=>store.save(u));registerBattle(b);
          return send(res,200,state(u,token));
        }
        const n=d.mode==='boss'?Math.min(3,Math.max(1,Math.ceil(team.length/2))):team.length;
        const enemies=await generate(n,store.canUseAI());
        if(d.mode==='boss'){
          const factor=1.4+Math.random()*.9+team.length*.38;
          enemies[0]={...enemies[0],name:'ボス：'+enemies[0].name,hp:Math.round(enemies[0].hp*factor),atk:Math.round(enemies[0].atk*(1.05+Math.random()*.60)),boss:true};
        }
        registerBattle(createBattle({mode:d.mode,players:[u.id,null],teams:[team,enemies],names:[u.name,d.mode==='boss'?'異界のボス':'CPU'] }));return send(res,200,state(u,token));
      }finally{locks.delete(u.id);}
    }
    else if(p==='/api/queue'){
      assertIdle(u);ensureParty(u);removeWait(u);active.delete(u.id);
      for(const [id,r] of queue){if(id===u.id||Date.now()-r.at>120000||Date.now()-(seen.get(id)||0)>20000||locks.has(id)||current(r.user)?.status==='active'){queue.delete(id);continue;}
        startPvp(u,r.user);return send(res,200,state(u,token));
      }
      queue.set(u.id,{user:u,at:Date.now()});
    }
    else if(p==='/api/room'){
      assertIdle(u);ensureParty(u);removeWait(u);active.delete(u.id);
      let code;do{code=randomBytes(3).toString('hex').toUpperCase();}while(rooms.has(code));
      rooms.set(code,{user:u,at:Date.now()});
    }
    else if(p==='/api/join'){
      assertIdle(u);ensureParty(u);const code=String(d.code||'').toUpperCase().trim(),r=rooms.get(code);
      if(!r||Date.now()-r.at>600000||Date.now()-(seen.get(r.user.id)||0)>25000||r.user.id===u.id||locks.has(r.user.id)||current(r.user)?.status==='active')throw fail('参加できるルームがありません');
      startPvp(r.user,u);
    }
    else if(p==='/api/cancel')removeWait(u);
    else if(p==='/api/action'){
      const b=current(u);if(!b||b.id!==d.battleId)throw fail('対戦が見つかりません');if(d.version!==b.version)throw fail('行動順が更新されました',409);
      try{act(b,b.players.indexOf(u.id),d.skill,d.target);}catch(e){throw fail(e.message);}
      settle(b);u=store.byId(u.id);return send(res,200,{battle:battleView(b,u.id),user:publicUser(u,store),dungeonOffer:dungeonPreview(u),backup:b.status==='finished'?store.backup(token):null});
    }
    else if(p==='/api/forfeit'){
      const b=current(u);if(b?.status==='active')finish(b,1-b.players.indexOf(u.id),u.name+'が降参しました');if(b)settle(b);
    }
    else if(p==='/api/leave'){
      const b=current(u);if(b?.status==='active')throw fail('対戦中は退出できません。降参してください');active.delete(u.id);removeWait(u);
    }
    else throw fail('未対応の操作です',404);
    return send(res,200,state(u,token));
  }catch(e){if(e.status===undefined)console.error(e);if(!res.headersSent)send(res,e.status||500,{error:e.status?e.message:'サーバー処理中にエラーが発生しました'});else res.end();}
});
setInterval(()=>{
  const now=Date.now();
  for(const b of matches.values()){
    if(b.status==='active'){
      try{
        const side=Number(b.actor?.split('-')[0]);
        if(b.mode==='pvp'){
          const disconnected=b.players.findIndex(id=>now-(seen.get(id)||b.created)>120000);
          if(disconnected>=0){finish(b,1-disconnected,'接続が切断されました');settle(b);continue;}
        }
        if(b.players[side]===null){
          const old=cpuDue.get(b.id);
          if(!old||old.version!==b.version)cpuDue.set(b.id,{version:b.version,at:now+850});
          else if(now>=old.at)autoAct(b,side);
        } else if(now>=b.deadline){b.logs.push('行動時間切れ：自動行動');autoAct(b,side);}
        settle(b);
      }catch(e){console.error('Battle tick:',e);finish(b,null,'処理エラー');if(b.mode==='dungeon'){const u=store.byId(b.players[0]);if(u?.dungeon?.attemptId===b.id){u.dungeon.status='ready';u.dungeon.attemptId=null;u.dungeon.interrupted=true;store.save(u);}b.rewarded=true;}else settle(b);}
    }
    else if(now-b.lastUpdate>1800000){matches.delete(b.id);for(const id of b.players)if(active.get(id)===b.id)active.delete(id);}
  }
  for(const [id,r] of queue)if(now-r.at>120000||now-(seen.get(id)||0)>22000)queue.delete(id);
  for(const [code,r] of rooms)if(now-r.at>600000||now-(seen.get(r.user.id)||0)>27000)rooms.delete(code);
  for(const [id,r] of rates)if(now-r.at>120000)rates.delete(id);
  for(const [id,r] of guestRates)if(now-r.at>3600000)guestRates.delete(id);
},250).unref();
server.requestTimeout=30*60*1000;
server.listen(PORT,'0.0.0.0',()=>console.log('Monster Forge Arena running on port '+PORT));
