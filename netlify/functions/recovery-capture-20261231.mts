// One-time PRIVATE market-data capture for the 2026-12-23/31 WTC outage.
// This platform event has no HTTP route, never imports the trading engines,
// never touches a live ledger/state, and cannot submit or notify about orders.
import type { DeploySucceededEvent } from "@netlify/functions";
import { getStore } from "@netlify/blobs";
import WebSocket from "ws";

const SITE_ID = "8e525588-b977-4c0b-8f61-f4374eaa8e71";
const ARCHIVE = "wtc-recovery-20261231";
const MINUTE_FROM = Date.parse("2026-12-16T00:00:00Z");
const DAILY_FROM = Date.parse("2026-06-01T00:00:00Z");
const CUTOFF = Date.parse("2026-12-31T15:30:00Z");
const CAPTURE_DEADLINE = Date.parse("2027-01-05T00:00:00Z");
const BASE = "https://api.tastyworks.com";
const UA = "wtc-private-recovery/1.0";
const TX = 1, RM = 2, SB = 4, SE = 8, SS = 16;
type Bar = { t:number; o:number; h:number; l:number; c:number; v:number|null };
type Series = { symbol:string; streamerSymbol:string; candleSymbol:string; from:string; to:string; snapshotComplete:boolean; snapshotSnipped:boolean; rows:Bar[] };
const fixedFutures = [
  {asset:"NQ", product:"NQ", contract:"/NQH7", minuteSuffix:",dt=all"},
  {asset:"MCL", product:"MCL", contract:"/MCLG7", minuteSuffix:""},
  {asset:"ES", product:"ES", contract:"/ESH7", minuteSuffix:""},
] as const;
const equities = ["SPY", "QQQ", "IWM", "VIX", "XSP"] as const;

const finite = (x:unknown):number|null =>
  x===null || x===undefined || x==="" || !Number.isFinite(Number(x)) ? null : Number(x);
function safeBar(row:Record<string,unknown>):Bar|null {
  const t=finite(row.time), o=finite(row.open), h=finite(row.high), l=finite(row.low), c=finite(row.close), v=finite(row.volume);
  if(t===null || t<=0 || o===null || h===null || l===null || c===null ||
     Math.min(o,h,l,c)<=0 || h<Math.max(o,c,l) || l>Math.min(o,c,h)) return null;
  return {t:Math.floor(t/1000),o,h,l,c,v:v!==null&&v>=0?v:null};
}
const errorText=(e:unknown)=>e instanceof Error ? e.message : "Capture request failed";
async function json(res:Response) { return res.json().catch(()=>({})); }
async function token() {
  const client=Netlify.env.get("TASTY_CLIENT_SECRET")?.trim();
  const refresh=Netlify.env.get("TASTY_REFRESH_TOKEN")?.trim();
  if(!client||!refresh) throw new Error("Missing market-data OAuth configuration");
  const r=await fetch(BASE+"/oauth/token",{
    method:"POST", signal:AbortSignal.timeout(12000),
    headers:{"User-Agent":UA,"Content-Type":"application/json","Accept":"application/json"},
    body:JSON.stringify({grant_type:"refresh_token",refresh_token:refresh,client_secret:client})
  });
  const body:any=await json(r);
  // Never print response bodies, credential values or streaming tokens.
  if(!r.ok||typeof body?.access_token!=="string") throw new Error("Market-data OAuth "+r.status);
  return body.access_token as string;
}
async function getMarket(token:string,path:string|URL) {
  const r=await fetch(path instanceof URL?path:BASE+path,{
    signal:AbortSignal.timeout(12000),
    headers:{"Authorization":"Bearer "+token,"User-Agent":UA,"Accept":"application/json"}
  });
  if(!r.ok) throw new Error("Market-data lookup HTTP "+r.status);
  return (await json(r))?.data;
}
async function futureStreamer(at:string,product:string,contract:string) {
  const u=new URL(BASE+"/instruments/futures");
  u.searchParams.set("only-active-futures","true");
  u.searchParams.set("per-page","50");
  u.searchParams.append("product-code[]",product);
  const data:any=await getMarket(at,u);
  const match=(Array.isArray(data?.items)?data.items:[]).find((x:any)=>x?.symbol===contract);
  if(!match?.["streamer-symbol"]) throw new Error("Exact contract not available: "+contract);
  return String(match["streamer-symbol"]);
}
async function equityStreamer(at:string,symbol:string) {
  const data:any=await getMarket(at,"/instruments/equities/"+encodeURIComponent(symbol));
  if(typeof data?.["streamer-symbol"]!=="string") throw new Error("No verified streamer symbol: "+symbol);
  return data["streamer-symbol"] as string;
}
function history(url:string,qt:string,symbol:string,streamer:string,unit:"m"|"d",suffix:string):Promise<Series> {
  const from=unit==="m"?MINUTE_FROM:DAILY_FROM;
  const candleSymbol=streamer+"{=1"+unit+(unit==="m"?suffix:"")+"}";
  const fields=["eventType","eventSymbol","eventFlags","index","time","count","open","high","low","close","volume","vwap"];
  return new Promise((resolve,reject)=>{
    const ws=new WebSocket(url);
    let done=false, sub=false, inSnapshot=false, complete=false, snipped=false, negotiated=fields;
    let pending:{index:string;flags:number;bar:Bar|null}[]=[];
    const byIndex=new Map<string,Bar>();
    let settle:ReturnType<typeof setTimeout>|null=null;
    const end=()=>{
      if(done)return;done=true;clearTimeout(hard);
      if(settle!==null) clearTimeout(settle);
      try{ws.close()}catch{}
      const rows=[...new Map([...byIndex.values()]
        .filter(b=>b.t*1000>=from&&b.t*1000<CUTOFF)
        .map(b=>[b.t,b])).values()].sort((a,b)=>a.t-b.t);
      if(!rows.length){reject(new Error("No usable history for "+candleSymbol));return;}
      resolve({symbol,streamerSymbol:streamer,candleSymbol,from:new Date(from).toISOString(),
        to:new Date(CUTOFF).toISOString(),snapshotComplete:complete,snapshotSnipped:snipped,rows});
    };
    const fail=(msg:string)=>{if(done)return;done=true;clearTimeout(hard);if(settle!==null)clearTimeout(settle);try{ws.close()}catch{};reject(new Error(msg));};
    const hard=setTimeout(end,22000);
    const send=(v:unknown)=>{if(ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify(v));};
    const apply=()=>{for(const row of pending){if(row.flags&RM)byIndex.delete(row.index);else if(row.bar)byIndex.set(row.index,row.bar);}pending=[];};
    const row=(r:Record<string,unknown>)=>{
      if(r.index===null||r.index===undefined)return;
      const flags=Number(r.eventFlags)||0;
      if(flags&SB){pending=[];inSnapshot=true;complete=false;snipped=false;}
      const final=inSnapshot&&Boolean(flags&(SE|SS));
      if(final){inSnapshot=false;snipped=Boolean(flags&SS);}
      pending.push({index:String(r.index),flags,bar:safeBar(r)});
      if((flags&TX)||inSnapshot)return;
      if(final){byIndex.clear();complete=true;}
      apply();
      if(complete){if(settle!==null)clearTimeout(settle);settle=setTimeout(end,250);}
    };
    ws.on("open",()=>send({type:"SETUP",channel:0,version:"0.1-DXF-JS/0.3.0",keepaliveTimeout:60,acceptKeepaliveTimeout:60}));
    ws.on("error",()=>fail("DXLink connection error for "+candleSymbol));
    ws.on("message",(raw:any)=>{
      let msg:any;try{msg=JSON.parse(raw.toString());}catch{return;}
      if(msg?.type==="AUTH_STATE"&&msg.state==="UNAUTHORIZED"){send({type:"AUTH",channel:0,token:qt});return;}
      if(msg?.type==="AUTH_STATE"&&msg.state==="AUTHORIZED"){send({type:"CHANNEL_REQUEST",channel:3,service:"FEED",parameters:{contract:"HISTORY"}});return;}
      if(msg?.type==="AUTH_STATE"&&msg.state!=="AUTHORIZED"&&msg.state!=="UNAUTHORIZED"){fail("DXLink authorization error");return;}
      if(msg?.type==="CHANNEL_OPENED"&&msg.channel===3){send({type:"FEED_SETUP",channel:3,acceptDataFormat:"COMPACT",acceptEventFields:{Candle:fields}});return;}
      if(msg?.type==="FEED_CONFIG"&&msg.channel===3){
        if(Array.isArray(msg.eventFields?.Candle)&&msg.eventFields.Candle.length)negotiated=msg.eventFields.Candle;
        if(!sub){sub=true;send({type:"FEED_SUBSCRIPTION",channel:3,reset:true,add:[{type:"Candle",symbol:candleSymbol,fromTime:from}]});}return;
      }
      if(msg?.type==="FEED_DATA"&&msg.channel===3&&Array.isArray(msg.data)&&msg.data[0]==="Candle"&&Array.isArray(msg.data[1])){
        const vals=msg.data[1];
        for(let p=0;p+negotiated.length<=vals.length;p+=negotiated.length){
          const r:Record<string,unknown>={};negotiated.forEach((k,i)=>r[k]=vals[p+i]);row(r);
        }
      }
    });
  });
}
function summary(s:Series){
  return {symbol:s.symbol,streamerSymbol:s.streamerSymbol,candleSymbol:s.candleSymbol,
    requestedFrom:s.from,requestedToExclusive:s.to,rows:s.rows.length,
    first:s.rows.length?new Date(s.rows[0].t*1000).toISOString():null,
    last:s.rows.length?new Date(s.rows.at(-1)!.t*1000).toISOString():null,
    snapshotComplete:s.snapshotComplete,snapshotSnipped:s.snapshotSnipped};
}
export default {
  async deploySucceeded(event:DeploySucceededEvent) {
    // Require the exact production site; previews and all other sites do nothing.
    const e:any=event;
    if(e?.site?.id!==SITE_ID||e?.deploy?.context!=="production"||Date.now()>CAPTURE_DEADLINE)return;
    const a=getStore({name:ARCHIVE,consistency:"strong"});
    const lock=await a.setJSON("capture-started.json",{at:new Date().toISOString(),deployId:e.deploy.id},{onlyIfNew:true});
    if(!lock.modified)return;
    const output:any={version:1,source:"tastytrade DXLink read-only historical candles",capturedAt:new Date().toISOString(),
      cutoffExclusive:new Date(CUTOFF).toISOString(),series:[],errors:[],mnqCache:null,mnqLedger:null,
      note:"No broker orders, live signals, or ledger writes. Series can be incomplete; verify session coverage before replay. XSP historical option bid/ask is not captured; do not infer options fills from these bars."};
    // First preserve the oldest available NQ bars before the rolling cache trims them.
    try{output.mnqCache=await getStore({name:"mnq-market-bars",consistency:"strong"}).get("nq-minute-bars-dt-all-v1",{type:"json"});}
    catch{output.errors.push({asset:"MNQ cache",error:"could not read rolling cache"});}
    try{output.mnqLedger=await getStore({name:"mnq-engine",consistency:"strong"}).get("signal-log",{type:"json"});}
    catch{output.errors.push({asset:"MNQ ledger",error:"could not read existing modeled ledger"});}
    try {
      const at=await token();
      const quote:any=await getMarket(at,"/api-quote-tokens");
      if(!quote?.["dxlink-url"]||!quote?.token)throw new Error("No market-data streaming token");
      // Concurrency is deliberately two sockets per symbol, to avoid interfering with live feeds.
      async function collect(asset:string,symbol:string,streamer:()=>Promise<string>,suffix:string) {
        let ss:string;try{ss=await streamer();}catch(e){output.errors.push({asset,error:errorText(e)});return;}
        const results=await Promise.allSettled([history(quote["dxlink-url"],quote.token,symbol,ss,"m",suffix),history(quote["dxlink-url"],quote.token,symbol,ss,"d","")]);
        results.forEach((r,i)=>{if(r.status==="fulfilled")output.series.push({asset,unit:i===0?"m":"d",...r.value});
          else output.errors.push({asset,unit:i===0?"m":"d",error:errorText(r.reason)});});
      }
      for(const f of fixedFutures)await collect(f.asset,f.contract,()=>futureStreamer(at,f.product,f.contract),f.minuteSuffix);
      for(const s of equities)await collect(s,s,()=>equityStreamer(at,s),"");
    } catch(e){output.errors.push({asset:"market-data authorization",error:errorText(e)});}
    output.completedAt=new Date().toISOString();
    const manifest={version:1,capturedAt:output.capturedAt,completedAt:output.completedAt,
      cutoffExclusive:output.cutoffExclusive,series:output.series.map((s:any)=>({asset:s.asset,unit:s.unit,...summary(s)})),
      cacheRows:Array.isArray(output.mnqCache?.bars)?output.mnqCache.bars.length:0,
      ledgerRows:Array.isArray(output.mnqLedger?.trades)?output.mnqLedger.trades.length:0,errors:output.errors,note:output.note};
    // New, isolated private archive only. Never overwrite a prior capture.
    await a.setJSON("capture.json",output,{onlyIfNew:true});
    await a.setJSON("capture-summary.json",manifest,{onlyIfNew:true});
    console.log("Private WTC recovery history capture completed; series="+manifest.series.length+", errors="+manifest.errors.length);
  },
};
