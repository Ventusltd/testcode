// Route colour predicate for actual composited screenshot pixels, not a substitute for feature queries.
export function countRoutePixels({width,height,data}) {
 if(data.length!==width*height*4)throw Error('invalid RGBA length');
 let n=0;
 for(let i=0;i<data.length;i+=4){
  const [r,g,b,a]=[data[i],data[i+1],data[i+2],data[i+3]];
  if(a>=240&&r<=55&&g>=145&&g<=225&&b>=225&&b-g>=20)n++;
 }
 return n;
}
