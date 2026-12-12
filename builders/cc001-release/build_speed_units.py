#!/usr/bin/env python3
"""Build the 03-units test variant without touching the route or GPS watcher."""
import hashlib
import json
from pathlib import Path
import shutil
import sys

root = Path(sys.argv[1]).resolve()
atlas = root / "atlas"
previous = atlas / "v/satnav-testcode-walking-turns-03"
target = atlas / "v/satnav-testcode-speed-units-03u"
module = root / "tools/satnav/regional/cc001-speedometer-units-testcode03u.mjs"
def digest(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()
def once(text, old, new):
    if text.count(old) != 1:
        raise ValueError(f"Non-unique source anchor: {old}")
    return text.replace(old, new)
if target.exists() or module.exists():
    raise ValueError("Will not overwrite a candidate")
base = "3bd8c48e583d97cacc6df5f2fd8d0e51c4a69d2b7821d6f58e850fdabcd79135"
assert digest(previous/"current.json")==base
live=digest(atlas/"current.json")
m=json.loads((previous/"current.json").read_text())
cartridge, = [c for c in m["cartridges"] if c["id"]=="satnav-waypoint-map"]
assert digest(previous/"camera.js")==cartridge["sha256"]
camera=once((previous/"camera.js").read_text(),"cc001-speedometer.mjs",module.name)
s=(module.parent/"cc001-speedometer.mjs").read_text()
s=once(s,"{createMotion,speedText}","{createMotion}")
s=once(s,"let unit='km/h';\ntry{if(localStorage.getItem(preference)==='mph')unit='mph';}catch{}", """const units=['km/h','mph','m/s'];
const factors={'km/h':3.6,mph:3600/1609.344,'m/s':1};
let unit='km/h';
try{const stored=localStorage.getItem(preference);if(units.includes(stored))unit=stored;}catch{}
const nextUnit=()=>units[(units.indexOf(unit)+1)%units.length];""")
s=once(s,'</button><small id="speed-status"></small>','</button><small id="speed-status"></small><small id="speed-unit-hint">Tap dial to change units</small>')
s=once(s,"    #speed-card[data-sim=true] small","    #speed-unit-hint{display:block;color:#b9d8de;font-size:9px;margin-top:4px}\n    #speed-card[data-sim=true] small")
start=s.index("    const value=speedText(speed,unit);")
end=s.index("    $('speed-value').textContent",start)
s=s[:start]+"""    const displayed=speed===null?null:speed*factors[unit];
    const value=displayed===null?'—':displayed.toFixed(Math.round(displayed*10)<100?1:0);
    // The scale changes units, not physical range or needle angle.
    const maxMps=!drone&&mode.value!=='driving'
      ? ((speed??0)<=20/3.6?20:(speed??0)<=40/3.6?40:80)/3.6
      : 400/3.6;
    const max=maxMps*factors[unit];
    $('speed-max').textContent=Math.abs(max-Math.round(max))<1e-8?String(Math.round(max)):max.toFixed(1);
"""+s[end:]
s=once(s,"250*Math.min(1,displayed/max)","250*Math.min(1,(speed??0)/maxMps)")
s=once(s,"travel==='driving'?'Driving':'Walking'","mode.value==='driving'?'Driving':mode.value==='walking'?'On foot':'GPS speed'")
s=once(s,"(unit==='mph'?'km/h':'mph')","nextUnit()")
s=once(s,"unit=unit==='mph'?'km/h':'mph';","unit=nextUnit();")
shutil.copytree(previous,target)
(target/"testcode-build.json").unlink()
(target/"camera.js").write_text(camera)
module.write_text(s)
cartridge.update(sha256=digest(target/"camera.js"),bytes=(target/"camera.js").stat().st_size)
m["composition_id"]=m["composition_version"]=target.name
m["live_route"]="/gridatlas/atlas/v/"+target.name+"/"
(target/"current.json").write_text(json.dumps(m,indent=1)+"\n")
for c in m["cartridges"]:
    assert digest((target/c["path"]).resolve())==c["sha256"]
assert digest(previous/"current.json")==base and digest(atlas/"current.json")==live
r={"candidate":target.name,"predecessor":base,"composition":digest(target/"current.json"),
   "speedometer":digest(module),"camera":cartridge["sha256"],"productionManifest":live}
(target/"testcode-build.json").write_text(json.dumps(r,indent=2)+"\n")
print(json.dumps(r))
