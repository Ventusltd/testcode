// CC-001 / W20-A18. Application wiring only; no new solver, GPS watch or map adapter.
import {createPublicWalk,caution} from '../satnav-composed-public-walk/compose.mjs';
import {attachRouteLayer} from '../satnav-composed-public-walk/map-adapter.mjs';
import {snapshot} from '../satnav-composed-public-walk/vendor/tools/satnav/regional/vedic-snapshot-provider.mjs';

const validPoint=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90;
const goodFix=(fix,now)=>validPoint([fix?.longitude,fix?.latitude])&&Number.isFinite(fix.accuracyM)&&fix.accuracyM>=0&&fix.accuracyM<=30&&Number.isFinite(fix.timestampMs)&&now>=fix.timestampMs&&now-fix.timestampMs<=10000;

// GPS factory contract: ({onFix,onError}) => {start(),stop()}; A17 owns actual watch.
// map and marker factory are supplied by the single-map bootstrap; A08 owns style.
// junctionReady must be set only after independent graph-aware runtime verification.
export function createShell({map,makeMarker,createGPS,entry=snapshot,controller=createPublicWalk({entry}),
 routeLayer=attachRouteLayer(map),onView=()=>{},onCamera=()=>{},now=Date.now,junctionReady=false}){
 let session=0,revision=0,gps=null,fix=null,target=null,route=null,navigating=false,disposed=false;
 let cachedAtStart=-Infinity;
 let locationMarker=null,destinationMarker=null,state='IDLE',message='Enable location, then select a destination.';
 const publish=(s,m,extra={})=>{state=s;message=m;onView({state,message,canLocate:!gps&&!disposed,canPlan:!!target&&goodFix(fix,now())&&state!=='CALCULATING',canStart:!!route&&state==='ROUTE_READY'&&junctionReady&&goodFix(fix,now()),canStop:!!gps||!!route||!!target,canRecover:!!target&&goodFix(fix,now())&&['OFF_ROUTE','UNAVAILABLE'].includes(state),...extra});};
 const putMarker=(marker,kind,p)=>{if(!marker)marker=makeMarker(kind);marker.setLngLat(p).addTo(map);return marker;};
 function clearRoute(){revision++;controller.stop();route=null;navigating=false;cachedAtStart=-Infinity;routeLayer.update(null);onCamera({kind:'clear'});}
 function releaseWatch(){++session;const previous=gps;gps=null;previous?.stop();}
 function invalidateFix(message,observedNow=now()){
  fix=null;locationMarker?.remove();locationMarker=null;
  if(navigating&&route)controller.observe(null,observedNow);
  publish(navigating?'NAVIGATING':state,message);
 }
 function onGPSError(reason){
  invalidateFix('Location unavailable: '+reason);
  if(reason==='permission-denied'){
   releaseWatch();clearRoute();publish('UNAVAILABLE','Location permission denied. Enable again.');
  }
 }
 function onFix(value,observedNow=now()){
  if(!goodFix(value,observedNow)||(navigating&&value.timestampMs<=cachedAtStart)){
   invalidateFix('Waiting for a reliable GPS fix.',observedNow);return;
  }
  fix=value;locationMarker=putMarker(locationMarker,'location',[value.longitude,value.latitude]);
  if(navigating&&route){
   const result=controller.observe(value,observedNow);
   if(result.status==='arrived'){releaseWatch();clearRoute();publish('ARRIVED',result.text);return;}
   if(result.status!=='tracking'){
    if(result.reason==='off route'){clearRoute();publish('OFF_ROUTE','Off route. Recalculate from your current position.');}
    else publish('NAVIGATING','GPS position uncertain. Guidance withheld.');
    return;
   }
   if(!Number.isFinite(result.remainingM)||result.remainingM<0){publish('NAVIGATING','Remaining distance unavailable.');return;}
   publish('NAVIGATING',result.nextInstruction??'Turn instruction unavailable',{remainingM:Math.round(result.remainingM)});
   onCamera({kind:'track',position:[value.longitude,value.latitude],junction:route.coordinates[result.turnIndex]});
  }else if(state==='LOCATING'||state==='IDLE'||state==='STOPPED'||state==='DESTINATION_SELECTED'){
   publish(target?'DESTINATION_SELECTED':'LOCATING',target?'Destination selected. Calculate walking route.':'Location available. Select a destination on the map.');
  }else if(state==='ROUTE_READY')publish(state,junctionReady?'Route ready. Begin navigation.':'Route ready. Turn guidance locked pending junction verification.');
  else publish(state,message);
 }
 function locate(){
  if(disposed||gps)return;
  const token=++session;publish('LOCATING','Requesting browser location.');
  try{
   const adapter=createGPS({onFix:(value,observedNow)=>{if(!disposed&&token===session)onFix(value,observedNow);},onError:reason=>{
    if(!disposed&&token===session)onGPSError(reason);
   }});
   gps=adapter;
   const active=adapter.start();
   if(!active&&gps===adapter){releaseWatch();invalidateFix('Browser location unavailable.');clearRoute();publish('UNAVAILABLE','Browser location could not start. Enable again.');}
   else if(gps===adapter)publish(state,message);
  }catch{releaseWatch();invalidateFix('Browser location could not start.');clearRoute();publish('UNAVAILABLE','Browser location could not start.');}
 }
 function select(p){
  if(disposed||!validPoint(p))return;
  clearRoute();target=p.slice();destinationMarker=putMarker(destinationMarker,'destination',target);
  publish('DESTINATION_SELECTED',goodFix(fix,now())?'Calculate walking route.':'Enable location and wait for reliable GPS.');
 }
 const click=e=>select([e.lngLat.lng,e.lngLat.lat]);
 map.on('click',click);
 async function plan(){
  if(disposed||!target||!goodFix(fix,now()))return;
  clearRoute();const token=revision;const origin=[fix.longitude,fix.latitude],destination=target.slice();
  publish('CALCULATING','Calculating connected walking route.');
  try{
   const result=await controller.plan(origin,destination);
   if(disposed||token!==revision)return;
   if(result.status!=='waiting-gps'||result.geometry?.type!=='LineString'){
    publish('UNAVAILABLE','No connected route available: '+(result.reason??'unknown reason'));return;
   }
   route=result.geometry;routeLayer.update(route);
   publish('ROUTE_READY',junctionReady?'Route ready. Begin navigation.':'Route ready. Turn guidance locked pending junction verification.');
   onCamera({kind:'route',coordinates:route.coordinates});
  }catch{if(!disposed&&token===revision){clearRoute();publish('UNAVAILABLE','Route calculation failed.');}}
 }
 function start(){
  const timestamp=now();
  if(disposed||!route||state!=='ROUTE_READY'||!junctionReady||!goodFix(fix,timestamp))return;
  if(!controller.beginNavigation?.(timestamp)){publish('UNAVAILABLE','Unable to start navigation.');return;}
  cachedAtStart=fix.timestampMs;navigating=true;
  publish('NAVIGATING','Waiting for the next GPS observation.');
 }
 function stop(){
  try{releaseWatch();}finally{
   fix=null;target=null;clearRoute();locationMarker?.remove();destinationMarker?.remove();locationMarker=destinationMarker=null;
   publish('STOPPED','Navigation stopped. Location tracking disabled.');
  }
 }
 function dispose(){if(disposed)return;disposed=true;try{stop();}finally{map.off('click',click);routeLayer.dispose();}}
 publish('IDLE',message);
 return {locate,select,plan,start,stop,recover:plan,dispose};
}

// Host supplies one actual MapLibre map, the verified A08/A17 modules, and the
// immutable ROAD-01 manifest. No silent mock or synthetic imagery fallback.
export function mountSatNav(root,{map,makeMarker,createGPS,entry=snapshot,buildSha='UNVERIFIED',junctionReady=false,controller,onCamera}){
 root.innerHTML='<section class="satnav-controls"><h1>SatNav experimental prototype</h1><p data-build></p><p data-coverage></p><p data-status role="status" aria-live="polite"></p><strong data-distance></strong><div class="satnav-buttons"><button data-locate>Enable location</button><button data-plan>Calculate route</button><button data-start>Begin navigation</button><button data-recover>Recover</button><button data-stop>Stop</button></div><p data-caution></p></section>';
 const q=name=>root.querySelector('[data-'+name+']');
 q('build').textContent='Build: '+buildSha;
 q('coverage').textContent='Road dataset: '+entry.sha256+' | Coverage: '+entry.bbox.join(', ')+' | '+entry.attribution;
 q('caution').textContent=caution;
 const shell=createShell({map,makeMarker,createGPS,entry,junctionReady,controller,onCamera,onView:v=>{
  q('status').textContent=v.state+' — '+v.message;
  q('distance').textContent=Number.isFinite(v.remainingM)?v.remainingM+' m remaining':'';
  for(const [key,allowed] of [['locate',v.canLocate],['plan',v.canPlan],['start',v.canStart],['recover',v.canRecover],['stop',v.canStop]])q(key).disabled=!allowed;
 }});
 for(const key of ['locate','plan','start','recover','stop'])q(key).onclick=()=>shell[key]();
 return {dispose:()=>{shell.dispose();root.replaceChildren();}};
}
