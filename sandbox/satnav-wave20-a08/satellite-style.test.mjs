import test from 'node:test';
import assert from 'node:assert/strict';
import { createSatelliteStyle, GRIDATLAS_IMAGERY_CANDIDATE, SATELLITE_SOURCE_ID, SATELLITE_LAYER_ID } from './satellite-style.mjs';
const fixture = () => ({tiles:['https://example.invalid/tiles/{z}/{y}/{x}'], attribution:'Test-only imagery fixture', authorizationReference:'OFFLINE-TEST-ONLY'});
test('GridAtlas exact template and source identities preserved', () => {
  assert.equal(GRIDATLAS_IMAGERY_CANDIDATE,'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}');
  assert.equal(SATELLITE_SOURCE_ID,'sat-s'); assert.equal(SATELLITE_LAYER_ID,'l-sat');
});
test('style can initialise one map, with raster below subsequent overlays', () => {
  const cfg=fixture(), style=createSatelliteStyle(cfg);
  assert.equal(style.version,8);
  assert.deepEqual(Object.keys(style.sources),['sat-s']);
  assert.deepEqual(style.sources['sat-s'],{type:'raster',tiles:cfg.tiles,tileSize:256,attribution:cfg.attribution});
  assert.deepEqual(style.layers,[{id:'l-sat',type:'raster',source:'sat-s',layout:{visibility:'visible'}}]);
  style.sources['route-example']={type:'geojson',data:{type:'FeatureCollection',features:[]}};
  style.layers.push({id:'route-example',type:'line',source:'route-example'});
  assert.deepEqual(style.layers.map(l=>l.id),['l-sat','route-example']);
});
test('independent fresh style objects do not share mutable tile arrays', () => {
  const cfg=fixture(), a=createSatelliteStyle(cfg), b=createSatelliteStyle(cfg);
  cfg.tiles[0]='changed'; a.sources['sat-s'].tiles[0]='other';
  assert.equal(b.sources['sat-s'].tiles[0],'https://example.invalid/tiles/{z}/{y}/{x}');
});
test('no undocumented or missing imagery authorization', () => {
  for(const cfg of [undefined,{}, {...fixture(),authorizationReference:''},{...fixture(),authorizationReference:'  '}]) assert.throws(()=>createSatelliteStyle(cfg),/authorization/);
});
test('attribution must be present and plain text', () => {
  for(const attribution of ['', ' ', '<img src=x>',null]) assert.throws(()=>createSatelliteStyle({...fixture(),attribution}),/attribution/);
});
test('refuse non-HTTPS, incomplete, credential-bearing and empty tiles', () => {
  for(const tiles of [[],null,['http://example.invalid/{z}/{x}/{y}'],['https://example.invalid/{z}/{x}'],['https://user:pass@example.invalid/{z}/{x}/{y}'],['https:///{z}/{x}/{y}'],[123]]) assert.throws(()=>createSatelliteStyle({...fixture(),tiles}),/template/);
});
test('accept supported 512 tile size; reject other sizes', () => {
  assert.equal(createSatelliteStyle({...fixture(),tileSize:512}).sources['sat-s'].tileSize,512);
  assert.throws(()=>createSatelliteStyle({...fixture(),tileSize:128}),/tile size/);
});
