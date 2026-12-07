import assert from 'node:assert/strict';
import {test} from 'node:test';
import {attachRouteLayer} from '../satnav-composed-public-walk/map-adapter.mjs';

const S='p1-public-walk-route', L='p1-public-walk-route-line';
const line=n=>({type:'LineString',coordinates:[[0,0],[n/1000,0]]});
function fixture(ready=true){
  let src=null,layer=null,mutations=0;
  const listeners=new Map();
  const api={
    isStyleLoaded:()=>ready,
    getSource:id=>id===S?src:null,
    getLayer:id=>id===L?layer:null,
    addSource(id,{data}){assert.equal(id,S);assert.equal(src,null);mutations++;src={data,setData(d){mutations++;this.data=d;}};},
    addLayer(o){assert.equal(o.id,L);assert.equal(o.source,S);assert.ok(src);assert.equal(layer,null);mutations++;layer=o;},
    removeLayer(id){assert.equal(id,L);assert.ok(layer);mutations++;layer=null;},
    removeSource(id){assert.equal(id,S);assert.equal(layer,null);assert.ok(src);mutations++;src=null;},
    on(n,f){if(!listeners.has(n))listeners.set(n,new Set());listeners.get(n).add(f);},
    off(n,f){assert.ok(listeners.get(n)?.delete(f),'must remove exact registered callback');}
  };
  return {api,ready(v){ready=v;},capture:()=>[...listeners.values()].flatMap(s=>[...s]),count:()=>[...listeners.values()].reduce((n,s)=>n+s.size,0),snapshot:()=>({src,layer,mutations}),emit(n){for(const f of [...(listeners.get(n)??[])])f();}};
}
test('dispose before first style is ready, including already queued callbacks',()=>{
  const f=fixture(false),a=attachRouteLayer(f.api);
  const queued=f.capture();assert.equal(queued.length,2);
  a.update(line(1));a.dispose();a.dispose();
  f.ready(true);a.update(line(2));
  for(const cb of queued)cb();
  f.emit('style.load');f.emit('idle');
  assert.equal(f.count(),0);
  assert.deepEqual(f.snapshot(),{src:null,layer:null,mutations:0});
});
test('old queued callbacks cannot mutate or clear a successor on the same map',()=>{
  const f=fixture(),a=attachRouteLayer(f.api);a.update(line(1));
  const queued=f.capture();a.dispose();
  assert.equal(f.count(),0);
  const next=attachRouteLayer(f.api);next.update(line(2));
  const before=f.snapshot();
  a.update(null);a.update(line(3));a.dispose();
  for(const cb of queued)cb();
  assert.deepEqual(f.snapshot(),before);
  assert.deepEqual(f.snapshot().src.data.geometry,line(2));
  assert.equal(f.count(),2);
  next.dispose();assert.equal(f.count(),0);
  assert.equal(f.snapshot().src,null);assert.equal(f.snapshot().layer,null);
});
test('100 sequential route lifetimes do not leak listeners or resurrect old routes',()=>{
  const f=fixture(),stale=[];
  for(let n=1;n<=100;n++){
    const a=attachRouteLayer(f.api);
    a.update(line(n));a.update(null);a.update(line(n));
    const s=f.snapshot();
    assert.deepEqual(s.src.data.geometry,line(n));
    for(const cb of stale)cb();
    assert.equal(f.snapshot().mutations,s.mutations);
    assert.equal(f.count(),2);
    stale.push(...f.capture());
    a.dispose();
    assert.equal(f.count(),0);
    assert.equal(f.snapshot().src,null);assert.equal(f.snapshot().layer,null);
  }
  const before=f.snapshot();
  for(const cb of stale)cb();
  assert.deepEqual(f.snapshot(),before);
});
