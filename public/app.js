const app=document.querySelector('#app'),modalRoot=document.querySelector('#modal-root'),nav=document.querySelector('#nav'),account=document.querySelector('#account'),toastEl=document.querySelector('#toast');
let token=localStorage.getItem('mf-token')||'',state=null,battle=null,page='home',busy=false,modal=null,selectedSkill=0,selectedTarget=null,lastVersion=-1,filter='',sort='new',lastToast=0,lastErrorAt=0,polling=false,requesting=false;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let catalog=null,catalogPage=1,catalogFilter='',catalogLoading=false,itemSelection=null,shownReward=null,rewardReveal=null;
const art=m=>'/art/'+Math.max(0,Math.min(15,Number(m?.art)||0))+'.webp';
const traits=m=>Array.isArray(m.passives)?m.passives:m.passive&&m.passive.type!=='none'?[m.passive]:[];
const rank=m=>['通常','異常','禁忌'].includes(m.rank)?m.rank:'通常';
const rankClass=m=>rank(m)==='禁忌'?'forbidden':rank(m)==='異常'?'mutated':'normal';
const rankScore=m=>({通常:0,異常:1,禁忌:2}[rank(m)]);
const rankBadge=m=>'<span class="badge rank '+rankClass(m)+'">'+rank(m)+'</span>';
const navItems=[['home','ホーム'],['summon','ガチャ'],['box','BOX'],['catalog','図鑑'],['party','編成'],['items','アイテム'],['lobby','対戦']];
const me=()=>state?.user;
const BOX_LIMIT=200000,fmt=n=>Number(n||0).toLocaleString('ja-JP'),boxCount=()=>me()?.boxCount??me()?.box?.length??0;
const staleKey=()=> 'mf-backup-stale-'+token;
let boxPage=1,boxData=null,boxReq=0,boxTimer=null;
function resetBox(){boxPage=1;boxData=null;boxReq++;}
function pager(x=boxData){const p=x?.page||boxPage,pages=x?.pages||Math.max(1,Math.ceil(boxCount()/50));return '<div class="box-pager">'+htmButton('前へ','box-prev','small',p<=1?'disabled':'')+'<span>'+fmt(p)+' / '+fmt(pages)+' ページ　（'+fmt(x?.total??boxCount())+'体）</span>'+htmButton('次へ','box-next','small',p>=pages?'disabled':'')+'<input class="text-input" id="box-jump" type="number" min="1" max="'+pages+'" value="'+p+'" aria-label="ページ番号">'+htmButton('移動','box-jump','small')+'</div>';}
function currentItems(){return boxData?.items??(boxCount()<=50?filtered():[]);}
function overflowCards(){return currentItems().map(x=>card(x,htmButton('削除して入替','discard','danger small','data-id="'+esc(x.id)+'"'))).join('')||'<p class="muted">該当するモンスターがいません。</p>';}
async function loadBox(){
 if(!me()||!(['box','party'].includes(page)||modal==='overflow'))return;
 const serial=++boxReq,owner=me().id;
 try{const result=await api('box?page='+boxPage+'&sort='+encodeURIComponent(sort)+'&q='+encodeURIComponent(filter));
 if(serial!==boxReq||me()?.id!==owner)return; boxData=result;boxPage=result.page;
 const overflow=modal==='overflow',g=document.querySelector(overflow?'#overflow-grid':'#monster-grid'),p=document.querySelector(overflow?'#overflow-pager':'#box-pager');
 if(g)g.innerHTML=overflow?overflowCards():gridCards(page==='party');if(p)p.innerHTML=pager();
 }catch(e){if(serial===boxReq)toast(e.message,true);}
}

const userParty=()=>me()?.partyMons??(me()?.party.map(id=>me().box.find(m=>m.id===id)).filter(Boolean)||[]);
const num=n=>Number(n)||0;
function toast(msg,error=false){const now=++lastToast;toastEl.textContent=msg;toastEl.className='show'+(error?' error':'');setTimeout(()=>{if(lastToast===now)toastEl.className='';},3400);}
async function api(path,data,retrying=false){
  const opt={headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},cache:'no-store'};
  if(data!==undefined){opt.method='POST';opt.body=JSON.stringify(data);}
  const res=await fetch('/api/'+path,opt);
  let result;try{result=await res.json();}catch{throw Error('サーバーに接続できませんでした。');}
  if(!res.ok&&res.status===401&&!retrying&&token&&!['guest','restore','state'].includes(path)){
 const backup=localStorage.getItem('mf-backup-'+token);
 if(backup&&!localStorage.getItem(staleKey())){const restored=await api('restore',{backup},true);updateState(restored);
 if(path==='battle'||path==='action'||path==='forfeit'){battle=null;page='lobby';render();throw Error('サーバー再起動のため対戦は終了しました。再度対戦できます');}
 return api(path,data,true);}
 }
 if(!res.ok){const err=Error(result.error||'処理に失敗しました');err.status=res.status;throw err;}
  return result;
}
function saveBackup(r){if(!token)return;try{if(r?.backup){localStorage.setItem('mf-backup-'+token,r.backup);localStorage.removeItem?.(staleKey());}else if(r?.autoBackupAvailable===false){localStorage.setItem(staleKey(),'1');}}catch{try{localStorage.setItem(staleKey(),'1');}catch{}toast('復元用データを保存できませんでした',true);}}
function updateState(s){const same=me()?.id===s?.user?.id;if(!same){itemSelection=null;shownReward=null;}state=s;if(same){boxData=null;boxReq++;}else resetBox();saveBackup(s);renderHeader();}
function renderHeader(){
  if(!me()){nav.innerHTML='';account.innerHTML='';return;}
  nav.innerHTML=navItems.map(([id,title])=>'<button class="navbtn '+((page===id||(page==='battle'||page==='waiting'||page==='dungeon')&&id==='lobby')?'active':'')+'" data-nav="'+id+'">'+title+'</button>').join('');
  account.innerHTML='<span class="ticket-count">🎟 '+num(me().tickets)+'</span><button class="account-name" title="プレイヤー設定" data-action="settings">'+esc(me().name)+' ▾</button>';
}
function title(h,p='',right=''){return '<div class="page-title"><div><h1>'+h+'</h1>'+(p?'<p>'+p+'</p>':'')+'</div>'+right+'</div>';}
function htmButton(text,action,cls='',extra=''){return '<button class="btn '+cls+'" data-action="'+action+'" '+extra+'>'+text+'</button>';}
function empty(text,desc='',button=''){return '<div class="panel empty-box"><h2>'+text+'</h2><p class="muted">'+desc+'</p>'+button+'</div>';}
function card(m,actions='',extra=''){
  const inParty=me()?.party.includes(m.id),els=m.elements?.length?m.elements:['無属性'];
  return '<article class="monster '+rankClass(m)+' '+(inParty?'selected':'')+'"><img class="portrait" src="'+art(m)+'" alt="'+esc(m.species)+'"><div class="monster-top">'+rankBadge(m)+els.map(e=>'<span class="badge el">'+esc(e)+'</span>').join('')+(inParty?'<span class="badge party">編成中</span>':'')+(m.catalogId?'<span class="badge catalog-badge">'+esc(m.catalogId)+'</span>':'')+extra+'</div><div class="monster-body"><div class="monster-name">'+esc(m.name)+'</div><div class="numstats"><div><small>HP</small>'+num(m.hp)+'</div><div><small>ATK</small>'+num(m.atk)+'</div><div><small>SPD</small>'+num(m.spd)+'</div></div>'+ (actions?'<div class="monster-actions">'+actions+'</div>':'')+'</div></article>';
}
const detailBtn=m=>htmButton('詳細','detail','small','data-id="'+esc(m.id)+'"');
function partyMini(){let arr=userParty();return '<div class="party-strip">'+Array.from({length:5},(_,i)=>arr[i]?'<img class="party-mini" src="'+art(arr[i])+'" alt="'+esc(arr[i].name)+'" title="'+esc(arr[i].name)+'">':'<div class="party-mini empty">+</div>').join('')+'</div>';}
function renderHome(){
  const u=me();return (!state.backupEnabled?'<div class="notice backup-warning"><strong>復元用バックアップが無効です。</strong> サーバーデータが消えると引き継げません。'+htmButton('保存設定','settings','small')+'</div>':'')+'<section class="hero dark-panel"><div class="hero-copy"><h1>MONSTER<br><span>FORGE!</span></h1><div class="chaos-edition">PARADOX EDITION · VER.3.1.5</div><p>384種の図鑑カードと自由生成の異界個体。条件、確率、対象、連鎖効果が絡み合う大崩壊バトル。</p><div class="hero-actions">'+htmButton(u.initial?'無料10連ガチャ':'ガチャを引く','to-summon','primary large')+htmButton('対戦する','to-lobby','mint large')+htmButton('図鑑を見る','to-catalog','blue')+'</div></div><div class="hero-art"><img class="showcase" src="/art/9.webp" alt="冷蔵庫狼"><img class="showcase" src="/art/8.webp" alt="時空竜"><img class="showcase" src="/art/12.webp" alt="領収書の幽霊"></div></section><div class="home-bottom"><section class="panel"><div class="spread"><h2>バトルメニュー</h2><span class="muted">勝利条件：相手の全滅</span></div><div class="mode-grid"><button class="mode-tile" data-action="to-lobby"><em>⚔</em><strong>オンライン対戦</strong><small>全国の召喚士とバトル</small></button><button class="mode-tile" data-action="start-boss"><em>♜</em><strong>ランダムボス戦</strong><small>勝利でチケット3枚</small></button><button class="mode-tile dungeon-tile" data-action="to-dungeon"><em>⚑</em><strong>ダンジョン</strong><small>連戦・報酬ルーレット</small></button><button class="mode-tile" data-action="start-cpu"><em>✦</em><strong>CPU対戦</strong><small>パーティーを試す</small></button></div></section><section class="panel"><div class="spread"><h2>パーティー</h2>'+htmButton('編成','to-party','small')+'</div>'+partyMini()+'<div class="stats-list"><div class="stat"><small>所持数</small><strong>'+fmt(boxCount())+' / '+fmt(BOX_LIMIT)+'</strong></div><div class="stat"><small>ボス討伐</small><strong>'+u.stats.bossWins+'</strong></div></div></section></div>';
}
function renderSummon(){
 const u=me();return title('モンスター召喚','召喚チケットを使い、異常・禁忌の個体を引き当てよう。')+'<div class="summon-layout"><section class="summon-art"><img src="/art/14.webp" alt="楽器の機械獣"><img src="/art/10.webp" alt="虹色の怪鳥"><img src="/art/15.webp" alt="宇宙麺蛇"><b>CHAOS GATE</b></section><section class="panel summon-controls"><h2>'+(u.initial?'最初の召喚':'召喚ゲート')+'</h2>'+ (u.initial?'<div class="notice">初回は10体を無料で召喚できます。最初の5体は自動的にパーティーへ編成されます。</div>':'')+'<div class="counter"><span>🎟 所持チケット</span><strong class="big-number">'+u.tickets+'</strong><span>枚</span></div>'+htmButton(u.initial?'初回無料 10連召喚':'10連召喚 · 10枚','summon','primary large','data-count="10" '+(u.tickets<10||busy?'disabled':''))+htmButton('1回召喚 · 1枚','summon','mint large','data-count="1" '+(u.tickets<1||u.initial||busy?'disabled':''))+'<div class="muted">BOX '+fmt(boxCount())+' / '+fmt(BOX_LIMIT)+'　｜　図鑑384種＋自由生成。最大6技・3特性。多段効果と条件付き特性が出現します。</div><p class="source-note">生成方式：'+(state.aiEnabled?'生成AI（通信失敗・上限時はローカル生成）':'ローカルランダム生成（AI未設定）')+'</p>'+ (u.tickets<1?htmButton('ボス戦でチケットを獲得','start-boss','blue'):'')+'</section></div>';
}
function filtered(){
 let mons=[...me().box];if(filter)mons=mons.filter(m=>[m.name,m.species,rank(m),...m.elements,...m.words,...traits(m).map(x=>x.name),...m.skills.map(x=>x.name)].join(' ').includes(filter));if(sort==='rank')mons.sort((a,b)=>rankScore(b)-rankScore(a)||b.created-a.created);else if(sort==='atk')mons.sort((a,b)=>b.atk-a.atk);else if(sort==='hp')mons.sort((a,b)=>b.hp-a.hp);else if(sort==='spd')mons.sort((a,b)=>b.spd-a.spd);else mons.reverse();return mons;
}
function toolbar(){return '<div class="toolbar"><input id="filter" type="search" placeholder="名前・属性・単語で検索" value="'+esc(filter)+'"><select id="sort" aria-label="並び順">'+[['new','新しい順'],['rank','異常度順'],['hp','HP順'],['atk','ATK順'],['spd','SPD順']].map(([v,t])=>'<option value="'+v+'" '+(sort===v?'selected':'')+'>'+t+'</option>').join('')+'</select></div>';}
function gridCards(isParty){
 const u=me();return currentItems().map(m=>{const inc=u.party.includes(m.id);let btn=isParty?htmButton(inc?'外す':'編成する','toggle-party',inc?'danger small':'mint small','data-id="'+esc(m.id)+'" '+(!inc&&u.party.length>=5?'disabled':'')):htmButton('削除','confirm-delete','danger small','data-id="'+esc(m.id)+'"');if(!isParty&&itemSelection)btn=htmButton('対象にする','item-target','mint small','data-id="'+esc(m.id)+'" '+(itemSelection.first?.id===m.id?'disabled':''));return card(m,detailBtn(m)+btn);}).join('')||'<p class="muted">該当するモンスターがいません。</p>';
}
function renderBox(){return title('モンスターBOX','取得したモンスターの確認・管理', '<div class="ticket-count">所持 '+fmt(boxCount())+' / '+fmt(BOX_LIMIT)+'</div>')+(itemSelection?itemSelectionBanner():'')+(boxCount()?toolbar()+'<div id="box-pager">'+pager()+'</div><div id="monster-grid" class="grid-mon">'+gridCards(false)+'</div>':empty('まだモンスターがいません','まずは無料10連ガチャを引きましょう。',htmButton('ガチャへ','to-summon','primary')));}
function catalogFiltered(){const q=catalogFilter.trim().toLowerCase();return (catalog||[]).filter(c=>[c.id,c.name,c.species,c.element,c.weakness,c.signature,c.description].join(' ').toLowerCase().includes(q));}
function catalogCards(){const rows=catalogFiltered(),pages=Math.max(1,Math.ceil(rows.length/24));catalogPage=Math.min(pages,Math.max(1,catalogPage));
 return '<div class="box-pager">'+htmButton('前へ','catalog-prev','small',catalogPage<=1?'disabled':'')+'<span>'+catalogPage+' / '+pages+' ページ · '+rows.length+'種</span>'+htmButton('次へ','catalog-next','small',catalogPage>=pages?'disabled':'')+'</div><div class="catalog-grid">'+rows.slice((catalogPage-1)*24,catalogPage*24).map(c=>'<article class="catalog-card panel"><div class="spread"><span class="catalog-icon">'+esc(c.icon)+'</span><span class="badge">'+esc(c.id)+'</span></div><h3>'+esc(c.name)+'</h3><div class="row"><span class="badge el">'+esc(c.element)+'</span><span class="muted">弱点 '+esc(c.weakness)+'</span></div><div class="numstats"><div><small>HP</small>'+c.hp+'</div><div><small>ATK</small>'+c.atk+'</div></div><div class="signature">'+skillDisclosure({name:c.signature,type:'combo',target:c.target||'enemy',steps:c.steps||[],description:c.description,cooldown:2})+'</div></article>').join('')+'</div>'+(rows.length?'':'<div class="panel empty-box">該当するカードがありません。</div>');
}
function renderCatalog(){
 return title('異界カード図鑑','固定384種。属性・弱点・技・特性などは個体によって変異。自由生成のモンスターも登場。','<span class="ticket-count">'+(catalog?.length||state?.catalogCount||384)+' 種</span>')+
 '<section class="panel catalog-search"><input class="text-input" id="catalog-filter" type="search" placeholder="名前・属性・技名・図鑑番号で検索" value="'+esc(catalogFilter)+'"></section><div id="catalog-content">'+(catalog?catalogCards():catalogLoading?'<div class="loading-page"><div class="spinner"></div><p>図鑑を読み込み中…</p></div>':htmButton('図鑑を読み込む','reload-catalog','primary'))+'</div>';
}
async function loadCatalog(){
 if(page!=='catalog'||catalog||catalogLoading)return;catalogLoading=true;render();
 try{const r=await api('catalog');catalog=r.cards;catalogPage=1;}catch(e){toast(e.message,true);}finally{catalogLoading=false;if(page==='catalog')render();}
}
function paintCatalog(){const el=document.querySelector('#catalog-content');if(el&&catalog)el.innerHTML=catalogCards();}
function renderParty(){
 const arr=userParty(),u=me();
 const syn=arr.flatMap(m=>traits(m).filter(p=>['ally_element','ally_species','same_name'].includes(p.type)).map(p=>{let count=arr.filter(x=>x.id!==m.id&&(p.type==='ally_element'?x.elements.includes(p.value):p.type==='ally_species'?x.species===p.value:x.name===m.name)).length;return esc(m.name)+'：'+esc(p.name)+'　'+count+'体対象（ATK +'+count*p.power+'）';}));
 return title('パーティー編成','最大5体。編成内容は自動保存されます。','<span class="ticket-count">編成 '+arr.length+' / 5</span>')+'<section class="panel"><div class="party-slots">'+Array.from({length:5},(_,i)=>arr[i]?'<div class="slot-filled"><img src="'+art(arr[i])+'" alt="'+esc(arr[i].name)+'"><strong>'+esc(arr[i].name)+'</strong><small>HP '+arr[i].hp+' / ATK '+arr[i].atk+' / SPD '+arr[i].spd+'</small>'+htmButton('編成から外す','toggle-party','danger small','data-id="'+esc(arr[i].id)+'"')+'</div>':'<div class="slot">空きスロット</div>').join('')+'</div><div class="synergies"><strong>編成シナジー</strong><br>'+(syn.length?syn.join('<br>'):'編成中の組み合わせによるATK加算はありません。')+'</div></section><section class="section"><h2>所持モンスター</h2>'+(boxCount()?toolbar()+'<div id="box-pager">'+pager()+'</div><div id="monster-grid" class="grid-mon">'+gridCards(true)+'</div>':empty('まだモンスターがいません','召喚してパーティーを作成してください。',htmButton('ガチャへ','to-summon','primary')))+'</section>';
}
function renderLobby(){
 return title('バトル','通常はSPD順。第2ラウンドから世界異変が発生し、常識が崩壊する。相手全滅で勝利。')+'<div class="battle-lobby dungeon-lobby"><section class="panel battle-mode"><img class="mode-image" src="/art/8.webp" alt="時空竜"><h2>オンライン対戦</h2><p>ランダムマッチング、または合言葉ルームでフレンドと対戦。</p>'+htmButton('ランダムマッチ','queue','primary large')+htmButton('ルームを作成','room','mint')+'<div class="row"><input id="room-code" maxlength="6" placeholder="ルームコード" class="text-input" style="width:100%;min-width:0">'+htmButton('参加','join','small')+'</div></section><section class="panel battle-mode"><img class="mode-image" src="/art/14.webp" alt="楽器の機械獣"><h2>ランダムボス戦</h2><p>ランダム生成されたボスを討伐。HP半分以下で第二形態へ！ 勝利でチケット3枚。</p>'+htmButton('ボス戦を開始','start-boss','primary large')+'</section><section class="panel battle-mode dungeon-mode"><img class="mode-image" src="/art/15.webp" alt="異界の迷宮"><h2>ダンジョン</h2><p>ランダムな敵に連続挑戦。フェーズクリアごとに報酬ルーレット。</p>'+htmButton('迷宮へ','to-dungeon','primary large')+htmButton('アイテム','to-items','mint')+'</section><section class="panel battle-mode"><img class="mode-image" src="/art/11.webp" alt="花咲く自販機巨人"><h2>CPU対戦</h2><p>ランダム生成されたCPUパーティーと対戦。勝利報酬はありません。</p>'+htmButton('CPU対戦を開始','start-cpu','blue large')+'</section></div><section class="panel section"><div class="spread"><h2>現在のパーティー（'+userParty().length+'/5）</h2>'+htmButton('編成を変更','to-party','small')+'</div>'+partyMini()+'</section>';
}
const items=()=>state?.itemCatalog||{};
const itemCount=key=>Number(me()?.inventory?.[key]||0);
function rewardName(r){return !r?'':r.kind==='tickets'?fmt(r.amount)+'枚のチケット':(items()[r.item]?.name||'アイテム')+' × '+r.amount;}
function bonusName(r){return r?.bonus?(items()[r.bonus.item]?.name||'アイテム')+' × '+fmt(r.bonus.amount):'';}
function rewardIcon(r){return r?.kind==='tickets'?(r.key==='jackpot'?'🎰':'🎟'):(items()[r?.item]?.icon||'🎁');}
function renderDungeon(){
 const d=me().dungeon,stats=me().dungeonStats||{},ready=d&&['ready','fighting'].includes(d.status),phase=ready?d.phase:1,elite=phase%5===0;
 const first=Math.max(1,phase-2),r=d?.lastReward;
 const offer=state.dungeonOffer?.phase===phase?state.dungeonOffer:null;
 const slots=offer?.slots||state.rewardSlots||[],difficulty=offer?.difficulty;
 const mult=n=>Number(n.toFixed(2)).toLocaleString('ja-JP');
 const difficultyLine=difficulty?'<div class="dungeon-difficulty"><span>敵 '+difficulty.minEnemies+(difficulty.minEnemies===difficulty.maxEnemies?'':'〜'+difficulty.maxEnemies)+'体</span><span>HP ×'+mult(difficulty.hpScale)+'</span><span>ATK ×'+mult(difficulty.atkScale)+'</span><span>SPD ×'+mult(difficulty.spdScale)+'</span></div>':'';
 const offerLine=offer?'<div class="dungeon-offer"><strong>アイテム当選時 × '+offer.itemQuantity+'個</strong>'+(offer.bonusQuantity?'<span>階層主撃破：追加アイテム '+offer.bonusQuantity+'個確定</span>':'<span>深層ほど高額チケットとアイテム個数が増加</span>')+'</div>':'';
 const track=Array.from({length:5},(_,i)=>first+i).map(n=>'<div class="phase-tile '+(ready&&n<=d.cleared?'cleared':n===phase?'current':'')+'"><small>PHASE</small><strong>'+n+'</strong><span>'+(n%5===0?'階層主':ready&&n<=d.cleared?'CLEAR':n===phase?'NEXT':'—')+'</span></div>').join('');
 return title('異界ダンジョン','ランダムな敵との連戦。各フェーズ勝利で報酬を獲得。','<span class="ticket-count">最高到達 '+fmt(stats.bestPhase||0)+' PHASE</span>')+
 '<section class="dungeon-hero panel"><div class="dungeon-hero-copy"><span class="badge '+(elite?'new':'party')+'">'+(elite?'階層主が出現':ready?'探索継続中':'新規探索')+'</span><small>次の挑戦</small><h2>PHASE '+fmt(phase)+'</h2><p>'+(elite?'5の倍数フェーズ。より強力な階層主に挑戦。':ready?'探索を再開できます。':'新しいダンジョンに挑戦します。')+'</p>'+difficultyLine+ (d?.interrupted?'<div class="notice">サーバーが再起動しました。未クリアフェーズから再開できます。</div>':'')+'<div class="row">'+htmButton(ready?'PHASE '+fmt(phase)+' に挑戦':'探索開始','start-dungeon','primary large')+htmButton('編成を変更','to-party','mint')+(ready?htmButton('撤退','dungeon-retire','danger small'):'')+'</div></div><img src="/art/15.webp" alt="異界ダンジョン"></section>'+
 '<div class="phase-track">'+track+'</div><div class="dungeon-panels"><section class="panel"><h2>探索記録</h2><div class="dungeon-stats"><div><small>'+(ready?'今回クリア':'前回クリア')+'</small><strong>'+fmt(d?.cleared||0)+'</strong></div><div><small>全クリア数</small><strong>'+fmt(stats.totalClears||0)+'</strong></div><div><small>最高記録</small><strong>'+fmt(stats.bestPhase||0)+'</strong></div></div>'+(r?'<div class="last-reward"><span>'+rewardIcon(r)+'</span><div><small>PHASE '+r.phase+' の報酬</small><b>'+esc(rewardName(r))+'</b>'+(r.bonus?'<small class="bonus-summary">＋ 階層主報酬 '+esc(bonusName(r))+'</small>':'')+'</div></div>':'<p class="muted">フェーズクリアで初回報酬を獲得できます。</p>')+'<p class="muted">各フェーズ開始時に全回復。敵は序盤から3〜4体、PHASE 5以降は5体。HP・ATK・SPDが段階的に上昇します。敗北・撤退で探索終了、獲得済み報酬は保持します。</p>'+htmButton('アイテムを確認','to-items','mint')+'</section><section class="panel"><h2>PHASE '+fmt(phase)+' の報酬</h2>'+offerLine+'<div class="reward-probs">'+slots.map(r=>'<div><span class="reward-dot" style="background:'+esc(r.color)+'"></span><span>'+esc(r.icon+' '+r.name)+'</span><b>'+r.weight/100+'%</b></div>').join('')+'</div><p class="muted">100〜500枚が当たった場合、401通りの枚数から均等に抽選します。</p></section></div>';
}
function renderItems(){
 const entries=Object.entries(items()),total=entries.reduce((sum,[key])=>sum+itemCount(key),0);
 return title('アイテム倉庫','ダンジョン報酬で獲得。使用するアイテムを選んでからBOXのモンスターを選択。','<span class="ticket-count">所持 '+fmt(total)+' 個</span>')+
 '<div class="inventory-grid">'+entries.map(([key,x])=>'<article class="panel inventory-card"><div class="spread"><span class="item-icon">'+esc(x.icon)+'</span><span class="badge '+(itemCount(key)?'party':'')+'">× '+fmt(itemCount(key))+'</span></div><h3>'+esc(x.name)+'</h3><p>'+esc(x.description)+'</p>'+htmButton('使用する','item-begin','mint','data-item="'+esc(key)+'" '+(!itemCount(key)||!boxCount()?'disabled':''))+'</article>').join('')+'</div><div class="row section">'+htmButton('ダンジョンへ','to-dungeon','primary')+htmButton('BOXへ','to-box','blue')+'</div>';
}
function itemSelectionBanner(){
 const x=items()[itemSelection.item];if(!x)return '';
 return '<div class="panel item-selection"><div><strong>'+esc(x.icon+' '+x.name)+'</strong><p>'+(itemSelection.first?'交換元：'+esc(itemSelection.first.name)+'「'+esc(itemSelection.first.skill)+'」　交換先を選択してください。':'アイテムを使用するモンスターをBOXから選択してください。')+'</p></div>'+htmButton('選択を中止','item-cancel','small danger')+'</div>';
}
function showItemTarget(m){
 if(!itemSelection||!m)return;
 const type=itemSelection.item,x=items()[type],isSwap=type==='skill_swap',first=itemSelection.first;
 if(!x||!itemCount(type)){toast('アイテムがありません',true);return;}
 if(isSwap&&first?.id===m.id){toast('別のモンスターを選択してください',true);return;}
 const slots=type==='trait_reroll'?traits(m):m.skills;
 const selectNeeded=['skill_reroll','skill_swap','trait_reroll'].includes(type);
 if(isSwap&&!slots.length){toast('技を持つ個体を選択してください',true);return;}
 const choose=selectNeeded?'<label>'+ (type==='trait_reroll'?'変更する特性':'交換・変更する技')+'<select class="text-input" id="item-slot">'+(slots.length?slots.map((v,i)=>'<option value="'+i+'">'+(i+1)+'. '+esc(v.name)+'</option>').join(''):'<option value="0">空き枠に追加</option>')+'</select></label>':'';
 modal='item-target';showModal(esc(x.name),'<div class="form"><p><strong>'+esc(m.name)+'</strong> を選択中</p>'+choose+'<p class="muted">'+esc(x.description)+'</p>'+(first?'<div class="notice">交換元：'+esc(first.name+'「'+first.skill+'」')+'</div>':'')+htmButton(isSwap&&!first?'交換先を選ぶ':'アイテムを使用',''+(isSwap&&!first?'item-first':'item-apply'),'primary','data-id="'+esc(m.id)+'"')+htmButton('戻る','close-modal','small')+'</div>');
}
// Equal-size display sectors are intentionally independent of the server's weighted draw.
// Each sector prints its actual probability; landing always matches the saved reward.
const WHEEL_ORDER=['jackpot','skill_reroll','tickets','trait_reroll','tickets_medium','skill_swap','tickets_rare','speed_reroll','tickets_large','element_reroll','clone'];
const WHEEL_NAMES={jackpot:'100〜500枚',tickets:'1〜5枚',tickets_medium:'6〜15枚',tickets_large:'16〜49枚',tickets_rare:'50〜99枚',skill_reroll:'技変異',skill_swap:'技交換',trait_reroll:'特性改造',speed_reroll:'速度変更',element_reroll:'属性変更',clone:'複製鏡'};
function wheelSlots(r){
 const slots=(state.rewardSlots||[]).map(s=>({...s,weight:r?.odds?.[s.key]??s.weight}));
 return [...slots].sort((a,b)=>{const i=WHEEL_ORDER.indexOf(a.key),j=WHEEL_ORDER.indexOf(b.key);return (i<0?99:i)-(j<0?99:j);});
}
function wheelRewardSlot(r,slots=wheelSlots(r)){
 // Old Ver.3.1 reward records used a single 1–99 ticket key.
 if(r.kind==='tickets')return slots.find(s=>Number.isInteger(s.min)&&r.amount>=s.min&&r.amount<=s.max)||slots.find(s=>s.key===r.key);
 return slots.find(s=>s.key===r.key);
}
function wheelMarkup(r,spinning){
 const slots=wheelSlots(r),step=360/Math.max(1,slots.length),winner=wheelRewardSlot(r,slots),index=Math.max(0,slots.indexOf(winner)),mid=index*step;
 const gradient=slots.map((s,i)=>s.color+' '+(i*step).toFixed(4)+'deg '+((i+1)*step-.75).toFixed(4)+'deg, #253457 '+((i+1)*step-.75).toFixed(4)+'deg '+((i+1)*step).toFixed(4)+'deg').join(',');
 const stop=(360-mid)%360+(spinning?2160:0);
 const sectors=slots.map((s,i)=>{
  const angle=i*step,rad=angle*Math.PI/180,x=(50+34.3*Math.sin(rad)).toFixed(3),y=(50-34.3*Math.cos(rad)).toFixed(3);
  const dark=['tickets_large','tickets_rare'].includes(s.key),selected=!spinning&&s.key===winner?.key;
  return '<div class="wheel-sector'+(dark?' dark-sector':'')+(selected?' chosen':'')+(s.key==='jackpot'?' gold-sector':'')+'" style="--x:'+x+'%;--y:'+y+'%;--angle:'+angle+'deg" data-wheel-key="'+esc(s.key)+'"><span class="wheel-icon">'+esc(s.icon)+'</span><strong>'+esc(WHEEL_NAMES[s.key]||s.name)+'</strong><small>'+s.weight/100+'%</small></div>';
 }).join('');
 return '<div class="roulette-machine '+(!spinning?'landed':'')+(r.key==='jackpot'&&!spinning?' jackpot-machine':'')+'"><div class="roulette-stage"><div class="roulette-rim"></div><div class="roulette-wheel '+(spinning?'spinning':'')+'" style="--wheel:conic-gradient(from '+(-step/2)+'deg,'+esc(gradient)+');--stop:'+stop+'deg" role="img" aria-label="'+esc(spinning?'報酬ルーレット':rewardName(r)+'に当選')+'">'+sectors+'<div class="roulette-hub" aria-hidden="true"><i></i></div></div><div class="roulette-pointer" aria-hidden="true"><i></i></div></div></div>';
}
function rewardPresentation(r,spinning){
 const slot=wheelRewardSlot(r),jackpot=r.key==='jackpot',prob=slot?slot.weight/100:null;
 const heading=spinning?'報酬ルーレット回転中…':jackpot?'JACKPOT!':'報酬獲得！';
 const icon=spinning?'<span class="draw-spark" aria-hidden="true">✦</span>':esc(rewardIcon(r));
 const card='<div class="roulette-result-card '+(spinning?'drawing':jackpot?'jackpot':'won')+'" style="--prize-color:'+esc(spinning?'#e2c17c':slot?.color||'#e2c17c')+'"><div class="result-light" aria-hidden="true"></div><div class="result-title">'+heading+'</div><div class="result-icon">'+icon+'</div>'+(spinning?'<p class="draw-caption">ルーレットが止まるまでお待ちください</p><div class="draw-progress"><i></i></div>':'<h2>'+esc(rewardName(r))+'</h2>'+(prob!==null?'<span class="reward-chance">当選確率 '+prob+'%</span>':'')+'<p class="draw-caption">報酬は獲得済みです</p>')+'</div>';
 const bonus=!spinning&&r.bonus?'<div class="roulette-bonus"><small>階層主撃破ボーナス</small><strong>'+esc((items()[r.bonus.item]?.icon||'🎁')+' '+bonusName(r))+'</strong></div>':'';
 const controls=spinning?'<div class="roulette-controls spinning-controls">'+htmButton('演出をスキップ','reward-skip','small')+'</div>':'<div class="roulette-controls">'+htmButton('次のフェーズへ','reward-next','primary large')+'<div class="roulette-alt">'+htmButton('迷宮へ戻る','reward-dungeon','mint')+htmButton('アイテム','reward-items','blue')+'</div></div>';
 return '<div class="roulette-layout'+(!spinning?' revealed':'')+'"><div class="roulette-board"><div class="board-glow" aria-hidden="true"></div>'+wheelMarkup(r,spinning)+'<p class="wheel-disclaimer">マスは演出用の等分表示。実際の確率は各マスに表示。</p></div><div class="roulette-result" aria-live="polite">'+card+bonus+controls+'</div></div>';
}
function showDungeonReward(r){
 if(!r||shownReward===r.id)return;
 shownReward=r.id;modal='roulette';
 showModal('PHASE '+r.phase+' CLEAR!',rewardPresentation(r,true),true,false);
 const reveal=()=>{
  if(modal!=='roulette'||shownReward!==r.id)return;
  rewardReveal=null;modal='reward';showModal('PHASE '+r.phase+' CLEAR!',rewardPresentation(r,false),true);
 };
 rewardReveal=reveal;
 const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
 setTimeout(reveal,reduced?100:3750);
}
function renderWaiting(){
 return '<section class="panel waiting"><div class="spinner"></div><h1>'+(state.room?'フレンドの参加待ち':'対戦相手を検索中')+'</h1>'+(state.room?'<p>相手にこのルームコードを伝えてください。</p><strong class="big-number">'+esc(state.room)+'</strong>'+htmButton('コードをコピー','copy-room','mint'):'<p>他のプレイヤーがマッチングするまでお待ちください。</p>')+htmButton('キャンセル','cancel','danger')+'</section>';
}
// Presentation only: no change to effect execution, cooldowns or saved cards.
const SKILL_FAMILIES={
 attack:{label:'攻撃',symbol:'⚔'},heal:{label:'回復',symbol:'✚'},guard:{label:'防御',symbol:'◆'},
 buff:{label:'強化',symbol:'↑'},debuff:{label:'妨害',symbol:'↓'},special:{label:'特殊',symbol:'✦'},mixed:{label:'複合',symbol:'↪'}
};
const SKILL_EFFECTS={
 damage:['attack','攻撃','%'],pierce:['attack','固定'],multi_hit:['attack','3連撃','%'],drain:['attack','吸収','%'],
 chaos_hit:['attack','乱撃','%'],blast:['attack','自爆','%'],gravity:['attack','HP削り','%'],execute:['attack','即死','%'],
 detonate:['attack','バリア破壊','%'],
 heal:['heal','回復'],heal_percent:['heal','最大HP回復','%'],revive:['heal','復活'],
 shield:['guard','バリア'],reflect:['guard','反射','%'],barricade:['guard','バリア倍化',null],
 buff_atk:['buff','ATK＋'],buff_spd:['buff','SPD＋'],expand:['buff','最大HP＋'],reset_cd:['buff','CT解除',null],
 extra_turn:['buff','追加行動',null],poison:['debuff','毒'],stun:['debuff','行動不能',null],
 silence:['debuff','封印'],weaken:['debuff','ATK−'],slow:['debuff','SPD−'],shrink:['debuff','最大HP縮小','%'],
 one_hp:['debuff','HPを1に',null],dispel:['special','状態解除',null],hp_swap:['special','HP交換',null],
 stat_swap:['special','能力交換',null],steal:['special','ATK強奪'],invert:['special','効果反転',null],
 sacrifice:['special','HP消費','%'],roulette:['special','ランダム'],swap_elements:['special','属性交換',null],
 scramble:['special','属性変異',null],copy:['special','技コピー',null],mutate:['special','能力変異'],
 ally_element:['buff','属性シナジー',null],ally_species:['buff','種族シナジー',null],same_name:['buff','同名シナジー',null],
 low_hp:['buff','低HP強化',null],on_ally_death:['heal','味方死亡時回復',null],heal_turn:['heal','行動時回復',null],
 guard:['guard','肩代わり',null],rebirth:['heal','復活',null],death_blast:['attack','死亡時爆発',null],
 counter:['guard','反撃',null],rage:['buff','成長',null],death_rage:['buff','死亡時強化',null],
 random_turn:['special','ランダム効果',null],enemy_swarm:['buff','敵数強化',null],dodge:['guard','回避',null],
 lucky_start:['guard','開幕バリア',null],doom_link:['debuff','速度低下',null],last_stand:['buff','最後の生存者',null],lifesteal:['heal','吸収',null]
};
const SELECTED_TARGETS={enemy:'敵1体',enemies:'敵全体',ally:'味方1体',allies:'味方全体',self:'自身'};
const STEP_TARGETS={self:'自身',all_enemies:'敵全体',all_allies:'味方全体',random_enemy:'ランダムな敵1体',random_ally:'ランダムな味方1体',random_any:'敵味方ランダム1体',lowest_enemy:'最低HPの敵',lowest_ally:'最低HPの味方',fallen_ally:'戦闘不能の味方1体',fallen_allies:'戦闘不能の味方全体',all:'全生存者'};
const STEP_CONDITIONS={self_low:'自身HPが半分以下',self_high:'自身HPが半分超',target_low:'対象HPが半分以下',target_shield:'対象にバリアあり',ally_down:'味方が戦闘不能',outnumbered:'敵の生存数が多い',even_round:'偶数ラウンド',odd_round:'奇数ラウンド'};
const TRAIT_TRIGGERS={start:'戦闘開始時',turn_start:'行動開始時',after_skill:'技使用直後',death:'自身の戦闘不能時',ally_death:'味方の戦闘不能時',damaged:'HPダメージを受けた時'};
const known=(o,k)=>typeof k==='string'&&Object.hasOwn(o,k)?o[k]:undefined;
function skillEffect(t,power){
 const v=known(SKILL_EFFECTS,t)||['special','特殊効果',null],has=v[2]!==null&&Number.isFinite(Number(power))&&power!==undefined;
 return {family:v[0],label:v[1],brief:v[1]+(has?' '+power+(v[2]||''):'')};
}
function skillFamily(s){
 const effects=Array.isArray(s.steps)&&s.steps.length?s.steps.map(t=>skillEffect(t.effect,t.power).family):[skillEffect(s.type,s.power).family];
 return effects.every(f=>f===effects[0])?effects[0]:'mixed';
}
function skillTag(s){const f=skillFamily(s),v=SKILL_FAMILIES[f];return '<span class="skill-kind tone-'+f+'">'+v.symbol+' '+v.label+'</span>';}
function skillChips(s){
 const steps=Array.isArray(s.steps)&&s.steps.length?s.steps:[{effect:s.type,power:s.power}];
 const visible=steps.slice(0,2).map(t=>{const e=skillEffect(t.effect,t.power);return '<span class="effect-chip tone-'+e.family+'">'+esc(e.brief)+'</span>';}).join('');
 return '<span class="effect-chips">'+visible+(steps.length>2?'<span class="effect-chip tone-mixed">+'+(steps.length-2)+'</span>':'')+'</span>';
}
function skillSelectionTarget(s){
 if(s.type==='chaos_hit'||s.type==='roulette')return '敵味方ランダム';
 if(s.type==='combo'&&!s.steps?.some(t=>t.target==='selected'))return '自動対象';
 return known(SELECTED_TARGETS,s.target)||'対象';
}
function stepTarget(t,s){
 return t.target==='selected'?(s.type==='script'?'発動対象':(known(SELECTED_TARGETS,s.target)||'選択した対象')):(known(STEP_TARGETS,t.target)||'対象');
}
function skillDetails(s){
 const steps=Array.isArray(s.steps)?s.steps:[],description=String(s.description||'');
 if(!steps.length)return '<div class="skill-simple-description tone-'+skillFamily(s)+'">'+esc(description||'効果の詳細はありません。')+'</div>';
 // Existing server descriptions contain the authoritative wording for every step;
 // separate the effect from its target/conditions without changing its meaning.
 const parts=description.split(' → '),structured=parts.length===steps.length&&parts.every(x=>x.includes('：'));
 const trigger=s.type==='script'?'<div class="trait-trigger">'+esc(known(TRAIT_TRIGGERS,s.trigger)||'発動時')+' ・ '+esc(s.chance??100)+'% ・ 戦闘中'+esc(s.limit??'?')+'回まで</div>':'';
 const rows=steps.map((t,i)=>{
  const e=skillEffect(t.effect,t.power);
  let text=structured?parts[i].slice(parts[i].lastIndexOf('：')+1).trim():e.brief;
  if(t.repeat>1&&text.endsWith(' ×'+t.repeat))text=text.slice(0,-(' ×'+t.repeat).length);
  const condition=t.condition&&t.condition!=='always'?(known(STEP_CONDITIONS,t.condition)||t.condition):'';
  return '<li class="effect-step tone-'+e.family+'"><span class="step-no">'+(i+1)+'</span><div class="step-body"><div class="step-meta"><span class="step-target">'+esc(stepTarget(t,s))+'</span>'+(t.chance<100?'<span class="step-chance">'+esc(t.chance)+'%</span>':'')+(t.repeat>1?'<span class="step-repeat">×'+esc(t.repeat)+'回</span>':'')+'</div><strong>'+esc(text)+'</strong>'+(condition?'<span class="step-condition">条件：'+esc(condition)+'</span>':'')+'</div></li>';
 }).join('');
 return trigger+'<ol class="effect-steps">'+rows+'</ol>'+(!structured&&description?'<p class="skill-raw">'+esc(description)+'</p>':'');
}
function skillDisclosure(s,isTrait=false){
 const family=skillFamily(s);
 return '<details class="skill-disclosure tone-'+family+'"><summary><span class="disclosure-info">'+skillTag(s)+'<strong>'+esc(s.name)+'</strong>'+skillChips(s)+'</span>'+(isTrait?'':'<span class="skill-ct">CT '+esc(s.cooldown??0)+'</span>')+'<span class="disclosure-chevron" aria-hidden="true">⌄</span></summary><div class="disclosure-body">'+skillDetails(s)+'</div></details>';
}
function skillUsable(s){return Boolean(s&&!s.blocked&&!s.remaining&&s.targets?.length);}
function skillStatus(s){return s.blocked?'使用不可':s.remaining?'CT 残'+s.remaining:!s.targets?.length?'対象なし':'使用可';}
function battleSkillCard(s){
 const enabled=skillUsable(s),chosen=s.index===selectedSkill,f=skillFamily(s);
 return '<button class="skill-button combat-skill tone-'+f+(chosen?' selected':'')+(!enabled?' unavailable':'')+'" data-action="choose-skill" data-index="'+s.index+'" aria-pressed="'+chosen+'" title="'+esc(s.name+' / '+skillStatus(s))+'"><span class="skill-card-meta">'+skillTag(s)+'<span class="skill-state'+(!enabled?' locked':'')+'">'+esc(skillStatus(s))+'</span></span><strong>'+esc(s.name)+'</strong>'+skillChips(s)+'</button>';
}
function renderSkillPanel(b,s,single,valid){
 const selected=Boolean(s&&skillUsable(s)),target=single?getMons().find(x=>x.uid===selectedTarget)?.name||'対象を選択':s?skillSelectionTarget(s):'技を選択';
 const body=s?'<div class="focus-title">'+skillTag(s)+'<span class="skill-ct">CT '+esc(s.cooldown??0)+'</span></div><h3>'+esc(s.name)+'</h3><div class="focus-effects">'+skillDetails(s)+'</div>':'<p class="muted">技を選択してください。</p>';
 return '<section class="action-panel skill-panel"><div class="spread"><strong>技を選択</strong><small>選択すると右側に効果を表示</small></div><div class="skill-workspace"><div class="skills compact-skills">'+b.skills.map(battleSkillCard).join('')+'</div><section class="skill-focus '+(s?'tone-'+skillFamily(s):'tone-special')+'" aria-label="選択中の技の詳細">'+body+'<div class="skill-confirm"><div class="chosen-target"><small>対象</small><b>'+esc(target)+'</b></div>'+htmButton('行動決定','attack','primary',' '+(!selected||(single&&!valid.includes(selectedTarget))||busy?'disabled':''))+'</div>'+(!selected&&s?'<small class="skill-locked-note">'+esc(skillStatus(s))+'：現在は行動に使用できません</small>':'')+'</section></div></section>';
}
function getMons(){return battle?.sides.flatMap(s=>s.mons)||[];}
function combatCard(m,valid){
 if(!m)return '<div class="combat-card empty">—</div>';
 const hp=Math.round(m.hp/m.maxHp*100),isActive=battle.actor===m.uid;
 return '<button class="combat-card '+rankClass(m)+' '+(m.hp<=0?'dead ':'')+(isActive?'active ':'')+(valid.includes(m.uid)?'targetable ':'')+(selectedTarget===m.uid?'targeted':'')+'" data-action="combat-target" data-id="'+esc(m.uid)+'" title="'+esc(m.name+(traits(m).length?' / 特性：'+traits(m).map(p=>p.name).join('・'):''))+'"><img src="'+art(m)+'" alt="'+esc(m.species)+'"><strong>'+esc(m.name)+'</strong><div class="combat-hp"><span>HP</span><span>'+m.hp+'/'+m.maxHp+'</span></div><div class="hpbar"><i class="'+(hp<30?'low':'')+'" style="width:'+Math.max(0,hp)+'%"></i></div><div class="combat-mini"><span>ATK '+m.atk+'</span><span>SPD '+m.spd+'</span></div><div class="statusline">'+[m.shield?'盾 '+m.shield:'',m.poisonTurns?'毒 '+m.poison:'',m.stun?'行動不能':'',m.silence||m.silencedNow?'封印':'',m.reflectHits?'反射 '+m.reflect+'%':'',m.phase===2?'第二形態':'',m.elements.join('・')].filter(Boolean).map(esc).join(' / ')+'</div></button>';
}
function renderBattle(){
 if(!battle)return '<div class="loading-page"><div class="spinner"></div><h2>対戦に接続中…</h2></div>';
 const b=battle,actor=getMons().find(m=>m.uid===b.actor),s=b.skills.find(x=>x.index===selectedSkill),valid=skillUsable(s)?s.targets:[];
 const self=b.sides[b.self],opp=b.sides[1-b.self];const single=s&&['enemy','ally'].includes(s.target);
 const sides=[opp,self].map((team,i)=>'<div class="side-label '+(i?'self':'')+'"><b>'+(i?'YOU':'ENEMY')+'　'+esc(team.name)+'</b><span>生存 '+team.mons.filter(m=>m.hp>0).length+'/'+team.mons.length+'</span></div><div class="combat-row">'+Array.from({length:5},(_,j)=>combatCard(team.mons[j],valid)).join('')+'</div>');
 const dr=me()?.dungeon?.lastReward,ownReward=dr?.battleId===b.id?dr:null;
 const result=b.status==='finished'?'<div class="result-banner '+(b.winner!==b.self?'lose':'')+'"><h2>'+(b.mode==='dungeon'&&b.winner===b.self?'PHASE '+b.dungeonPhase+' CLEAR!':b.winner===null?'DRAW':b.winner===b.self?'VICTORY!':'DEFEAT')+'</h2><p>'+(ownReward?'報酬：'+esc(rewardName(ownReward)):b.mode==='dungeon'?(me()?.dungeon?.interrupted?'中断されたフェーズから再開できます':'迷宮探索終了、獲得済み報酬は保持されます'):b.reward?'ボス討伐報酬：チケット +3枚':b.winner===b.self?'対戦に勝利しました':b.winner===null?'引き分けになりました':'次のバトルへ挑戦しよう')+'</p>'+(b.mode==='dungeon'?(b.winner===b.self?htmButton('次のフェーズへ','start-dungeon','primary'):'')+htmButton('ダンジョンへ戻る','to-dungeon','mint'):htmButton('対戦メニューへ','leave','primary'))+'</div>':'';
 const actions=b.status==='finished'?result:b.isTurn?renderSkillPanel(b,s,single,valid):'<section class="action-panel"><strong>相手の行動を待っています…</strong><small>行動順に従ってバトルが進行します。</small></section>';
 const phenomenon=b.phenomenon||{key:'normal',name:'平穏な世界',description:'通常のルール'};
 const chaosBanner='<div class="phenomenon '+(phenomenon.key==='normal'?'calm':'unstable')+'"><span class="phenomenon-label">世界異変</span><div><strong>'+esc(phenomenon.name)+'</strong><small>'+esc(phenomenon.description)+'</small></div><span class="phenomenon-round">'+(phenomenon.key==='normal'?'開幕':'R '+phenomenon.since)+'</span></div>';
 const order=b.order.map((id,i)=>{const m=getMons().find(x=>x.uid===id);if(!m)return '';return '<div class="order-item '+(m.side===b.self?'me':'enemy')+' '+(i===b.index-1&&id===b.actor?'active':i<b.index-1?'done':'')+'"><small>'+ (i+1)+'</small><img src="'+art(m)+'" alt=""><span>'+esc(m.name)+'</span><b>'+m.spd+'</b></div>';}).join('');
 return '<div class="battle-ui"><div class="battle-main"><div class="battle-head"><h1>'+({boss:'BOSS BATTLE',pvp:'ONLINE BATTLE',cpu:'CPU BATTLE',dungeon:'DUNGEON · PHASE '+b.dungeonPhase}[b.mode])+'</h1><span class="round">ROUND '+b.round+'</span>'+ (b.status==='active'?htmButton('降参','confirm-forfeit','small danger'):'')+'</div>'+chaosBanner+'<section class="arena-field">'+sides[0]+'<div class="center-turn"><div><strong>'+esc(actor?.name||'対戦終了')+'</strong>　<small>'+(b.status==='finished'?'結果確定':b.isTurn?'あなたの行動':'相手の行動')+'</small></div><strong id="countdown">'+(b.status==='active'?Math.max(0,Math.ceil((b.deadline-Date.now())/1000))+'s':'')+'</strong></div>'+sides[1]+'</section>'+actions+'</div><aside class="battle-side"><section class="panel" style="padding:13px"><div class="spread"><h3>行動順</h3><small>'+ (phenomenon.key==='reverse'?'逆順':phenomenon.key==='shuffle'?'乱順':'SPD')+'</small></div><div class="order-list">'+order+'</div></section><section class="panel" style="padding:13px"><h3>バトルログ</h3><div class="logbox" id="logbox">'+b.logs.map(x=>'<div class="'+(x.startsWith('【')?'event-log':'')+'">'+esc(x)+'</div>').join('')+'</div></section></aside></div>';
}
function renderLogin(error=''){
 page='login';renderHeader();app.innerHTML='<section class="panel login"><img src="/art/8.webp" alt="時空竜"><h1>MONSTER FORGE!</h1><div class="chaos-edition">PARADOX EDITION · VER.3.1.5</div><p>プレイヤー名を入力して冒険を始めましょう。</p>'+(error?'<div class="notice">'+esc(error)+'</div>':'')+'<label>プレイヤー名<input class="text-input" id="new-name" maxlength="20" placeholder="召喚士" value="召喚士"></label>'+htmButton('ゲームを始める','create-guest','primary large')+htmButton('以前のデータを引き継ぐ','show-import','mint large')+(token?htmButton('このブラウザの旧データを書き出す','export-cached','small'):'')+'<p class="muted">ゲームの更新や端末変更時は、引き継ぎファイルを使用できます。</p></section>';
}
function render(){
 if(!me())return renderLogin();
 renderHeader();
 const screens={home:renderHome,summon:renderSummon,box:renderBox,catalog:renderCatalog,party:renderParty,lobby:renderLobby,dungeon:renderDungeon,items:renderItems,waiting:renderWaiting,battle:renderBattle};
 app.innerHTML=(screens[page]||renderHome)();
 if(page==='battle'){const log=document.querySelector('#logbox');if(log)log.scrollTop=log.scrollHeight;}
}
function navigate(p){
 if(page==='battle'&&battle?.status==='active'&&p!=='battle'){toast('対戦中は降参してから移動してください',true);return;}
 if(page==='waiting'&&p!=='waiting'){toast('マッチングをキャンセルしてから移動してください',true);return;}
 if(me()?.pending.length){showOverflow();return;}
 if(!state)return;
 if(p!=='box')itemSelection=null;
 if(page==='battle'&&battle?.status==='finished'&&p!=='battle'){void run(async()=>{updateState(await api('leave',{}));battle=null;page=p;filter='';sort='new';render();void loadBox();void loadCatalog();});return;}
 page=p;filter='';sort='new';resetBox();render();void loadBox();void loadCatalog();window.scrollTo({top:0});
}
function showModal(title,content,wide=false,closeable=true){
 modalRoot.innerHTML='<div class="modal-shade"><section class="modal '+(wide?'wide':'')+'" role="dialog" aria-modal="true" aria-label="'+esc(title)+'"><div class="modal-head"><h2>'+title+'</h2>'+(closeable?'<button class="close" data-action="close-modal" aria-label="閉じる">×</button>':'')+'</div>'+content+'</section></div>';
}
function downloadTransfer(data){
 const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
 const url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download='monster-forge-save-'+new Date().toISOString().slice(0,10)+'.json';
 document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function showSettings(){
 modal='settings';
 showModal('プレイヤー設定','<div class="form"><label>プレイヤー名<input id="rename" class="text-input" maxlength="20" value="'+esc(me().name)+'"></label>'+htmButton('名前を保存','rename','primary')+'<section class="transfer-panel"><div class="spread"><h3>セーブデータ引き継ぎ</h3><span class="badge '+(state.backupEnabled?'party':'new')+'">'+(state.backupEnabled?'署名付き保存 有効':'サーバー内保存のみ')+'</span></div><p>モンスター、チケット、編成、戦績をファイルに保存し、同じアカウントで再開できます。</p><div class="transfer-buttons">'+(state.backupEnabled?htmButton('復元用バックアップを保存','export-transfer','mint'):htmButton('接続情報のみ保存','export-connection','blue'))+htmButton('引き継ぎファイルを読み込み','show-import','blue')+'</div><p class="muted">'+(state.backupEnabled?'同じSAVE_SECRETが設定されていれば、サーバーデータが消えても保存時点の内容を復元できます。'+(state.autoBackupAvailable===false?' 大量のBOXはブラウザに自動バックアップできません。こまめに引き継ぎファイル（.mfsave）を保存してください。':'')+'':'【復元用バックアップ無効】管理者がRenderのSAVE_SECRET（32文字以上）を設定するまで完全保存はできません。接続情報のみではサーバーデータ消失後に復元できません。')+'</p><div class="notice">引き継ぎファイルにはアカウントの接続キーが含まれます。他人に渡さないでください。</div></section></div>');
}
function showTransferImport(){
 if(page==='battle'||page==='waiting'){toast('対戦・マッチング画面を終了してから引き継いでください',true);return;}
 modal='import';
 showModal('セーブデータ引き継ぎ','<div class="form"><p>以前保存した引き継ぎファイルを選択してください。</p><label class="transfer-file">引き継ぎファイル（.json / .mfsave）<input type="file" id="transfer-file" accept=".json,.mfsave,application/json,application/x-ndjson"></label><details><summary>接続キーだけで引き継ぐ（サーバーにデータがある場合）</summary><label>64文字の接続キー<input type="password" id="transfer-key" class="text-input" maxlength="64" autocomplete="off" spellcheck="false" placeholder="接続キー"></label></details><div class="notice">サーバーに最新データがある場合、ファイルの古いデータで上書きしません。別のアカウントに切り替えても現在のアカウントは削除されません。</div>'+htmButton('データを引き継ぐ','import-transfer','primary large')+'</div>');
}
async function importTransfer(){
 if(page==='battle'||page==='waiting')throw Error('対戦終了後に引き継いでください');
 const file=document.querySelector('#transfer-file')?.files?.[0],key=document.querySelector('#transfer-key')?.value.trim();
 let data,stream=false;
 if(file){
  if(file.name.toLowerCase().endsWith('.mfsave')){
   if(file.size>4000000000)throw Error('引き継ぎファイルが大きすぎます');
   try{data=JSON.parse((await file.slice(0,500001).text()).split('\n')[0]);}catch{throw Error('引き継ぎファイルの読み込みに失敗しました');}
   stream=true;
  }else{
  if(file.size>750000)throw Error('引き継ぎファイルが大きすぎます');
  try{data=JSON.parse(await file.text());}catch{throw Error('引き継ぎファイルの読み込みに失敗しました');}
  }
 }else data={format:'monster-forge-transfer-v1',token:key,backup:null};
 if(data?.format==='monster-forge-legacy-v1')throw Error('旧版の未署名ファイルです。管理者が署名してから読み込んでください（README参照）');
 if(data?.format!==(stream?'monster-forge-transfer-v2':'monster-forge-transfer-v1')||typeof data.token!=='string'||!/^[0-9a-f]{64}$/.test(data.token))throw Error('引き継ぎファイルまたは接続キーが正しくありません');
 if(me()&&data.token!==token&&!confirm('別のアカウントに切り替えます。現在のアカウントも再開できるよう、先に引き継ぎファイルを保存しておくことをおすすめします。続行しますか？'))return;
 // Validate the new account independently, before replacing the active connection key.
 const resp=await fetch(stream?'/api/transfer/import-stream':'/api/transfer/import',{method:'POST',headers:{'Content-Type':stream?'application/x-ndjson':'application/json',Authorization:'Bearer '+data.token},cache:'no-store',body:stream?file:JSON.stringify({format:data.format,backup:typeof data.backup==='string'?data.backup:null})});
 let result;try{result=await resp.json();}catch{throw Error('サーバーから応答がありません');}
 if(!resp.ok)throw Error(result.error||'引き継ぎに失敗しました');
 token=data.token;
 try{localStorage.setItem('mf-token',token);}catch{toast('ブラウザに接続キーを保存できません。ファイルを保管してください',true);}
 battle=null;lastVersion=-1;selectedSkill=0;selectedTarget=null;filter='';sort='new';updateState(result);
 modalRoot.innerHTML='';modal=null;
 if(state.battleStatus==='active'||state.battleStatus==='finished')await loadBattle();
 else{page=state.queue||state.room?'waiting':me().initial?'summon':'home';render();if(me().pending.length)showOverflow();}
 toast('引き継ぎ完了：'+me().name+(result.restored?'（バックアップから復元）':''));
}
function closeModal(){if(modal==='overflow'||modal==='loading'||modal==='roulette')return;modalRoot.innerHTML='';modal=null;if(me()?.pending.length)showOverflow();}
function findMonster(id){return boxData?.items.find(m=>m.id===id)||userParty().find(m=>m.id===id)||me()?.box.find(m=>m.id===id)||me()?.pending.find(m=>m.id===id)||getMons().find(m=>m.uid===id)||lastGenerated.find(m=>m.id===id);}
let lastGenerated=[];
function showDetail(m){
 const ps=traits(m),basic={name:'通常攻撃',type:'damage',target:'enemy',power:100,cooldown:0,description:'敵1体にATKの100%ダメージ'};
 modal='detail';showModal(esc(m.name),'<div class="detail skill-detail-modal"><div class="detail-profile"><img class="detail-art" src="'+art(m)+'" alt="'+esc(m.species)+'"><div class="numstats"><div><small>HP</small>'+num(m.maxHp||m.hp)+'</div><div><small>ATK</small>'+m.atk+'</div><div><small>SPD</small>'+m.spd+'</div></div><div class="row detail-meta"><span class="badge">'+esc(m.species)+'</span>'+rankBadge(m)+(m.catalogId?'<span class="badge catalog-badge">'+esc(m.catalogId)+'</span>':'')+'<span class="badge ai">'+(m.source==='ai'?'AI生成':'ランダム生成')+'</span></div><p><strong>属性：</strong>'+esc(m.elements.join('・')||'なし')+'</p><p><strong>弱点：</strong>'+esc(m.weaknesses.join('・')||'なし')+'</p><p class="muted">'+esc(m.lore)+'</p></div><div class="stack detail-abilities"><div><h3>技一覧</h3><div class="ability-list">'+[basic,...m.skills].map(s=>skillDisclosure(s)).join('')+'</div></div><div><h3>特性 ('+ps.length+'/3)</h3><div class="ability-list">'+(ps.length?ps.map(t=>skillDisclosure(t,true)).join(''):'<p>なし</p>')+'</div></div><p class="muted">生成単語：'+esc(m.words.join(' × ')||'なし')+'</p></div></div>',true);
}
function showOverflow(){
 const u=me(),m=u?.pending[0];if(!m)return;
 modal='overflow';showModal('モンスターBOXがいっぱいです','<div class="overflow-head">'+card(m,htmButton('新規を削除','discard','danger small','data-id="'+esc(m.id)+'"'),'<span class="badge new">新規</span>')+'<div class="stack"><h3 class="danger-note">'+fmt(boxCount())+' / '+fmt(BOX_LIMIT)+'　上限到達</h3><p>新しく入手した個体か、BOX内の1体を削除してください。</p><p class="muted">未処理：'+u.pending.length+'体。編成中の個体を削除した場合はパーティーからも外れます。</p></div></div>'+toolbar()+'<div id="overflow-pager">'+pager()+'</div><div id="overflow-grid" class="result-grid">'+overflowCards()+'</div>',true,false);void loadBox();
}
function showResults(mons){lastGenerated=mons;modal='results';showModal('召喚結果 · '+mons.length+'体','<div class="summon-ranks"><span>禁忌 '+mons.filter(m=>rank(m)==='禁忌').length+'体</span><span>異常 '+mons.filter(m=>rank(m)==='異常').length+'体</span><span>通常 '+mons.filter(m=>rank(m)==='通常').length+'体</span></div><div class="result-grid">'+mons.map(m=>card(m,detailBtn(m),'<span class="badge new">NEW</span>')).join('')+'</div><div class="spread" style="margin-top:20px"><span class="muted">'+mons.filter(m=>m.source==='ai').length+'体 AI生成 / '+mons.filter(m=>m.source!=='ai').length+'体 ランダム生成</span>'+htmButton('閉じる','close-modal','primary')+'</div>',true);}
function showLoading(text){modal='loading';showModal(text,'<div class="loading-page" style="min-height:160px"><div class="spinner"></div><p>しばらくお待ちください…</p></div>',false,false);}
function clearLoading(){if(modal==='loading'){modal=null;modalRoot.innerHTML='';}}
function acceptBattle(r){if(battle?.id===r.battle.id&&r.battle.version<lastVersion)return;battle=r.battle;saveBackup(r);if(r.user)state.user=r.user;if(r.dungeonOffer)state.dungeonOffer=r.dungeonOffer;const v=battle.version;if(v!==lastVersion){const old=battle.skills.find(x=>x.index===selectedSkill);if(!old||old.blocked||old.remaining||!old.targets.length)selectedSkill=0;const s=battle.skills.find(x=>x.index===selectedSkill);selectedTarget=s?.targets.includes(selectedTarget)?selectedTarget:null;if(s&&s.targets.length===1)selectedTarget=s.targets[0];lastVersion=v;render();}else renderHeader();if(battle.mode==='dungeon'&&battle.status==='finished'&&battle.winner===battle.self){const r=me()?.dungeon?.lastReward;if(r?.battleId===battle.id)showDungeonReward(r);}}
async function loadBattle(){page='battle';lastVersion=-1;selectedSkill=0;selectedTarget=null;render();const r=await api('battle');acceptBattle(r);}
async function run(task){
 if(busy)return;busy=true;
 try{await task();}catch(e){clearLoading();toast(e.message,true);}finally{busy=false;if(me()){render();void loadBox();}}
}
async function start(mode){if(!userParty().length){toast('1体以上のパーティーを編成してください',true);navigate(boxCount()?'party':'summon');return;}await run(async()=>{showLoading(mode==='dungeon'?'ダンジョンの敵を生成中':mode==='boss'?'ボスを生成中':'対戦相手を生成中');updateState(await api('start',{mode}));clearLoading();await loadBattle();});}
document.addEventListener('input',e=>{if(e.target.id==='catalog-filter'){catalogFilter=e.target.value;catalogPage=1;paintCatalog();}if(e.target.id==='filter'){filter=e.target.value;boxPage=1;boxReq++;clearTimeout(boxTimer);boxTimer=setTimeout(loadBox,250);}});
document.addEventListener('change',e=>{if(e.target.id==='sort'){sort=e.target.value;boxPage=1;clearTimeout(boxTimer);void loadBox();}});
document.addEventListener('click',e=>{
 const el=e.target.closest('[data-nav],[data-action]');if(!el||el.disabled)return;e.preventDefault();
 if(el.dataset.nav){navigate(el.dataset.nav);return;}
 const a=el.dataset.action,id=el.dataset.id;
 if(a==='item-begin'){if(!itemCount(el.dataset.item))return;itemSelection={item:el.dataset.item,first:null};navigate('box');return;}
 if(a==='item-cancel'){itemSelection=null;closeModal();render();void loadBox();return;}
 if(a==='item-target'){const m=findMonster(id);if(m)showItemTarget(m);return;}
 if(a==='item-first'){const m=findMonster(id),slot=Number(document.querySelector('#item-slot')?.value);if(!m||!m.skills[slot]||!itemSelection)return;itemSelection.first={id:m.id,name:m.name,slot,skill:m.skills[slot].name};closeModal();render();void loadBox();return;}
 if(a==='item-apply')return run(async()=>{
   if(!itemSelection)return;
   const selected=itemSelection,slot=Number(document.querySelector('#item-slot')?.value||0);
   const payload=selected.first?{item:selected.item,id:selected.first.id,slot:selected.first.slot,otherId:id,otherSlot:slot}:{item:selected.item,id,slot};
   if(!confirm('アイテムを1個消費します。変更を確定しますか？'))return;
   const result=await api('item/use',payload);updateState(result);itemSelection=null;modal=null;modalRoot.innerHTML='';render();toast(result.itemResult.message);if(me().pending.length)showOverflow();
 });
 if(a==='reward-skip'){rewardReveal?.();return;}
 if(a==='reward-next'||a==='reward-dungeon'||a==='reward-items'){closeModal();if(a==='reward-next')return start('dungeon');navigate(a==='reward-items'?'items':'dungeon');return;}
 if(a==='dungeon-retire')return run(async()=>{if(!confirm('現在の探索を終了しますか？ 獲得済み報酬は残ります。'))return;updateState(await api('dungeon/retire',{}));battle=null;page='dungeon';render();toast('探索を終了しました');});
 if(a==='catalog-prev'||a==='catalog-next'){catalogPage+=a==='catalog-prev'?-1:1;paintCatalog();return;}
 if(a==='reload-catalog'){void loadCatalog();return;}
 if(['box-prev','box-next','box-jump'].includes(a)){const pages=boxData?.pages||Math.ceil(boxCount()/50)||1;boxPage=Math.max(1,Math.min(pages,a==='box-prev'?boxPage-1:a==='box-next'?boxPage+1:Math.floor(Number(document.querySelector('#box-jump')?.value)||1)));void loadBox();return;}

 if(a.startsWith('to-')){navigate(a.slice(3));return;}
 if(a==='close-modal'){closeModal();return;}
 if(a==='settings'){showSettings();return;}
 if(a==='show-import'){showTransferImport();return;}
 if(a==='import-transfer')return run(importTransfer);
 if(a==='export-connection')return run(async()=>{if(!confirm('接続情報のみのファイルです。サーバーデータが消えると復元できません。保存しますか？'))return;downloadTransfer({format:'monster-forge-transfer-v1',gameVersion:'3.1.5',token,backup:null,exportedAt:new Date().toISOString(),playerName:me().name});toast('接続情報のみ保存しました。完全なバックアップではありません。',true);});
 if(a==='export-transfer')return run(async()=>{const data=await api('transfer/export');if(!data.backup&&!data.large)throw Error('復元用バックアップが作成できません。SAVE_SECRETを確認してください。');if(data.large){const r=await fetch('/api/transfer/download',{headers:{Authorization:'Bearer '+token},cache:'no-store'});if(!r.ok)throw Error('引き継ぎファイルの保存に失敗しました');const blob=await r.blob(),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='monster-forge-save-'+new Date().toISOString().slice(0,10)+'.mfsave';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);toast('引き継ぎファイルを保存しました');return;}saveBackup(data);downloadTransfer(data);toast('署名付き復元用バックアップを保存しました');});
 if(a==='export-cached')return run(async()=>{if(!token)throw Error('保存データがありません');const backup=localStorage.getItem('mf-backup-'+token);downloadTransfer({format:'monster-forge-transfer-v1',gameVersion:'legacy',token,backup,exportedAt:new Date().toISOString()});toast(backup?'旧バックアップを保存しました':'接続キーのみ保存しました',!backup);});

 if(a==='create-guest')return run(async()=>{if(token&&!me()&&!confirm('以前の接続キーがあります。先に旧データを書き出しておくことをおすすめします。新しいゲームを開始しますか？'))return;const r=await api('guest',{name:document.querySelector('#new-name').value});token=r.token;localStorage.setItem('mf-token',token);updateState(r);navigate('summon');});
 if(a==='rename')return run(async()=>{updateState(await api('name',{name:document.querySelector('#rename').value}));closeModal();render();toast('名前を変更しました');});
 if(a==='summon')return run(async()=>{showLoading('モンスター召喚中');const r=await api('summon',{count:Number(el.dataset.count)});updateState(r);clearLoading();render();showResults(r.generated);});
 if(a==='detail'){const m=findMonster(id);if(m)showDetail(m);return;}
 if(a==='confirm-delete'){const m=findMonster(id);if(!m)return;modal='delete';showModal('モンスター削除','<div class="stack"><p><strong>'+esc(m.name)+'</strong>を削除しますか？ この操作は取り消せません。</p><div class="row">'+htmButton('キャンセル','close-modal')+htmButton('削除する','delete','danger','data-id="'+esc(id)+'"')+'</div></div>');return;}
 if(a==='delete')return run(async()=>{updateState(await api('delete',{id}));closeModal();render();toast('モンスターを削除しました');});
 if(a==='discard')return run(async()=>{const m=findMonster(id);if(!confirm((m?.name||'モンスター')+'を削除しますか？ この操作は取り消せません。'))return;updateState(await api('discard',{id}));modal=null;modalRoot.innerHTML='';render();if(me().pending.length)showOverflow();else toast('BOX整理が完了しました');});
 if(a==='toggle-party')return run(async()=>{let ids=[...me().party];if(ids.includes(id))ids=ids.filter(x=>x!==id);else ids.push(id);updateState(await api('party',{ids}));render();});
 if(a==='start-boss'||a==='start-cpu'||a==='start-dungeon')return start(a==='start-dungeon'?'dungeon':a==='start-boss'?'boss':'cpu');
 if(['queue','room','join','cancel'].includes(a))return run(async()=>{
   const data=a==='join'?{code:document.querySelector('#room-code').value}:{};
   updateState(await api(a,data));if(state.battleStatus==='active'||state.battleStatus==='finished')await loadBattle();else{page=state.queue||state.room?'waiting':'lobby';render();}});
 if(a==='copy-room'){if(!navigator.clipboard){toast('コード：'+state.room);return;}navigator.clipboard.writeText(state.room).then(()=>toast('コードをコピーしました')).catch(()=>toast('コード：'+state.room));return;}
 if(a==='choose-skill'){const s=battle?.skills.find(x=>x.index===Number(el.dataset.index));if(!battle?.isTurn||!s)return;selectedSkill=s.index;selectedTarget=skillUsable(s)&&s.targets.length===1?s.targets[0]:null;render();return;}
 if(a==='combat-target'){const s=battle.skills.find(x=>x.index===selectedSkill);if(battle.isTurn&&skillUsable(s)&&s.targets.includes(id)){selectedTarget=id;render();}else{const m=findMonster(id);if(m)showDetail(m);}return;}
 if(a==='attack')return run(async()=>{if(!battle?.isTurn||!skillUsable(battle.skills.find(x=>x.index===selectedSkill)))return;const r=await api('action',{battleId:battle.id,version:battle.version,skill:selectedSkill,target:selectedTarget});acceptBattle(r);});
 if(a==='confirm-forfeit'){modal='forfeit';showModal('降参しますか？','<p>対戦を終了し、敗北となります。</p><div class="row" style="margin-top:15px">'+htmButton('戻る','close-modal')+htmButton('降参する','forfeit','danger')+'</div>');return;}
 if(a==='forfeit')return run(async()=>{await api('forfeit',{});closeModal();acceptBattle(await api('battle'));});
 if(a==='leave')return run(async()=>{updateState(await api('leave',{}));battle=null;page='lobby';render();});
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&modal)closeModal();});
async function poll(){
 if(!token||!state||busy||polling)return;polling=true;
 try{
   if(page==='battle'){const id=battle?.id;const r=await api('battle');if(page==='battle'&&battle?.id===id&&(!id||r.battle.id===id))acceptBattle(r);}
   else if(page==='waiting'){updateState(await api('state'));if(state.battleStatus==='active'||state.battleStatus==='finished')await loadBattle();else if(!state.queue&&!state.room){page='lobby';render();toast('待機時間が終了しました');}}
 }catch(e){if(Date.now()-lastErrorAt>8000){lastErrorAt=Date.now();toast(e.message,true);}}
 finally{polling=false;}
}
setInterval(poll,850);
setInterval(()=>{const t=document.querySelector('#countdown');if(t&&battle?.status==='active')t.textContent=Math.max(0,Math.ceil((battle.deadline-Date.now())/1000))+'s';},250);
(async()=>{
 if(!token){renderLogin();return;}
 try{let loaded;try{loaded=await api('state');}catch(err){const backup=localStorage.getItem('mf-backup-'+token);if(err.status!==401||!backup)throw err;if(localStorage.getItem(staleKey())){err.message='最新の自動バックアップがありません。保存済みの引き継ぎファイルを読み込んでください。';throw err;}loaded=await api('restore',{backup});toast('ブラウザの保存データから復元しました');}
 updateState(loaded);if(state.battleStatus==='active'||state.battleStatus==='finished')await loadBattle();else{page=state.queue||state.room?'waiting':me().initial?'summon':'home';render();if(me().pending.length)showOverflow();}}
 catch(e){if(e.status===401){renderLogin(e.message);return;}app.innerHTML=empty('接続できませんでした',esc(e.message),'<button class="btn primary" data-action="reload">再読み込み</button>');}
})();
document.addEventListener('click',e=>{if(e.target.closest('[data-action="reload"]'))location.reload();});
