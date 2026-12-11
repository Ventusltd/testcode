import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright';
const [caseFile,walkFile,mode]=process.argv.slice(2);
const cases=JSON.parse(await readFile(caseFile,'utf8')).cases;
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']});
await mkdir('realclock-evidence',{recursive:true});
const records=[];
try{
 for(const c of cases.filter(x=>mode==='walk'?x.type==='synthetic-gps':x.type==='drone-camera')){
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  try{
   if(c.type==='drone-camera'){
    const [lon,lat]=c.start;
    const url=new URL('https://code.globalgrid2050.com/explore-code/pilot/');
    for(const [k,v] of Object.entries({latitude:lat,longitude:lon,source_app:'gridatlas'}))url.searchParams.set(k,v);
    const res=await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:25000});assert.equal(res?.status(),200);
    await page.waitForFunction(()=>window.PILOT?.flyTo&&window.PILOT?.camLL,{},{timeout:30000});
    const obs=await page.evaluate(async x=>{
      const p=window.PILOT;
      await p.flyTo(x.start[1],x.start[0],{instant:true,dist:0,alt:250,source:'testcode-simulated'});
      const begin=performance.now();
      await p.flyTo(x.end[1],x.end[0],{instant:false,fast:false,dist:0,alt:250,duration:x.durationS,source:'testcode-simulated'});
      const end=p.camLL();
      return {elapsedMs:performance.now()-begin,arrived:[end.lon,end.lat],
              pilotBuild:document.querySelector('meta[name="pilot-build"]')?.content};
    },c);
    assert.ok(obs.elapsedMs>=c.durationS*950,'virtual leg finished too quickly');
    assert.ok(Math.hypot(obs.arrived[0]-c.end[0],obs.arrived[1]-c.end[1])<.00001,'virtual arrival mismatch');
    records.push({id:c.id,clock:'wall',source:c.type,nominalMeanKmH:c.nominalMeanKmH,...obs});
   }else{
    await page.addInitScript(()=>{
     let i=0;
     const ws=new Map();
     Object.defineProperty(navigator,'geolocation',{value:{watchPosition(fn){ws.set(++i,fn);return i;},clearWatch(n){ws.delete(n);}}});
     window.realtimeWatchCount=()=>ws.size;
     window.pushReplayFix=p=>{for(const f of ws.values())f({
       coords:{longitude:p.longitude,latitude:p.latitude,accuracy:4,speed:p.speedMps,heading:p.headingTrue},timestamp:Date.now()
     });};
     window.DeviceOrientationEvent=class{static async requestPermission(){return 'granted';}};
    });
    await page.goto('http://127.0.0.1:8873/atlas/v/satnav-rn126/?routing-pilot=oxford',{waitUntil:'domcontentloaded'});
    await page.locator('#speed-toggle').waitFor({state:'attached',timeout:45000});
    await page.locator('#satnav-toggle').click();
    await page.locator('#speed-walking').click();
    await page.locator('#speed-toggle').click();
    await page.waitForFunction(()=>window.__GRIDATLAS_V9_MAP__?.isStyleLoaded(),{},{timeout:30000});
    await page.evaluate(g=>{
      const map=window.__GRIDATLAS_V9_MAP__;
      map.addSource('testcode-wall-walk',{type:'geojson',data:{type:'Feature',properties:{},geometry:g}});
      map.addLayer({id:'testcode-wall-walk',type:'line',source:'testcode-wall-walk',paint:{'line-width':4,'line-color':'#73f6ff'}});
    },c.geometry);
    const walk=JSON.parse(await readFile(walkFile,'utf8')), observations=walk.observations;
    assert.equal(observations.at(-1).timeMs,c.durationS*1000);
    const started=performance.now();let speed,watchCount,elapsed;
    for(let i=0;i<observations.length;i++){
     const p=observations[i];await delay(Math.max(0,started+p.timeMs-performance.now()));
     await page.evaluate(p=>window.pushReplayFix(p),p);
     if(i===10){
       speed=await page.locator('#speed-value').innerText();
       assert.equal(speed,'5.0');
       watchCount=await page.evaluate(()=>window.realtimeWatchCount());
       assert.equal(watchCount,1);
       await page.screenshot({path:'realclock-evidence/london-walking-in-motion.png'});
     }
    }
    elapsed=performance.now()-started;
    assert.ok(elapsed>=observations.at(-1).timeMs-100);
    records.push({id:c.id,clock:'wall',source:c.type,elapsedMs:elapsed,observations:observations.length,
                  displayedKmH:speed,watchCount,route:'injected verified offline road line; not live turn-by-turn'});
   }
   await page.screenshot({path:'realclock-evidence/'+c.id+'.png',timeout:10000});
   console.log(JSON.stringify(records.at(-1)));
   await writeFile('realclock-evidence/receipt.json',JSON.stringify({browser:browser.version(),cases:records},null,2)+'\n');
  }finally{await page.close();}
 }
} finally {await browser.close();}
