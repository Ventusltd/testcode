#!/usr/bin/env python3
"""Build an isolated compact-instrument successor, never change the served preview."""
from pathlib import Path
from hashlib import sha256
import json
import shutil
import sys

root=Path(sys.argv[1]).resolve()
tools=root/'tools/satnav/regional'
atlas=root/'atlas'
origin=atlas/'v/202612120039'
out=atlas/'v/satnav-mini-instruments-04i'
helper=tools/'cc001-instrument-presentation-testcode04i.mjs'
module=tools/'cc001-speedometer-instruments-testcode04i.mjs'
def digest(p):return sha256(p.read_bytes()).hexdigest()
def once(s,old,new):
    if s.count(old)!=1:raise ValueError('Unexpected original anchor '+old)
    return s.replace(old,new)
before=digest(origin/'current.json')
assert before=='faa653d96dc1310a28c5ccadad54cc83f07b32645a4b2b6f6c91b1bc8ebc68ad'
live=digest(atlas/'current.json')
m=json.loads((origin/'current.json').read_text())
slot,=[x for x in m['cartridges'] if x['id']=='satnav-waypoint-map']
cam=(origin/slot['path']).resolve()
assert digest(cam)==slot['sha256']
camera=once(cam.read_text(),'cc001-speedometer-units-testcode03u.mjs',module.name)
s=(tools/'cc001-speedometer-units-testcode03u.mjs').read_text()
s=once(s,"import {createMotion} from './cc001-motion.mjs';", "import {createMotion} from './cc001-motion.mjs';\nimport {mountInstrumentPresentation} from './"+helper.name+"';")
s=once(s,"let unit='km/h';\ntry{const stored=localStorage.getItem(preference);if(units.includes(stored))unit=stored;}catch{}",
       "let unit='km/h',preferred=null;\ntry{const stored=localStorage.getItem(preference);if(units.includes(stored))preferred=stored;}catch{}")
s=once(s,"    const displayed=speed===null?null:speed*factors[unit];",
       "    unit=preferred??(drone?'km/h':mode.value==='walking'?'m/s':mode.value==='driving'?'mph':'km/h');\n    const displayed=speed===null?null:speed*factors[unit];")
s=once(s,"<small id=\"speed-unit-hint\">Tap dial to change units</small>",
       '<button type="button" id="speed-unit-picker" class="instrument-unit" aria-label="Change speed units">Units</button>')
s=once(s,"'. Switch to '+nextUnit()", "'. Expand speedometer'")
s=once(s,"  face.onclick=()=>{unit=nextUnit();try{localStorage.setItem(preference,unit);}catch{}draw();};",
'''  const unitPicker=$('speed-unit-picker');
  unitPicker.onclick=()=>{preferred=nextUnit();try{localStorage.setItem(preference,preferred);}catch{}draw();};
  mountInstrumentPresentation(card,$('orient17a-direction'),unitPicker,face);''')
for f in [out,helper,module]:
 if f.exists():raise ValueError('Would overwrite a successor')
helper.write_text(Path(__file__).with_name('instrument-presentation.mjs').read_text())
module.write_text(s)
shutil.copytree(origin,out)
(out/'camera.js').write_text(camera)
slot.update(path='./camera.js',sha256=digest(out/'camera.js'),bytes=(out/'camera.js').stat().st_size)
m['composition_id']=m['composition_version']=out.name
m['generation']='testcode-04i'
m.pop('composition_manifest',None)
m['live_route']='/gridatlas/atlas/v/'+out.name+'/'
(out/'current.json').write_text(json.dumps(m,indent=1)+'\n')
for c in m['cartridges']:assert digest((out/c['path']).resolve())==c['sha256']
assert digest(origin/'current.json')==before and digest(atlas/'current.json')==live
print(json.dumps({'variant':out.name,'exactPredecessor':before,'composition':digest(out/'current.json'),
    'speedModule':digest(module),'presentationModule':digest(helper),'productionPointer':live}))
