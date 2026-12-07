import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createRouteFollower} from '../satnav-composed-public-walk/vendor/tools/satnav/line/route-follower.mjs';
import * as maths from '../satnav-composed-public-walk/vendor/tools/satnav/vendor/9698781539e549deaa6ecaa4a2b34610c1f9fd29/vendor/grid-distance-maths/src/geodesy.mjs';
import {present} from '../satnav-composed-public-walk/presentation.mjs';

// Fictional polylines; no real GPS, arrival certification or coverage claim.
// Compare against canonical route length, not direct distance to destination.
function verify(createRouteFollower,maths,present){
 let count=0;const check=(ok,msg)=>{assert.ok(ok,msg);count++};
 const close=(a,b,t=0.001)=>check(Math.abs(a-b)<=t,`${a} != ${b}`);
 const fix=(p,extra={})=>({longitude:p[0],latitude:p[1],accuracyM:2,timestampMs:10000,...extra});
 for(const [x,y] of [[0,0],[-1,51],[10,60]]){
  const points=[[x,y],[x,y+0.002],[x+0.003,y+0.002],[x+0.003,y+0.004]];
  const lengths=points.slice(1).map((p,i)=>maths.distanceKm(...points[i],...p)*1000);
  const total=maths.pathLengthKm(points)*1000;
  const follow=createRouteFollower({type:"LineString",coordinates:points},maths);
  let previous=Infinity,prefix=0;
  for(let i=0;i<lengths.length;i++){
   for(let j=0;j<=20;j++){
    const t=j/20,a=points[i],b=points[i+1],p=a.map((v,k)=>v+(b[k]-v)*t),s=follow(fix(p),10000);
    check(s.status==="ok"&&!s.offRoute,"valid point");
    close(s.totalM,total);close(s.progressM,prefix+t*lengths[i]);
    close(s.remainingM,total-prefix-t*lengths[i]);
    check(s.remainingM<=previous+0.001,"forward monotonic");
    check(s.remainingM>=0,"nonnegative");
    check(present({status:"tracking",kind:"route",remainingM:s.remainingM,nextInstruction:"Continue straight"}).text===`Continue straight · ${Math.round(s.remainingM)} m remaining`,"rounding");
    previous=s.remainingM;
   }
   prefix+=lengths[i];
  }
  close(previous,0);const back=follow(fix(points[0]),10000);close(back.remainingM,total);
  check(follow(fix(points[0],{accuracyM:31}),10000).status==="uncertain","inaccurate");
  check(follow(fix(points[0]),20001).status==="stale","stale");
  check(follow(fix([x-0.01,y]),10000).offRoute,"off-route");
 }
 const eq=createRouteFollower({type:"LineString",coordinates:[[0,0],[0.002,0]]},maths);
 close(eq(fix([0.001,0]),10000).remainingM,6378.137*1000*Math.PI/180*0.001);
 return count;
}
test('canonical remaining distance, progression, rounding and GPS rejection',()=>{
 const n=verify(createRouteFollower,maths,present);
 assert.equal(n,1339);console.log(`PASS ${n} distance assertions`);
});
test('negative control: direct distance substitution must fail',()=>{
 const mutant=(geometry,maths)=>{
  const original=createRouteFollower(geometry,maths);
  return (fix,now)=>{
   const state=original(fix,now);
   if(state.status==="ok")state.remainingM=maths.distanceKm(fix.longitude,fix.latitude,...geometry.coordinates.at(-1))*1000;
   return state;
  };
 };
 assert.throws(()=>verify(mutant,maths,present),{name:'AssertionError'});
});
