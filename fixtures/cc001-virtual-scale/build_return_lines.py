#!/usr/bin/env python3
"""Build a bounded closed camera overlay for the existing GridAtlas map."""
import argparse,json,math
from pathlib import Path

def build(trace, output, waypoints):
    if not 3<=waypoints<=32: raise ValueError("preview budget: 3–32 waypoints")
    with trace.open() as f:
        rows=[json.loads(next(f)) for _ in range(waypoints)]
    points=[r["coordinates"] for r in rows]
    if not all(len(p)==2 and all(math.isfinite(x) for x in p) and abs(p[0])<=180 and abs(p[1])<=90 for p in points):
        raise ValueError("invalid WGS84 trace")
    if rows[0]["timeMs"]!=0 or any(a["timeMs"]>b["timeMs"] for a,b in zip(rows,rows[1:])):
        raise ValueError("non-monotone replay clock")
    outbound=points.copy()
    returning=points[::-1]
    if outbound[0]!=returning[-1] or outbound[-1]!=returning[0] or len(set(map(tuple,points)))<2:
        raise ValueError("camera did not close its route")
    data={"type":"FeatureCollection","features":[
       {"type":"Feature","id":direction,"geometry":{"type":"LineString","coordinates":line},
        "properties":{"mode":"virtual-camera","direction":direction,"observer":"simulated","routingVerified":False}}
       for direction,line in (("outbound",outbound),("return",returning))],
       "metadata":{"waypoints":waypoints,"closesAtStart":True,"projectedSpeedHypothesisKmH":20000,
                  "geographicMeaning":"display-only camera path; never represent as walking or driving directions"}}
    output.write_text(json.dumps(data,indent=2)+"\n")
    print(json.dumps(data["metadata"]))
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("trace",type=Path);p.add_argument("output",type=Path)
    p.add_argument("--waypoints",type=int,default=16);a=p.parse_args();build(a.trace,a.output,a.waypoints)
