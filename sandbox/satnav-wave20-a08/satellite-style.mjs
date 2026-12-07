// Satellite style seam for the existing single MapLibre instance.
// GridAtlas source: atlas/releases/202608300453-atlas-v9/ventus-corev8engine.js
// blob c53342c2cab7086cbd26be90f5524647165f76aa, lines 1203–1204.
export const GRIDATLAS_IMAGERY_CANDIDATE = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
export const SATELLITE_SOURCE_ID = 'sat-s';
export const SATELLITE_LAYER_ID = 'l-sat';

// The deployment operator supplies licensed configuration; this factory cannot
// establish legal permission, fetch tiles, or attest that imagery has rendered.
export function createSatelliteStyle(config) {
  const { tiles, attribution, authorizationReference, tileSize = 256 } = config ?? {};
  if (typeof authorizationReference !== 'string' || !authorizationReference.trim())
    throw new Error('Satellite imagery authorization must be documented before enabling tiles');
  if (typeof attribution !== 'string' || !attribution.trim() || /[<>]/.test(attribution))
    throw new Error('Plain-text provider attribution is required');
  if (!Array.isArray(tiles) || !tiles.length || !tiles.every(t => {
    if (typeof t !== 'string' || !/^https:\/\/[^/\s]+\//.test(t) || !['{z}', '{x}', '{y}'].every(k => t.includes(k))) return false;
    try { const u = new URL(t); return !!u.hostname && !u.username && !u.password; } catch { return false; }
  })) throw new Error('Authorized HTTPS XYZ tile template required');
  if (![256, 512].includes(tileSize)) throw new Error('Invalid raster tile size');
  return {
    version: 8,
    sources: {
      [SATELLITE_SOURCE_ID]: { type: 'raster', tiles: [...tiles], tileSize, attribution }
    },
    layers: [
      { id: SATELLITE_LAYER_ID, type: 'raster', source: SATELLITE_SOURCE_ID, layout: { visibility: 'visible' } }
    ]
  };
}
