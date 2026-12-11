#!/usr/bin/env python3
"""Compile a test-build maneuver list from mode-checked GraphAtlas route decisions."""
import argparse
import hashlib
import json
import math
from pathlib import Path

EARTH_M=6371008.8
def distance(a,b):
    la,lb=map(math.radians,(a[1],b[1])); d=math.radians(b[0]-a[0])
    q=math.sin((lb-la)/2)**2+math.cos(la)*math.cos(lb)*math.sin(d/2)**2
    return EARTH_M*2*math.asin(min(1,math.sqrt(q)))
def heading(a,b):
    la,lb=map(math.radians,(a[1],b[1])); d=math.radians(b[0]-a[0])
    return math.degrees(math.atan2(math.sin(d)*math.cos(lb),math.cos(la)*math.sin(lb)-math.sin(la)*math.cos(lb)*math.cos(d)))%360
def compile_route(mode,route):
    if mode not in ("walking","driving") or route.get("status")!="candidate" or route.get("routingMode")!=mode:
        return {"mode":mode,"status":"blocked","reason":"no-mode-checked-route","maneuvers":[]}
    coords=route.get("geometry",{}).get("coordinates",[])
    if route["geometry"].get("type")!="LineString" or len(coords)<2 or len(coords)>20000:
        raise ValueError("invalid route geometry")
    if any(len(p)!=2 or not all(math.isfinite(k) for k in p) or abs(p[0])>180 or abs(p[1])>90 for p in coords):
        raise ValueError("invalid WGS84 geometry")
    cum=[0.0]
    for a,b in zip(coords,coords[1:]):cum.append(cum[-1]+distance(a,b))
    if cum[-1]<=0:raise ValueError("empty route")
    maneuvers=[{"type":"depart","stationM":0,"point":coords[0],"text":"Start walking" if mode=="walking" else "Start on the planned route"}]
    seen=set()
    for decision in sorted(route.get("decisions",[]),key=lambda d:d["vertex"]):
        i=decision["vertex"]
        if type(i) is not int or not 0<i<len(coords)-1 or i in seen:raise ValueError("invalid decision vertex")
        seen.add(i)
        if decision.get("turnAllowed") is not True:
            return {"mode":mode,"status":"blocked","reason":"unverified-turn","maneuvers":[]}
        if decision.get("eligibleAlternativeCount",0)<1:continue
        a,b,c=coords[i-1:i+2]
        if not distance(a,b)>1 or not distance(b,c)>1:continue
        delta=(heading(b,c)-heading(a,b)+540)%360-180
        if abs(delta)<30:kind,text="continue","Continue"
        elif abs(delta)>=150:
            return {"mode":mode,"status":"blocked","reason":"u-turn-needs-explicit-guidance","maneuvers":[]}
        else:
            side="right" if delta>0 else "left"
            kind=("bear-" if abs(delta)<55 else "turn-")+side
            text=("Bear " if abs(delta)<55 else "Turn ")+side+" at the mapped junction"
        name=decision.get("nextWayName")
        if isinstance(name,str) and name.strip():text+=" onto "+name.strip()[:100]
        maneuvers.append({"type":kind,"stationM":round(cum[i],2),"point":b,"turnAngleDeg":round(delta,1),
                          "nextWayType":decision.get("nextWayType"),"text":text})
    maneuvers.append({"type":"arrive","stationM":round(cum[-1],2),"point":coords[-1],"text":"Arrive at the mapped destination"})
    return {"mode":mode,"status":"test-plan","distanceM":round(cum[-1],2),
            "maneuvers":maneuvers,"meaning":"instruction plan only; no arrival confirmation, legal certification or browser integration"}
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("routes",type=Path);p.add_argument("out",type=Path);a=p.parse_args()
    raw=a.routes.read_bytes(); routes=json.loads(raw)
    result={"sourceSha256":hashlib.sha256(raw).hexdigest(),"modes":{m:compile_route(m,routes[m]) for m in ("walking","driving")}}
    a.out.write_text(json.dumps(result,indent=2)+"\n")
    print(json.dumps({m:[x["type"] for x in v["maneuvers"]] for m,v in result["modes"].items()}))
