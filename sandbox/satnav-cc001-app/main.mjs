import {mountSatNav} from '../satnav-wave20-a18/app.mjs';
import {createBrowserGPS} from '../satnav-wave20-a17/browser-gps.mjs';
import {createPublicWalk} from '../satnav-composed-public-walk/compose.mjs';
import {snapshot} from '../satnav-composed-public-walk/vendor/tools/satnav/regional/vedic-snapshot-provider.mjs';
import {createRouteCamera} from './route-camera.mjs';
import {createSatelliteStyle} from '../satnav-wave20-a08/satellite-style.mjs';

const root=document.querySelector('#controls');
let map,app,camera,disposed=false;
function dispose(){if(disposed)return;disposed=true;try{app?.dispose()}finally{camera?.dispose();map?.remove()}}
try{
 if(!isSecureContext||!crypto.subtle)throw Error('A secure browser context is required.');
 const [build,road]=await Promise.all([fetch('./build.json').then(r=>{if(!r.ok)throw Error('Build metadata unavailable');return r.json()}),fetch('./topology.json').then(r=>{if(!r.ok)throw Error('Road snapshot unavailable');return r.arrayBuffer()})]);
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',road)),x=>x.toString(16).padStart(2,'0')).join('');
 if(road.byteLength!==snapshot.bytes||hash!==snapshot.sha256)throw Error('Road snapshot failed verification.');
 if(build.datasetSHA256!==hash||!(/^[a-f0-9]{40}$/.test(build.sourceCommit)))throw Error('Invalid build identity.');
 const topology=JSON.parse(new TextDecoder().decode(road));
 const nodes=new Map(topology.nodes.map(n=>[String(n.id),[n.lon,n.lat]]));
 const features=topology.ways.filter(w=>w.tags?.highway).flatMap(w=>{
  const coordinates=w.nodes.map(id=>nodes.get(String(id)));
  return coordinates.length>=2&&coordinates.every(p=>p?.every(Number.isFinite))?[{type:'Feature',properties:{highway:w.tags.highway},geometry:{type:'LineString',coordinates}}]:[];
 });
 const standard={version:8,sources:{roads:{type:'geojson',data:{type:'FeatureCollection',features},attribution:'© OpenStreetMap contributors · ODbL 1.0'}},layers:[{id:'background',type:'background',paint:{'background-color':'#e9e8e3'}},{id:'roads',type:'line',source:'roads',paint:{'line-color':'#69737d','line-width':3}}]};
 const [w,s,e,n]=snapshot.bbox;
 map=new maplibregl.Map({container:'map',style:standard,center:[(w+e)/2,(s+n)/2],bounds:[[w,s],[e,n]],fitBoundsOptions:{padding:24,duration:0},attributionControl:true});
 camera=createRouteCamera(map,[[w,s],[e,n]]);
 const controller=createPublicWalk({entry:snapshot,fetcher:async(url,options)=>{if(url!==snapshot.url)throw Error('Unexpected topology URL');if(options?.signal?.aborted)throw new DOMException('Aborted','AbortError');return new Response(road.slice(0))}});
 app=mountSatNav(root,{map,makeMarker:kind=>new maplibregl.Marker({color:kind==='destination'?'#eab308':'#2563eb'}),createGPS:callbacks=>createBrowserGPS({geolocation:navigator.geolocation,...callbacks}),entry:snapshot,controller,onCamera:camera.update,buildSha:build.sourceCommit,junctionReady:build.verifiedJunctionRuntime===true});
 const note=document.createElement('p');note.textContent='Bounded Oxford pilot only. Select a mapped road point. Standard road-line map; satellite imagery disabled unless authorisation is documented.';root.append(note);
 if(build.approvedImageryConfig){
  const imagery=createSatelliteStyle(build.approvedImageryConfig);
  const button=document.createElement('button');button.textContent='Satellite';let enabled=false;
  button.onclick=()=>{enabled=!enabled;map.setStyle(enabled?imagery:standard,{diff:false});button.textContent=enabled?'Standard map':'Satellite'};root.append(button);
 }
 window.addEventListener('pagehide',()=>dispose());
 window.addEventListener('pageshow',event=>{if(event.persisted)location.reload()});
}catch(error){dispose();root.textContent='SatNav unavailable: '+String(error.message??error);console.error(error)}
