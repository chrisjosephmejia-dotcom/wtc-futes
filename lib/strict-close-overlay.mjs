/**
 * Add one completed Yahoo close to the verified long chart ONLY if a separately
 * fetched short chart agrees with at least three overlapping raw AND adjusted
 * closes. Never synthesize, interpolate, or bypass the existing validation gate.
 */
const iso=t=>new Date(t*1000).toISOString().slice(0,10);
export function mergeVerifiedClose(long,short,needed){
 const ld=long?.timestamp,sd=short?.timestamp;
 const lr=long?.indicators?.quote?.[0]?.close,la=long?.indicators?.adjclose?.[0]?.adjclose;
 const sr=short?.indicators?.quote?.[0]?.close,sa=short?.indicators?.adjclose?.[0]?.adjclose;
 if(![ld,sd,lr,la,sr,sa].every(Array.isArray))return false;
 const overlap=new Map(ld.map((t,i)=>[iso(t),i]));
 const matched=sd.map((t,i)=>({i,j:overlap.get(iso(t))})).filter(x=>
   x.j!==undefined&&Number.isFinite(sr[x.i])&&Number.isFinite(sa[x.i])&&
   Number.isFinite(lr[x.j])&&Number.isFinite(la[x.j]));
 if(matched.length<3 || !matched.every(({i,j})=>
   Math.abs(sr[i]-lr[j])<.011 && Math.abs(sa[i]-la[j])<.011))return false;
 const idx=sd.findIndex((t,i)=>iso(t)===needed&&Number.isFinite(sr[i])&&sr[i]>0&&Number.isFinite(sa[i])&&sa[i]>0);
 if(idx<0)return false;
 ld.push(sd[idx]);lr.push(sr[idx]);la.push(sa[idx]);
 return true;
}

/**
 * Yahoo occasionally publishes a valid LAST daily close in range=1d while
 * all multi-day chart ranges have that day's raw+adjusted close as null.
 * Recover one bar from two separately requested Yahoo chart hosts only when:
 *  - both sources explicitly identify the completed session and same symbol;
 *  - both provide positive raw and adjusted closes which match within a cent;
 *  - the long chart contains a validated close for the immediately preceding
 *    NYSE session and has no conflicting close for the missing day;
 *  - the session was already confirmed completed by the caller's NYSE clock.
 * No synthetic prices, extrapolation or adjusted-close ratio calculations.
 */
export function mergeConcordantOneDayClose(long,one,two,{symbol,needed,previous}){
 const meta=(data)=>{
  const dates=data?.timestamp,raw=data?.indicators?.quote?.[0]?.close;
  const adj=data?.indicators?.adjclose?.[0]?.adjclose;
  if(!Array.isArray(dates)||dates.length!==1||!Array.isArray(raw)||!Array.isArray(adj))return null;
  if(raw.length!==1||adj.length!==1)return null;
  const when=dates[0],rt=data?.meta?.regularMarketTime;
  if(!Number.isFinite(when)||iso(when)!==needed ||
     !Number.isFinite(rt)||iso(rt)!==needed ||
     data?.meta?.symbol!==symbol ||
     !Number.isFinite(raw[0])||raw[0]<=0||
     !Number.isFinite(adj[0])||adj[0]<=0)return null;
  return {time:when,raw:raw[0],adj:adj[0]};
 };
 const a=meta(one),b=meta(two);
 if(!a||!b||Math.abs(a.raw-b.raw)>.011||Math.abs(a.adj-b.adj)>.011)return false;
 const dates=long?.timestamp,raw=long?.indicators?.quote?.[0]?.close;
 const adj=long?.indicators?.adjclose?.[0]?.adjclose;
 if(!Array.isArray(dates)||!Array.isArray(raw)||!Array.isArray(adj)||
    raw.length!==dates.length||adj.length!==dates.length)return false;
 let lastComplete="";
 let present=-1;
 for(let i=0;i<dates.length;i++){
  if(!Number.isFinite(dates[i]))return false;
  const day=iso(dates[i]);
  if(day===needed){
   if(present!==-1)return false;
   present=i;
   if(raw[i]!=null||adj[i]!=null)return false; // never overwrite data
  }
  if(day>needed)return false; // never stitch through a later session
  if(day<needed&&Number.isFinite(raw[i])&&raw[i]>0&&Number.isFinite(adj[i])&&adj[i]>0&&day>lastComplete)
    lastComplete=day;
 }
 if(lastComplete!==previous)return false;
 // The two independent quotes have agreed, and the long chart had no valid
 // latest bar. Replace its null placeholder when present; otherwise append.
 if(present>=0){dates[present]=a.time;raw[present]=a.raw;adj[present]=a.adj;}
 else{dates.push(a.time);raw.push(a.raw);adj.push(a.adj);}
 return true;
}
