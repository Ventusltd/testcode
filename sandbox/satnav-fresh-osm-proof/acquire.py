# Recovered from Ventusltd/gridatlas@1bccceba6ea9f17c746bcaea863063b79352fd9f/tools/vedic/osm-pilot.py.
# One fixed, previously reviewed public Oxford area; no GPS inputs.
"""Bounded one-shot OSM source acquisition. Do not run from movement or a browser."""
import hashlib, json, pathlib, sys, urllib.request, xml.etree.ElementTree as ET
from datetime import datetime, timezone
OUT = pathlib.Path(sys.argv[1])
OUT.mkdir(parents=True, exist_ok=False)
URL = "https://api.openstreetmap.org/api/0.6/map?bbox=-1.2600,51.7510,-1.2580,51.7530"
LIMIT = 2 * 1024 * 1024
receipt = {"url": URL, "attribution": "© OpenStreetMap contributors", "licence": "ODbL-1.0", "licence_url": "https://www.openstreetmap.org/copyright", "attempted_utc": datetime.now(timezone.utc).isoformat(), "limit_bytes": LIMIT, "status": "unavailable"}
try:
    request = urllib.request.Request(URL, headers={"User-Agent":"Ventus-GridAtlas-RegionalPilot/1.0 (+https://github.com/Ventusltd/gridatlas)", "Accept-Encoding":"identity"})
    with urllib.request.urlopen(request, timeout=25) as response:
        if response.geturl() != URL:
            raise ValueError("unexpected redirect")
        raw = response.read(LIMIT + 1)
    if len(raw) > LIMIT:
        raise ValueError("source exceeds byte cap")
    if b"<!DOCTYPE" in raw.upper() or b"<!ENTITY" in raw.upper():
        raise ValueError("unsafe XML")
    root = ET.fromstring(raw)
    if root.tag != "osm" or root.get("version") != "0.6":
        raise ValueError("unexpected OSM document")
    def attrs(e):
        return {"id":e.attrib["id"], "version":e.get("version"), "timestamp":e.get("timestamp"), "tags":{t.attrib["k"]:t.attrib["v"] for t in e.findall("tag")}}
    data = {"nodes":[], "ways":[], "relations":[]}
    for e in root:
        if e.tag == "node":
            data["nodes"].append({**attrs(e),"lat":float(e.attrib["lat"]),"lon":float(e.attrib["lon"])})
        elif e.tag == "way":
            data["ways"].append({**attrs(e),"nodes":[n.attrib["ref"] for n in e.findall("nd")]})
        elif e.tag == "relation":
            data["relations"].append({**attrs(e),"members":[{k:m.attrib[k] for k in ("type","ref","role")} for m in e.findall("member")]})
    if not data["nodes"] or not data["ways"]:
        raise ValueError("empty source graph")
    encoded = json.dumps(data, sort_keys=True, separators=(",",":"), ensure_ascii=False).encode()
    (OUT/"source.osm").write_bytes(raw)
    (OUT/"topology.json").write_bytes(encoded)
    receipt.update(source_revision="sha256:"+hashlib.sha256(raw).hexdigest(), upstream_revision_timestamp=(root.find("meta").get("osm_base") if root.find("meta") is not None else None), topology_bytes=len(encoded), status="acquired", acquired_utc=datetime.now(timezone.utc).isoformat(), source_bytes=len(raw), source_sha256=hashlib.sha256(raw).hexdigest(), topology_sha256=hashlib.sha256(encoded).hexdigest(), counts={k:len(v) for k,v in data.items()})
except Exception as e:
    receipt["error"] = f"{type(e).__name__}: {e}"
finally:
    (OUT/"receipt.json").write_text(json.dumps(receipt,indent=2)+"\n")
    print(json.dumps(receipt))
# Network failures are explicit evidence, not a successful live-source gate.
sys.exit(0 if receipt["status"]=="acquired" else 2)
