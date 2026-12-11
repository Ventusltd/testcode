#!/usr/bin/env python3
"""Build the immutable Pipeline News REPD top-100 test cohort."""
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
import argparse
import hashlib
import json
import math
import re
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen
from time import sleep

RELEASE = "uk_renewables_pipeline/202611280922/"
PART = re.compile(r"data/v9\.1/projects/part-[0-9]{3}\.json\Z")
ATLAS = "https://ventusltd.github.io/gridatlas/atlas/"

def fetch(url):
    for i in range(3):
        try:
            with urlopen(url, timeout=25) as r:
                body = r.read(8_000_001)
                if len(body)>8_000_000:
                    raise ValueError("oversize source")
                return body
        except OSError:
            if i==2: raise
            sleep(i+1)

def build(revision, output):
    if not re.fullmatch(r"[0-9a-f]{40}", revision):
        raise ValueError("pin the Pipeline News repository to a commit")
    base = f"https://raw.githubusercontent.com/Ventusltd/globalgrid2050/{revision}/" + RELEASE
    manifest_bytes = fetch(base+"data/v9.1/build_manifest.json")
    m = json.loads(manifest_bytes)
    def load(part):
        if not PART.fullmatch(part["path"]): raise ValueError("invalid project partition path")
        data = fetch(base+part["path"])
        if hashlib.sha256(data).hexdigest()!=part["sha256"]: raise ValueError("partition digest mismatch "+part["path"])
        obj = json.loads(data)
        if obj["schema"]!="globalgrid2050.v9.project-partition.v9.1" or len(obj["projects"])!=part["record_count"]:
            raise ValueError("partition schema or count mismatch")
        return obj["projects"]
    with ThreadPoolExecutor(max_workers=4) as pool:
        rows=[p for part in pool.map(load,m["project_partitions"]) for p in part]
    if len(rows)!=m["project_count"] or len({p["repd_ref"] for p in rows})!=len(rows):
        raise ValueError("bad total or duplicate REPD reference")
    solar=[p for p in rows if p["technology"]=="solar" and p["status"].strip().casefold()=="operational"]
    solar.sort(key=lambda p:(-Decimal(str(p["capacity_mw"])),int(p["repd_ref"])))
    if len(solar)<100: raise ValueError("fewer than 100 operational projects")
    result=[]
    for rank,p in enumerate(solar[:100],1):
        ref=str(p["repd_ref"])
        lat,lon=p.get("latitude"),p.get("longitude")
        valid=(p.get("geometry_status")=="valid" and type(lat) in (int,float) and type(lon) in (int,float)
               and math.isfinite(lat) and math.isfinite(lon) and 49<=lat<=61 and -9<=lon<=3)
        query={"repd_ref":ref,"technology":"solar"}
        if valid:
            query.update(latitude=lat,longitude=lon,zoom=12,journey="vicinity",origin_type="repd",
                         origin_id="repd:"+ref,radius_km=10)
        result.append({"rank":rank,"repdRef":ref,"name":p["name"],"mw":p["capacity_mw"],"country":p.get("country"),
                       "region":p.get("region"),"latitude":lat if valid else None,"longitude":lon if valid else None,
                       "position":"verified-pipeline-input" if valid else "missing-or-invalid",
                       "mapUrl":ATLAS+"?"+urlencode(query)})
    receipt={"source":m["source_dataset"],"sourceRevision":revision,"release":RELEASE,
             "manifestSha256":hashlib.sha256(manifest_bytes).hexdigest(),
             "operationalSolarRows":len(solar),"ranked":len(result),
             "validPositions":sum(p["latitude"] is not None for p in result),"sites":result}
    output.write_text(json.dumps(receipt,indent=2,ensure_ascii=False)+"\n")
    print(json.dumps({k:v for k,v in receipt.items() if k!="sites"}))

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("revision")
    p.add_argument("output",type=Path)
    a=p.parse_args()
    build(a.revision,a.output)
