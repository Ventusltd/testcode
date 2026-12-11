#!/usr/bin/env python3
"""Replay a supplied GeoJSON route as synthetic GPS and compass observations."""
import argparse
import json
import math
from pathlib import Path

SPEED = {"walking": 5/3.6, "driving": 30/3.6, "drone": 50/3.6}
def segment(a,b):
    la,lb=map(math.radians,(a[1],b[1]))
    dlat=lb-la
    dl=math.radians(b[0]-a[0])
    h=math.sin(dlat/2)**2+math.cos(la)*math.cos(lb)*math.sin(dl/2)**2
    bearing=math.degrees(math.atan2(math.sin(dl)*math.cos(lb),math.cos(la)*math.sin(lb)-math.sin(la)*math.cos(lb)*math.cos(dl)))%360
    return 6371008.8*2*math.asin(min(1,math.sqrt(h))),bearing

def replay(route,mode):
    if route.get("type")=="Feature":route=route["geometry"]
    if route.get("type")!="LineString":raise ValueError("a LineString is required")
    pts=route["coordinates"]
    if len(pts)<2 or any(len(p)!=2 or not(-180<=p[0]<=180 and -90<=p[1]<=90) for p in pts):
        raise ValueError("invalid WGS84 route")
    speed=SPEED[mode]
    segments=[(a,b,*segment(a,b)) for a,b in zip(pts,pts[1:]) if a!=b]
    total=sum(x[2] for x in segments)
    if not 0<total<=15000:raise ValueError("route outside replay limits")
    actor="camera" if mode=="drone" else "synthetic-gps"
    duration=math.ceil(total/speed)
    out=[]
    i,elapsed=0,0
    for second in range(duration+1):
        distance=min(total,second*speed)
        while i<len(segments)-1 and distance>elapsed+segments[i][2]:
            elapsed+=segments[i][2];i+=1
        a,b,length,heading=segments[i]
        q=min(1,max(0,(distance-elapsed)/length))
        p=[a[j]+q*(b[j]-a[j]) for j in range(2)]
        done=second==duration
        out.append({"timeMs":second*1000,"longitude":p[0],"latitude":p[1],
          "headingTrue":None if done else round(heading,3),"speedMps":0 if done else speed,"observer":actor})
    return {"schema":1,"kind":"synthetic-only","mode":mode,"distanceM":round(total,3),"observations":out}

if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("route",type=Path);p.add_argument("--mode",choices=SPEED,default="walking")
    a=p.parse_args(); print(json.dumps(replay(json.loads(a.route.read_bytes()),a.mode),separators=(",",":")))
