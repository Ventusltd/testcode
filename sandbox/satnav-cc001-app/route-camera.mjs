// Camera presentation only; no new GPS watch, map or routing decisions.
// Map container is the actual available viewport (controls occupy separate grid cells).
export function createRouteCamera(map,coverage,{observe=callback=>new ResizeObserver(callback),schedule=callback=>requestAnimationFrame(callback),cancel=id=>cancelAnimationFrame(id)}={}){
 let points=coverage,kind='coverage',manual=false,pending=null,disposed=false,force=true;
 const manualMove=e=>{if(e.originalEvent)manual=true;};
 const events=['dragstart','zoomstart','rotatestart','pitchstart'];
 for(const event of events)map.on(event,manualMove);
 function render(){
  pending=null;if(disposed)return;
  map.resize();
  if(manual||!points?.length)return;
  const canvas=map.getCanvas(),w=canvas.clientWidth,h=canvas.clientHeight;
  if(w<80||h<80)return;
  const pad=Math.min(36,Math.floor(Math.min(w,h)/5));
  const safe=points.every(p=>{const q=map.project(p);return q.x>=pad&&q.y>=pad&&q.x<=w-pad&&q.y<=h-pad;});
  if(!force&&safe)return;
  force=false;
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  map.fitBounds([[Math.min(...xs),Math.min(...ys)],[Math.max(...xs),Math.max(...ys)]],{padding:pad,duration:0,maxZoom:18});
 }
 function request(){if(!disposed&&pending===null)pending=schedule(render);}
 const observer=observe(request);observer.observe(map.getContainer());request();
 function update(event){
  if(event.kind==='clear'){points=null;kind='none';return;}
  if(event.kind==='route'){kind='route';points=event.coordinates;manual=false;force=true;request();return;}
  if(event.kind==='track'&&event.junction){kind='track';points=[event.position,event.junction];request();}
 }
 function dispose(){disposed=true;observer.disconnect();if(pending!==null)cancel(pending);for(const event of events)map.off(event,manualMove);}
 return {update,dispose};
}
