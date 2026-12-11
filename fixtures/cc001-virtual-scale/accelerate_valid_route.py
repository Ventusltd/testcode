#!/usr/bin/env python3
"""Replay each vertex of a successfully solved road route on a virtual clock."""
import argparse
import json
import math
from pathlib import Path

def track(route, mode, speed):
    if route["status"] != "candidate":
        return {"observer":"camera","routingMode":mode,"status":"blocked","reason":route["reason"],"observations":[]}
    p=route["geometry"]["coordinates"]
    t=0.0
    obs=[{"lon":p[0][0],"lat":p[0][1],"timeMs":0.0,"courseTrue":None}]
    for a,b in zip(p,p[1:]):
        la,lb=map(math.radians,(a[1],b[1]))
        dl=math.radians(b[0]-a[0])
        h=math.sin((lb-la)/2)**2+math.cos(la)*math.cos(lb)*math.sin(dl/2)**2
        metres=6371008.8*2*math.asin(min(1,math.sqrt(h)))
        deg=math.degrees(math.atan2(math.sin(dl)*math.cos(lb),math.cos(la)*math.sin(lb)-math.sin(la)*math.cos(lb)*math.cos(dl)))%360
        t+=metres/(speed/3.6)*1000
        obs.append({"lon":b[0],"lat":b[1],"timeMs":round(t,6),"courseTrue":round(deg,4) if metres else None})
    if len(obs)!=len(p) or len(p)<2: raise ValueError("incomplete route")
    return {"observer":"camera","routingMode":mode,"speedKmH":speed,"status":"simulated",
            "clock":"synthetic, retaining every road-geometry vertex","durationMs":round(t,6),"observations":obs}
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("routes",type=Path);p.add_argument("output",type=Path)
    p.add_argument("--speed",type=float,default=20000);a=p.parse_args();a.speed>0 or p.error("speed must be positive")
    src=json.loads(a.routes.read_bytes())["results"]
    r={m:track(src[m],m,a.speed) for m in ("walking","driving")}
    a.output.write_text(json.dumps(r,indent=2)+"\n")
    print(json.dumps({m:{"status":s["status"],"durationMs":s.get("durationMs"),"observations":len(s["observations"])} for m,s in r.items()}))
