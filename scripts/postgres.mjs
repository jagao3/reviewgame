import { readFileSync } from "node:fs";
export async function postgresDB(url){
 const {Pool}=await import("pg");
 const pool=new Pool({connectionString:url,max:5,connectionTimeoutMillis:10000,idleTimeoutMillis:30000});
 await pool.query(readFileSync(new URL("../drizzle/0000_evolutions.sql",import.meta.url),"utf8"));
 function wrap(sql,params=[]){
  let i=0;
  const query=sql.replace(/\?/g,()=>"$"+(++i)).replace("INSERT OR IGNORE INTO","INSERT INTO");
  const statement=sql.startsWith("INSERT OR IGNORE INTO")?query+" ON CONFLICT DO NOTHING":query;
  return {
   bind(...values){return wrap(sql,values)},
   async all(){let answer=await pool.query(statement,params);return {results:answer.rows}},
   async first(){let answer=await pool.query(statement,params);return answer.rows[0]||null},
   async run(){let answer=await pool.query(statement,params);return {meta:{changes:answer.rowCount}}}
  };
 }
 return {prepare:wrap,close:()=>pool.end()};
}
