import test from 'node:test';import assert from 'node:assert/strict';import {createRouteCamera} from './route-camera.mjs';
test('route fits current viewport, tracking follows only when necessary, manual movement persists and new route resets it',()=>{
 let pending,resize,disconnect=false,handlers=new Map(),fits=[],resizes=0,width=400,height=260,visible=true;
 const map={on:(n,f)=>handlers.set(n,f),off:n=>handlers.delete(n),getContainer:()=>({}),getCanvas:()=>({clientWidth:width,clientHeight:height}),resize:()=>resizes++,project:p=>({x:visible?100:-50,y:100}),fitBounds:(bounds,options)=>fits.push({bounds,options})};
 const camera=createRouteCamera(map,[[0,0],[1,1]],{observe:f=>{resize=f;return {observe(){},disconnect(){disconnect=true}}},schedule:f=>{pending=f;return 1},cancel:()=>{pending=null}});
 const flush=()=>{const f=pending;pending=null;f?.()};flush();assert.equal(fits.length,1);
 camera.update({kind:'route',coordinates:[[1,2],[3,4],[2,0]]});flush();assert.deepEqual(fits.at(-1).bounds,[[1,0],[3,4]]);
 camera.update({kind:'track',position:[1,2],junction:[3,4]});flush();assert.equal(fits.length,2);
 visible=false;camera.update({kind:'track',position:[1,2],junction:[3,4]});flush();assert.equal(fits.length,3);
 handlers.get('dragstart')({originalEvent:{}});camera.update({kind:'track',position:[2,2],junction:[3,4]});flush();assert.equal(fits.length,3);
 width=260;height=400;resize();flush();assert.equal(fits.length,3);assert.ok(resizes>=5);
 camera.update({kind:'route',coordinates:[[1,2],[3,4]]});flush();assert.equal(fits.length,4);
 camera.dispose();assert.ok(disconnect);assert.equal(handlers.size,0);
});
