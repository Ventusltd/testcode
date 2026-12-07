// Adapter for the caller's existing MapLibre instance. No new map or GPS stream.
const source='p1-public-walk-route',layer='p1-public-walk-route-line';
const empty=()=>({type:'FeatureCollection',features:[]});
export function attachRouteLayer(map){
 let data=empty(),disposed=false,version=0,appliedVersion=-1,appliedSource=null;
 function sync(){
   if(disposed)return;
   let current=map.getSource(source);
   // isStyleLoaded also depends on pending source loads; do not drop updates
   // to an existing GeoJSON source merely because its worker is busy.
   if(!current){
     if(!map.isStyleLoaded())return;
     map.addSource(source,{type:'geojson',data});
     current=map.getSource(source);
     appliedSource=current;appliedVersion=version;
   }else if(current!==appliedSource||appliedVersion!==version){
     current.setData(data);
     appliedSource=current;appliedVersion=version;
   }
   if(!map.getLayer(layer))map.addLayer({id:layer,type:'line',source,layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':'#00bfff','line-width':5}});
 }
 function onStyleLoad(){appliedSource=null;appliedVersion=-1;sync()}
 map.on('style.load',onStyleLoad);
 // A style.load may precede source readiness. Retry at idle without writing
 // unchanged data, which would itself trigger more source work.
 map.on('idle',sync);
 function update(geometry){
   if(disposed)return;
   data=geometry?.type==='LineString'?{type:'Feature',properties:{},geometry}:empty();
   version++;sync();
 }
 function dispose(){
   if(disposed)return;
   disposed=true;map.off('style.load',onStyleLoad);map.off('idle',sync);
   if(map.getLayer(layer))map.removeLayer(layer);
   if(map.getSource(source))map.removeSource(source);
 }
 sync();
 return {update,dispose};
}
