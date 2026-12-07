// Adapter for the caller's existing MapLibre instance. No new map or GPS stream.
const source='p1-public-walk-route',layer='p1-public-walk-route-line';
const empty=()=>({type:'FeatureCollection',features:[]});
export function attachRouteLayer(map){
 let data=empty(),disposed=false;
 function sync(styleReady=false){
   if(disposed)return;
   const existing=map.getSource(source);
   // isStyleLoaded also tracks source loading; existing GeoJSON sources can
   // accept newer data while their earlier worker request is still pending.
   if(existing)existing.setData(data);
   else {
     if(styleReady!==true&&!map.isStyleLoaded())return;
     map.addSource(source,{type:'geojson',data});
   }
   if(!map.getLayer(layer))map.addLayer({id:layer,type:'line',source,layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':'#00bfff','line-width':5}});
 }
 const onStyleLoad=()=>sync(true);
 map.on('style.load',onStyleLoad);
 function update(geometry){
   data=geometry?.type==='LineString'?{type:'Feature',properties:{},geometry}:empty();
   sync();
 }
 function dispose(){
   disposed=true;map.off('style.load',onStyleLoad);
   if(map.getLayer(layer))map.removeLayer(layer);
   if(map.getSource(source))map.removeSource(source);
 }
 sync();
 return {update,dispose};
}
