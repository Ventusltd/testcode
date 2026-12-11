#!/usr/bin/env python3
"""Orchestrate one resumable accelerated native SatNav edge replay."""
import argparse,hashlib,json,subprocess
from pathlib import Path
def rollup(receipts):
    out={}
    for mode in ("walking","driving"):
        rows=[x["modes"][mode] for x in receipts if mode in x["modes"]]
        out[mode]={"replayed":sum(x.get("replayed",0) for x in rows),"passing":sum(x.get("pass",0) for x in rows),
                   "topologyBlocked":sum(x["status"]=="topology-blocked" for x in rows),
                   "unplayedInBlockedCells":sum(x.get("eligibleEdgesUnplayed",0) for x in rows)}
    return out
def run(root,driver,input_file,output):
    stable=input_file.read_bytes()
    p=json.loads(stable)
    cells=p["cells"] if "cells" in p else p["canaries"]
    if not 1<=len(cells)<=100 or sum(x["bytes"] for x in cells)>8_000_000:raise ValueError("batch exceeds approved window")
    if any(x.get("state")!="ready-to-fetch" for x in cells):raise ValueError("quarantine cannot be replayed")
    if output.exists():raise ValueError("preserve prior receipt; choose a fresh path")
    tmp=output.with_suffix(".selected.json")
    tmp.write_text(json.dumps({"cells":cells}))
    s=subprocess.run(["node",str(driver),str(tmp)],cwd=root,text=True,stdout=subprocess.PIPE,check=True,timeout=900)
    receipts=[json.loads(row) for row in s.stdout.splitlines() if row.strip()]
    if len(receipts)!=len(cells):raise ValueError("incomplete batch receipt")
    key=lambda x:(x["crs"],x["i"],x["j"])
    if [key(x) for x in receipts]!=[key(x) for x in cells]:raise ValueError("cell receipt order mismatch")
    data={"inputSha256":hashlib.sha256(stable).hexdigest(),"simulatedSpeedKmH":20000,
          "cellsSelected":len(cells),"cellsDecoded":sum(x["status"]=="replayed" for x in receipts),
          "byMode":rollup(receipts),"cells":receipts,
          "qualification":"native headless follower per owned eligible directed edge; no browser/arrival/full junction or cross-cell route certification"}
    output.write_text(json.dumps(data,indent=2)+"\n")
    print(json.dumps({k:v for k,v in data.items() if k!="cells"}))
if __name__=="__main__":
    p=argparse.ArgumentParser()
    for n in ("gridatlas","driver","batch","out"):p.add_argument(n,type=Path)
    a=p.parse_args();run(*(v.resolve() for v in vars(a).values()))
