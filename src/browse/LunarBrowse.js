import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GlobalHeightTileLoader } from '../terrain/GlobalHeightTileLoader.js';
import { MOON_RADIUS_M, SITES } from '../config.js';
import { normalizeLon360 } from '../geo/LunarCoordinates.js';
import { t } from '../i18n.js';

// Browse coordinates are independent of the driving scene's floating origin.
const RADIUS = 100;
// Continuous U coordinates are intentional: RepeatWrapping bridges ±180°.
export function albedoUV(lat, lon) { return [(lon + 180) / 360, (lat + 90) / 180]; }
export function overviewLod(distance) { return distance < 180 ? 2 : distance < 270 ? 1 : 0; }
// Screen-space Local DEM narrows below distance 103. Reduce drag rotation
// in proportion so terrain motion does not accelerate at maximum zoom.
export function browseDragRotateSpeed(distance, mobile = false) {
  const referenceGap = 310 - RADIUS;
  const surfaceGap = Math.max(0, distance - RADIUS);
  const normalizedGap = THREE.MathUtils.clamp(surfaceGap / referenceGap, 0, 1);
  if (mobile) {
    const oldMobileSpeed = THREE.MathUtils.clamp(Math.sqrt(normalizedGap), 0.12, 1.0);
    if (distance >= 103) return oldMobileSpeed;
    const zoomT = THREE.MathUtils.clamp((103 - distance) / (103 - 101.6), 0, 1);
    const span = THREE.MathUtils.lerp(3.5, 0.8, zoomT);
    return 0.12 * span / 3.5;
  }
  if (distance >= 110) return 1;
  if (distance >= 103) {
    const t = THREE.MathUtils.clamp((110 - distance) / 7, 0, 1);
    const eased = t * t * (3 - 2 * t);
    return THREE.MathUtils.lerp(1, 0.12, eased);
  }
  const zoomT = THREE.MathUtils.clamp((103 - distance) / (103 - 101.6), 0, 1);
  return 0.12 * THREE.MathUtils.lerp(3.5, 0.8, zoomT) / 3.5;
}

export function localRefinementLod(distance, mobile = false) {
  if (distance >= 165) return -1;
  if (distance >= 138) return 3;
  if (distance >= 120) return 4;
  if (distance >= 110) return 5;
  if (distance >= 105) return 6;
  if (distance >= 103.8) return 7;
  return mobile ? 7 : 8;
}
export function globePoint(lat, lon, radius = RADIUS) {
  const p = THREE.MathUtils.degToRad(lat), l = THREE.MathUtils.degToRad(lon);
  return new THREE.Vector3(radius * Math.cos(p) * Math.cos(l), radius * Math.sin(p), -radius * Math.cos(p) * Math.sin(l));
}
export function pointGeo(point) {
  return {
    lat: THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(point.y / point.length(), -1, 1))),
    lon: normalizeLon360(THREE.MathUtils.radToDeg(Math.atan2(-point.z, point.x)))
  };
}
export function coveredLatitude(lat) { return Number.isFinite(lat) && Math.abs(lat) <= 90; }

const MAP_PLACES_MODE_KEY = 'lunar-rover-map-places-mode';
const MAP_PLACES_FILTER_KEY = 'lunar-rover-map-places-filter';
export const MAP_PLACES_HIDE_DISTANCE = 400;
const PLACE_PRIORITY = {
  'Oceanus, oceani': 1220,
  'Mare, maria': 1160,
  'Landing site name': 1140,
  'Astronaut-named features': 1120,
  'Statio': 1100,
  'Mons, montes': 1050,
  'Vallis, valles': 1010,
  'Lacus, lacūs': 970,
  'Sinus, sinūs': 960,
  'Palus, paludes': 940,
  'Promontorium, promontoria': 900,
  'Rima, rimae': 790,
  'Rupes, rupēs': 770,
  'Dorsum, dorsa': 750,
  'Catena, catenae': 720,
  'Fossa, fossae': 700
};

export function mapPlaceTier(distance) {
  if (distance > MAP_PLACES_HIDE_DISTANCE) return -1;
  if (distance > 270) return 0;
  if (distance > 210) return 1;
  if (distance > 155) return 2;
  if (distance > 118) return 3;
  return 4;
}

export function featurePriority(feature) {
  const type = feature.type || '';
  const diameter = Math.max(0, Number(feature.diameterKm || 0));
  if (type === 'Satellite Feature') return 120 + Math.min(260, diameter * 5);
  if (type.startsWith('Crater')) return 500 + Math.min(520, diameter * 4.2) + (feature.explore ? 30 : 0);
  return (PLACE_PRIORITY[type] ?? 620) + Math.min(180, diameter * 1.5) + (feature.explore ? 25 : 0);
}

export function featureVisibleAtTier(feature, tier) {
  if (tier >= 4) return true;
  if (feature.type === 'Satellite Feature') return false;
  const thresholds = [1040, 850, 700, 530, -Infinity];
  return featurePriority(feature) >= thresholds[tier];
}

export function labelBudgetForTier(tier) {
  return [38, 60, 90, 130, 180][tier] || 38;
}

export function featureMatchesExplorationFilter(feature, filter, exploration) {
  if (filter === 'all') return true;
  if (!feature?.explore) return false;
  const state = exploration?.getFeatureState?.(feature) || 'unexplored';
  return state === filter;
}

export class LunarBrowse {
  constructor(renderer, onSelect, onStatus) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x060a12);
    this.camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 2000);
    this.controls = new OrbitControls(this.camera, renderer.domElement);
    this.controls.enabled = false;
    // Local DEM is a screen-space raster, so desktop can safely share
    // the mobile's deeper 101.6 minimum orbit radius.
    this.controls.minDistance = 101.6;
    this.controls.maxDistance = 650;
    this.controls.maxTargetRadius = 75;
    this.controls.enableDamping = false; // A click must match the globe actually displayed.
    this.mobileTouchControls = matchMedia?.('(pointer: coarse)').matches ?? false;
    if (this.mobileTouchControls) {
      // OrbitControls applies touch pinch distance changes exponentially.
      // Slower mobile-only dolly keeps intermediate place tiers observable.
      this.controls.zoomSpeed = 0.55;
      this.controls.enablePan = false;
      this.controls.touches.ONE = THREE.TOUCH.ROTATE;
      // Two-finger gesture should zoom only. DOLLY_PAN + enablePan=false
      // keeps OrbitControls' dolly handling while suppressing both pan and rotate.
      this.controls.touches.TWO = THREE.TOUCH.DOLLY_PAN;
      this.controls.target.set(0, 0, 0);
    } else {
      // Smaller desktop wheel increments make it easier to stop at intermediate
      // place-label tiers without changing the allowed zoom range.
      this.controls.zoomSpeed = 0.4;
    }
    this.loader = new GlobalHeightTileLoader({ maxPackCache: 32, maxTileCache: 640 });
    this.onStatus = onStatus;
    this.onSelect = onSelect;
    this.active = false;
    this.busy = false;
    this.raycaster = new THREE.Raycaster();
    this.raycaster.params.Points.threshold = 1.4;
    this.renderer = renderer;
    this.material = new THREE.MeshBasicMaterial({ color: 0x68717b, toneMapped: false, side: THREE.DoubleSide });
    this.refinementMaterial = this.material.clone();
    this.refinementMaterial.polygonOffset = true;
    this.refinementMaterial.polygonOffsetFactor = -1;
    this.refinementMaterial.polygonOffsetUnits = -1;
    this.refinement = new THREE.Group();
    this.refinement.name = 'BROWSE_LOCAL_REAL_DEM_REFINEMENT';
    this.scene.add(this.refinement);
    this.refinementKey = '';
    this.refinementPending = null;
    this.refinementGeneration = 0;

    // Near-surface Browse raster, derived only from real DEM heights.
    // Reuses the driving minimap technique: sample heights into a small canvas,
    // normalize local min/max, then upscale the raster.
    this.localRasterMode = false;
    this.localRasterEnterDistance = 115;
    this.localRasterExitDistance = 120;
    this.localRasterCanvas = document.createElement('canvas');
    this.localRasterCanvas.width = 256;
    this.localRasterCanvas.height = 144;
    this.localRasterCanvas.style.position = 'fixed';
    this.localRasterCanvas.style.inset = '0';
    this.localRasterCanvas.style.width = '100vw';
    this.localRasterCanvas.style.height = '100vh';
    this.localRasterCanvas.style.pointerEvents = 'none';
    this.localRasterCanvas.style.zIndex = '2';
    this.localRasterCanvas.style.display = 'none';
    this.localRasterCanvas.style.imageRendering = 'auto';
    this.localRasterCtx = this.localRasterCanvas.getContext('2d', { alpha: false });
    document.body.appendChild(this.localRasterCanvas);
    // Routes must live above the opaque Local DEM raster, not in the WebGL scene.
    this.localRouteCanvas = document.createElement('canvas');
    this.localRouteCanvas.style.cssText =
      'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:3;display:none;';
    this.localRouteCtx = this.localRouteCanvas.getContext('2d');
    document.body.appendChild(this.localRouteCanvas);
    this.routePoints = null;
    this.routeVisible = false;
    this.localRouteDrawKey = '';
    this.localRasterPending = null;
    this.localRasterKey = '';
    this.localRasterLastAt = 0;
    this.localRasterView = null;
    this.localRasterMaxTiles = this.mobileTouchControls ? 72 : 112;
    // The image-only sphere/caps supply geographic context, never drive heights.
    this.sphere = new THREE.Mesh(new THREE.SphereGeometry(RADIUS - 1, 256, 128), this.material);
    this.scene.add(this.sphere);
    this.polarCaps = [-1, 1].map(sign => {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(RADIUS, 256, 32, 0, Math.PI * 2,
        sign > 0 ? 0 : Math.PI * 5 / 6, Math.PI / 6), this.material);
      // SphereGeometry cap UVs span only the cap: explicitly map global latitude.
      const pos = cap.geometry.attributes.position, uv = cap.geometry.attributes.uv;
      for (let i = 0; i < pos.count; i++) {
        const geo = pointGeo(new THREE.Vector3().fromBufferAttribute(pos, i));
        uv.setY(i, albedoUV(geo.lat, 0)[1]);
      }
      this.scene.add(cap);
      return cap;
    });
    this.surface = new THREE.Group();
    this.scene.add(this.surface);
    this.grid = new THREE.Group();
    this.grid.visible = false;
    this.scene.add(this.grid);
    this.providerBoundaries = new THREE.Group();
    this.providerBoundaries.visible = false;
    this.scene.add(this.providerBoundaries);
    for (let lat = -60; lat <= 60; lat += 30) {
      if (Math.abs(lat) === 60) continue;
      this.line(Array.from({ length: 721 }, (_, i) => globePoint(lat, i / 2, 100.8)), 0x718999, this.grid);
    }
    for (let lon = 0; lon < 360; lon += 30) {
      this.line(Array.from({ length: 361 }, (_, i) => globePoint(-90 + i / 2, lon, 100.8)), 0x718999, this.grid);
    }
    for (const lat of [-60, 60]) {
      this.line(Array.from({ length: 721 }, (_, i) => globePoint(lat, i / 2, 100.9)), 0xffb45c, this.providerBoundaries);
    }
    document.querySelector('#browse-grid')?.addEventListener('change', e => { this.grid.visible = e.target.checked; });
    this.imageStatus = t('browse.loading');
    this.demStatus = t('browse.loading');
    this.currentLod = -1;
    this.pendingLod = null;
    this.lastBrowseInteraction = performance.now();
    this.browseInteracting = false;
    this.controls.addEventListener('start', () => { this.browseInteracting = true; });
    this.controls.addEventListener('end', () => {
      this.browseInteracting = false;
      this.lastBrowseInteraction = performance.now();
    });
    this.controls.addEventListener('change', () => { this.lastBrowseInteraction = performance.now(); });
    this.textureLoading = this.loadAlbedo();
    this.marker = new THREE.Mesh(new THREE.SphereGeometry(1.1, 12, 8), new THREE.MeshBasicMaterial({ color: 0x7fffd4, depthTest: false }));
    this.marker.visible = false;
    this.marker.renderOrder = 5;
    this.scene.add(this.marker);

    this.roverState = null;
    this.roverMarker = new THREE.Group();
    this.roverDot = new THREE.Mesh(
      new THREE.SphereGeometry(0.9, 12, 8),
      new THREE.MeshBasicMaterial({ color: 0x7dffda, depthTest: false })
    );
    this.roverDot.renderOrder = 7;
    this.roverMarker.add(this.roverDot);
    this.roverHeadingArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(),
      6,
      0x7dffda,
      1.7,
      0.8
    );
    this.roverHeadingArrow.line.material.depthTest = false;
    this.roverHeadingArrow.cone.material.depthTest = false;
    this.roverHeadingArrow.line.renderOrder = 7;
    this.roverHeadingArrow.cone.renderOrder = 7;
    this.roverMarker.add(this.roverHeadingArrow);
    this.roverMarker.visible = false;
    this.scene.add(this.roverMarker);

    // Local DEM is a canvas drawn above WebGL. Mirror the rover location and
    // heading in screen space, using the same raster projection as place labels.
    this.roverRasterMarker = document.createElement('div');
    this.roverRasterMarker.className = 'browse-rover-raster-marker';
    this.roverRasterMarker.style.cssText =
      'position:fixed;width:36px;height:36px;z-index:8;pointer-events:none;' +
      'transform-origin:center center;filter:drop-shadow(0 1px 3px #001d19);';
    this.roverRasterMarker.innerHTML =
      '<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="-18 -18 36 36" aria-hidden="true">' +
      '<circle r="6.3" fill="#072923" stroke="#00110f" stroke-width="2.6"/>' +
      '<circle r="4.7" fill="#7dffda" stroke="#f1fffa" stroke-width="0.9"/>' +
      '<path d="M0 -16 L-6.5 -4.5 L0 -8 L6.5 -4.5 Z" fill="#7dffda" stroke="#00110f" stroke-width="1.5" stroke-linejoin="round"/>' +
      '</svg>';
    this.roverRasterMarker.hidden = true;
    document.body.appendChild(this.roverRasterMarker);

    this.roverHudSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.roverHudSvg.classList.add('browse-rover-link');
    this.roverHudLine = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    this.roverHudLine.setAttribute('stroke', 'rgba(125,255,218,.72)');
    this.roverHudLine.setAttribute('stroke-width', '1');
    this.roverHudLine.setAttribute('vector-effect', 'non-scaling-stroke');
    this.roverHudSvg.appendChild(this.roverHudLine);
    document.body.appendChild(this.roverHudSvg);

    this.roverHud = document.createElement('div');
    this.roverHud.className = 'browse-rover-label';
    this.roverHud.innerHTML = '<div class="tag"></div><div class="coords"></div><div class="telemetry"></div>';
    this.roverHud.querySelector('.tag').textContent = t('rover.current');
    window.addEventListener('lunar-language-changed', () => {
      this.roverHud.querySelector('.tag').textContent = t('rover.current');
      this.hideFeaturePopup();
      this.status();
    });
    this.roverHud.hidden = true;
    document.body.appendChild(this.roverHud);

    this.siteMarkers = [];
    for (const site of Object.values(SITES)) {
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.7, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd686 }));
      dot.position.copy(globePoint(site.lat, site.lon, 101.3));
      this.scene.add(dot);
      this.siteMarkers.push(dot);
    }

    this.nomenclatureCatalog = null;
    this.nomenclaturePoints = null;
    this.nomenclatureMaterial = new THREE.PointsMaterial({
      size: 2.4,
      sizeAttenuation: false,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      depthTest: true,
      depthWrite: false,
      toneMapped: false
    });
    this.nomenclatureTierCache = new Map();
    this.nomenclatureFeatureTierCache = new Map();
    this.nomenclatureVisibleFeatures = [];
    this.currentPlaceTier = -1;
    this.exploration = null;
    this.mapPlacesMode = localStorage.getItem(MAP_PLACES_MODE_KEY) || 'all';
    if (!['off','names','all'].includes(this.mapPlacesMode)) this.mapPlacesMode = 'all';
    this.mapPlacesFilter = localStorage.getItem(MAP_PLACES_FILTER_KEY) || 'all';
    if (!['all','unexplored','inprogress','explored'].includes(this.mapPlacesFilter)) this.mapPlacesFilter = 'all';
    this.placeLabelElements = new Map();
    this.mobilePlaceHitTargets = [];
    this.placeLabelStructureKey = '';
    this.placeLabelLayer = document.createElement('div');
    this.placeLabelLayer.className = 'browse-place-label-layer';
    document.body.appendChild(this.placeLabelLayer);
    this.lastPlaceLabelUpdate = 0;
    this.routeLine = null;
    this.expeditionPickMode = false;
    this.expeditionRoute = null;
    this.expeditionCanvas = document.createElement('canvas');
    this.expeditionCanvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:8;display:none';
    this.expeditionCtx = this.expeditionCanvas.getContext('2d');
    document.body.appendChild(this.expeditionCanvas);
    this.waypointMode = false;
    this.waypointManager = null;
    this.onWaypointClick = null;
    this.waypointLayer = document.createElement('div');
    this.waypointLayer.className = 'browse-waypoint-layer';
    document.body.appendChild(this.waypointLayer);
    this.waypointElements = new Map();
    this.featurePopup = document.createElement('div');
    this.featurePopup.className = 'browse-feature-popup';
    this.featurePopup.hidden = true;
    document.body.appendChild(this.featurePopup);
    const el = renderer.domElement;
    const pointers = new Set();
    let click = null;
    el.addEventListener('pointerdown', e => {
      pointers.add(e.pointerId);
      if (pointers.size > 1) { click = null; return; }
      if (this.active && !this.busy && e.button === 0 && !e.ctrlKey && !e.shiftKey && !e.metaKey) {
        click = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
      }
    });
    el.addEventListener('pointermove', e => {
      const tapTolerance = this.mobileTouchControls ? 10 : 5;
      if (click && click.id === e.pointerId &&
          Math.hypot(e.clientX - click.x, e.clientY - click.y) > tapTolerance) click.moved = true;
    });
    el.addEventListener('pointerup', e => {
      pointers.delete(e.pointerId);
      const start = click;
      click = null;
      if (!this.active || this.busy || !start || start.id !== e.pointerId || start.moved) return;
      if (this.expeditionPickMode || this.waypointMode) {
        const rect = el.getBoundingClientRect();
        let geo = null;
        if (this.localRasterMode && this.localRasterView) {
          const view = this.localRasterView;
          const nx = (e.clientX - rect.left) / rect.width;
          const ny = (e.clientY - rect.top) / rect.height;
          geo = { lat: Math.max(-90, Math.min(90, view.centerLat + (0.5 - ny) * view.latSpan)),
            lon: normalizeLon360(view.centerLon + (nx - 0.5) * view.lonSpan) };
        } else {
          this.camera.updateMatrixWorld();
          this.scene.updateMatrixWorld(true);
          this.raycaster.setFromCamera(new THREE.Vector2(
            (e.clientX - rect.left) / rect.width * 2 - 1,
            1 - (e.clientY - rect.top) / rect.height * 2), this.camera);
          const hit = this.raycaster.intersectObjects(
            [this.sphere, ...this.polarCaps, ...this.surface.children], false)[0];
          if (hit) geo = pointGeo(hit.point);
        }
        if (geo) { if (this.expeditionPickMode) this.onExpeditionPick?.(geo); else this.onWaypointCreate?.(geo); }
        return;
      }
      // On touch devices, label DOM nodes must not steal a finger from
      // OrbitControls. Resolve completed taps against screen-space POI targets.
      if ((this.mobileTouchControls || this.localRasterMode) && this.mapPlacesMode !== 'off') {
        let nearest = null;
        let distance = Infinity;
        for (const target of this.mobilePlaceHitTargets) {
          const px = e.clientX, py = e.clientY;
          const dx = px - target.x, dy = py - target.y;
          const d = Math.hypot(dx, dy);
          const labelHit = target.labelVisible && px >= target.left &&
            px <= target.right && py >= target.top && py <= target.bottom;
          if (labelHit && d < distance) {
            nearest = target;
            distance = d;
          } else if (!nearest && d <= 22 && d < distance) {
            nearest = target;
            distance = d;
          }
        }
        if (nearest) {
          this.selectFeature(nearest.feature, e.clientX, e.clientY);
          return;
        }
      }
      const rect = el.getBoundingClientRect();
      this.camera.updateMatrixWorld();
      this.scene.updateMatrixWorld(true);
      this.raycaster.setFromCamera(new THREE.Vector2((e.clientX - rect.left) / rect.width * 2 - 1, 1 - (e.clientY - rect.top) / rect.height * 2), this.camera);
      const globeHit = this.raycaster.intersectObjects([this.sphere, ...this.polarCaps, ...this.surface.children], false)[0];
      const featureHit = this.nomenclaturePoints ? this.raycaster.intersectObject(this.nomenclaturePoints, false)[0] : null;
      if (featureHit && Number.isInteger(featureHit.index) && (!globeHit || featureHit.distance <= globeHit.distance + 2.5)) {
        const feature = this.nomenclatureVisibleFeatures?.[featureHit.index];
        if (feature) {
          this.selectFeature(feature, e.clientX, e.clientY);
          return;
        }
      }
      if (globeHit) {
        this.hideFeaturePopup();
        this.select(pointGeo(globeHit.point));
      }
    });
    el.addEventListener('pointercancel', e => { pointers.delete(e.pointerId); click = null; });
    addEventListener('blur', () => { pointers.clear(); click = null; });
    this.focus({ lat: 15, lon: 0 });
  }

  setWaypointManager(manager, onClick, onCreate) {
    this.waypointManager = manager;
    this.onWaypointClick = onClick;
    this.onWaypointCreate = onCreate;
    this.updateWaypointMarkers();
  }
  setExpeditionPickMode(value) {
    this.expeditionPickMode = !!value;
    if (value) this.waypointMode = false;
  }
  setExpeditionPickHandler(handler) { this.onExpeditionPick = handler; }
  setExpeditionRoute(route) {
    this.expeditionRoute = route?.points?.length >= 2 ? route : null;
    this.updateExpeditionOverlay();
  }
  updateExpeditionOverlay() {
    const canvas = this.expeditionCanvas;
    const active = this.active && this.expeditionRoute?.points?.length >= 2;
    canvas.style.display = active ? 'block' : 'none';
    if (!active) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const width = Math.max(1, rect.width), height = Math.max(1, rect.height);
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const w = Math.round(width*dpr), h = Math.round(height*dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width=w;canvas.height=h; }
    const ctx=this.expeditionCtx;
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.clearRect(0,0,width,height);
    const projected=this.expeditionRoute.points.map(p=>{
      let x,y,visible=true;
      if(this.localRasterMode) {
        const view=this.localRasterView;
        if(!view)return {visible:false};
        let delta=normalizeLon360(p.lon)-view.centerLon;
        if(delta>180)delta-=360;else if(delta< -180)delta+=360;
        x=width*(0.5+delta/view.lonSpan);
        y=height*(0.5-(p.lat-view.centerLat)/view.latSpan);
      } else {
        const point=globePoint(p.lat,p.lon,101.6);
        if(point.dot(this.camera.position.clone().sub(point))<=0)visible=false;
        const screen=point.project(this.camera);
        x=(screen.x*0.5+0.5)*width;
        y=(0.5-screen.y*0.5)*height;
      }
      return {x,y,visible:visible&&Number.isFinite(x)&&Number.isFinite(y),type:p.type};
    });
    ctx.save();
    ctx.beginPath();ctx.rect(0,0,width,height);ctx.clip();
    ctx.lineWidth=2.5;ctx.strokeStyle='rgba(255,204,102,.92)';
    ctx.setLineDash([7,5]);ctx.beginPath();
    let previous=null;
    for(let i=0;i<projected.length;i++){
      const p=projected[i];
      if(p.visible&&previous) {
        const separation=Math.abs(p.x-previous.x);
        const seam=this.localRasterMode&&separation>width*.8;
        if(!seam){ctx.moveTo(previous.x,previous.y);ctx.lineTo(p.x,p.y);}
      }
      previous=p.visible?p:null;
    }
    ctx.stroke();ctx.setLineDash([]);
    projected.forEach((p,i)=>{
      if(!p.visible||p.x< -18||p.x>width+18||p.y< -18||p.y>height+18)return;
      ctx.beginPath();ctx.arc(p.x,p.y,10,0,Math.PI*2);
      ctx.fillStyle=p.type==='start'?'#349c77':p.type==='finish'?'#cc7b40':
        p.type==='navigation'?'#749ad7':'#152c36';
      ctx.fill();ctx.lineWidth=2;ctx.strokeStyle='#ffdc8a';ctx.stroke();
      ctx.fillStyle='#fff';ctx.font='bold 10px Arial';ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.fillText(p.type==='start'?'S':p.type==='finish'?'F':String(i+1),p.x,p.y);
    });
    ctx.restore();
  }
  setWaypointMode(value) { this.waypointMode = !!value; if(value)this.expeditionPickMode=false; }
  updateWaypointMarkers() {
    if (!this.waypointLayer || !this.waypointManager) return;
    this.waypointLayer.hidden = !this.active;
    const waypoints = this.waypointManager.waypoints;
    const ids = new Set(waypoints.map(w => w.id));
    for (const [id, button] of this.waypointElements) {
      if (!ids.has(id)) { button.remove(); this.waypointElements.delete(id); }
    }
    const rect = this.renderer.domElement.getBoundingClientRect();
    for (const wp of waypoints) {
      let button = this.waypointElements.get(wp.id);
      if (!button) {
        button = document.createElement('button');
        button.type = 'button';
        button.className = 'browse-waypoint';
        button.addEventListener('click', event => {
          event.stopPropagation();
          this.onWaypointClick?.(wp.id);
        });
        this.waypointLayer.appendChild(button);
        this.waypointElements.set(wp.id, button);
      }
      button.textContent = wp.id === this.waypointManager.save.activeWaypointId ? '◆' : '●';
      button.title = (wp.favorite ? '★ ' : '') + wp.name;
      button.classList.toggle('favorite', !!wp.favorite);
      if (!this.active) { button.hidden = true; continue; }
      let nx, ny;
      if (this.localRasterMode) {
        const view = this.localRasterView;
        if (!view) { button.hidden = true; continue; }
        let dLon = normalizeLon360(wp.lon) - view.centerLon;
        if (dLon > 180) dLon -= 360;
        else if (dLon < -180) dLon += 360;
        nx = 0.5 + dLon / view.lonSpan;
        ny = 0.5 - (wp.lat - view.centerLat) / view.latSpan;
      } else {
        const world = globePoint(wp.lat, wp.lon, 101.6);
        if (world.dot(this.camera.position.clone().sub(world)) <= 0) {
          button.hidden = true; continue;
        }
        const projected = world.project(this.camera);
        nx = projected.x * 0.5 + 0.5;
        ny = 0.5 - projected.y * 0.5;
      }
      button.hidden = nx < 0 || nx > 1 || ny < 0 || ny > 1;
      if (!button.hidden) {
        button.style.left = rect.left + nx * rect.width + 'px';
        button.style.top = rect.top + ny * rect.height + 'px';
      }
    }
  }

  line(points, color, group = this.grid) {
    group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.65 })));
  }

  setProviderBoundariesVisible(visible) {
    this.providerBoundaries.visible = !!visible;
  }

  focus(geo, distance = 310) {
    this.controls.target.set(0, 0, 0);
    this.camera.position.copy(globePoint(geo.lat, geo.lon, distance));
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(0, 0, 0);
    this.controls.update();
  }

  select(geo) {
    if (this.busy) return;
    if (!Number.isFinite(geo.lat) || !Number.isFinite(geo.lon) || Math.abs(geo.lat) > 90) return;
    const feature = geo.feature || null;
    geo = { lat: geo.lat, lon: normalizeLon360(geo.lon), ...(feature ? { feature } : {}) };
    this.selected = geo;
    this.marker.position.copy(globePoint(geo.lat, geo.lon, 101.7));
    this.marker.material.color.set(coveredLatitude(geo.lat) ? 0xffc86b : 0xff7868);
    this.marker.visible = true;
    this.onSelect(geo);
  }

  setExplorationManager(exploration) {
    this.exploration = exploration;
    this.refreshNomenclatureState();
  }

  setMapPlacesMode(mode) {
    if (!['off','names','all'].includes(mode)) mode = 'all';
    this.mapPlacesMode = mode;
    localStorage.setItem(MAP_PLACES_MODE_KEY, mode);
    this.applyMapPlacesVisibility();
    this.updatePlaceLabels(true);
    return mode;
  }

  setMapPlacesFilter(filter) {
    if (!['all','unexplored','inprogress','explored'].includes(filter)) filter = 'all';
    if (this.mapPlacesFilter === filter) return filter;
    this.mapPlacesFilter = filter;
    localStorage.setItem(MAP_PLACES_FILTER_KEY, filter);
    this.nomenclatureTierCache.clear();
    this.nomenclatureFeatureTierCache.clear();
    this.currentPlaceTier = -999;
    this.placeLabelStructureKey = '';
    this.rebuildNomenclaturePoints(mapPlaceTier(this.camera.position.length()));
    this.updatePlaceLabels(true);
    return filter;
  }

  applyMapPlacesVisibility() {
    const farHidden = mapPlaceTier(this.camera.position.length()) < 0;
    if (this.nomenclaturePoints) {
      this.nomenclaturePoints.visible = !farHidden && this.mapPlacesMode === 'all' && this.active;
    }
    this.placeLabelLayer.hidden = farHidden || this.mapPlacesMode === 'off' || !this.active;
  }

  setNomenclatureCatalog(catalog) {
    this.nomenclatureCatalog = catalog;
    this.nomenclatureTierCache.clear();
    this.nomenclatureFeatureTierCache.clear();
    this.currentPlaceTier = -999;
    this.placeLabelStructureKey = '';
    this.rebuildNomenclaturePoints(mapPlaceTier(this.camera.position.length()));
    this.updatePlaceLabels(true);
  }

  featureColor(feature) {
    if (this.exploration?.completed?.has(Number(feature.id))) return new THREE.Color(0x7dffda);
    if (feature.explore) return new THREE.Color(0xffd27a);
    return new THREE.Color(0xdce8ef);
  }

  featureMatchesFilter(feature) {
    return featureMatchesExplorationFilter(feature, this.mapPlacesFilter, this.exploration);
  }

  visibleFeaturesForTier(tier) {
    if (tier < 0) return [];
    const cacheKey = tier + ':' + this.mapPlacesFilter;
    let cached = this.nomenclatureFeatureTierCache.get(cacheKey);
    if (cached) return cached;
    const features = this.nomenclatureCatalog?.features || [];
    cached = features
      .filter(feature => featureVisibleAtTier(feature, tier) && this.featureMatchesFilter(feature))
      .sort((a,b) => featurePriority(b) - featurePriority(a));
    this.nomenclatureFeatureTierCache.set(cacheKey, cached);
    return cached;
  }

  rebuildNomenclaturePoints(tier) {
    if (!this.nomenclatureCatalog) return;
    if (tier < 0) {
      this.currentPlaceTier = tier;
      this.nomenclatureVisibleFeatures = [];
      if (this.nomenclaturePoints) this.nomenclaturePoints.visible = false;
      this.placeLabelLayer.hidden = true;
      return;
    }
    if (tier === this.currentPlaceTier && this.nomenclaturePoints) {
      this.applyMapPlacesVisibility();
      return;
    }
    this.currentPlaceTier = tier;

    if (this.nomenclaturePoints) {
      this.scene.remove(this.nomenclaturePoints);
      this.nomenclaturePoints = null;
    }

    const cacheKey = tier + ':' + this.mapPlacesFilter;
    let cached = this.nomenclatureTierCache.get(cacheKey);
    if (!cached) {
      const features = this.visibleFeaturesForTier(tier);
      const positions = new Float32Array(features.length * 3);
      const colors = new Float32Array(features.length * 3);
      for (let i = 0; i < features.length; i++) {
        const feature = features[i];
        const point = globePoint(feature.lat, feature.lon, 101.25);
        positions[i*3] = point.x;
        positions[i*3+1] = point.y;
        positions[i*3+2] = point.z;
        const color = this.featureColor(feature);
        colors[i*3] = color.r;
        colors[i*3+1] = color.g;
        colors[i*3+2] = color.b;
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geometry.computeBoundingSphere();
      cached = { geometry, features };
      this.nomenclatureTierCache.set(cacheKey, cached);
    }

    this.nomenclatureVisibleFeatures = cached.features;
    this.nomenclatureMaterial.size = 3.4 + tier * 0.45;
    this.nomenclaturePoints = new THREE.Points(cached.geometry, this.nomenclatureMaterial);
    this.nomenclaturePoints.name = 'USGS_IAU_MOON_NOMENCLATURE_TIER_' + tier;
    this.nomenclaturePoints.renderOrder = 4;
    this.nomenclaturePoints.frustumCulled = false;
    this.scene.add(this.nomenclaturePoints);
    this.applyMapPlacesVisibility();
  }

  refreshNomenclatureState() {
    for (const cached of this.nomenclatureTierCache.values()) cached.geometry.dispose();
    this.nomenclatureTierCache.clear();
    this.nomenclatureFeatureTierCache.clear();
    const tier = mapPlaceTier(this.camera.position.length());
    this.currentPlaceTier = -999;
    this.placeLabelStructureKey = '';
    if (this.nomenclatureCatalog) this.rebuildNomenclaturePoints(tier);
    this.updatePlaceLabels(true);
  }

  // Rank places inside the actual viewport, not a globally truncated list.
  // Shared by mobile and desktop Local DEM; desktop globe mode stays unchanged.
  viewportLabelCandidates(tier, rect, budget) {
    const candidates = this.visibleFeaturesForTier(tier);
    const exploratory = [];
    const general = [];
    const worldToCamera = new THREE.Vector3();
    const centerX = rect.left + rect.width * 0.5;
    const centerY = rect.top + rect.height * 0.5;
    const rasterView = this.localRasterMode ? this.localRasterView : null;

    for (const feature of candidates) {
      let x, y;
      if (rasterView) {
        let dLon = normalizeLon360(feature.lon) - rasterView.centerLon;
        if (dLon > 180) dLon -= 360;
        else if (dLon < -180) dLon += 360;
        const nx = 0.5 + dLon / rasterView.lonSpan;
        const ny = 0.5 - (feature.lat - rasterView.centerLat) / rasterView.latSpan;
        if (nx < 0 || nx > 1 || ny < 0 || ny > 1) continue;
        x = rect.left + nx * rect.width;
        y = rect.top + ny * rect.height;
      } else {
        const world = globePoint(feature.lat, feature.lon, 101.35);
        worldToCamera.copy(this.camera.position).sub(world);
        if (world.dot(worldToCamera) <= 0) continue;
        const projected = world.project(this.camera);
        if (projected.z < -1 || projected.z > 1 ||
            projected.x < -1 || projected.x > 1 ||
            projected.y < -1 || projected.y > 1) continue;
        x = rect.left + (projected.x * 0.5 + 0.5) * rect.width;
        y = rect.top + (1 - (projected.y * 0.5 + 0.5)) * rect.height;
      }

      const dx = (x - centerX) / Math.max(1, rect.width * 0.5);
      const dy = (y - centerY) / Math.max(1, rect.height * 0.5);
      const centerScore = Math.max(0, 1 - Math.hypot(dx, dy) / 1.414) * 500;
      const state = feature.explore
        ? (this.exploration?.getFeatureState?.(feature) || 'unexplored')
        : null;
      const score = featurePriority(feature) + centerScore +
        (state === 'inprogress' ? 800 : state === 'unexplored' ? 500 : 0);
      const record = { feature, score };
      if (feature.explore && state !== 'explored') exploratory.push(record);
      else general.push(record);
    }

    exploratory.sort((a, b) => b.score - a.score);
    general.sort((a, b) => b.score - a.score);
    // Reserve space for active/unexplored POIs, but do not allow them to
    // permanently crowd out familiar landmarks on small phone displays.
    const exploreFirst = Math.ceil(budget * 0.6);
    const pool = this.localRasterMode && rasterView ? Infinity : budget * 4;
    return [
      ...exploratory.slice(0, exploreFirst),
      ...general.slice(0, pool === Infinity ? undefined : budget * 2),
      ...exploratory.slice(exploreFirst, pool === Infinity ? undefined : exploreFirst + budget * 2)
    ].slice(0, pool).map(({ feature }) => feature);
  }

  rebuildStableLabelElements(features, tier, structureKeyOverride = null) {
    const structureKey = structureKeyOverride ?? (tier + ':' + this.mapPlacesFilter);
    if (structureKey === this.placeLabelStructureKey) return;
    this.placeLabelStructureKey = structureKey;
    this.placeLabelLayer.replaceChildren();
    this.placeLabelElements.clear();

    const budget = labelBudgetForTier(tier);
    // In raster mode every on-screen POI needs a selectable dot, including
    // names omitted by label collision avoidance.
    const labelFeatures = this.localRasterMode ? features : features.slice(0, budget * 4);
    for (const feature of labelFeatures) {
      const label = document.createElement('button');
      label.type = 'button';
      label.className = 'browse-place-label';
      if (this.exploration?.completed?.has(Number(feature.id))) label.classList.add('completed');
      else if (feature.explore) label.classList.add('explorable');
      label.textContent = feature.name;
      label.hidden = true;
      if (this.mobileTouchControls) {
        // Let two-finger gestures start on top of text. Touch taps are
        // resolved by canvas pointerup against mobilePlaceHitTargets.
        label.style.pointerEvents = 'none';
      }

      const dot = document.createElement('span');
      dot.className = 'browse-place-raster-dot';
      dot.style.position = 'fixed';
      dot.style.width = '7px';
      dot.style.height = '7px';
      dot.style.borderRadius = '50%';
      dot.style.background = '#ffd686';
      dot.style.boxShadow = '0 0 0 1px rgba(0,0,0,.9), 0 0 4px rgba(255,214,134,.65)';
      dot.style.pointerEvents = 'none';
      dot.style.zIndex = '3';
      dot.hidden = true;

      label.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        this.selectFeature(feature, event.clientX, event.clientY);
      });
      this.placeLabelLayer.appendChild(dot);
      this.placeLabelLayer.appendChild(label);
      this.placeLabelElements.set(Number(feature.id), { label, dot, feature });
    }
  }

  updatePlaceLabels(force = false) {
    const now = performance.now();
    if (!force && now - this.lastPlaceLabelUpdate < 80) return;
    this.lastPlaceLabelUpdate = now;

    const layer = this.placeLabelLayer;
    this.mobilePlaceHitTargets = [];
    const tier = mapPlaceTier(this.camera.position.length());
    if (!this.active || tier < 0 || this.mapPlacesMode === 'off' || !this.nomenclatureCatalog) {
      for (const entry of this.placeLabelElements.values()) {
      entry.label.hidden = true;
      if (entry.dot) entry.dot.hidden = true;
    }
      layer.hidden = true;
      return;
    }
    layer.hidden = false;

    const rect = this.renderer.domElement.getBoundingClientRect();
    const budget = this.mobileTouchControls
      ? Math.min(labelBudgetForTier(tier), Math.max(20, Math.floor(rect.width * rect.height / 5500)))
      : labelBudgetForTier(tier);
    const useViewportCandidates = this.mobileTouchControls || this.localRasterMode;
    const candidates = useViewportCandidates
      ? this.viewportLabelCandidates(tier, rect, budget)
      : this.visibleFeaturesForTier(tier);
    const viewportKey = useViewportCandidates
      ? (tier + ':' + this.mapPlacesFilter + ':viewport:' + candidates.map(feature => feature.id).join(','))
      : null;
    this.rebuildStableLabelElements(candidates, tier, viewportKey);

    for (const entry of this.placeLabelElements.values()) {
      entry.label.hidden = true;
      if (entry.dot) entry.dot.hidden = true;
    }

    const occupied = [];
    let shown = 0;
    const cameraToWorld = new THREE.Vector3();

    for (const feature of candidates) {
      if (shown >= budget && !(this.localRasterMode && this.mapPlacesMode === 'all')) break;
      const entry = this.placeLabelElements.get(Number(feature.id));
      if (!entry) continue;

      let pointX, pointY;
      if (this.localRasterMode && this.localRasterView) {
        // Local DEM is an equirectangular raster centered on the current view.
        // Project places with the exact same center/span used to draw that raster.
        const view = this.localRasterView;
        let dLon = normalizeLon360(feature.lon) - view.centerLon;
        if (dLon > 180) dLon -= 360;
        else if (dLon < -180) dLon += 360;
        const nx = 0.5 + dLon / view.lonSpan;
        const ny = 0.5 - (feature.lat - view.centerLat) / view.latSpan;
        if (nx < -0.04 || nx > 1.04 || ny < -0.04 || ny > 1.04) continue;
        pointX = rect.left + nx * rect.width;
        pointY = rect.top + ny * rect.height;
      } else {
        const world = globePoint(feature.lat, feature.lon, 101.35);
        cameraToWorld.copy(this.camera.position).sub(world);
        if (world.dot(cameraToWorld) <= 0) continue;

        const projected = world.clone().project(this.camera);
        if (projected.z < -1 || projected.z > 1 || projected.x < -1.04 || projected.x > 1.04 || projected.y < -1.04 || projected.y > 1.04) continue;

        pointX = rect.left + (projected.x * 0.5 + 0.5) * rect.width;
        pointY = rect.top + (1 - (projected.y * 0.5 + 0.5)) * rect.height;
      }
      const width = Math.max(44, Math.min(180, feature.name.length * 7.1 + 10));
      const denseRaster = this.localRasterMode;
      if (denseRaster && this.mapPlacesMode === 'all' && entry.dot) {
        // Render selectable location anchors even when their names overlap.
        entry.dot.style.left = (pointX - 3.5) + 'px';
        entry.dot.style.top = (pointY - 3.5) + 'px';
        entry.dot.hidden = false;
      }

      // In Local DEM try multiple placements around clustered POIs on all
      // devices; preserve the desktop globe's original placement.
      const offsets = denseRaster
        ? [[9,-8],[-width-10,-8],[9,15],[-width-10,15],
           [-width/2,-19],[-width/2,27],[18,-28],[-width-18,-28]]
        : [[9,-8]];
      let placement = null;
      for (const [ox, oy] of offsets) {
        const x = pointX + ox, y = pointY + oy;
        const box = { left:x-2, right:x+width, top:y-10, bottom:y+10 };
        if (denseRaster && (box.left < rect.left + 3 || box.right > rect.right - 3 ||
            box.top < rect.top + 3 || box.bottom > rect.bottom - 3)) continue;
        if (occupied.some(o => !(box.right < o.left || box.left > o.right || box.bottom < o.top || box.top > o.bottom))) continue;
        placement = { x, y, box };
        break;
      }
      const { x, y, box } = placement || {
        x: pointX + 9, y: pointY - 8,
        box: { left:pointX+7, right:pointX+9+width, top:pointY-18, bottom:pointY+2 }
      };
      const labelVisible = !!placement && shown < budget;
      if ((this.mobileTouchControls || this.localRasterMode) &&
          (labelVisible || (this.localRasterMode && this.mapPlacesMode === 'all'))) {
        this.mobilePlaceHitTargets.push({
          feature, x: pointX, y: pointY, labelVisible,
          left: box.left, right: box.right, top: box.top, bottom: box.bottom
        });
      }
      if (!labelVisible) continue;
      occupied.push(box);

      const label = entry.label;
      label.style.left = x + 'px';
      label.style.top = y + 'px';
      label.hidden = false;
      if (entry.dot) {
        entry.dot.style.left = (pointX - 3.5) + 'px';
        entry.dot.style.top = (pointY - 3.5) + 'px';
        entry.dot.hidden = !this.localRasterMode || this.mapPlacesMode !== 'all';
      }
      shown++;
    }
  }


  selectFeature(feature, clientX = 24, clientY = 120) {
    this.select({ lat: feature.lat, lon: feature.lon, feature });
    this.showFeaturePopup(feature, clientX, clientY);
  }

  showFeaturePopup(feature, clientX, clientY) {
    const box = this.featurePopup;
    box.replaceChildren();
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'feature-popup-close';
    close.textContent = '×';
    close.addEventListener('click', () => this.hideFeaturePopup());
    const title = document.createElement('div');
    title.className = 'feature-popup-title';
    title.textContent = feature.name;
    const body = document.createElement('div');
    body.className = 'feature-popup-body';
    const lines = [
      t('popup.featureType') + ': ' + feature.type,
      t('popup.location') + ': ' +
        Math.abs(feature.lat).toFixed(2) + '° ' + (feature.lat >= 0 ? 'N' : 'S') + ' / ' +
        (normalizeLon360(feature.lon) <= 180
          ? normalizeLon360(feature.lon).toFixed(2) + '° E'
          : (360 - normalizeLon360(feature.lon)).toFixed(2) + '° W'),
      t('popup.size') + ': ' + Number(feature.diameterKm || 0).toFixed(2) + ' km',
      feature.approvalDate ? t('popup.approved') + ': ' + feature.approvalDate.slice(0,4) : '',
      feature.origin ? t('popup.origin') + ': ' + feature.origin : ''
    ].filter(Boolean);
    for (const line of lines) {
      const div = document.createElement('div');
      div.textContent = line;
      body.appendChild(div);
    }
    const progress = this.exploration?.getFeatureProgress?.(feature);
    if (progress?.explore) {
      const status = document.createElement('div');
      status.className = 'feature-exploration-status';
      if (progress.completed) {
        status.classList.add('completed');
        status.textContent = t('popup.exploration') + ' · ' + t('exploration.completed') + ' · ' + progress.total + '/' + progress.total + ' ' + t('exploration.poi') + ' · ' + t('exploration.obeliskUnlocked');
      } else if (progress.discovered > 0) {
        status.textContent = t('popup.exploration') + ' · ' + t('exploration.inProgress') + ' · ' + progress.discovered + '/' + progress.total + ' ' + t('exploration.poi');
      } else {
        status.textContent = t('popup.exploration') + ' · ' + t('exploration.notExplored') + ' · 0/' + progress.total + ' ' + t('exploration.poi');
      }
      body.appendChild(status);
    }

    const link = document.createElement('a');
    link.href = feature.url || `https://planetarynames.wr.usgs.gov/Feature/${feature.id}`;
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = t('popup.gazetteer');
    box.append(close, title, body, link);
    box.hidden = false;
    const w = 340, h = 210;
    box.style.left = `${Math.max(12, Math.min(innerWidth - w - 12, clientX + 18))}px`;
    box.style.top = `${Math.max(12, Math.min(innerHeight - h - 12, clientY - 24))}px`;
  }

  hideFeaturePopup() {
    this.featurePopup.hidden = true;
  }

  setRoute(route, visible = true) {
    this.routePoints = Array.isArray(route) ? route : null;
    this.routeVisible = !!visible;
    this.localRouteDrawKey = '';
    this.updateLocalRoute();
    if (this.routeLine) {
      this.routeLine.geometry.dispose();
      this.routeLine.material.dispose();
      this.scene.remove(this.routeLine);
      this.routeLine = null;
    }
    if (!visible || !route || route.length < 2) return;
    const stride = Math.max(1, Math.ceil(route.length / 20000));
    const pts = [];
    for (let i = 0; i < route.length; i += stride) pts.push(globePoint(route[i].lat, route[i].lon, 101.45));
    const last = route[route.length - 1];
    if ((route.length - 1) % stride) pts.push(globePoint(last.lat, last.lon, 101.45));
    const g = new THREE.BufferGeometry().setFromPoints(pts);
    const m = new THREE.LineBasicMaterial({ color:0x7dffda, transparent:true, opacity:0.72, depthTest:true, depthWrite:false });
    this.routeLine = new THREE.Line(g, m);
    this.routeLine.name = 'GLOBAL_ROVER_ROUTE';
    this.scene.add(this.routeLine);
  }

  // The raster is north-up equirectangular: match the POI/rover projection.
  // Work in screen-space so the route overlays Local DEM on both devices.
  updateLocalRoute() {
    const canvas = this.localRouteCanvas;
    const enabled = this.active && this.localRasterMode && this.localRasterView &&
      this.routeVisible && this.routePoints?.length >= 2;
    canvas.style.display = enabled ? 'block' : 'none';
    if (!enabled) return;

    const view = this.localRasterView;
    const rect = this.localRasterCanvas.getBoundingClientRect();
    const width = rect.width, height = rect.height;
    if (width <= 0 || height <= 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pixelW = Math.max(1, Math.round(width * dpr));
    const pixelH = Math.max(1, Math.round(height * dpr));
    const key = [this.localRasterKey, view.centerLat, view.centerLon,
      view.latSpan, view.lonSpan, pixelW, pixelH].join(':');
    if (key === this.localRouteDrawKey) return;
    this.localRouteDrawKey = key;
    if (canvas.width !== pixelW || canvas.height !== pixelH) {
      canvas.width = pixelW;
      canvas.height = pixelH;
    }
    const ctx = this.localRouteCtx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width, height);
    ctx.clip();
    ctx.beginPath();
    const points = this.routePoints;
    let previous = null;
    for (const point of points) {
      if (!Number.isFinite(point?.lat) || !Number.isFinite(point?.lon)) {
        previous = null;
        continue;
      }
      let dLon = normalizeLon360(point.lon) - view.centerLon;
      if (dLon > 180) dLon -= 360;
      else if (dLon < -180) dLon += 360;
      const x = width * (0.5 + dLon / view.lonSpan);
      const y = height * (0.5 - (point.lat - view.centerLat) / view.latSpan);
      if (previous) {
        // Break at the wrapped longitude seam; do not draw a line across the map.
        const discontinuity = Math.abs(dLon - previous.dLon) > 180;
        const outside = (x < 0 && previous.x < 0) || (x > width && previous.x > width) ||
          (y < 0 && previous.y < 0) || (y > height && previous.y > height);
        if (!discontinuity && !outside) {
          ctx.moveTo(previous.x, previous.y);
          ctx.lineTo(x, y);
        }
      }
      previous = { x, y, dLon };
    }
    ctx.strokeStyle = 'rgba(125,255,218,0.86)';
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
  }

  setRoverState(state) {
    if (!state || !Number.isFinite(state.lat) || !Number.isFinite(state.lon)) {
      this.roverState = null;
      this.roverMarker.visible = false;
      this.roverRasterMarker.hidden = true;
      this.roverHud.hidden = true;
      this.roverHudSvg.style.display = 'none';
      return;
    }

    this.roverState = {
      lat: state.lat,
      lon: normalizeLon360(state.lon),
      headingDeg: Number.isFinite(state.headingDeg) ? state.headingDeg : 0,
      elevation: Number.isFinite(state.elevation) ? state.elevation : 0
    };

    const { lat, lon, headingDeg } = this.roverState;
    this.roverMarker.position.copy(globePoint(lat, lon, 102.0));

    const p = THREE.MathUtils.degToRad(lat);
    const l = THREE.MathUtils.degToRad(lon);
    const h = THREE.MathUtils.degToRad(headingDeg);
    const north = new THREE.Vector3(
      -Math.sin(p) * Math.cos(l),
      Math.cos(p),
      Math.sin(p) * Math.sin(l)
    );
    const east = new THREE.Vector3(
      -Math.sin(l),
      0,
      -Math.cos(l)
    );
    const dir = north.multiplyScalar(Math.cos(h)).add(east.multiplyScalar(Math.sin(h))).normalize();

    this.roverHeadingArrow.position.set(0, 0, 0);
    this.roverHeadingArrow.setDirection(dir);
    this.roverMarker.visible = true;
  }

  cardinal(deg) {
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const d = ((deg % 360) + 360) % 360;
    return dirs[Math.round(d / 45) % 8];
  }

  updateRoverHud() {
    this.roverRasterMarker.hidden = true;
    if (!this.active || !this.roverState) {
      this.roverHud.hidden = true;
      this.roverHudSvg.style.display = 'none';
      return;
    }

    let x, y;
    if (this.localRasterMode) {
      const view = this.localRasterView;
      if (!view) {
        this.roverHud.hidden = true;
        this.roverHudSvg.style.display = 'none';
        return;
      }
      // Equirectangular viewport projection must match updatePlaceLabels().
      let dLon = normalizeLon360(this.roverState.lon) - view.centerLon;
      if (dLon > 180) dLon -= 360;
      else if (dLon < -180) dLon += 360;
      const nx = 0.5 + dLon / view.lonSpan;
      const ny = 0.5 - (this.roverState.lat - view.centerLat) / view.latSpan;
      if (nx < 0 || nx > 1 || ny < 0 || ny > 1) {
        this.roverHud.hidden = true;
        this.roverHudSvg.style.display = 'none';
        return;
      }
      const rect = this.localRasterCanvas.getBoundingClientRect();
      x = rect.left + nx * rect.width;
      y = rect.top + ny * rect.height;
      const heading = ((this.roverState.headingDeg % 360) + 360) % 360;
      this.roverRasterMarker.style.left = x + 'px';
      this.roverRasterMarker.style.top = y + 'px';
      this.roverRasterMarker.style.transform =
        'translate(-50%, -50%) rotate(' + heading + 'deg)';
      this.roverRasterMarker.hidden = false;
    } else {
      if (!this.roverMarker.visible) {
        this.roverHud.hidden = true;
        this.roverHudSvg.style.display = 'none';
        return;
      }
      const markerWorld = this.roverMarker.position.clone();
      const frontFacing = markerWorld.dot(this.camera.position.clone().sub(markerWorld)) > 0;
      if (!frontFacing) {
        this.roverMarker.visible = false;
        this.roverHud.hidden = true;
        this.roverHudSvg.style.display = 'none';
        return;
      }
      const projected = markerWorld.project(this.camera);
      const rect = this.renderer.domElement.getBoundingClientRect();
      x = rect.left + (projected.x * 0.5 + 0.5) * rect.width;
      y = rect.top + (-projected.y * 0.5 + 0.5) * rect.height;
    }

    const labelW = 210;
    const labelH = 68;
    const gapX = 30;
    const gapY = 22;
    let left = x + gapX;
    let top = y - labelH - gapY;

    if (left + labelW > innerWidth - 12) left = x - labelW - gapX;
    if (top < 12) top = y + gapY;
    left = Math.max(12, Math.min(innerWidth - labelW - 12, left));
    top = Math.max(12, Math.min(innerHeight - labelH - 12, top));

    const ns = this.roverState.lat >= 0 ? 'N' : 'S';
    const lon360 = normalizeLon360(this.roverState.lon);
    const ew = lon360 <= 180 ? 'E' : 'W';
    const lonAbs = ew === 'E' ? lon360 : 360 - lon360;
    const heading = ((this.roverState.headingDeg % 360) + 360) % 360;

    this.roverHud.querySelector('.coords').textContent =
      Math.abs(this.roverState.lat).toFixed(4) + '°' + ns + '  ' + lonAbs.toFixed(4) + '°' + ew;
    this.roverHud.querySelector('.telemetry').textContent =
      'HDG ' + String(Math.round(heading)).padStart(3, '0') + '° ' + this.cardinal(heading) +
      '  ·  ELEV ' + Math.round(this.roverState.elevation) + ' m';

    this.roverHud.style.left = left + 'px';
    this.roverHud.style.top = top + 'px';
    this.roverHud.hidden = false;

    const targetX = left > x ? left : left + labelW;
    const targetY = top > y ? top : top + labelH;
    this.roverHudLine.setAttribute('x1', x.toFixed(1));
    this.roverHudLine.setAttribute('y1', y.toFixed(1));
    this.roverHudLine.setAttribute('x2', targetX.toFixed(1));
    this.roverHudLine.setAttribute('y2', targetY.toFixed(1));
    this.roverHudSvg.style.display = '';
  }

  setActive(active) {
    this.active = active;
    if (this.waypointLayer) this.waypointLayer.hidden = !active;
    if (!active) this.expeditionCanvas.style.display = 'none';
    this.controls.enabled = active && !this.busy;
    if (!active) {
      this.setLocalRasterMode(false);
      this.roverRasterMarker.hidden = true;
      this.roverHud.hidden = true;
      this.roverHudSvg.style.display = 'none';
      this.hideFeaturePopup();
      for (const entry of this.placeLabelElements.values()) {
      entry.label.hidden = true;
      if (entry.dot) entry.dot.hidden = true;
    }
      this.placeLabelLayer.hidden = true;
      if (this.nomenclaturePoints) this.nomenclaturePoints.visible = false;
    } else {
      this.placeLabelLayer.hidden = this.mapPlacesMode === 'off';
      if (this.nomenclaturePoints) this.nomenclaturePoints.visible = this.mapPlacesMode === 'all';
      this.updatePlaceLabels(true);
    }
    if (active && !this.loading) this.loading = this.loadOverview();
  }

  setBusy(busy) {
    this.busy = busy;
    this.controls.enabled = this.active && !busy;
  }

  status() {
    const ready = this.currentLod >= 0 && !this.pendingLod;
    this.onStatus(ready ? t('browse.ready') : t('browse.loading'), ready);
  }

  async waitForAlbedoUpgrade(width) {
    const maxDistance = width >= 8192 ? 180 : 270;
    while (!this.active || this.busy || this.browseInteracting ||
      this.currentLod < 0 || this.pendingLod !== null ||
      this.camera.position.length() >= maxDistance ||
      performance.now() - this.lastBrowseInteraction < 2500) {
      await new Promise(resolve => setTimeout(resolve, 250));
    }
  }

  async loadAlbedo() {
    const loader = new THREE.TextureLoader();
    const max = this.renderer.capabilities.maxTextureSize;
    const widths = [2048, 4096, 8192].filter(w => w <= max);

    for (let i = 0; i < widths.length; i++) {
      const width = widths[i];

      // Upgrade only when zoom needs it and Browse has been quiet for 2.5 s.
      // A global view stays at 2K; 4K/8K no longer upload during startup.
      if (i > 0) await this.waitForAlbedoUpgrade(width);
      try {
        const texture = await loader.loadAsync(`${import.meta.env.BASE_URL}moon/albedo/browse-${width}.webp`);
        if (i > 0) await this.waitForAlbedoUpgrade(width);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.wrapS = THREE.RepeatWrapping;
        texture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
        const old = this.material.map;
        this.material.map = texture;
        this.refinementMaterial.map = texture;
        this.material.color.set(0xffffff);
        this.refinementMaterial.color.set(0xffffff);
        this.material.needsUpdate = true;
        this.refinementMaterial.needsUpdate = true;
        old?.dispose();
        this.imageStatus = `NASA / LROC imagery ${width / 1024}K`;
        this.status();
      } catch (err) {
        console.warn('[Browse albedo]', err);
        this.imageStatus = this.material.map ? `${this.imageStatus} (higher resolution unavailable)` : 'Browse imagery unavailable';
        this.status();
      }
    }
  }

  localRasterSpanDeg(distance) {
    if (distance >= 115) return 18;
    if (distance >= 110) return 12;
    if (distance >= 106) return 8;
    if (distance >= 104) return 5;
    // Both desktop and mobile retain the old appearance at distance 103
    // and gain continuous additional raster magnification below it.
    if (distance >= 103) return 3.5;
    // Smoothly narrow the Local DEM geographic window: 3.5° -> 0.8°.
    // All POIs and rover markers share this window's projection.
    const t = THREE.MathUtils.clamp((103 - distance) / (103 - 101.6), 0, 1);
    return THREE.MathUtils.lerp(3.5, 0.8, t);
  }

  setLocalRasterMode(enabled) {
    if (this.localRasterMode === enabled) return;
    this.localRasterMode = enabled;
    this.localRasterCanvas.style.display = enabled ? 'block' : 'none';
    if (!enabled) {
      this.localRouteCanvas.style.display = 'none';
      this.roverRasterMarker.hidden = true;
    }
    this.localRasterKey = '';
    if (!enabled) this.localRasterView = null;
    this.status();
  }

  async preloadLocalRasterTiles(centerGeo, distance, requestedLod) {
    await this.loader.loadIndex();
    const aspect = Math.max(1, innerWidth) / Math.max(1, innerHeight);
    const latSpan = this.localRasterSpanDeg(distance);
    const cosLat = Math.max(0.2, Math.cos(THREE.MathUtils.degToRad(centerGeo.lat)));
    const lonSpan = Math.min(80, latSpan * aspect / cosLat);

    let lod = requestedLod;
    while (lod >= 0) {
      const requests = new Map();
      const blocks = new Map();
      for (let gy = 0; gy <= 10; gy++) {
        const lat = THREE.MathUtils.clamp(
          centerGeo.lat + latSpan * (0.5 - gy / 10),
          -89.9999, 89.9999
        );
        for (let gx = 0; gx <= 18; gx++) {
          const lon = normalizeLon360(centerGeo.lon + lonSpan * (gx / 18 - 0.5));
          const meta = this.loader.blockForGeo(lat, lon);
          if (!meta) continue;
          let block = blocks.get(meta.id);
          if (!block) {
            block = await this.loader.loadBlock(meta.id);
            blocks.set(meta.id, block);
          }
          const targetLod = Math.min(lod, block.maxLod);
          const idx = this.loader.tileIndicesForGeo(block, targetLod, lat, lon);
          if (!idx) continue;
          const key = this.loader.tileKey(block.id, targetLod, idx.x, idx.y);
          requests.set(key, { block, lod: targetLod, x: idx.x, y: idx.y });
        }
      }
      if (requests.size <= this.localRasterMaxTiles || lod <= 2) {
        await Promise.all([...requests.values()].map(r =>
          this.loader.loadTile(r.block, r.lod, r.x, r.y)
        ));
        return { latSpan, lonSpan, lod, tileCount: requests.size };
      }
      lod--;
    }
    return { latSpan, lonSpan, lod: 0, tileCount: 0 };
  }

  async updateLocalRaster(centerGeo, distance) {
    if (!this.localRasterMode || this.localRasterPending) return;
    const requestedLod = localRefinementLod(distance, this.mobileTouchControls);
    if (requestedLod < 0) return;

    const centerKey = centerGeo.lat.toFixed(3) + ':' +
      centerGeo.lon.toFixed(3) + ':' + distance.toFixed(1) + ':' + requestedLod;
    if (centerKey === this.localRasterKey) return;

    const generation = centerKey;
    this.localRasterPending = generation;
    try {
      const prep = await this.preloadLocalRasterTiles(centerGeo, distance, requestedLod);
      if (!this.localRasterMode || this.localRasterPending !== generation) return;

      const canvas = this.localRasterCanvas;
      const ctx = this.localRasterCtx;
      const width = canvas.width;
      const height = canvas.height;
      const heights = new Float32Array(width * height);
      let min = Infinity, max = -Infinity;

      for (let y = 0; y < height; y++) {
        const lat = THREE.MathUtils.clamp(
          centerGeo.lat + prep.latSpan * (0.5 - (y + 0.5) / height),
          -89.9999, 89.9999
        );
        for (let x = 0; x < width; x++) {
          const lon = normalizeLon360(
            centerGeo.lon + prep.lonSpan * ((x + 0.5) / width - 0.5)
          );
          const h = this.loader.sampleHeightGeoSync(lat, lon);
          const i = y * width + x;
          heights[i] = h == null ? NaN : h;
          if (Number.isFinite(h)) {
            min = Math.min(min, h);
            max = Math.max(max, h);
          }
        }
      }

      if (!Number.isFinite(min) || !Number.isFinite(max)) return;
      const image = ctx.createImageData(width, height);
      const range = Math.max(3, max - min);
      for (let i = 0; i < heights.length; i++) {
        const h = heights[i];
        const p = i * 4;
        if (!Number.isFinite(h)) {
          image.data[p] = 70;
          image.data[p + 1] = 70;
          image.data[p + 2] = 66;
          image.data[p + 3] = 255;
          continue;
        }
        const shade = Math.round(52 + 150 * (h - min) / range);
        image.data[p] = shade;
        image.data[p + 1] = Math.round(shade * 0.98);
        image.data[p + 2] = Math.round(shade * 0.93);
        image.data[p + 3] = 255;
      }
      ctx.putImageData(image, 0, 0);
      this.localRasterView = {
        centerLat: centerGeo.lat,
        centerLon: normalizeLon360(centerGeo.lon),
        latSpan: prep.latSpan,
        lonSpan: prep.lonSpan
      };
      this.localRasterKey = centerKey;
      this.localRouteDrawKey = '';
      this.updateLocalRoute();
      this.localRasterLastAt = performance.now();
      this.imageStatus = 'Local DEM raster · LOD' + prep.lod + ' · ' + prep.tileCount + ' tiles';
      this.status();
    } catch (err) {
      console.warn('[Browse local DEM raster]', err);
    } finally {
      if (this.localRasterPending === generation) this.localRasterPending = null;
    }
  }

  refinementDescriptors(lod, centerGeo) {
    const meta = this.loader.blockForGeo(centerGeo.lat, centerGeo.lon);
    if (!meta) return [];
    const block = this.loader.blocks.get(meta.id);
    if (!block) return [];
    const targetLod = Math.min(lod, block.maxLod);
    const center = this.loader.tileIndicesForGeo(block, targetLod, centerGeo.lat, centerGeo.lon);
    if (!center) return [];
    const level = this.loader.level(block, targetLod);
    const radius = targetLod >= 7 ? 2 : 1;
    const out = [];
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const x = center.x + dx, y = center.y + dy;
        if (x < 0 || y < 0 || x >= level.countX || y >= level.countY) continue;
        out.push({ block, lod: targetLod, x, y, key: this.loader.tileKey(block.id, targetLod, x, y) });
      }
    }
    return out;
  }

  async loadLocalRefinement(lod, centerGeo) {
    if (lod < 0) {
      this.refinementGeneration++;
      this.refinementKey = '';
      for (const mesh of this.refinement.children) mesh.geometry.dispose();
      this.refinement.clear();
      return;
    }

    const descriptors = this.refinementDescriptors(lod, centerGeo);
    if (!descriptors.length) return;
    const key = descriptors.map(d => d.key).join('|');
    if (key === this.refinementKey || this.refinementPending) return;

    const generation = ++this.refinementGeneration;
    this.refinementPending = key;
    const next = new THREE.Group();
    try {
      const tiles = await Promise.all(descriptors.map(d => this.loader.loadTile(d.block, d.lod, d.x, d.y)));
      if (generation !== this.refinementGeneration) return;
      for (const tile of tiles) {
        if (!tile) continue;
        const mesh = this.makeTile(tile, this.refinementMaterial);
        mesh.renderOrder = 2;
        next.add(mesh);
      }
      if (!next.children.length) return;
      for (const mesh of this.refinement.children) mesh.geometry.dispose();
      this.refinement.clear();
      for (const mesh of [...next.children]) this.refinement.add(mesh);
      this.refinementKey = key;
      this.demStatus = `DEM LOD${lod} 局部真实细化：${this.refinement.children.length} tiles`;
    } catch (err) {
      for (const mesh of next.children) mesh.geometry.dispose();
      console.warn('[Browse local refinement]', err);
    } finally {
      if (this.refinementPending === key) this.refinementPending = null;
      this.status();
    }
  }

  async loadOverview(lod = 0) {
    if (this.pendingLod !== null) return;
    this.pendingLod = lod;
    const next = new THREE.Group();
    try {
      const index = await this.loader.loadIndex();
      // Before polar DEM existed these caps provided only imagery. With real
      // north/south terrain they would occlude negative-elevation polar DEM.
      for (const cap of this.polarCaps) cap.visible = !index.globalCoverage;
      const metas = this.loader.allBlockMeta();
      const queue = [...metas];
      const total = metas.length;
      let loaded = 0, failed = 0;
      await Promise.all(Array.from({ length: 4 }, async () => {
        while (queue.length) {
          const meta = queue.shift();
          try {
            const block = await this.loader.loadBlock(meta.id);
            const level = this.loader.level(block, Math.min(lod, block.maxLod));
            for (let y = 0; y < level.countY; y++) for (let x = 0; x < level.countX; x++) {
              const tile = await this.loader.loadTile(block, level.lod, x, y);
              if (!tile) throw new Error('No overview samples');
              next.add(this.makeTile(tile));
            }
            loaded++;
          } catch (err) { failed++; console.warn('[Browse DEM]', meta.id, err); }
          this.demStatus = `DEM LOD${lod}：${loaded}/${total}${failed ? `，缺失 ${failed} 区块` : ''}`;
          this.status();
        }
      }));
      // Swap only complete levels. Keep the old usable globe if refinement fails.
      if (failed && this.currentLod >= 0) {
        for (const mesh of next.children) mesh.geometry.dispose();
        this.retryAfter = performance.now() + 30000;
        this.demStatus += `（保留 LOD${this.currentLod}）`;
      } else {
        this.scene.remove(this.surface);
        for (const mesh of this.surface.children) mesh.geometry.dispose();
        this.surface = next;
        this.scene.add(next);
        this.currentLod = lod;
      }
    } catch (err) {
      for (const mesh of next.children) mesh.geometry.dispose();
      this.retryAfter = performance.now() + 30000;
      this.demStatus = `DEM 不可用：${err.message}；当前影像不能代表地形`;
    } finally {
      this.pendingLod = null;
      this.status();
    }
  }

  makeTile(tile, material = this.material) {
    const positions = [], uvs = [], indices = [], n = tile.lod === 0 ? 65 : 33;
    const block = this.loader.blocks.get(tile.blockId);
    if (!block) throw new Error('Missing browse block ' + tile.blockId);
    const polar = this.loader.isPolarBlock(block);

    const vertex = (lat, lon, height) => {
      positions.push(...globePoint(lat, lon, RADIUS + height / MOON_RADIUS_M * RADIUS).toArray());
      uvs.push(...albedoUV(lat, lon));
    };

    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const u = x / (n - 1);
      const v = 1 - y / (n - 1);
      const gp = this.loader.tileGeoPoint(block, tile.lod, tile.x, tile.y, u, v);
      vertex(gp.lat, gp.lon, this.loader.sampleTileGeo(tile, gp.lat, gp.lon));
    }

    for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) {
      if (polar) {
        const center = this.loader.tileGeoPoint(
          block, tile.lod, tile.x, tile.y,
          (x + 0.5) / (n - 1),
          1 - (y + 0.5) / (n - 1)
        );
        const valid = block.projection.hemisphere === 'north'
          ? center.lat >= 60
          : center.lat <= -60;
        if (!valid) continue;
      }
      const a = y * n + x;
      indices.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
    }

    // Equirectangular blocks retain their inward skirts. Polar tiles are
    // clipped to the +/-60-degree circular provider boundary instead.
    if (!polar) {
      const ring = [];
      for (let x = 0; x < n; x++) ring.push(x);
      for (let y = 1; y < n; y++) ring.push(y * n + n - 1);
      for (let x = n - 2; x >= 0; x--) ring.push((n - 1) * n + x);
      for (let y = n - 2; y > 0; y--) ring.push(y * n);
      const skirtStart = positions.length / 3;
      for (const i of ring) {
        const v = new THREE.Vector3().fromArray(positions, i * 3);
        v.setLength(v.length() - 0.08);
        positions.push(...v.toArray());
        uvs.push(uvs[i * 2], uvs[i * 2 + 1]);
      }
      for (let i = 0; i < ring.length; i++) {
        const j = (i + 1) % ring.length;
        indices.push(ring[i], skirtStart + i, ring[j], ring[j], skirtStart + i, skirtStart + j);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    return new THREE.Mesh(geometry, material);
  }

  render(renderer) {
    // Keep familiar far-view interactions; slow both pointer types near the
    // surface and scale drag speed with the Local DEM geographic span.
    this.controls.rotateSpeed = browseDragRotateSpeed(
      this.camera.position.length(), this.mobileTouchControls
    );
    this.controls.update();
    const minimumBrowseDistance = 101.6;
    if (this.camera.position.length() < minimumBrowseDistance) {
      this.camera.position.setLength(minimumBrowseDistance);
      this.camera.lookAt(this.controls.target);
    }
    const browseDistance = this.camera.position.length();
    if (!this.localRasterMode && browseDistance < this.localRasterEnterDistance) {
      this.setLocalRasterMode(true);
    } else if (this.localRasterMode && browseDistance > this.localRasterExitDistance) {
      this.setLocalRasterMode(false);
    }

    const rasterCenter = pointGeo(this.camera.position);
    if (this.localRasterMode) {
      // Stay in Local DEM for the entire gesture. Never reveal albedo again once
      // near-surface raster mode is active. Refresh during dragging with a small
      // throttle; async tile/raster work remains single-flight via localRasterPending.
      this.localRasterCanvas.style.visibility = 'visible';
      const rasterRefreshMs = this.browseInteracting ? 120 : 180;
      if (performance.now() - this.localRasterLastAt > rasterRefreshMs) {
        this.updateLocalRaster(rasterCenter, browseDistance);
      }
    }

    const placeTier = mapPlaceTier(browseDistance);
    if (this.active && placeTier !== this.currentPlaceTier) this.rebuildNomenclaturePoints(placeTier);
    if (this.active) {
      this.applyMapPlacesVisibility();
      this.updatePlaceLabels();
    }

    const wanted = overviewLod(browseDistance);
    if (this.active && wanted !== this.currentLod && this.pendingLod === null && performance.now() > (this.retryAfter || 0)) {
      this.loadOverview(wanted);
    }

    // Keep a low-LOD global globe, then overlay only the camera-facing area
    // with progressively finer REAL DEM. This avoids loading global LOD3-8.
    if (this.active && this.currentLod >= 0 && this.pendingLod === null && !this.browseInteracting) {
      const refineLod = localRefinementLod(browseDistance, this.mobileTouchControls);
      if (this.localRasterMode) {
        // Raster mode samples DEM directly and does not need additional 3D
        // refinement meshes. Clear them to avoid duplicate memory/geometry.
        if (this.refinement.children.length) this.loadLocalRefinement(-1, rasterCenter);
      } else if (refineLod < 0) {
        if (this.refinement.children.length) this.loadLocalRefinement(-1, rasterCenter);
      } else if (performance.now() - this.lastBrowseInteraction > 180) {
        this.loadLocalRefinement(refineLod, rasterCenter);
      }
    }
    // Keep pins a constant apparent size when zooming close to the surface.
    for (const pin of [this.marker, this.roverMarker, ...this.siteMarkers]) {
      pin.scale.setScalar(Math.max(0.001, this.camera.position.distanceTo(pin.position) / 250));
    }
    // Hide markers on the far hemisphere, even though they overlay relief.
    if (this.selected) this.marker.visible = this.marker.position.dot(this.camera.position.clone().sub(this.marker.position)) > 0;
    if (this.roverState) {
      const roverPoint = globePoint(this.roverState.lat, this.roverState.lon, 102.0);
      this.roverMarker.position.copy(roverPoint);
      this.roverMarker.visible = roverPoint.dot(this.camera.position.clone().sub(roverPoint)) > 0;
    }
    this.updateRoverHud();
    this.updateWaypointMarkers();
    this.updateLocalRoute();
    this.updateExpeditionOverlay();
    renderer.render(this.scene, this.camera);
  }

  resize() {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }
}
