// Adapter for the caller's existing MapLibre instance. No new map or GPS stream.
const source='p1-public-walk-route',layer='p1-public-walk-route-line';
const empty=()=>({type:'FeatureCollection',features:[]});
export function attachRouteLayer(map){
 let data=empty(),disposed=false;
 function sync(){
   if(disposed||!map.isStyleLoaded())return;
   if(!map.getSource(source))map.addSource(source,{type:'geojson',data});
   else map.getSource(source).setData(data);
   if(!map.getLayer(layer))map.addLayer({id:layer,type:'line',source,layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':'#00bfff','line-width':5}});
 }
 map.on('style.load',sync);
 function update(geometry){
   data=geometry?.type==='LineString'?{type:'Feature',properties:{},geometry}:empty();
   sync();
 }
 function dispose(){
   disposed=true;map.off('style.load',sync);
   if(map.getLayer(layer))map.removeLayer(layer);
   if(map.getSource(source))map.removeSource(source);
 }
 sync();
 return {update,dispose};
}
