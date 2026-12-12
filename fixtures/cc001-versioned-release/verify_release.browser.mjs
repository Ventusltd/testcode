import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {chromium,webkit} from 'playwright';
const engine={chromium,webkit}[process.env.PW_ENGINE||'chromium'];
const browser=await engine.launch(process.env.PW_LOCAL_BINARY ? {executablePath:process.env.PW_LOCAL_BINARY,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader'],proxy:{server:process.env.HTTPS_PROXY,bypass:'localhost,127.0.0.1'}} : {args:engine.name()==='chromium'?['--enable-unsafe-swiftshader']:[]});
const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
const roadRequests=[];
p.on('request',r=>{if(r.url().includes('/cc001-roads/')) roadRequests.push(r.url());});
await mkdir('heading-turn-evidence',{recursive:true});
await p.addInitScript(()=>{
 let id=0;const watches=new Map();
 Object.defineProperty(navigator,'geolocation',{value:{watchPosition(cb){watches.set(++id,cb);return id;},clearWatch(i){watches.delete(i);}}});
 window.fix=()=>watches.forEach(cb=>cb({coords:{longitude:-1.2904682,latitude:51.7454735,accuracy:4,speed:1.4,heading:80},timestamp:Date.now()}));
 window.watchCount=()=>watches.size;
 window.DeviceOrientationEvent=class{static async requestPermission(){return 'granted';}};
 window.heading=(degrees,accuracy=5)=>{
   const e=new Event('deviceorientation');
   for(const [k,v] of Object.entries({beta:0,gamma:0,webkitCompassHeading:degrees,webkitCompassAccuracy:accuracy}))Object.defineProperty(e,k,{value:v});
   dispatchEvent(e);
   // An untrusted duplicate orientation event without a magnetic reading is ignored.
   const other=new Event('deviceorientationabsolute');Object.defineProperty(other,'alpha',{value:15});dispatchEvent(other);
 };
});
try{
 await p.goto('http://127.0.0.1:8873/atlas/v/202612120203/',{waitUntil:'domcontentloaded'});
 const by=id=>p.locator('#'+id);
 await by('cc001-controls-toggle').waitFor({state:'visible',timeout:45000});
 assert.equal(await p.evaluate(()=>document.documentElement.dataset.gridatlasGeneration),'202612120203');
 assert.equal(new URL(p.url()).search,'');
 assert.equal(await p.evaluate(()=>window.watchCount()),0);
 assert.equal(roadRequests.length,0);
 await by('cc001-controls-toggle').click();
 await by('satnav-toggle').click();
 await by('speed-walking').click();
 await by('speed-toggle').click();
 await p.waitForFunction(()=>window.watchCount()===1);
 await p.evaluate(()=>window.fix());
 await by('field-compass-toggle').click();
 await by('field-compass-toggle').waitFor({state:'hidden'});
 await p.waitForFunction(()=>document.querySelector('#field-compass-toggle').getAttribute('aria-pressed')==='true');
 await by('cc001-controls-toggle').click();
 await by('satnav-toggle').click();
 await p.evaluate(()=>document.querySelector('#satnav-compact').satnavSurvey.setDestination([-1.2903885,51.7449124]));
 assert.equal(roadRequests.length,0);
 await by('satnav-walk-start').click();
 const fixes=setInterval(()=>p.evaluate(()=>window.fix()).catch(()=>{}),1400);
 try{
  await p.waitForFunction(()=>document.querySelector('#satnav-walk-guidance')?.textContent.startsWith('Turn right'),{},{timeout:60000});
  const coords=await p.evaluate(()=>document.querySelector('#satnav-compact').satnavSurvey.getMap().getSource('satnav-active-walking-route').serialize().data.features[0].geometry.coordinates);
  assert.ok(roadRequests.length>0,'mapped walk fetched no pinned road data');
  assert.deepEqual(coords,[[-1.2904682,51.7454735],[-1.2900263,51.7450674],[-1.2903885,51.7449124]]);
 }finally{clearInterval(fixes);}
 await p.evaluate(()=>document.querySelector('#satnav-compact').satnavSurvey.setPanelOpen(false));
 assert.equal(await by('speed-unit').textContent(),'m/s');
 const rose=by('orient17a-rose');
 let previous=null,samples=0;
 for(const degrees of [350,357,3,12,27,44,61,78,95,112,129,146,163,180,197,214,231,248,265,282,299,316,333,350,4,18]){
   await p.waitForTimeout(65);await p.evaluate(d=>window.heading(d),degrees);
   assert.equal(await rose.getAttribute('hidden'),null);
   const transform=await rose.getAttribute('transform'), angle=Number(/^rotate\(([-\d.]+)/.exec(transform)?.[1]);
   assert.ok(Number.isFinite(angle));
   if(previous!==null)assert.ok(Math.abs(angle-previous)<28,'unexpected rose jump: '+previous+' to '+angle);
   previous=angle;samples++;
 }
 assert.equal(await p.evaluate(()=>window.watchCount()),1);
 await p.screenshot({path:'heading-turn-evidence/'+engine.name()+'-turn.png'});
 await p.evaluate(()=>window.heading(22,40));
 assert.equal(await rose.getAttribute('hidden'),'');
 assert.equal(await by('orient17a-arrow').getAttribute('hidden'),'');
 await p.waitForTimeout(70);await p.evaluate(()=>window.heading(22,5));
 assert.equal(await rose.getAttribute('hidden'),null);
 await p.waitForFunction(()=>document.querySelector('#orient17a-rose').hasAttribute('hidden'),{},{timeout:2700});
 await by('cc001-controls-toggle').click();
 await by('satnav-toggle').click();
 await by('satnav-walk-stop').click();
 await p.evaluate(()=>document.querySelector('#satnav-compact').satnavSurvey.setDestination([0,0]));
 await by('satnav-walk-start').click();
 const missingFixes=setInterval(()=>p.evaluate(()=>window.fix()).catch(()=>{}),1400);
 try {
   await p.waitForFunction(()=>/unavailable|coverage/i.test(document.querySelector('#satnav-walk-guidance')?.textContent?.split('·').at(-1)??''),{},{timeout:40000});
   const line=await p.evaluate(()=>document.querySelector('#satnav-compact').satnavSurvey.getMap().getSource('satnav-active-walking-route')?.serialize().data);
   assert.equal(line?.features?.length??0,0,'unavailable route still displayed');
 }finally{clearInterval(missingFixes);}
 console.log(JSON.stringify({browser:engine.name(),samples,noNorthJump:true,noBlankDuringValidMotion:true,invalidAndStaleHidden:true,gpsWatches:1,scope:'injected sensor turns, not physical iPhone retest'}));
}finally{await browser.close();}
