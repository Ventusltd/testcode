"""Acquire one fixed public London window; emit deterministic OSM-ID-preserving tiles."""
import argparse, hashlib, json, math, pathlib, urllib.request, urllib.parse, datetime
BBOX=(-0.20,51.46,-0.055,51.55) # approximate 10 x 10 km, central London, not user's GPS
TYPES="residential|living_street|service|unclassified|tertiary|secondary|primary|footway|path|pedestrian|steps|track"
def encode(x): return json.dumps(x,separators=(",",":"),sort_keys=True).encode()
def digest(b): return hashlib.sha256(b).hexdigest()
def put(p,x):
    b=encode(x); p.write_bytes(b); return {"file":p.name,"bytes":len(b),"sha256":digest(b)}
def acquire():
    w,s,e,n=BBOX
    q=f'[out:json][timeout:180];way["highway"~"^({TYPES})$"]({s},{w},{n},{e})->.roads;rel(bw.roads)["type"~"^restriction"]->.restr;(.roads;.restr;>;);out body;'
    req=urllib.request.Request("https://overpass-api.de/api/interpreter",data=urllib.parse.urlencode({"data":q}).encode(),headers={"User-Agent":"Ventus-GridAtlas-Lite/1.0 (+https://github.com/Ventusltd/testcode)"})
    with urllib.request.urlopen(req,timeout=210) as res: raw=res.read(96*1024*1024+1)
    if len(raw)>96*1024*1024: raise ValueError("source exceeds limit")
    d=json.loads(raw)
    if d.get("remark") or not d.get("elements"): raise ValueError("incomplete OSM response")
    return d,raw
def compile_tiles(d,out,bbox=BBOX,source_hash=None):
    out.mkdir(parents=True,exist_ok=True); w,s,e,n=bbox
    def cell(p): return (max(0,min(4,int((p["lon"]-w)/(e-w)*5))),max(0,min(4,int((p["lat"]-s)/(n-s)*5))))
    if "elements" in d:
        groups={k:[dict(x,id=str(x["id"])) for x in d["elements"] if x["type"]==kind] for k,kind in [("nodes","node"),("ways","way"),("relations","relation")]}
    else: groups=d
    nodes={str(x["id"]):{"id":str(x["id"]),"lon":x["lon"],"lat":x["lat"],"tags":{k:v for k,v in x.get("tags",{}).items() if k=="barrier" or k.startswith(("foot","access"))}} for x in groups["nodes"]}
    # Quarantine ways named by pedestrian restrictions instead of silently dropping a rule.
    blocked=set()
    for r in groups["relations"]:
        t=r.get("tags",{})
        if t.get("type")=="restriction:foot" or any(k.startswith("restriction:foot") for k in t):
            blocked.update(str(m["ref"]) for m in r.get("members",[]) if m.get("type")=="way")
    tiles={(i,j):{"nodes":{},"ways":{}} for i in range(5) for j in range(5)}
    for way in groups["ways"]:
        wid=str(way["id"]); t=way.get("tags",{}); ids=[str(i) for i in way["nodes"]]
        if wid in blocked or t.get("highway") not in TYPES.split("|") or len(ids)<2: continue
        if not all(i in nodes for i in ids): raise ValueError("missing source node "+wid)
        # Keep full source way and all referenced nodes, in every cell its segments span.
        cells=set()
        for a,b in zip(ids,ids[1:]):
            p,q=nodes[a],nodes[b]
            if max(p["lon"],q["lon"])<w or min(p["lon"],q["lon"])>e or max(p["lat"],q["lat"])<s or min(p["lat"],q["lat"])>n: continue
            x,y=cell(p);u,v=cell(q)
            cells.update((i,j) for i in range(min(x,u),max(x,u)+1) for j in range(min(y,v),max(y,v)+1))
        clean={"id":wid,"nodes":ids,"tags":{k:v for k,v in t.items() if k in ("highway","area","construction","bridge","tunnel","junction") or k.startswith(("foot","access","oneway"))}}
        for ij in cells:
            tile=tiles[ij];tile["ways"][wid]=clean
            for id in ids: tile["nodes"][id]=nodes[id]
    entries=[]
    for (i,j),v in sorted(tiles.items()):
        data={k:[x for _,x in sorted(v[k].items())] for k in ("nodes","ways")};data["relations"]=[]
        a=put(out/f"tile-{i}-{j}.json",data)
        if a["bytes"]>8*1024*1024: raise ValueError("tile exceeds byte cap")
        entries.append(dict(a,i=i,j=j,nodes=len(data["nodes"]),ways=len(data["ways"])))
    if not any(a["ways"] for a in entries): raise ValueError("empty coverage")
    manifest={"bbox":bbox,"grid":5,"tiles":entries,"source_sha256":source_hash or digest(encode(d)),"attribution":"OpenStreetMap contributors · ODbL 1.0","quarantined_way_count":len(blocked),"source":"fixed public OSM extract","acquired_utc":datetime.datetime.now(datetime.timezone.utc).isoformat()}
    put(out/"manifest.json",manifest);return manifest
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("out",type=pathlib.Path);p.add_argument("--input",type=pathlib.Path);p.add_argument("--bbox",nargs=4,type=float,default=BBOX);a=p.parse_args()
    if a.input: raw=a.input.read_bytes();d=json.loads(raw)
    else:
        if tuple(a.bbox)!=BBOX: raise ValueError("live acquisition uses fixed public London bounds")
        d,raw=acquire()
    print(json.dumps(compile_tiles(d,a.out,tuple(a.bbox),digest(raw)),indent=2))
