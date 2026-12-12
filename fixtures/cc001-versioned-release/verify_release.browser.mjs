import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium,webkit} from 'playwright';

const entry='http://127.0.0.1:8873/atlas/v/202612120039/?routing-pilot=cc001';
// Independently reproduced from federation a9e6816c7a20: 84,762 mm, genuine bend.
const origin=[-1.2904682,51.7454735],bend=[-1.2900263,51.7450674],target=[-1.2903885,51.7449124];
await mkdir('testcode-walk-dial-evidence',{recursive:true});
const engines={chromium,webkit};
const selected=process.env.PW_ENGINE?[engines[process.env.PW_ENGINE]]:[chromium,webkit];
for(const engine of selected){
 const browser=await engine.launch(engine===chromium?{args:['--enable-unsafe-swiftshader']}:{});
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 page.on('pageerror',e=>console.error('pageerror:',e.message));
 page.on('requestfailed',r=>console.error('requestfailed:',r.url(),r.failure()?.errorText));
 try{
  await page.addInitScript(()=>{
   let id=0;const watches=new Map();
   Object.defineProperty(navigator,'geolocation',{value:{watchPosition(fn){watches.set(++id,fn);return id;},clearWatch(i){watches.delete(i);}}});
   window.testWatchCount=()=>watches.size;
   window.testFix=([longitude,latitude],speed=5/3.6)=>{for(const f of watches.values())f({coords:{longitude,latitude,accuracy:4,speed,heading:180},timestamp:Date.now()});};
   window.DeviceOrientationEvent=class{static async requestPermission(){return 'granted';}};
  });
  await page.goto(entry,{waitUntil:'domcontentloaded'});
  await page.locator('#speed-toggle').waitFor({state:'attached',timeout:45000});
  const menu=await page.waitForFunction(()=>window.__GRIDATLAS_MODULES__?.menuBar?.inspect()?.complete);
  assert.equal(await menu.jsonValue(),true);
  assert.equal(await page.evaluate(()=>document.documentElement.dataset.gridatlasGeneration),'202612120039');
  await page.locator('#satnav-toggle').click();
  await page.locator('#speed-walking').click();
  await page.locator('#speed-toggle').click();
  await page.waitForFunction(()=>window.testWatchCount()===1);
  await page.evaluate(origin=>window.testFix(origin),origin);
  await page.waitForFunction(()=>document.querySelector('#speed-value')?.textContent==='5.0');
  await page.evaluate(target=>document.querySelector('#satnav-compact').satnavSurvey.setDestination(target),target);
  await page.locator('#satnav-toggle').click();
  // Speedometer units and the SatNav route mode are independent controls.
  await page.locator('#satnav-walk-mode').selectOption('walking');
  assert.equal(await page.locator('#satnav-walk-mode').inputValue(),'walking');
  await page.locator('#satnav-walk-start').click();
  let push=setInterval(()=>page.evaluate(origin=>window.testFix(origin),origin).catch(()=>{}),1500);
  try{
   await page.waitForFunction(()=>{
    const api=document.querySelector('#satnav-compact')?.satnavSurvey;
    const route=api?.getMap()?.getSource('satnav-active-walking-route')?.serialize()?.data?.features?.[0];
    return route?.properties?.kind==='regional-route' && route.geometry.coordinates.length>2 &&
      document.querySelector('#satnav-walk-guidance')?.textContent.startsWith('Turn right in 54 m · Walking · mapped distance · CC-001 walking pilot');
   },{},{timeout:70000});
  }catch(error){
   console.error('Walking state:', await page.locator('#satnav-walk-guidance').textContent());
   console.error('Route source:',await page.evaluate(()=>{const map=document.querySelector('#satnav-compact')?.satnavSurvey?.getMap();const source=map?.getSource('satnav-active-walking-route');return {present:!!source,kind:source?.serialize()?.data?.features?.[0]?.properties?.kind};}));
   await page.screenshot({path:'testcode-walk-dial-evidence/'+engine.name()+'-failed.png',timeout:10000}).catch(()=>{});
   throw error;
  }finally{clearInterval(push);}
  assert.equal(await page.locator('#satnav-walk-mode').evaluate(el=>getComputedStyle(el).appearance),'none');
  await page.screenshot({path:'testcode-walk-dial-evidence/'+engine.name()+'-instruction.png',timeout:10000});
  await page.evaluate(()=>document.querySelector('#satnav-compact').satnavSurvey.setPanelOpen(false));
  assert.equal(await page.locator('#speed-card').isVisible(),true);
  const proof=await page.evaluate(()=>{
   const route=document.querySelector('#satnav-compact').satnavSurvey.getMap().getSource('satnav-active-walking-route').serialize().data.features[0];
   return {coords:route.geometry.coordinates,length:route.geometry.coordinates.length,first:route.geometry.coordinates[0],last:route.geometry.coordinates.at(-1),
     speed:document.querySelector('#speed-value').textContent,watches:window.testWatchCount()};
  });
  assert.equal(proof.watches,1);assert.equal(proof.speed,'5.0');assert.ok(proof.length>2);
  assert.deepEqual(proof.coords,[origin,bend,target]);
  assert.ok(Math.hypot(proof.first[0]-origin[0],proof.first[1]-origin[1])<.00015);
  assert.ok(Math.hypot(proof.last[0]-target[0],proof.last[1]-target[1])<.00015);
  // Check the visible native route, not just what its GeoJSON source contains.
  let green=0, frame;
  for(let trial=0;trial<7&&green<60;trial++){
   await page.evaluate(origin=>window.testFix(origin),origin);
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   frame=await page.screenshot({timeout:10000});
   green=await page.evaluate(async b64=>{
     const img=new Image(); img.src='data:image/png;base64,'+b64; await img.decode();
     const canvas=document.createElement('canvas');canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
     const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
     const px=ctx.getImageData(0,0,canvas.width,canvas.height).data; let count=0;
     for(let p=0;p<px.length;p+=4)
       if(Math.abs(px[p]-119)<=10&&Math.abs(px[p+1]-237)<=10&&Math.abs(px[p+2]-145)<=10)count++;
     return count;
   },frame.toString('base64'));
   if(green<60)await new Promise(r=>setTimeout(r,180));
  }
  await writeFile('testcode-walk-dial-evidence/'+engine.name()+'.png',frame);
  assert.ok(green>=60,`Expected visible green route on native map, got ${green} pixels`);
  const needle=()=>page.locator('#speed-needle').evaluate(el=>el.style.transform);
  async function measure(sample, mode){
   await page.evaluate(({origin,speed})=>window.testFix(origin,speed),{origin,speed:sample});
   const angle=await needle();
   const modeInput=page.locator('#satnav-walk-mode');
   for(const unit of ['km/h','mph','m/s']){
    const n=sample*({'km/h':3.6,mph:3600/1609.344,'m/s':1}[unit]);
    assert.equal(await page.locator('#speed-unit').textContent(),unit);
    assert.equal(await page.locator('#speed-value').textContent(),n.toFixed(Math.round(n*10)<100?1:0));
    assert.equal(await needle(),angle);
    assert.equal(await modeInput.inputValue(),mode);
    assert.equal(await page.evaluate(()=>window.testWatchCount()),1);
    await page.locator('#speed-face').click();
   }
  }
  await measure(3.3,'walking'); // Jogging speed: pedestrian guidance is unchanged.
  await page.locator('#satnav-toggle').click();
  await page.locator('#satnav-walk-mode').selectOption('direct');
  await page.evaluate(()=>document.querySelector('#satnav-compact').satnavSurvey.setPanelOpen(false));
  await measure(6,'direct'); // Cycling-speed measurement only.
  await measure(2,'direct'); // An off-network fix requires no road match for the dial.
  await page.locator('#speed-face').click();
  await page.locator('#speed-face').click();
  assert.equal(await page.evaluate(()=>localStorage.getItem('gridatlas.speed.unit')),'m/s');
  console.log(JSON.stringify({engine:engine.name(),...proof,green,unitCases:9,scope:'real Oxford walking junction, right turn cue, simulated GPS; not reroute or physical device'}));
 }finally{await browser.close();}
}
