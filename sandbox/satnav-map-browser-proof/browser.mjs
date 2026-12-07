// Real MapLibre lifecycle test; fictional geometry only. No new navigator or GPS.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium,webkit} from 'playwright';

const root=dirname(fileURLToPath(import.meta.url));
const require=createRequire(import.meta.url);
const library=dirname(require.resolve('maplibre-gl/dist/maplibre-gl.js'));
const adapter=join(root,'../satnav-composed-public-walk/map-adapter.mjs');
const tile=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
const html=`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/maplibre-gl.css"><style>html,body,#map{margin:0;width:100%;height:100%}</style></head><body><div id="map"></div><script src="/maplibre-gl.js"></script><script type="module">
import {attachRouteLayer} from '/map-adapter.mjs';
const geometry={type:'LineString',coordinates:[[-0.002,0],[0,0],[0.002,0]]};
const vector={version:8,sources:{},layers:[{id:'background',type:'background',paint:{'background-color':'#dedede'}}]};
const raster={version:8,sources:{fixture:{type:'raster',tiles:[location.origin+'/tile/{z}/{x}/{y}.png'],tileSize:256}},layers:[{id:'background',type:'background',paint:{'background-color':'#333333'}},{id:'fixture',type:'raster',source:'fixture'}]};
const map=new maplibregl.Map({container:'map',style:vector,center:[0,0],zoom:14,attributionControl:false,fadeDuration:0});
const errors=[];map.on('error',e=>errors.push(String(e.error??e)));
window.proof={map,geometry,errors,ready:false,styles:[vector,raster]};
map.once('load',()=>{const layer=attachRouteLayer(map);layer.update(geometry);Object.assign(window.proof,{layer,ready:true});});
</script></body></html>`;
const files={
 '/maplibre-gl.js':[join(library,'maplibre-gl.js'),'text/javascript'],
 '/maplibre-gl.css':[join(library,'maplibre-gl.css'),'text/css'],
 '/map-adapter.mjs':[adapter,'text/javascript']
};
const server=createServer(async(req,res)=>{
 try{
 const path=new URL(req.url,'http://localhost').pathname;
 if(path==='/'){res.writeHead(200,{'content-type':'text/html'});return res.end(html);}
 if(/^\/tile\/\d+\/\d+\/\d+\.png$/.test(path)){res.writeHead(200,{'content-type':'image/png'});return res.end(tile);}
 if(files[path]){const [file,type]=files[path];res.writeHead(200,{'content-type':type});return res.end(await readFile(file));}
 res.writeHead(404);res.end();
 }catch(e){res.writeHead(500);res.end(String(e));}
});
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
const browserName=process.argv[2];
const engine={chromium,webkit}[browserName];
assert.ok(engine,'expected chromium or webkit');
let browser;
const routeID='p1-public-walk-route-line',sourceID='p1-public-walk-route';
try{
 browser=await engine.launch({headless:true});
 for(const viewport of [{width:393,height:852},{width:852,height:393}]){
  const page=await browser.newPage({viewport,isMobile:true,deviceScaleFactor:1,hasTouch:true});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  try{
   await page.goto('http://127.0.0.1:'+server.address().port);
   await page.waitForFunction(()=>window.proof?.ready,{},{timeout:30000});
   const drawn=async()=>page.waitForFunction(({routeID,sourceID})=>{
    const p=window.proof,m=p.map;
    if(!m.isStyleLoaded()||!m.getSource(sourceID)||!m.getLayer(routeID))return false;
    const xy=m.project([0,0]);
    return m.queryRenderedFeatures(xy,{layers:[routeID]}).length>0;
   },{routeID,sourceID},{timeout:20000});
   await drawn();
   for(const idx of [1,0]){
    await page.evaluate(idx=>window.proof.map.setStyle(window.proof.styles[idx],{diff:false}),idx);
    await drawn();
    const layers=await page.evaluate(id=>window.proof.map.getStyle().layers.filter(l=>l.id===id).length,routeID);
    assert.equal(layers,1,'one route layer after style replacement');
   }
   await page.evaluate(()=>window.proof.layer.update(null));
   await page.waitForFunction(id=>{
    const m=window.proof.map;
    return m.queryRenderedFeatures(m.project([0,0]),{layers:[id]}).length===0;
   },routeID,{timeout:20000});
   await page.evaluate(()=>window.proof.layer.dispose());
   assert.equal(await page.evaluate(({routeID,sourceID})=>Boolean(window.proof.map.getLayer(routeID)||window.proof.map.getSource(sourceID)),{routeID,sourceID}),false);
   assert.deepEqual(await page.evaluate(()=>window.proof.errors),[],'MapLibre errors');
   assert.deepEqual(errors,[],'browser JavaScript errors');
   console.log('PASS '+browserName+' '+viewport.width+'x'+viewport.height+' actual rendered route, two style replacements, clear and dispose');
  }finally{await page.close();}
 }
}finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
