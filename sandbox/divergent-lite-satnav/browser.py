"""Run real GridAtlas mirror with actual London graph, controlled GPS only."""
import json,sys,pathlib,runpy
from playwright.sync_api import sync_playwright,expect
fixture=json.loads(pathlib.Path(sys.argv[1]).read_text())
gps=runpy.run_path("inherited-gridatlas/tools/satnav/compact-browser.py")["GPS_SPY"]
art=pathlib.Path("browser-evidence");art.mkdir(exist_ok=True)
with sync_playwright() as p:
 for engine in ("chromium","webkit"):
  browser=getattr(p,engine).launch(headless=True)
  try:
   for width,height in ((393,852),(852,393)):
    with browser.new_context(viewport={"width":width,"height":height},has_touch=True,is_mobile=True) as ctx:
     ctx.add_init_script(gps);page=ctx.new_page();errors=[]
     page.on("pageerror",lambda e:errors.append(str(e)))
     page.goto("http://127.0.0.1:8873/atlas/v/202612040127/",wait_until="domcontentloaded",timeout=90000)
     page.wait_for_function("()=>document.querySelector('#satnav-compact')?.satnavSurvey?.getMap()?.getLayer('l-sat')&&document.querySelector('#satnav-walk-mode')",timeout=120000)
     assert page.evaluate("document.documentElement.dataset.gridatlasGeneration")=="divergent-lite-20261207"
     panel=page.locator("#satnav-compact")
     if not panel.is_visible(): page.locator("#satnav-toggle").tap()
     page.evaluate("pts=>{const a=document.querySelector('#satnav-compact').satnavSurvey;a.replacePlan(pts);a.getMap().jumpTo({center:pts[0],zoom:16})}",[fixture["origin"],fixture["target"]])
     page.locator("#satnav-walk-mode").select_option("walking")
     expect(page.locator("#satnav-walk-start")).to_be_enabled()
     page.locator("#satnav-walk-start").tap()
     page.evaluate("p=>window.__lineGpsTest.emit(p,3)",fixture["origin"])
     guide=page.locator("#satnav-walk-guidance")
     expect(guide).to_contain_text("remaining",timeout=12000)
     expect(guide).to_contain_text(fixture["route"]["maneuvers"][0]["instruction"])
     actual=page.evaluate("()=>document.querySelector('#satnav-compact').satnavSurvey.getMap().getSource('satnav-active-walking-route')?.serialize()?.data?.features?.[0]?.geometry")
     assert actual==fixture["route"]["geometry"],actual
     assert page.evaluate("window.__lineGpsTest.records.starts")==[1]
     assert page.locator("#map canvas.maplibregl-canvas").count()==1
     page.screenshot(path=str(art/f"{engine}-{width}.png"))
     page.locator("#satnav-walk-stop").tap()
     assert page.evaluate("window.__lineGpsTest.records.stops")==[1]
     assert not errors,errors
     print("LONDON_GRIDATLAS_PASS",engine,width,height,flush=True)
  finally: browser.close()
