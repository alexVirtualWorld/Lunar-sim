# Lunar Expeditions — Phase 1

## Scope
Three types of route share one format: Free Expedition, Time Trial (future timed mode), Lunar Rally (future multiplayer mode).
This phase adds editing, local saving, favoriting, importing/exporting, visualizing, and reusing routes.

## User workflow
1. Open Browse Mode, then Lunar Expeditions.
2. Create a new route; enter its name/description and mode.
3. Add locations by map click, current selection, saved Waypoint, USGS/IAU Gazetteer place, active exploration POI, or sampled rover history.
4. Reorder points with arrow buttons; the first and last are Start and Finish. Intermediate locations are Required Checkpoint or Optional Navigation point. Set checkpoint radius (10–1000 m), rename points.
5. Save; Show/Hide the route overlay on 3D Browse or Local DEM.
6. Favorite, load or delete saved routes; use JSON files to share routes.

## Storage and format
- Versioned lunar-sim-route JSON v1; mode is free, time-trial, or rally.
- 2–100 points with lat/lon snapshots, ID, name, type, radius and source metadata; 100 saved routes limit.
- Browser storage key is lunar-sim-expeditions-v1. Saved routes are LOCAL ONLY in Phase 1, not Firebase synchronized.
- Export extension is .lunarroute.json; JSON import supports the earlier example with checkpoints instead of points and race mode alias.
- Import validation: ID, latitude/longitude, types, order, radius, size 128KB, maximum point count; duplicate route IDs are given a new ID.
- Coordinates are copied from Waypoints and POIs so deleting those originals does not change saved expedition routes.
- Route line is conceptual; it does not guarantee traversable lunar terrain.
- Great-circle geographic length is computed between adjacent points.

## Compatibility and next phases
- Existing Waypoint manager, rover trail, exploration discoveredPOIs, Firebase cloud metadata, 3D route and Local DEM are preserved.
- Phase 2 will add ordered checkpoint crossing, line-segment intersection, timing and offline results. The existing exploration system uses 35m point-radius detection but stores permanent exploration completion; race progress should remain independent.
- Phase 3 ghost replay; Phase 4 multiplayer race rooms and server validation; Phase 5 community sharing and leaderboards.
- Time Trial / Rally in Phase 1 are route CONFIGURATIONS, not functioning competitions.
- Labels support Chinese, English, Japanese and Korean. Mobile LAN HTTP has an ID generation fallback.

## Verification
- Lunar Expeditions stage1 unit tests passed: persistence, JSON import/export, collision IDs, checkpoint rules, antimeridian distances, track sampling.
- Legacy sample format test passed. Existing Waypoint and favorites regression tests passed.
- JavaScript syntax checks and Vite production build passed (93 modules, nonblocking bundle warning).
- Real PC/phone browser UI and terrain visual verification remain pending.

## Phase 2: single-player time trial (2026-11-01)

### Workflow
1. In Browse Mode, open Lunar Expeditions, save a route containing at least one required checkpoint.
2. Select Single-player Trial beside the saved route. The browser selects the start location.
3. Click Drive From Here, then the Start Trial button in the driving HUD. Countdown is three seconds; stay inside start radius.
4. Pass required checkpoints in order and cross Finish. Optional Navigation points do not contribute to timing.
5. Review elapsed time, split times, personal best and top 5 personal records; use Retry for another attempt.

### Implementation
- Dedicated ExpeditionRace and ExpeditionRaceUI, separated from exploration POI discovery and existing driving trail.
- Continuous-position segment versus checkpoint-circle checks avoid missed crossings at high speeds.
- Checkpoints ordered. Start and finish as well as mandatory checkpoints participate; optional navigation points do not.
- North-up local minimap shows upcoming required point either inside or on the edge as an arrow.
- Racing UI displays elapsed time, upcoming distance/heading and completed split count.
- Results stored in browser localStorage under lunar-sim-expedition-results-v1 (last 30 attempts). Best score by route ID + checkpoint layout fingerprint.
- Reject single position jumps above 300 meters; abort when leaving Drive or entering Photo Mode.
- Results are not server-authoritative; online anti-cheat, multiplayer race rooms and verified leaderboards belong to a later phase.
- This phase does not change route import/export format, POI discovery progress, Waypoint cloud data or existing rover trail.
- The route library and race results are still browser-local, not Firebase synced.

### Validation
- Automated phase 2: countdown, high-speed passage, order, finish, split timing, best result persistence, route revision, teleports and bypass prevention passed.
- Existing phase 1 routes, legacy format, Waypoint and favorites tests passed.
- Vite production build passed (95 modules); existing large-chunk warning remains.
- PC/mobile live browser and DEM on-vehicle visual acceptance pending.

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


## Free Expedition — P0 gameplay (2026-11-01)

### Scope
Free Expedition is now a distinct playable mission mode. It shares existing saved routes, waypoint coordinates, optional navigation markers, 3D/local DEM visualization and lightweight checkpoint navigation with Time Trial, but it does **not** use the race timer or permanently discovered POI state.

### User workflow
1. Open Browse Mode > Lunar Expeditions. Save a route, with Start, one or more required survey Checkpoints (optional), and Finish.
2. In the saved route library, click Start Expedition. Browse mode selects and focuses the starting position (or the last saved position for a previously suspended run). Click Drive From Here.
3. In the Free Expedition HUD click Resume. The HUD shows current mandatory objective, distance, mission progress and arrival/stop instructions. The existing minimap and optional holographic guidance point at the next required objective; optional Navigation points do not block mission progression.
4. Drive inside the objective radius, stop the rover at or below 0.5 m/s, hold for 3 seconds and press Scan Terrain. Scan requires another 3 seconds of remaining stationary in-range.
5. Survey records actual DEM elevation, estimated local slope, geographic coordinates and completion time; it advances to the next mandatory objective. Finish itself also requires a survey scan.
6. A completed mission opens an Expedition Report with real driving distance, sampled trajectory, visited objectives, cumulative elevation gain and maximum observed slope. Report can be exported as JSON. The Route Library also opens the last report for its route.
7. Pause or open Browse Mode to suspend progress. Saved unfinished missions restore as paused on next page load. Opening the same route via Start Expedition resumes its saved state; abandoning via Mission Details discards unfinished progress but preserves previously completed reports.

### State and persistence
- New independent files: src/expeditions/FreeExpeditionManager.js, src/expeditions/FreeExpeditionUI.js.
- Local progress key: lunar-sim-free-expedition-v1, completed reports key: lunar-sim-free-expedition-reports-v1. These are NOT Firebase synchronized.
- Only Checkpoint and Finish are required mission objectives. Start designates an initial landing suggestion; auxiliary Navigation points are optional.
- Every new expedition snapshots the route at launch. Later edits to Waypoints or route library do not silently mutate the active mission.
- Progress autosaves approximately every 3 seconds during driving and immediately on pause, scan completion or finish. Browser reload recovers unfinished missions in Paused state.
- Trajectory samples every 50 metres, capped to 3000 positions; separate from the historical rover trail. Per-interval DEM elevation/slope queries are throttled to approximately 1 Hz.
- GPS/geodesic distance derives from existing lunar geographic coordinate helpers. DEM elevation and local gradients may be unavailable where coverage is missing: missing values are recorded as null, not invented.
- Report JSON includes full completed objective records, sampled trajectory, distance, ascent, observed maximum slope, start and finish positions and dates.
- Single-player Time Trial, checkpoint pass detection, existing exploration POI discovery and cloud data schemas remain unchanged. Only one mission HUD (race or free expedition) is shown at a time.
- Existing Minimal/Standard/Assisted checkpoint navigation setting is also selectable from the Free Expedition HUD.

### Not in scope
- No route-replanning, terrain risk planner, photography mission integration, drone, tool cargo/equipment, battery/fuel/damage, bases, or scientific economy.
- No multiplayer expedition, server validation, or automatic remote sync.
- A route connecting two points is not guaranteed traversable on true lunar DEM.

### Validation
- Free Expedition automated tests: route objectives, optional point exclusion, arrival/stopping, scan timing, DEM survey, progress, page reload paused state, completion, durable reports, trajectory and visited places PASSED.
- Phase 1/Phase 2 route tests, legacy import, holographic guidance, and Waypoint/favorites regressions PASSED.
- Node syntax checks and Vite production build PASSED (98 modules; only longstanding size warning).
- Live browser/phone and actual long-distance DEM driving acceptance remain to be tested.
