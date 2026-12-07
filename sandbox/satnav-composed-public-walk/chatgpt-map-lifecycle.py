"""Real MapLibre browser lifecycle, fictional coordinates only; no tiles or GPS."""
import functools
import http.server
import os
import pathlib
import shutil
import tempfile
import threading
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent
HTML = """<!doctype html><html><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/maplibre-gl.css">
<style>body{margin:0}#map{height:65vh;width:100vw}button{min-height:44px}</style>
<div id="map"></div><button id="switch">Switch style</button>
<div id="instruction" role="status"></div><p id="caution"></p>
<script src="/maplibre-gl.js"></script><script type="module">
import {attachRouteLayer} from './map-adapter.mjs';
import {present} from './presentation.mjs';
const style = color => ({version:8,sources:{},layers:[{id:'background',type:'background',paint:{'background-color':color}}]});
const map = new maplibregl.Map({container:'map',style:style('#eeeeee'),center:[0,0],zoom:13,attributionControl:false});
const geometry={type:'LineString',coordinates:[[0,0],[0,0.001],[0.001,0.001]]};
window.demo={map,geometry,style,errors:[],ready:false};
map.on('error',e=>demo.errors.push(String(e.error)));
map.once('load',()=>{
  const adapter=attachRouteLayer(map);
  const state={status:'tracking',kind:'route',remainingM:222,nextInstruction:'Turn right'};
  const view=present(state);
  document.querySelector('#instruction').textContent=view.text;
  document.querySelector('#caution').textContent=view.caution;
  adapter.update(geometry);
  let dark=false;
  document.querySelector('#switch').onclick=()=>{dark=!dark;map.setStyle(style(dark?'#222222':'#eeeeee'),{diff:false});};
  Object.assign(demo,{adapter,ready:true});
});
</script></html>"""

def main():
    engine = os.environ["BROWSER"]
    dist = pathlib.Path(os.environ["MAPLIBRE_DIST"])
    with tempfile.TemporaryDirectory() as temp:
        root = pathlib.Path(temp)
        (root / "index.html").write_text(HTML, encoding="utf-8")
        for name in ("map-adapter.mjs", "presentation.mjs"):
            shutil.copyfile(ROOT / name, root / name)
        for name in ("maplibre-gl.js", "maplibre-gl.css"):
            shutil.copyfile(dist / name, root / name)
        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(http.server.SimpleHTTPRequestHandler, directory=temp))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as p:
                args = ["--enable-webgl", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] if engine == "chromium" else []
                browser = getattr(p, engine).launch(headless=True, args=args)
                for width,height in [(390,844),(844,390)]:
                    page = browser.new_page(viewport={"width":width,"height":height},is_mobile=True,has_touch=True)
                    errors = []
                    page.on("pageerror", lambda e: errors.append(str(e)))
                    page.goto(f"http://127.0.0.1:{server.server_port}/")
                    page.wait_for_function("window.demo?.ready && demo.map.isStyleLoaded()", timeout=30000)
                    page.evaluate("window.originalMap=demo.map")
                    def verify():
                        page.wait_for_function("""demo.map.isStyleLoaded() && !!demo.map.getLayer('p1-public-walk-route-line') &&
                          JSON.stringify(demo.map.getStyle().sources['p1-public-walk-route']?.data?.geometry) === JSON.stringify(demo.geometry)""", timeout=30000)
                        assert page.evaluate("demo.map===originalMap")
                        assert page.locator(".maplibregl-canvas").count() == 1
                        assert page.get_by_role("status").inner_text() == "Turn right · 222 m remaining"
                        assert "Check local conditions" in page.locator("#caution").inner_text()
                    verify()
                    for expected in ("#222222","#eeeeee","#222222"):
                        page.get_by_role("button",name="Switch style").click()
                        page.wait_for_function("(color)=>demo.map.getStyle()?.layers?.find(l=>l.id==='background')?.paint?.['background-color']===color", arg=expected)
                        verify()
                    page.evaluate("demo.adapter.update(null)")
                    page.wait_for_function("demo.map.getStyle().sources['p1-public-walk-route']?.data?.features?.length===0")
                    page.evaluate("demo.adapter.dispose()")
                    assert page.evaluate("!demo.map.getSource('p1-public-walk-route') && !demo.map.getLayer('p1-public-walk-route-line')")
                    page.get_by_role("button",name="Switch style").click()
                    page.wait_for_function("demo.map.isStyleLoaded() && demo.map.getStyle().layers.find(l=>l.id==='background').paint['background-color']==='#eeeeee'")
                    assert page.evaluate("!demo.map.getSource('p1-public-walk-route') && !demo.map.getLayer('p1-public-walk-route-line')")
                    assert not errors, errors
                    assert page.evaluate("demo.errors.length===0"), page.evaluate("demo.errors")
                    page.evaluate("demo.map.remove()")
                    page.close()
                    print(f"PASS {engine} {width}x{height}: real MapLibre style transitions, clearing and disposal")
                browser.close()
        finally:
            server.shutdown()
            server.server_close()

if __name__ == "__main__":
    main()
