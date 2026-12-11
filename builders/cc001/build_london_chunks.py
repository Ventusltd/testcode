#!/usr/bin/env python3
"""Prepare bounded, independently loadable London road chunks for TestCode."""
import argparse
import collections
import hashlib
import json
import math
from pathlib import Path
import subprocess

CELLS = ("258-87", "258-88", "259-87", "259-88")
PITCH = 128
BOUNDS = (529950, 179900, 531500, 181000)
HIGHWAY = set("motorway trunk primary secondary tertiary residential unclassified living_street service track footway path cycleway pedestrian steps bridleway road motorway_link trunk_link primary_link secondary_link tertiary_link".split())
# Same projected datum operation as the pinned GridAtlas federation.
PROJECT = """
import proj4 from 'proj4';
import {createCc001Projector} from './tools/satnav/regional/cc001-projector.mjs';
let data='';
for await (const piece of process.stdin) data+=piece;
const project=createCc001Projector(proj4);
console.log(JSON.stringify(JSON.parse(data).map(p=>project('EPSG:27700',p))));
"""

def canonical(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"), sort_keys=True).encode()

def sha(buf):
    return hashlib.sha256(buf).hexdigest()

def build(gridatlas, snapshots, output):
    nodes, ways, digests = {}, {}, {}
    for cell in CELLS:
        body = (snapshots / (cell + ".json")).read_bytes()
        meta = json.loads((snapshots / (cell + ".meta.json")).read_bytes())
        if sha(body) != meta["sha256"]:
            raise SystemExit(f"changed canonical source: {cell}")
        digests[cell] = meta["sha256"]
        rows = json.loads(body)
        if len(rows) != meta["rows"]:
            raise SystemExit(f"row count mismatch: {cell}")
        for row in rows:
            k = {"nodes": nodes, "ways": ways}.get(row["record_type"])
            if k is None:
                continue
            key, val = row["osm_id"], row["record_json"]
            if k.setdefault(key, val) != val:
                raise SystemExit(f"conflicting canonical record: {key}")
    nodes = {k:[v["lon"], v["lat"]] for k, s in nodes.items() for v in [json.loads(s)]}
    points = subprocess.run(["node", "--input-type=module", "-e", PROJECT], cwd=gridatlas,
                            input=json.dumps(list(nodes.values())), text=True,
                            stdout=subprocess.PIPE, check=True)
    coordinates = json.loads(points.stdout)
    if len(coordinates) != len(nodes) or not all(all(math.isfinite(x) for x in p) for p in coordinates):
        raise SystemExit("invalid projected node set")
    projected = dict(zip(nodes, coordinates))
    cells = collections.defaultdict(list)
    lo_x, lo_y, hi_x, hi_y = BOUNDS
    for way_id, raw in sorted(ways.items()):
        way = json.loads(raw)
        tags = way.get("tags") or {}
        if tags.get("highway") not in HIGHWAY:
            continue
        refs = way["nodes"]
        props = {"osm_id":way_id,"name":tags.get("name") or tags.get("ref") or "Unnamed road",
                 "highway":tags["highway"],"foot":tags.get("foot","unknown"),"access":tags.get("access","unknown")}
        for n, (a,b) in enumerate(zip(refs,refs[1:])):
            if a not in nodes or b not in nodes:
                raise SystemExit(f"missing node on road {way_id}")
            x1,y1 = projected[a]
            x2,y2 = projected[b]
            if max(x1,x2)<lo_x or min(x1,x2)>hi_x or max(y1,y2)<lo_y or min(y1,y2)>hi_y:
                continue
            feature = {"type":"Feature","id":f"way/{way_id}:{n}","properties":props,
                       "geometry":{"type":"LineString","coordinates":[nodes[a],nodes[b]]}}
            # Conservative intersecting chunks; deduplicate replicates by feature ID on the client.
            for i in range(math.floor(max(min(x1,x2),lo_x)/PITCH),math.floor(min(max(x1,x2),hi_x)/PITCH)+1):
                for j in range(math.floor(max(min(y1,y2),lo_y)/PITCH),math.floor(min(max(y1,y2),hi_y)/PITCH)+1):
                    cells[i,j].append(feature)
    output.mkdir(parents=True,exist_ok=False)
    index = {"schema":1,"crs":"EPSG:27700","pitchMetres":PITCH,"sampleBounds":BOUNDS,
             "attribution":"OpenStreetMap contributors · ODbL 1.0","sourceDecodedSha256":digests,"chunks":{}}
    for (i,j), features in sorted(cells.items()):
        key=f"{i}/{j}"
        name=f"{i}-{j}.geojson"
        data=canonical({"type":"FeatureCollection","features":features})
        (output/name).write_bytes(data)
        index["chunks"][key]={"path":name,"sha256":sha(data),"bytes":len(data),"segments":len(features)}
    (output/"manifest.json").write_bytes(canonical(index))
    print(json.dumps({"chunks":len(cells),"bytes":sum(x["bytes"] for x in index["chunks"].values()),
                      "manifestSha256":sha((output/"manifest.json").read_bytes())}))
if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    for name in ("gridatlas","snapshots","output"):
        p.add_argument(name,type=Path)
    a=p.parse_args()
    build(a.gridatlas.resolve(),a.snapshots.resolve(),a.output.resolve())
