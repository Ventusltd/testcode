// A08 isolated interface proposal. Explicit upstream indices only.
const badShape=()=>({status:'unavailable',maneuvers:[]});
export function toShapeManeuvers(plan,boundaries,vertexCount){
 if(plan?.status!=='candidate'||!Array.isArray(plan.maneuvers)||!Array.isArray(boundaries)||
    !Number.isSafeInteger(vertexCount)||vertexCount<2||boundaries.length<2||
    boundaries[0]!==0||boundaries.at(-1)!==vertexCount-1)return badShape();
 for(let i=0;i<boundaries.length;i++){
   const v=boundaries[i];
   if(!Number.isSafeInteger(v)||v<0||v>=vertexCount||(i&&v<=boundaries[i-1]))return badShape();
 }
 if(plan.maneuvers.length<2||plan.maneuvers[0]?.index!==0||
    plan.maneuvers.at(-1)?.index!==boundaries.length-1)return badShape();
 let previous=-1;
 const maneuvers=[];
 for(const m of plan.maneuvers){
   if(!Number.isSafeInteger(m?.index)||m.index<=previous||m.index>=boundaries.length||
      typeof m.instruction!=='string'||!m.instruction.trim())return badShape();
   previous=m.index;
   maneuvers.push({index:boundaries[m.index],instruction:m.instruction});
 }
 return {status:'candidate',maneuvers};
}
