import type { Context, Config } from "@netlify/functions";
import { store } from "./lib/storage.mjs";
import { STRATEGY_VERSION } from "./lib/position-state.mjs";
import { hybridClock } from "./lib/hybrid.mjs";
export default async (_req:Request,_context:Context)=>{
 const s=store("mcl-engine");
 const saved:any=await s.get("status",{type:"json"})||{};
 const stale=!saved.checkedAt||Date.now()-Date.parse(saved.checkedAt)>95000;
 const status=stale?{...saved,signal:saved.signal||"WAIT",strategyVersion:STRATEGY_VERSION,hybrid:hybridClock(new Date()),reason:"ENGINE STATUS STALE · NO NEW SIGNAL",market:{...saved.market,feedActive:false,inEntry:false}}:saved;
 return Response.json(status,{headers:{"Cache-Control":"no-store"}});
};
export const config:Config={path:"/api/status"};
