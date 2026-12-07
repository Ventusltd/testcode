// Independent A06 test-only extension of pinned PR56 browser chain, no runtime fork.
// Independent integration test: archived real OSM topology -> browser route -> GPS replay -> rendered map.
// No personal GPS, no live satellite claims, no production deployment.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {PNG} from 'pngjs';
import {countRoutePixels} from './pixels.mjs';
import {createRequire} from 'node:module';
import {dirname,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium,webkit} from 'playwright';
import {buildRoutingGraph} from '../satnav-composed-public-walk/vendor/tools/vedic/snapshot-routing.mjs';
import {snapshot,selectNode} from '../satnav-composed-public-walk/vendor/tools/satnav/regional/vedic-snapshot-provider.mjs';
import * as maths from '../satnav-composed-public-walk/vendor/tools/satnav/vendor/9698781539e549deaa6ecaa4a2b34610c1f9fd29/vendor/grid-distance-maths/src/geodesy.mjs';
import {createPublicWalk} from '../satnav-composed-public-walk/compose.mjs';
import {webcrypto,createHash} from 'node:crypto';
const raw=await readFile(process.env.SNAPSHOT_FILE);
const receipt=process.env.RECEIPT_FILE?JSON.parse(await readFile(process.env.RECEIPT_FILE)):null;
const sha=createHash('sha256').update(raw).digest('hex');
if(receipt){assert.equal(receipt.status,'acquired');assert.equal(receipt.topology_sha256,sha);assert.equal(receipt.topology_bytes,raw.length);}
else assert.equal(sha,snapshot.sha256);
const entry=receipt?{...snapshot,bbox:receipt.bbox,bytes:raw.length,sha256:sha,url:'https://example.invalid/immutable/'+sha+'/topology.json'}:snapshot;
const graph=buildRoutingGraph(JSON.parse(raw),'walking');
assert.equal(graph.issues.length,0);
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../satnav-composed-public-walk');
const require=createRequire(import.meta.url);
const lib=dirname(require.resolve('maplibre-gl/dist/maplibre-gl.js'));
const point=id=>{const n=graph.sourceVertices.get(id);return [n.lon,n.lat]};
const inside=p=>p[0]>=entry.bbox[0]&&p[0]<=entry.bbox[2]&&p[1]>=entry.bbox[1]&&p[1]<=entry.bbox[3];
const publicKinds=new Set(['residential','footway','pedestrian','living_street','unclassified']);
const probe=createPublicWalk({entry,subtle:webcrypto.subtle,fetcher:async()=>new Response(raw)});
let fixture=null;
outer: for(const e of graph.edges){
 if(!publicKinds.has(e.highway)||!inside(point(e.from))||!inside(point(e.to)))continue;
 for(const f of graph.adj.get(e.to)||[]){
  if(f.to===e.from||!publicKinds.has(f.highway)||!inside(point(f.to)))continue;
  const start=point(e.from),end=point(f.to);
  if(selectNode(graph,start,maths,entry.bbox)?.id!==e.from||selectNode(graph,end,maths,entry.bbox)?.id!==f.to)continue;
  const p=await probe.plan(start,end);
  if(p.status!=='waiting-gps'||p.geometry.coordinates.length<3)continue;
  const states=p.geometry.coordinates.map(([longitude,latitude],i)=>probe.observe({longitude,latitude,accuracyM:3,timestampMs:10000+i*1000},10000+i*1000));
  if(states.every(s=>s.status==='tracking')&&states[0].remainingM>10&&states.at(-1).remainingM<1&&states.every((s,i)=>!i||s.remainingM<=states[i-1].remainingM+0.01)){
   fixture={start,end,geometry:p.geometry,revision:p.graphRevision,entry};break outer;
  }
 }
}
assert.ok(fixture,'no suitable connected multi-edge archived walking route');
const tile=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
const html=`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/maplibre-gl.css"><style>html,body,#map{margin:0;width:100%;height:100%}#status{position:absolute;top:0;z-index:1;background:white;padding:8px}</style><div id="map"></div><div id="status"></div><script src="/maplibre-gl.js"></script><script type="module">
import {createPublicWalk} from '/compose/compose.mjs';
import {attachRouteLayer} from '/compose/map-adapter.mjs';
const fixture=await fetch('/fixture.json').then(r=>r.json());
const styles=[{version:8,sources:{},layers:[{id:'bg',type:'background',paint:{'background-color':'#ddd'}}]},{version:8,sources:{local:{type:'raster',tiles:[location.origin+'/tile/{z}/{x}/{y}.png'],tileSize:256}},layers:[{id:'raster',type:'raster',source:'local'}]}];
const map=new maplibregl.Map({container:'map',style:styles[0],center:fixture.start,zoom:17,fadeDuration:0});
const errors=[];map.on('error',e=>errors.push(String(e.error??e)));
await new Promise(r=>map.once('load',r));
const layer=attachRouteLayer(map);
let reads=0;
const walk=createPublicWalk({entry:fixture.entry,fetcher:(url,opts)=>{reads++;return fetch('/topology.json',opts)}});
const planned=await walk.plan(fixture.start,fixture.end);
const render=s=>{layer.update(s.geometry??null);document.querySelector('#status').textContent=s.text;return s};
render(planned);
if(planned.status!=='waiting-gps')throw Error(JSON.stringify(planned));
const bounds=new maplibregl.LngLatBounds();planned.geometry.coordinates.forEach(c=>bounds.extend(c));map.fitBounds(bounds,{padding:45,duration:0,maxZoom:18});
window.proof={map,styles,planned,errors,reads:()=>reads,observe:(fix,now)=>render(walk.observe(fix,now)),stop:()=>render(walk.stop()),dispose:()=>layer.dispose()};
</script>`;
const server=createServer(async(req,res)=>{
 try{
  const path=new URL(req.url,'http://localhost').pathname;
  let body,type;
  if(path==='/'){body=html;type='text/html'}
  else if(path==='/fixture.json'){body=JSON.stringify(fixture);type='application/json'}
  else if(path==='/topology.json'){body=raw;type='application/json'}
  else if(path==='/maplibre-gl.js'||path==='/maplibre-gl.css'){body=await readFile(resolve(lib,path.slice(1)));type=path.endsWith('.js')?'text/javascript':'text/css'}
  else if(/^\/tile\/\d+\/\d+\/\d+\.png$/.test(path)){body=tile;type='image/png'}
  else if(path.startsWith('/compose/')){const p=resolve(root,path.slice(9));if(!p.startsWith(root+sep)||!p.endsWith('.mjs')){res.writeHead(404);return res.end()}body=await readFile(p);type='text/javascript'}
  else{res.writeHead(404);return res.end()}
  res.writeHead(200,{'content-type':type});res.end(body);
 }catch(e){res.writeHead(500);res.end(String(e))}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
const engine={chromium,webkit}[process.argv[2]];
assert.ok(engine);
try{
 browser=await engine.launch({headless:true});
 for(const viewport of [{width:393,height:852},{width:852,height:393}]){
  const page=await browser.newPage({viewport,isMobile:true,hasTouch:true,deviceScaleFactor:1});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  try{
   await page.goto('http://127.0.0.1:'+server.address().port);
   await page.waitForFunction(()=>!!window.proof,null,{timeout:30000});
   const plan=await page.evaluate(()=>window.proof.planned);
   assert.deepEqual(plan.geometry,fixture.geometry);assert.equal(plan.graphRevision,fixture.revision);
   const drawn=()=>page.waitForFunction(()=>{const {map,planned}=window.proof;const id='p1-public-walk-route-line';return map.isStyleLoaded()&&map.getLayer(id)&&planned.geometry.coordinates.some(p=>map.queryRenderedFeatures(map.project(p),{layers:[id]}).length>0)},null,{timeout:30000});
   try{await drawn()}catch(e){console.error('INITIAL_RENDER_DIAGNOSTIC',await page.evaluate(()=>{const m=window.proof.map,s=m.getSource('p1-public-walk-route');return {styleLoaded:m.isStyleLoaded(),sourceLoaded:s?m.isSourceLoaded('p1-public-walk-route'):false,sourceData:s?.serialize?.(),layer:!!m.getLayer('p1-public-walk-route-line'),errors:window.proof.errors}}));throw e}
   const out=resolve(process.env.EVIDENCE_DIR||'evidence',process.argv[2],viewport.width+'x'+viewport.height);
   await mkdir(out,{recursive:true});
   const capture=async(name,visible)=>{
    // Screenshot after the actual route layer query and map stability checks.
    await page.waitForFunction(()=>window.proof.map.isStyleLoaded(),null,{timeout:30000});
    const bytes=await page.screenshot({path:resolve(out,name+'.png'),animations:'disabled'});
    const pixels=countRoutePixels(PNG.sync.read(bytes));
    console.log('PIXEL_EVIDENCE',name,viewport,pixels);
    if((visible&&pixels<10)||(!visible&&pixels!==0)){
     // Keep original acceptance result; additional screenshots diagnose the failure only.
     const histogram=png=>{
      const counts=new Map();
      for(let i=0;i<png.data.length;i+=4){
       const key=Array.from(png.data.subarray(i,i+4)).join(',');
       counts.set(key,(counts.get(key)||0)+1);
      }
      return [...counts.entries()].sort((a,b)=>b[1]-a[1]).slice(0,20);
     };
     const inspect=()=>page.evaluate(()=>{
      const {map,planned,errors}=window.proof;
      const id='p1-public-walk-route-line', source='p1-public-walk-route';
      const canvas=map.getCanvas(), rect=canvas.getBoundingClientRect(), status=document.querySelector('#status').getBoundingClientRect();
      const gl=map.painter?.context?.gl;
      const coords=planned.geometry.coordinates.map(c=>{
       const p=map.project(c);
       return {coordinate:c,x:p.x,y:p.y,inCanvas:p.x>=0&&p.y>=0&&p.x<rect.width&&p.y<rect.height,
        hit:map.getLayer(id)?map.queryRenderedFeatures(p,{layers:[id]}).length:0,
        occludedByStatus:p.x+rect.left>=status.left&&p.x+rect.left<=status.right&&p.y+rect.top>=status.top&&p.y+rect.top<=status.bottom};
      });
      const style=getComputedStyle(canvas);
      return {devicePixelRatio,innerWidth,innerHeight,canvas:{width:canvas.width,height:canvas.height,rect:rect.toJSON(),
       display:style.display,visibility:style.visibility,opacity:style.opacity},status:status.toJSON(),
       bounds:map.getBounds().toArray(),zoom:map.getZoom(),bearing:map.getBearing(),pitch:map.getPitch(),
       styleLoaded:map.isStyleLoaded(),sourceLoaded:map.getSource(source)?map.isSourceLoaded(source):false,
       moving:map.isMoving(),layer:map.getLayer(id)?{visibility:map.getLayoutProperty(id,'visibility')??'visible',
       color:map.getPaintProperty(id,'line-color'),width:map.getPaintProperty(id,'line-width')}:null,
       layerOrder:map.getStyle().layers.map(l=>l.id),coords,errors,
       webgl:gl?{lost:gl.isContextLost(),drawingBufferWidth:gl.drawingBufferWidth,drawingBufferHeight:gl.drawingBufferHeight,
        attributes:gl.getContextAttributes()}:null};
     });
     const diagnostics={initial:{pixels,colors:histogram(PNG.sync.read(bytes)),map:await inspect()}};
     try{
      // Test a new completed MapLibre frame and two browser presentation opportunities.
      diagnostics.frames=await page.evaluate(()=>new Promise(resolve=>{
       const map=window.proof.map,start=performance.now();let done=false,frames=0;
       const finish=reason=>{if(done)return;done=true;clearTimeout(timer);map.off('render',onRender);resolve({reason,frames,elapsedMs:performance.now()-start})};
       const onRender=()=>{frames++;if(frames===1)requestAnimationFrame(()=>requestAnimationFrame(()=>finish('render-plus-two-raf')))};
       const timer=setTimeout(()=>finish('timeout'),5000);
       map.on('render',onRender);map.triggerRepaint();
      }));
      const repainted=await page.screenshot({path:resolve(out,name+'-repaint.png'),animations:'disabled'});
      diagnostics.repaint={pixels:countRoutePixels(PNG.sync.read(repainted)),colors:histogram(PNG.sync.read(repainted)),map:await inspect()};
      const canvasBytes=await page.locator('canvas.maplibregl-canvas').screenshot({path:resolve(out,name+'-canvas.png'),animations:'disabled',timeout:5000});
      diagnostics.canvasCapture={pixels:countRoutePixels(PNG.sync.read(canvasBytes)),colors:histogram(PNG.sync.read(canvasBytes))};
     }catch(e){diagnostics.error=String(e)}
     console.log('A07_PRESENTATION_DIAGNOSTICS',JSON.stringify(diagnostics));
     await writeFile(resolve(out,name+'-diagnostics.json'),JSON.stringify(diagnostics,null,2));
    }
    if(visible)assert.ok(pixels>=10,'expected visible cyan route pixels');
    else assert.equal(pixels,0,'cleared route must not leave cyan pixels');
   };
   await capture('01-route',true);
   const states=[];
   for(const [i,[longitude,latitude]] of fixture.geometry.coordinates.entries()){
    const t=10000+i*1000;
    const state=await page.evaluate(({longitude,latitude,t})=>window.proof.observe({longitude,latitude,accuracyM:3,timestampMs:t},t),{longitude,latitude,t});
    assert.equal(state.status,'tracking');states.push(state);
    assert.match(await page.locator('#status').textContent(),/remaining|instruction unavailable/);
   }
   assert.ok(states[0].remainingM>10&&states.at(-1).remainingM<1);
   assert.ok(states.every((s,i)=>!i||s.remainingM<=states[i-1].remainingM+0.01));
   for(const idx of [1,0]){await page.evaluate(i=>window.proof.map.setStyle(window.proof.styles[i],{diff:false}),idx);await drawn();await capture('style-'+idx,true)}
   const rejected=await page.evaluate(([longitude,latitude])=>window.proof.observe({longitude,latitude,accuracyM:100,timestampMs:10000},10000),fixture.start);
   assert.equal(rejected.status,'unavailable');
   await page.waitForFunction(()=>{const m=window.proof.map,id='p1-public-walk-route-line';return m.getLayer(id)&&m.queryRenderedFeatures({layers:[id]}).length===0},null,{timeout:30000});
   await capture('04-cleared',false);
   assert.equal(await page.evaluate(()=>window.proof.reads()),1);
   assert.equal(await page.locator('canvas.maplibregl-canvas').count(),1);
   await page.evaluate(()=>{window.proof.stop();window.proof.dispose()});
   assert.deepEqual(await page.evaluate(()=>window.proof.errors),[]);assert.deepEqual(errors,[]);
   console.log('PASS',process.argv[2],viewport,fixture.revision,'multi-edge verified route and real map rendering, GPS replay, style replacement, negative fix');
  }finally{await page.close()}
 }
}finally{if(browser)await browser.close();await new Promise(r=>server.close(r))}
