#!/usr/bin/env python3
"""Offline virtual camera/time stress trace. No real drone, GPS or tile HTTP."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import subprocess

PITCH=2048
NODE=r"""
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import proj4 from 'proj4';
import {createCc001Projector} from './tools/satnav/regional/cc001-projector.mjs';
import {kuiperFetchOrder} from './tools/satnav/regional/cc001-route-provider.mjs';
import {tileCover} from './tools/vedic/regional-core.mjs';
const {evaluate}=await import(pathToFileURL(process.argv[1]+'/src/compass.mjs'));
const project=createCc001Projector(proj4), pitch=2048;
let input='';
for await(const piece of process.stdin)input+=piece;
const sites=JSON.parse(input), tiles=new Map(), bands=new Map();
sites.sort((a,b)=>a.id.localeCompare(b.id,'en-GB',{numeric:true}));
for(const p of sites){
 p.xy=project('EPSG:27700',p.ll).map(x=>Math.round(x*1000)/1000);
 const [i,j]=p.xy.map(x=>Math.floor(x/pitch));
 p.cell=i+'/'+j;
 if(!tiles.has(p.cell)){
   tiles.set(p.cell,[]);
   const band=[Math.floor(i/16),Math.floor(j/16)].join('/');
   if(!bands.has(band))bands.set(band,[]);
   bands.get(band).push({i,j});
 }
 tiles.get(p.cell).push(p);
}
const order=[];
const bandOrder=[...bands.keys()].map(k=>k.split('/').map(Number)).sort((a,b)=>a[1]-b[1]||(a[1]%2?-1:1)*(a[0]-b[0]));
for(const [ix,iy] of bandOrder)
  for(const {i,j} of kuiperFetchOrder(bands.get(ix+'/'+iy),[(ix*16+8)*pitch,(iy*16+8)*pitch]))
    order.push(...tiles.get(i+'/'+j));
for(let i=1;i<order.length;i++){
 const a=order[i-1],b=order[i], t=1700000000000+i;
 const e=evaluate({mode:'simulated',fix:{longitude:a.ll[0],latitude:a.ll[1],accuracyM:0,timestampMs:t},
                   target:{coordinates:b.ll},nowMs:t});
 assert.equal(e.mode,'simulated');
 b.heading=e.guidance?.bearingDeg??null;
 b.swept=tileCover([a.xy,b.xy],{pitch,maxTiles:128000}).map(({i,j})=>i+'/'+j);
}
console.log(JSON.stringify(order));
"""
def key(x,y):
    return f"{math.floor(x/PITCH)}/{math.floor(y/PITCH)}"

def build(gridatlas, compass, source, out, speed, expected):
    data=source.read_bytes()
    features=json.loads(data)["features"]
    if len(features)!=expected: raise ValueError("unexpected fixture size")
    sites=[{"id":x["id"],"ll":x["geometry"]["coordinates"]} for x in features]
    if len({s["id"] for s in sites})!=expected: raise ValueError("duplicate fixture ids")
    assert all(len(p["ll"])==2 and all(math.isfinite(v) for v in p["ll"]) for p in sites)
    version=subprocess.check_output(["git","rev-parse","HEAD"],cwd=compass,text=True).strip()
    r=subprocess.run(["node","--input-type=module","-e",NODE,str(compass)],
                     cwd=gridatlas,input=json.dumps(sites),text=True,stdout=subprocess.PIPE,check=True)
    order=json.loads(r.stdout)
    metres_per_second=speed/3.6
    compare={str(hz):{"legsMissingCells":0,"missedCellVisits":0,"sampledCellVisits":0} for hz in (1,10,60)}
    unique=set(); total_legs_cells=0; t=0; metres=0; rows=[]
    for i, b in enumerate(order):
        if i==0:
            rows.append({"id":b["id"],"timeMs":0,"cell":b["cell"],"coordinates":b["ll"],"headingTrue":None})
            continue
        a=order[i-1]
        x,y=a["xy"];dx=b["xy"][0]-x;dy=b["xy"][1]-y
        dist=math.hypot(dx,dy); secs=dist/metres_per_second
        t+=secs; metres+=dist
        swept=set(b["swept"]);unique.update(swept);total_legs_cells+=len(swept)
        for hz in (1,10,60):
            count=math.floor(secs*hz)
            sampled={a["cell"],b["cell"]}
            for tick in range(1,count+1):
                u=min(1,tick/(hz*secs))
                sampled.add(key(x+u*dx,y+u*dy))
            skip=swept-sampled
            stats=compare[str(hz)]
            stats["legsMissingCells"]+=bool(skip)
            stats["missedCellVisits"]+=len(skip)
            stats["sampledCellVisits"]+=len(swept&sampled)
        rows.append({"id":b["id"],"timeMs":round(t*1000),"cell":b["cell"],"coordinates":b["ll"],"headingTrue":b["heading"]})
    summary={"mode":"simulated-camera","speedKmH":speed,"sourceSha256":hashlib.sha256(data).hexdigest(),
             "compassCommit":version,"sites":len(rows),"finiteHeadings":sum(isinstance(x["headingTrue"],(int,float)) for x in rows),
             "legCount":len(rows)-1,"distinctSourceCells":len({x["cell"] for x in rows}),
             "distinctSweptCells":len(unique),"sweptLegCellVisits":total_legs_cells,
             "elapsedVirtualSeconds":round(t,3),"projectedLegKm":round(metres/1000,3),
             "sampleRates":compare,"limits":"Headless synthetic replay, not Drone View browser flights, tile fetches, physical navigation, or GPS."}
    out.mkdir(parents=True,exist_ok=False)
    (out/"sweep-summary.json").write_text(json.dumps(summary,indent=2)+"\n")
    (out/"sweep-camera.jsonl").write_text("".join(json.dumps(p,separators=(",",":"))+"\n" for p in rows))
    print(json.dumps(summary,indent=2))
if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    for name in ("gridatlas","compass","source","output"):p.add_argument(name,type=Path)
    p.add_argument("--speed",type=float,default=20000.0)
    p.add_argument("--expected",type=int,default=5800)
    a=p.parse_args();a.speed>0 or p.error("speed must be positive")
    build(*(getattr(a,k).resolve() for k in ("gridatlas","compass","source","output")),a.speed,a.expected)
