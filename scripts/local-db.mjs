import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
export function localDB(filename=":memory:"){
 const db=new DatabaseSync(filename);
 db.exec(readFileSync(new URL("../drizzle/0000_evolutions.sql",import.meta.url),"utf8"));
 const wrap=(query,args=[])=>({
  bind(...params){return wrap(query,params)},
  async all(){return {results:db.prepare(query).all(...args)}},
  async first(){return db.prepare(query).get(...args)||null},
  async run(){const r=db.prepare(query).run(...args);return {meta:{changes:Number(r.changes)}}}
 });
 return {prepare:wrap};
}
