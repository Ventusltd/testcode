// Existing single-map adapter. Source updates must not wait for global style readiness.
const source='p1-public-walk-route',layer='p1-public-walk-route-line';
const empty=()=>({type:'FeatureCollection',features:[]});
export function attachRouteLayer(map){
 let data=empty(),disposed=false,appliedSource=null,appliedData=null;
 function sync(){
   if(disposed)return;
   let current=map.getSource(source);
   // isStyleLoaded() includes pending source/tile work. Existing GeoJSON sources
   // accept setData while loading; dropping this update loses the route.
   if(current&&(current!==appliedSource||data!==appliedData)){
     current.setData(data);appliedSource=current;appliedData=data;
   }
   if(!map.isStyleLoaded())return;
   if(!current){
     map.addSource(source,{type:'geojson',data});current=map.getSource(source);
     appliedSource=current;appliedData=data;
   }
   if(!map.getLayer(layer))map.addLayer({id:layer,type:'line',source,layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':'#00bfff','line-width':5}});
 }
 map.on('style.load',sync);
 map.on('idle',sync); // retry new-style installation; identity guard avoids feedback loop
 function update(geometry){
   data=geometry?.type==='LineString'?{type:'Feature',properties:{},geometry}:empty();
   sync();
 }
 function dispose(){
   if(disposed)return;
   disposed=true;map.off('style.load',sync);map.off('idle',sync);
   if(map.getLayer(layer))map.removeLayer(layer);
   if(map.getSource(source))map.removeSource(source);
 }
 sync();
 return {update,dispose};
}
