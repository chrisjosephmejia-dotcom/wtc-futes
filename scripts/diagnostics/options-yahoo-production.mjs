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


for(const range of ["1d","2d","5d"]){
 for(const host of ["query1.finance.yahoo.com","query2.finance.yahoo.com"]){
  try{
   const u="https://"+host+"/v8/finance/chart/SPY?interval=1m&range="+range+
     "&includePrePost=true&events=div%2Csplits";
   const response=await fetch(u,{headers:{"User-Agent":"Mozilla/5.0","Accept":"application/json"},
      signal:AbortSignal.timeout(6000)});
   const chart=(await response.json().catch(()=>({})))?.chart?.result?.[0];
   const m=chart?.meta??{},ts=chart?.timestamp??[],q=chart?.indicators?.quote?.[0]??{};
   const t=ts.length?ts[ts.length-1]:null;
   const latest=ts.slice(-4).map((x,i)=>{
     const idx=ts.length-Math.min(ts.length,4)+i;
     return {time:new Date(x*1000).toISOString(),price:q.close?.[idx],volume:q.volume?.[idx]};
   });
   console.log(JSON.stringify({probe:"yahoo-prepost-raw",host,range,status:response.status,
      count:ts.length,regularMarketTime:m.regularMarketTime,
      preMarketPrice:m.preMarketPrice??null,preMarketTime:m.preMarketTime??null,
      postMarketPrice:m.postMarketPrice??null,postMarketTime:m.postMarketTime??null,
      marketState:m.marketState??null,hasPrePostMarketData:m.hasPrePostMarketData??null,
      latest}));
  }catch(e){console.log(JSON.stringify({probe:"yahoo-prepost-raw",host,range,error:e?.name??"unknown"}))}
 }
}

// Verify the post-merge two-host extended quote recovery.
