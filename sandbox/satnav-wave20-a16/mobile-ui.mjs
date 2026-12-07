// W20-A16: UI only; one injected map, GPS adapter, route controller and layer.
export function mountMobileSatNav({root,map,controller,routeLayer,gps,createMarker,now=Date.now,junctionAware=false}) {
  if (!root || !map || !controller || !routeLayer || !gps || !createMarker) throw Error('Missing application dependency');
  root.innerHTML = `<section aria-label="SatNav experimental prototype" style="box-sizing:border-box;padding:10px;background:#101820;color:#fff;font:16px system-ui;border-radius:10px">
<h2 style="font-size:16px;margin:0 0 6px">SatNav experimental prototype</h2>
<div data-status role="status" aria-live="polite"></div><strong data-turn style="display:block;font-size:24px"></strong>
<div data-distance></div><div data-target></div>
<div style="display:flex;flex-wrap:wrap;gap:6px;margin:8px 0">
${[['locate','Enable GPS'],['calculate','Calculate'],['start','Start'],['recover','Recover'],['stop','Stop']].map(([k,v])=>`<button type="button" data-${k} style="min-height:44px;min-width:72px">${v}</button>`).join('')}
</div><small>Experimental guidance. Check signs, crossings, local conditions and access restrictions. Your movements are not recorded by this interface.</small></section>`;
  const el=key=>root.querySelector(`[data-${key}]`);
  const btn=Object.fromEntries(['locate','calculate','start','recover','stop'].map(k=>[k,el(k)]));
  let state='IDLE',detail='Enable GPS and select a destination on the map.',fix=null,target=null,active=false,disposed=false,revision=0,gpsEpoch=0,positionMarker=null,targetMarker=null,turn='',distance='';
  const validCoord=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90;
  function credible(f,t=now()) {return validCoord([f?.longitude,f?.latitude])&&Number.isFinite(f.accuracyM)&&f.accuracyM>=0&&f.accuracyM<=30&&Number.isFinite(f.timestampMs)&&t>=f.timestampMs&&t-f.timestampMs<=10000;}
  function render() {
    el('status').textContent=`${state}: ${detail}`;
    el('turn').textContent=turn; el('distance').textContent=distance;
    el('target').textContent=target?'Destination selected':'Tap the map to select a destination';
    btn.locate.disabled=active||disposed;
    btn.calculate.disabled=disposed||!active||!fix||!target||state==='CALCULATING'||state==='NAVIGATING';
    btn.start.disabled=disposed||state!=='ROUTE_READY';
    btn.recover.disabled=disposed||!active||!fix||!target||!['OFF_ROUTE','UNAVAILABLE'].includes(state);
    btn.stop.disabled=disposed||(!active&&['IDLE','STOPPED'].includes(state));
  }
  function transition(s,d){state=s;detail=d;turn='';distance='';render();}
  function clearRoute(){revision++;controller.stop();routeLayer.update(null);}
  function removeMarker(marker){marker?.remove();}
  function setMarker(kind,p){let m=kind==='position'?positionMarker:targetMarker;if(!m){m=createMarker(kind,p);if(kind==='position')positionMarker=m;else targetMarker=m;}else m.setLngLat(p);}
  function select(event){
    if(disposed)return;
    const p=[event?.lngLat?.lng,event?.lngLat?.lat];if(!validCoord(p))return;
    clearRoute();target=p;setMarker('destination',p);transition('DESTINATION_SELECTED',active&&fix?'Calculate a walking route.':'Waiting for a credible GPS fix.');
  }
  function track(f){
    const view=controller.observe(f,now());
    if(view?.status==='arrived'){transition('ARRIVED','Controller reports arrival.');return;}
    if(view?.status!=='tracking'){
      transition(view?.reason==='off route'?'OFF_ROUTE':'UNAVAILABLE',view?.reason==='off route'?'Off route. Recover using your current position.':'Position or guidance unavailable.');return;
    }
    state='NAVIGATING';detail='Follow the route and check actual conditions.';
    distance=Number.isFinite(view.remainingM)&&view.remainingM>=0?`${Math.round(view.remainingM)} m remaining`:'Remaining distance unavailable';
    turn=junctionAware&&typeof view.nextInstruction==='string'?view.nextInstruction:'Junction instruction unavailable';
    render();
  }
  function onFix(f,epoch){
    if(disposed||!active||epoch!==gpsEpoch)return;
    if(!credible(f)){fix=null;if(state==='NAVIGATING'||state==='OFF_ROUTE')transition('UNAVAILABLE','Waiting for a credible GPS fix.');else{detail='Waiting for a credible GPS fix.';render();}return;}
    fix=f;setMarker('position',[f.longitude,f.latitude]);
    if(state==='NAVIGATING')track(f);
    else if(state==='LOCATING'||state==='IDLE'||state==='STOPPED')transition(target?'DESTINATION_SELECTED':'LOCATING',target?'Calculate a walking route.':'GPS ready. Tap the map to select a destination.');
    else render();
  }
  function stop(){
    if(disposed)return;
    gpsEpoch++;active=false;gps.stop();fix=null;clearRoute();removeMarker(positionMarker);positionMarker=null;transition('STOPPED','GPS and route stopped.');
  }
  function locate(){
    if(active||disposed)return;
    active=true;const epoch=++gpsEpoch;transition('LOCATING','Requesting browser location.');
    try{gps.start(f=>onFix(f,epoch),error=>{if(disposed||!active||epoch!==gpsEpoch)return;stop();transition('UNAVAILABLE',error?.code===1?'Location permission denied.':'Browser location unavailable.');});}
    catch{stop();transition('UNAVAILABLE','Browser location unavailable.');}
  }
  async function calculate(){
    if(disposed||!active||!target||!credible(fix)){fix=null;transition('UNAVAILABLE','A fresh, credible GPS position and destination are required.');return;}
    clearRoute();const id=revision;const origin=[fix.longitude,fix.latitude],destination=target.slice();transition('CALCULATING','Calculating local walking route.');
    try{
      const result=await controller.plan(origin,destination);
      if(disposed||id!==revision)return;
      if(result?.status!=='waiting-gps'||result.geometry?.type!=='LineString'){transition('UNAVAILABLE',`Route unavailable: ${result?.reason??'no connected route'}`);return;}
      routeLayer.update(result.geometry);transition('ROUTE_READY','Route ready. Start walking navigation.');
    }catch{if(!disposed&&id===revision)transition('UNAVAILABLE','Route calculation failed.');}
  }
  function start(){
    if(disposed||state!=='ROUTE_READY')return;
    if(!credible(fix)){transition('UNAVAILABLE','Waiting for a fresh GPS fix.');return;}
    transition('NAVIGATING','Walking navigation active.');track(fix);
  }
  const handlers={locate,calculate,start,recover:calculate,stop};
  for(const [k,h] of Object.entries(handlers))btn[k].addEventListener('click',h);
  map.on('click',select);render();
  return {getState:()=>state,dispose(){if(disposed)return;stop();disposed=true;map.off('click',select);for(const [k,h] of Object.entries(handlers))btn[k].removeEventListener('click',h);removeMarker(targetMarker);targetMarker=null;routeLayer.dispose();root.replaceChildren();}};
}
