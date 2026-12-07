"""Compose the actual pinned V9.216 mirror, changing only one cartridge and its private dependencies."""
import hashlib,json,pathlib,shutil,sys
src,out,swarm=map(pathlib.Path,sys.argv[1:4]);here=pathlib.Path(__file__).parent
def replace_once(s,a,b):
    if s.count(a)!=1: raise ValueError("unexpected source seam: "+a)
    return s.replace(a,b)
for name in ("atlas","tools","data","ui","bootstrap","compiler","contracts","releases"):
    if (src/name).exists(): shutil.copytree(src/name,out/name,dirs_exist_ok=True)
walk=out/"atlas/modules/202612040110-orient17b-walk.js"
s=walk.read_text()
s=replace_once(s,"{createSnapshotProvider, snapshot}","{createLiteProvider}")
s=replace_once(s,"tools/satnav/regional/vedic-snapshot-provider.mjs","tools/satnav/regional/divergent-lite-provider.mjs")
s=replace_once(s,"tools/satnav/line/orient16-recovery-safe.mjs","tools/satnav/line/divergent-lite-recovery.mjs")
s=replace_once(s,"const pilot = new URLSearchParams(location.search).get('routing-pilot') === 'oxford';","const pilot = true;")
s=replace_once(s,"createSnapshotProvider({maths:api.maths})","createLiteProvider({maths:api.maths})")
s=replace_once(s,"!(routed() && provider)","!(mode.value === 'walking' && provider)")
s=replace_once(s,"+' · Oxford pilot · '+snapshot.attribution","+' · London local roads · OpenStreetMap contributors · ODbL 1.0'")
s=replace_once(s,"distance(snapshot.instruction.remainingM)+' remaining · snapshot only","(snapshot.instruction.nextInstruction ?? 'Follow route')+' · '+distance(snapshot.instruction.remainingM)+' remaining · snapshot only")
# Existing UI and map retained; no second watch, panel, route layer or controller instance.
new=walk.with_name("divergent-lite-walk.js");new.write_text(s)
regional=out/"tools/satnav/regional";line=out/"tools/satnav/line"
shutil.copy2(here/"provider.mjs",regional/"divergent-lite-provider.mjs")
shutil.copy2(swarm/"sandbox/satnav-composed-public-walk/vendor/tools/satnav/regional/junction-instructions.mjs",regional/"junction-instructions.mjs")
r=(line/"orient16-recovery-safe.mjs").read_text()
r=replace_once(r,"route={geometry,locate,graphRevision:result.graphRevision};","route={geometry,locate,graphRevision:result.graphRevision,maneuvers:result.maneuvers??[]};")
r=replace_once(r,"output={kind:'route',remainingM:p.remainingM,segmentIndex:p.segmentIndex,","const nextTurn=route.maneuvers.find(m=>m.index>p.segmentIndex || p.progressM<=m.distanceFromStartMm/1000+Math.max(5,f.accuracyM));\n  output={kind:'route',nextInstruction:nextTurn?.instruction??'Follow route',remainingM:p.remainingM,segmentIndex:p.segmentIndex,")
(line/"divergent-lite-recovery.mjs").write_text(r)
# The original dated generation stays intact; modify only the mirrored composition.
v=out/"atlas/v/202612040127";m=json.loads((v/"current.json").read_text());c=next(x for x in m["cartridges"] if x["id"]=="satnav-start-walk")
# Verify the inherited original bytes against its signed-in-manifest hash.
assert hashlib.sha256(walk.read_bytes()).hexdigest()==c["sha256"]
c.update(path="../../modules/divergent-lite-walk.js",sha256=hashlib.sha256(new.read_bytes()).hexdigest(),bytes=new.stat().st_size,source="Divergent Lite London road plugin")
m["generation"]="divergent-lite-20261207";m["candidate_status"]="experimental isolated mirror; not production";(v/"current.json").write_text(json.dumps(m,indent=2)+"\n")
(out/"index.html").write_text('<meta http-equiv="refresh" content="0;url=atlas/v/202612040127/">')
print("Mirror generated",v)
