#!/usr/bin/env python3
"""Pair each completed fast replay with one fixed real-clock browser case."""
import argparse, importlib.util, json, math
from pathlib import Path
def load_replay(path):
    spec=importlib.util.spec_from_file_location("observer",path)
    mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
    return mod
def distance(a,b):
    y,z=map(math.radians,(a[1],b[1]));dl=math.radians(b[0]-a[0])
    h=math.sin((z-y)/2)**2+math.cos(y)*math.cos(z)*math.sin(dl/2)**2
    return 6371008.8*2*math.asin(min(1,math.sqrt(h)))
def air(source,key,mo):
    previous=None
    for line in source.open():
        row=json.loads(line)
        if previous:
            a,b=previous["coordinates"],row["coordinates"]
            d=distance(a,b)
            if 360<=d<=600 and row["headingTrue"] is not None:
                return {"id":key,"type":"drone-camera","start":a,"end":b,"sourceStartId":previous["id"],
                        "sourceEndId":row["id"],"nominalMeanKmH":160,"durationS":d/(160/3.6),
                        "bearingTrue":row["headingTrue"],"parentFastClockKmH":20000,
                        "geometry":{"type":"LineString","coordinates":[a,b]}}
        previous=row
    raise ValueError("no representative leg")
if __name__=="__main__":
    p=argparse.ArgumentParser()
    for n in ("gridtrace","ukpntrace","route","observer_source","out"):p.add_argument(n,type=Path)
    a=p.parse_args(); mod=load_replay(a.observer_source);feature=json.loads(a.route.read_bytes())
    walk=mod.replay(feature,"walking")
    result={"purpose":"one representative wall-clock case per completed accelerated set",
           "cases":[air(a.gridtrace,"gridatlas-5800",mod),air(a.ukpntrace,"ukpn-plus-400",mod),
                 {"id":"london-walking","type":"synthetic-gps","parentFastClockKmH":20000,"nominalMeanKmH":5,
                  "geometry":feature["geometry"],"durationS":walk["observations"][-1]["timeMs"]/1000,
                  "observations":walk["observations"]}]}
    a.out.write_text(json.dumps(result,separators=(",",":"))+"\n")
    print([(x["id"],round(x["durationS"],2)) for x in result["cases"]])
