import {describeWalk} from './instructions.mjs';
// Fictional, already validated test route. Diagram units are not coordinates.
const points=[[20,140],[120,140],[120,60],[230,60]];
const segments=[
 {lengthMm:100000,startBearing:90,endBearing:90,kind:'road'},
 {lengthMm:80000,startBearing:0,endBearing:0,kind:'footpath'},
 {lengthMm:110000,startBearing:90,endBearing:90,kind:'road'}];
const junctions=['junction','junction'];
export function fixture(connected=true) {
 if(connected!==true) return {status:'unavailable',points:[],maneuvers:[],totalMm:null};
 const out=describeWalk({segments,junctions});
 return {...out,points:points.map(p=>[...p])};
}
export function view(route,index) {
 if(!route||route.status!=='candidate'||!Number.isInteger(index)||index<0||index>=route.maneuvers.length)
   return {status:'unavailable',instruction:'Mapped route unavailable',remainingM:null};
 const step=route.maneuvers[index];
 return {status:'simulated',instruction:step.instruction,remainingM:step.remainingMm/1000};
}
