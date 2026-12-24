// Public read-only preview smoke check. Prints no credentials or positions.
const base="https://deploy-preview-27--wtc-options-seller.netlify.app";
async function probe(path,timeoutMs=24000){
 const at=Date.now();
 try{
  const r=await fetch(base+path,{signal:AbortSignal.timeout(timeoutMs),
    headers:{"Accept":"application/json","Cache-Control":"no-cache"}});
  const b=await r.json().catch(()=>({}));
  return {path,status:r.status,elapsedMs:Date.now()-at,ok:b.ok,
    source:b.source||null,feed:b.feed||null,updatedAt:b.updatedAt||null,
    delayedFallback:Boolean(b.delayedFallback),decision:b.decision||null,
    errorCode:b.code||null};
 }catch(e){return {path,error:e?.name||"request_failed",elapsedMs:Date.now()-at}}
}
const out=await Promise.all([
 probe("/api/equity-quote?ticker=SPY"),
 probe("/api/equity-quote?ticker=QQQ"),
 probe("/api/vertex-signal?ticker=SPY",32000)
]);
for(const r of out)console.log(JSON.stringify(r));
if(out.slice(0,2).some(x=>x.status!==200||!["yahoo","tastytrade"].includes(x.source)))
 process.exitCode=1;
