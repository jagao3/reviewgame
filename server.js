import {createServer} from "node:http";
import {readFileSync,mkdirSync} from "node:fs";
import {dirname,resolve} from "node:path";
import worker from "./worker/index.js";
import {localDB} from "./scripts/local-db.mjs";
import {postgresDB} from "./scripts/postgres.mjs";

const port=Number(process.env.PORT||3000);
const usingPostgres=Boolean(process.env.DATABASE_URL);
const isRender=process.env.RENDER==="true";
// Do not silently use Render's temporary filesystem in production.
if(isRender&&!usingPostgres&&!process.env.DB_PATH){
 console.error("Render requires DATABASE_URL for durable shared reviews (or DB_PATH on a persistent disk).");
 process.exit(1);
}
const filename=process.env.DB_PATH||"data/regame.sqlite";
if(!usingPostgres)mkdirSync(dirname(resolve(filename)),{recursive:true});
const DB=usingPostgres?await postgresDB(process.env.DATABASE_URL):localDB(filename);
const env={DB,OPENAI_API_KEY:process.env.OPENAI_API_KEY,OPENAI_MODEL:process.env.OPENAI_MODEL};
const html=readFileSync(new URL("./public/index.html",import.meta.url),"utf8");
const reviewLimits=new Map();let globalPosts=[];
function allowReview(ip){
 const now=Date.now(),windowMs=60000;
 if(reviewLimits.size>2000)for(const [key,values] of reviewLimits)if(values.every(t=>now-t>windowMs))reviewLimits.delete(key);
 const times=(reviewLimits.get(ip)||[]).filter(t=>now-t<windowMs);
 globalPosts=globalPosts.filter(t=>now-t<windowMs);
 if(times.length>=5||globalPosts.length>=40)return false;
 times.push(now);reviewLimits.set(ip,times);globalPosts.push(now);return true;
}
function send(res,status,data,headers={}){
 res.writeHead(status,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff",...headers});res.end(JSON.stringify(data));
}
const server=createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,"http://localhost");
  if(url.pathname==="/"&&req.method==="GET"){
   res.writeHead(200,{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"});
   res.end(html);return;
  }
  if(url.pathname==="/health"){
   await DB.prepare("SELECT 1 AS ok").first();
   send(res,200,{ok:true});return;
  }
  if(url.pathname==="/api/review"&&req.method==="POST"){
   const ip=isRender?String(req.headers["x-forwarded-for"]||req.socket.remoteAddress).split(",").at(-1).trim():req.socket.remoteAddress;
   if(!allowReview(ip)){send(res,429,{error:"投稿が集中しています。1分ほど待って再試行してください。"},{"Retry-After":"60"});return;}
   if(!String(req.headers["content-type"]||"").includes("application/json")){send(res,415,{error:"JSON形式が必要です。"});return;}
  }
  const chunks=[];let size=0;
  for await(const chunk of req){size+=chunk.length;if(size>8192){send(res,413,{error:"データが大きすぎます。"});return;}chunks.push(chunk);}
  const r=await worker.fetch(new Request(url,{method:req.method,headers:req.headers,body:["GET","HEAD"].includes(req.method)?undefined:Buffer.concat(chunks)}),env);
  res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));
 }catch(err){console.error("Request failed:",err.message);if(!res.headersSent)send(res,500,{error:"サーバーエラーです。"});else res.end();}
});
server.listen(port,"0.0.0.0",()=>console.log("RE:GAME listening on port "+port+" using "+(usingPostgres?"PostgreSQL":"SQLite")));
process.on("SIGTERM",()=>server.close(async()=>{await DB.close?.();process.exit(0)}));
