import assert from "node:assert/strict";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {spawn} from "node:child_process";
import {createServer} from "node:net";
const dir=await mkdtemp(join(tmpdir(),"regame-test-"));
const probe=createServer();
await new Promise(r=>probe.listen(0,"127.0.0.1",r));
const port=probe.address().port;await new Promise(r=>probe.close(r));
let child;
const base="http://127.0.0.1:"+port;
async function launch(){
 child=spawn(process.execPath,["server.js"],{env:{...process.env,PORT:String(port),DB_PATH:join(dir,"test.sqlite"),DATABASE_URL:"",RENDER:"false",OPENAI_API_KEY:""},stdio:["ignore","pipe","pipe"]});
 for(let i=0;i<100;i++){try{if((await fetch(base+"/health")).ok)return;}catch{}await new Promise(r=>setTimeout(r,60));}
 throw Error("Server did not start");
}
async function stop(){if(!child||child.exitCode!==null)return;await new Promise(r=>{child.once("exit",r);child.kill("SIGTERM")});}
async function state(){return (await fetch(base+"/api/state")).json();}
async function post(id,comment,rating,version){const r=await fetch(base+"/api/review",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id,author:"tester",comment,rating,version})});assert.equal(r.status,200);return r.json();}
try{
 await launch();
 assert.equal((await fetch(base)).status,200);
 let a=await state(), b=await state();assert.deepEqual(a.config,b.config);assert.equal(a.version,1);
 await Promise.all([post("a","ダッシュを追加",4,1),post("b","敵を増やして",4,1)]);
 a=await state();b=await state();assert.equal(a.version,3);assert.equal(a.stats.count,2);assert.equal(a.config.dash,true);assert.ok(a.config.spawn<1.22);assert.deepEqual(a,b);
 await stop();await launch();
 const after=await state();assert.equal(after.version,3);assert.deepEqual(after.config,a.config);assert.equal(after.stats.count,2);
 console.log("HTTP integration test passed: concurrent reviews, common state for two clients, persisted after restart.");
}finally{await stop();await rm(dir,{recursive:true,force:true});}
