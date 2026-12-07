"""Assemble one bounded Oxford static candidate; no deployment or test-pass claim."""
import hashlib,json,os,pathlib,shutil,sys
root=pathlib.Path(__file__).resolve().parents[2]
out=pathlib.Path(sys.argv[1]).resolve()
source=pathlib.Path(sys.argv[2]).resolve()
lib=pathlib.Path(sys.argv[3]).resolve()
sha=os.environ["GITHUB_SHA"]
expected="50372236298639e6f1d35c9059c755716614b5ddcfa4bd177837514e689ed7d6"
raw=source.read_bytes()
assert len(raw)==371462 and hashlib.sha256(raw).hexdigest()==expected
assert len(sha)==40 and all(c in "0123456789abcdef" for c in sha)
out.mkdir(parents=True,exist_ok=False)
for name in ("satnav-wave20-a18","satnav-wave20-a17","satnav-wave20-a08","satnav-composed-public-walk"):
    src=root/"sandbox"/name
    for p in src.rglob("*"):
        if p.is_file() and (p.suffix in (".mjs",".css") and not p.name.endswith(".test.mjs")):
            dest=out/name/p.relative_to(src)
            dest.parent.mkdir(parents=True,exist_ok=True)
            shutil.copyfile(p,dest)
app=out/"satnav-cc001-app"
app.mkdir()
for name in ("index.html","main.mjs","app.css","route-camera.mjs"):
    shutil.copyfile(root/"sandbox"/"satnav-cc001-app"/name,app/name)
for name in ("maplibre-gl.js","maplibre-gl.css"):
    shutil.copyfile(lib/name,app/name)
(app/"topology.json").write_bytes(raw)
(app/"build.json").write_text(json.dumps({"sourceCommit":sha,"datasetSHA256":expected,"coverage":"Oxford bounded pilot","verifiedJunctionRuntime":True,"approvedImageryConfig":None},sort_keys=True)+"\n")
(out/"SHA256SUMS").write_text("".join(hashlib.sha256(p.read_bytes()).hexdigest()+"  "+p.relative_to(out).as_posix()+"\n" for p in sorted(out.rglob("*")) if p.is_file()))
