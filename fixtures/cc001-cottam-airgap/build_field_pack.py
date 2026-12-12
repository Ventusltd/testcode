#!/usr/bin/env python3
"""Assemble an isolated, dependency-free GridAtlas saved field pack."""
import hashlib
import json
from pathlib import Path
import sys

src = Path(__file__).parent
root = Path(sys.argv[1])
out = Path(sys.argv[2])
receipt = json.loads((src.parent / 'cc001-cottam/cottam-nearby-engine-receipt.json').read_text())
assert receipt["repdRef"]=="10914" and receipt["result"]["distanceMm"]==93103
route=receipt["result"]["geometry"]["coordinates"]
assert route==[[-0.6854601,53.347353],[-0.6853299,53.3471871],[-0.6842741,53.347362]]
motion=(root / 'tools/satnav/regional/cc001-motion.mjs').read_text()
motion=motion.replace('export function ','function ')
html=(src / 'field-pack.html').read_text().replace('__ROUTE__',json.dumps(route,separators=(',',':'))).replace('__MOTION__',motion)
digest=hashlib.sha256(html.encode()).hexdigest()
out.mkdir(parents=True,exist_ok=False)
(out / 'index.html').write_text(html)
(out / 'sw.js').write_text((src / 'pack-sw.js').read_text().replace('__VERSION__',json.dumps(digest)))
print(json.dumps({"htmlSha256":digest,"htmlBytes":len(html.encode()),"scope":"Cached schematic and local notes; no imagery, server sync or site access"}))
