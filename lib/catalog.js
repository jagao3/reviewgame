// 48 independent motifs × eight chassis = 384 distinct, summonable card identities.
// Each motif has its own signature rules; each chassis adds a different effect recipe.
export const MOTIFS=[
 ['冷蔵庫','時','氷','永久冷凍','stun','all_enemies',1,'shield','self',120],
 ['電子レンジ','炎','鋼','加熱事故','damage','all_enemies',240,'sacrifice','self',15],
 ['領収書','無','鋼','経費の帳尻','hp_swap','selected',1,'steal','selected',55],
 ['Wi-Fi','雷','音','接続乗っ取り','silence','all_enemies',2,'reset_cd','all_allies',1],
 ['ラーメン','食','水','替え玉無限','revive','fallen_ally',180,'heal','all_allies',90],
 ['月曜日','夢','時','永遠の月曜','slow','all_enemies',120,'stun','lowest_enemy',2],
 ['布団','夢','炎','二度寝結界','shield','all_allies',260,'heal_percent','self',50],
 ['消しゴム','無','草','存在修正','dispel','all_enemies',1,'one_hp','selected',1],
 ['自販機','鋼','雷','商品取り違え','roulette','random_any',140,'barricade','self',1],
 ['目覚まし','音','時','緊急起床','buff_spd','all_allies',135,'reset_cd','self',1],
 ['味噌汁','食','炎','沸騰する食卓','heal','all_allies',160,'damage','random_enemy',250],
 ['黒歴史','影','光','記憶の消去','copy','selected',1,'silence','selected',3],
 ['裁判所','光','影','即決判決','execute','selected',72,'weaken','all_enemies',65],
 ['じゃんけん','無','夢','勝敗の賭博','roulette','random_any',220,'roulette','random_any',220],
 ['メトロノーム','音','風','拍子の支配','slow','all_enemies',85,'extra_turn','self',1],
 ['給食','食','毒','配膳戦争','heal_percent','all_allies',35,'poison','all_enemies',50],
 ['空き瓶','岩','鋼','瓶詰め世界','shield','self',500,'detonate','selected',200],
 ['消費税','混沌','無','全員徴収','steal','random_enemy',80,'weaken','all_enemies',80],
 ['迷子','風','時','進路喪失','scramble','all_enemies',1,'slow','selected',180],
 ['プリン','食','炎','崩れる王国','shrink','selected',35,'heal_percent','self',60],
 ['宇宙','宇宙','食','銀河解体','gravity','all_enemies',45,'expand','self',150],
 ['虹','光','影','色彩崩壊','swap_elements','all_enemies',1,'scramble','all_allies',1],
 ['残業','時','夢','終わらない労働','extra_turn','self',1,'sacrifice','self',10],
 ['無重力','重力','岩','軽量化暴走','gravity','random_enemy',85,'buff_spd','self',170],
 ['花束','草','毒','花粉爆発','poison','all_enemies',110,'heal','lowest_ally',160],
 ['歯車','鋼','時','逆回転','invert','all',1,'reset_cd','random_ally',1],
 ['洗濯機','水','雷','脱水スピン','dispel','all',1,'damage','all_enemies',230],
 ['文房具','無','炎','赤ペン制裁','pierce','selected',165,'stun','random_enemy',1],
 ['カレー','食','氷','激辛暴走','damage','all_enemies',300,'poison','random_any',115],
 ['図書館','夢','炎','禁書解放','copy','selected',1,'buff_atk','self',150],
 ['バグ','混沌','光','メモリ破壊','stat_swap','selected',1,'scramble','random_any',1],
 ['砂時計','時','水','残り時間ゼロ','one_hp','selected',1,'slow','self',75],
 ['紙飛行機','風','岩','急降下衝突','damage','selected',460,'buff_spd','self',150],
 ['給料日','光','影','臨時収入','buff_atk','all_allies',130,'shield','lowest_ally',230],
 ['寝坊','夢','音','全力遅刻','extra_turn','self',1,'buff_spd','self',200],
 ['黒板','岩','光','落書き革命','scramble','random_any',1,'pierce','all_enemies',90],
 ['改札','鋼','無','通行拒否','stun','all_enemies',1,'shield','all_allies',115],
 ['雷雲','雷','岩','落雷抽選','pierce','random_any',250,'damage','all_enemies',160],
 ['流星','宇宙','岩','隕石大衝突','pierce','all',120,'expand','self',180],
 ['夢日記','夢','影','夢の現実化','revive','fallen_allies',140,'roulette','random_any',175],
 ['時計塔','時','雷','時刻の消滅','reset_cd','all_allies',1,'slow','all_enemies',140],
 ['影絵','影','光','反転する影','reflect','all_allies',90,'invert','selected',1],
 ['おにぎり','食','毒','握りつぶし','shrink','selected',50,'heal','self',160],
 ['音符','音','無','不協和音','silence','random_enemy',4,'damage','all_enemies',210],
 ['雪だるま','氷','炎','雪玉増殖','expand','all_allies',130,'shield','self',300],
 ['月面基地','宇宙','重力','酸素不足','gravity','all_enemies',70,'sacrifice','self',25],
 ['ブラックホール','重力','光','事象の地平線','gravity','all_enemies',85,'steal','random_enemy',120],
 ['明日','時','混沌','未確定の未来','roulette','random_any',360,'revive','fallen_ally',180]
];
export const CHASSIS=[
 ['竜','ドラゴン','世界焦土','damage','all_enemies',180,'🐉'],
 ['狼','ウルフ','群れの処刑','steal','random_enemy',50,'🐺'],
 ['鳥','グリフォン','飛翔の加速','buff_spd','all_allies',90,'🦅'],
 ['巨人','ゴーレム','超巨大化','expand','self',180,'🗿'],
 ['霊','レイス','呪いの連鎖','poison','random_enemy',95,'👻'],
 ['妖精','フェアリー','奇跡の救済','heal_percent','lowest_ally',50,'🧚'],
 ['獣','ガーディアン','背水の反撃','reflect','self',100,'🐾'],
 ['蛇','サーペント','禁断の巻き付き','silence','random_enemy',2,'🐍']
];
const step=(effect,target,power)=>({effect,target,power,chance:100,condition:'always',repeat:1});
export const CATALOG=MOTIFS.flatMap((motif,i)=>CHASSIS.map((chassis,j)=>{
 const [word,element,weakness,signature,effect,target,power,echo,echoTarget,echoPower]=motif;
 const [species,suffix,speciesSkill,speciesEffect,speciesTarget,speciesPower,icon]=chassis;
 const id='MF'+String(i*8+j+1).padStart(3,'0'),rank=i>=44?'禁忌':i%3===0?'異常':'通常';
 return {id,name:word+suffix,word,species,rank,element,weakness,icon,signature:signature+'・'+speciesSkill,steps:[step(effect,target,power),step(echo,echoTarget,echoPower),step(speciesEffect,speciesTarget,speciesPower)]};
}));
export const CATALOG_BY_ID=new Map(CATALOG.map(c=>[c.id,c]));
