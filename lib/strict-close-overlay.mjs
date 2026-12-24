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
