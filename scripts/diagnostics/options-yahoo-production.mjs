const base="https://wtc-options-seller.netlify.app";
async function probe(path,timeoutMs=35000){
 const start=Date.now();
 try{
  const r=await fetch(base+path,{signal:AbortSignal.timeout(timeoutMs),headers:{Accept:"application/json"}});
  const j=await r.json().catch(()=>({}));
  console.log(JSON.stringify({path,status:r.status,ms:Date.now()-start,ok:j.ok,
    source:j.source??null,stamp:j.updatedAt??null,delay:Boolean(j.delayedFallback),
    decision:j.decision??null,errorCode:j.code??null,origin:j.source==="yahoo"?"Yahoo":"other",
    regular:j.regular?.price??null,regularAt:j.regular?.updatedAt??null,
    extended:j.extended?{session:j.extended.session,price:j.extended.price,updatedAt:j.extended.updatedAt}:null}));
 }catch(e){console.log(JSON.stringify({path,error:e?.name??"unknown",ms:Date.now()-start}))}
}
await Promise.all([
 probe("/api/equity-quote?ticker=SPY",20000),
 probe("/api/equity-quote?ticker=QQQ",20000),
 probe("/api/vertex-signal?ticker=SPY",35000)
]);
