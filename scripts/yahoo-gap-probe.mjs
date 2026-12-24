// Temporary diagnostic: validates latest Yahoo chart daily prices without storing
// account data, secrets, or publishing trading signals.
const symbols=["QQQ","SPY","HYG","LQD","QQEW","XLU","^VIX","^VIX3M"];
const ranges=["1d","2d","5d","1mo"];
const utcDay=(ts)=>new Date(ts*1000).toISOString().slice(0,10);
async function check(symbol,range,host){
 const u="https://"+host+"/v8/finance/chart/"+encodeURIComponent(symbol)+"?interval=1d&range="+range+"&events=div%2Csplits&includePrePost=false";
 try{
  const r=await fetch(u,{headers:{"user-agent":"Mozilla/5.0 StrategySignals/1.0","accept":"application/json"},signal:AbortSignal.timeout(11000)});
  if(!r.ok)return {symbol,host,range,status:r.status};
  const payload=await r.json(),d=payload?.chart?.result?.[0];
  const times=d?.timestamp??[],raw=d?.indicators?.quote?.[0]?.close??[],adjusted=d?.indicators?.adjclose?.[0]?.adjclose??[];
  const volume=d?.indicators?.quote?.[0]?.volume??[];
  const tail=times.slice(-5).map((time,i)=>{
   const k=times.length-Math.min(5,times.length)+i;
   return {date:utcDay(time),raw:typeof raw[k]==="number"&&raw[k]>0,
     adjusted:typeof adjusted[k]==="number"&&adjusted[k]>0,
     volume:typeof volume[k]==="number"&&volume[k]>0};
  });
  const meta=d?.meta||{};
  return {symbol,host,range,status:r.status,count:times.length,tail,
   metaDate:typeof meta.regularMarketTime==="number"?utcDay(meta.regularMarketTime):null,
   metaPrice:typeof meta.regularMarketPrice==="number"&&meta.regularMarketPrice>0,
   metaPrevious:typeof meta.previousClose==="number"&&meta.previousClose>0};

 }catch(e){return {symbol,host,range,error:e?.name||"provider_error"}}
}
for(const symbol of symbols){
 const vals=[];
 for(const range of ranges){
  for(const host of ["query1.finance.yahoo.com","query2.finance.yahoo.com"]){
   vals.push(await check(symbol,range,host));
  }
 }
 process.stdout.write(JSON.stringify({symbol,checks:vals})+"\n");
}
