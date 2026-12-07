// VEDIC exact tile cover v1; independent, network-free projected-metre capability.
export function tileCover(points,{pitch=2048,origin=[0,0],radius=0,metric="euclidean",maxCandidates=100000,maxTiles=20000}={}){
 // Exact predicate on a declared millimetre lattice; no geographic transform or I/O.
 const mm=x=>{if(!Number.isFinite(x)||Math.abs(x)>1e7||Math.abs(x*1000-Math.round(x*1000))>0.00001)throw RangeError("expected bounded millimetre-aligned metres");return Math.round(x*1000)};
 if(!Array.isArray(points)||!Array.isArray(origin)||origin.length!==2||!["euclidean","square"].includes(metric)||!Number.isSafeInteger(maxCandidates)||maxCandidates<1||!Number.isSafeInteger(maxTiles)||maxTiles<1)throw RangeError("invalid cover options");
 const p=mm(pitch),r=mm(radius),ox=mm(origin[0]),oy=mm(origin[1]);
 if(p<1000||r<0)throw RangeError("pitch >= 1m and radius >= 0 required");
 const path=points.map(q=>{if(!Array.isArray(q)||q.length!==2)throw RangeError("point");return [mm(q[0])-ox,mm(q[1])-oy]});
 const B=BigInt, sq=x=>x*x, min=(a,b)=>a<b?a:b,max=(a,b)=>a>b?a:b;
 const orient=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
 const on=(a,b,c)=>orient(a,b,c)===0n&&min(a[0],b[0])<=c[0]&&c[0]<=max(a[0],b[0])&&min(a[1],b[1])<=c[1]&&c[1]<=max(a[1],b[1]);
 const opposite=(a,b)=>(a<0n&&b>0n)||(a>0n&&b<0n);
 const cross=(a,b,c,d)=>{const u=orient(a,b,c),v=orient(a,b,d),w=orient(c,d,a),z=orient(c,d,b);return (opposite(u,v)&&opposite(w,z))||on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b)};
 const near=(a,b,c,R)=>{const dx=b[0]-a[0],dy=b[1]-a[1],x=c[0]-a[0],y=c[1]-a[1],l=sq(dx)+sq(dy),t=x*dx+y*dy;if(t<=0n)return sq(x)+sq(y)<=R;if(t>=l)return sq(c[0]-b[0])+sq(c[1]-b[1])<=R;return sq(dx*y-dy*x)<=R*l};
 const hit=(a,b,x,y)=>{let l=B(x),d=B(y),h=l+B(p),u=d+B(p),R=B(r);
 if(metric==="square"){l-=R;d-=R;h+=R;u+=R}
 const inside=q=>l<=q[0]&&q[0]<=h&&d<=q[1]&&q[1]<=u;
 const corners=[[l,d],[h,d],[h,u],[l,u]];
 if(inside(a)||inside(b)||corners.some((c,i)=>cross(a,b,c,corners[(i+1)%4])))return true;
 if(metric==="square"||r===0)return false;
 const boxDist=q=>sq(max(0n,max(l-q[0],q[0]-h)))+sq(max(0n,max(d-q[1],q[1]-u)));
 return boxDist(a)<=sq(R)||boxDist(b)<=sq(R)||corners.some(c=>near(a,b,c,sq(R)))};
 const out=new Map();let candidates=0;
 for(let k=0;k<path.length;k++){
 if(k===0&&path.length>1)continue;
 const a=path[Math.max(0,k-1)],b=path[k],A=a.map(B),C=b.map(B);
 const y0=Math.floor((Math.min(a[1],b[1])-r)/p)-1,y1=Math.floor((Math.max(a[1],b[1])+r)/p);
 if(y1-y0+1>maxCandidates-candidates)throw RangeError("candidate budget exceeded");
 for(let j=y0;j<=y1;j++){
 // Conservative floating-point strip bounds, padded by one full cell; exact BigInt predicate decides membership.
 let t0=0,t1=1,dy=b[1]-a[1];
 if(dy!==0){let v=(j*p-r-a[1])/dy,w=((j+1)*p+r-a[1])/dy;t0=Math.max(0,Math.min(v,w));t1=Math.min(1,Math.max(v,w));if(t0>t1)continue}
 else if(a[1]<j*p-r||a[1]>(j+1)*p+r)continue;
 const v=a[0]+(b[0]-a[0])*t0,w=a[0]+(b[0]-a[0])*t1;
 const i0=Math.floor((Math.min(v,w)-r)/p)-1,i1=Math.floor((Math.max(v,w)+r)/p)+1;
 if(i1-i0+1>maxCandidates-candidates)throw RangeError("candidate budget exceeded");
 for(let i=i0;i<=i1;i++){candidates++;if(hit(A,C,i*p,j*p)){const key=i+"/"+j;out.set(key,{i,j,e0:(i*p+ox)/1000,n0:(j*p+oy)/1000,size:p/1000});if(out.size>maxTiles)throw RangeError("tile budget exceeded")}}
 }}
 return [...out.values()].sort((a,b)=>a.j-b.j||a.i-b.i);
}

export function regionalWindow(center,{pitch=2048,origin=[0,0],width=10000,halo=0,maxTiles=256}={}){
 if(!Array.isArray(center)||center.length!==2||!center.every(Number.isFinite)||!Number.isFinite(width)||width<=0||!Number.isFinite(halo)||halo<0)throw RangeError("window");
 const half=width/2+halo;
 // A square buffer around a point gives exact closed square acquisition.
 return tileCover([center],{pitch,origin,radius:half,metric:"square",maxTiles,maxCandidates:Math.max(1024,maxTiles*8)});
}

export function tileIdentity({dataset,revision,crs,pitch,origin=[0,0],i,j,representation}){
 const fields=[dataset,revision,crs,representation];if(fields.some(v=>typeof v!=="string"||!v.length)||!Array.isArray(origin)||origin.length!==2||!origin.every(Number.isFinite)||!Number.isFinite(pitch)||pitch<=0||!Number.isSafeInteger(i)||!Number.isSafeInteger(j))throw RangeError("tile identity");
 return JSON.stringify(["vedic.tile.v1",...fields,pitch,...origin,i,j]);
}

export function createRegionalPool({maxBytes,maxConcurrent=2,maxEntries=64}={}){
 if(![maxBytes,maxConcurrent,maxEntries].every(x=>Number.isSafeInteger(x)&&x>0))throw RangeError("pool limits");
 let desired=new Map(),serial=0,clock=0;const resident=new Map(),active=new Map();
 const snapshot=()=>({residentBytes:[...resident.values()].reduce((s,v)=>s+v.bytes,0),reservedBytes:[...active.values()].reduce((s,v)=>s+v.peakBytes,0),resident:resident.size,inflight:active.size});
 const evict=key=>{const item=resident.get(key);if(!item)return;resident.delete(key);return key};
 const oldest=()=>[...resident.entries()].sort((a,b)=>Number(desired.has(a[0]))-Number(desired.has(b[0]))||a[1].stamp-b[1].stamp)[0]?.[0];
 function setDesired(entries){
 if(!Array.isArray(entries)||entries.length>maxEntries)throw RangeError("desired count");
 const next=new Map();
 for(const x of entries){if(typeof x?.key!=="string"||!x.key||!Number.isSafeInteger(x.peakBytes)||x.peakBytes<1||x.peakBytes>maxBytes||next.has(x.key))throw RangeError("desired entry");next.set(x.key,{key:x.key,peakBytes:x.peakBytes})}
 desired=next;const cancel=[],evicted=[];
 for(const [id,x] of active)if(!desired.has(x.key)&&!x.cancelled){x.cancelled=true;cancel.push(id)}
 for(const [key,x] of resident)if(desired.has(key))x.stamp=++clock;
 // Keep unneeded cache entries until admission requires eviction.
 return {cancel,evicted};
 }
 function admit(){
 const started=[],evicted=[];
 for(const x of desired.values()){
 if(active.size>=maxConcurrent)break;
 if(resident.has(x.key)||[...active.values()].some(a=>a.key===x.key))continue;
 let s=snapshot();
 while(resident.size&&(s.residentBytes+s.reservedBytes+x.peakBytes>maxBytes||resident.size+active.size>=maxEntries)){
 // Do not thrash desired residents; report partial admission instead.
 const k=oldest();if(desired.has(k))break;evicted.push(evict(k));s=snapshot();
 }
 if(s.residentBytes+s.reservedBytes+x.peakBytes>maxBytes||resident.size+active.size>=maxEntries)continue;
 const token=++serial;active.set(token,{...x,cancelled:false});started.push({token,...x});
 }
 return {started,evicted};
 }
 function settle(token,{bytes=0,ok=false}={}){
 const x=active.get(token);if(!x)return {accepted:false,reason:"unknown-token"};
 // Caller must only settle after the decoder and transfer actually terminate.
 if(!Number.isSafeInteger(bytes)||bytes<0||bytes>x.peakBytes){active.delete(token);return {accepted:false,reason:"reservation-exceeded"}}
 active.delete(token);
 if(!ok||x.cancelled||!desired.has(x.key))return {accepted:false,reason:"failed-or-stale"};
 resident.set(x.key,{bytes,stamp:++clock});return {accepted:true,key:x.key};
 }
 function clear(){return setDesired([])}
 return {setDesired,admit,settle,clear,snapshot};
}
