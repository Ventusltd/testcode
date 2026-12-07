export function present(plan, step, tracking=true) {
 const unavailable={status:"unavailable",instruction:"Route unavailable",remainingM:null,arrow:"—",routeVisible:false};
 if(!tracking||!Array.isArray(plan)||plan.length<2||!Number.isInteger(step)||step<0||step>=plan.length)return unavailable;
 const labels={left:"Turn left",right:"Turn right",straight:"Continue straight",end:"Destination ahead"};
 for(let i=0;i<plan.length;i++){
  const x=plan[i];
  if(!x||!Object.hasOwn(labels,x.kind)||!Number.isSafeInteger(x.remainingM)||x.remainingM<0|| (i&&x.remainingM>=plan[i-1].remainingM)|| (x.kind==="end")!==(i===plan.length-1)|| (x.remainingM===0)!==(i===plan.length-1))return unavailable;
 }
 const x=plan[step];return {status:"preview",instruction:labels[x.kind],remainingM:x.remainingM,arrow:{left:"↰",right:"↱",straight:"↑",end:"●"}[x.kind],routeVisible:true};
}
export const fixture = Object.freeze([{"kind":"straight","remainingM":300},{"kind":"left","remainingM":200},{"kind":"right","remainingM":100},{"kind":"end","remainingM":0}].map(Object.freeze));
