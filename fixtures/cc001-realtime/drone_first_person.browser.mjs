import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright';
const cases=JSON.parse(await readFile(process.argv[2],'utf8')).cases.filter(c=>c.type==='drone-camera');
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']});
await mkdir('first-person',{recursive:true});
try {
 for(const c of cases){
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  try{
   const [lon,lat]=c.start;
   const url=new URL('https://code.globalgrid2050.com/explore-code/pilot/');
   for(const [k,v] of Object.entries({latitude:lat,longitude:lon,source_app:'gridatlas'}))url.searchParams.set(k,v);
   const response=await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:25000});assert.equal(response?.status(),200);
   await page.waitForFunction(()=>window.PILOT?.flyTo&&window.PILOT?.camLL&&window.PILOT?.flying,{},{timeout:30000});
   await page.evaluate(async x=>{
    await window.PILOT.flyTo(x.start[1],x.start[0],{instant:true,dist:0,alt:110,hdg:x.bearingTrue,pitch:-0.16,source:'testcode-first-person'});
   },c);
   await page.waitForTimeout(2200);
   const flight=page.evaluate(async x=>{
    const p=window.PILOT;
    const begun=performance.now();
    await p.flyTo(x.end[1],x.end[0],{instant:false,fast:false,dist:0,alt:110,hdg:x.bearingTrue,pitch:-0.16,duration:x.durationS,source:'testcode-first-person'});
    return {wallMs:performance.now()-begun,finish:p.camLL()};
   },c);
   await delay(c.durationS*450);
   const mid=await page.evaluate(()=>({cam:window.PILOT.camLL(),pitch:window.PILOT.cam.pitch,flying:window.PILOT.flying(),build:document.querySelector('meta[name="pilot-build"]')?.content}));
   assert.equal(mid.flying,true,'capture must be mid-flight');
   assert.ok(mid.pitch>-0.3&&mid.pitch<0.05,'camera must face forwards');
   assert.ok(Math.hypot(mid.cam.lat-lat,mid.cam.lon-lon)>0.00025,'capture must show movement');
   await page.screenshot({path:'first-person/'+c.id+'.png',timeout:10000});
   const finish=await flight;
   assert.ok(Math.hypot(finish.finish.lon-c.end[0],finish.finish.lat-c.end[1])<0.00001);
   const result={case:c.id,mode:'virtual first-person camera',notPhysical:true,viewport:[390,844],mid,finish};
   await writeFile('first-person/'+c.id+'.json',JSON.stringify(result,null,2)+'\n');
   console.log(JSON.stringify(result));
  }finally{await page.close();}
 }
}finally{await browser.close();}
