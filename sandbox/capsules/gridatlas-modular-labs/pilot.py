"""Offline isolated native-dock pilot. Synthetic DOM, exact production cartridge."""
import argparse
import hashlib
import json
import posixpath
import subprocess
import time
from pathlib import Path

LOCK = json.loads(Path(__file__).with_name("source-lock.json").read_text())
VIEWS = [(320,568),(393,852),(852,393),(1440,900),(2560,1440)]
FIXTURE = """<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
<body><button id="satnav-toggle" aria-expanded="false">SatNav</button>
<div id="gridatlas-mobile-tray"><button>Home</button><button aria-pressed="false">Grid</button>
<button aria-pressed="false">Subs</button><button>Scope</button><button>Clear</button></div>
<button id="gridatlas-dash-toggle" aria-pressed="false">Layers</button></body>"""
SELECTORS = ["#satnav-toggle","#gridatlas-mobile-tray>button:nth-child(2)",
             "#gridatlas-mobile-tray>button:nth-child(3)","#gridatlas-dash-toggle"]

def source_bytes(repo, path):
    return subprocess.check_output(["git","-C",str(repo),"show",LOCK["commit"]+":"+path])

def verify_bytes(data):
    if len(data) != LOCK["bytes"] or hashlib.sha256(data).hexdigest() != LOCK["sha256"]:
        raise ValueError("Pinned cartridge byte count or SHA-256 mismatch")

def load(repo):
    manifest = json.loads(source_bytes(repo,LOCK["manifest"]))
    assert manifest["generation"] == LOCK["generation"]
    matches = [c for c in manifest["cartridges"] if c["id"] == LOCK["id"]]
    assert len(matches) == 1 and manifest["cartridge_order"].count(LOCK["id"]) == 1
    c = matches[0]
    assert posixpath.normpath(posixpath.join(posixpath.dirname(LOCK["manifest"]),c["path"])) == LOCK["path"]
    assert c["sha256"] == LOCK["sha256"] and c["bytes"] == LOCK["bytes"]
    data = source_bytes(repo,LOCK["path"])
    verify_bytes(data)
    try:
        verify_bytes(bytes([data[0]^1])+data[1:])
    except ValueError:
        print(json.dumps({"negative_control":"corrupted source rejected","result":"PASS"}),flush=True)
    else:
        raise AssertionError("Corrupted source was accepted")
    return data.decode("utf-8")

def scenario(browser, engine, width, height, source):
    started=time.monotonic()
    with browser.new_context(viewport={"width":width,"height":height},has_touch=width<900) as ctx:
        ctx.route("**/*",lambda route:route.abort())
        page=ctx.new_page()
        errors=[]
        page.on("pageerror",lambda exc:errors.append(str(exc)))
        page.set_content(FIXTURE)
        page.evaluate("""selectors => {
          window.originals=selectors.map(s=>document.querySelector(s));
          window.clicks=[0,0,0,0];
          originals.forEach((b,i)=>b.addEventListener('click',()=>{
            clicks[i]++;
            const a=i===0?'aria-expanded':'aria-pressed';
            b.setAttribute(a,String(b.getAttribute(a)!=='true'));
          }));
        }""",SELECTORS)
        page.add_script_tag(content=source)
        page.wait_for_selector("#g203-native-dock")
        assert page.locator("#g203-native-dock").count()==1
        assert page.evaluate("ss=>ss.every((s,i)=>document.querySelector(s)===originals[i])",SELECTORS)
        rects=page.evaluate("""ss=>ss.map(s=>{const b=document.querySelector(s),r=b.getBoundingClientRect();
          return {x:r.x,y:r.y,w:r.width,h:r.height,hit:b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};})""",SELECTORS)
        for r in rects:
            assert r["w"]>=44 and r["h"]>=44 and r["hit"] and r["x"]>=0 and r["y"]>=0,rects
            assert r["x"]+r["w"]<=width+1 and r["y"]+r["h"]<=height+1,rects
        assert max(r["y"] for r in rects)-min(r["y"] for r in rects)<=1,rects
        assert all(a["x"]+a["w"]<=b["x"]+1 for a,b in zip(rects,rects[1:])),rects
        for i,s in enumerate(SELECTORS):
            button=page.locator(s)
            attr="aria-expanded" if i==0 else "aria-pressed"
            button.click()
            assert button.get_attribute(attr)=="true"
            button.click()
            assert button.get_attribute(attr)=="false"
        # Synthetic lifecycle stimulus, not a claim of physical browser restoration.
        page.evaluate("()=>{for(let i=0;i<3;i++)window.dispatchEvent(new Event('pageshow'));}")
        assert page.locator("#g203-native-dock").count()==1
        assert page.evaluate("ss=>ss.every((s,i)=>document.querySelector(s)===originals[i])",SELECTORS)
        assert page.evaluate("clicks")==[2,2,2,2]
        assert not errors,errors
        print(json.dumps({"engine":engine,"viewport":[width,height],"geometry":rects,
              "source_sha256":LOCK["sha256"],"seconds":round(time.monotonic()-started,3),
              "fixture":"synthetic DOM","result":"PASS"}),flush=True)

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--gridatlas",type=Path,required=True)
    args=parser.parse_args()
    source=load(args.gridatlas)
    from playwright.sync_api import sync_playwright
    failures=[]
    with sync_playwright() as p:
        for engine in ("chromium","webkit"):
            try:
                with getattr(p,engine).launch() as browser:
                    for width,height in VIEWS:
                        try:
                            scenario(browser,engine,width,height,source)
                        except Exception as exc:
                            failures.append({"engine":engine,"viewport":[width,height],"error":str(exc)})
            except Exception as exc:
                failures.append({"engine":engine,"error":str(exc)})
    print(json.dumps({"planned":10,"failures":failures,"commit":LOCK["commit"]}),flush=True)
    if failures:
        raise SystemExit(1)

if __name__=="__main__":
    main()
