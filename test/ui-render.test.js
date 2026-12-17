import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {procedural,catalogPreview} from '../lib/generator.js';
import {createBattle,battleView} from '../lib/battle.js';
test('画面テンプレートの実行とエスケープ',()=>{
 const nodes={};const doc={querySelector:s=>nodes[s]??=( {innerHTML:'',textContent:'',className:'',addEventListener(){},scrollHeight:0}),addEventListener(){}};
 const ctx=vm.createContext({document:doc,localStorage:{getItem:()=>null,setItem(){}},setInterval(){},setTimeout(){},console,window:{scrollTo(){}},Date,Math});
 vm.runInContext(fs.readFileSync('public/app.js','utf8'),ctx);
 assert.match(nodes['#app'].innerHTML,/ゲームを始める/);assert.match(nodes['#app'].innerHTML,/以前のデータを引き継ぐ/);
 const box=Array.from({length:10},procedural);const u={id:'test',name:'<script>bad</script>',tickets:10,box,party:box.slice(0,5).map(m=>m.id),pending:[],initial:false,stats:{bossWins:0}};
 ctx.fixture={user:u,aiEnabled:false};
 vm.runInContext('state=fixture;',ctx);
 for(const p of ['home','summon','box','party','lobby']){vm.runInContext('page='+JSON.stringify(p)+';render()',ctx);assert.ok(nodes['#app'].innerHTML.length>400);assert.ok(!nodes['#account'].innerHTML.includes('<script>'));}
 const b=createBattle({mode:'pvp',players:['test','other'],names:['TEST','Other'],teams:[box.slice(0,5),box.slice(5,10)]});
 ctx.fixtureBattle=battleView(b,'test');
 vm.runInContext('page="home";showSettings()',ctx);assert.match(nodes['#modal-root'].innerHTML,/接続情報のみ保存/);
 vm.runInContext('state.backupEnabled=true;showSettings()',ctx);assert.match(nodes['#modal-root'].innerHTML,/復元用バックアップを保存/);
 vm.runInContext('showTransferImport()',ctx);assert.match(nodes['#modal-root'].innerHTML,/transfer-file/);
 vm.runInContext('battle=fixtureBattle;page="battle";render()',ctx);
 assert.match(nodes['#app'].innerHTML,/ONLINE BATTLE/);
 vm.runInContext('showDetail(state.user.box[0])',ctx);assert.match(nodes['#modal-root'].innerHTML,/技一覧/);
 vm.runInContext('state.user.partyMons=userParty();boxData={items:state.user.box,page:4000,pages:4000,total:200000};state.user.boxCount=200000;state.user.box=[];page="box";render()',ctx);
 assert.match(nodes['#app'].innerHTML,/200,000/);assert.match(nodes['#app'].innerHTML,/4,000/);assert.equal((nodes['#app'].innerHTML.match(/<article class="monster /g)||[]).length,10);
 vm.runInContext('page="party";render()',ctx);assert.match(nodes['#app'].innerHTML,/編成 5/);
 ctx.catalogFixture=catalogPreview();vm.runInContext('catalog=catalogFixture;page="catalog";render()',ctx);assert.match(nodes['#app'].innerHTML,/384種/);assert.equal((nodes['#app'].innerHTML.match(/class="catalog-card panel"/g)||[]).length,24);
 vm.runInContext('catalogFilter="ブラックホール";catalogPage=1;render()',ctx);assert.equal((nodes['#app'].innerHTML.match(/class="catalog-card panel"/g)||[]).length,8);
});
