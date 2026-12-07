"""CC-001 loop 02: browser integration test of the downloaded immutable build.
Only the browser's sensor boundary is simulated; MapLibre, HTML, GPS adapter,
controller, topology, routing and rendered UI are all the shipped code.
"""
import functools, http.server, json, pathlib, re, sys, threading
from playwright.sync_api import sync_playwright, expect

root=pathlib.Path(sys.argv[1]).resolve()
engine=sys.argv[2]
expected_sha=sys.argv[3]
evidence=pathlib.Path(sys.argv[4]).resolve()
evidence.mkdir(parents=True,exist_ok=True)
framing=len(sys.argv)>5
landscape=framing and sys.argv[5]=='landscape'
build=json.loads((root/'satnav-cc001-app/build.json').read_text())
assert build['sourceCommit']==expected_sha, build
assert build['datasetSHA256']=='50372236298639e6f1d35c9059c755716614b5ddcfa4bd177837514e689ed7d6'
# Exact connected Oxford route discovered from the verified topology, not a
# fictional fixture. Independent controller replay observed both turn types.
route=[[-1.2599639,51.751873],[-1.2598979,51.7518879],[-1.2597089,51.75162],
[-1.2597677,51.7515724],[-1.259813,51.7515314],[-1.2595696,51.7515562],
[-1.2590818,51.7516153],[-1.2588025,51.751655],[-1.2585218,51.7517042],
[-1.2583215,51.7517545],[-1.258106,51.7518184],[-1.2580019,51.7518507]]
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(http.server.SimpleHTTPRequestHandler,directory=str(root)))
threading.Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/satnav-cc001-app/index.html'
# Capture the actual map without exposing an application production hook.
# Feed simulated sensor observations via navigator.geolocation.watchPosition,
# leaving createBrowserGPS and all navigation logic intact.
instrument="""(() => {
 let lib;
 Object.defineProperty(window,'maplibregl',{configurable:true,get:()=>lib,set:v=>{
   lib=v; const Original=v.Map;
   v.Map=class extends Original {constructor(...args){super(...args);window.__realMap=this;}};
 }});
 const watches=new Map(); let count=0, cleared=0;
 const geo={watchPosition(success,error,opts){const id=++count;watches.set(id,success);return id;},
   clearWatch(id){if(watches.delete(id))cleared++;}};
 Object.defineProperty(navigator,'geolocation',{configurable:true,value:geo});
 window.__sensor={stats:()=>({count,cleared,active:watches.size}),
   emit:p=>{const position={coords:{longitude:p[0],latitude:p[1],accuracy:2},timestamp:Date.now()};
   for(const cb of watches.values())cb(position);}};
})();"""
errors=[]; records=[]
try:
 with sync_playwright() as p:
  options={'headless':True}
  if engine=='chromium':
   options['args']=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']
  browser=getattr(p,engine).launch(**options)
  ctx=browser.new_context(viewport={'width':932,'height':430} if landscape else {'width':430,'height':932},device_scale_factor=1,has_touch=True)
  page=ctx.new_page()
  page.on('pageerror',lambda error:errors.append(str(error)))
  page.add_init_script(instrument)
  try:
   page.goto(url,wait_until='load')
   status=page.locator('[data-status]')
   distance=page.locator('[data-distance]')
   expect(status).to_contain_text('IDLE',timeout=20000)
   expect(page.locator('[data-build]')).to_contain_text(expected_sha)
   page.wait_for_function("window.__realMap && __realMap.loaded() && __realMap.queryRenderedFeatures({layers:['roads']}).length > 0",timeout=30000)
   expect(page.locator('.maplibregl-canvas')).to_be_visible()
   assert page.evaluate('isSecureContext')
   page.locator('[data-locate]').click()
   page.evaluate('p=>__sensor.emit(p)',route[0])
   expect(status).to_contain_text('Location available')
   assert page.evaluate('__sensor.stats()')=={'count':1,'cleared':0,'active':1}
   # Actual pointer click on the map canvas, not shell.select().
   pt=page.evaluate('(p)=>{const v=__realMap.project(p),b=__realMap.getCanvas().getBoundingClientRect();return [v.x+b.left,v.y+b.top]}',route[-1])
   page.mouse.click(*pt)
   expect(status).to_contain_text('DESTINATION_SELECTED')
   page.locator('[data-plan]').click()
   expect(status).to_contain_text('ROUTE_READY',timeout=20000)
   page.wait_for_function("__realMap.getLayer('p1-public-walk-route-line') && __realMap.queryRenderedFeatures({layers:['p1-public-walk-route-line']}).length > 0",timeout=20000)
   actual=page.evaluate("__realMap.getSource('p1-public-walk-route')._data.geometry.coordinates")
   assert actual==route,actual
   visible="""points=>points.every(p=>{const m=__realMap,q=m.project(p),c=m.getCanvas(),b=c.getBoundingClientRect(),r=document.querySelector('#controls').getBoundingClientRect();const x=q.x+b.left,y=q.y+b.top;return q.x>=12&&q.y>=12&&q.x<=b.width-12&&q.y<=b.height-12&&!(x>=r.left&&x<r.right&&y>=r.top&&y<r.bottom);})"""
   if framing:
    page.wait_for_function(visible,arg=route,timeout=10000)
   page.screenshot(path=str(evidence/'route.png'))
   page.locator('[data-start]').click()
   expect(status).to_contain_text('Waiting for the next GPS observation')
   manual=False
   def emit(pt):
    page.wait_for_timeout(120)
    page.evaluate('p=>__sensor.emit(p)',pt)
    message=status.inner_text()
    if framing and not manual:
     # Known Oxford graph junctions from the inherited canonical replay.
     junction=route[1] if 'Turn right' in message else route[4] if 'Turn left' in message else route[-1]
     page.wait_for_function(visible,arg=[pt,junction],timeout=10000)
    text=distance.inner_text()
    records.append({'position':pt,'status':message,'distance':text})
    return message,text
   # Replay all but the last segment; leave arrival evidence independent.
   for a,b in zip(route[:-2],route[1:-1]):
    for point in (a,[(a[0]+b[0])/2,(a[1]+b[1])/2]):
     msg,dist=emit(point)
     assert 'NAVIGATING' in msg and re.fullmatch(r'\d+ m remaining',dist),(msg,dist)
   metres=[int(r['distance'].split()[0]) for r in records]
   assert 175<=metres[0]<=185 and metres[-1]<25,metres
   assert all(a>=b for a,b in zip(metres,metres[1:])),metres
   assert any('Turn right' in r['status'] for r in records)
   assert any('Turn left' in r['status'] for r in records)
   page.screenshot(path=str(evidence/'navigation.png'))
   if framing:
    # Deliberate pointer drag must not be undone by the next GPS observation.
    canvas=page.locator('.maplibregl-canvas').bounding_box()
    x,y=canvas['x']+canvas['width']/2,canvas['y']+canvas['height']/2
    page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+65,y+35,steps=8);page.mouse.up()
    page.wait_for_function("!__realMap.isMoving()",timeout=10000)
    center=page.evaluate("()=>__realMap.getCenter().toArray()")
    manual=True
   for i in range(3):
    if i: page.wait_for_timeout(1050)
    msg,_=emit(route[-1])
    if i<2: assert 'ARRIVED' not in msg,msg
    if framing and i==0:
     page.wait_for_timeout(150)
     assert page.evaluate('()=>__realMap.getCenter().toArray()')==center
   expect(status).to_contain_text('ARRIVED')
   assert page.evaluate('__sensor.stats()')=={'count':1,'cleared':1,'active':0}
   page.screenshot(path=str(evidence/'arrival.png'))
   assert not errors,errors
  finally:
   page.screenshot(path=str(evidence/'final.png'))
   browser.close()
finally:
 server.shutdown()
 (evidence/'replay.json').write_text(json.dumps({'engine':engine,'build':build,'records':records,'pageErrors':errors},indent=2))
print(f'PASS {engine} {expected_sha}: real map, connected route, both turn types, decreasing distance, three-fix arrival and single GPS watch')
