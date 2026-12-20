import * as THREE from 'three';
import { computeDopingParticleSample, mapPhysicalDriftToDisplayU } from '../physics/silicon';
import { RandomWalkEngine, type CrossingStats } from '../physics/randomWalkEngine';
import type { PhysicsSnapshot } from '../physics/snapshot';
import { getRoleHex, getThemeTokens } from '../theme/palette';

interface MobileParticle {
  u: number; // -1..1 along device X
  prevU: number;
  y: number; // -1..1 along device Y
  z: number; // -1..1 along device Z
  vx: number;
  vy: number;
  vz: number;
  flash: number;
}

const MAX_ELECTRONS = 240;
const MAX_HOLES = 200;
const MAX_IONS = 96;
const MAX_FIELD_ARROWS = 21;
const TRACER_COUNT = 10;
const TRACER_HISTORY = 5; // 5 points => 4 straight collision segments per tracer electron

function sampleDensityRatio(arr: number[], u: number): number {
  const idx = Math.max(0, Math.min(arr.length - 1, Math.round(((u + 1) * 0.5) * (arr.length - 1))));
  // Log-scaled particle density mapping (honest qualitative scaling across 15 orders of magnitude)
  const val = Math.max(1e6, arr[idx]);
  return Math.max(0.03, Math.min(1, (Math.log10(val) - 8) / 11));
}

function interpField(arr: number[], u: number): number {
  const f = ((u + 1) * 0.5) * (arr.length - 1);
  const i0 = Math.max(0, Math.min(arr.length - 2, Math.floor(f)));
  const frac = f - i0;
  return arr[i0] * (1 - frac) + arr[i0 + 1] * frac;
}

/**
 * Mesoscopic particle & space-charge ion system rendered via GPU InstancedMeshes.
 * Physically follows concentration gradients, local electric fields, thermal speeds,
 * scattering redirection flashes, and generation-recombination pulses.
 */
export class CarrierFieldSystem {
  readonly group = new THREE.Group();

  private electronsMesh: THREE.InstancedMesh;
  private holesMesh: THREE.InstancedMesh;
  private donorsMesh: THREE.InstancedMesh;
  private acceptorsMesh: THREE.InstancedMesh;
  private neutralImpuritiesMesh: THREE.InstancedMesh;
  private scatterFlashMesh: THREE.InstancedMesh;
  private tracerTrails: THREE.LineSegments;
  private tracerHistories: THREE.Vector3[][] = [];
  private fieldArrowGroup = new THREE.Group();

  private electrons: MobileParticle[] = [];
  private holes: MobileParticle[] = [];
  private donorSites: { u: number; y: number; z: number }[] = [];
  private acceptorSites: { u: number; y: number; z: number }[] = [];
  private dummy = new THREE.Object3D();
  private randomWalk = new RandomWalkEngine(960, 20260401, 2.0e-7);
  private lastWalkStats: CrossingStats = this.randomWalk.getStats();
  private directorWalkLocked = false;

  // Half-dimensions matching WaferMorphMesh
  readonly halfX = 3.2;
  readonly halfY = 0.95;
  readonly halfZ = 1.05;

  constructor() {
    // Warm Amber Electrons (solid glowing spheres)
    this.electronsMesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.045, 12, 10),
      new THREE.MeshStandardMaterial({
        color: 0xf4b860,
        emissive: 0xb86d14,
        emissiveIntensity: 0.9,
        roughness: 0.25,
      }),
      MAX_ELECTRONS
    );

    // Terracotta Coral Holes (hollow torus bubbles)
    this.holesMesh = new THREE.InstancedMesh(
      new THREE.TorusGeometry(0.048, 0.016, 10, 18),
      new THREE.MeshStandardMaterial({
        color: 0xe06d53,
        emissive: 0x822a17,
        emissiveIntensity: 0.85,
        roughness: 0.3,
      }),
      MAX_HOLES
    );

    // Fixed ionized donors P+ (Celadon green solid faceted octahedra)
    this.donorsMesh = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.068, 0),
      new THREE.MeshStandardMaterial({
        color: 0x689886,
        emissive: 0x689886,
        emissiveIntensity: 0.68,
        roughness: 0.3,
        metalness: 0.12,
      }),
      MAX_IONS
    );

    // Fixed ionized acceptors B- (Muted dusty plum solid cubes — clearly distinct from P+ octahedra)
    this.acceptorsMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.088, 0.088, 0.088),
      new THREE.MeshStandardMaterial({
        color: 0x88769e,
        emissive: 0x88769e,
        emissiveIntensity: 0.68,
        roughness: 0.3,
        metalness: 0.12,
      }),
      MAX_IONS
    );

    // Fixed un-ionized neutral impurities P^0 / B^0 (Muted mineral slate dodecahedra)
    this.neutralImpuritiesMesh = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(0.066, 0),
      new THREE.MeshStandardMaterial({
        color: 0x8a857b,
        emissive: 0x706b63,
        emissiveIntensity: 0.28,
        roughness: 0.52,
        metalness: 0.08,
      }),
      MAX_IONS * 2
    );

    // Deterministic non-overlapping stationary sites for donors and acceptors inside wafer
    const halton = (idx: number, base: number): number => {
      let f = 1;
      let r = 0;
      let i = idx;
      while (i > 0) {
        f /= base;
        r += f * (i % base);
        i = Math.floor(i / base);
      }
      return r;
    };
    for (let i = 0; i < MAX_IONS; i++) {
      this.donorSites.push({
        u: -0.88 + halton(i + 1, 2) * 1.76,
        y: -0.72 + halton(i + 1, 3) * 1.44,
        z: -0.72 + halton(i + 1, 5) * 1.44,
      });
      this.acceptorSites.push({
        u: -0.88 + halton(i + 113, 2) * 1.76,
        y: -0.72 + halton(i + 113, 3) * 1.44,
        z: -0.72 + halton(i + 113, 5) * 1.44,
      });
    }

    // Scattering / Crossing / Recombination pulse rings (colored per instance)
    this.scatterFlashMesh = new THREE.InstancedMesh(
      new THREE.RingGeometry(0.05, 0.088, 14),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.78,
      }),
      36
    );

    // 10 Tracer electrons' zig-zag mean-free-path collision trails (l ~ v_th * tau_m)
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(TRACER_COUNT * (TRACER_HISTORY - 1) * 2 * 3), 3)
    );
    this.tracerTrails = new THREE.LineSegments(
      trailGeo,
      new THREE.LineBasicMaterial({
        color: 0xf4b860,
        transparent: true,
        opacity: 0.38,
      })
    );
    for (let t = 0; t < TRACER_COUNT; t++) {
      const pts: THREE.Vector3[] = [];
      for (let h = 0; h < TRACER_HISTORY; h++) pts.push(new THREE.Vector3(0, 0, 0));
      this.tracerHistories.push(pts);
    }

    // Dynamic 3D E-field arrow array
    for (let i = 0; i < MAX_FIELD_ARROWS; i++) {
      const arr = new THREE.ArrowHelper(
        new THREE.Vector3(1, 0, 0),
        new THREE.Vector3(0, 0, 0),
        0.4,
        0xc7d3bf,
        0.12,
        0.07
      );
      this.fieldArrowGroup.add(arr);
    }

    for (let i = 0; i < MAX_ELECTRONS; i++) {
      this.electrons.push(this.randomParticle());
    }
    for (let i = 0; i < MAX_HOLES; i++) {
      this.holes.push(this.randomParticle());
    }

    for (const mesh of [
      this.electronsMesh,
      this.holesMesh,
      this.donorsMesh,
      this.acceptorsMesh,
      this.neutralImpuritiesMesh,
      this.scatterFlashMesh,
    ]) {
      mesh.frustumCulled = false;
    }

    this.group.add(
      this.electronsMesh,
      this.holesMesh,
      this.donorsMesh,
      this.acceptorsMesh,
      this.neutralImpuritiesMesh,
      this.scatterFlashMesh,
      this.tracerTrails,
      this.fieldArrowGroup
    );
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
    const s = this.lastWalkStats;
    return {
      rightCount: s.windowRight,
      leftCount: s.windowLeft,
      netCount: s.windowNet,
      avgNetRatePerSec: s.avgNetRatePerSec,
      windowSeconds: s.windowSeconds,
      elapsedSeconds: s.elapsedSeconds,
      binCounts12: s.binCounts12,
      walkerCount: s.walkerCount,
    };
  }

  getLiveBinCounts12(): number[] | null {
    return this.lastWalkStats.binCounts12;
  }

  setDirectorWalkLocked(locked: boolean): void {
    this.directorWalkLocked = locked;
  }

  getRandomWalkEngine(): RandomWalkEngine {
    return this.randomWalk;
  }

  refreshWalkStats(): void {
    this.lastWalkStats = this.randomWalk.getStats();
  }

  syncWalkConfigAndStep(dt: number, snap: PhysicsSnapshot, forceReset = false): void {
    const nArr = snap.spatial.n_cm3;
    const EArr = snap.spatial.Efield_Vcm;
    const nLeft = nArr[0] ?? snap.eq.n0;
    const nRight = nArr[nArr.length - 1] ?? snap.eq.n0;
    const nMax = Math.max(1e6, ...nArr);
    const isUniformZeroField =
      Math.abs(snap.probe.dnDx) < 1e6 && Math.abs(snap.probe.Efield_Vcm) < 1e-6;
    const boundaryMode =
      snap.transport.selfConsistentEquilibrium || isUniformZeroField ? 'reflecting' : 'reservoir';
    const vnCenter = snap.spatial.vn_cms
      ? interpField(snap.spatial.vn_cms, 0)
      : -snap.transport.muN * interpField(EArr, 0);
    this.randomWalk.updateConfig(
      {
        D_cm2s: snap.transport.Dn,
        vn_cms: vnCenter,
        nLeft,
        nRight,
        profileFn: (uVal: number) => interpField(nArr, uVal) / nMax,
        boundaryMode,
        probeU: snap.probe.u,
        domainLengthCm: 40e-4,
      },
      forceReset
    );
    if (dt > 0) this.randomWalk.step(dt);
    this.lastWalkStats = this.randomWalk.getStats();
  }

  private randomParticle(): MobileParticle {
    const u = Math.random() * 2 - 1;
    return {
      u,
      prevU: u,
      y: Math.random() * 1.7 - 0.85,
      z: Math.random() * 1.7 - 0.85,
      vx: (Math.random() - 0.5) * 0.8,
      vy: (Math.random() - 0.5) * 0.5,
      vz: (Math.random() - 0.5) * 0.5,
      flash: 0,
    };
  }

  update(
    dt: number,
    snap: PhysicsSnapshot,
    zCut: number,
    highlightedTarget: string | null,
    zoomScale: number,
    emergenceT = 1.0,
    macroBodyFade = 1.0
  ): void {
    const T = snap.eq.T;
    const thermalAmp = 0.25 * Math.sqrt(T / 300);
    const scatterRate = 1.8 * (T / 300) + 0.5 * Math.max(0, Math.log10(Math.max(1e14, snap.eq.Nd + snap.eq.Na)) - 14);
    const zMaxAllowed = 1.0 - zCut * 1.75; // hide particles clipped in front of cut plane

    const stage = snap.stage;
    const nArr = snap.spatial.n_cm3;
    const pArr = snap.spatial.p_cm3;
    const EArr = snap.spatial.Efield_Vcm;
    const rhoArr = snap.spatial.rho_Ccm3;
    const gapShift = snap.contact.gapNorm * 0.65;
    const colGapShift = stage === 'bjt' ? (snap.contact.collectorGapNorm ?? 0) * 0.85 : 0;
    const shiftX = (uVal: number) =>
      uVal * this.halfX + (uVal < 0 ? -gapShift : gapShift) + (uVal > 0.22 ? colGapShift : 0);

    // Stage IV: Genuine 1D random-walk + drift ensemble with real plane-crossing events & 12-bin counts (NO +3 hack!)
    const pu = snap.probe.u;
    const isTransport = stage === 'transport';
    if (isTransport && !this.directorWalkLocked) {
      this.syncWalkConfigAndStep(dt, snap, false);
    }

    // Update theme-responsive emissives & tracer trail visibility for both dark and light paper
    const theme = getThemeTokens(snap.photo.lampOn);
    const roleHex = getRoleHex(snap.photo.lampOn);
    (this.electronsMesh.material as THREE.MeshStandardMaterial).color.setHex(roleHex.electron);
    (this.electronsMesh.material as THREE.MeshStandardMaterial).emissive.setHex(roleHex.electron);
    (this.electronsMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.55 * theme.emissiveScale;
    (this.holesMesh.material as THREE.MeshStandardMaterial).color.setHex(roleHex.hole);
    (this.holesMesh.material as THREE.MeshStandardMaterial).emissive.setHex(roleHex.hole);
    (this.holesMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.5 * theme.emissiveScale;
    (this.donorsMesh.material as THREE.MeshStandardMaterial).color.setHex(roleHex.donor);
    (this.donorsMesh.material as THREE.MeshStandardMaterial).emissive.setHex(roleHex.donor);
    (this.donorsMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.68 * theme.emissiveScale;
    (this.acceptorsMesh.material as THREE.MeshStandardMaterial).color.setHex(roleHex.acceptor);
    (this.acceptorsMesh.material as THREE.MeshStandardMaterial).emissive.setHex(roleHex.acceptor);
    (this.acceptorsMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.68 * theme.emissiveScale;
    (this.neutralImpuritiesMesh.material as THREE.MeshStandardMaterial).color.setHex(roleHex.lattice);
    (this.neutralImpuritiesMesh.material as THREE.MeshStandardMaterial).emissive.setHex(roleHex.lattice);
    (this.neutralImpuritiesMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.28 * theme.emissiveScale;
    (this.tracerTrails.material as THREE.LineBasicMaterial).color.setHex(roleHex.electron);
    (this.scatterFlashMesh.material as THREE.MeshBasicMaterial).opacity = 0.65 * macroBodyFade;

    const dopingSample =
      stage === 'doping' ? computeDopingParticleSample(snap.eq, snap.probe.n_cm3, snap.probe.p_cm3) : null;

    // Determine visible electron/hole budgets
    const eScale = highlightedTarget === 'electrons' ? 1.4 : 1.0;
    const hScale = highlightedTarget === 'holes' ? 1.4 : 1.0;
    const colScat = new THREE.Color(theme.structHex);
    const colCross = new THREE.Color(roleHex.donor);
    const colRecomb = new THREE.Color(roleHex.hole);
    const fadeSize = 0.35 + 0.65 * macroBodyFade;

    // Update Electrons
    let flashCursor = 0;
    for (let i = 0; i < MAX_ELECTRONS; i++) {
      const p = this.electrons[i];
      p.prevU = p.u;

      const localDens = sampleDensityRatio(nArr, p.u);
      const isMosSurface =
        (stage === 'mos' && snap.mos?.regime === 'strong-inversion' && p.u > -0.25 && p.u < -0.02) ||
        (stage === 'mosfet' && (snap.mosfet?.Vgs ?? 0) > (snap.mosfet?.Vt ?? 1) && Math.abs(p.u) <= 0.72);

      if (isTransport) {
        // Drive visible electrons directly from the SAME random-walk ensemble counted by the 12 histogram bars!
        p.u = this.randomWalk.u[i];
        p.y = (this.randomWalk.y[i] / 0.85) * 0.78;
        p.z = (this.randomWalk.z[i] / 0.85) * 0.72;
        if ((p.prevU < pu && p.u >= pu) || (p.prevU >= pu && p.u < pu)) {
          p.flash = 0.9;
        } else {
          p.flash = Math.max(0, p.flash - dt * 2.8);
        }
      } else {
        // Rejection / respawn bias toward higher-density regions
        if (Math.random() > localDens * 1.05 && Math.random() < 0.08) {
          const candU = Math.random() * 2 - 1;
          if (sampleDensityRatio(nArr, candU) >= localDens) {
            p.u = candU;
            p.prevU = candU;
            if (stage === 'mosfet' && (snap.mosfet?.Vgs ?? 0) > (snap.mosfet?.Vt ?? 1)) {
              p.y = 0.65 + Math.random() * 0.25;
            }
          }
        }

        // Exclude electrons from SiO2 oxide in MOS
        if (stage === 'mos' && p.u >= -0.58 && p.u <= -0.25) {
          p.u = p.u < -0.415 ? -0.7 : -0.15;
          p.prevU = p.u;
        }

        const vnArr = snap.spatial.vn_cms;
        const E_local = interpField(EArr, p.u);
        const driftU = vnArr
          ? mapPhysicalDriftToDisplayU(interpField(vnArr, p.u))
          : -Math.max(-1.6, Math.min(1.6, E_local / 3200));
        const fetPinchedFlow =
          (stage === 'jfet' || stage === 'mesfet') && snap.fet
            ? snap.fet.operatingState === 'cutoff'
              ? 0
              : snap.fet.pinchedOff && p.u > 0.45
                ? 0.95 * Math.min(2.5, Math.max(0.5, snap.fet.Vds))
                : 0.22 * Math.min(2.5, Math.max(0, snap.fet.Vds))
            : 0;
        const mosfetFlow =
          stage === 'mosfet' && snap.mosfet && snap.mosfet.Vgs > snap.mosfet.Vt
            ? snap.mosfet.regime === 'saturation' && p.u > 0.45
              ? 0.95 * Math.min(2.5, Math.max(0.5, snap.mosfet.Vds))
              : 0.22 * Math.min(2.5, Math.max(0, snap.mosfet.Vds))
            : fetPinchedFlow;

        const scattered = Math.random() < scatterRate * dt * 0.6;
        if (scattered) {
          p.vx = (Math.random() - 0.5) * 2.0 * thermalAmp;
          p.vy = (Math.random() - 0.5) * 1.6 * thermalAmp;
          p.vz = (Math.random() - 0.5) * 1.6 * thermalAmp;
          if (highlightedTarget === 'scattering' || Math.random() < 0.22) {
            p.flash = 0.85;
          }
          if (i < TRACER_COUNT) {
            const hist = this.tracerHistories[i];
            const curWorld = new THREE.Vector3(shiftX(p.u), p.y * this.halfY, p.z * this.halfZ);
            for (let h = TRACER_HISTORY - 1; h > 1; h--) {
              hist[h].copy(hist[h - 1]);
            }
            hist[1].copy(curWorld);
          }
        }
        p.flash = Math.max(0, p.flash - dt * 2.8);

        p.u += (p.vx + driftU + mosfetFlow) * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;

        if (isMosSurface && stage === 'mosfet') {
          p.y = Math.max(0.55, Math.min(0.88, p.y));
        }
        if (p.u > 1) {
          p.u = gapShift > 0.05 ? 0.05 : -1;
          p.prevU = p.u;
        }
        if (p.u < -1) {
          p.u = gapShift > 0.05 ? -0.05 : 1;
          p.prevU = p.u;
        }
        if (gapShift > 0.05 && Math.abs(p.u) < 0.04) {
          p.u = p.u < 0 ? -0.08 : 0.08;
          p.prevU = p.u;
          p.vx *= -1;
        }
        if (colGapShift > 0.05 && p.u > 0.16 && p.u < 0.28) {
          p.u = p.u < 0.22 ? 0.14 : 0.30;
          p.prevU = p.u;
          p.vx *= -1;
        }
        if (p.y > 0.88 || p.y < -0.88) p.vy *= -1;
        if (p.z > 0.88 || p.z < -0.88) p.vz *= -1;
        p.y = Math.max(-0.88, Math.min(0.88, p.y));
        p.z = Math.max(-0.88, Math.min(0.88, p.z));
      }

      // Keep tracer head tracking current position cleanly
      if (i < TRACER_COUNT) {
        const hist = this.tracerHistories[i];
        const head = new THREE.Vector3(shiftX(p.u), p.y * this.halfY, p.z * this.halfZ);
        if (head.distanceTo(hist[1]) > 1.8) {
          hist.forEach((pt) => pt.copy(head));
        } else {
          hist[0].copy(head);
        }
      }

      const crossedProbe =
        Math.abs(p.u - p.prevU) < 0.25 &&
        ((p.prevU < pu && p.u >= pu) || (p.prevU > pu && p.u <= pu));
      const recombPulse = stage === 'recombination' && p.u > -0.7 && p.u < 0.2 && Math.random() < 0.015;

      const recombScale =
        stage === 'recombination'
          ? Math.max(0.15, Math.min(1.0, snap.recomb.deltaC_live / Math.max(1, snap.recomb.deltaC_refSteady)))
          : 1.0;
      const visibleCount = dopingSample
        ? Math.round(dopingSample.electrons * macroBodyFade)
        : isTransport
          ? Math.floor(MAX_ELECTRONS * macroBodyFade) // keep all 240 visible ensemble walkers active so visual matches histogram!
          : Math.floor(MAX_ELECTRONS * (0.25 + 0.75 * localDens) * recombScale * macroBodyFade);
      const hiddenByCut = p.z > zMaxAllowed;
      const exceedsBudget = dopingSample ? i >= visibleCount : i > visibleCount;
      if (exceedsBudget || hiddenByCut || (stage === 'mos' && p.u > -0.25 && snap.mos?.regime !== 'strong-inversion' && localDens < 0.15)) {
        this.dummy.scale.setScalar(0.0001);
        this.dummy.position.set(0, -50, 0);
      } else {
        this.dummy.position.set(shiftX(p.u), p.y * this.halfY, p.z * this.halfZ);
        this.dummy.quaternion.identity();
        const lodSize = zoomScale > 0.7 ? 1.18 : 0.92;
        this.dummy.scale.setScalar(lodSize * eScale * fadeSize);
      }
      this.dummy.updateMatrix();
      this.electronsMesh.setMatrixAt(i, this.dummy.matrix);

      if (!exceedsBudget && (p.flash > 0.15 || crossedProbe || recombPulse) && flashCursor < 36 && !hiddenByCut) {
        const fx = crossedProbe ? shiftX(pu) : shiftX(p.u);
        this.dummy.position.set(fx, p.y * this.halfY, p.z * this.halfZ);
        this.dummy.scale.setScalar(crossedProbe || recombPulse ? 1.75 : p.flash * 1.35);
        this.dummy.updateMatrix();
        this.scatterFlashMesh.setMatrixAt(flashCursor, this.dummy.matrix);
        this.scatterFlashMesh.setColorAt(flashCursor, recombPulse ? colRecomb : crossedProbe ? colCross : colScat);
        flashCursor++;
      }
    }
    this.electronsMesh.instanceMatrix.needsUpdate = true;

    // Update zig-zag tracer trails buffer
    const showTrails =
      stage === 'drift' ||
      stage === 'transport' ||
      stage === 'recombination' ||
      highlightedTarget === 'scattering' ||
      highlightedTarget === 'electrons' ||
      highlightedTarget === 'flux-arrow';
    this.tracerTrails.visible = showTrails;
    if (showTrails) {
      const trailAttr = this.tracerTrails.geometry.attributes.position as THREE.BufferAttribute;
      let vIdx = 0;
      for (let t = 0; t < TRACER_COUNT; t++) {
        const hist = this.tracerHistories[t];
        for (let s = 0; s < TRACER_HISTORY - 1; s++) {
          const a = hist[s];
          const b = hist[s + 1];
          trailAttr.setXYZ(vIdx++, a.x, a.y, a.z);
          trailAttr.setXYZ(vIdx++, b.x, b.y, b.z);
        }
      }
      trailAttr.needsUpdate = true;
      (this.tracerTrails.material as THREE.LineBasicMaterial).opacity =
        (highlightedTarget === 'scattering' || highlightedTarget === 'electrons' ? 0.62 : 0.30) * macroBodyFade;
    }

    for (let k = flashCursor; k < 36; k++) {
      this.dummy.scale.setScalar(0.0001);
      this.dummy.position.set(0, -50, 0);
      this.dummy.updateMatrix();
      this.scatterFlashMesh.setMatrixAt(k, this.dummy.matrix);
    }
    this.scatterFlashMesh.instanceMatrix.needsUpdate = true;
    if (this.scatterFlashMesh.instanceColor) this.scatterFlashMesh.instanceColor.needsUpdate = true;

    // Update Holes
    for (let i = 0; i < MAX_HOLES; i++) {
      const p = this.holes[i];
      const localDens = sampleDensityRatio(pArr, p.u);

      if (Math.random() > localDens * 1.05 && Math.random() < 0.08) {
        const candU = Math.random() * 2 - 1;
        if (sampleDensityRatio(pArr, candU) >= localDens) {
          p.u = candU;
        }
      }
      if (stage === 'mos' && p.u < -0.25) p.u = -0.1;
      if (stage === 'ms' && p.u < 0) p.u = 0.25;

      const vpArr = snap.spatial.vp_cms;
      const E_local = interpField(EArr, p.u);
      const driftU = vpArr
        ? mapPhysicalDriftToDisplayU(interpField(vpArr, p.u))
        : Math.max(-1.4, Math.min(1.4, E_local / 4200));

      if (Math.random() < scatterRate * dt * 0.5) {
        p.vx = (Math.random() - 0.5) * 1.5 * thermalAmp;
        p.vy = (Math.random() - 0.5) * 1.3 * thermalAmp;
        p.vz = (Math.random() - 0.5) * 1.3 * thermalAmp;
      }

      p.u += (p.vx + driftU) * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      if (p.u > 1) p.u = gapShift > 0.05 ? 0.05 : -1;
      if (p.u < -1) p.u = gapShift > 0.05 ? -0.05 : 1;
      if (gapShift > 0.05 && Math.abs(p.u) < 0.04) {
        p.u = p.u < 0 ? -0.08 : 0.08;
        p.vx *= -1;
      }
      if (p.y > 0.88 || p.y < -0.88) p.vy *= -1;
      if (p.z > 0.88 || p.z < -0.88) p.vz *= -1;
      p.y = Math.max(-0.88, Math.min(0.88, p.y));
      p.z = Math.max(-0.88, Math.min(0.88, p.z));

      const holeVisibleBudget = dopingSample
        ? Math.round(dopingSample.holes * macroBodyFade)
        : Math.floor(MAX_HOLES * localDens * macroBodyFade);
      const showInStage = dopingSample ? i < holeVisibleBudget : localDens > 0.08 && i <= holeVisibleBudget;
      if (!showInStage || p.z > zMaxAllowed) {
        this.dummy.scale.setScalar(0.0001);
        this.dummy.position.set(0, -50, 0);
      } else {
        this.dummy.position.set(shiftX(p.u), p.y * this.halfY, p.z * this.halfZ);
        this.dummy.rotation.set(p.u * 2, p.y * 2, 0);
        this.dummy.scale.setScalar((zoomScale > 0.7 ? 1.15 : 0.9) * hScale * fadeSize);
      }
      this.dummy.updateMatrix();
      this.holesMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.holesMesh.instanceMatrix.needsUpdate = true;

    // Update fixed ionized Donor (P+), Acceptor (B-), and un-ionized neutral impurities (P^0/B^0)
    let dIdx = 0;
    let aIdx = 0;
    let nImpIdx = 0;
    const ionScale = highlightedTarget === 'depletion-ions' ? 1.45 : 1.0;

    if (dopingSample) {
      // Strictly stationary 1:1 sampled sites for Module ②: never move or drift across the crystal
      const ndPlusVis = Math.min(MAX_IONS, dopingSample.ndPlus);
      const ndNeutVis = Math.min(MAX_IONS - ndPlusVis, dopingSample.ndNeutral);
      const naMinusVis = Math.min(MAX_IONS, dopingSample.naMinus);
      const naNeutVis = Math.min(MAX_IONS - naMinusVis, dopingSample.naNeutral);

      for (let i = 0; i < ndPlusVis; i++) {
        const s = this.donorSites[i];
        if (s.z > zMaxAllowed) continue;
        this.dummy.position.set(shiftX(s.u), s.y * this.halfY, s.z * this.halfZ);
        this.dummy.rotation.set(0.3, 0.5, 0);
        this.dummy.scale.setScalar(0.95 * ionScale * fadeSize);
        this.dummy.updateMatrix();
        this.donorsMesh.setMatrixAt(dIdx++, this.dummy.matrix);
      }
      for (let i = 0; i < ndNeutVis; i++) {
        const s = this.donorSites[ndPlusVis + i];
        if (s.z > zMaxAllowed) continue;
        this.dummy.position.set(shiftX(s.u), s.y * this.halfY, s.z * this.halfZ);
        this.dummy.rotation.set(0.15, 0.3, 0);
        this.dummy.scale.setScalar(0.92 * fadeSize);
        this.dummy.updateMatrix();
        if (nImpIdx < MAX_IONS * 2) this.neutralImpuritiesMesh.setMatrixAt(nImpIdx++, this.dummy.matrix);
      }
      for (let i = 0; i < naMinusVis; i++) {
        const s = this.acceptorSites[i];
        if (s.z > zMaxAllowed) continue;
        this.dummy.position.set(shiftX(s.u), s.y * this.halfY, s.z * this.halfZ);
        this.dummy.rotation.set(0.25, 0.45, 0);
        this.dummy.scale.setScalar(0.92 * ionScale * fadeSize);
        this.dummy.updateMatrix();
        this.acceptorsMesh.setMatrixAt(aIdx++, this.dummy.matrix);
      }
      for (let i = 0; i < naNeutVis; i++) {
        const s = this.acceptorSites[naMinusVis + i];
        if (s.z > zMaxAllowed) continue;
        this.dummy.position.set(shiftX(s.u), s.y * this.halfY, s.z * this.halfZ);
        this.dummy.rotation.set(0.15, 0.3, 0);
        this.dummy.scale.setScalar(0.92 * fadeSize);
        this.dummy.updateMatrix();
        if (nImpIdx < MAX_IONS * 2) this.neutralImpuritiesMesh.setMatrixAt(nImpIdx++, this.dummy.matrix);
      }
    } else {
      for (let ix = 0; ix < 16; ix++) {
        const u = -0.92 + (ix / 15) * 1.84;
        const rho = interpField(rhoArr, u);
        const showDonor =
          rho > 1e-6 ||
          (stage === 'transport' && snap.eq.Nd > 1e13) ||
          ((stage === 'jfet' || stage === 'mesfet') && Math.abs(u) < 0.65);
        const showAcceptor =
          rho < -1e-6 ||
          (stage === 'mos' && u > -0.25 && (snap.mos?.psiS ?? 0) > 0.05 && u < -0.25 + 0.55);

        for (let iy = -1; iy <= 1; iy += 2) {
          for (let iz = -1; iz <= 1; iz += 2) {
            const zVal = iz * 0.48;
            if (zVal > zMaxAllowed) continue;
            const posX = shiftX(u);
            const posY = iy * 0.42 * this.halfY;
            const posZ = zVal * this.halfZ;
            if (showDonor && dIdx < MAX_IONS) {
              this.dummy.position.set(posX, posY, posZ);
              this.dummy.rotation.set(0.3, 0.5, 0);
              this.dummy.scale.setScalar((rho > 1e-6 ? 1.25 : 0.72) * ionScale * fadeSize);
              this.dummy.updateMatrix();
              this.donorsMesh.setMatrixAt(dIdx++, this.dummy.matrix);
            }
            if (showAcceptor && aIdx < MAX_IONS) {
              this.dummy.position.set(posX, posY, posZ);
              this.dummy.rotation.set(0.3, 0.5, 0);
              this.dummy.scale.setScalar((rho < -1e-6 ? 1.25 : 0.72) * ionScale * fadeSize);
              this.dummy.updateMatrix();
              this.acceptorsMesh.setMatrixAt(aIdx++, this.dummy.matrix);
            }
          }
        }
      }
    }
    for (let k = dIdx; k < MAX_IONS; k++) {
      this.dummy.scale.setScalar(0.0001);
      this.dummy.position.set(0, -50, 0);
      this.dummy.updateMatrix();
      this.donorsMesh.setMatrixAt(k, this.dummy.matrix);
    }
    for (let k = aIdx; k < MAX_IONS; k++) {
      this.dummy.scale.setScalar(0.0001);
      this.dummy.position.set(0, -50, 0);
      this.dummy.updateMatrix();
      this.acceptorsMesh.setMatrixAt(k, this.dummy.matrix);
    }
    for (let k = nImpIdx; k < MAX_IONS * 2; k++) {
      this.dummy.scale.setScalar(0.0001);
      this.dummy.position.set(0, -50, 0);
      this.dummy.updateMatrix();
      this.neutralImpuritiesMesh.setMatrixAt(k, this.dummy.matrix);
    }
    this.donorsMesh.instanceMatrix.needsUpdate = true;
    this.acceptorsMesh.instanceMatrix.needsUpdate = true;
    this.neutralImpuritiesMesh.instanceMatrix.needsUpdate = true;

    // 3D Electric Field Vector Array (revealed progressively behind Poisson Sweep Curtain 1)
    const isPoissonSweep = stage === 'pn' || stage === 'solar' || stage === 'ms' || stage === 'mos';
    const sweepRatio1 = Math.max(0, Math.min(1, (emergenceT - 0.26) / 0.26));
    const sweepU1 = isPoissonSweep ? -1 + 2 * sweepRatio1 : 1.1;
    const eMaxAbs = Math.max(100, ...EArr.map((v) => Math.abs(v)));
    this.fieldArrowGroup.children.forEach((child, idx) => {
      if (!(child instanceof THREE.ArrowHelper)) return;
      const u = -0.9 + (idx / (MAX_FIELD_ARROWS - 1)) * 1.8;
      const evalE = interpField(EArr, u);
      const normMag = Math.abs(evalE) / eMaxAbs;
      if (Math.abs(evalE) < 20 || normMag < 0.04 || (isPoissonSweep && u > sweepU1)) {
        child.visible = false;
      } else {
        child.visible = true;
        child.position.set(shiftX(u), 0, Math.min(0.4, zMaxAllowed * this.halfZ));
        child.setDirection(new THREE.Vector3(evalE >= 0 ? 1 : -1, 0, 0));
        const len = 0.28 + 0.52 * normMag * (highlightedTarget === 'efield-arrows' ? 1.35 : 1.0);
        child.setLength(len, 0.12, 0.07);
      }
    });
  }
}
