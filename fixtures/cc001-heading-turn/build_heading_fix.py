#!/usr/bin/env python3
"""Build a TestCode successor that stabilises the magnetic rose without relaxing route arrows."""
from pathlib import Path
import hashlib
import json
import shutil
import sys
root=Path(sys.argv[1]).resolve()
atlas=root/'atlas'
src=atlas/'v/satnav-bottom-controls-05c'
out=atlas/'v/satnav-smooth-heading-06h'
helper=root/'tools/satnav/orientation/heading-display-testcode06h.mjs'
def sha(f):return hashlib.sha256(f.read_bytes()).hexdigest()
def once(s,old,new):
    if s.count(old)!=1:raise ValueError('Unexpected anchor: '+old)
    return s.replace(old,new)
parent=sha(src/'current.json')
assert parent=='b8b469311549e4bd7a2544374b813ed0d92178ba5159cf27de90e6051a929460'
live=sha(atlas/'current.json')
m=json.loads((src/'current.json').read_text())
slot,=[c for c in m['cartridges'] if c['id']=='satnav-field-compass']
source=(src/slot['path']).resolve()
assert sha(source)==slot['sha256']
s=source.read_text()
s=once(s," let mounted=false;",''' const {createHeadingDisplay}=await import(new URL('tools/satnav/orientation/heading-display-testcode06h.mjs',root));
 let mounted=false;''')
s=once(s,"label=card.querySelector('strong')","label=card.querySelector('#orient17a-label')")
s=once(s,"const filter=createHeadingFilter(),reference=createReference(),eventClock=createEventClock();",
       "const filter=createHeadingFilter(),reference=createReference(),eventClock=createEventClock(),display=createHeadingDisplay();")
s=once(s,"   const hasHeading=Number.isFinite(trueHeading?.degrees)&&trueHeading.accuracyDeg<=25;\n   rose.toggleAttribute('hidden',!hasHeading);\n   if(hasHeading)rose.setAttribute('transform','rotate('+(-trueHeading.degrees)+' 60 60)');else rose.removeAttribute('transform');",
'''   // Render the measured magnetic rose independently of the stricter true turn arrow.
   const shown=display.read(now,screenAngle());
   const hasHeading=Number.isFinite(shown);
   rose.toggleAttribute('hidden',!hasHeading);
   if(hasHeading)rose.setAttribute('transform','rotate('+(-shown)+' 60 60)');else rose.removeAttribute('transform');''')
s=once(s,"function invalidate(){resetHeading();","function invalidate(){display.reset();resetHeading();")
s=once(s,"handler=null;resetHeading();state=status;","handler=null;display.reset();resetHeading();state=status;")
s=once(s,"     if(empty){render();return;}","     if(empty||event.webkitCompassHeading==null&&event.webkitCompassAccuracy==null){render();return;}")
s=once(s,"     const obs=eligibleObservation(event,frame,t);","     const obs=eligibleObservation(event,frame,t);\n     display.push(obs);")
if out.exists() or helper.exists():raise ValueError('Candidate already exists')
shutil.copytree(src,out)
(out/'compass.js').write_text(s)
helper.write_text(Path(__file__).with_name('heading-display.mjs').read_text())
slot.update(path='./compass.js',bytes=(out/'compass.js').stat().st_size,sha256=sha(out/'compass.js'))
m['generation']='testcode-06h'
m['composition_id']=m['composition_version']=out.name
m['live_route']='/gridatlas/atlas/v/'+out.name+'/'
(out/'current.json').write_text(json.dumps(m,indent=1)+'\n')
for row in m['cartridges']:assert sha((out/row['path']).resolve())==row['sha256']
assert sha(src/'current.json')==parent and sha(atlas/'current.json')==live
print(json.dumps({'variant':out.name,'from':parent,'composition':sha(out/'current.json'),'display':sha(helper),'compass':slot['sha256'],'unchangedProduction':live}))
