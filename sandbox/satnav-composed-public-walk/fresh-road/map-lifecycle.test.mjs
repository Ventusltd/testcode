import assert from 'node:assert/strict';
import {test} from 'node:test';
import {attachRouteLayer} from '../map-adapter.mjs';
test('source busy must not drop latest route or clear; style replacement retries once',()=>{
 let loaded=true,src=null,layer=null,writes=0;
 const listeners=new Map();
 const map={isStyleLoaded:()=>loaded,getSource:()=>src,getLayer:()=>layer,
  addSource:(id,x)=>{src={data:x.data,setData(v){writes++;this.data=v}};loaded=false},
  addLayer:(id)=>{layer=id},removeSource:()=>{src=null},removeLayer:()=>{layer=null},
  on:(n,f)=>listeners.set(n,f),off:(n,f)=>{assert.equal(listeners.get(n),f);listeners.delete(n)}};
 const a=attachRouteLayer(map);
 assert.equal(loaded,false);
 const geometry={type:'LineString',coordinates:[[0,0],[0.001,0]]};
 a.update(geometry);assert.deepEqual(src.data.geometry,geometry);
 a.update(null);assert.equal(src.data.features.length,0);
 a.update(geometry);const previousWrites=writes;
 loaded=true;listeners.get('idle')();assert.equal(writes,previousWrites);
 src=null;layer=null;loaded=false;listeners.get('style.load')();
 assert.equal(src,null);loaded=true;listeners.get('idle')();
 assert.deepEqual(src.data.geometry,geometry);assert.ok(layer);
 loaded=true;listeners.get('idle')();assert.equal(writes,previousWrites);
 a.dispose();assert.equal(listeners.size,0);assert.equal(src,null);
 a.update(geometry);assert.equal(src,null);
});
