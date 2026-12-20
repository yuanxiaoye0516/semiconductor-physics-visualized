import * as THREE from 'three';
import type { PhysicsSnapshot } from '../physics/snapshot';
import { getRoleHex, getThemeTokens } from '../theme/palette';

const BIN_COUNT = 12;
const CURVE_SAMPLES = 96;

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(a: number, b: number, x: number): number {
  const u = clamp01((x - a) / Math.max(1e-5, b - a));
  return u * u * (3 - 2 * u);
}

function sampleHeightRatio(arr: number[], u: number): number {
  const f = ((u + 1) * 0.5) * (arr.length - 1);
  const i0 = Math.max(0, Math.min(arr.length - 2, Math.floor(f)));
  const frac = f - i0;
  const val = arr[i0] * (1 - frac) + arr[i0 + 1] * frac;
  const minV = Math.max(1e6, Math.min(...arr));
  const maxV = Math.max(minV * 1.05, Math.max(...arr));
  if (maxV / minV < 120) {
    // Linear-contrast mapping when concentration varies within ~2 orders (shows true slope clearly!)
    return clamp01(0.08 + 0.92 * ((val - minV * 0.6) / Math.max(1, maxV - minV * 0.6)));
  }
  const logMin = Math.log10(minV);
  const logMax = Math.log10(maxV);
  return clamp01(0.05 + 0.95 * ((Math.log10(Math.max(1e6, val)) - logMin) / Math.max(0.5, logMax - logMin)));
}

function sampleLogRatioRange(arr: number[], u: number): number {
  const f = ((u + 1) * 0.5) * (arr.length - 1);
  const i0 = Math.max(0, Math.min(arr.length - 2, Math.floor(f)));
  const frac = f - i0;
  const val = arr[i0] * (1 - frac) + arr[i0 + 1] * frac;
  return clamp01((Math.log10(Math.max(1e2, val)) - 3) / 14);
}

function interpArr(arr: number[], u: number): number {
  const f = ((u + 1) * 0.5) * (arr.length - 1);
  const i0 = Math.max(0, Math.min(arr.length - 2, Math.floor(f)));
  const frac = f - i0;
  return arr[i0] * (1 - frac) + arr[i0 + 1] * frac;
}

/**
 * 3D Mathematical Entities that literally grow out of the physical silicon crystal
 * in the exact same 3D coordinate system:
 *  1) 12 spatial slicing dividers + rising 3D amber histogram bars -> welded 3D n(x) curve
 *  2) 3D space-charge blocks rho(x) -> integral sweep curtain -> E(x) ribbon -> flipped 3D Ec/Ev band ribbons
 *  3) 3D translucent champagne Fermi water planes that equalize when two materials touch
 */
export class EmergingMath3D {
  readonly group = new THREE.Group();

  readonly halfX = 3.2;
  readonly halfY = 0.95;
  readonly halfZ = 1.05;

  // Spatial bins & histogram bars
  private binSlices: THREE.LineSegments[] = [];
  private histBars: THREE.Mesh[] = [];
  private histEdges: THREE.LineSegments[] = [];

  // 3D concentration curve n(x) and p(x)
  private nCurveLine: THREE.Line;
  private pCurveLine: THREE.Line;

  // 3D continuous Poisson signed-area ribbons, two sweep curtains (rho->E, E->psi), E-field ribbon, persistent psi curve, psi->Ec flip line, and band landscape
  private rhoPosAreaMesh: THREE.Mesh;
  private rhoNegAreaMesh: THREE.Mesh;
  private sweepCurtain: THREE.Mesh;
  private psiSweepCurtain: THREE.Mesh;
  private efieldAreaMesh: THREE.Mesh;
  private efieldLine: THREE.Line;
  private psiCurveLine: THREE.Line;
  private psiFlipLine: THREE.Line;
  private ecLine: THREE.Line;
  private zeroBiasEcLine: THREE.Line;
  private vacuumRefLine: THREE.Line;
  private evLine: THREE.Line;
  private eiLine: THREE.Line;
  private efLineLeft: THREE.Line;
  private efLineRight: THREE.Line;
  private metalEfLine: THREE.Line;
  private oxideWallLines: THREE.LineSegments;
  private eZeroLine: THREE.Line;
  private psiZeroLine: THREE.Line;
  private fermiPlaneLeft: THREE.Mesh;
  private fermiPlaneRight: THREE.Mesh;
  private bandFillMesh: THREE.Mesh;
  private bandFillBaseCount = CURVE_SAMPLES;
  private dopingBandAnchors: {
    ecLeft: [number, number, number];
    ecRight: [number, number, number];
    evLeft: [number, number, number];
    evRight: [number, number, number];
    eiY: number;
    efY: number;
    edY: number;
    eaY: number;
  } | null = null;

  // Stage I macroscopic 3D isolated-atom -> crystal 1-to-2 band fork
  private isolatedSiAtoms: THREE.InstancedMesh;
  private splitLeadUpper: THREE.Line;
  private splitLeadLower: THREE.Line;
  private latticeBandAnchors: {
    singleLevel: [number, number, number];
    ecMid: [number, number, number];
    evMid: [number, number, number];
    gapTop: [number, number, number];
    gapBot: [number, number, number];
    rightEc: [number, number, number];
    rightEv: [number, number, number];
    rightMid: [number, number, number];
  } | null = null;

  private poissonAnchors: {
    rho: [number, number, number] | null;
    efield: [number, number, number] | null;
    psi: [number, number, number] | null;
    ec: [number, number, number] | null;
  } = { rho: null, efield: null, psi: null, ec: null };

  constructor() {
    // 1. 12 spatial slice dividers + rising histogram bars
    const sliceGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.012, this.halfY * 2.08, this.halfZ * 2.06));
    const barGeo = new THREE.BoxGeometry(1, 1, 1);
    const barEdgeGeo = new THREE.EdgesGeometry(barGeo);

    for (let i = 0; i < BIN_COUNT; i++) {
      const slice = new THREE.LineSegments(
        sliceGeo,
        new THREE.LineBasicMaterial({ color: 0xefe9dc, transparent: true, opacity: 0.0 })
      );
      this.binSlices.push(slice);
      this.group.add(slice);

      const bar = new THREE.Mesh(
        barGeo,
        new THREE.MeshStandardMaterial({
          color: 0xf4b860,
          emissive: 0x8f5310,
          emissiveIntensity: 0.45,
          transparent: true,
          opacity: 0,
          roughness: 0.3,
          depthWrite: false,
        })
      );
      const edge = new THREE.LineSegments(
        barEdgeGeo,
        new THREE.LineBasicMaterial({ color: 0xf4b860, transparent: true, opacity: 0 })
      );
      bar.add(edge);
      this.histBars.push(bar);
      this.histEdges.push(edge);
      this.group.add(bar);
    }

    // 2. 3D Concentration Curves n(x), p(x)
    const makeLine = (hex: number, opacity = 0.95) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(CURVE_SAMPLES * 3), 3));
      const mat = new THREE.LineBasicMaterial({ color: hex, transparent: true, opacity });
      return new THREE.Line(geo, mat);
    };

    const roleHex = getRoleHex(false);
    this.nCurveLine = makeLine(roleHex.electron, 0.95);
    this.pCurveLine = makeLine(roleHex.hole, 0.85);
    this.efieldLine = makeLine(roleHex.field, 0.95);
    this.psiCurveLine = makeLine(roleHex.fermi, 0.9);
    this.psiFlipLine = makeLine(roleHex.electron, 0.95);
    this.ecLine = makeLine(roleHex.electron, 0.96);
    const zbGeo = new THREE.BufferGeometry();
    zbGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(CURVE_SAMPLES * 3), 3));
    this.zeroBiasEcLine = new THREE.Line(
      zbGeo,
      new THREE.LineDashedMaterial({ color: roleHex.electron, dashSize: 0.14, gapSize: 0.10, transparent: true, opacity: 0.45 })
    );
    this.zeroBiasEcLine.visible = false;
    const vacGeo = new THREE.BufferGeometry();
    vacGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(2 * 3), 3));
    this.vacuumRefLine = new THREE.Line(
      vacGeo,
      new THREE.LineDashedMaterial({ color: roleHex.lattice, dashSize: 0.12, gapSize: 0.08, transparent: true, opacity: 0.55 })
    );
    this.vacuumRefLine.visible = false;
    this.evLine = makeLine(roleHex.hole, 0.94);
    this.eiLine = makeLine(roleHex.lattice, 0.34);
    this.efLineLeft = makeLine(roleHex.fermi, 0.92);
    this.efLineRight = makeLine(roleHex.fermi, 0.92);
    const metalEfGeo = new THREE.BufferGeometry();
    metalEfGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(2 * 3), 3));
    this.metalEfLine = new THREE.Line(
      metalEfGeo,
      new THREE.LineBasicMaterial({ color: roleHex.fermi, transparent: true, opacity: 0.92 })
    );
    this.metalEfLine.visible = false;

    const oxWallGeo = new THREE.BufferGeometry();
    oxWallGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(8 * 3), 3));
    this.oxideWallLines = new THREE.LineSegments(
      oxWallGeo,
      new THREE.LineBasicMaterial({ color: roleHex.lattice, transparent: true, opacity: 0.65 })
    );
    this.oxideWallLines.visible = false;

    const makeAxisLine = () => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(2 * 3), 3));
      const ln = new THREE.Line(
        geo,
        new THREE.LineBasicMaterial({ color: roleHex.lattice, transparent: true, opacity: 0.35 })
      );
      ln.visible = false;
      return ln;
    };
    this.eZeroLine = makeAxisLine();
    this.psiZeroLine = makeAxisLine();

    // 3. Continuous 96-sample Poisson signed-area ribbons (rho+, rho-, and E(x) integral area)
    const makeAreaRibbon = (hex: number, opacity: number) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((CURVE_SAMPLES - 1) * 6 * 3), 3));
      return new THREE.Mesh(
        geo,
        new THREE.MeshBasicMaterial({
          color: hex,
          transparent: true,
          opacity,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
    };
    this.rhoPosAreaMesh = makeAreaRibbon(roleHex.donor, 0.34);
    this.rhoNegAreaMesh = makeAreaRibbon(roleHex.acceptor, 0.34);
    this.efieldAreaMesh = makeAreaRibbon(roleHex.field, 0.22);

    // 4. Two Integral Sweep Curtains: Beat 2 (sage rho->E) & Beat 3 (parchment E->psi)
    this.sweepCurtain = new THREE.Mesh(
      new THREE.PlaneGeometry(0.08, 1.8),
      new THREE.MeshBasicMaterial({
        color: roleHex.donor,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.psiSweepCurtain = new THREE.Mesh(
      new THREE.PlaneGeometry(0.08, 1.8),
      new THREE.MeshBasicMaterial({
        color: roleHex.fermi,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );

    // 5. 3D Reference Fermi planes (shown only when flat or separated)
    const fpGeo = new THREE.PlaneGeometry(this.halfX * 0.98, this.halfZ * 1.9);
    fpGeo.rotateX(-Math.PI / 2);
    const makeFermiPlane = (hex: number) =>
      new THREE.Mesh(
        fpGeo,
        new THREE.MeshBasicMaterial({
          color: hex,
          transparent: true,
          opacity: 0.12,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
    this.fermiPlaneLeft = makeFermiPlane(roleHex.fermi);
    this.fermiPlaneRight = makeFermiPlane(roleHex.fermi);

    // 6. Translucent bandgap ribbon between Ec(x) and Ev(x)
    const bandGeo = new THREE.BufferGeometry();
    const bandVerts = new Float32Array((CURVE_SAMPLES - 1) * 6 * 3);
    bandGeo.setAttribute('position', new THREE.BufferAttribute(bandVerts, 3));
    this.bandFillMesh = new THREE.Mesh(
      bandGeo,
      new THREE.MeshBasicMaterial({
        color: 0xd8cfc2,
        transparent: true,
        opacity: 0.08,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );

    // 7. Stage I isolated silicon atoms & 1-to-2 band-fork lead lines
    this.isolatedSiAtoms = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.11, 16, 12),
      new THREE.MeshStandardMaterial({
        color: 0x8e9299,
        roughness: 0.42,
        metalness: 0.24,
      }),
      3
    );
    const dummy = new THREE.Object3D();
    const isoX = [-this.halfX - 1.02, -this.halfX - 0.72, -this.halfX - 0.42];
    for (let i = 0; i < 3; i++) {
      dummy.position.set(isoX[i], 0, 0);
      dummy.updateMatrix();
      this.isolatedSiAtoms.setMatrixAt(i, dummy.matrix);
    }
    this.isolatedSiAtoms.instanceMatrix.needsUpdate = true;
    this.isolatedSiAtoms.visible = false;

    const makeForkLine = (hex: number) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(24 * 3), 3));
      const mat = new THREE.LineBasicMaterial({ color: hex, transparent: true, opacity: 0.95 });
      const line = new THREE.Line(geo, mat);
      line.visible = false;
      return line;
    };
    this.splitLeadUpper = makeForkLine(roleHex.electron);
    this.splitLeadLower = makeForkLine(roleHex.hole);

    this.group.add(
      this.nCurveLine,
      this.pCurveLine,
      this.rhoPosAreaMesh,
      this.rhoNegAreaMesh,
      this.sweepCurtain,
      this.psiSweepCurtain,
      this.efieldAreaMesh,
      this.efieldLine,
      this.psiCurveLine,
      this.psiFlipLine,
      this.ecLine,
      this.zeroBiasEcLine,
      this.vacuumRefLine,
      this.evLine,
      this.eiLine,
      this.efLineLeft,
      this.efLineRight,
      this.metalEfLine,
      this.oxideWallLines,
      this.eZeroLine,
      this.psiZeroLine,
      this.fermiPlaneLeft,
      this.fermiPlaneRight,
      this.bandFillMesh,
      this.isolatedSiAtoms,
      this.splitLeadUpper,
      this.splitLeadLower
    );
  }

  private bandFrame = {
    visible: false,
    semiStartU: -0.96,
    eMin: -0.78,
    eMaxBand: 0.78,
    bandHeightBase: 1.0,
    bandSpanY: 0.86,
    gapShift: 0,
    colGapShift: 0,
    zBand: 0.22,
    driftTiltVisScale: 1.0,
  };

  /**
   * Returns the exact active 3D energy-band coordinate mapping used by the rendered curves
   * so BandRulerOverlay anchors labels, dashed projections & rulers directly onto calculated curves.
   */
  getBandProjectionFrame() {
    const f = this.bandFrame;
    const span = Math.max(1.2, f.eMaxBand - f.eMin);
    return {
      visible: f.visible,
      semiStartU: f.semiStartU,
      eMin: f.eMin,
      eMaxBand: f.eMaxBand,
      bandHeightBase: f.bandHeightBase,
      bandSpanY: f.bandSpanY,
      zBand: f.zBand,
      driftTiltVisScale: f.driftTiltVisScale,
      shiftX: (uVal: number) =>
        uVal * this.halfX + (uVal < 0 ? -f.gapShift : f.gapShift) + (uVal > 0.22 ? f.colGapShift : 0),
      mapBandY: (ev: number) => f.bandHeightBase + ((ev - f.eMin) / span) * f.bandSpanY,
    };
  }

  /**
   * Returns the exact 3D world point on the emergent n(x) curve for coaxial SVG tangents.
   */
  getConcCurveWorldPos(snap: PhysicsSnapshot, u: number): [number, number, number] {
    const gapShift = snap.contact.gapNorm * 0.65;
    const x = u * this.halfX + (u < 0 ? -gapShift : gapShift);
    const ratio = sampleHeightRatio(snap.spatial.n_cm3, u);
    const y = this.halfY + 0.14 + ratio * 1.12;
    return [x, y, 0.1];
  }

  getPoissonCalloutWorldAnchors(): {
    rho: [number, number, number] | null;
    efield: [number, number, number] | null;
    psi: [number, number, number] | null;
    ec: [number, number, number] | null;
  } {
    return this.poissonAnchors;
  }

  getLatticeBandAnchors() {
    return this.latticeBandAnchors;
  }

  getDopingBandAnchors() {
    return this.dopingBandAnchors;
  }

  getJunctionStackMeta(snap: PhysicsSnapshot): {
    isStacked: boolean;
    deviceTopY: number;
    eTopY: number;
    guideXs: number[];
    bandBotY: number;
    bandTopY: number;
  } {
    const stage = snap.stage;
    const isStacked =
      (stage === 'pn' || stage === 'solar' || stage === 'bjt' || stage === 'ms' || stage === 'mos') &&
      snap.contact.gapNorm <= 0.001;
    const deviceTopY = stage === 'mos' || stage === 'mosfet' ? this.halfY + 0.44 : this.halfY + 0.08;
    const bandHeightBase = deviceTopY + 0.06;
    const bandSpanY = isStacked ? 1.00 : 1.07;
    const psiBaseY = bandHeightBase + bandSpanY + 0.20;
    const psiSpanY = 0.36;
    const eBaseY = psiBaseY + psiSpanY + 0.30;
    const eTopY = eBaseY + 0.24;

    const guideXs: number[] = [];
    if (isStacked) {
      const gapShift = snap.contact.gapNorm * 0.65;
      const colGapShift = stage === 'bjt' ? (snap.contact.collectorGapNorm ?? 0) * 0.85 : 0;
      const sx = (uVal: number) =>
        uVal * this.halfX + (uVal < 0 ? -gapShift : gapShift) + (uVal > 0.22 ? colGapShift : 0);

      if ((stage === 'pn' || stage === 'solar') && snap.pn) {
        const xHalfUm = Math.max(0.1, snap.pn.xUm[snap.pn.xUm.length - 1] || 1);
        guideXs.push(sx(-snap.pn.xp_um / xHalfUm), sx(0), sx(snap.pn.xn_um / xHalfUm));
      } else if (stage === 'bjt' && snap.bjt) {
        const baseVis = Math.max(0.5, snap.bjt.Wb_um * 0.5);
        const xHalfUm = Math.max(3.5, snap.bjt.Wb_um * 1.35 + 2.0);
        guideXs.push(sx(-baseVis / xHalfUm), sx(baseVis / xHalfUm));
      } else if (stage === 'ms' && snap.ms) {
        guideXs.push(sx(0));
        const wNorm = Math.min(0.92, snap.ms.W_um / Math.max(0.2, snap.ms.xUm[snap.ms.xUm.length - 1] || 1));
        if (wNorm > 0.03) guideXs.push(sx(wNorm));
      } else if (stage === 'mos') {
        guideXs.push(sx(-0.58), sx(-0.25));
      }
    }

    return {
      isStacked,
      deviceTopY,
      eTopY,
      guideXs,
      bandBotY: bandHeightBase,
      bandTopY: bandHeightBase + bandSpanY,
    };
  }

  update(
    snap: PhysicsSnapshot,
    emergenceT: number,
    zoomScale: number,
    highlightedTarget: string | null,
    lampOn = false,
    liveBinCounts12: number[] | null = null
  ): void {
    const isLattice = zoomScale >= 1.48;
    const isDeepLaw = zoomScale < 0.32;
    this.group.visible = !isLattice;
    if (isLattice) {
      this.latticeBandAnchors = null;
      this.dopingBandAnchors = null;
      return;
    }

    // Continuous zoom-out fade: curves persist as a calm silhouette behind the tactile equation
    const curveFade = 0.20 + 0.80 * smoothstep(0.19, 0.34, zoomScale);

    const theme = getThemeTokens(lampOn);
    const roleHex = getRoleHex(lampOn);
    (this.nCurveLine.material as THREE.LineBasicMaterial).color.setHex(roleHex.electron);
    (this.pCurveLine.material as THREE.LineBasicMaterial).color.setHex(roleHex.hole);
    (this.efieldLine.material as THREE.LineBasicMaterial).color.setHex(roleHex.field);
    (this.efieldAreaMesh.material as THREE.MeshBasicMaterial).color.setHex(roleHex.field);
    (this.psiCurveLine.material as THREE.LineBasicMaterial).color.setHex(roleHex.fermi);
    (this.psiFlipLine.material as THREE.LineBasicMaterial).color.setHex(roleHex.electron);
    (this.ecLine.material as THREE.LineBasicMaterial).color.setHex(roleHex.electron);
    (this.evLine.material as THREE.LineBasicMaterial).color.setHex(roleHex.hole);
    (this.eiLine.material as THREE.LineBasicMaterial).color.setHex(roleHex.lattice);
    (this.efLineLeft.material as THREE.LineBasicMaterial).color.setHex(roleHex.fermi);
    (this.efLineRight.material as THREE.LineBasicMaterial).color.setHex(roleHex.fermi);
    (this.metalEfLine.material as THREE.LineBasicMaterial).color.setHex(roleHex.fermi);
    (this.oxideWallLines.material as THREE.LineBasicMaterial).color.setHex(roleHex.lattice);
    (this.eZeroLine.material as THREE.LineBasicMaterial).color.setHex(roleHex.lattice);
    (this.psiZeroLine.material as THREE.LineBasicMaterial).color.setHex(roleHex.lattice);
    (this.fermiPlaneLeft.material as THREE.MeshBasicMaterial).color.setHex(roleHex.fermi);
    (this.fermiPlaneRight.material as THREE.MeshBasicMaterial).color.setHex(roleHex.fermi);
    (this.rhoPosAreaMesh.material as THREE.MeshBasicMaterial).color.setHex(roleHex.donor);
    (this.rhoNegAreaMesh.material as THREE.MeshBasicMaterial).color.setHex(roleHex.acceptor);
    (this.sweepCurtain.material as THREE.MeshBasicMaterial).color.setHex(roleHex.donor);
    (this.psiSweepCurtain.material as THREE.MeshBasicMaterial).color.setHex(roleHex.fermi);
    (this.splitLeadUpper.material as THREE.LineBasicMaterial).color.setHex(roleHex.electron);
    (this.splitLeadLower.material as THREE.LineBasicMaterial).color.setHex(roleHex.hole);
    (this.bandFillMesh.material as THREE.MeshBasicMaterial).color.setHex(theme.structHex);
    (this.bandFillMesh.material as THREE.MeshBasicMaterial).opacity = (lampOn ? 0.05 : 0.07) * curveFade;
    for (let i = 0; i < BIN_COUNT; i++) {
      const bm = this.histBars[i].material as THREE.MeshStandardMaterial;
      bm.color.setHex(roleHex.electron);
      bm.emissive.setHex(roleHex.electron);
      bm.emissiveIntensity = 0.28 * theme.emissiveScale;
      (this.histEdges[i].material as THREE.LineBasicMaterial).color.setHex(roleHex.electron);
      (this.binSlices[i].material as THREE.LineBasicMaterial).color.setHex(theme.structHex);
    }

    const stage = snap.stage;
    const gapShift = snap.contact.gapNorm * 0.65;
    const colGapShift = stage === 'bjt' ? (snap.contact.collectorGapNorm ?? 0) * 0.85 : 0;
    const shiftX = (uVal: number) =>
      uVal * this.halfX + (uVal < 0 ? -gapShift : gapShift) + (uVal > 0.22 ? colGapShift : 0);

    const isConcentrationStage = stage === 'transport' || stage === 'recombination';
    const isBandStage =
      stage === 'lattice' ||
      stage === 'drift' ||
      stage === 'pn' ||
      stage === 'solar' ||
      stage === 'ms' ||
      stage === 'bjt' ||
      stage === 'jfet' ||
      stage === 'mesfet' ||
      stage === 'mos' ||
      stage === 'mosfet' ||
      stage === 'doping' ||
      stage === 'recombination' ||
      (stage === 'transport' && snap.transport.selfConsistentEquilibrium);

    // === A. SPATIAL SLICES, HISTOGRAM BARS -> 3D n(x) CURVE ===
    const sliceAlpha = isConcentrationStage ? smoothstep(0.14, 0.34, emergenceT) * (1 - smoothstep(0.62, 0.88, emergenceT) * 0.65) : 0;
    const barGrow = isConcentrationStage ? smoothstep(0.22, 0.46, emergenceT) : 0;
    const barFadeToScaffold = isConcentrationStage ? 1 - smoothstep(0.48, 0.72, emergenceT) * 0.72 : 0;
    const curveAlpha = isConcentrationStage ? smoothstep(0.44, 0.64, emergenceT) : 0;

    const binW = (this.halfX * 1.92) / BIN_COUNT;
    const useRealBins = stage === 'transport' && liveBinCounts12 && liveBinCounts12.length === BIN_COUNT;
    const maxBin = useRealBins ? Math.max(1, ...liveBinCounts12) : 1;
    for (let i = 0; i < BIN_COUNT; i++) {
      const u = -0.92 + (i / (BIN_COUNT - 1)) * 1.84;
      const x = shiftX(u);
      const slice = this.binSlices[i];
      slice.visible = sliceAlpha > 0.02;
      slice.position.set(x, 0, 0);
      (slice.material as THREE.LineBasicMaterial).opacity = sliceAlpha * 0.28 * curveFade;

      const bar = this.histBars[i];
      const ratio = useRealBins
        ? liveBinCounts12[i] / maxBin
        : sampleHeightRatio(snap.spatial.n_cm3, u);
      const h = (0.14 + ratio * 1.12) * barGrow;
      bar.visible = barGrow > 0.02 && !isDeepLaw;
      bar.position.set(x, this.halfY + h * 0.5, 0.1);
      bar.scale.set(binW * 0.78, Math.max(0.01, h), 0.36);
      const bMat = bar.material as THREE.MeshStandardMaterial;
      bMat.opacity = 0.40 * barGrow * barFadeToScaffold * curveFade;
      (this.histEdges[i].material as THREE.LineBasicMaterial).opacity = 0.65 * barGrow * barFadeToScaffold * curveFade;
    }

    // Weld smooth 3D n(x) & p(x) curve lines across bar tops
    this.nCurveLine.visible = curveAlpha > 0.02;
    this.pCurveLine.visible = curveAlpha > 0.02;
    if (this.nCurveLine.visible) {
      const nAttr = this.nCurveLine.geometry.attributes.position as THREE.BufferAttribute;
      const pAttr = this.pCurveLine.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < CURVE_SAMPLES; i++) {
        const u = -0.96 + (i / (CURVE_SAMPLES - 1)) * 1.92;
        const x = shiftX(u);
        const nr = sampleHeightRatio(snap.spatial.n_cm3, u);
        const pr = sampleLogRatioRange(snap.spatial.p_cm3, u);
        nAttr.setXYZ(i, x, this.halfY + 0.14 + nr * 1.12, 0.1);
        pAttr.setXYZ(i, x, this.halfY + 0.14 + pr * 0.45, -0.15);
      }
      nAttr.needsUpdate = true;
      pAttr.needsUpdate = true;
      (this.nCurveLine.material as THREE.LineBasicMaterial).opacity =
        curveAlpha * (highlightedTarget === 'electrons' || highlightedTarget === 'tangent-slope' ? 1.0 : 0.88) * curveFade;
      (this.pCurveLine.material as THREE.LineBasicMaterial).opacity = curveAlpha * 0.72 * curveFade;
    }

    // === B. CO-PLANAR VERTICALLY STACKED POISSON DIAGRAMS (z = 0.20) ===
    // Tier 1 (bottom, above wafer): Energy Bands Ec/Ev
    // Tier 2 (middle, above bands): Electrostatic Potential psi(x)
    // Tier 3 (top, above potential): Electric Field E(x) & Space Charge rho(x)
    const showPoisson = isBandStage && stage !== 'doping' && stage !== 'recombination' && stage !== 'transport';
    const isCascadeStage = stage === 'pn' || stage === 'ms' || stage === 'mos';
    const isStackedStage = stage === 'pn' || stage === 'solar' || stage === 'bjt' || stage === 'ms' || stage === 'mos';
    const deviceTopY = stage === 'mos' || stage === 'mosfet' ? this.halfY + 0.44 : this.halfY + 0.08;
    const bandHeightBase = deviceTopY + 0.06;
    const bandSpanY = isStackedStage ? 1.00 : 1.07;
    const psiBaseY = bandHeightBase + bandSpanY + 0.20;
    const psiSpanY = 0.36;
    const eBaseY = psiBaseY + psiSpanY + 0.30;
    const eAmpY = 0.22;
    const rhoBaseY = eBaseY;
    const rhoAmpY = 0.24;
    const zPlot = 0.20;

    const hasSpaceCharge =
      showPoisson &&
      emergenceT > 0.10 &&
      snap.contact.gapNorm <= 0.001 &&
      snap.spatial.rho_Ccm3.some((v) => Math.abs(v) > 1e-6);
    const maxRho = Math.max(1e-5, ...snap.spatial.rho_Ccm3.map((v) => Math.abs(v)));
    const rhoGrow = isCascadeStage ? smoothstep(0.10, 0.28, emergenceT) : 1.0;

    const sweepU1 = -1 + 2 * (isCascadeStage ? (stage === 'pn' ? Math.max(0,Math.min(1,(emergenceT-0.26)/(0.52-0.26))) : smoothstep(0.26, 0.52, emergenceT)) : 1.0);
    const sweepU2 = -1 + 2 * (isCascadeStage ? (stage === 'pn' ? Math.max(0,Math.min(1,(emergenceT-0.48)/(0.72-0.48))) : smoothstep(0.48, 0.72, emergenceT)) : 1.0);

    this.poissonAnchors = { rho: null, efield: null, psi: null, ec: null };

    this.rhoPosAreaMesh.visible = hasSpaceCharge && isStackedStage;
    this.rhoNegAreaMesh.visible = hasSpaceCharge && isStackedStage;
    if (this.rhoPosAreaMesh.visible) {
      const posAttr = this.rhoPosAreaMesh.geometry.attributes.position as THREE.BufferAttribute;
      const negAttr = this.rhoNegAreaMesh.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < CURVE_SAMPLES - 1; i++) {
        const u0 = -0.96 + (i / (CURVE_SAMPLES - 1)) * 1.92;
        const u1 = -0.96 + ((i + 1) / (CURVE_SAMPLES - 1)) * 1.92;
        const x0 = shiftX(u0);
        const x1 = shiftX(u1);
        const r0 = (interpArr(snap.spatial.rho_Ccm3, u0) / maxRho) * rhoGrow;
        const r1 = (interpArr(snap.spatial.rho_Ccm3, u1) / maxRho) * rhoGrow;

        const yPos0 = rhoBaseY + Math.max(0, r0) * rhoAmpY;
        const yPos1 = rhoBaseY + Math.max(0, r1) * rhoAmpY;
        const yNeg0 = rhoBaseY + Math.min(0, r0) * rhoAmpY;
        const yNeg1 = rhoBaseY + Math.min(0, r1) * rhoAmpY;

        const base = i * 6;
        posAttr.setXYZ(base + 0, x0, yPos0, zPlot - 0.01);
        posAttr.setXYZ(base + 1, x1, yPos1, zPlot - 0.01);
        posAttr.setXYZ(base + 2, x0, rhoBaseY, zPlot - 0.01);
        posAttr.setXYZ(base + 3, x1, yPos1, zPlot - 0.01);
        posAttr.setXYZ(base + 4, x1, rhoBaseY, zPlot - 0.01);
        posAttr.setXYZ(base + 5, x0, rhoBaseY, zPlot - 0.01);

        negAttr.setXYZ(base + 0, x0, rhoBaseY, zPlot - 0.01);
        negAttr.setXYZ(base + 1, x1, rhoBaseY, zPlot - 0.01);
        negAttr.setXYZ(base + 2, x0, yNeg0, zPlot - 0.01);
        negAttr.setXYZ(base + 3, x1, rhoBaseY, zPlot - 0.01);
        negAttr.setXYZ(base + 4, x1, yNeg1, zPlot - 0.01);
        negAttr.setXYZ(base + 5, x0, yNeg0, zPlot - 0.01);
      }
      this.poissonAnchors.rho = [shiftX(0.92), rhoBaseY + 0.14, zPlot];
      posAttr.needsUpdate = true;
      negAttr.needsUpdate = true;
      (this.rhoPosAreaMesh.material as THREE.MeshBasicMaterial).opacity = 0.52 * curveFade;
      (this.rhoNegAreaMesh.material as THREE.MeshBasicMaterial).opacity = 0.52 * curveFade;
    }

    // Two Sweep Curtains spanning the vertical stack cleanly
    const stackMidY = 0.5 * (bandHeightBase + eBaseY + eAmpY);
    this.sweepCurtain.visible = !isDeepLaw && showPoisson && hasSpaceCharge && isCascadeStage && emergenceT >= 0.26 && emergenceT <= 0.52;
    if (this.sweepCurtain.visible) {
      this.sweepCurtain.position.set(shiftX(sweepU1), stackMidY, zPlot + 0.02);
    }
    this.psiSweepCurtain.visible = !isDeepLaw && showPoisson && hasSpaceCharge && isCascadeStage && emergenceT >= 0.48 && emergenceT <= 0.72;
    if (this.psiSweepCurtain.visible) {
      this.psiSweepCurtain.position.set(shiftX(sweepU2), stackMidY, zPlot + 0.03);
    }

    // Tier 3: Electric Field E(x) + zero-axis hairline
    const eMax = Math.max(100, ...snap.spatial.Efield_Vcm.map((v) => Math.abs(v)));
    const showE = showPoisson && hasSpaceCharge && isStackedStage && (!isCascadeStage || emergenceT > 0.26);
    this.efieldLine.visible = showE;
    this.efieldAreaMesh.visible = showE;
    this.eZeroLine.visible = showE;
    if (showE) {
      const ezAttr = this.eZeroLine.geometry.attributes.position as THREE.BufferAttribute;
      ezAttr.setXYZ(0, shiftX(-0.96), eBaseY, zPlot - 0.015);
      ezAttr.setXYZ(1, shiftX(0.96), eBaseY, zPlot - 0.015);
      ezAttr.needsUpdate = true;
      (this.eZeroLine.material as THREE.LineBasicMaterial).opacity = 0.35 * curveFade;

      const eAttr = this.efieldLine.geometry.attributes.position as THREE.BufferAttribute;
      const eAreaAttr = this.efieldAreaMesh.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < CURVE_SAMPLES; i++) {
        const u = -0.96 + (i / (CURVE_SAMPLES - 1)) * 1.92;
        const uClamped = Math.min(u, sweepU1);
        const evalE = interpArr(snap.spatial.Efield_Vcm, uClamped);
        const ey = eBaseY + (evalE / eMax) * eAmpY;
        eAttr.setXYZ(i, shiftX(uClamped), ey, zPlot + 0.01);
        if (i === CURVE_SAMPLES - 1 && uClamped > 0.5) {
          this.poissonAnchors.efield = [shiftX(uClamped), eBaseY, zPlot];
        }
      }
      if (!this.poissonAnchors.efield) {
        this.poissonAnchors.efield = [shiftX(Math.min(0.92, sweepU1)), eBaseY, zPlot];
      }
      for (let i = 0; i < CURVE_SAMPLES - 1; i++) {
        const u0 = -0.96 + (i / (CURVE_SAMPLES - 1)) * 1.92;
        const u1 = -0.96 + ((i + 1) / (CURVE_SAMPLES - 1)) * 1.92;
        const x0 = shiftX(Math.min(u0, sweepU1));
        const x1 = shiftX(Math.min(u1, sweepU1));
        const y0 = u0 <= sweepU1 ? eBaseY + (interpArr(snap.spatial.Efield_Vcm, u0) / eMax) * eAmpY : eBaseY;
        const y1 = u1 <= sweepU1 ? eBaseY + (interpArr(snap.spatial.Efield_Vcm, u1) / eMax) * eAmpY : eBaseY;
        const base = i * 6;
        eAreaAttr.setXYZ(base + 0, x0, y0, zPlot - 0.005);
        eAreaAttr.setXYZ(base + 1, x1, y1, zPlot - 0.005);
        eAreaAttr.setXYZ(base + 2, x0, eBaseY, zPlot - 0.005);
        eAreaAttr.setXYZ(base + 3, x1, y1, zPlot - 0.005);
        eAreaAttr.setXYZ(base + 4, x1, eBaseY, zPlot - 0.005);
        eAreaAttr.setXYZ(base + 5, x0, eBaseY, zPlot - 0.005);
      }
      eAttr.needsUpdate = true;
      eAreaAttr.needsUpdate = true;
      (this.efieldLine.material as THREE.LineBasicMaterial).opacity = 0.94 * curveFade;
      (this.efieldAreaMesh.material as THREE.MeshBasicMaterial).opacity = 0.22 * curveFade;
    }

    // Tier 2: Persistent Electrostatic Potential psi(x) stacked cleanly ABOVE bands & BELOW E(x)
    const showPsi = showPoisson && hasSpaceCharge && isStackedStage && (!isCascadeStage || emergenceT > 0.48);
    this.psiCurveLine.visible = showPsi;
    this.psiZeroLine.visible = showPsi;
    const psiArr = snap.spatial.psi_V;
    const psiMin = Math.min(...psiArr);
    const psiMax = Math.max(...psiArr);
    const psiSpan = Math.max(0.15, psiMax - psiMin);
    const mapPsiY = (v: number) => psiBaseY + ((v - psiMin) / psiSpan) * psiSpanY;

    if (showPsi) {
      const pzAttr = this.psiZeroLine.geometry.attributes.position as THREE.BufferAttribute;
      pzAttr.setXYZ(0, shiftX(-0.96), psiBaseY, zPlot - 0.015);
      pzAttr.setXYZ(1, shiftX(0.96), psiBaseY, zPlot - 0.015);
      pzAttr.needsUpdate = true;
      (this.psiZeroLine.material as THREE.LineBasicMaterial).opacity = 0.28 * curveFade;

      const pAttr = this.psiCurveLine.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < CURVE_SAMPLES; i++) {
        const u = -0.96 + (i / (CURVE_SAMPLES - 1)) * 1.92;
        const uClamped = Math.min(u, sweepU2);
        const py = mapPsiY(interpArr(psiArr, uClamped));
        pAttr.setXYZ(i, shiftX(uClamped), py, zPlot + 0.01);
        if (i === CURVE_SAMPLES - 1) {
          this.poissonAnchors.psi = [shiftX(uClamped), psiBaseY + psiSpanY * 0.5, zPlot];
        }
      }
      pAttr.needsUpdate = true;
      (this.psiCurveLine.material as THREE.LineBasicMaterial).opacity = 0.88 * curveFade;
    }

    // Beat 4: 3D Conduction / Valence Band Landscape & (-q)*psi Flip
    const bandAlpha = isBandStage
      ? stage === 'lattice'
        ? smoothstep(0.26, 0.48, emergenceT)
        : stage === 'drift'
          ? smoothstep(0.18, 0.42, emergenceT)
          : stage === 'doping'
            ? smoothstep(0.28, 0.55, emergenceT)
            : stage === 'recombination'
              ? smoothstep(0.45, 0.68, emergenceT)
              : stage === 'transport'
                ? smoothstep(0.32, 0.58, emergenceT)
                : isCascadeStage && snap.contact.gapNorm <= 0.001
                  ? smoothstep(0.66, 0.86, emergenceT)
                  : 0.95
      : 0;

    const showBands = bandAlpha > 0.02;
    const isLatticeBand = stage === 'lattice' && showBands;
    this.isolatedSiAtoms.visible = isLatticeBand && !isDeepLaw;
    this.splitLeadUpper.visible = isLatticeBand;
    this.splitLeadLower.visible = isLatticeBand;
    if (!isLatticeBand) this.latticeBandAnchors = null;
    if (stage !== 'doping' || !showBands) this.dopingBandAnchors = null;

    // Bug G: Metal electrodes (ms: u < 0, mos: u < -0.58) & SiO2 oxide (mos: -0.58.. -0.25)
    // must NOT render fake semiconductor Ec/Ev bandgaps.
    const semiStartU = stage === 'ms' ? 0.0 : stage === 'mos' ? -0.25 : -0.96;

    // Bug B: Hide horizontal Fermi planes whenever biased, tilted, or illuminated (quasi-Fermi split)
    const efn0 = snap.spatial.efn_eV[0] ?? 0;
    const efnEnd = snap.spatial.efn_eV[snap.spatial.efn_eV.length - 1] ?? 0;
    const efp0 = snap.spatial.efp_eV[0] ?? 0;
    const isFlatUnifiedFermi =
      !lampOn &&
      stage !== 'recombination' &&
      Math.abs(efn0 - efnEnd) < 0.015 &&
      Math.abs(efn0 - efp0) < 0.015;
    const showFermiPlanes =
      showBands &&
      !isDeepLaw &&
      (stage !== 'lattice' || emergenceT >= 0.40) &&
      (snap.contact.gapNorm > 0.01 || isFlatUnifiedFermi);

    this.ecLine.visible = showBands;
    this.evLine.visible = showBands;
    this.eiLine.visible = showBands && stage !== 'lattice';
    this.bandFillMesh.visible = showBands;
    const showZeroBiasRef =
      showBands &&
      snap.contact.gapNorm <= 0.001 &&
      ((stage === 'ms' && snap.ms && Math.abs(snap.ms.V) > 1e-3) ||
        (stage === 'pn' && snap.pn && Math.abs(snap.pn.V) > 1e-3));
    this.zeroBiasEcLine.visible = Boolean(showZeroBiasRef);
    const showVacRef = showBands && stage === 'ms' && snap.contact.gapNorm > 0.05 && Boolean(snap.ms);
    this.vacuumRefLine.visible = showVacRef;
    this.efLineLeft.visible = showBands && (stage !== 'lattice' || emergenceT >= 0.40);
    this.efLineRight.visible = showBands && (stage !== 'lattice' || emergenceT >= 0.40);
    this.metalEfLine.visible = showBands && (stage === 'ms' || stage === 'mos');
    this.oxideWallLines.visible = showBands && stage === 'mos';
    this.fermiPlaneLeft.visible = showFermiPlanes;
    this.fermiPlaneRight.visible = showFermiPlanes;
    const psiFlipActive = !isDeepLaw && showPoisson && hasSpaceCharge && isCascadeStage && emergenceT >= 0.66 && emergenceT <= 0.90;
    this.psiFlipLine.visible = psiFlipActive;

    // Bug C: Lock [-0.78, +0.78] for doping/lattice so E_F moves relative to fixed Ec/Ev.
    // Bug G: Exclude SiO2's 9 eV gap from Y-scaling so Si's 1.12 eV band bending stays crisp.
    // Drift display-only tilt scaling: compress huge linear potential drops visually while keeping snap.spatial exact!
    let eMin = -0.78;
    let eMaxBand = 0.78;
    let driftTiltVisScale = 1.0;
    if (stage === 'drift') {
      eMin = -1.35;
      eMaxBand = 1.35;
      const psiMax = Math.abs(snap.spatial.psi_V[snap.spatial.psi_V.length - 1] ?? 0);
      driftTiltVisScale = psiMax > 1e-9 ? (0.68 * Math.asinh(psiMax / 0.35)) / psiMax : 1.0;
    } else if (stage !== 'doping' && stage !== 'lattice') {
      const sampleE: number[] = [];
      for (let k = 0; k < snap.spatial.u.length; k++) {
        if (snap.spatial.u[k] >= semiStartU - 1e-4) {
          sampleE.push(
            snap.spatial.ec_eV[k],
            snap.spatial.ev_eV[k],
            snap.spatial.efn_eV[k],
            snap.spatial.efp_eV[k]
          );
        }
      }
      if (stage === 'ms' || stage === 'mos') {
        sampleE.push(snap.spatial.efn_eV[0]);
      }
      if (showZeroBiasRef) {
        const zbArr = stage === 'ms' ? snap.ms!.zeroBiasEc_eV : snap.pn!.zeroBiasEc_eV;
        for (let k = 0; k < zbArr.length; k++) {
          if (snap.spatial.u[k] >= semiStartU - 1e-4) sampleE.push(zbArr[k]);
        }
      }
      if (showVacRef && snap.ms) {
        sampleE.push(snap.ms.phiM);
      }
      if (sampleE.length > 0) {
        eMin = Math.min(...sampleE);
        eMaxBand = Math.max(...sampleE);
      }
    }
    const span = Math.max(1.2, eMaxBand - eMin);
    const mapBandY = (ev: number) => bandHeightBase + ((ev - eMin) / span) * bandSpanY;

    this.bandFrame = {
      visible: showBands,
      semiStartU,
      eMin,
      eMaxBand,
      bandHeightBase,
      bandSpanY,
      gapShift,
      colGapShift,
      zBand: 0.22,
      driftTiltVisScale,
    };

    if (showBands || psiFlipActive) {
      const ecAttr = this.ecLine.geometry.attributes.position as THREE.BufferAttribute;
      const evAttr = this.evLine.geometry.attributes.position as THREE.BufferAttribute;
      const eiAttr = this.eiLine.geometry.attributes.position as THREE.BufferAttribute;
      const fillAttr = this.bandFillMesh.geometry.attributes.position as THREE.BufferAttribute;
      const efnAttr = this.efLineLeft.geometry.attributes.position as THREE.BufferAttribute;
      const efpAttr = this.efLineRight.geometry.attributes.position as THREE.BufferAttribute;
      const psiAttr = this.psiFlipLine.geometry.attributes.position as THREE.BufferAttribute;

      const flipProgress = isCascadeStage ? (stage === 'pn' ? Math.max(0,Math.min(1,(emergenceT-0.68)/(0.88-0.68))) : smoothstep(0.68, 0.88, emergenceT)) : 1.0;
      const spacingSplit = clamp01((2.2 - snap.atomSpacing) / 1.15);
      const latticeSplitP = smoothstep(0.26, 0.56, emergenceT) * spacingSplit;
      const ecRef0 = mapBandY(interpArr(snap.spatial.ec_eV, 0));
      const evRef0 = mapBandY(interpArr(snap.spatial.ev_eV, 0));
      const midBandY = 0.5 * (ecRef0 + evRef0);

      const efnRef = snap.spatial.efn_eV[Math.floor(snap.spatial.efn_eV.length / 2)] ?? snap.eq.ef_eV;
      const efpRef = snap.spatial.efp_eV[Math.floor(snap.spatial.efp_eV.length / 2)] ?? snap.eq.ef_eV;

      for (let i = 0; i < CURVE_SAMPLES; i++) {
        const u = semiStartU + (i / (CURVE_SAMPLES - 1)) * (0.96 - semiStartU);
        const x = shiftX(u);
        let ecY: number;
        let evY: number;
        let eiY: number;
        let efnY: number;
        let efpY: number;
        if (stage === 'drift') {
          // Rendering-only coordinate scaling keeps Eg crisp & slope strictly monotonic in E without mutating snap.spatial
          const visShift = interpArr(snap.spatial.psi_V, u) * driftTiltVisScale;
          ecY = mapBandY(snap.eq.ec_eV - visShift);
          evY = mapBandY(snap.eq.ev_eV - visShift);
          eiY = mapBandY(snap.eq.ei_eV - visShift);
          efnY = mapBandY(efnRef - visShift);
          efpY = mapBandY(efpRef - visShift);
        } else {
          ecY = mapBandY(interpArr(snap.spatial.ec_eV, u));
          evY = mapBandY(interpArr(snap.spatial.ev_eV, u));
          eiY = mapBandY(interpArr(snap.spatial.ei_eV, u));
          efnY = mapBandY(interpArr(snap.spatial.efn_eV, u));
          efpY = mapBandY(interpArr(snap.spatial.efp_eV, u));
        }

        if (isLatticeBand) {
          const localSplit = clamp01(latticeSplitP * 1.45 - (u + 1) * 0.16);
          ecY = midBandY + (ecY - midBandY) * localSplit;
          evY = midBandY + (evY - midBandY) * localSplit;
        }

        ecAttr.setXYZ(i, x, ecY, 0.22);
        evAttr.setXYZ(i, x, evY, 0.22);
        eiAttr.setXYZ(i, x, eiY, 0.21);
        efnAttr.setXYZ(i, x, efnY, 0.22);
        efpAttr.setXYZ(i, x, efpY, 0.22);
        if (i === CURVE_SAMPLES - 1) {
          this.poissonAnchors.ec = [x, ecY, 0.22];
        }
        if (psiFlipActive) {
          const psiStartY = mapPsiY(interpArr(psiArr, u));
          const flipY = psiStartY * (1 - flipProgress) + ecY * flipProgress;
          psiAttr.setXYZ(i, x, flipY, 0.24);
        }
      }

      const bOp = showBands ? Math.max(0.15, bandAlpha) * curveFade : 0;
      if (this.zeroBiasEcLine.visible) {
        const zbArr = stage === 'ms' ? snap.ms!.zeroBiasEc_eV : snap.pn!.zeroBiasEc_eV;
        const zbAttr = this.zeroBiasEcLine.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < CURVE_SAMPLES; i++) {
          const u = semiStartU + (i / (CURVE_SAMPLES - 1)) * (0.96 - semiStartU);
          const zy = mapBandY(interpArr(zbArr, u));
          zbAttr.setXYZ(i, shiftX(u), zy, 0.215);
        }
        zbAttr.needsUpdate = true;
        this.zeroBiasEcLine.computeLineDistances();
        (this.zeroBiasEcLine.material as THREE.LineDashedMaterial).color.setHex(roleHex.electron);
        (this.zeroBiasEcLine.material as THREE.LineDashedMaterial).opacity = 0.52 * bOp;
      }

      if (this.vacuumRefLine.visible && snap.ms) {
        const vacY = mapBandY(snap.ms.phiM);
        const vAttr = this.vacuumRefLine.geometry.attributes.position as THREE.BufferAttribute;
        vAttr.setXYZ(0, shiftX(-0.96), vacY, 0.215);
        vAttr.setXYZ(1, shiftX(0.96), vacY, 0.215);
        vAttr.needsUpdate = true;
        this.vacuumRefLine.computeLineDistances();
        (this.vacuumRefLine.material as THREE.LineDashedMaterial).color.setHex(roleHex.lattice);
        (this.vacuumRefLine.material as THREE.LineDashedMaterial).opacity = 0.62 * bOp;
      }

      if (this.metalEfLine.visible) {
        const mEndU = stage === 'ms' ? 0.0 : -0.58;
        const mEfY = mapBandY(snap.spatial.efn_eV[0]);
        const mAttr = this.metalEfLine.geometry.attributes.position as THREE.BufferAttribute;
        mAttr.setXYZ(0, shiftX(-0.96), mEfY, 0.22);
        mAttr.setXYZ(1, shiftX(mEndU), mEfY, 0.22);
        mAttr.needsUpdate = true;
      }

      if (this.oxideWallLines.visible) {
        const xOxL = shiftX(-0.58);
        const xOxR = shiftX(-0.25);
        const yBot = bandHeightBase - 0.02;
        const yTop = bandHeightBase + 0.98;
        const oAttr = this.oxideWallLines.geometry.attributes.position as THREE.BufferAttribute;
        // Left wall, right wall, top barrier, bottom floor
        oAttr.setXYZ(0, xOxL, yBot, 0.22);
        oAttr.setXYZ(1, xOxL, yTop, 0.22);
        oAttr.setXYZ(2, xOxR, yBot, 0.22);
        oAttr.setXYZ(3, xOxR, yTop, 0.22);
        oAttr.setXYZ(4, xOxL, yTop, 0.22);
        oAttr.setXYZ(5, xOxR, yTop, 0.22);
        oAttr.setXYZ(6, xOxL, yBot, 0.22);
        oAttr.setXYZ(7, xOxR, yBot, 0.22);
        oAttr.needsUpdate = true;
      }

      if (stage === 'doping' && showBands) {
        const ec0 = snap.eq.ec_eV;
        const ev0 = snap.eq.ev_eV;
        const ecY0 = mapBandY(ec0);
        const evY0 = mapBandY(ev0);
        const xL = shiftX(-0.94);
        const xR = shiftX(0.94);
        this.dopingBandAnchors = {
          ecLeft: [xL, ecY0, 0.22],
          ecRight: [xR, ecY0, 0.22],
          evLeft: [xL, evY0, 0.22],
          evRight: [xR, evY0, 0.22],
          eiY: mapBandY(snap.eq.ei_eV),
          efY: mapBandY(snap.eq.ef_eV),
          edY: mapBandY(snap.eq.ed_eV),
          eaY: mapBandY(snap.eq.ea_eV),
        };
      }

      if (isLatticeBand) {
        const xStart = -this.halfX - 1.08;
        const xForkStart = -this.halfX - 0.52;
        const xCrystalStart = shiftX(-0.96);
        const ecStartY = ecAttr.getY(0);
        const evStartY = evAttr.getY(0);
        const upAttr = this.splitLeadUpper.geometry.attributes.position as THREE.BufferAttribute;
        const loAttr = this.splitLeadLower.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < 24; i++) {
          const f = i / 23;
          const lx = xStart + (xCrystalStart - xStart) * f;
          const forkS = lx <= xForkStart ? 0 : smoothstep(xForkStart, xCrystalStart, lx);
          upAttr.setXYZ(i, lx, midBandY + (ecStartY - midBandY) * forkS, 0.22);
          loAttr.setXYZ(i, lx, midBandY + (evStartY - midBandY) * forkS, 0.22);
        }
        upAttr.needsUpdate = true;
        loAttr.needsUpdate = true;
        const midIdx = Math.floor(CURVE_SAMPLES * 0.5);
        const gapIdx = Math.floor(CURVE_SAMPLES * 0.78);
        const rightIdx = CURVE_SAMPLES - 1;
        this.latticeBandAnchors = {
          singleLevel: [-this.halfX - 0.80, midBandY, 0.22],
          ecMid: [ecAttr.getX(midIdx), ecAttr.getY(midIdx), 0.22],
          evMid: [evAttr.getX(midIdx), evAttr.getY(midIdx), 0.22],
          gapTop: [ecAttr.getX(gapIdx), ecAttr.getY(gapIdx), 0.22],
          gapBot: [evAttr.getX(gapIdx), evAttr.getY(gapIdx), 0.22],
          rightEc: [ecAttr.getX(rightIdx), ecAttr.getY(rightIdx), 0.22],
          rightEv: [evAttr.getX(rightIdx), evAttr.getY(rightIdx), 0.22],
          rightMid: [ecAttr.getX(rightIdx), midBandY, 0.22],
        };
      }

      ecAttr.needsUpdate = true;
      evAttr.needsUpdate = true;
      eiAttr.needsUpdate = true;
      efnAttr.needsUpdate = true;
      efpAttr.needsUpdate = true;
      (this.ecLine.material as THREE.LineBasicMaterial).opacity = 0.95 * bOp;
      (this.evLine.material as THREE.LineBasicMaterial).opacity = 0.9 * bOp;
      (this.eiLine.material as THREE.LineBasicMaterial).opacity = (stage === 'doping' ? 0.58 : 0.34) * bOp;
      (this.splitLeadUpper.material as THREE.LineBasicMaterial).opacity = 0.95 * bOp;
      (this.splitLeadLower.material as THREE.LineBasicMaterial).opacity = 0.9 * bOp;
      (this.bandFillMesh.material as THREE.MeshBasicMaterial).opacity = (lampOn ? 0.05 : 0.07) * bOp;
      const efFade = stage === 'lattice' ? smoothstep(0.40, 0.54, emergenceT) : 1;
      (this.efLineLeft.material as THREE.LineBasicMaterial).opacity = 0.92 * bOp * efFade;
      (this.efLineRight.material as THREE.LineBasicMaterial).opacity = 0.92 * bOp * efFade;
      (this.metalEfLine.material as THREE.LineBasicMaterial).opacity = 0.92 * bOp;
      (this.oxideWallLines.material as THREE.LineBasicMaterial).opacity = 0.65 * bOp;

      if (psiFlipActive) {
        psiAttr.needsUpdate = true;
        (this.psiFlipLine.material as THREE.LineBasicMaterial).opacity =
          0.95 * (1 - smoothstep(0.84, 0.90, emergenceT)) * curveFade;
      }

      // Update bandgap ribbon triangles between Ec & Ev
      for (let i = 0; i < this.bandFillBaseCount - 1; i++) {
        const x0 = ecAttr.getX(i);
        const yC0 = ecAttr.getY(i);
        const yV0 = evAttr.getY(i);
        const x1 = ecAttr.getX(i + 1);
        const yC1 = ecAttr.getY(i + 1);
        const yV1 = evAttr.getY(i + 1);
        const base = i * 6;
        fillAttr.setXYZ(base + 0, x0, yC0, 0.2);
        fillAttr.setXYZ(base + 1, x1, yC1, 0.2);
        fillAttr.setXYZ(base + 2, x0, yV0, 0.2);
        fillAttr.setXYZ(base + 3, x1, yC1, 0.2);
        fillAttr.setXYZ(base + 4, x1, yV1, 0.2);
        fillAttr.setXYZ(base + 5, x0, yV0, 0.2);
      }
      fillAttr.needsUpdate = true;

      // 3D Reference Fermi level planes (only visible when flat or separated)
      if (showFermiPlanes) {
        const leftY = mapBandY(snap.contact.leftFermi_eV);
        const rightY = mapBandY(snap.contact.rightFermi_eV);
        this.fermiPlaneLeft.position.set(-this.halfX * 0.5 - gapShift, leftY, 0);
        this.fermiPlaneRight.position.set(this.halfX * 0.5 + gapShift + colGapShift, rightY, 0);
        const highlightFermi = highlightedTarget === 'fermi-level';
        (this.fermiPlaneLeft.material as THREE.MeshBasicMaterial).opacity = (highlightFermi ? 0.28 : 0.11) * bOp;
        (this.fermiPlaneRight.material as THREE.MeshBasicMaterial).opacity = (highlightFermi ? 0.28 : 0.11) * bOp;
      }
    }
  }
}
