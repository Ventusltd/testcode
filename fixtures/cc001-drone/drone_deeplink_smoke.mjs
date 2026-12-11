import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']});
try {
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const cf={lat:51.338767,lon:0.913885};
 const dest=new URL('https://code.globalgrid2050.com/explore-code/pilot/');
 for(const [k,v] of Object.entries({latitude:cf.lat,longitude:cf.lon,source_app:'gridatlas'}))dest.searchParams.set(k,v);
 const response=await page.goto(dest.href,{waitUntil:'domcontentloaded',timeout:25000});
 assert.equal(response?.status(),200);
 await page.waitForFunction(()=>window.PILOT?.flyTo&&window.PILOT?.camLL,{}, {timeout:25000});
 const state=await page.evaluate(async c=>{
  const p=window.PILOT;let initial=p.camLL();
  await p.flyTo(c.lat,c.lon,{instant:true,dist:0,alt:250,source:'testcode-simulated'});
  let placed=p.camLL();
  return {initial:{lat:initial.lat,lon:initial.lon},placed:{lat:placed.lat,lon:placed.lon},
     entryBuild:document.querySelector('meta[name="pilot-build"]')?.content};
 },cf);
 assert.ok(Math.abs(state.placed.lat-cf.lat)<.00001&&Math.abs(state.placed.lon-cf.lon)<.00001);
 console.log(JSON.stringify({test:'Drone View mobile virtual camera API',url:dest.href,
     ...state,defaultDeepLinkArrival:Math.abs(state.initial.lat-cf.lat)<.01&&Math.abs(state.initial.lon-cf.lon)<.01,
     browser:browser.version(),simulatedOnly:true}));
 await page.screenshot({path:'cleve-hill-drone-mobile.png',timeout:10000});
} finally {await browser.close();}
