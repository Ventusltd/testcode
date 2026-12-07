export function checkAdapter(attachRouteLayer) {
 const source='p1-public-walk-route',layer='p1-public-walk-route-line';
 let ready=true,current=null,visible=false,writes=0,checks=0;
 const listeners=new Map();
 const check=(condition,label)=>{if(!condition)throw Error(label);checks++;};
 const map={
  isStyleLoaded:()=>ready,getSource:id=>id===source?current:null,
  getLayer:id=>id===layer&&visible?{}:null,
  addSource(id,o){if(id!==source||current)throw Error('duplicate source');current={data:o.data,setData(d){this.data=d;writes++;}};ready=false;},
  addLayer(o){if(o.id!==layer||!current||visible)throw Error('invalid layer');visible=true;},
  removeLayer(){visible=false;},removeSource(){if(visible)throw Error('layer still present');current=null;},
  on(event,fn){if(!listeners.has(event))listeners.set(event,new Set());listeners.get(event).add(fn);},
  off(event,fn){listeners.get(event)?.delete(fn);}
 };
 const emit=e=>{for(const fn of [...(listeners.get(e)??[])])fn();};
 const route=n=>({type:'LineString',coordinates:[[0,0],[n,0]]});
 const show=n=>current?.data?.geometry?.coordinates?.[1]?.[0]===n;
 const clear=()=>current?.data?.type==='FeatureCollection'&&current.data.features.length===0;
 const a=attachRouteLayer(map);
 check(visible&&current&&clear(),'initial empty layer');
 a.update(route(1));check(show(1),'same-tick route must not be lost while worker busy');
 a.update(route(2));check(show(2),'newest geometry wins while busy');
 a.update(null);check(clear(),'clear while worker busy');
 a.update(route(3));check(show(3),'route restored');
 ready=true;const before=writes;emit('idle');emit('idle');
 check(writes===before,'idle must not cause redundant writes');
 // Simulate style replacement, then update before readiness.
 current=null;visible=false;ready=false;a.update(route(4));
 ready=true;emit('style.load');emit('idle');check(visible&&show(4),'new style receives latest route');
 a.update(null);check(clear(),'clear after style replacement');
 a.dispose();a.dispose();check(!visible&&!current,'idempotent disposal');
 a.update(route(5));ready=true;emit('style.load');emit('idle');
 check(!visible&&!current,'no resurrection after disposal');
 check([...listeners.values()].every(s=>s.size===0),'all listeners removed');
 return checks;
}

import {test} from 'node:test';
import {attachRouteLayer} from '../satnav-composed-public-walk/map-adapter.mjs';
test('independent lifecycle stress contract',()=>{console.log('PASS '+checkAdapter(attachRouteLayer)+' checks');});
