import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium,webkit} from 'playwright';

const dir=process.argv[2],engine={chromium,webkit}[process.env.PW_ENGINE||'chromium'];
if(!dir||!engine)throw Error('Usage: cottam_airplane.browser.mjs <built-pack-dir>');
const results='cottam-offline-evidence';await mkdir(results,{recursive:true});
let disconnected=false;const lateRequests=[];
const server=createServer(async(req,res)=>{
 if(disconnected){lateRequests.push(req.url);req.socket.destroy();return;}
 const name=req.url==='/index.html'?'index.html':req.url==='/sw.js'?'sw.js':null;
 if(!name){res.writeHead(404).end();return;}
 res.setHeader('Content-Type',name==='index.html'?'text/html; charset=utf-8':'text/javascript; charset=utf-8');
 res.setHeader('Cache-Control','no-store');
 res.end(await readFile(join(dir,name)));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const entry='http://127.0.0.1:'+server.address().port+'/index.html';
const b=await engine.launch();
try {
 const c=await b.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,acceptDownloads:true});
 await c.addInitScript(()=>{
  let emit,id=0;
  Object.defineProperty(navigator,'geolocation',{value:{
   watchPosition(fn){emit=fn;return ++id;},clearWatch(){emit=null;}
  }});
  window.practiceFix=({longitude,latitude,speed})=>emit({coords:{latitude,longitude,accuracy:4,speed},timestamp:Date.now()});
  window.practiceHeading=heading=>{
   const e=new Event('deviceorientation');
   Object.defineProperty(e,'webkitCompassHeading',{value:heading});
   Object.defineProperty(e,'webkitCompassAccuracy',{value:5});
   dispatchEvent(e);
  };
  Object.defineProperty(window,'DeviceOrientationEvent',{value:class{static async requestPermission(){return 'granted';}}});
 });
 let p=await c.newPage();
 await p.goto(entry);
 await p.locator('#save').click();
 await p.waitForFunction(()=>document.querySelector('#cache-status').textContent.startsWith('Downloaded and verified.'));
 await p.waitForFunction(()=>navigator.serviceWorker.controller!==null);
 const baseline=await p.evaluate(()=>[...document.querySelector('#line').points].map(x=>[x.x,x.y]));
 assert.equal(baseline.length,3);
 await p.close();
 // Physically reject all HTTP at the only origin. This page has no external assets.
 // Playwright's setOffline(true) bypassed service workers in Linux WebKit and did
 // not consistently change navigator.onLine in Chromium; neither proves reachability.
 disconnected=true;
 const proofRequest=await c.request.get(entry+'?uncached-control',{timeout:2500}).then(()=>false,()=>true);
 assert.equal(proofRequest,true,'uncached HTTP must fail while the origin is cut');
 assert.equal(lateRequests.filter(x=>x==='/index.html?uncached-control').length,1,'the server must actually see and reject the control request');
 p=await c.newPage();
 const response=await p.goto(entry);
 assert.ok(response?.ok());
 assert.match(await response.headerValue('x-gridatlas-field-cache')??'',/^[a-f0-9]{64}$/);
 assert.deepEqual(await p.evaluate(()=>[...document.querySelector('#line').points].map(x=>[x.x,x.y])),baseline);
 await p.locator('#gps').click();
 await p.evaluate(()=>window.practiceFix({longitude:-0.6854601,latitude:53.347353,speed:1.4}));
 await p.evaluate(()=>window.practiceHeading(212));
 assert.equal(await p.locator('#speed').textContent(),'1.4 m/s');
 assert.equal(await p.locator('#heading').textContent(),'212° mag');
 await p.locator('#note').fill('Simulated site checkpoint');
 await p.locator('#log').click();
 await p.waitForFunction(()=>document.querySelector('#log-status').textContent.startsWith('Saved. 1'));
 await p.screenshot({path:join(results,engine.name()+'-offline.png'),timeout:10000});
 await p.waitForFunction(()=>document.querySelector('#fix').textContent.includes('stale'),{},{timeout:9000});
 assert.equal(await p.locator('#speed').textContent(),'—');
 assert.equal(await p.locator('#heading').textContent(),'—');
 assert.equal(await p.locator('#log').isDisabled(),true);
 await p.close();
 p=await c.newPage();
 const second=await p.goto(entry);
 assert.ok(second?.ok());
 assert.equal(await second.headerValue('x-gridatlas-field-cache'),await response.headerValue('x-gridatlas-field-cache'));
 assert.equal(await p.locator('#log-status').textContent(),'1 checkpoint(s) on this device');
 assert.equal(await p.locator('#speed').textContent(),'—');
 const offlineNotes=await p.evaluate(()=>JSON.parse(localStorage.getItem('gg2050.cottam.field-pack-01.checkpoints')));
 assert.equal(offlineNotes.length,1);
 assert.equal(offlineNotes[0].repdRef,'10914');
 assert.equal(offlineNotes[0].note,'Simulated site checkpoint');
 assert.match(offlineNotes[0].id,/^[0-9a-f-]{36}$/);
 assert.deepEqual(lateRequests.filter(x=>x!=='/sw.js'&&x!=='/favicon.ico'),['/index.html?uncached-control'],'no offline page retrieval; browser maintenance requests also blocked');
 disconnected=false;
 const download=p.waitForEvent('download');await p.locator('#export').click();
 const output=await(await download).path();
 const exported=JSON.parse(await readFile(output,'utf8'));
 assert.deepEqual(exported.notes,offlineNotes);
 console.log(JSON.stringify({engine:engine.name(),airplaneModeReopens:2,cachedRouteVertices:3,simulatedSpeedMps:1.4,
  simulatedCompassDegrees:212,offlineNotes:offlineNotes.length,connectedExport:exported.notes.length,offlineUncachedControlRejected:true,noOfflinePageOriginRequests:true,blockedRequests:lateRequests,staleFixSuppressed:true,scope:'offline saved schematic with simulated sensors; no tiles, physical handset, or cloud sync'}));
} finally {await b.close();server.closeAllConnections();server.close();}
