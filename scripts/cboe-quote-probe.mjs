const url="https://cdn.cboe.com/api/global/delayed_quotes/options/SPY.json";
try{
 const r=await fetch(url,{headers:{"Accept":"application/json","User-Agent":"Mozilla/5.0"},
   signal:AbortSignal.timeout(18000)});
 const obj=await r.json().catch(()=>({}));
 const options=obj?.data?.options??[];
 const target="SPY270430C00744000";
 const matches=options.filter(x=>String(x.option).replaceAll(" ","")===target);
 console.log(JSON.stringify({
  status:r.status,dataKeys:Object.keys(obj?.data??{}).slice(0,15),
  recordCount:options.length,
  firstOption:options[0]?{keys:Object.keys(options[0]).slice(0,20),symbol:String(options[0].option).slice(0,23)}:null,
  targetMatches:matches.map(x=>({option:x.option,bid:x.bid,ask:x.ask,last_trade_price:x.last_trade_price,
    timestamp:x.timestamp,quote_time:x.quote_time,last_trade_time:x.last_trade_time})),
  error:obj?.error??null
 }));
}catch(e){console.log(JSON.stringify({error:String(e?.message??e).slice(0,120)}));}
