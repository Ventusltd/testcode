#!/usr/bin/env python3
"""Create the isolated next-turn preview from exact candidate 02; never overwrite."""
from hashlib import sha256
import json
from pathlib import Path
import shutil
import sys

root=Path(sys.argv[1]).resolve()
src=root/'atlas/v/satnav-testcode-walk-dial-02'
dest=root/'atlas/v/satnav-testcode-walking-turns-03'
expected='a0de86e3a0b0fbe85d7c091fa82935482d881c699b867a68b4afb96283ae11a2'
def digest(p): return sha256(p.read_bytes()).hexdigest()
def once(s,b,a):
    if s.count(b)!=1: raise ValueError(f'exact anchor not found once: {b}')
    return s.replace(b,a)
assert digest(src/'current.json')==expected
original=json.loads((src/'current.json').read_text())
live=digest(root/'atlas/current.json')
reg=root/'tools/satnav/regional'
recovery=root/'tools/satnav/line'
before=original['cartridges']
walker=[c for c in before if c['id']=='satnav-start-walk']
assert len(walker)==1 and digest(src/'cc001-walk.js')==walker[0]['sha256']
mods={}
mods[reg/'cc001-junction-instruction-testcode03.mjs']=Path(__file__).with_name('junction-instruction.mjs').read_text()
def variant(folder, filename, old, new):
    f=folder/f'{filename}.mjs'
    mods[folder/f'{filename}-testcode03.mjs']=once(f.read_text(),old,new)
variant(reg,'cc001-satnav',"./cc001-route-provider.mjs","./cc001-route-provider-testcode03.mjs")
variant(reg,'cc001-walking-pilot',"./cc001-satnav.mjs","./cc001-satnav-testcode03.mjs")
variant(reg,'cc001-route-provider',"import {tileCover}", """import {walkingJunctionInstructions} from './cc001-junction-instruction-testcode03.mjs';
import {initialBearingDeg} from '../vendor/9698781539e549deaa6ecaa4a2b34610c1f9fd29/vendor/grid-distance-maths/src/geodesy.mjs';
import {tileCover}""")
f=reg/'cc001-route-provider-testcode03.mjs'
mods[f]=once(mods[f], 'source: ATTRIBUTION, accessVerified:', 'maneuvers: walkingJunctionInstructions(graph, result.edges, {initialBearingDeg}),\n        source: ATTRIBUTION, accessVerified:')
variant(recovery,'orient16-recovery-safe','route={geometry,locate,graphRevision:result.graphRevision};',"""const maneuvers=Array.isArray(result.maneuvers)?result.maneuvers.filter(s=>['left','right'].includes(s.kind)&&
      Number.isSafeInteger(s.offsetMm)&&s.offsetMm>0&&Number.isInteger(s.vertexIndex)&&s.vertexIndex>0&&s.vertexIndex<coords.length-1&&
      point(s.coordinate)&&s.coordinate.every((n,i)=>n===coords[s.vertexIndex][i])):[];
    route={geometry,locate,maneuvers,graphRevision:result.graphRevision};""")
f=recovery/'orient16-recovery-safe-testcode03.mjs'
mods[f]=once(mods[f],"  output={kind:'route',remainingM:", """  const next=mode==='walking'&&route.maneuvers.find(s=>s.offsetMm/1000>p.progressM&&s.offsetMm/1000-p.progressM<=65);
  const junction=next?{kind:next.kind,distanceM:next.offsetMm/1000-p.progressM}:null;
  output={kind:'route',junction,remainingM:""")
w=(src/'cc001-walk.js').read_text()
w=once(w,'tools/satnav/regional/cc001-walking-pilot.mjs','tools/satnav/regional/cc001-walking-pilot-testcode03.mjs')
w=once(w,'tools/satnav/line/orient16-recovery-safe.mjs','tools/satnav/line/orient16-recovery-safe-testcode03.mjs')
w=once(w,'background:#081820;color:#e4f7f7;font:inherit}', 'background-color:#081820;color:#e4f7f7;font:inherit;color-scheme:dark;appearance:none;-webkit-appearance:none;padding-right:20px;background-image:url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2710%27 height=%276%27%3E%3Cpath fill=%27%23e4f7f7%27 d=%27M0 0h10L5 6z%27/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:right 6px center}')
w=once(w, "          return label+' · '+distance(snapshot.instruction.remainingM)+' remaining · snapshot only · check access · no live traffic';",
"""          return (national&&snapshot.instruction.junction
            ? 'Turn '+snapshot.instruction.junction.kind+' in '+Math.max(1,Math.round(snapshot.instruction.junction.distanceM))+' m · '
            : '')+label+' · '+distance(snapshot.instruction.remainingM)+' remaining · snapshot only · check access · no live traffic';""")
if any(p.exists() for p in [dest,*mods]):raise ValueError('Candidate 03 output already exists')
for f,s in mods.items():f.write_text(s)
shutil.copytree(src,dest)
(dest/'testcode-build.json').unlink()
(dest/'cc001-walk.js').write_text(w)
walker[0].update(sha256=digest(dest/'cc001-walk.js'),bytes=(dest/'cc001-walk.js').stat().st_size)
original['composition_id']=original['composition_version']=dest.name
original['live_route']='/gridatlas/atlas/v/'+dest.name+'/'
(dest/'current.json').write_text(json.dumps(original,indent=1)+'\n')
assert digest(src/'current.json')==expected and digest(root/'atlas/current.json')==live
for c in before: assert digest((dest/c['path']).resolve())==c['sha256']
proof={'candidate':dest.name,'status':'built-only','predecessor':expected,'composition':digest(dest/'current.json'),
       'cartridge':digest(dest/'cc001-walk.js'),'moduleShas':{f.relative_to(root).as_posix():digest(f) for f in mods},'productionManifest':live}
(dest/'testcode-build.json').write_text(json.dumps(proof,indent=2)+'\n')
print(json.dumps(proof))
