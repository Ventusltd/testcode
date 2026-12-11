#!/usr/bin/env python3
"""Build candidate 02: native walking provider with the existing speedometer."""
import argparse, hashlib, json, shutil, subprocess
from pathlib import Path
BASE="ccd2f41a1a3be4c6e98ae9b36de9e905f7778bdf"
SPEED_TREE="4890a3b59ea106a2ad7151866d416438f139adcd"
def digest(p):
    return hashlib.sha256(p.read_bytes().replace(b"\r\n",b"\n")).hexdigest()
def source(root):
    def git(*args):return subprocess.check_output(("git",*args),cwd=root,text=True).strip()
    if git("rev-parse","HEAD")!=BASE or git("write-tree")!=SPEED_TREE or git("diff","--name-only"):
        raise SystemExit("must build from the exact staged CVAA/TestCode speedometer tree")
def resolve(atlas, directory, name):
    p=(directory/name).resolve()
    if atlas not in p.parents or not p.is_file():raise SystemExit(f"missing or escaped cartridge: {name}")
    return p
def build(root):
    root=root.resolve()
    source(root); atlas=(root/"atlas").resolve()
    live=atlas/"current.json"; live_before=digest(live)
    v=atlas/"v"; speed=v/"satnav-rn126"; walk=v/"cc001-national-satnav-preview"
    target=v/"satnav-testcode-walk-dial-02"
    if target.exists():raise SystemExit("refusing to overwrite an existing candidate")
    if not (speed/"current.json").is_file():
        subprocess.run(["node","tools/satnav/regional/cc001-speed-preview.mjs"],cwd=root,check=True)
    speed_before={p.name:digest(p) for p in speed.iterdir() if p.is_file()}
    subprocess.run(["node","tools/satnav/regional/cc001-native-preview.mjs"],cwd=root,check=True)
    main=json.loads((speed/"current.json").read_bytes())
    walking=json.loads((walk/"current.json").read_bytes())
    slot=[x for x in main["cartridges"] if x["id"]=="satnav-start-walk"]
    reference=[x for x in walking["cartridges"] if x["id"]=="satnav-start-walk"]
    if len(slot)!=1 or len(reference)!=1:raise SystemExit("native walker not uniquely owned")
    old,new=slot[0],reference[0]
    for field in ("id","slot","after"):
        if old.get(field)!=new.get(field):raise SystemExit("walking cartridge moved slots")
    candidate=resolve(atlas,walk,new["path"])
    if digest(candidate)!=new["sha256"]:raise SystemExit("walking cartridge hash mismatch")
    targets={x["id"]:x["sha256"] for x in main["cartridges"]}
    shutil.copytree(speed,target)
    newpath="./cc001-walk.js"
    shutil.copyfile(candidate,target/"cc001-walk.js")
    old.update(path=newpath,sha256=new["sha256"],bytes=new["bytes"])
    main["composition_id"]=main["composition_version"]=target.name
    main["live_route"]="/gridatlas/atlas/v/"+target.name+"/"
    main.pop("composition_manifest",None)
    (target/"current.json").write_text(json.dumps(main,indent=1)+"\n")
    for slot in main["cartridges"]:
        if digest(resolve(atlas,target,slot["path"]))!=slot["sha256"]:raise SystemExit("candidate cartridge bytes changed")
        if slot["id"]!="satnav-start-walk" and slot["sha256"]!=targets[slot["id"]]:raise SystemExit("unrelated cartridge changed")
    if digest(live)!=live_before or speed_before!={p.name:digest(p) for p in speed.iterdir() if p.is_file()}:
        raise SystemExit("preservation failure")
    receipt={"status":"built-only","candidate":target.name,"base":BASE,"speedometerTree":SPEED_TREE,
             "sourceCartridges":len(targets),"preservedProductionManifest":live_before,
             "entry":"atlas/v/"+target.name+"/?routing-pilot=cc001",
             "walkingCartridgeSha256":new["sha256"],"predecessorCompositionSha256":speed_before["current.json"],
             "newCompositionSha256":digest(target/"current.json"),"note":"No hosting, browser or live reroute claim"}
    (target/"testcode-build.json").write_text(json.dumps(receipt,indent=2)+"\n")
    print(json.dumps(receipt))
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("gridatlas",type=Path);build(p.parse_args().gridatlas)
