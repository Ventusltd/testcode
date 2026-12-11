#!/usr/bin/env python3
"""Build bounded resumable road-replay batches from the verified federation index."""
import argparse,collections,hashlib,json
from pathlib import Path
import subprocess

PIN="f8f374d3c04bfa97b3b3f1c63522b36ea4579b08080da4ea920709d79c18b48e"
DECODE=r"""
import {readFile} from 'node:fs/promises';
import {parquetMetadata,parquetReadObjects} from 'hyparquet';
import {decompress} from 'fzstd';
const b=await readFile(process.argv[1]),file=b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
const metadata=parquetMetadata(file);
if(metadata.num_rows!==69035n)throw Error('unexpected part index rows');
const rows=await parquetReadObjects({file,metadata,columns:['crs','i','j','part','repository','path','bytes','sha256'],
 compressors:{ZSTD:(a,n)=>decompress(a,new Uint8Array(n))}});
console.log(JSON.stringify(rows.map(r=>({...r,bytes:Number(r.bytes)}))));
"""
def digest(b):return hashlib.sha256(b).hexdigest()
def build(root,manifest_file,index,out):
    mb=manifest_file.read_bytes()
    if digest(mb)!=PIN:raise ValueError("unexpected manifest")
    m=json.loads(mb)
    p=m["offline_part_index"];ib=index.read_bytes()
    if len(ib)!=p["bytes"] or digest(ib)!=p["sha256"]:raise ValueError("unexpected part index")
    rows=json.loads(subprocess.check_output(["node","--input-type=module","-e",DECODE,str(index)],cwd=root,text=True))
    cells=collections.defaultdict(list);aux=[]
    for r in rows:
        if r["crs"] not in m["coverage_by_crs"]:aux.append(r);continue
        cells[(r["crs"],r["i"],r["j"])].append(r)
    if len(cells)!=m["totals"]["cells"] or len(rows)-len(aux)!=m["totals"]["geographical_files"] or len(aux)!=3:
        raise ValueError("index inventory does not reconcile")
    for crs,counts in m["coverage_by_crs"].items():
        data=[rs for k,rs in cells.items() if k[0]==crs]
        if len(data)!=counts["tiles"] or sum(len(rs) for rs in data)!=counts["files"] or sum(r["bytes"] for rs in data for r in rs)!=counts["bytes"]:
            raise ValueError("per-CRS inventory does not reconcile")
    disputed={(r["crs"],r["i"],r["j"]) for r in m["quarantine"]["known_cell_keys"]}
    ordered=[]
    for k,rs in sorted(cells.items()):
        if sorted(r["part"] for r in rs)!=list(range(len(rs))):raise ValueError("parts incomplete")
        ordered.append({"crs":k[0],"i":k[1],"j":k[2],"parts":len(rs),"bytes":sum(r["bytes"] for r in rs),
                        "state":"quarantined" if k in disputed else "ready-to-fetch"})
    batches=[]; cells_in_batch=[]; b=n=0
    def flush():
        nonlocal cells_in_batch,b,n
        if cells_in_batch:
            batches.append({"batch":len(batches)+1,"bytes":b,"parts":n,"cells":cells_in_batch})
        cells_in_batch=[];b=n=0
    for c in ordered:
        if c["state"]!="ready-to-fetch":continue
        if len(cells_in_batch)>=100 or b+c["bytes"]>8_000_000 or n+c["parts"]>200:flush()
        cells_in_batch.append(c);b+=c["bytes"];n+=c["parts"]
    flush()
    canaries=[]
    for crs in sorted(m["coverage_by_crs"]):
        eligible=sorted((x for x in ordered if x["crs"]==crs and x["state"]=="ready-to-fetch"),key=lambda x:(x["bytes"],x["i"],x["j"]))
        for fraction in (.1,.5,.9):canaries.append(eligible[int((len(eligible)-1)*fraction)])
    summary={"generation":m["generation"],"indexDigest":p["sha256"],"indexedCells":len(ordered),
             "geographicalParts":len(rows)-len(aux),"quarantineListed":len(disputed),
             "indexedQuarantine":sum(c["state"]=="quarantined" for c in ordered),
             "batches":len(batches),"maxBatchBytes":max(x["bytes"] for x in batches),
             "mode":"index worklist only; not inspected or routed at every cell","canaries":canaries}
    out.mkdir(exist_ok=False,parents=True)
    (out/"national-batches.json").write_text(json.dumps(batches,separators=(",",":"))+"\n")
    (out/"national-summary.json").write_text(json.dumps(summary,indent=2)+"\n")
    print(json.dumps(summary))
if __name__=="__main__":
    p=argparse.ArgumentParser()
    for n in ("gridatlas","manifest","index","out"):p.add_argument(n,type=Path)
    a=p.parse_args();build(*(v.resolve() for v in vars(a).values()))
