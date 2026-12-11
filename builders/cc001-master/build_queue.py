#!/usr/bin/env python3
"""Convert a verified national road worklist into bounded, reviewable master jobs."""
import argparse
import json
from pathlib import Path
def build(batch_list, workspace, destination, first, count):
    entries=json.loads(batch_list.read_bytes())
    if not isinstance(entries,list) or not 1<=count<=20:raise ValueError("limit requests to 1–20 batches")
    root=workspace.resolve()
    out=(root/destination).resolve()
    if root not in out.parents or out.exists():raise ValueError("use a fresh output inside the workspace")
    selected=[b for b in entries if first<=b["batch"]<first+count]
    if len(selected)!=count or [b["batch"] for b in selected]!=list(range(first,first+count)):
        raise ValueError("missing or unordered batches")
    out.mkdir(parents=True)
    jobs=[]
    for b in selected:
        cells=b["cells"]
        if not 1<=len(cells)<=100 or any(c["state"]!="ready-to-fetch" for c in cells):raise ValueError("quarantined or oversized batch")
        if sum(c["bytes"] for c in cells)!=b["bytes"] or b["bytes"]>8_000_000:raise ValueError("transport budget mismatch")
        if sum(c["parts"] for c in cells)!=b["parts"] or b["parts"]>200:raise ValueError("part budget mismatch")
        ident=f"road-{b['batch']:04d}"
        path=out/(ident+".json")
        path.write_text(json.dumps(b,separators=(",",":"))+"\n")
        jobs.append({"id":ident,"kind":"road-replay","input":path.relative_to(root).as_posix(),"timeout_s":900})
    (out/"queue.json").write_text(json.dumps({"jobs":jobs},indent=2)+"\n")
    print(f"prepared {len(jobs)} jobs; no worker launched")
if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("batch_list",type=Path);p.add_argument("workspace",type=Path);p.add_argument("destination",type=Path)
    p.add_argument("--first",type=int,default=1);p.add_argument("--count",type=int,default=1)
    a=p.parse_args();build(a.batch_list,a.workspace,a.destination,a.first,a.count)
