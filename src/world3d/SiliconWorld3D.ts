import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { PhysicsSnapshot } from '../physics/snapshot';
import { CarrierFieldSystem } from './CarrierFieldSystem';
import { DiamondLattice3D } from './DiamondLattice3D';
import { EmergingMath3D } from './EmergingMath3D';
import { WaferMorphMesh } from './WaferMorphMesh';
import { getRoleHex, getThemeTokens } from '../theme/palette';

function smoothstep(a: number, b: number, x: number): number {
  const u = Math.max(0, Math.min(1, (x - a) / Math.max(1e-5, b - a)));
  return u * u * (3 - 2 * u);
}

/**
 * Unified Fullscreen 3D Physical Continuum Canvas.
 * Hosts the morphing silicon wafer, mesoscopic carrier fields, 2x2x2 diamond atomic lattice,
 * AND the 3D mathematical geometries (histogram bars, concentration curves, swept Poisson fields,
 * and 3D Fermi water planes) in one shared camera space.
 */
export class SiliconWorld3D {
  private container: HTMLElement;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private controls: OrbitControls;

  private wafer = new WaferMorphMesh();
  private carriers = new CarrierFieldSystem();
  private lattice = new DiamondLattice3D();
  private emergingMath = new EmergingMath3D();
  private grid: THREE.GridHelper;
  private lampOn = false;
  private lastStage = '';

  // Interactive 3D spatial probe plane at x = probeU * halfX + glowing local micro-crystal cell box
  private probeGroup = new THREE.Group();
  private probeFrame: THREE.LineSegments;
  private probePlane: THREE.Mesh;
  private probeMicroCube: THREE.LineSegments;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private dragPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  private isDraggingProbe = false;

  private latestSnapshot: PhysicsSnapshot;
  private zoomScale = 0.55;
  private renderZoom = 0.55;
  private wheelDiveCooldown = 0;
  private zCut = 0.0;
  private probeU = 0.0;
  private emergenceT = 0.42;
  private highlightedTarget: string | null = null;
  private onProbeChange: (u: number) => void;
  private onEndoscopeRequest: () => void;
  private onScaleRequest?: (targetZoom: number) => void;
  private onUserInteract?: (kind: 'orbit' | 'zoom' | 'probe' | 'entry-bond') => void;
  private pointerDownPos: { x: number; y: number } | null = null;
  private orbitNotifiedThisDrag = false;
  private touchPinchStartDist: number | null = null;
  private entryBondInteractive = false;

  private desiredCamTarget = new THREE.Vector3(0, 0.25, 0);
  private desiredCamPos = new THREE.Vector3(0.4, 2.35, 8.8);
  private cameraTransitionTimer = 0;

  private rafId = 0;
  private lastTime = performance.now();
  private elapsed = 0;
  private resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    initialSnapshot: PhysicsSnapshot,
    onProbeChange: (u: number) => void,
    onEndoscopeRequest: () => void,
    onScaleRequest?: (targetZoom: number) => void,
    onUserInteract?: (kind: 'orbit' | 'zoom' | 'probe' | 'entry-bond') => void
  ) {
    this.container = container;
    this.latestSnapshot = initialSnapshot;
    this.onProbeChange = onProbeChange;
    this.onEndoscopeRequest = onEndoscopeRequest;
    this.onScaleRequest = onScaleRequest;
    this.onUserInteract = onUserInteract;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x121316);

    const w = Math.max(320, container.clientWidth);
    const h = Math.max(240, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 100);
    this.camera.position.copy(this.desiredCamPos);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 2.4;
    this.controls.maxDistance = 24.0;
    this.controls.target.copy(this.desiredCamTarget);

    // Warm Obsidian Mineral Atelier Lighting
    const hemi = new THREE.HemisphereLight(0xf2ece1, 0x1a1c22, 1.18);
    const keyLight = new THREE.DirectionalLight(0xfff1dc, 1.55);
    keyLight.position.set(5, 7, 6);
    const rimLight = new THREE.DirectionalLight(0xa3b3c9, 0.65);
    rimLight.position.set(-6, -3, -5);
    this.scene.add(hemi, keyLight, rimLight);

    this.grid = new THREE.GridHelper(14, 28, 0x25272d, 0x1a1c20);
    this.grid.position.y = -1.65;
    this.scene.add(this.grid);

    this.scene.add(this.wafer.group, this.carriers.group, this.lattice.group, this.emergingMath.group);

    // Spatial Probe Plane x0
    const initRole = getRoleHex(false);
    const boxGeo = new THREE.BoxGeometry(0.06, this.wafer.halfY * 2.18, this.wafer.halfZ * 2.15);
    this.probePlane = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, this.wafer.halfY * 2.16, this.wafer.halfZ * 2.12),
      new THREE.MeshBasicMaterial({
        color: 0xddd7cc,
        transparent: true,
        opacity: 0.08,
        depthWrite: false,
      })
    );
    this.probeFrame = new THREE.LineSegments(
      new THREE.EdgesGeometry(boxGeo),
      new THREE.LineBasicMaterial({ color: initRole.electron, transparent: true, opacity: 0.72 })
    );
    this.probeMicroCube = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(0.24, 0.24, 0.24)),
      new THREE.LineBasicMaterial({ color: initRole.electron, transparent: true, opacity: 0.55 })
    );
    this.probeGroup.add(this.probePlane, this.probeFrame, this.probeMicroCube);
    this.scene.add(this.probeGroup);

    this.bindPointerEvents();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
    this.handleResize();
    this.startLoop();
  }

  private bindPointerEvents(): void {
    const dom = this.renderer.domElement;

    const updatePointer = (e: PointerEvent) => {
      const rect = dom.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };

    dom.addEventListener('pointerdown', (e) => {
      this.cameraTransitionTimer = 0; // cancel auto-tween when user manually orbits
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
      this.orbitNotifiedThisDrag = false;
      updatePointer(e);
      this.raycaster.setFromCamera(this.pointer, this.camera);
      if (this.entryBondInteractive && this.lattice.getEntryBondMesh().visible) {
        const bondHits = this.raycaster.intersectObject(this.lattice.getEntryBondMesh(), false);
        if (bondHits.length > 0) {
          this.lattice.pulseEntryBond();
          this.onUserInteract?.('entry-bond');
          return;
        }
      }
      if (this.zoomScale >= 1.35) return;
      const hits = this.raycaster.intersectObject(this.probePlane, false);
      if (hits.length > 0) {
        this.isDraggingProbe = true;
        this.controls.enabled = false;
        dom.style.cursor = 'ew-resize';
        this.onUserInteract?.('probe');
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (this.pointerDownPos && !this.isDraggingProbe && !this.orbitNotifiedThisDrag) {
        if (Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y) > 7) {
          this.orbitNotifiedThisDrag = true;
          this.onUserInteract?.('orbit');
        }
      }
      if (!this.isDraggingProbe) {
        if (this.zoomScale < 1.35) {
          updatePointer(e);
          this.raycaster.setFromCamera(this.pointer, this.camera);
          const hits = this.raycaster.intersectObject(this.probePlane, false);
          dom.style.cursor = hits.length > 0 ? 'ew-resize' : 'grab';
        }
        return;
      }
      updatePointer(e);
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hitPt = new THREE.Vector3();
      if (this.raycaster.ray.intersectPlane(this.dragPlane, hitPt)) {
        const u = Math.max(-0.96, Math.min(0.96, hitPt.x / this.wafer.halfX));
        this.probeU = u;
        this.onProbeChange(u);
      }
    });

    window.addEventListener('pointerup', () => {
      this.pointerDownPos = null;
      this.orbitNotifiedThisDrag = false;
      if (this.isDraggingProbe) {
        this.isDraggingProbe = false;
        this.controls.enabled = true;
        dom.style.cursor = 'grab';
      }
    });

    // Touch pinch-to-zoom parity with mouse wheel scale switching
    dom.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length === 2) {
          const dx = e.touches[0].clientX - e.touches[1].clientX;
          const dy = e.touches[0].clientY - e.touches[1].clientY;
          this.touchPinchStartDist = Math.hypot(dx, dy);
        }
      },
      { passive: true }
    );
    dom.addEventListener(
      'touchmove',
      (e) => {
        if (e.touches.length === 2 && this.touchPinchStartDist && this.wheelDiveCooldown <= 0) {
          const dx = e.touches[0].clientX - e.touches[1].clientX;
          const dy = e.touches[0].clientY - e.touches[1].clientY;
          const ratio = Math.hypot(dx, dy) / Math.max(12, this.touchPinchStartDist);
          if (ratio > 1.35) {
            this.touchPinchStartDist = Math.hypot(dx, dy);
            this.wheelDiveCooldown = 0.65;
            this.onUserInteract?.('zoom');
            if (this.zoomScale < 0.32 && this.onScaleRequest) this.onScaleRequest(0.55);
            else if (this.zoomScale < 1.35) this.onEndoscopeRequest();
          } else if (ratio < 0.72) {
            this.touchPinchStartDist = Math.hypot(dx, dy);
            this.wheelDiveCooldown = 0.65;
            this.onUserInteract?.('zoom');
            if (this.zoomScale >= 1.35) this.onEndoscopeRequest();
            else if (this.onScaleRequest) this.onScaleRequest(0.20);
          }
        }
      },
      { passive: true }
    );
    dom.addEventListener('touchend', () => {
      this.touchPinchStartDist = null;
    });

    dom.addEventListener('dblclick', () => {
      this.onEndoscopeRequest();
    });

    // Seamless 3-scale scroll boundary: Micro Lattice (1.72) <-> Macro (0.55) <-> Abstract Law Layer (0.22)
    dom.addEventListener(
      'wheel',
      (e) => {
        this.onUserInteract?.('zoom');
        if (this.wheelDiveCooldown > 0) return;
        const dist = this.camera.position.distanceTo(this.controls.target);
        if (this.zoomScale < 1.35 && this.zoomScale >= 0.32 && e.deltaY < 0 && dist < 4.8) {
          this.wheelDiveCooldown = 0.65;
          this.onEndoscopeRequest();
        } else if (this.zoomScale >= 1.35 && e.deltaY > 0 && dist > 5.0) {
          this.wheelDiveCooldown = 0.65;
          this.onEndoscopeRequest();
        } else if (this.zoomScale >= 0.32 && this.zoomScale < 1.35 && e.deltaY > 0 && dist > 12.2 && this.onScaleRequest) {
          this.wheelDiveCooldown = 0.65;
          this.onScaleRequest(0.20);
        } else if (this.zoomScale < 0.32 && e.deltaY < 0 && dist < 14.2 && this.onScaleRequest) {
          this.wheelDiveCooldown = 0.65;
          this.onScaleRequest(0.55);
        }
      },
      { passive: true }
    );
  }

  private handleResize(): void {
    const w = Math.max(320, this.container.clientWidth);
    const h = Math.max(240, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  getDimensions(): { halfX: number; halfY: number; halfZ: number; width: number; height: number } {
    return {
      halfX: this.wafer.halfX,
      halfY: this.wafer.halfY,
      halfZ: this.wafer.halfZ,
      width: this.container.clientWidth,
      height: this.container.clientHeight,
    };
  }

  getConcCurveWorldPos(u: number): [number, number, number] {
    return this.emergingMath.getConcCurveWorldPos(this.latestSnapshot, u);
  }

  getCrossingStats(): {
    rightCount: number;
    leftCount: number;
    netCount: number;
    avgNetRatePerSec: number;
    windowSeconds: number;
    elapsedSeconds: number;
    binCounts12: number[];
    walkerCount: number;
  } {
    return this.carriers.getCrossingStats();
  }

  getPoissonCalloutWorldAnchors() {
    return this.emergingMath.getPoissonCalloutWorldAnchors();
  }

  getLatticeBandAnchors() {
    return this.emergingMath.getLatticeBandAnchors();
  }

  getDopingBandAnchors() {
    return this.emergingMath.getDopingBandAnchors();
  }

  getJunctionStackMeta(snap: PhysicsSnapshot) {
    return this.emergingMath.getJunctionStackMeta(snap);
  }

  getBandProjectionFrame() {
    return this.emergingMath.getBandProjectionFrame();
  }

  /**
   * Projects the 8 corners of the 3D wafer + active band stack into viewport screen coordinates
   * so FloatingTraceGhost docks cleanly in whitespace without overlapping the crystal or timeline.
   */
  getWaferScreenBounds(): { left: number; right: number; top: number; bottom: number; width: number; height: number } {
    const meta = this.emergingMath.getJunctionStackMeta(this.latestSnapshot);
    const hx = this.wafer.halfX + this.latestSnapshot.contact.gapNorm * 0.65;
    const minY = -this.wafer.halfY;
    const maxY = meta.isStacked ? meta.eTopY : this.wafer.halfY + 1.15;
    const hz = this.wafer.halfZ;
    let left = Infinity;
    let right = -Infinity;
    let top = Infinity;
    let bottom = -Infinity;
    const xs = [-hx, hx];
    const ys = [minY, maxY];
    const zs = [-hz, hz];
    for (const x of xs) {
      for (const y of ys) {
        for (const z of zs) {
          const p = this.projectToScreen([x, y, z]);
          if (p.visible) {
            left = Math.min(left, p.x);
            right = Math.max(right, p.x);
            top = Math.min(top, p.y);
            bottom = Math.max(bottom, p.y);
          }
        }
      }
    }
    if (!Number.isFinite(left)) {
      const vw = this.container.clientWidth;
      const vh = this.container.clientHeight;
      return { left: vw * 0.2, right: vw * 0.8, top: vh * 0.2, bottom: vh * 0.8, width: vw * 0.6, height: vh * 0.6 };
    }
    return { left, right, top, bottom, width: right - left, height: bottom - top };
  }

  setCameraPose(pos: [number, number, number], target: [number, number, number], immediate = false): void {
    this.desiredCamPos.set(pos[0], pos[1], pos[2]);
    this.desiredCamTarget.set(target[0], target[1], target[2]);
    if (immediate) {
      this.camera.position.copy(this.desiredCamPos);
      this.controls.target.copy(this.desiredCamTarget);
      this.cameraTransitionTimer = 0;
      this.controls.update();
    } else {
      this.cameraTransitionTimer = 0.85;
    }
  }

  getCameraPose(): { pos: [number, number, number]; target: [number, number, number] } {
    return {
      pos: [this.camera.position.x, this.camera.position.y, this.camera.position.z],
      target: [this.controls.target.x, this.controls.target.y, this.controls.target.z],
    };
  }

  setEntryBondHighlight(enabled: boolean): void {
    this.entryBondInteractive = enabled;
    this.lattice.setEntryBondHighlight(enabled);
  }

  pulseEntryBond(): void {
    this.lattice.pulseEntryBond();
  }

  getEntryBondWorldMid(): [number, number, number] {
    return this.lattice.getEntryBondWorldMid();
  }

  setDirectorWalkLocked(locked: boolean): void {
    this.carriers.setDirectorWalkLocked(locked);
  }

  getRandomWalkEngine() {
    return this.carriers.getRandomWalkEngine();
  }

  syncWalkDeterministic(dt: number, snap: PhysicsSnapshot, forceReset = false): void {
    this.carriers.syncWalkConfigAndStep(dt, snap, forceReset);
  }

  refreshWalkStats(): void {
    this.carriers.refreshWalkStats();
  }

  /**
   * Projects a 3D world point onto 2D viewport pixel coordinates using the active camera.
   */
  projectToScreen(worldPos: [number, number, number]): { x: number; y: number; visible: boolean } {
    this.camera.updateMatrixWorld();
    const v = new THREE.Vector3(worldPos[0], worldPos[1], worldPos[2]);
    v.project(this.camera);
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    return {
      x: (v.x * 0.5 + 0.5) * w,
      y: (-v.y * 0.5 + 0.5) * h,
      visible: v.z > -1 && v.z < 1,
    };
  }

  syncState(
    snapshot: PhysicsSnapshot,
    zoomScale: number,
    zCut: number,
    probeU: number,
    emergenceT: number,
    highlightedTarget: string | null,
    lampOn = false
  ): void {
    const prevZoom = this.zoomScale;
    const stageChanged = this.lastStage !== snapshot.stage;
    this.lastStage = snapshot.stage;
    this.latestSnapshot = snapshot;
    this.zoomScale = zoomScale;
    this.zCut = zCut;
    this.probeU = probeU;
    this.emergenceT = emergenceT;
    this.highlightedTarget = highlightedTarget;

    if (lampOn !== this.lampOn) {
      this.lampOn = lampOn;
      const theme = getThemeTokens(lampOn);
      const roleHex = getRoleHex(lampOn);
      this.scene.background = new THREE.Color(theme.bgHex);
      (this.probeFrame.material as THREE.LineBasicMaterial).color.setHex(roleHex.electron);
      (this.probeMicroCube.material as THREE.LineBasicMaterial).color.setHex(roleHex.electron);
      (this.probePlane.material as THREE.MeshBasicMaterial).color.setHex(theme.structHex);
      this.scene.remove(this.grid);
      this.grid.geometry.dispose();
      const nextGrid = new THREE.GridHelper(14, 28, theme.gridCenterHex, theme.gridLineHex);
      nextGrid.position.y = -1.65;
      this.grid = nextGrid;
      this.scene.add(this.grid);
    }

    const crossedIntoLattice = prevZoom < 1.35 && zoomScale >= 1.35;
    const crossedIntoLaw = prevZoom >= 0.32 && zoomScale < 0.32;
    const crossedIntoMacro =
      (prevZoom >= 0.72 && zoomScale < 0.72 && zoomScale >= 0.32) ||
      (prevZoom < 0.32 && zoomScale >= 0.32 && zoomScale < 0.72) ||
      (stageChanged && zoomScale >= 0.32 && zoomScale < 0.72);
    const crossedIntoMeso =
      ((prevZoom < 0.72 && zoomScale >= 0.72) || (prevZoom >= 1.35 && zoomScale >= 0.72)) &&
      zoomScale < 1.35;

    if (crossedIntoLattice) {
      this.desiredCamTarget.set(0, 0, 0);
      this.desiredCamPos.set(2.1, 1.55, 3.25);
      this.cameraTransitionTimer = 0.75;
    } else if (crossedIntoLaw) {
      this.desiredCamTarget.set(0, 1.4, 0);
      this.desiredCamPos.set(0, 2.3, 16.5);
      this.cameraTransitionTimer = 0.82;
    } else if (crossedIntoMacro) {
      const isStacked =
        snapshot.stage === 'pn' ||
        snapshot.stage === 'solar' ||
        snapshot.stage === 'bjt' ||
        snapshot.stage === 'ms' ||
        snapshot.stage === 'mos';
      if (isStacked) {
        this.desiredCamTarget.set(0, 0.96, 0);
        this.desiredCamPos.set(0.26, 2.15, 11.4);
      } else {
        this.desiredCamTarget.set(0, 0.34, 0);
        this.desiredCamPos.set(0.35, 2.25, snapshot.stage === 'lattice' ? 9.2 : 9.0);
      }
      this.cameraTransitionTimer = 0.75;
    } else if (crossedIntoMeso) {
      const px = this.probeU * this.wafer.halfX * 0.6;
      this.desiredCamTarget.set(px, 0.2, 0);
      this.desiredCamPos.set(px + 0.35, 1.35, 5.2);
      this.cameraTransitionTimer = 0.75;
    }
  }

  private startLoop(): void {
    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;
      this.elapsed += dt;

      if (this.cameraTransitionTimer > 0) {
        this.cameraTransitionTimer = Math.max(0, this.cameraTransitionTimer - dt);
        const k = Math.min(1, dt * 6.0);
        this.camera.position.lerp(this.desiredCamPos, k);
        this.controls.target.lerp(this.desiredCamTarget, k);
      }

      if (this.wheelDiveCooldown > 0) this.wheelDiveCooldown = Math.max(0, this.wheelDiveCooldown - dt);
      this.renderZoom += (this.zoomScale - this.renderZoom) * Math.min(1, dt * 6.5);
      const rawBlend = Math.max(0, Math.min(1, (this.renderZoom - 1.15) / 0.33));
      const latticeBlend = rawBlend * rawBlend * (3 - 2 * rawBlend);
      const showMacro = latticeBlend < 0.98;
      const showLattice = latticeBlend > 0.02;
      const macroBodyFade = 0.18 + 0.82 * smoothstep(0.24, 0.46, this.renderZoom);

      const gapShift = this.latestSnapshot.contact.gapNorm * 0.65;
      const colGapShift =
        this.latestSnapshot.stage === 'bjt' ? (this.latestSnapshot.contact.collectorGapNorm ?? 0) * 0.85 : 0;
      const probeX =
        this.probeU * this.wafer.halfX +
        (this.probeU < 0 ? -gapShift : gapShift) +
        (this.probeU > 0.22 ? colGapShift : 0);
      this.probeGroup.visible = showMacro && macroBodyFade >= 0.04;
      this.probeGroup.position.x = probeX;
      (this.probePlane.material as THREE.MeshBasicMaterial).opacity = 0.08 * macroBodyFade;
      (this.probeFrame.material as THREE.LineBasicMaterial).opacity = 0.72 * macroBodyFade;
      (this.probeMicroCube.material as THREE.LineBasicMaterial).opacity =
        (0.4 + 0.5 * Math.min(1, Math.max(0, (this.renderZoom - 0.8) / 0.5))) * macroBodyFade;

      this.wafer.update(dt, this.latestSnapshot, this.zCut, this.highlightedTarget, showMacro, macroBodyFade);
      this.carriers.group.visible = showMacro && macroBodyFade >= 0.04;
      if (this.carriers.group.visible) {
        this.carriers.update(
          dt,
          this.latestSnapshot,
          this.zCut,
          this.highlightedTarget,
          this.renderZoom,
          this.emergenceT,
          macroBodyFade
        );
      }
      this.emergingMath.update(
        this.latestSnapshot,
        this.emergenceT,
        this.renderZoom,
        this.highlightedTarget,
        this.lampOn,
        this.carriers.getLiveBinCounts12()
      );

      this.lattice.group.visible = showLattice;
      if (showLattice) {
        this.lattice.group.position.set(probeX * (1 - latticeBlend), 0, 0);
        this.lattice.group.scale.setScalar(0.22 + 0.78 * latticeBlend);
        this.lattice.update(dt, this.elapsed, this.latestSnapshot, this.highlightedTarget, this.lampOn);
      }

      this.controls.update();
      this.renderer.render(this.scene, this.camera);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.renderer.dispose();
  }
}
