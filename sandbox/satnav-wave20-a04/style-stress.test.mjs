import assert from 'node:assert/strict';
import {test} from 'node:test';
import {pathToFileURL} from 'node:url';
const {attachRouteLayer}=await import(process.env.ADAPTER_PATH ? pathToFileURL(process.env.ADAPTER_PATH).href : '../satnav-composed-public-walk/map-adapter.mjs');
const SID='p1-public-walk-route', LID='p1-public-walk-route-line';
const line=n=>({type:'LineString',coordinates:[[0,0],[n/1e6,0]]});
const expected=g=>g?{type:'Feature',properties:{},geometry:g}:{type:'FeatureCollection',features:[]};
function rig(){
  let src=null,layer=null,mutable=true,loaded=true,writes=0;
  const listeners=new Map();
  const emit=e=>{for(const f of [...(listeners.get(e)||[])])f();};
  const map={isStyleLoaded:()=>loaded,getSource:id=>id===SID?src:null,getLayer:id=>id===LID?layer:null,
    addSource(id,o){assert.equal(id,SID);assert.ok(mutable&&!src);src={data:structuredClone(o.data),setData(d){assert.equal(this,src);this.data=structuredClone(d);writes++;loaded=false;}};loaded=false;},
    addLayer(o){assert.equal(o.id,LID);assert.equal(o.source,SID);assert.ok(mutable&&src&&!layer);layer=o;},
    removeLayer(id){assert.equal(id,LID);layer=null;},
    removeSource(id){assert.equal(id,SID);assert.equal(layer,null);src=null;},
    on(e,f){if(!listeners.has(e))listeners.set(e,new Set());listeners.get(e).add(f);},
    off(e,f){listeners.get(e)?.delete(f);}};
  return {map,replace(){src=null;layer=null;mutable=false;loaded=false;},style(){mutable=true;emit('style.load');},settle(){mutable=true;loaded=true;emit('idle');},
    check(g){assert.ok(src&&layer);assert.deepEqual(src.data,expected(g));},absent(){assert.equal(src,null);assert.equal(layer,null);},
    sourceCheck(g){if(src)assert.deepEqual(src.data,expected(g));},writes:()=>writes,listenerCount:()=>[...listeners.values()].reduce((a,s)=>a+s.size,0)};
}
for(let seed=1;seed<=20;seed++)test(`style stress seed ${seed}: 100 replacements`,()=>{
  let x=seed,latest=null;
  const next=()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x;};
  const r=rig(),a=attachRouteLayer(r.map);r.settle();r.check(null);
  const update=()=>{latest=next()%4===0?null:line(next()%100000+1);a.update(latest);r.sourceCheck(latest);};
  for(let i=0;i<100;i++){
    update();update();r.replace();r.absent();update();update();
    if(next()%3===0){r.replace();update();}
    r.style();update();update();r.settle();r.check(latest);
    const before=r.writes();r.settle();r.settle();assert.equal(r.writes(),before);
  }
  r.replace();update();a.dispose();a.dispose();assert.equal(r.listenerCount(),0);
  r.style();r.settle();a.update(line(1));r.absent();
});
