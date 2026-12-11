#!/usr/bin/env python3
"""Create map-centre fixtures, not approaches or route instructions."""
import argparse
import hashlib
import json
from pathlib import Path

def build(layer, solar, out):
    raw = layer.read_bytes()
    points=[]
    for feature in json.loads(raw)["features"]:
        p=feature["properties"]
        if "400000" not in str(p.get("voltage","")).split(";"):
            continue
        if feature["geometry"]["type"]!="Point":
            raise ValueError("400 kV fixture requires existing public point geometry")
        lon,lat=feature["geometry"]["coordinates"]
        sid=feature["id"]
        points.append({"assetType":"substation", "publicMapId":sid,"country":"Great Britain",
                       "latitude":lat,"longitude":lon,"position":"verified-pipeline-input"})
    points.sort(key=lambda x:x["publicMapId"])
    if len({x["publicMapId"] for x in points})!=len(points):
        raise ValueError("duplicate 400 kV map id")
    source=json.loads(solar.read_bytes())
    cleve=next(x for x in source["sites"] if x["repdRef"]=="6502")
    points.insert(0,{**cleve,"assetType":"solar", "publicMapId":"repd:6502"})
    out.write_text(json.dumps({"sourceRevision":"ccd2f41a1a3be4c6e98ae9b36de9e905f7778bdf",
       "sourcePath":"atlas/releases/202608300453-atlas-v9/data/grid_substations.geojson",
       "sourceSha256":hashlib.sha256(raw).hexdigest(),"solarSourceRevision":source["sourceRevision"],
       "ranked":len(points),"sites":points},indent=2)+"\n")
    print(f"{len(points)-1} explicit 400 kV map points plus Cleve Hill; no site route or access inferred")

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    for name in ("layer","solar","output"):p.add_argument(name,type=Path)
    a=p.parse_args();build(a.layer,a.solar,a.output)
