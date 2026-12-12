#!/usr/bin/env python3
"""Build the additive TestCode Controls dock from the tested mini-instrument variant."""
import json
import shutil
from hashlib import sha256
from pathlib import Path
import sys

root=Path(sys.argv[1]).resolve()
atlas=root/'atlas'
old=atlas/'v/satnav-mini-instruments-04i'
out=atlas/'v/satnav-bottom-controls-05c'
tools=root/'tools/satnav/regional'
module=tools/'cc001-speedometer-controls-testcode05c.mjs'
dock=tools/'cc001-controls-dock-testcode05c.mjs'
def digest(p):return sha256(p.read_bytes()).hexdigest()
def once(s,b,a):
    if s.count(b)!=1:raise ValueError(f"Expected one source anchor: {b}")
    return s.replace(b,a)
prior=digest(old/'current.json')
live=digest(atlas/'current.json')
assert prior=='acc6e77b2baa9b434955a78b83ed13c45e962c28a9a517c832e7769aa8e52d6c'
for p in (out,module,dock):
    if p.exists():raise ValueError(f"Would overwrite {p.name}")
m=json.loads((old/'current.json').read_text())
slot,=[x for x in m['cartridges'] if x['id']=='satnav-waypoint-map']
assert digest(old/'camera.js')==slot['sha256']
camera=once((old/'camera.js').read_text(),'cc001-speedometer-instruments-testcode04i.mjs',module.name)
s=(tools/'cc001-speedometer-instruments-testcode04i.mjs').read_text()
s=once(s,"import {createMotion} from './cc001-motion.mjs';",f"import {{createMotion}} from './cc001-motion.mjs';\nimport {{mountControlsDock}} from './{dock.name}';")
s=once(s,"mountInstrumentPresentation(card,$('orient17a-direction'),unitPicker,face);",
       "mountInstrumentPresentation(card,$('orient17a-direction'),unitPicker,face);\n  mountControlsDock();")
shutil.copytree(old,out)
(out/'camera.js').write_text(camera)
module.write_text(s)
dock.write_text(Path(__file__).with_name('controls-dock.mjs').read_text())
slot.update(sha256=digest(out/'camera.js'),bytes=(out/'camera.js').stat().st_size)
m['generation']='testcode-05c'
m['composition_id']=m['composition_version']=out.name
m['live_route']='/gridatlas/atlas/v/'+out.name+'/'
(out/'current.json').write_text(json.dumps(m,indent=1)+'\n')
for c in m['cartridges']:assert digest((out/c['path']).resolve())==c['sha256']
assert digest(old/'current.json')==prior and digest(atlas/'current.json')==live
print(json.dumps({'variant':out.name,'predecessor':prior,'composition':digest(out/'current.json'),
                  'controls':digest(dock),'speedometer':digest(module),'productionPointer':live}))
