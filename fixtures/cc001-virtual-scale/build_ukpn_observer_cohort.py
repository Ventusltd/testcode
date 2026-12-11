#!/usr/bin/env python3
"""Prepare a synthetic map-centre corpus using only public UKPN map features."""
import argparse, hashlib, json
from pathlib import Path
import re
import subprocess

MAP_SHA="32cb071845049e6955421baa31d59799f5e4c8a24d07271cca01f3833f644991"
GRID_SHA="87976435766a58ddf19c99540b58cd7f18a224148af42ba55075d8851f9e6251"
READ=r"""
import {readFile} from 'node:fs/promises';
import {parquetMetadata,parquetReadObjects} from 'hyparquet';
import {decompress} from 'fzstd';
const b=await readFile(process.argv[1]),file=b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
const metadata=parquetMetadata(file);
if(metadata.num_rows!==54558n) throw Error('unexpected map row count');
const rows=await parquetReadObjects({file,metadata,columns:['feature_id','geometry_json','properties_json'],
  compressors:{ZSTD:(b,n)=>decompress(b,new Uint8Array(n))}});
console.log(JSON.stringify(rows.map(r=>({
  id:'ukpn:'+r.feature_id,geometry:JSON.parse(r.geometry_json),
  voltage:String(JSON.parse(r.properties_json).voltage??'')
}))));
"""
def verified(path,digest):
    data=path.read_bytes()
    if hashlib.sha256(data).hexdigest()!=digest:raise ValueError("source digest mismatch")
    return data
def build(gridatlas,parquet,atlas,out):
    verified(parquet,MAP_SHA)
    source=json.loads(verified(atlas,GRID_SHA))["features"]
    points=json.loads(subprocess.check_output(["node","--input-type=module","-e",READ,str(parquet)],cwd=gridatlas,text=True))
    if len(points)!=54558 or any(p["geometry"]["type"]!="Point" for p in points):raise ValueError("unexpected UKPN map geometry")
    secondary=[{"id":p["id"],"type":"Feature","geometry":p["geometry"],
                "properties":{"cohort":"ukpn-secondary","primary11kV":bool(re.search(r"(?:^|, )11 kV primary(?:, |$)",p["voltage"]))}} for p in points]
    transmission=[{"id":p["id"],"type":"Feature","geometry":p["geometry"],"properties":{"cohort":"400-kv-public-map-point"}} for p in source
                  if "400000" in str(p["properties"]["voltage"]).split(";")]
    features=secondary+transmission
    if len({p["id"] for p in features})!=len(features) or len(transmission)!=278:raise ValueError("unexpected cohort identities")
    meta={"mappedUKPN":len(secondary),"explicit11kVPrimary":sum(p["properties"]["primary11kV"] for p in secondary),
          "mapped400kVPoints":len(transmission),"combinedMapPoints":len(features),"mapParquetSha256":MAP_SHA,
          "sourceLimit":"synthetic camera centres only; no inferred electrical links or positions for missing coordinate records"}
    out.write_text(json.dumps({"type":"FeatureCollection","features":features,"metadata":meta},separators=(",",":"))+"\n")
    print(json.dumps(meta))
if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    for n in ("gridatlas","parquet","atlas","output"):p.add_argument(n,type=Path)
    a=p.parse_args();build(*(v.resolve() for v in vars(a).values()))
