import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium,webkit} from 'playwright';
const data=JSON.parse(await readFile(process.argv[2],'utf8'));
const [out,back]=data.features;
assert.deepEqual(out.geometry.coordinates[0],back.geometry.coordinates.at(-1));
assert.deepEqual(out.geometry.coordinates.at(-1),back.geometry.coordinates[0]);
const url=process.env.TESTCODE_PREVIEW_URL||'http://127.0.0.1:8873/atlas/v/satnav-rn126/';
for(const engine of [chromium,webkit]){
 const browser=await engine.launch(engine===chromium?{args:['--enable-unsafe-swiftshader']}:{});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__GRIDATLAS_V9_MAP__?.isStyleLoaded(),{},{timeout:45000});
  const result=await page.evaluate(async geo=>{
   const map=window.__GRIDATLAS_V9_MAP__;
   map.addSource('testcode-virtual-roundtrip',{type:'geojson',data:geo});
   for(const [direction,color,dash] of [['outbound','#48e3ff',false],['return','#ffa629',true]]){
    map.addLayer({id:'testcode-virtual-'+direction,source:'testcode-virtual-roundtrip',type:'line',
      filter:['==',['get','direction'],direction],
      paint:{'line-color':color,'line-width':dash?3:6,...(dash?{'line-dasharray':[1.6,1]}:{})}});
   }
   const coordinates=geo.features[0].geometry.coordinates;
   const xs=coordinates.map(p=>p[0]),ys=coordinates.map(p=>p[1]);
   map.fitBounds([[Math.min(...xs),Math.min(...ys)],[Math.max(...xs),Math.max(...ys)]],{duration:0,padding:45});
   return {layers:['outbound','return'].filter(d=>!!map.getLayer('testcode-virtual-'+d)),
     sourceLoaded:!!map.getSource('testcode-virtual-roundtrip')};
  },data);
  assert.deepEqual(result.layers,['outbound','return']);
  assert.equal(result.sourceLoaded,true);
  await page.waitForFunction(()=>window.__GRIDATLAS_V9_MAP__.isSourceLoaded('testcode-virtual-roundtrip'));
  await page.screenshot({path:engine.name()+'-virtual-roundtrip.png',timeout:10000});
  console.log(JSON.stringify({engine:engine.name(),...result,viewport:'390x844 emulated',trace:'camera-only'}));
 }finally{await browser.close();}
}
