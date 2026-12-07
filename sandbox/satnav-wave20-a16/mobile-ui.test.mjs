import {mountMobileSatNav} from './mobile-ui.mjs';
async function runUIControls(mount) {
  let count=0;
  function check(ok,msg){if(!ok)throw Error(msg);count++;}
  const nodes=new Map();
  const root={innerHTML:'',querySelector(k){if(!nodes.has(k))nodes.set(k,{textContent:'',disabled:false,addEventListener(_,h){this.handler=h},removeEventListener(){this.handler=null}});return nodes.get(k)},replaceChildren(){this.innerHTML=''}};
  const node=k=>root.querySelector(`[data-${k}]`);
  let select,fixCallback,errorCallback,starts=0,stops=0,clears=0,shown=0,disposed=0,markerCount=0,removed=0,observes=0,routeStops=0;
  let currentTime=100000,planResult,tracking={status:'tracking',remainingM:810,nextInstruction:'Turn right'};
  const geometry={type:'LineString',coordinates:[[0,51],[0.001,51]]};
  const map={on(event,h){check(event==='click','map event');select=h;},off(event,h){check(h===select,'same map callback removed');select=null;}};
  const controller={stop(){routeStops++},plan(){return planResult??Promise.resolve({status:'waiting-gps',geometry})},observe(){observes++;return tracking}};
  const layer={update(g){if(g)shown++;else clears++;},dispose(){disposed++}};
  const gps={start(f,e){starts++;fixCallback=f;errorCallback=e;},stop(){stops++}};
  const marker=()=>{markerCount++;return {setLngLat(){},remove(){removed++}}};
  const ui=mount({root,map,controller,routeLayer:layer,gps,createMarker:marker,now:()=>currentTime});
  const click=k=>node(k).handler();
  const send=(accuracy=5,time=currentTime)=>fixCallback({longitude:0,latitude:51,accuracyM:accuracy,timestampMs:time});
  check(ui.getState()==='IDLE','idle');check(node('start').disabled,'start disabled');
  click('locate');click('locate');check(starts===1,'one GPS start');
  send(45);check(node('calculate').disabled,'bad fix blocks route');
  select({lngLat:{lng:0.001,lat:51}});check(markerCount===1,'destination marker');
  send();check(!node('calculate').disabled,'valid location and destination');
  await click('calculate');check(ui.getState()==='ROUTE_READY'&&shown===1,'route ready and visible');
  click('start');check(ui.getState()==='NAVIGATING'&&observes===1,'start invokes follower');
  check(node('distance').textContent==='810 m remaining','canonical distance only');
  check(node('turn').textContent==='Junction instruction unavailable','geometry-only instructions not exposed');
  tracking={status:'unavailable',reason:'off route'};send();check(ui.getState()==='OFF_ROUTE','off-route explicit');
  check(!node('recover').disabled,'recover enabled');await click('recover');check(ui.getState()==='ROUTE_READY','recover replans');
  let resolve;planResult=new Promise(r=>resolve=r);const p=click('calculate');select({lngLat:{lng:0.002,lat:51}});const priorShown=shown;resolve({status:'waiting-gps',geometry});await p;check(shown===priorShown&&ui.getState()==='DESTINATION_SELECTED','late route not displayed');
  planResult=null;await click('calculate');const lateFix=fixCallback;click('stop');check(ui.getState()==='STOPPED'&&stops===1,'stop clears GPS');check(clears>=4,'route cleared');const before=observes;lateFix({longitude:0,latitude:51,accuracyM:5,timestampMs:currentTime});check(observes===before&&ui.getState()==='STOPPED','late GPS ignored');
  click('locate');errorCallback({code:1});check(ui.getState()==='UNAVAILABLE'&&node('status').textContent.includes('denied'),'permission denial visible');
  ui.dispose();ui.dispose();check(disposed===1&&select===null,'dispose idempotent');check(routeStops>0&&removed>=2,'route and markers released');
  return count;
}
console.log('Mobile UI synthetic controls:', await runUIControls(mountMobileSatNav));
