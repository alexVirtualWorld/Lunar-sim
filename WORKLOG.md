# WORKLOG

> Project change policy: every future code/data/config modification must append a new dated entry here. Each entry should record the goal, backups, files changed, tests, result, and any unresolved issue.

## 2026-10-03 06:31 +01:00 — Terrain Floating Origin O(1) rebase

### Goal
Remove the frame hitch caused by rebuilding every active terrain tile when Floating Origin changes.

### Backups
- `src/terrain/LunarTerrainManager.js.bak_20261003_063132`
- `src/terrain/TerrainTile.js.bak_20261003_063132`

### Changes
- `src/terrain/LunarTerrainManager.js`
  - Added `syncOriginTransform()`.
  - Terrain group now carries the Floating Origin translation:
    - X = `-origin.east`
    - Z = `origin.north`
  - On `origin.version` change, the manager now updates one group transform instead of calling `reposition()` on every active tile.
  - `activateAt()` synchronizes the terrain group transform with the current origin.
- `src/terrain/TerrainTile.js`
  - Terrain vertex X/Z positions are now stored in stable anchor-local EN coordinates (`east, -north`) instead of subtracting the current Floating Origin during geometry construction.
  - LOD edge-morph positions use the same stable coordinate convention.
  - Legacy `reposition()` no longer rebuilds positions/normals/bounds; it delegates to the manager's group transform for compatibility.
- Added test:
  - `tools/lunar-data/test_terrain_o1_rebase.mjs`

### Verification
- `node --check src/terrain/TerrainTile.js` — PASS
- `node --check src/terrain/LunarTerrainManager.js` — PASS
- `node tools/lunar-data/test_terrain_o1_rebase.mjs` — PASS
  - terrain local geometry changed during rebase: `false`
  - group position after test rebase: `[-2500, 0, 300]`
  - world delta: `[-2500, 0, 300]`
- `node tools/lunar-data/test_lod_edge_morph.mjs` — PASS
  - polar test site max edge error: ~0.00383 m
  - SLDEM test site max edge error: ~0.00423 m
- `npm run data:polar:test` — PASS
  - polar loader, terrain manager, and all 16 direct-stitched seam cases passed.
- `npm run build` — BLOCKED by environment/file lock, not a source compile error.
  - Vite transformed all 53 modules successfully.
  - Failure occurred while cleaning existing `dist/moon`: `EPERM: Permission denied`.
  - Likely the existing dist/moon directory is held/open by another process.

### Result
Floating Origin terrain rebase is now O(1) with respect to terrain vertex count: one terrain-group transform is updated instead of recomputing all terrain vertices, normals, and bounding spheres.

### Not changed
- DEM packed data / ranges
- polar seam data
- LOD selection logic
- gravity system
- multiplayer logic
- camera rebase logic

### Next optimization
The remaining tile-transition hitch is expected to come from synchronous TerrainTile geometry creation / normals / bounding-sphere work. The next planned optimization is a frame-budgeted tile build queue plus forward prefetching.

## 2026-10-03 — Time-accurate celestial sky, photography, and site references

### Goal
Add time-based lunar-sky reproduction, a photo capture function, and Wiki/Baidu Baike references for named lunar sites while preserving the existing DEM/LOD/polar/gravity/camera systems.

### Backups
- `src/main.js.bak_20261003_073347`
- `src/config.js.bak_20261003_073347`
- `index.html.bak_20261003_073347`
- `package.json.bak_20261003_073347`
- `WORKLOG.md.bak_20261003_073347`

### Changes
- Added dependency `astronomy-engine@^2.1.19`.
- Added `src/astronomy/LunarCelestialSystem.js`.
  - Calculates Sun and Earth vectors as a function of UTC time.
  - Uses the IAU 2015 Moon rotation-axis / prime-meridian model exposed by Astronomy Engine.
  - Converts J2000 vectors into Moon body-fixed coordinates, then into the current rover's local east/north/up frame.
  - Applies lunar-surface topocentric correction using the rover latitude, longitude, and DEM elevation.
  - Drives the existing DirectionalLight from the calculated Sun direction.
  - Adds a visible Earth sphere at the calculated sky direction; its angular size is based on Earth-Moon distance and its phase is naturally lit by the scene Sun.
  - Adds a visible Sun disc at the calculated direction/angular size.
  - Rotates the existing star field with the Moon's time-dependent orientation. The current stars are still synthetic/random points, not a real star catalog.
- Added celestial-time HUD:
  - UTC datetime input
  - -1 day / Now / +1 day
  - Play/Pause
  - 1x, 60x, 3600x, and 1 day/s time rates
  - live Sun/Earth altitude and azimuth readout
- Added photography:
  - `PHOTO · P` button and `P` hotkey
  - saves a PNG with lunar coordinates and simulation UTC time in the filename
  - capture is the rendered 3D scene (HTML HUD is not burned into the image)
- Added site references:
  - Wiki and Baidu Baike links in the driving HUD
  - Apollo 15/Hadley-Apennine, Tycho, Aristarchus, and Copernicus have dedicated/reference search links
  - custom/boundary locations fall back to Moon reference links
- Added `tools/lunar-data/test_celestial_model.mjs`.

### Celestial model precision note
This implementation does **not** embed the official NAIF CSPICE Toolkit in the browser. NAIF officially distributes C/FORTRAN/IDL/MATLAB/JNI toolkits; browser SPICE normally needs a server or third-party/WASM integration. Astronomy Engine is used here because it runs natively in JavaScript and uses validated planetary models plus IAU 2015 rotational elements. It is suitable for visual simulation, but it is not a spacecraft-navigation replacement for SPICE kernels.

### Verification
- `node --check src/astronomy/LunarCelestialSystem.js` — PASS
- `node --check src/main.js` — PASS
- `node --check src/config.js` — PASS
- `node tools/lunar-data/test_celestial_model.mjs` — PASS
  - Astronomy Engine libration sub-Earth point: lon 1.3146°, lat -5.2765°
  - center-reference Earth altitude: 84.5627°
  - topocentric Earth altitude: 84.5128°
  - Apollo 15 Sun at test epoch: alt 0.90°, az 268.40°
  - seven days later: alt -64.44°, az 345.85°
- `npx vite build --emptyOutDir=false` — PASS (55 modules)
- Regression tests:
  - camera rebase — PASS
  - gravity physics — PASS
  - terrain O(1) rebase — PASS
  - LOD edge morph — PASS
  - full polar runtime/terrain/seam suite — PASS (16 seam cases)

### Not changed
- DEM packed data / ranges
- global/polar stitch data
- LOD selection and seam algorithms
- rover gravity behavior
- camera rebase behavior
- multiplayer protocol

### Follow-up candidates
- Replace the synthetic star field with a real star catalog (e.g. bright-star/Tycho/Gaia subset).
- Optional NAIF SPICE server/WASM path for kernel-driven mission-grade ephemerides.
- Add LROC NAC DTM close-up providers (~meter-class source data) for selected landing zones.
- Add statistically distributed small craters using published size-frequency laws.
- Add statistically distributed rocks/boulders using InstancedMesh/GPU placement.

## 2026-10-03 08:34 +01:00 — Real Earth texture/orientation/clouds + real star catalog

### Goal
Replace the placeholder blue Earth and synthetic random stars with observational/scientific assets while preserving the existing UTC-driven lunar celestial model.

### Backups
- `src/astronomy/LunarCelestialSystem.js.bak_20261003_083442`
- `src/main.js.bak_20261003_083442`
- `WORKLOG.md.bak_20261003_083442`

### External assets / attribution
- Earth surface:
  - NASA/GSFC Scientific Visualization Studio Blue Marble, 2048x1024 equirectangular map.
  - Packaged as `public/textures/earth/earth_surface_nasa_2048.png`.
  - Source: https://svs.gsfc.nasa.gov/2915/
  - Credit requested by NASA page: NASA/Goddard Space Flight Center Scientific Visualization Studio; Blue Marble data courtesy of Reto Stöckli (NASA/GSFC) and NASA Earth Observatory.
- Earth clouds:
  - NASA Visible Earth / Terra MODIS, "Blue Marble: Clouds", real observed cloud composite, data acquired February 2002.
  - Original 2048x1024 grayscale JPEG downloaded from NASA EO Images.
  - Converted locally to transparent white RGBA cloud layer and packaged as `public/textures/earth/earth_clouds_nasa_modis_2048.png`.
  - This is **not** a live/date-matched weather field; it is a real satellite-observation cloud composite mapped to correct Earth geography.
  - Source: https://visibleearth.nasa.gov/images/57747/blue-marble-clouds
- Stars:
  - HYG v4.1 by David Nash / Astronomy Nexus; combines Hipparcos, Yale Bright Star, and Gliese data.
  - License: CC BY-SA 4.0.
  - Source: https://github.com/astronexus/HYG-Database
  - Generated `public/data/astronomy/hyg_bright_v41.json` with all stars of visual magnitude <= 6.5: 8,920 stars.
  - J2000 RA/Dec converted to normalized EQJ vectors; apparent magnitude and B-V color index retained.
- Packaged attribution sidecar: `public/data/astronomy/ATTRIBUTION.md`.

### Changes
- `src/astronomy/LunarCelestialSystem.js`
  - Earth is now a textured group:
    - Blue Marble surface sphere.
    - Independent real MODIS cloud sphere slightly above the surface.
  - Earth orientation now follows the IAU Earth rotation axis and prime meridian for the selected UTC time.
  - Added inverse body-fixed/J2000 transform so continent orientation is calculated, not manually animated.
  - Corrected Three.js SphereGeometry axis mapping:
    - mesh +X = Earth-fixed +X (0° longitude)
    - mesh +Y = Earth-fixed +Z (north pole)
    - mesh +Z = -Earth-fixed +Y (90°E)
  - Surface and cloud layers share the same physically calculated Earth orientation.
  - Added real HYG star catalog loader.
  - Replaced uniform random stars with 8,920 real naked-eye stars in the J2000 frame.
  - Star screen size/opacity follows apparent visual magnitude.
  - Star color is approximated from HYG B-V color index.
  - Existing lunar UTC/position rotation continues to orient the J2000 star field in the lunar local sky.
- `src/main.js`
  - Removed procedural random 5,000-star generation.
  - Creates an empty real-star group and asynchronously loads the HYG catalog.
- Added/generated:
  - `public/textures/earth/earth_surface_nasa_2048.png`
  - `public/textures/earth/earth_clouds_nasa_modis_2048.png`
  - `public/data/astronomy/hyg_bright_v41.json`
  - `public/data/astronomy/ATTRIBUTION.md`
  - `tools/lunar-data/test_real_earth_stars.mjs`

### Verification
- `node --check src/astronomy/LunarCelestialSystem.js` — PASS
- `node --check src/main.js` — PASS
- `node tools/lunar-data/test_celestial_model.mjs` — PASS
- `node tools/lunar-data/test_real_earth_stars.mjs` — PASS
  - Earth visible-normal / sub-lunar-point alignment dot = 0.99999756
  - HYG bright-star count = 8,920
  - Brightest packaged star = Sirius, mag -1.44
  - sampled catalog vectors are normalized
- Regression tests — PASS:
  - camera rebase
  - gravity physics
  - terrain O(1) rebase
  - LOD edge morph
  - complete polar runtime/terrain/seam suite (16 seam cases)
- `npx vite build --emptyOutDir=false` — PASS (55 modules)

### Precision / scientific scope
- Continents now have time-correct Earth orientation for the selected UTC using Astronomy Engine's IAU rotational model.
- Cloud geography is real MODIS observation data and rotates correctly with Earth, but the weather pattern is the fixed February 2002 composite at all simulation dates. A future date-matched cloud system would need NASA GIBS/EPIC/other time-indexed imagery.
- Stars now use real HYG J2000 positions/magnitudes/colors. Proper motion is not propagated from epoch J2000 because visual impact at this scale is negligible for the intended dates; this can be added later if desired.

## 2026-10-03 10:02 +01:00 — Star occlusion + freer/stable rover camera

### Goal
Fix four visual/control issues reported after the real-sky update:
1. stars visible through lunar terrain;
2. camera pitch too restricted to view overhead sky;
3. camera vertical jitter while close to the ground;
4. airborne orbit camera forcing/flip behavior around roughly half an orbit.

### Backups
- `src/vehicle/RoverCamera.js.bak_20261003_100215`
- `src/astronomy/LunarCelestialSystem.js.bak_20261003_100215`
- `WORKLOG.md.bak_20261003_100215`

### Changes
- `src/astronomy/LunarCelestialSystem.js`
  - Real-star ShaderMaterial now uses `depthTest: true` with `depthWrite: false`.
  - Added Three.js logarithmic-depth shader chunks:
    - `logdepthbuf_pars_vertex`
    - `logdepthbuf_vertex`
    - `logdepthbuf_pars_fragment`
    - `logdepthbuf_fragment`
  - This keeps the far star catalog compatible with the renderer's logarithmic depth buffer, allowing opaque lunar terrain to occlude stars below the horizon.
- `src/vehicle/RoverCamera.js`
  - Reworked mouse look/orbit model.
  - Pitch is now a real view-direction pitch, rather than just moving camera height.
  - Pitch range expanded to -80° … +85°, so the player can look almost directly overhead.
  - Yaw remains continuous through a full 360° orbit and is only numerically wrapped; there is no auto-recenter.
  - Camera position orbit and view direction are decoupled.
  - View-direction smoothing is done as quaternion direction interpolation instead of interpolating an absolute world-space look target; this removes the half-orbit target snap that was especially visible while airborne.
  - Camera never crosses the lookAt/up-vector singularity near ±90°, preventing unwanted 180° roll/flip.
  - Added stable ground-floor hysteresis:
    - small triangle-height fluctuations are ignored;
    - uphill floor corrections respond quickly;
    - downhill corrections settle more slowly;
    - large movement/teleport resets the floor immediately.
  - Near-plane terrain protection now uses a correction deadband instead of repeatedly hard-pushing the camera for tiny differences.
  - Floating Origin `rebase()` also rebases the stored ground-hysteresis sample coordinates.

### Verification
- `node --check src/vehicle/RoverCamera.js` — PASS
- `node --check src/astronomy/LunarCelestialSystem.js` — PASS
- `node tools/lunar-data/test_rover_camera_freedom.mjs` — PASS
  - 84° upward pitch: direction Y = 0.99452
  - full yaw sweep maximum 5° input step remained 5°; no forced snap
  - ±~3 cm synthetic ground noise produced a stable floor
- `node tools/lunar-data/test_camera_rebase.mjs` — PASS
- `node tools/lunar-data/test_celestial_model.mjs` — PASS
- `node tools/lunar-data/test_real_earth_stars.mjs` — PASS
- Star shader static check confirms depth test + logarithmic-depth chunks — PASS
- Regression tests — PASS:
  - gravity physics
  - terrain O(1) rebase
  - LOD edge morph
  - complete polar runtime/terrain/seam suite (16 seam cases)
- `npx vite build --emptyOutDir=false` — PASS (55 modules)

### Not changed
- DEM data
- LOD/polar seam algorithms
- gravity behavior
- Earth/solar ephemeris and time controls
- multiplayer protocol

## 2026-10-03 12:20 +01:00 — Restore star visibility with terrain occlusion

### Goal
Fix the regression where the real HYG star field disappeared after enabling terrain occlusion.

### Backups
- `src/astronomy/LunarCelestialSystem.js.bak_20261003_122053`
- `WORKLOG.md.bak_20261003_122053`

### Root cause
The previous fix used a custom ShaderMaterial with logarithmic-depth chunks. In this renderer configuration the custom point shader no longer produced a reliable visible star field, even though the catalog and celestial rotation were still valid.

### Changes
- Replaced the custom star ShaderMaterial with seven built-in `THREE.PointsMaterial` layers binned by apparent magnitude.
- Built-in PointsMaterial inherits Three.js' own logarithmic-depth implementation, which is the safer path with `logarithmicDepthBuffer: true`.
- Kept:
  - `depthTest: true` so opaque lunar terrain hides stars below the horizon.
  - `depthWrite: false` so stars do not interfere with scene depth.
  - additive blending and vertex colors.
- Magnitude bins now control visible star size/opacity:
  - <=0.5: 3.2 px
  - <=1.5: 2.6 px
  - <=2.5: 2.1 px
  - <=3.5: 1.7 px
  - <=4.5: 1.35 px
  - <=5.5: 1.05 px
  - <=6.5: 0.82 px
- All 8,920 HYG stars remain in the real J2000 catalog; this change only affects rendering.

### Verification
- `node --check src/astronomy/LunarCelestialSystem.js` — PASS
- `node tools/lunar-data/test_star_visibility_material.mjs` — PASS
  - catalog stars: 8,920
  - rendered layers: 7
  - rendered stars: 8,920
  - every layer uses built-in `THREE.PointsMaterial`
  - `depthTest === true`
  - `depthWrite === false`
- `node tools/lunar-data/test_rover_camera_freedom.mjs` — PASS
- `npx vite build --emptyOutDir=false` — PASS (55 modules)

### Not changed
- HYG catalog data
- star positions/colors/time rotation
- Earth texture/cloud/orientation
- celestial ephemerides
- rover camera logic from the previous fix

## 2026-10-03 13:08 +01:00 — Progressive startup and Drive Mode terrain loading

### Goal
Reduce the long wait on first page load and when switching from Browse Mode into Drive Mode by removing full-area terrain construction and non-critical visual assets from the blocking startup path.

### Backups
- `src/terrain/LunarTerrainManager.js.bak_20261003_130801`
- `src/main.js.bak_20261003_130801`
- `src/astronomy/LunarCelestialSystem.js.bak_20261003_130801`
- `src/config.js.bak_20261003_130801`
- `WORKLOG.md.bak_20261003_130801`
- `src/browse/LunarBrowse.js.bak_20261003_131605`
- `tools/lunar-data/test_lod_edge_morph.mjs.bak_20261003_131323`

### Changes

#### 1. Landing Critical Set
- `LunarTerrainManager.activateAt()` no longer waits for the entire 58 km visible terrain set.
- It now:
  1. loads the global index / target block;
  2. loads the finest landing-point DEM samples;
  3. builds only the subset of the final LOD selection intersecting `landingRadius`;
  4. returns control so Drive Mode can start;
  5. starts the remaining visible terrain in the background.
- Current configuration:
  - `landingRadius: 4500 m`
  - `farRadius: 58000 m`
- The critical set is chosen from the exact same final LOD descriptors as the full set, so the progressive stage does not introduce an alternate parent-tile topology.

#### 2. Frame-budgeted terrain build queue
- Added a progressive render queue in `LunarTerrainManager`.
- Remaining DEM tile data is loaded asynchronously first.
- Once canonical neighboring DEM samples are available, terrain meshes are built incrementally.
- Current limits:
  - `tileBuildBudgetMs: 3`
  - `maxTileBuildsPerFrame: 1`
- Normal driving also routes newly needed tiles through this queue instead of launching all missing `TerrainTile` builds in the same frame.
- Existing cross-LOD canonical sampling and edge morph behavior are preserved.

#### 3. DEM cache reuse
- Site activation no longer clears `tileCache`, `packCache`, and `rangeCache`.
- These caches are already bounded/LRU-managed by `GlobalHeightTileLoader`.
- This allows Browse prefetch and recently visited locations to accelerate subsequent Drive activation.

#### 4. Browse-mode landing prefetch
- Selecting a valid coordinate in Browse Mode now schedules a short-debounced `terrain.prefetchLanding()`.
- It warms the target block and max-LOD DEM samples around the landing area without changing the current driving anchor or active terrain.
- The default Apollo 15 selection also begins warming automatically.

#### 5. First-page resource priorities
- Rover GLB loading is now lazy/idle-started instead of being started immediately on first script execution.
- If the user requests Drive Mode before idle preload starts, `ensureRoverLoaded()` starts it immediately.
- Real HYG stars and NASA Earth/cloud textures are now deferred until an idle slice.
- `LunarCelestialSystem` Earth textures were changed from eager constructor loads to explicit `loadVisualAssets()`.

#### 6. Browse albedo progressive refinement
- Browse globe first prioritizes the compact 2K LROC WebP.
- 4K and 8K texture upgrades wait for browser idle slices before decode/upload.
- This prevents the 2.25 MB / 8.06 MB high-resolution images from competing with first interaction and landing DEM warmup.

#### 7. Test support
- Added `LunarTerrainManager.waitForBackgroundComplete()` for deterministic progressive-loading tests.
- Updated `test_lod_edge_morph.mjs` to wait for progressive background completion before evaluating the full final LOD mesh set.
- Added `tools/lunar-data/test_progressive_terrain_loading.mjs`.

### Measured local test result
Apollo 15 test using local filesystem-backed fetch:
- Browse landing prefetch warmed: 7 tiles
- Progressive `activateAt()`: ~353 ms in the final regression run
- Terrain meshes available when activation returned: 11
- Full final visible LOD set: 144
- Therefore Drive activation returned after ~7.6% of the final terrain meshes were constructed rather than waiting for all 144.
- Background completion: 144 / 144 meshes
- DEM tile cache remained populated across a repeated activation: 144 -> 144

This benchmark is environment-specific and is not a promise of browser/network wall-clock latency, but it verifies that the blocking work was structurally reduced.

### Verification
- Syntax checks:
  - `src/terrain/LunarTerrainManager.js` — PASS
  - `src/main.js` — PASS
  - `src/astronomy/LunarCelestialSystem.js` — PASS
  - `src/browse/LunarBrowse.js` — PASS
  - `src/config.js` — PASS
- `test_progressive_terrain_loading.mjs` — PASS
- `test_lod_edge_morph.mjs` — PASS
  - polar test: 90 final meshes, 56 morphed edges, max error ~0.00383 m
  - SLDEM test: 150 final meshes, 81 morphed edges, max error ~0.00423 m
- Camera rebase — PASS
- Rover camera freedom/stability — PASS
- Gravity physics — PASS
- Terrain O(1) rebase — PASS
- Celestial model — PASS
- Real Earth orientation + HYG stars — PASS
- Complete polar runtime/terrain/seam suite — PASS (16 seam cases)
- `npx vite build --emptyOutDir=false` — PASS (55 modules)

### Not changed
- DEM packed data / ranges
- SLDEM/LOLA provider stitching
- polar seam topology
- rover physics/gravity behavior
- camera rebase/orbit behavior
- celestial ephemerides
- multiplayer protocol

### Expected user-visible behavior
- The Browse page should become interactive sooner because rover parsing, real-star parsing, Earth textures, and high-resolution browse imagery no longer compete with the first frame.
- Clicking “Drive from here” should wait only for the safe landing-area terrain + rover readiness.
- Distant terrain should continue filling in progressively after driving begins rather than blocking entry.
- New terrain encountered while driving should be mesh-built one tile per frame instead of in large synchronous bursts.

## 2026-10-03 14:07 +01:00 — Global lunar exploration layer, rover headlights, route/odometer, obelisks, camera recenter

### Goal
Add a persistent lunar exploration gameplay layer on top of the real global DEM:
- rover headlights for lunar night driving;
- Google-Earth-like clickable official lunar nomenclature points in Browse Mode;
- deterministic exploration POIs around official exploration locations;
- exploration completion / obelisk unlocks / global progress;
- persistent odometer and lat/lon route recording;
- route/obelisk visibility controls and route clearing;
- Drive Mode camera recenter.

### Backups
- `src/main.js.bak_20261003_140744`
- `src/browse/LunarBrowse.js.bak_20261003_140744`
- `src/ui/RoverMiniMap.js.bak_20261003_140744`
- `src/vehicle/RoverController.js.bak_20261003_140744`
- `src/vehicle/RoverCamera.js.bak_20261003_140744`
- `src/config.js.bak_20261003_140744`
- `index.html.bak_20261003_140744`
- `WORKLOG.md.bak_20261003_140744`

### USGS / IAU nomenclature data
- Source: Gazetteer of Planetary Nomenclature, maintained by the USGS Astrogeology Science Center on behalf of the IAU Working Group for Planetary System Nomenclature.
- Moon GIS center-point product: `MOON_nomenclature_center_pts.kmz`.
- Source page: https://planetarynames.wr.usgs.gov/Page/MOON/target
- Official feature pages remain the outbound links used in Browse Mode: `https://planetarynames.wr.usgs.gov/Feature/<id>`.
- Control network documented by the Gazetteer Moon GIS page: LOLA 2011.
- Imported current adopted Moon features: **9,087**.
- Compact runtime file: `public/data/moon/iau_moon_features.json` (~2.75 MB).
- Attribution sidecar: `public/data/moon/ATTRIBUTION.md`.
- Previous Wikipedia / Baidu Baike links were removed from the project.
- All 9,087 adopted features are available as clickable Browse Mode points.

### Exploration subset
The map database and the gameplay completion database are intentionally separate.
- Map/database: all 9,087 adopted USGS/IAU Moon features.
- Exploration-progress locations: 1,649 features.
- Satellite Features / lettered craters remain on the map but do not individually count toward 100% completion.
- Exploration locations include named non-satellite structure types and large craters (>= 20 km); this keeps the Moon globally explorable without requiring completion of thousands of lettered satellite craters.

### Browse Mode nomenclature
- `LunarBrowse` now renders all 9,087 official feature center points as a single efficient `THREE.Points` layer.
- Points use depth testing so far-side nomenclature does not draw through the Moon.
- Clicking an official point:
  - selects that exact coordinate for driving;
  - opens a popup containing feature name, type, lat/lon, size, approval year, origin text when present;
  - provides a direct USGS / IAU Gazetteer feature link.
- Official feature selection is passed into Drive Mode so exploration gameplay knows which real lunar feature the player chose.
- Browse Mode can also show the persistent rover route globally as a line on the Moon.

### ExplorationManager
Added `src/exploration/ExplorationManager.js`.
Persistent save key: `lunar-rover-exploration-v1`.
Stored independently from terrain/render state so it can later be migrated to Steam Cloud.

Save state includes:
- total odometer distance;
- persistent lat/lon route;
- discovered POI ids;
- completed official exploration features;
- unlocked obelisk ids;
- route visibility;
- obelisk visibility.

#### Deterministic POIs
- Every gameplay exploration location generates **5–10** POIs.
- Seed is based on official feature id, so the same feature always produces the same POIs.
- POIs are generated in real lunar lat/lon coordinates around the official feature.
- POIs are intentionally game-generated exploration content, not presented as official IAU features.
- POI classes include rock fields, small craters, ridge views, low basins, sunlight points, scenic overlooks, slopes and geology points.
- Browse Mode does **not** show these POIs.
- Local MiniMap shows:
  - outlined gold marker = undiscovered;
  - filled green marker = discovered.
- Discovery radius: 35 m.

#### Completion / obelisk
- Discovering every POI in the active exploration location completes that official location.
- Completion unlocks an obelisk.
- A physical 3D obelisk is placed near the completed active feature.
- Obelisk visibility is user-selectable.
- Global exploration progress:
  `completed exploration locations / 1,649 * 100`.

### Rover route and odometer
- Odometer uses geographic lat/lon displacement rather than local floating-origin coordinates.
- Valid short movement contributes to total and session distance.
- Single movement jumps >250 m are treated as teleports / landing changes and are excluded from odometer distance.
- Route samples are stored approximately every 20 m.
- Route points are stored as lat/lon + timestamp and survive Floating Origin rebases and site changes.
- Maximum stored route points: 50,000.
- Route can be:
  - shown;
  - hidden;
  - cleared.
- Clear Route asks for confirmation and intentionally does **not** reset odometer or exploration progress.
- MiniMap now draws the persistent route instead of only an in-memory per-site breadcrumb trail.
- Browse Mode shows the global route when route visibility is enabled.

### Rover headlights
- Added two rover-mounted `THREE.SpotLight` headlights.
- Headlights follow the rover chassis and terrain orientation.
- Approximate parameters:
  - two cool-white lights;
  - 180 m range;
  - 18° cone;
  - penumbra;
  - 512×512 shadow map each.
- UI button: `LIGHTS ON/OFF · L`.
- Shortcut: `L`.
- State persists via localStorage key `lunar-rover-headlights`.

### Camera recenter
- Added `RoverCamera.recenter()`.
- UI button: `CENTER · C`.
- Shortcut: `C`.
- Recenter smoothly damps yaw back to 0 and pitch back to the default trailing-view pitch.
- Any manual pointer drag cancels recentering.
- Floating Origin camera rebase behavior is unchanged.

### Drive HUD
Added compact `ROVER · EXPLORATION` panel:
- lunar exploration percent;
- headlights toggle;
- camera center button;
- active exploration area;
- discovered / total POIs;
- total odometer;
- session distance;
- Route visibility checkbox;
- Obelisk visibility checkbox;
- Clear Route button;
- completed / total exploration location count.

### Tests
- `test_exploration_system.mjs` — PASS
  - Gazetteer adopted feature count: 9,087
  - exploration location count: 1,649
  - feature ids unique
  - all official outbound links point to USGS Gazetteer feature pages
  - Tycho generated 10 deterministic POIs
  - POI count constrained to 5–10
  - valid ~3.032 m driving step counted
  - teleport excluded from odometer
  - completing every POI unlocked feature + obelisk
  - exactly two SpotLight headlights created
  - headlight ON/OFF state works
  - camera recenter converges to default yaw/pitch
- `test_progressive_terrain_loading.mjs` — PASS
- `test_rover_camera_freedom.mjs` — PASS
- `test_camera_rebase.mjs` — PASS
- `test_rover_gravity.mjs` — PASS
- `test_celestial_model.mjs` — PASS
- `test_real_earth_stars.mjs` — PASS
- complete polar runtime/terrain/seam suite — PASS (16 seam cases)
- `npx vite build --emptyOutDir=false` — PASS (56 modules)

### Not changed
- DEM packed data / ranges
- global/polar seam data
- LOD seam algorithms
- progressive terrain loading architecture
- gravity physics
- celestial ephemerides / real Earth / HYG stars
- multiplayer protocol

## 2026-10-03 17:20 +01:00 — Tiered map places, map labels, exploration feedback, and lunar night readability

### Goal
Refine the global lunar exploration layer after real-world visual testing:
- reduce Browse Mode point clutter by automatically tiering USGS/IAU places by zoom and importance;
- show only a controlled subset of names, similar to Google Earth;
- simplify the user control to one compact MAP PLACES selector (OFF / NAMES / ALL);
- close feature popups when entering Drive Mode;
- show explored/completed state in feature popups;
- show a bottom-screen discovery message when a POI is found or an area is completed;
- prevent lunar night from becoming 100% black by adding low fill + Earthshine;
- make generated POI semantic labels use local DEM shape when DEM samples are available.

### Backups
- `src/browse/LunarBrowse.js.bak_20261003_172015`
- `src/exploration/ExplorationManager.js.bak_20261003_172015`
- `src/main.js.bak_20261003_172015`
- `src/astronomy/LunarCelestialSystem.js.bak_20261003_172015`
- `index.html.bak_20261003_172015`
- `WORKLOG.md.bak_20261003_172015`

### Browse Mode map-place density
The full USGS/IAU Moon catalog remains available (9,087 adopted features), but it is no longer rendered at full density at every zoom.

Automatic tiers are based on camera distance plus feature importance:
- Tier 0 / whole-Moon view: 339 points, label budget 38
- Tier 1: 773 points, label budget 60
- Tier 2: 1,338 points, label budget 90
- Tier 3: 1,865 points, label budget 130
- Tier 4 / close view: all 9,087 points, label budget 180

Feature priority combines:
- feature type (Maria/Oceanus/landing sites/mountains/valleys receive higher priority);
- crater diameter;
- exploration relevance;
- satellite features only appear in the closest tier.

The closest tier still exposes the complete Gazetteer; no official data was removed.

### Simplified MAP PLACES control
Added one compact Browse Mode selector:

`MAP PLACES  [ ALL ▼ ]`

Modes:
- `OFF`: hide both official points and names.
- `NAMES`: show automatically selected names only.
- `ALL`: show automatically tiered points plus names.

Default: `ALL`.

The selected mode is persisted in localStorage under `lunar-rover-map-places-mode`.

No separate LOW/MEDIUM/HIGH density controls were added; density is automatic.

### Google-Earth-style names
- Added a DOM label layer over Browse Mode.
- Names are selected from the same automatic importance tier as the point layer.
- Label budgets prevent the screen from becoming saturated with text.
- Simple screen-space collision rejection prevents overlapping names.
- Labels are clickable and open the same USGS/IAU feature popup as the point.
- Label colors:
  - white: ordinary official Gazetteer feature;
  - gold: feature in the gameplay exploration set;
  - cyan: completed exploration feature.

### Feature popup lifecycle and exploration state
- Entering Drive Mode now forcibly hides any open Browse feature popup.
- Deactivating Browse Mode also clears the popup and map labels.
- Exploration features now display one of:
  - `EXPLORATION · NOT EXPLORED · 0/N POI`
  - `EXPLORATION · IN PROGRESS · X/N POI`
  - `EXPLORATION · COMPLETED · N/N POI · OBELISK UNLOCKED`
- Completion time is stored for newly completed features in `completionDates`.
- When an area is completed, Browse nomenclature colors/labels are refreshed so the completed place becomes cyan.

### POI discovery feedback
Added a bottom-center toast:
- normal POI discovery:
  - `POINT OF INTEREST DISCOVERED`
  - actual POI semantic type, e.g. `RIDGE VIEW`, `SMALL CRATER`, `LOW BASIN`
  - official feature name
  - current POI completion count
- final POI / feature completion:
  - `AREA COMPLETE`
  - feature name
  - `N/N POI · OBELISK UNLOCKED`

Discovery messages are queued so multiple discoveries in a single update are not lost.

### DEM-aware POI semantic classification
POI coordinates remain deterministic from the official feature id, but their semantic type now uses actual loaded DEM shape when samples are available.

For each POI, the system samples center plus four points ~90 m away and derives:
- local mean height;
- local relief;
- gradient / slope;
- prominence or depression.

Examples:
- strong depression -> `SMALL CRATER`
- moderate depression -> `LOW BASIN`
- positive local prominence -> `RIDGE VIEW` / `SCENIC OVERLOOK`
- steep local gradient -> `SLOPE`
- high relief -> `GEOLOGY POINT` / `ROCK FIELD`

If the required DEM samples are not currently available, the deterministic fallback type is retained.

### Lunar night readability
The previous strict dark-side rendering could become effectively black without headlights.

Added two readability layers while preserving a dark lunar-night appearance:

1. Low global fill:
- daytime HemisphereLight: ~0.035
- deep night HemisphereLight: ~0.060

2. Earthshine:
- added a cool-blue DirectionalLight driven by the already calculated real Earth direction;
- strength depends on:
  - Earth altitude above the lunar horizon;
  - visible Earth phase as seen from the Moon;
  - whether the Sun is below/near the horizon.
- maximum model Earthshine intensity in the current tuning is ~0.24 before phase/horizon factors.
- Earthshine casts no shadow; it is a soft readability/light-source approximation.

This intentionally favors playable/Google-Earth-like night readability over a totally black naked-eye rendering.

### Tests
- `node --check`:
  - Browse / ExplorationManager / main / LunarCelestialSystem — PASS
- `test_map_places_night.mjs` — PASS
  - tier counts: 339 / 773 / 1338 / 1865 / 9087
  - label budgets: 38 / 60 / 90 / 130 / 180
  - closest tier contains all 9,087 features
  - deep-night fill > daytime fill
  - full/visible Earth produces Earthshine
  - dark Earth produces zero Earthshine
- `test_exploration_feedback.mjs` — PASS
  - DEM-aware semantic labels produced multiple terrain-derived types
  - one `poi_discovered` event per POI
  - final `area_complete` event generated
  - completed feature reports full progress, obelisk unlocked, and completion timestamp
- `test_exploration_system.mjs` — PASS
- `test_progressive_terrain_loading.mjs` — PASS
- `test_rover_camera_freedom.mjs` — PASS
- `test_camera_rebase.mjs` — PASS
- `test_rover_gravity.mjs` — PASS
- `test_celestial_model.mjs` — PASS
- `test_real_earth_stars.mjs` — PASS
- complete polar runtime/terrain/seam suite — PASS (16 seam cases)
- `npx vite build --emptyOutDir=false` — PASS (56 modules)

### Not changed
- DEM packed data / ranges
- SLDEM/LOLA seam data
- polar geometry
- LOD edge-morph algorithms
- progressive terrain loading architecture
- gravity physics
- real Earth / star catalog / ephemerides
- multiplayer protocol

## 2026-10-03 18:48 +01:00 — Stable Browse labels, exploration filters, far-zoom hiding, and consolidated MAP LAYERS UI

### Goal
Refine Browse Mode map interaction without touching the user's newly tuned lunar-night lighting:
- stop place-name hover flicker and intermittent click failures;
- enlarge official-place point markers and offset names so text no longer covers the point;
- hide all official-place points/names at the farthest Browse zoom;
- consolidate grid/±60° coverage, place display, exploration filtering, and route visibility into one Browse Mode MAP LAYERS panel;
- add ALL / UNEXPLORED / IN PROGRESS / EXPLORED filtering;
- move ROUTE visibility out of the Drive HUD into Browse Mode.

### Backups
- `src/browse/LunarBrowse.js.bak_20261003_183939`
- `src/main.js.bak_20261003_183939`
- `index.html.bak_20261003_183939`
- `WORKLOG.md.bak_20261003_183939`
- `src/exploration/ExplorationManager.js.bak_20261003_184033`

### Night lighting
No lunar-night lighting values were changed in this task.
The user's manually tuned `computeLunarNightLighting()` fill/Earthshine values remain exactly as they were before this modification.

### Stable place-name DOM
Root cause of the hover/click issue:
- the previous `updatePlaceLabels()` rebuilt the full label DOM with `replaceChildren(fragment)` approximately every 120 ms;
- hovering a label therefore repeatedly destroyed/recreated the element;
- pointer down/up could land on different DOM nodes, causing visible flicker and unreliable clicks.

New behavior:
- label DOM is built only when the structural label set changes (zoom tier or exploration filter);
- ordinary camera movement only updates existing label `left/top/hidden` state;
- normal `updatePlaceLabels()` no longer calls `replaceChildren()`;
- click handlers use the actual pointer event coordinates when opening the feature popup.
- label position updates are throttled to ~80 ms, but the DOM nodes remain stable between updates.

### Point / label readability
- Official-place point size changed from roughly 1.8–3.3 px to roughly 3.4–5.2 px across normal tiers.
- Place names are offset ~9 px right and ~8 px upward from the point center.
- CSS anchor changed from centered-over-point to right-of-point placement.
- This prevents strokes in the place name from covering the official point marker.

### Farthest Browse zoom
Added an outer hide band:
- if Browse camera distance > 400 scene units, official Gazetteer points and place-name labels are completely hidden;
- zooming back inside that distance resumes automatic tiering.
- Normal whole-Moon tiering below this band remains intact.

### MAP LAYERS panel
Browse Mode now consolidates the related map controls:

`MAP LAYERS`

- `GRID / ±60°` checkbox
- `PLACES` selector:
  - OFF
  - NAMES
  - ALL
- `FILTER` selector:
  - ALL
  - UNEXPLORED
  - IN PROGRESS
  - EXPLORED
- `ROUTE` checkbox

The previous separate GRID checkbox and MAP PLACES row were replaced by this single compact panel.

### Exploration filter semantics
Added a fast feature-state index in `ExplorationManager`.

States:
- `UNEXPLORED`: exploration feature with 0 discovered POIs and not completed.
- `IN PROGRESS`: at least one POI discovered but feature not completed.
- `EXPLORED`: feature completed / obelisk unlocked.
- ordinary non-exploration Gazetteer locations:
  - remain visible under ALL;
  - are hidden under the three exploration-state filters.

Previously discovered saves are indexed into `startedFeatures` on load, so old progress is immediately filterable.

Filter selection is persisted in localStorage:
- `lunar-rover-map-places-filter`.

### Route UI move
- `ROUTE` visibility checkbox was removed from the Drive-mode `ROVER · EXPLORATION` panel.
- The same persisted route visibility control now lives in Browse Mode `MAP LAYERS`.
- Existing `CLEAR ROUTE` remains in the Drive exploration panel.
- Odometer / exploration progress remain independent of clearing or hiding the route.

### Popup lifecycle
Existing behavior remains:
- entering Drive Mode hides any open Browse feature popup.
- no regression to popup exploration status display.

### Verification
- Syntax checks:
  - `src/browse/LunarBrowse.js` — PASS
  - `src/exploration/ExplorationManager.js` — PASS
  - `src/main.js` — PASS
- New `test_browse_layers_filters.mjs` — PASS:
  - farthest Browse distance returns hidden place tier;
  - UNEXPLORED / IN PROGRESS / EXPLORED semantics correct;
  - non-exploration Gazetteer features are excluded from exploration-only filters;
  - ALL keeps ordinary Gazetteer features;
  - exactly one ROUTE checkbox exists;
  - MAP LAYERS + FILTER + IN PROGRESS + GRID/±60° controls present;
  - normal `updatePlaceLabels()` no longer rebuilds label DOM;
  - stable labels update position/visibility in place.
- Existing exploration system — PASS
- Exploration feedback / DEM-aware POIs — PASS
- Existing map-place tier/night-lighting test — PASS (night values unchanged)
- Progressive terrain loading — PASS
- Rover camera freedom/rebase — PASS
- Gravity — PASS
- Celestial model — PASS
- Real Earth/HYG stars — PASS
- Complete polar runtime/terrain/seam suite — PASS (16 seam cases)
- `npx vite build --emptyOutDir=false` — PASS (56 modules)

### Not changed
- user's night-lighting tuning
- DEM packed data / ranges
- SLDEM/LOLA seam data
- polar geometry
- LOD algorithms
- progressive terrain loading
- gravity physics
- celestial ephemerides / Earth / star catalog
- multiplayer protocol

## 2026-10-04 — Lunar Sim public UI, Debug HUD, and four-language support

### Scope and implementation
- Page title and visible brand: Lunar Sim / LUNAR SIM.
- Languages: English, Simplified Chinese, Japanese, Korean. Auto-select from browser language on first visit; persist manual selection under `lunar-sim-language`.
- Central translations: `src/i18n.js` (129 keys per language). Official Gazetteer proper names and original scientific descriptions remain source metadata.
- Localized static controls, dynamic Browse/Drive labels, gravity presets, celestial controls, exploration notifications, confirmations, POI categories, multiplayer connection/population labels, and local-map telemetry.
- Fixed mode switching reverting the Browse button to Chinese, and language switching resetting selected coordinates / current site name.
- Normal Drive HUD retains location, coordinates, elevation, speed and surface state. Removed recurring DEM source/scale/radius implementation prose.
- Browse controls shortened; obsolete "no polar driving DEM" claims removed. GRID is separate from the +/-60 degree provider-boundary layer. ALL / UNEXPLORED / IN PROGRESS / EXPLORED and route controls retained.
- Overview loading status becomes "Terrain ready" and hides after 1.8 seconds. It reappears when terrain begins loading again.
- Coordinate sign/range help is available in localized field tooltips.
- Debug HUD: button, close button, F10; default off, persisted under `lunar-sim-debug-hud`.
- Debug displays provider, block ID, active/max LOD, active mesh count, cached height tiles/packs, loaded blocks, lunar radius, floating origin, rover lat/lon/elevation, polar provider, and technical loader status.
- Debug values update at most four times per second. +/-60 provider boundaries are displayed only when Debug is enabled AND the boundary checkbox is selected. Preference: `lunar-sim-debug-provider-boundaries`.
- Local map retains heading/elevation and removes floating-origin E/N implementation details from normal telemetry.

### Existing draft and backup history
This session found partial UI/i18n changes already in the working tree, plus earlier backups. Those were reviewed and completed rather than overwritten with an older version.
- Earlier original-state backups retained: `index.html.bak_20261004_045910`, `src/main.js.bak_20261004_045910`, `src/browse/LunarBrowse.js.bak_20261004_045910`, `src/ui/RoverMiniMap.js.bak_20261004_045910`, `WORKLOG.md.bak_20261004_045910`.
- Before this session's completion edits, backups with suffix `.bak_20261004_0525` were made for:
  - index.html
  - src/main.js
  - src/i18n.js
  - src/browse/LunarBrowse.js
  - src/ui/RoverMiniMap.js
  - src/network/Multiplayer.js
  - WORKLOG.md
  - tools/lunar-data/test_browse_layers_filters.mjs

### Files to migrate to the open-source version
- `index.html`
- `src/main.js`
- `src/i18n.js`
- `src/browse/LunarBrowse.js`
- `src/ui/RoverMiniMap.js`
- `src/network/Multiplayer.js`
- `tools/lunar-data/test_open_source_ui_i18n.mjs`
- `tools/lunar-data/test_browse_layers_filters.mjs`
- This WORKLOG entry.
Do not publish the .bak files or workspace-only staging/browser-test files.

### Verification completed
- Node syntax checks: main, i18n, LunarBrowse, RoverMiniMap, Multiplayer — PASS.
- Open-source UI/i18n regression: four languages, equal key sets, known HTML keys, UTF-8 units, obsolete UI text removed, Debug-only technical fields — PASS.
- Browse exploration filters / far-hide / stable labels — PASS. Updated its obsolete GRID/60-degree text expectation to the new GRID control.
- Exploration/headlights/camera recenter — PASS.
- POI feedback / terrain-derived categories — PASS.
- Vite production build — PASS (57 modules). Test output went to workspace/tests/lunar-sim-ui-build with copyPublicDir=false; no large DEM data was copied. Existing bundle-size warning remains.
- Isolated headless Edge browser smoke test on a temporary local Vite server — PASS:
  - four language options; document language and controls switch correctly;
  - selected coordinates persist through language changes;
  - Debug button / close / F10 work;
  - entering Drive succeeds; language switching and Browse/Drive return remain localized;
  - current site name survives language changes;
  - live Debug values include SLDEM2015, block 00N_30N_E000_E045, LOD 8/8, cached tiles/packs, geographic rover position and elevation;
  - no uncaught JavaScript exceptions observed.
- Temporary browser and Vite server were closed after testing.

### Boundaries
- No edits to user-tuned night fill/Earthshine values, terrain data, DEM seam/LOD algorithms, gravity or astronomy calculations.
- Multiplayer changes affect only displayed connection/population text.
- No changes to package.json, package-lock.json, dependency files, README, download scripts or licenses.
- No GitHub upload/push performed in this task.

## 2026-10-04 — Defer driving DEM until explicit Drive entry

- Removed main.js's 120 ms landing prefetch timer, obsolete serial state, and selection-triggered prefetch call.
- Initial default selection and subsequent Browse selections now request only overview terrain (LOD0–2); they do not request the selected block's maximum-LOD driving samples.
- Explicit Drive entry still uses the existing switchSite/activateAt path, ground validation, critical landing meshes, and progressive far-field loading.
- Applied to both the development project and the open-source copy.
- Backups: src/main.js and this record file, suffix .bak_20261004_085015.
- Validation: JavaScript syntax, UI/i18n regression, and Vite production build passed.
- Browser network regression with browser cache disabled and a complete LOD8 dataset: initial Browse and two selections produced zero LOD3–8 pack requests. After clicking Drive, detailed terrain was requested, driving became available, and Browse/Drive return worked. No uncaught JavaScript exceptions.
- This removes premature driving-data requests; it does not eliminate the landing preparation required on the first explicit Drive entry. No measured speedup is claimed.

## 2026-10-04 — Development startup watcher and Browse imagery performance

### Changes
- Added vite.config.js with dependency scanning limited to index.html.
- Excluded public/, offline tools/, docs/, and .bak_* files from development watching. Ignoring parent directories prevents recursive watcher registration across generated DEM data.
- Source directories remain watched. Public assets are still served normally; production public-file copying is unchanged. After changing public assets, manually refresh the browser (automatic asset-triggered reload is disabled).
- LunarBrowse.js now uses 2K imagery for the initial global view. 4K requires camera distance below 270; 8K below 180. Upgrades wait for completed overview terrain and 2.5 seconds without camera interaction, in active/nonbusy Browse mode.
- Upgrade eligibility is checked both before fetching and before assigning the texture. A high-resolution upload may still briefly stall when a close-view upgrade occurs; it is removed from the default startup path, not made asynchronous.
- Same vite.config.js and LunarBrowse.js installed in development and open-source directories.
- Restart npm run dev to ensure the newly added Vite configuration is loaded.

### Backups
- Existing LunarBrowse.js and record files backed up with suffix .bak_20261004_092514 in both relevant directories.
- vite.config.js is new; remove that new file to revert configuration, and restore the corresponding Browse backup.

### Validation
- Full LOD8 data kept in place.
- Before: independent first-page HTTP requests timed out at 12/20 seconds; server profiler attributed about 13.2 of 15 seconds to filesystem watcher setup.
- After: fresh-server first-page HTTP response about 191 ms (Vite reported readiness in 1.817 seconds in that run).
- Comparable isolated headless Edge measurements: first contentful paint changed from 5.904 s to 0.856 s; first WebGL draw from 5.963 s to 0.899 s. These are local test results, not guaranteed timings on every browser.
- Initial texture upload: only 2K, about 40 ms in the measured run, instead of the previous 8K upload taking about 661 ms. Warm reload 2K upload was about 93 ms.
- Actual watcher inspection: 14 watched directories; src present; public/tools absent.
- High-LOD asset serving verified: LOD8 pack returned HTTP 200 and 2,163,200 bytes.
- Browser interaction regression: no startup 8K request; close zoom plus settled interaction successfully upgraded to 8K; no LOD3–8 requests on startup or two Browse selections; explicit Drive requested detailed data and entered Drive; Browse/Drive return and language refresh passed; no uncaught JavaScript exceptions.
- Syntax checks, Browse filter/stable-label regression, UI/i18n regression, and Vite production build passed.
- Temporary test servers/browser processes closed. No Git commit or push performed.


## 2026-10-04 — Performance-aware rover photo mode

### Changes
- Replaced the one-click canvas screenshot with a dedicated driving Photo Mode.
- Added rover-locked orbit and free camera modes, FOV, roll, movement speed, HUD hiding, camera reset, and keyboard controls.
- Added offline pause, slow motion (0.05x/0.25x/0.5x), resume, and single-frame stepping so airborne moments can be held. Multiplayer sessions remain live and disable simulation pause/slow motion to avoid desynchronization.
- Added editable UTC scene lighting time, optional depth of field with rover focus or double-click focus picking, aperture and blur controls.
- Added Raw, Cinema, Warm and Monochrome looks plus exposure, contrast, saturation, color temperature, vignette and grain controls.
- Added Lunar Sim mission/date, coordinate stickers, custom caption, 1x/2x/4K PNG export, and automatic GPU maximum-texture-size limiting.
- Photo post-processing is dynamically imported only when Photo Mode is first opened. Normal Browse/Drive startup does not request PhotoMode.js or allocate its render targets. GPU post-processing resources are released on exit.
- Added English, Simplified Chinese, Japanese and Korean Photo Mode UI strings.

### Controls and behavior
- P or the PHOTO button opens/closes Photo Mode in Drive.
- Locked camera: drag to orbit and use the wheel to zoom.
- Free camera: drag to look; WASD moves; Q/E moves vertically; Shift accelerates; wheel changes movement speed.
- H toggles HUD visibility; Space pauses/resumes offline simulation; Left/Right Arrow advances one frame; Escape exits.
- Depth of field is disabled by default to protect frame rate.

### Backups
- Development index.html, src/main.js, src/i18n.js and WORKLOG.md were backed up with suffix .bak_20261004_112015.
- The synchronized open-source-copy files and release checklist were backed up with the same suffix. src/photo/PhotoMode.js is new.

### Validation
- JavaScript syntax checks passed for main.js, i18n.js and PhotoMode.js.
- Vite production build passed: Photo Mode emitted as a separate 30.20 kB chunk (8.23 kB gzip).
- Headless Edge regression passed: Browse loaded, Drive entered, Photo Mode opened, HUD hid, required controls existed, depth of field and Cinema preset rendered, PNG export completed, and exit restored the driving UI.
- Exported PNG dimensions and file integrity were verified.
- Lazy-load regression passed: PhotoMode.js was absent from startup resource requests and appeared only after opening Photo Mode.
- No uncaught JavaScript exceptions were observed.
- Synchronized to lunar sim. The GitHub test folder was not modified.


## 2026-10-04 — Photo Mode pause, slow-motion and frame-step fix

### Root cause
- Photo Mode disabled rover driving input, but RoverController.update returned immediately whenever input was disabled. This stopped the complete rover simulation, including inertia, airborne motion and gravity, so slow motion and frame step had no visible physical effect.
- The frame-step keyboard shortcut was also ignored while the time-rate select retained focus.

### Changes
- RoverController now separates input acceptance from physics advancement. Photo Mode blocks new throttle/steering/brake input while existing motion, suspension, airborne motion and gravity continue using the selected simulation delta.
- Selecting any nonzero time rate resumes simulation immediately; selecting 0x pauses it.
- STEP and Left/Right Arrow advance one 1/30-second simulation frame and remain paused afterward.
- Left/Right Arrow now work even when the time-rate select has focus, then remove focus so subsequent shortcuts remain reliable.
- Added visible localized simulation state: paused, current rate, and frame-advanced confirmation in English, Simplified Chinese, Japanese and Korean.

### Backups
- Development RoverController.js, PhotoMode.js, index.html, i18n.js and WORKLOG.md backed up with suffix .bak_20261004_123730.
- The synchronized lunar sim files and release checklist use the same backup suffix.

### Validation
- JavaScript syntax checks and Vite production build passed.
- Isolated physics regression: with input disabled and initial speed 6 m/s, a 0.5-second update advanced northing from 0 to 1.774666 m and reduced speed through normal drag, proving physics no longer stops with input.
- Headless Edge interaction regression: entering Photo Mode initially showed paused/0x; changing to 0.5x showed the running state and PAUSE action; pressing an arrow while the select had focus changed to 0x, showed RESUME and displayed the frame-advanced confirmation.
- No browser JavaScript exceptions observed.
- Synchronized to lunar sim. The GitHub test folder was not modified.


## 2026-10-04 — Photo Mode shortcut help and forward-step clarification

- Added visible Photo Mode shortcut help beneath the TIME controls: Space pause/resume, Right Arrow step, H HUD toggle, and Esc exit.
- Added P to the Photo Mode title so the entry/exit shortcut remains visible after the driving HUD is hidden.
- Added the new title and shortcut help in English, Simplified Chinese, Japanese and Korean.
- Removed Left Arrow from frame stepping. The current implementation has no rewind buffer, so only Right Arrow and STEP advance one frame; this avoids implying backward playback.
- Escape now exits Photo Mode even when a form control has focus.
- Development PhotoMode.js, index.html, i18n.js and WORKLOG.md backed up with suffix .bak_20261004_132342. Matching lunar sim files and its release checklist use the same suffix.
- JavaScript syntax and shortcut binding checks passed.
- Synchronized to lunar sim. The GitHub test folder was not modified.


## 2026-10-04 — Mode-specific Photo Mode camera guidance

- Replaced the combined camera help with live mode-specific status and controls.
- Rover Lock now shows only orbit and wheel zoom because free movement keys are inactive in that mode.
- Free Camera now shows look, movement-speed wheel control, WASD movement, Q/E height and Shift boost.
- Added an explicit current-camera-mode label. The toggle button now describes the action: switch to Free Camera while locked, or lock the rover while free.
- Added all new status, button and help strings in English, Simplified Chinese, Japanese and Korean.
- Development PhotoMode.js, index.html, i18n.js and WORKLOG.md backed up with suffix .bak_20261004_134824. Matching lunar sim files and release checklist use the same suffix.
- JavaScript syntax checks and headless Edge interaction tests passed. Both camera modes and all four language refreshes were verified with no JavaScript exceptions.
- Synchronized to lunar sim. The GitHub test folder was not modified.

## 2026-10-05 12:29 - Photo Mode top button / preset visibility
- Backups created before editing: src/ui/skins.js.bak_20261005_122953, src/ui/skins.css.bak_20261005_122953, WORKLOG.md.bak_20261005_122953.
- src/ui/skins.js: added promotePhotoButton() and moved the existing #photo-button to document.body during skin initialization so it remains available even when the environment/celestial panel is collapsed. Existing click binding is preserved because the same DOM node is moved, not recreated.
- src/ui/skins.css: removed the rule that hid .skin-photo-primary and #skin-photo-presets whenever an advanced photo fold was open. Added fixed top positioning for the promoted Photo Mode button and explicit visibility guards for camera controls/presets.
- Kept enhancePhotoMode() and watchPhotoMode() enabled. No changes to main.js or PhotoMode.js.

## 2026-10-05 14:48 - Drive-only Photo button + composition grid
- Backups created before editing: src/ui/skins.js.bak_20261005_144821, src/ui/skins.css.bak_20261005_144821, WORKLOG.md.bak_20261005_144821.
- src/ui/skins.js: the promoted #photo-button now mirrors Browse/Drive state from #browse-panel.hidden: hidden in Browse Mode, visible only in Drive Mode.
- src/ui/skins.css: restored a non-interactive rule-of-thirds (3x3 composition) overlay while #photo-mode is open. The guide uses a body pseudo-element below the Photo Mode panel and does not affect PNG capture.
- Existing enhancePhotoMode() / watchPhotoMode() behavior kept enabled. No changes to main.js or PhotoMode.js.

## 2026-10-05 18:35 - Sync GitHub Pages-safe common fixes back to development tree
- Backup created at: `sync_backups/github_common_20261005_183514/`.
- Synced from `lunar sim` to `lunar-rover-threejs-final`: `src/browse/LunarBrowse.js`, `src/ui/skins.js`, `src/ui/skins.css`, `src/vehicle/RoverVisual.js`, `src/astronomy/LunarCelestialSystem.js`, `src/exploration/ExplorationManager.js`.
- Purpose: bring back portable `BASE_URL` handling for browse albedo, Photo Mode preview imagery, rover model, Earth textures, star catalog, and lunar gazetteer.
- Intentionally NOT synced: `vite.config.js`, `README.md`, `src/terrain/GlobalHeightTileLoader.js`, `src/network/Multiplayer.js`, or GitHub Actions workflow, because those include GitHub/open-source deployment behavior that should remain separate from the main development tree.
`n- Validation: all 6 synced files hash-match the `lunar sim` source versions. `vite.config.js`, `README.md`, `src/terrain/GlobalHeightTileLoader.js`, and `src/network/Multiplayer.js` were confirmed unchanged/not synced.`n- Build validation reached Vite transform successfully (`72 modules transformed`) but failed during public asset copy with `ENOSPC: no space left on device` while copying LOD7 DEM data into `dist/`. This is a disk-space/output-copy issue, not a JavaScript compile error. No cleanup or deletion was performed.


## 2026-10-06 小地图显示方尖碑位置
- 修改文件：
  - src/exploration/ExplorationManager.js
  - src/ui/RoverMiniMap.js
- 功能：
  - 新增 obeliskLocalPoint()，复用现有 obelisk:featureId 确定性随机规则计算方尖碑局部坐标，保证与 3D 场景方尖碑位置一致。
  - 小地图新增 drawObelisk()，在当前探索区域的方尖碑已解锁且“显示方尖碑”开关开启时绘制专用方尖碑图标。
  - 方尖碑超出当前小地图视野时不绘制；缩放进入视野后自动出现。
- 兼容性：
  - 不改变存档结构。
  - 不改变 POI、路线、多人车辆或 3D 方尖碑逻辑。
  - 沿用现有 showObelisks 设置。
- 备份：
  - src/exploration/ExplorationManager.js.bak_20261006_041325
  - src/ui/RoverMiniMap.js.bak_20261006_041325
  - WORKLOG.md.bak_20261006_041325


## 2026-10-06 移动设备操作与响应式 UI
- 目标：解决手机/平板无法驾驶，以及现有桌面 HUD 在移动端占满屏幕的问题。
- 修改文件：
  - index.html
  - src/main.js
  - src/vehicle/RoverController.js
  - src/ui/skins-hotfix.css
- 移动输入：
  - RoverController 增加虚拟按键输入，与原键盘 W/A/S/D/Shift 共用同一驾驶逻辑。
  - 移动端新增前进、后退、左转、右转、刹车触控按钮；支持 pointer capture，松手/取消/失焦会清理输入，避免卡键。
  - 新增移动端车灯、镜头回中、拍照快捷按钮。
  - 3D 场景其余区域继续保留 pointer 相机拖拽，不用虚拟摇杆覆盖整个画面。
- 移动 UI：
  - 增加 viewport-fit=cover 与 safe-area inset 支持。
  - 桌面右侧环境/天体/探索/小地图面板在移动端默认隐藏，改为右上角菜单打开的可滚动设置抽屉。
  - 皮肤/语言/Debug 顶部工具在移动端默认隐藏，同样由菜单展开。
  - Browse/Return 按钮移到移动端左上角，避免占据屏幕中央。
  - 已有“选址与图层”折叠卡在移动端限制为约 390px 宽；展开状态限制为约 420px 宽并可滚动，覆盖 A/B/C 三套皮肤的桌面强制布局。
  - HUD 只保留精简地点、速度等核心信息；隐藏桌面快捷键说明、品牌徽章和非必要网络文字。
  - Photo Mode 在移动端变为安全区内可滚动面板。
- 桌面兼容：
  - 移动样式仅在 max-width:900px 或 pointer:coarse 下生效。
  - 原桌面键盘操作与三套 UI 皮肤结构不变。
- 备份：
  - index.html.bak_20261006_091930
  - src/main.js.bak_20261006_091930
  - src/vehicle/RoverController.js.bak_20261006_091930
  - src/ui/skins-hotfix.css.bak_20261006_091930
  - WORKLOG.md.bak_20261006_091930


## 2026-10-06 移动端 UI / 浏览交互第二轮修正
- 根据真机横屏测试修正 4 个问题。
- 浏览模式：
  - 折叠后的“选址与图层”卡宽度由约 390px 降到最多 230px，并压缩标题、坐标和按钮高度，避免覆盖月球主体。
  - 粗指针/触摸设备显式设置 OrbitControls：单指 ROTATE、双指 DOLLY_ROTATE，并禁用移动端 PAN；旋转 target 固定为月心 (0,0,0)。
  - 桌面仍保留原有鼠标平移能力。
- 驾驶模式：
  - 将 minimap 从 hud-panels 设置抽屉结构中移出，成为独立常驻 HUD。
  - 移动端小地图约 138px 宽；展开设置抽屉时自动降透明度并停止接收触摸。
  - 顶部皮肤/语言/Debug 工具强制为单行 46px 高紧凑栏，下面设置抽屉从 112px 起始，消除相互覆盖。
- 拍照模式：
  - 横屏移动设备改为右侧最多 310px / 42vw 的窄 inspector。
  - 竖屏窄设备仍允许安全区内接近全宽。
- 修改文件：index.html、src/browse/LunarBrowse.js、src/ui/skins-hotfix.css、WORKLOG.md
- 备份：index.html.bak_20261006_101234、src/browse/LunarBrowse.js.bak_20261006_101234、src/ui/skins-hotfix.css.bak_20261006_101234、WORKLOG.md.bak_20261006_101234


## 2026-10-06 移动端驾驶改为虚拟摇杆
- 目标：解决前进/后退/左右按钮分散占用屏幕、右侧按钮与小地图争夺空间的问题。
- 修改文件：
  - index.html
  - src/main.js
  - src/ui/skins-hotfix.css
- 实现：
  - 删除移动端独立的左/右转向和前进/后退四个方向按钮，改为左下单一虚拟摇杆。
  - 摇杆当前仅映射现有虚拟按键，不修改 RoverController 车辆物理：上=W、下=S、左=A、右=D，斜向会同时产生两个按键。
  - 使用 28% dead zone，摇杆超出半径时限幅；松手、pointercancel、lostpointercapture、窗口失焦都会回中并清空虚拟输入，防止卡键。
  - 右下仅保留独立刹车按钮 ShiftLeft；右侧大面积空间释放给小地图。
  - 车灯 / 镜头回中 / 拍照三个快捷按钮移到摇杆上方。
  - 展开设置菜单时摇杆与刹车继续禁用，避免误操作。
- 兼容性：
  - 桌面 W/A/S/D/Shift 不变。
  - RoverController 不修改，继续复用上一轮 virtualKeys 输入层。
  - 此版仍为数字式 WASD 映射，暂未改为模拟量油门/转向。
- 备份：
  - index.html.bak_20261006_102721
  - src/main.js.bak_20261006_102721
  - src/ui/skins-hotfix.css.bak_20261006_102721
  - WORKLOG.md.bak_20261006_102721


## 2026-10-06 移动端刹车按钮位置调整
- 目标：解决移动端刹车按钮遮挡右侧常驻小地图的问题。
- 修改文件：
  - src/ui/skins-hotfix.css
  - WORKLOG.md
- 调整：
  - 横屏/粗指针设备：刹车按钮从右下移动到左下摇杆右上方，约位于左侧 154px、底部 92px。
  - 竖屏窄设备：使用更紧凑的位置与 54px 按钮尺寸。
  - 不修改刹车输入逻辑，仍然映射 ShiftLeft。
  - 不修改摇杆、小地图、车辆物理和桌面布局。
- 备份：
  - src/ui/skins-hotfix.css.bak_20261006_110352
  - WORKLOG.md.bak_20261006_110352


## 2026-10-06 陡坡车体穿地修复
- 复现/诊断坐标：26.0553N, 3.5654E。
- 诊断结果：
  - 该点位于 SLDEM block `00N_30N_E000_E045` 内部，不是 block/provider seam。
  - LOD8 tile 为 `(20,33)`，坐标离 tile 边缘约 1 km 以上。
  - 该点 DEM 双线性高度与实际 LOD8 渲染三角面插值高度仅约 0.02 m 差异，排除明显的 render/physics surface 脱钩。
  - 地点为明显斜坡；原逻辑姿态由 L/R/F/B 决定，但车体中心高度仅使用 `C.h + bodyClearance`，未约束六轮 footprint 中局部凸起对姿态平面的穿透。
- 修改：
  - 仅修改 `src/vehicle/RoverController.js`。
  - 保留原 L/R/F/B 法线与姿态算法。
  - 新增六轮接地点 support envelope：对每个轮位计算当前姿态平面理论高度，取 `actualGround - planeY` 的最大正值作为 `supportLift`。
  - `groundY` 改为 `C.h + supportLift + bodyClearance`。
  - 在理想平面斜坡上 `supportLift≈0`，不会因为坡度本身把车辆额外抬高；只有曲率/局部凸起会补偿，避免车体或轮组切入 terrain mesh。
  - 未修改 DEM、LOD、edge morph、stitch、地形数据或移动端控制。
- 备份：
  - `src/vehicle/RoverController.js.bak_20261006_130620`
  - `WORKLOG.md.bak_20261006_130620`


## 2026-10-24 移动端浏览模式双指缩放乱转修复
- 问题：Browse Moon 移动端双指 pinch 缩放时，月球会同时明显旋转。
- 原因：`LunarBrowse.js` 将双指手势配置为 `THREE.TOUCH.DOLLY_ROTATE`，OrbitControls 会同时执行缩放和旋转。
- 修改：
  - 单指继续使用 `THREE.TOUCH.ROTATE`。
  - 双指从 `THREE.TOUCH.DOLLY_ROTATE` 改为 `THREE.TOUCH.DOLLY_PAN`。
  - 继续保持 `controls.enablePan = false`，因此双指手势只执行 dolly/zoom，不执行 pan，也不执行 rotate。
  - 不修改相机目标、缩放距离、桌面鼠标控制或驾驶模式。
- 备份：
  - `src/browse/LunarBrowse.js.bak_20261024_144905`
  - `WORKLOG.md.bak_20261024_144905`


## 2026-10-24 移动端 Browse 放大后单指旋转过快修复
- 问题：月球缩小时单指旋转速度合适，但放大后仍保持同样角速度，导致屏幕上的月面移动过快。
- 修改：
  - 仅对粗指针/移动端启用动态 `controls.rotateSpeed`。
  - 以 Browse 默认聚焦距离 `310` 为基准：该距离及更远处保持原始速度 `1.0`。
  - 相机越靠近月面，单指旋转速度按 `sqrt((distance - RADIUS) / (310 - RADIUS))` 平滑降低。
  - 最低速度限制为 `0.12`，避免贴近月面时几乎无法移动。
  - 双指仍保持纯缩放，不恢复旋转。
  - 桌面鼠标旋转速度不变。
- 备份：
  - `src/browse/LunarBrowse.js.bak_20261024_150420`
  - `WORKLOG.md.bak_20261024_150420`


## 2026-10-24 Browse 真实 DEM 局部动态细分
- 目标：提高 Browse 模式近距离真实地形清晰度；明确禁止程序噪声/伪造月面细节。
- 架构：保留现有全月 LOD0-2 作为稳定基底，只在相机正对区域叠加更高 LOD 的真实 DEM。
- 动态等级：
  - distance >= 165：关闭局部细化
  - 138-165：LOD3
  - 120-138：LOD4
  - 110-120：LOD5
  - 105-110：LOD6
  - 103.8-105：LOD7
  - <103.8：桌面 LOD8；移动端最高 LOD7
- 局部范围：LOD3-6 采用中心 3x3 tiles；LOD7/8 采用中心 5x5 tiles，避免把全球高 LOD 一次性加载进内存。
- 使用与现有全局 DEM 相同的 `GlobalHeightTileLoader`，数据仍为 SLDEM2015/LOLA，未生成任何程序地形。
- 新增独立 refinement group/material；高 LOD 覆盖层使用 polygon offset 减少与低 LOD 基底的 z-fighting。
- refinement material 与现有真实 NASA/LROC albedo 共享同一张当前 2K/4K/8K 贴图。
- 重要限制：当前全月 albedo 最高仍为 8192px；本次提升的是几何/地形清晰度，照片本身的像素模糊不会被伪造细节掩盖。后续若加入真实高分辨率 LROC imagery tiles，可直接接到此局部 refinement 架构。
- 未修改 DEM 数据文件、驾驶模式或程序噪声。
- 备份：
  - `src/browse/LunarBrowse.js.bak_20261024_151947`
  - `WORKLOG.md.bak_20261024_151947`


## 2026-10-24 回退 LROC tiled imagery / image pyramid
- 用户确认该方案效果不理想，回退整套真实 LROC tiled imagery / image pyramid 方案。
- 已恢复到 `20261024_161654` 备份点：
  - `src/browse/LunarBrowse.js`
  - `public/moon/albedo/browse-albedo.json`
  - `WORKLOG.md` 基线后重新追加本回退记录。
- 一并撤销：
  - imagery pyramid 运行时加载逻辑。
  - imagery LOD3 / 16K tile 材质缓存逻辑。
  - 为该方案后续加入的 Browse refinement replacement/cutout 逻辑。
- 保留更早已确认的功能：
  - 移动端双指只缩放。
  - 移动端单指旋转速度随缩放动态降低。
  - Browse 真实 DEM 局部动态 LOD refinement。
- `public/moon/albedo/pyramid/` 已移出运行目录，没有永久删除。
- 回退前完整快照：
  - `E:/AI_game_dev/lunar-rover/lunar-rover-threejs-multiplayer-v2/lroc_pyramid_rollback_backup_20261024_170506`


## 2026-10-24 回退 Browse Terrain Detail Mode
- 用户测试后确认效果不理想，回退整批 Terrain Detail Mode / 停用 8K albedo 改动。
- 已恢复到 20261024_171338 备份点：
  - src/browse/LunarBrowse.js
  - public/moon/albedo/browse-albedo.json
  - WORKLOG.md 基线后重新追加本回退记录。
- 一并撤销：
  - 近距离隐藏 albedo sphere。
  - MeshStandardMaterial 纯灰真实 DEM 显示。
  - DirectionalLight / AmbientLight 地形照明。
  - Terrain Detail Mode 115/120 距离切换。
  - Browse 运行时最高 4K 的限制；恢复此前 albedo 加载逻辑。
- 保留更早功能：
  - 移动端双指只缩放。
  - 移动端单指旋转速度随缩放降低。
  - Browse 真实 DEM 局部动态 LOD refinement。
- 回退前完整快照：
  - E:/AI_game_dev/lunar-rover/lunar-rover-threejs-multiplayer-v2/terrain_detail_rollback_backup_20261024_174506


## 2026-10-24 Browse 近景小地图式 DEM Raster 实验
- 目标：当 Browse 放大到 albedo 开始明显模糊时，尝试复用驾驶模式 RoverMiniMap 的真实 DEM 高度栅格技术显示地表。
- 核心思路：
  - 不再叠加新的 imagery，不生成程序噪声，不做近景 3D 光照材质。
  - 近景时从 GlobalHeightTileLoader 直接采样真实 DEM 高度。
  - 采用与 RoverMiniMap.updateTerrain() 相同的局部 min/max 高度归一化灰度方案生成 Canvas raster。
  - 生成 256x144 内部栅格，再由浏览器平滑放大到视口。
- 切换：
  - camera distance < 115 进入 Local DEM Raster。
  - camera distance > 120 退出，恢复原 Browse。
  - 拖动/缩放交互过程中暂时隐藏旧 raster，避免显示滞后的地表；停止交互 180ms 后重采样。
- DEM 加载：
  - 根据相机中心经纬度和当前缩放计算局部纬经跨度。
  - 先粗采样当前视野所需 tile key，再按需加载真实 DEM tiles。
  - 桌面最多目标 112 tiles，移动端 72；超过上限会自动降低 DEM LOD，避免一次性加载过多。
  - GitHub 版仍会通过 block.maxLod 自动限制实际最高 LOD。
  - Raster 模式下清除额外 3D refinement meshes，避免重复占用 mesh 内存。
- 当前 raster 仅表达真实 DEM 高度，不包含 albedo、程序 crater、假 normal、假纹理。
- 验证：
  - node --check src/browse/LunarBrowse.js 通过。
  - npm run build 通过（72 modules transformed）。
- 备份：
  - src/browse/LunarBrowse.js.bak_20261024_175259
  - WORKLOG.md.bak_20261024_175259


## 2026-10-24 Local DEM 拖动时保持显示
- 问题：进入 Local DEM raster 后，拖动月球时旧实现会隐藏 raster canvas，导致底层 albedo 暂时重新露出；松手后才恢复 Local DEM。
- 修改：
  - Local DEM 模式一旦进入，canvas 在整个拖动/缩放手势期间始终保持 visible。
  - 不再在 browseInteracting=true 时切回 albedo。
  - 拖动中约每 120ms 尝试刷新一次 Local DEM raster。
  - 非拖动状态约每 180ms 节流刷新。
  - 仍保留 localRasterPending 单飞保护，避免多个异步 tile/raster 更新并发堆积。
- 验证：
  - node --check src/browse/LunarBrowse.js 通过。
  - npm run build 通过（72 modules transformed）。
- 备份：
  - src/browse/LunarBrowse.js.bak_20261024_181102
  - WORKLOG.md.bak_20261024_181102


## 2026-10-24 Local DEM 地点点标记补偿
- 问题：Local DEM canvas 位于 WebGL 之上，USGS/IAU 地点的 WebGL THREE.Points 被遮住，但 DOM 名称仍可见。
- 修改：
  - 在现有 browse-place-label DOM 结构中为每个地点增加一个小圆点 span。
  - 圆点位置直接复用 updatePlaceLabels() 已计算的 pointX/pointY 屏幕坐标，因此与名称保持同一地点。
  - 圆点仅在 Local DEM 模式且 mapPlacesMode=all 时显示；普通 Browse 仍使用原 WebGL 点，不重复显示。
  - 地点名称、筛选、点击、探索状态和原 nomenclature 数据均未修改。
  - 隐藏/切换标签时同步隐藏 DOM 圆点，避免残留。
- 验证：
  - node --check src/browse/LunarBrowse.js 通过。
  - npm run build 通过（72 modules transformed）。
- 备份：
  - src/browse/LunarBrowse.js.bak_20261024_182120
  - WORKLOG.md.bak_20261024_182120


## 2026-10-24 Local DEM 地点投影统一
- 问题：Local DEM raster 使用二维等经纬矩形映射，而地点点/名称仍沿用 3D 球体透视投影，导致地点越离视野中心偏差越明显。
- 修改：
  - Local DEM 每次 raster 成功生成后保存实际使用的 centerLat / centerLon / latSpan / lonSpan。
  - Local DEM 模式下，地点点和名称使用与 raster 完全相同的二维经纬映射：
    - x = 0.5 + wrappedLonDelta / lonSpan
    - y = 0.5 - (featureLat - centerLat) / latSpan
  - 经度差做 +/-180 度 wrap，避免跨 0/360 边界时跳变。
  - 普通 Browse 模式继续使用原有 globePoint + camera.project 的 3D 球面投影。
  - 退出 Local DEM 时清空 localRasterView，防止旧视野参数污染普通 Browse。
  - 地点数据本身、名称、筛选、点击和 popup 内容均未修改；由于 label/dot 使用统一后的屏幕位置，popup 点击锚点也随之回到正确地点。
- 验证：
  - node --check src/browse/LunarBrowse.js 通过。
  - npm run build 通过（72 modules transformed）。
- 备份：
  - src/browse/LunarBrowse.js.bak_20261024_183433
  - WORKLOG.md.bak_20261024_183433


## 2026-10-24 回退经度显示统一改动
- 用户指出上一轮将“经度体系为 0-360°”理解成“所有显示都不再使用 E/W”是错误理解。
- 已完整恢复到 20261024_184740 备份点：
  - src/geo/LunarCoordinates.js
  - src/browse/LunarBrowse.js
  - WORKLOG.md 基线后重新追加本回退记录。
- 恢复内容包括：
  - formatLatLon() 原有 E/W 显示规则。
  - Browse 月球车 HUD 原有 E/W 显示规则。
  - 地点 popup 原有经度显示。
- 保留更早已经确认的 Local DEM、地点点补偿和 Local DEM 地点投影统一修复。
- 验证：
  - src/geo/LunarCoordinates.js 与备份 SHA-256 一致。
  - src/browse/LunarBrowse.js 与备份 SHA-256 一致。
  - node --check 通过。
  - npm run build 通过（72 modules transformed）。


## 2026-10-24 坐标输入改为 Google Earth 式有符号经纬度
- 目标：输入坐标使用有符号经纬度，而不是要求经度输入 0-360。
- 输入规则：
  - 纬度：-90..90；负数=南纬，正数=北纬。
  - 经度：-180..180；负数=西经，正数=东经。
- 内部地理系统保持不变：
  - 提交坐标时，经度通过 normalizeLon360() 转换回内部 0-360。
  - DEM block、地形采样、导航和现有经度计算均不修改。
- 回填规则：
  - 点击月面/选择地点后，内部 0-360 经度转换为 signed longitude 回填输入框。
  - 例如内部 350° 回填为 -10°；内部 10° 回填为 10°。
- 显示：
  - 保留现有 E/W 格式化显示，不再改成纯 0-360 显示。
- UI：
  - index.html 的经度 input 从 min=0,max=360 改为 min=-180,max=180。
  - 中英日韩 longitudeHint 同步改成负数=西经、正数=东经。
- 验证：
  - node --check src/main.js 通过。
  - node --check src/i18n.js 通过。
  - npm run build 通过（72 modules transformed）。
- 备份：
  - index.html.bak_20261024_190113
  - src/main.js.bak_20261024_190113
  - src/i18n.js.bak_20261024_190113
  - WORKLOG.md.bak_20261024_190113


## 2026-10-24 补齐地点 popup 经度 E/W 显示并全局检查
- 问题：地点 popup 仍把经度硬编码为 E，经度在西半球时也会错误显示为东经；同时南纬会保留负号再追加 S。
- 修改：
  - popup 纬度改为绝对值 + N/S。
  - popup 经度按内部 0-360 转换为正确的 E/W：<=180 显示 E；>180 显示 360-lon 的 W。
- 全局复查结果：
  - 顶部选点/驾驶 UI 通过 formatLatLon()，E/W 正确。
  - Browse 月球车 HUD 已有正确 E/W 转换。
  - RoverMiniMap 通过 formatLatLon()，E/W 正确。
  - coordinate form 已使用 signed longitude 输入：-180..180，负=西经、正=东经。
  - config.js 中 45°E/90°E 只属于边界测试点名称/注释，不是用户坐标显示，未改。
- 验证：
  - node --check src/browse/LunarBrowse.js 通过。
  - npm run build 通过（72 modules transformed）。
- 备份：
  - src/browse/LunarBrowse.js.bak_20261024_190647
  - WORKLOG.md.bak_20261024_190647


## 2026-10-24 天体视觉尺寸按参考月亮校准
- 用户要求忽略上一轮“保持纯物理真实角直径”的建议，改为参考上传的月亮照片调整地球和太阳的视觉尺寸。
- 参考图尺寸：2048x1151；月亮亮盘直径约 68 px，约占画面高度 5.9%。
- 当前驾驶相机基准 FOV 约 56°；原物理角直径对应地球约占画面高度 3.4%，太阳约 0.9%。
- 新增纯视觉系数：
  - EARTH_VISUAL_SCALE = 1.75
  - SUN_VISUAL_SCALE = 6.2
- 这些系数只改变可见圆盘尺寸；天文方向、距离、相位、地球纹理姿态、太阳光方向和 astronomy-engine 计算均保持不变。
- 地球仍按真实 angularDiameterDeg 计算基础半径后乘视觉系数。
- 太阳仍按真实 angularDiameterDeg 计算基础直径后乘视觉系数。
- 验证：
  - node --check src/astronomy/LunarCelestialSystem.js 通过。
  - npm run build 通过（72 modules transformed）。
- 备份：
  - src/astronomy/LunarCelestialSystem.js.bak_20261024_200054
  - WORKLOG.md.bak_20261024_200054


## 2026-10-24 地球视觉尺寸按参考月亮×3.7重新校准
- 用户明确要求以同尺寸参考月亮照片作为视觉标尺，不再按纯物理 FOV 视觉大小保守处理。
- 参考月亮亮盘约 70 px。
- 目标地球亮盘按月球视直径的 3.7 倍计算：70 × 3.7 ≈ 259 px。
- 当前游戏地球主体约 50 px，因此需要在当前版本基础上放大约 259 / 50 ≈ 5.18 倍。
- 当前 EARTH_VISUAL_SCALE 原为 1.75，因此新值约 1.75 × 5.18 ≈ 9.06。
- 实际设置：
  - EARTH_VISUAL_SCALE = 9.05
  - SUN_VISUAL_SCALE = 6.2（本轮不改）
- 仅改变地球可见圆盘尺寸；天文方向、距离、相位、地球纹理旋转、太阳光照和 astronomy-engine 计算保持不变。
- 验证：
  - node --check src/astronomy/LunarCelestialSystem.js 通过。
  - npm run build 通过（72 modules transformed）。
- 备份：
  - src/astronomy/LunarCelestialSystem.js.bak_20261024_202508
  - WORKLOG.md.bak_20261024_202508


## 2026-10-24 太阳视觉尺寸按参考月亮校准
- 用户要求太阳直径视觉上与参考月亮照片中的月亮相同。
- 参考月亮亮盘约 70 px。
- 当前驾驶相机基准 FOV 约 56°，太阳真实角直径约 0.53°，未加视觉放大时约对应 10 px。
- 因此目标视觉系数约为 70 / 10 ≈ 7.0。
- 实际设置：
  - EARTH_VISUAL_SCALE = 9.05（保持上一轮）
  - SUN_VISUAL_SCALE = 7.0
- 仅改变太阳可见圆盘尺寸；太阳天文方向、距离、太阳光照方向和 astronomy-engine 计算保持不变。
- 验证：
  - node --check src/astronomy/LunarCelestialSystem.js 通过。
  - npm run build 通过（72 modules transformed）。
- 备份：
  - src/astronomy/LunarCelestialSystem.js.bak_20261024_211051
  - WORKLOG.md.bak_20261024_211051


## 2026-10-25 修复高速坡面车体穿地/悬空
- 现象：高速下坡时车体会低于地面，高速上坡时会高于地面；减速后逐渐恢复。
- 根因：RoverController 的可见车体 X/Z 使用指数 lerp 追赶逻辑位置，但 Y 每帧已经按最新逻辑位置的地面高度设置。
  - 高速下坡：可见车体仍滞后在后方高地，Y 却已采用前方低地高度，因此视觉上埋地。
  - 高速上坡：可见车体仍滞后在后方低地，Y 却已采用前方高地高度，因此视觉上悬空。
  - 减速后 X/Z 逐渐追上逻辑位置，所以误差自行消失。
- 修改：
  - 非 hard update 时，车体 position.x / position.z 直接使用 targetPos.x / targetPos.z，不再做位置 lerp。
  - position.y 仍使用现有 bodyY。
  - grounded 状态下的 quaternion slerp 姿态平滑保留。
  - 跳跃/离地 verticalVelocity、grounded、supportLift、地面采样和 DEM 逻辑均未修改。
- 预期：高速上下坡时可见车体与用于地面采样的逻辑位置保持一致，不再产生速度相关的穿地/悬空。
- 验证：
  - node --check src/vehicle/RoverController.js 通过。
  - npm run build 通过（72 modules transformed）。
- 备份：
  - src/vehicle/RoverController.js.bak_20261025_065252
  - WORKLOG.md.bak_20261025_065252


## 2026-10-25 新功能：保持当前向前速度（Cruise Control）
- 目标：增加一个按钮，启用后保持月球车当前向前移动速度。
- 交互：
  - 当前速度必须 > 0.05 m/s 才能启用定速。
  - 启用时精确记录当前向前速度为 cruiseSpeed。
  - 松开 W / 移动端前推摇杆后，车辆不再自然衰减，而是保持 cruiseSpeed。
  - 转向 A/D 或移动端左右摇杆不会取消定速。
  - W、S 或 Shift 刹车会立即取消定速，把纵向控制权交还玩家。
  - 地形覆盖缺失、越界导致车辆被强制减速/停车时自动取消定速。
  - reset、clearInputs、窗口失焦/拍照模式清输入时取消定速。
- UI：
  - 桌面 ROVER · EXPLORATION 面板新增独立 CRUISE / 定速按钮。
  - 移动端快捷操作区新增 ⇥ 定速按钮。
  - 激活时按钮使用 is-active 高亮，并设置 aria-pressed。
  - 支持英/中/日/韩四语：CRUISE ON/OFF、定速开启/关闭、クルーズ ON/OFF、정속 주행 켬/끔。
- 修改文件：
  - src/vehicle/RoverController.js
  - src/main.js
  - src/i18n.js
  - index.html
- 实现原则：
  - 定速状态由 RoverController 统一管理，不通过伪造持续 KeyW 输入实现。
  - 只锁定前向速度，不锁转向。
- 验证：
  - node --check src/vehicle/RoverController.js 通过。
  - node --check src/main.js 通过。
  - node --check src/i18n.js 通过。
  - npm run build 通过（72 modules transformed）。
- 备份：
  - src/vehicle/RoverController.js.bak_20261025_084014
  - src/main.js.bak_20261025_084014
  - src/i18n.js.bak_20261025_084014
  - index.html.bak_20261025_084014
  - WORKLOG.md.bak_20261025_084014


## 2026-10-25 修复：按住 W 时无法启用定速
- 根因：启用定速后的下一帧仍检测到 W 对应 throttle > 0，旧逻辑把任何纵向输入都当成“用户接管”，因此定速刚开启就立即取消。
- 修复：
  - 新增 cruiseForwardHeldAtEnable 状态。
  - 如果启用定速时 W 已经处于按下状态，先接受这次持续按压，不取消定速。
  - 玩家松开 W 一次后，状态解除。
  - 此后再次按 W、按 S 或刹车，仍会正常取消定速。
  - 转向不取消定速。
- 修改文件：src/vehicle/RoverController.js
- 备份：src/vehicle/RoverController.js.bak_20261025_092356
- 验证：
  - node --check 通过。
  - npm run build 通过（72 modules transformed）。


## 2026-10-25 移动端巡航改为摇杆上拉锁定
- 用户要求移动端取消独立巡航按钮，改为类似移动游戏的“向上拉出一定范围进入巡航”手势。
- 交互：
  - 普通向上推摇杆：正常前进/加速。
  - 继续向上拉超过普通摇杆半径约 1.35 倍，且方向基本朝上时，进入巡航待锁定状态。
  - 待锁定时摇杆拇指视觉上会真正拉出普通圆环，并高亮；支持设备上会触发一次轻微振动反馈。
  - 在待锁定状态直接松手：调用 RoverController.setCruise(true)，锁定当前向前速度。
  - 拉回普通范围后再松手：不启用巡航。
  - pointercancel / lostpointercapture 不会误触发巡航。
  - 已启用巡航后，再次主动操作 W/S 等仍沿用现有取消逻辑。
- 移动端删除原来的 ⇥ 巡航按钮。
- 桌面 ROVER · EXPLORATION 面板的 CRUISE 按钮保留。
- 防误触：
  - 巡航阈值 = maxRadius * 1.35。
  - 横向偏移限制 = maxRadius * 0.75，避免大角度斜推转向时误触。
- 修改文件：
  - src/main.js
  - index.html
  - src/ui/skins-hotfix.css
- 备份：
  - src/main.js.bak_20261025_101255
  - index.html.bak_20261025_101255
  - src/ui/skins-hotfix.css.bak_20261025_101255
  - WORKLOG.md.bak_20261025_101255
- 验证：
  - node --check src/main.js 通过。
  - node --check src/vehicle/RoverController.js 通过。
  - npm run build 通过（72 modules transformed）。


## 2026-10-25 探索兴趣点数量由 5–10 调整为 3–5
- 用户反馈每个探索地点 5–10 个兴趣点过多，改为 3–5 个。
- 根因/控制点：src/exploration/ExplorationManager.js 的 generatePOIs(feature) 中使用确定性随机数决定数量。
- 修改前：const count = 5 + Math.floor(random() * 6);  // 5–10
- 修改后：const count = 3 + Math.floor(random() * 3);  // 3–5
- 保持不变：
  - feature id 派生的随机种子
  - POI 经纬度生成
  - DEM 语义分类
  - POI 发现逻辑
  - 区域完成/方尖碑解锁逻辑
  - 路线和地名数据
- 注意：由于数量表达式变化，同一 feature 的生成序列会从第一个随机数之后继续使用，因此现有未探索地点会稳定生成 3–5 个 POI；已保存的 discoveredPOIs 若包含旧版本多余 POI id，不会在新 activePOIs 列表中显示。
- 备份：
  - src/exploration/ExplorationManager.js.bak_20261025_102049
  - WORKLOG.md.bak_20261025_102049
- 验证：
  - node --check src/exploration/ExplorationManager.js 通过。
  - npm run build 通过（72 modules transformed）。


## 2026-10-25 驾驶状态自动激活附近探索任务
- 目标：不再要求玩家必须在 Browse 模式点击地名后才能激活任务；驾驶到另一个探索地点附近时也可自动激活任务和 POI。
- 实现位置：src/exploration/ExplorationManager.js。
- 自动激活规则：
  - 扫描间隔：750 ms。
  - 自动进入半径：5,000 m。
  - 只考虑 explore=true 且尚未完成的地点。
  - 已完成地点不会自动抢占 activeFeature。
  - 当前未完成任务不会因为轻微离开而取消。
  - 如果当前已有未完成任务，新候选地点必须比当前任务地点至少近 1,500 m 才允许切换，避免相邻地点边界来回跳。
- 新增：
  - nearestUncompletedExplorationFeature(...)
  - autoActivateNearbyFeature(...)
  - AUTO_ACTIVATE_RADIUS_M = 5000
  - AUTO_ACTIVATE_INTERVAL_MS = 750
  - AUTO_SWITCH_ADVANTAGE_M = 1500
- activateFeature(...) 增加 preserveTracking 选项：
  - 原有手动/着陆激活仍会重置 lastGeo / lastRouteGeo。
  - 驾驶途中自动切任务使用 preserveTracking:true，保持里程与路线采样连续。
- exploration.update(geo) 现会在处理 POI 发现前先尝试自动激活附近任务。
- main.js 无需修改，仍使用现有每帧 exploration.update(geo) 驱动。
- 备份：
  - src/exploration/ExplorationManager.js.bak_20261025_111528
  - src/main.js.bak_20261025_111528
  - WORKLOG.md.bak_20261025_111528
- 验证：
  - main.js 与其备份 SHA-256 一致，确认没有实际修改。
  - node --check src/exploration/ExplorationManager.js 通过。
  - node --check src/main.js 通过。
  - npm run build 通过（72 modules transformed）。


## 2026-10-25 修复：驾驶自动切任务后左上角地点名未更新
- 现象：驾驶进入新的探索地点后，任务和 3–5 个 POI 已成功自动激活，但左上角地点名称仍显示旧的着陆地点。
- 根因：左上角 #site-name 只在 switchSite() / 语言刷新时从 activeSite 写入；驾驶自动切换只更新 exploration.activeFeature，没有更新 activeSite 或 siteName。
- 修复策略：
  - ExplorationManager.activateFeature(...) 新增可选 event 参数。
  - 驾驶自动切换任务时发出明确的 feature_activated 事件，包含新 feature 和 distanceM。
  - main.js 的 exploration onChange 回调收到 feature_activated 后，只更新左上角 siteName 为新 feature.name。
  - feature_activated 不进入原有 POI/区域完成 toast，避免出现错误提示。
- 保持不变：
  - 手动 Browse 点击/着陆时原有地点名写入逻辑。
  - 自定义着陆点显示逻辑。
  - POI discovered / area complete toast。
  - 自动任务激活半径、切换滞回、任务/POI逻辑。
- 修改文件：
  - src/exploration/ExplorationManager.js
  - src/main.js
- 备份：
  - src/exploration/ExplorationManager.js.bak_20261025_121400
  - src/main.js.bak_20261025_121400
  - WORKLOG.md.bak_20261025_121400
- 验证：
  - node --check src/main.js 通过。
  - node --check src/exploration/ExplorationManager.js 通过。
  - npm run build 通过（72 modules transformed）。


## 2026-10-25 Firebase 云同步 Phase 1（本地代码完成，云端待账号授权）
- 目标：为“Google 登录后同步路线/探索存档”搭建第一阶段基础设施；本阶段只验证 Google Authentication + Firestore 可读写，不上传现有路线。
- 新增依赖：
  - firebase ^13.1.0
- 新增文件：
  - src/cloud/CloudSaveManager.js
  - firestore.rules
  - .env.example
  - docs/FIREBASE_CLOUD_SYNC.md
- UI：
  - 顶部全局工具栏新增 Cloud Account 区。
  - 未配置 Firebase 时显示 CLOUD OFF / 云同步未配置，不发起网络初始化。
  - 配置后可 Google 登录、SYNC TEST、退出登录。
  - 支持英/中/日/韩四语。
- CloudSaveManager：
  - Firebase Web config 仅从 Vite 环境变量读取。
  - Google Auth：桌面 popup；粗指针/移动端使用 redirect；popup 被阻止时回退 redirect。
  - Auth persistence 使用 browserLocalPersistence。
  - Firestore 测试写入路径：users/{uid}/diagnostics/connection。
  - 测试写入后立即 getDoc 验证可读。
  - 不存储/使用 service-account 私钥。
- 安全规则：
  - 仅允许 request.auth.uid == userId 的用户读写 users/{userId}/**。
  - 其他路径默认拒绝。
- 性能：
  - Firebase 改为动态 import，仅当 VITE_FIREBASE_* 配置完整时才加载。
  - 未配置云同步时主包约 875 KB；Firebase 独立 CloudSaveManager chunk 约 558 KB，仅云功能启用时加载。
- 依赖处理：
  - 首次 firebase 安装后尝试 12.x 降级时遇到 node_modules 临时目录 EPERM 锁。
  - 停止本项目 Vite/Node 进程，清理可重建的 @firebase/.firebase-* 临时依赖目录后，重新安装 firebase@13.1.0 成功。
  - 当前 Node v24.11.1，Firebase 内部包声明 Node >=24.12.0，npm 有 EBADENGINE warning；实际 Vite production build 已通过。
  - npm install 报告 9 vulnerabilities（7 high, 2 critical）；本次未执行 npm audit fix/--force，避免无关依赖升级。
- 验证：
  - node --check src/main.js 通过。
  - node --check src/cloud/CloudSaveManager.js 通过。
  - node --check src/i18n.js 通过。
  - npm run build 通过（91 modules transformed）。
- 备份：
  - package.json.bak_20261025_163117
  - package-lock.json.bak_20261025_163117
  - index.html.bak_20261025_163117
  - src/main.js.bak_20261025_163117
  - src/i18n.js.bak_20261025_163117
  - WORKLOG.md.bak_20261025_163117
- Firebase 云端：
  - 已打开 Firebase Console，Google 浏览器会话已登录。
  - Firebase CLI 15.34.1 可通过 npx 运行，但 CLI 尚未授权。
  - 已启动 CLI OAuth，当前浏览器停在 Google 多账号选择页。
  - 因存在多个 Google 账号，未代替用户选择项目所有者账号；需用户本人选择后继续。


## 2026-10-26 Firebase Dev Browser key
- Google Cloud 项目 lunar-sim 新建 Dev Browser key。
- Dev key 应用限制：Website，仅允许 http://localhost:5173/*。
- Dev key API 限制：仅 3 个 API：
  - Identity Toolkit API
  - Cloud Firestore API
  - Token Service API
- 生产 Browser key (auto created by Firebase) 保持 GitHub Pages HTTP referrer 限制，不再用于 localhost。
- Firebase Authentication 项目级 Authorized Domains 重新加入 localhost，用于本地 Google OAuth；同时保留 alexvirtualworld.github.io。
- 本地 .env.local 的 VITE_FIREBASE_API_KEY 已切换到 Dev key；未记录 key 明文。
- .env.local 备份：.env.local.bak_20261026_055508。
- 未修改游戏源码。


## 2026-10-26 云同步 Phase 2：探索存档 + 路线分块
- 目标：Google 登录后真正同步路线图和探索进度，支持跨设备合并。
- 修改文件：
  - src/exploration/ExplorationManager.js
  - src/cloud/CloudSaveManager.js
  - src/main.js
  - src/i18n.js
- ExplorationManager：
  - 本地存档 version 升为 2。
  - 新增 routeGeneration，清空路线时 +1，防止旧设备重新同步时把已删除路线复活。
  - 新增 cloudSnapshot()。
  - 新增 applyCloudSnapshot(snapshot)。
  - persist(force, notifyCloud) 支持本地写入后触发云同步调度，同时云端合并回写本地时避免同步递归。
  - 云端应用后只触发普通 UI refresh，不进入 POI/区域完成 toast。
- CloudSaveManager：
  - 登录成功后自动 syncNow()。
  - 本地存档变化后 6 秒 debounce 自动同步。
  - 顶部“SYNC TEST/同步测试”升级为“SYNC NOW/立即同步”。
  - Firestore 元数据：users/{uid}/exploration/main。
  - 路线分块：users/{uid}/routeChunks/g{generation}_cXXXX。
  - 每个 route chunk 最多 500 个点。
  - 单次最多保留现有本地上限 50,000 个路线点。
  - route chunk 写入使用 Firestore writeBatch，每批最多 450 operations。
  - 同 generation 的跨设备路线按 t + lat + lon 去重并按时间排序。
  - generation 较高的一端覆盖较低 generation 的路线，保证清空路线可传播。
  - discoveredPOIs / completedFeatures / unlockedObelisks 使用并集合并。
  - completionDates 同 feature 取更早完成时间。
  - settings 以当前设备本地设置优先。
  - totalDistanceMeters 取本地/云端较大值，避免简单相加造成重复累计。
  - 每次同步会删除不再需要的旧 route chunk。
- UI 状态新增：
  - SYNCING / 同步中
  - SYNCED / 已同步
- 实际验证：
  - 本地登录状态恢复后自动执行同步。
  - Firebase Console 已实际出现 users/{uid}/exploration/main。
  - Firebase Console 已实际出现 users/{uid}/routeChunks。
  - routeChunks 已生成 g0_c0000、g0_c0001... 多个分块文档，确认路线不是存进单个 Firestore document。
  - node --check 通过。
  - npm run build 通过（91 modules transformed）。
- 备份：
  - src/exploration/ExplorationManager.js.bak_20261026_062220
  - src/cloud/CloudSaveManager.js.bak_20261026_062220
  - src/main.js.bak_20261026_062220
  - src/i18n.js.bak_20261026_062220
  - WORKLOG.md.bak_20261026_062220

## 2026-11-01 Waypoint navigation system

- Scope: development folder only; GitHub release folder was not modified.
- Browse Add Marker mode: select surface to create a named pin, existing normal select behavior retained.
- Click a pin to choose active navigation goal; waypoint list supports navigate, rename and delete.
- 3D globe + Local DEM screen-space waypoint overlays, using existing projections.
- Driving minimap: in-range waypoint dots, out-of-range arrow for active target, north-up great-circle bearing and distance calculations.
- Persist to existing exploration localStorage save. Cloud metadata carries waypoints, deletions, and active waypoint timestamp to merge devices; route chunk storage remains unchanged.
- Limits: 50 live waypoints, 200 recent saved waypoint entries including tombstones. No autopilot, route planning, or ground navigation lines.
- Validation: Node syntax check; waypoint CRUD/persistence/tombstone/geodetic unit smoke tests passed; Vite production build passed (pre-existing bundle size warnings).
- Browser-device interaction and live Firebase multi-device sync are still pending manual acceptance.
- Backup: E:\AI_game_dev\lunar-rover\lunar-rover-threejs-multiplayer-v2\waypoint_feature_backup_20261101_062409
- Files: index.html, src/i18n.js, src/main.js, src/browse/LunarBrowse.js, src/ui/RoverMiniMap.js, src/exploration/ExplorationManager.js, src/cloud/CloudSaveManager.js
- Final refinement: minimap offscreen indicator now includes compass direction and great-circle range; final build passed.

## 2026-11-01 Waypoint favorites
- Added favorite star toggle and favorites-first list ordering.
- Favorite state persists in existing waypoint snapshots and cloud synchronization with updatedAt conflict resolution.
- Globe and Local DEM favorite pins use highlighted border/glow; four UI locales updated.
- Files: src/exploration/ExplorationManager.js, src/main.js, src/browse/LunarBrowse.js, src/i18n.js, index.html.
- Validation: Node waypoint and favorite tests passed; Vite production build passed (existing chunk size warnings).
- Browser and live cloud testing pending.
- Backup: E:\AI_game_dev\lunar-rover\lunar-rover-threejs-multiplayer-v2\waypoint_favorites_backup_20261101_064906

## 2026-11-01 Compact Waypoint panel and marker manager
- Replaced growing waypoint list in the Browse panel with a single active navigation target and marker count.
- Added responsive independent waypoint drawer, favorite/all filters, name search, favorites-first ordering, rename/delete, separate View vs Navigate actions.
- View centers/selects map coordinates without changing current navigation target. Drawer closes on Escape, backdrop, close button, and mode switch.
- Four locale strings: EN/ZH/JA/KO. Waypoint save schema, local persistence and Firebase metadata unchanged.
- Validation: no duplicate HTML IDs; 4 locale keys present; existing waypoint/favorite Node tests passed; Vite build passed (nonblocking size warnings).
- Browser PC/mobile interaction still requires manual QA.
- Backup: E:\AI_game_dev\lunar-rover\lunar-rover-threejs-multiplayer-v2\waypoint_manager_ui_backup_20261101_065716

## 2026-11-01 Lunar Expeditions Phase 1
- Added separate route planner, map pick, current point, Waypoint, USGS/IAU, exploration POI and rover-history point sources.
- Editable start/finish, checkpoint versus navigation roles, order, name and radius.
- Saved, favorited, imported/exported route JSON. 3D and Local DEM route overlay.
- Browser-local route library only; no Firebase cloud route sync, timer, verified race completion or multiplayer competition yet.
- Added EN/ZH/JA/KO interface localization and mobile LAN-compatible IDs.
- Files: src/expeditions/ExpeditionStore.js, src/expeditions/ExpeditionEditor.js, src/browse/LunarBrowse.js, src/main.js, index.html.
- Document: docs/LUNAR_EXPEDITIONS.md.
- Tests: stage1, legacy schema, Waypoints, favorites and production Vite build passed.
- PC/mobile live-browser tests pending.
- Backup: E:\AI_game_dev\lunar-rover\lunar-rover-threejs-multiplayer-v2\lunar_expeditions_stage1_backup_20261101_074338

## 2026-11-01 Lunar Expeditions Phase 2
- Single-player Time Trial on saved routes, three-second countdown, ordered checkpoint segment-circle testing, timing, split records and personal best.
- Driving HUD and local minimap next-target indicator; results modal with top five personal runs.
- No existing POI or waypoint save-schema changes; no live multiplayer races, authoritative scores or ghost replay.
- Modified: src/main.js, src/expeditions/ExpeditionEditor.js, src/ui/RoverMiniMap.js.
- Added: src/expeditions/ExpeditionRace.js, src/expeditions/ExpeditionRaceUI.js.
- Tests: phase2, phase1, legacy import, waypoint and favorite regression; Vite production build passed.
- Real browser device tests pending.
- Backup: E:\AI_game_dev\lunar-rover\lunar-rover-threejs-multiplayer-v2\lunar_expeditions_stage2_backup_20261101_082900

## 2026-11-01 Lunar Expeditions — lightweight checkpoint navigation
- New module: src/expeditions/ExpeditionCheckpointGuidance.js. Wired into src/main.js after rover camera and floating-origin updates.
- 3 options in race HUD: Minimal (bearing/minimap), Standard default (holographic twin posts at up to 700 m, floating label at up to 2000 m, offscreen direction), Assisted (standard plus persistent small heading cue).
- Preference in browser storage: lunar-sim-checkpoint-nav-mode-v1. Four localized choices: Chinese, English, Japanese, Korean.
- The two thin pillars are ground-attached to real DEM using terrain.localFromGeo, sampleLocalHeight and floatingOrigin. Geometry has depth testing; no solid arch or ground route line.
- Only next required point is shown; passed checkpoint flash is brief. Original ordered circle checkpoint acceptance logic was not modified.
- Added independent frame-throttled 20 Hz guidance update and avoided terrain elevation queries when pillars are out of range.
- Tests: Node guidance mode/visibility/camera direction checks passed; Phase 1, Phase 2, waypoint and favorites regression tests passed. Vite production build passed (96 modules; only existing large-chunk warnings).
- PC/mobile real-browser appearance, terrain occlusion and gameplay acceptance remain unverified.
- GitHub release folder not modified.
- Backup: E:\AI_game_dev\lunar-rover\lunar-rover-threejs-multiplayer-v2\lunar_checkpoint_guidance_backup_20261101_094031

## 2026-11-01 Free Expedition P0 gameplay
- Built FreeExpeditionManager + FreeExpeditionUI: independent mission state, mandatory survey objectives, optional navigation, arrival/stop/scan state, browser autosave/resume, final expedition report and JSON export.
- Route editor library adds Start Expedition and Expedition Report entries. The 3D/minimap light holographic navigation points to active free-expedition goal, with minimal/standard/assisted selector.
- Report retains DEM elevation/slope measurements, actual driven distance, capped trajectory samples, elevation gain, observed peak slope, location and completion times.
- Browser-local only; no Firebase mission sync, no P1-P3 functionality.
- Existing race HUD is mutually exclusive with free-expedition HUD. Old exploration POI discovery and race checkpoint acceptance remain unchanged.
- Modified src/main.js, src/expeditions/ExpeditionEditor.js, src/expeditions/ExpeditionCheckpointGuidance.js, src/ui/RoverMiniMap.js.
- Added src/expeditions/FreeExpeditionManager.js and src/expeditions/FreeExpeditionUI.js.
- Automated tests: Free Expedition, phase2 race, stage1 route, legacy import, guidance, Waypoints and favorites passed. Vite build passed (98 modules).
- No interactive browser/phone visual QA performed; this is the remaining acceptance task.
- Backup: E:\AI_game_dev\lunar-rover\lunar-rover-threejs-multiplayer-v2\free_expedition_p0_backup_20261101_100359


## 2026-12-27 — Expedition HUD overlap by skin
- Backup: F:\AI_game_dev\lunar-rover\lunar-rover-threejs-multiplayer-v2\lunar sim\backups\expedition_hud_overlap_20261227_233110
- Cause: expedition HUDs used fixed bottom offsets and overlapped lower-left driving/control panels in skins A/C.
- Change: free-expedition and race HUDs moved to bottom:300px for non-Apollo skins; mobile override bottom:235px. Apollo skin B unchanged.
- Validation: pending production build and visual check.

- Follow-up correction: screenshot confirmed Apollo skin B also overlaps its lower-left exploration panel. Removed the skin-B exclusion; expedition HUD offset now applies to all skins. Build/visual validation pending.
