# W20-A08 — satellite style integration seam
Parent PR56 `a9d834e2d793be41d7066b41e3bee58b064b189a`.

Source: [existing GridAtlas engine](https://github.com/Ventusltd/gridatlas/blob/main/atlas/releases/202608300453-atlas-v9/ventus-corev8engine.js#L1203-L1204), exact blob `c53342c2cab7086cbd26be90f5524647165f76aa`. Existing imagery is Esri World Imagery, 256px XYZ tiles, source sat-s, layer l-sat. The original adds the raster hidden; the isolated prototype starts with raster visible.

Integration: import createSatelliteStyle from satellite-style.mjs. Supply the deployment operator's authorized HTTPS tile templates, correct provider/data contributor attribution, and documented authorization reference. Pass the resulting style to the existing single MapLibre constructor; keep its attribution control visible. Attach the existing PR56 route adapter to that same map, above the raster layer. Do not add another map or recreate routing. Do not commit private API credentials. No default remote requests. Do not prefetch, export, or archive imagery without separate permission.

Existing endpoint is a candidate, not proof of permission. [Esri World Imagery item terms](https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9) and [Esri terms](https://www.esri.com/en-us/legal/terms/web-site-service) apply. The current license/entitlement for this new non-ArcGIS deployment is unverified. Operator must confirm permitted use and required credits before enabling requests. If not authorized, substitute a lawful imagery provider. The authorization reference is an operator attestation, not software verification.

Offline tests use example.invalid and make no network requests. They prove configuration and layer ordering only; actual satellite pixels, attribution visibility, route pixels above imagery, WebKit and Chromium and style lifecycle remain independent acceptance gates. No deployment or production modifications. Do not report this PR as satellite rendering proof.
