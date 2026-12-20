import * as THREE from 'three';
import type { PhysicsSnapshot } from '../physics/snapshot';
import { getStageConfig, type WaferMorphTarget } from '../state/stages';
import { getRoleHex, getThemeTokens } from '../theme/palette';

const ZONE_COLORS: Record<string, THREE.Color> = {
  intrinsic: new THREE.Color(0x3a3c42),
  p: new THREE.Color(0x4a3a37),
  n: new THREE.Color(0x33403c),
  'n+': new THREE.Color(0x3e4439),
  metal: new THREE.Color(0x9a8f7a),
  none: new THREE.Color(0x3a3c42),
};

/**
 * Continuously morphing 3D semiconductor wafer, depletion shells, SiO2 gate dielectric,
 * metal/Schottky/P+ gates, N+ source/drain pockets, tapered inversion electron sheet,
 * and electrode current stream ribbons.
 */
export class WaferMorphMesh {
  readonly group = new THREE.Group();

  readonly halfX = 3.2;
  readonly halfY = 0.95;
  readonly halfZ = 1.05;

  private leftBlock: THREE.Mesh;
  private midBlock: THREE.Mesh;
  private rightBlock: THREE.Mesh;
  private waferWire: THREE.LineSegments;
  private cutFaceRim: THREE.LineSegments;

  private depletionLeft: THREE.Mesh;
  private depletionRight: THREE.Mesh;
  private depletionWedge: THREE.Mesh;
  private depletionWedgeBasePos: Float32Array;
  private bottomDepletionWedge: THREE.Mesh;
  private bottomDepletionWedgeBasePos: Float32Array;

  private oxideMesh: THREE.Mesh;
  private oxideEdge: THREE.LineSegments;
  private oxideFieldSpears: THREE.Group;
  private topGateMesh: THREE.Mesh;
  private bottomGateMesh: THREE.Mesh;

  private sourcePocket: THREE.Mesh;
  private drainPocket: THREE.Mesh;
  private inversionMesh: THREE.Mesh;
  private inversionGeo: THREE.BoxGeometry;
  private inversionBasePos: Float32Array;

  private leftContact: THREE.Mesh;
  private rightContact: THREE.Mesh;
  private streamDots: THREE.InstancedMesh;
  private streamPhases: number[] = [];
  private dummy = new THREE.Object3D();

  // Smoothly interpolated morph values
  private curMidStart = -0.35;
  private curMidEnd = 0.35;
  private curOxideH = 0;
  private curGateOp = 0;
  private curSdScale = 0;
  private curLeftColor = new THREE.Color(0x2f3542);
  private curMidColor = new THREE.Color(0x2f3542);
  private curRightColor = new THREE.Color(0x2f3542);
  private curGateColor = new THREE.Color(0xd4af7a);

  constructor() {
    const unitBox = new THREE.BoxGeometry(1, 1, 1);

    const makeZoneMat = () =>
      new THREE.MeshPhysicalMaterial({
        color: 0x2f3542,
        roughness: 0.42,
        metalness: 0.18,
        transparent: true,
        opacity: 0.44,
        depthWrite: false,
      });

    this.leftBlock = new THREE.Mesh(unitBox, makeZoneMat());
    this.midBlock = new THREE.Mesh(unitBox, makeZoneMat());
    this.rightBlock = new THREE.Mesh(unitBox, makeZoneMat());

    const wireGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(this.halfX * 2, this.halfY * 2, this.halfZ * 2));
    this.waferWire = new THREE.LineSegments(
      wireGeo,
      new THREE.LineBasicMaterial({ color: 0x8e897e, transparent: true, opacity: 0.45 })
    );
    const rimGeo = new THREE.EdgesGeometry(new THREE.PlaneGeometry(this.halfX * 2, this.halfY * 2));
    this.cutFaceRim = new THREE.LineSegments(
      rimGeo,
      new THREE.LineBasicMaterial({ color: 0xf4b860, transparent: true, opacity: 0 })
    );
    this.cutFaceRim.visible = false;

    const depMat = () =>
      new THREE.MeshStandardMaterial({
        color: 0x8a7bb8,
        emissive: 0x3b2f60,
        emissiveIntensity: 0.35,
        transparent: true,
        opacity: 0.32,
        roughness: 0.6,
        depthWrite: false,
      });
    this.depletionLeft = new THREE.Mesh(unitBox, depMat());
    this.depletionRight = new THREE.Mesh(unitBox, depMat());

    // Wedge depletion geometry for JFET / MESFET / MOSFET
    this.depletionWedge = new THREE.Mesh(
      new THREE.BoxGeometry(3.6, 1.0, this.halfZ * 1.92, 24, 1, 1),
      depMat()
    );
    this.depletionWedgeBasePos = new Float32Array(
      this.depletionWedge.geometry.attributes.position.array
    );
    this.bottomDepletionWedge = new THREE.Mesh(
      new THREE.BoxGeometry(3.6, 1.0, this.halfZ * 1.92, 24, 1, 1),
      depMat()
    );
    this.bottomDepletionWedgeBasePos = new Float32Array(
      this.bottomDepletionWedge.geometry.attributes.position.array
    );
    this.bottomDepletionWedge.visible = false;

    // Frosted Quartz SiO2 layer
    this.oxideMesh = new THREE.Mesh(
      unitBox,
      new THREE.MeshPhysicalMaterial({
        color: 0xd8cfc2,
        emissive: 0x3a362e,
        emissiveIntensity: 0.18,
        roughness: 0.28,
        metalness: 0.05,
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
      })
    );
    this.oxideEdge = new THREE.LineSegments(
      new THREE.EdgesGeometry(unitBox),
      new THREE.LineBasicMaterial({ color: 0xece6d8, transparent: true, opacity: 0.5 })
    );
    this.oxideMesh.add(this.oxideEdge);

    // Vertical penetrating E-field spears inside SiO2 (shows field crossing insulator while carriers stop)
    this.oxideFieldSpears = new THREE.Group();
    for (let k = -3; k <= 3; k++) {
      const spear = new THREE.ArrowHelper(
        new THREE.Vector3(0, -1, 0),
        new THREE.Vector3(k * 0.52, this.halfY + 0.25, 0),
        0.24,
        0xc7d3bf,
        0.09,
        0.055
      );
      this.oxideFieldSpears.add(spear);
    }

    // Top Gate (P+ / Schottky / MOS metal)
    this.topGateMesh = new THREE.Mesh(
      unitBox,
      new THREE.MeshStandardMaterial({
        color: 0xd4af7a,
        roughness: 0.28,
        metalness: 0.72,
        transparent: true,
        opacity: 0.9,
      })
    );
    this.bottomGateMesh = new THREE.Mesh(
      unitBox,
      new THREE.MeshStandardMaterial({
        color: 0x88769e,
        roughness: 0.35,
        metalness: 0.22,
        transparent: true,
        opacity: 0.85,
      })
    );
    this.bottomGateMesh.visible = false;

    // N+ Source & Drain pockets for MOSFET
    const sdMat = new THREE.MeshStandardMaterial({
      color: 0x4c6b5e,
      emissive: 0x1d3b31,
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0.68,
      roughness: 0.35,
    });
    this.sourcePocket = new THREE.Mesh(unitBox, sdMat);
    this.drainPocket = new THREE.Mesh(unitBox, sdMat);

    // Tapered inversion electron ribbon (32 X segments for smooth pinch-off taper)
    this.inversionGeo = new THREE.BoxGeometry(4.0, 0.22, this.halfZ * 1.85, 32, 1, 1);
    this.inversionBasePos = new Float32Array(this.inversionGeo.attributes.position.array);
    this.inversionMesh = new THREE.Mesh(
      this.inversionGeo,
      new THREE.MeshStandardMaterial({
        color: 0xf4b860,
        emissive: 0xd98424,
        emissiveIntensity: 1.05,
        transparent: true,
        opacity: 0.82,
        roughness: 0.25,
      })
    );

    // Left / Right brushed champagne gold terminals
    const contactMat = new THREE.MeshStandardMaterial({
      color: 0xd4af7a,
      roughness: 0.32,
      metalness: 0.78,
    });
    this.leftContact = new THREE.Mesh(unitBox, contactMat);
    this.rightContact = new THREE.Mesh(unitBox, contactMat);

    // Current flow stream dots along wafer & terminals
    this.streamDots = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.055, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xf4b860 }),
      40
    );
    for (let i = 0; i < 40; i++) {
      this.streamPhases.push(i / 40);
    }

    this.group.add(
      this.leftBlock,
      this.midBlock,
      this.rightBlock,
      this.waferWire,
      this.cutFaceRim,
      this.depletionLeft,
      this.depletionRight,
      this.depletionWedge,
      this.bottomDepletionWedge,
      this.sourcePocket,
      this.drainPocket,
      this.inversionMesh,
      this.oxideMesh,
      this.oxideFieldSpears,
      this.topGateMesh,
      this.bottomGateMesh,
      this.leftContact,
      this.rightContact,
      this.streamDots
    );
  }

  update(
    dt: number,
    snap: PhysicsSnapshot,
    zCut: number,
    highlightedTarget: string | null,
    macroVisible: boolean,
    macroBodyFade = 1
  ): void {
    this.group.visible = macroVisible && macroBodyFade >= 0.02;
    if (!this.group.visible) return;

    const theme = getThemeTokens(snap.photo.lampOn);
    const roleHex = getRoleHex(snap.photo.lampOn);

    const cfg = getStageConfig(snap.stage);
    const target: WaferMorphTarget = cfg.morph;
    const lerpRate = Math.min(1, dt * 6.5);

    const targetMidStart = target.midStartU;
    // Dynamic BJT physical base width during squeeze (PN->BJT growth & Wb_um slider)
    const targetMidEnd =
      snap.stage === 'bjt' && snap.bjt
        ? -0.22 + 0.22 + Math.min(0.48, snap.bjt.Wb_um * 0.032)
        : target.midEndU;
    this.curMidStart += (targetMidStart - this.curMidStart) * lerpRate;
    this.curMidEnd += (targetMidEnd - this.curMidEnd) * lerpRate;
    const oxideGrowP = snap.contact.oxideGrowP ?? 1;
    const sdImplantP = snap.contact.sdImplantP ?? 1;
    const targetOxH = target.hasTopOxide
      ? (0.08 + Math.min(0.28, (snap.mos?.tox_nm ?? 12) * 0.007)) * (0.25 + 0.75 * oxideGrowP)
      : 0;
    this.curOxideH += (targetOxH - this.curOxideH) * lerpRate;
    this.curGateOp += ((target.topGateKind !== 'none' ? 1 : 0) - this.curGateOp) * lerpRate;
    this.curSdScale += ((target.hasSourceDrain ? sdImplantP : 0) - this.curSdScale) * lerpRate;

    const dopingZoneColor =
      snap.stage === 'doping'
        ? ZONE_COLORS[
            snap.eq.materialType === 'p' ? 'p' : snap.eq.materialType === 'n' ? 'n' : 'intrinsic'
          ]
        : null;
    this.curLeftColor.lerp(dopingZoneColor ?? ZONE_COLORS[target.leftKind], lerpRate);
    this.curMidColor.lerp(
      dopingZoneColor ?? ZONE_COLORS[target.midKind === 'none' ? target.leftKind : target.midKind],
      lerpRate
    );
    this.curRightColor.lerp(dopingZoneColor ?? ZONE_COLORS[target.rightKind], lerpRate);

    const gateHex =
      target.topGateKind === 'p+-gate'
        ? roleHex.acceptor
        : roleHex.fermi;
    this.curGateColor.lerp(new THREE.Color(gateHex), lerpRate);

    // Z cutaway depth: shrinks front-most Z extent cleanly
    const zFull = this.halfZ * 2;
    const zCutLen = Math.max(0.28, zFull * (1 - 0.72 * zCut));
    const zCenter = -0.5 * (zFull - zCutLen);

    // Position Left / Mid / Right wafer blocks along X [-halfX, halfX] with contact gap separation
    const gapShift = snap.contact.gapNorm * 0.65;
    const colGapShift = snap.stage === 'bjt' ? (snap.contact.collectorGapNorm ?? 0) * 0.85 : 0;
    const xL = -this.halfX - gapShift;
    const xM1 = this.curMidStart * this.halfX - (target.midKind === 'none' ? gapShift : 0);
    const xM2 = this.curMidEnd * this.halfX + (target.midKind === 'none' ? gapShift : 0);
    const xR = this.halfX + gapShift + colGapShift;

    const placeBlock = (mesh: THREE.Mesh, x0: number, x1: number, col: THREE.Color) => {
      const w = Math.max(0.01, x1 - x0);
      mesh.position.set(0.5 * (x0 + x1), 0, zCenter);
      mesh.scale.set(w, this.halfY * 2, zCutLen);
      mesh.visible = w > 0.04;
      const mat = mesh.material as THREE.MeshPhysicalMaterial;
      mat.color.copy(col);
      mat.opacity =
        (target.leftKind === 'metal' && mesh === this.leftBlock ? 0.68 : theme.waferOpacity) * macroBodyFade;
      mat.metalness = target.leftKind === 'metal' && mesh === this.leftBlock ? 0.55 : 0.12;
    };

    placeBlock(this.leftBlock, xL, xM1, this.curLeftColor);
    placeBlock(this.midBlock, xM1, xM2, this.curMidColor);
    placeBlock(this.rightBlock, xM2 + colGapShift, xR, this.curRightColor);

    this.waferWire.visible = gapShift < 0.04 && colGapShift < 0.04;
    this.waferWire.position.set(0, 0, zCenter);
    this.waferWire.scale.set(1, 1, zCutLen / zFull);
    (this.waferWire.material as THREE.LineBasicMaterial).color.setHex(theme.structHex);
    (this.waferWire.material as THREE.LineBasicMaterial).opacity = 0.28 * macroBodyFade;

    const showRim = zCut > 0.02 && gapShift < 0.04 && colGapShift < 0.04;
    this.cutFaceRim.visible = showRim;
    if (showRim) {
      this.cutFaceRim.position.set(0, 0, zCenter + zCutLen * 0.5 + 0.008);
      (this.cutFaceRim.material as THREE.LineBasicMaterial).color.setHex(roleHex.electron);
      (this.cutFaceRim.material as THREE.LineBasicMaterial).opacity =
        0.68 * Math.min(1, zCut / 0.12) * macroBodyFade;
    }

    // Terminals
    const termH = this.halfY * 1.65;
    this.leftContact.position.set(-this.halfX - gapShift - 0.1, 0, zCenter);
    this.leftContact.scale.set(0.18, termH, zCutLen * 0.9);
    (this.leftContact.material as THREE.MeshStandardMaterial).color.setHex(roleHex.fermi);
    this.leftContact.visible =
      macroBodyFade >= 0.22 && snap.stage !== 'lattice' && snap.stage !== 'doping' && snap.stage !== 'mos';

    this.rightContact.position.set(this.halfX + gapShift + colGapShift + 0.1, 0, zCenter);
    this.rightContact.scale.set(0.18, termH, zCutLen * 0.9);
    this.rightContact.visible = this.leftContact.visible;

    // SiO2 layer on top surface (lowers onto surface during MOS growth) + penetrating vertical field spears
    const oxDrop = (1 - oxideGrowP) * 0.45;
    this.oxideMesh.visible = this.curOxideH > 0.012;
    this.oxideFieldSpears.visible = this.oxideMesh.visible && Math.abs(snap.mos?.Vox ?? 0) > 0.06;
    if (this.oxideMesh.visible) {
      this.oxideMesh.position.set(0, this.halfY + this.curOxideH * 0.5 + oxDrop, zCenter);
      this.oxideMesh.scale.set(this.halfX * 1.32, this.curOxideH, zCutLen * 0.96);
      const oxMat = this.oxideMesh.material as THREE.MeshPhysicalMaterial;
      oxMat.color.setHex(theme.structHex);
      oxMat.opacity = 0.42 * macroBodyFade;
      oxMat.emissiveIntensity = (highlightedTarget === 'oxide-layer' ? 0.35 : 0.1) * theme.emissiveScale;
      (this.oxideEdge.material as THREE.LineBasicMaterial).color.setHex(theme.structHex);
      (this.oxideEdge.material as THREE.LineBasicMaterial).opacity = 0.36 * macroBodyFade;

      if (this.oxideFieldSpears.visible) {
        const vox = snap.mos?.Vox ?? 0;
        const dir = new THREE.Vector3(0, vox >= 0 ? -1 : 1, 0);
        const len = Math.max(0.14, this.curOxideH * 1.35);
        this.oxideFieldSpears.children.forEach((c) => {
          if (c instanceof THREE.ArrowHelper) {
            c.position.y = vox >= 0 ? this.halfY + this.curOxideH + 0.04 : this.halfY - 0.02;
            c.position.z = zCenter;
            c.setDirection(dir);
            c.setLength(len, 0.08, 0.05);
          }
        });
      }
    }

    // Top Gate
    this.topGateMesh.visible = this.curGateOp > 0.04;
    if (this.topGateMesh.visible) {
      const gateH = 0.24;
      const baseY = this.halfY + this.curOxideH + oxDrop;
      this.topGateMesh.position.set(0, baseY + gateH * 0.5, zCenter);
      this.topGateMesh.scale.set(this.halfX * 1.24, gateH, zCutLen * 0.92);
      const gMat = this.topGateMesh.material as THREE.MeshStandardMaterial;
      gMat.color.copy(this.curGateColor);
      gMat.opacity = 0.85 * this.curGateOp * macroBodyFade;
    }
    // Symmetric bottom P+ gate visible ONLY on double-gate JFET (factor 2), hidden on single-gate MESFET (factor 1)!
    this.bottomGateMesh.visible = snap.stage === 'jfet' && this.curGateOp > 0.04;
    if (this.bottomGateMesh.visible) {
      const gateH = 0.22;
      this.bottomGateMesh.position.set(0, -this.halfY - gateH * 0.5, zCenter);
      this.bottomGateMesh.scale.set(this.halfX * 1.24, gateH, zCutLen * 0.92);
      const bgMat = this.bottomGateMesh.material as THREE.MeshStandardMaterial;
      bgMat.color.setHex(roleHex.acceptor);
      bgMat.opacity = 0.85 * this.curGateOp * macroBodyFade;
    }

    // N+ Source / Drain Pockets
    this.sourcePocket.visible = this.curSdScale > 0.04;
    this.drainPocket.visible = this.curSdScale > 0.04;
    if (this.sourcePocket.visible) {
      const sdMat = this.sourcePocket.material as THREE.MeshStandardMaterial;
      sdMat.color.setHex(roleHex.donor);
      sdMat.emissive.setHex(roleHex.donor);
      sdMat.emissiveIntensity = 0.25 * theme.emissiveScale;
      sdMat.opacity = 0.56 * macroBodyFade;
      const pocketW = 1.05;
      const pocketH = 0.72 * this.curSdScale;
      const pocketY = this.halfY - pocketH * 0.5;
      this.sourcePocket.position.set(-this.halfX + pocketW * 0.5, pocketY, zCenter);
      this.sourcePocket.scale.set(pocketW, pocketH, zCutLen * 0.98);
      this.drainPocket.position.set(this.halfX - pocketW * 0.5, pocketY, zCenter);
      this.drainPocket.scale.set(pocketW, pocketH, zCutLen * 0.98);
    }

    // Depletion shells
    this.depletionLeft.visible = false;
    this.depletionRight.visible = false;
    this.depletionWedge.visible = false;
    this.bottomDepletionWedge.visible = false;
    const depEmissive = (highlightedTarget === 'depletion-zone' ? 0.45 : 0.18) * theme.emissiveScale;
    for (const dm of [this.depletionLeft, this.depletionRight, this.depletionWedge, this.bottomDepletionWedge]) {
      const mat = dm.material as THREE.MeshStandardMaterial;
      mat.color.setHex(roleHex.acceptor);
      mat.emissive.setHex(roleHex.acceptor);
      mat.emissiveIntensity = depEmissive;
      const wedge = dm === this.depletionWedge || dm === this.bottomDepletionWedge;
      mat.opacity = (wedge ? 0.49 : 0.32) * macroBodyFade;
    }

    const contactSqrt =
      snap.stage === 'pn' || snap.stage === 'ms'
        ? snap.contact.gapNorm > 0.001
          ? 0
          : Math.sqrt(Math.max(0, (snap.contact.progress - 0.35) / 0.65))
        : 1;

    if ((snap.stage === 'pn' || snap.stage === 'solar') && snap.pn) {
      if (contactSqrt > 0.01) {
        const wVis = Math.max(0.06, Math.min(2.6, snap.pn.W_um * 0.85 * contactSqrt));
        const xpRatio = snap.pn.xp_um / Math.max(1e-4, snap.pn.W_um);
        const xCenter = (0.5 - xpRatio) * wVis;
        this.depletionLeft.visible = true;
        this.depletionLeft.position.set(xCenter, 0, zCenter);
        this.depletionLeft.scale.set(wVis, this.halfY * 1.96, zCutLen * 0.96);
      }
    } else if (snap.stage === 'bjt' && snap.bjt) {
      this.depletionLeft.visible = true;
      this.depletionLeft.position.set(xM1, 0, zCenter);
      this.depletionLeft.scale.set(0.24, this.halfY * 1.96, zCutLen * 0.96);

      if ((snap.contact.collectorGapNorm ?? 0) <= 0.02) {
        const wCol = 0.35 + Math.min(0.95, Math.max(0, snap.bjt.Vcb) * 0.14);
        this.depletionRight.visible = true;
        this.depletionRight.position.set(xM2 + wCol * 0.15, 0, zCenter);
        this.depletionRight.scale.set(wCol, this.halfY * 1.96, zCutLen * 0.96);
      }
    } else if (snap.stage === 'ms' && snap.ms && snap.ms.W_um > 0.005) {
      if (contactSqrt > 0.01) {
        const wVis = Math.max(0.05, Math.min(2.4, snap.ms.W_um * 1.6 * contactSqrt));
        this.depletionLeft.visible = true;
        this.depletionLeft.position.set(wVis * 0.5, 0, zCenter);
        this.depletionLeft.scale.set(wVis, this.halfY * 1.96, zCutLen * 0.96);
      }
    } else if ((snap.stage === 'jfet' || snap.stage === 'mesfet') && snap.fet) {
      const isDoubleGate = snap.fet.gateStructure === 'double-gate';
      this.depletionWedge.visible = true;
      this.bottomDepletionWedge.visible = isDoubleGate;
      const posAttr = this.depletionWedge.geometry.attributes.position as THREE.BufferAttribute;
      const fet = snap.fet;
      for (let i = 0; i < posAttr.count; i++) {
        const vx = this.depletionWedgeBasePos[i * 3];
        const u = Math.max(-1, Math.min(1, vx / 1.8));
        const idx = Math.round(((u + 1) * 0.5) * (fet.channelOpenRatio.length - 1));
        const depFrac = 1 - fet.channelOpenRatio[idx];
        const isBottom = this.depletionWedgeBasePos[i * 3 + 1] < 0;
        const targetH = Math.max(0.08, depFrac * (isDoubleGate ? 0.90 : 1.75));
        posAttr.setY(i, isBottom ? this.halfY - targetH : this.halfY);
      }
      posAttr.needsUpdate = true;
      this.depletionWedge.position.set(0, 0, zCenter);
      this.depletionWedge.scale.set(1.08, 1, zCutLen / zFull);

      if (isDoubleGate) {
        const bPos = this.bottomDepletionWedge.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < bPos.count; i++) {
          const vx = this.bottomDepletionWedgeBasePos[i * 3];
          const u = Math.max(-1, Math.min(1, vx / 1.8));
          const idx = Math.round(((u + 1) * 0.5) * (fet.channelOpenRatio.length - 1));
          const depFrac = 1 - fet.channelOpenRatio[idx];
          const isTop = this.bottomDepletionWedgeBasePos[i * 3 + 1] > 0;
          const targetH = Math.max(0.08, depFrac * 0.90);
          bPos.setY(i, isTop ? -this.halfY + targetH : -this.halfY);
        }
        bPos.needsUpdate = true;
        this.bottomDepletionWedge.position.set(0, 0, zCenter);
        this.bottomDepletionWedge.scale.set(1.08, 1, zCutLen / zFull);
      }
    } else if (snap.stage === 'mos' && snap.mos && snap.mos.psiS > 0.04) {
      this.bottomDepletionWedge.visible = false;
      const depH = Math.max(0.12, Math.min(1.45, snap.mos.xd_um * 1.3));
      this.depletionLeft.visible = true;
      this.depletionLeft.position.set(0, this.halfY - depH * 0.5, zCenter);
      this.depletionLeft.scale.set(this.halfX * 1.28, depH, zCutLen * 0.94);
    } else if (snap.stage === 'mosfet' && snap.mosfet) {
      this.depletionWedge.visible = true;
      const posAttr = this.depletionWedge.geometry.attributes.position as THREE.BufferAttribute;
      const mf = snap.mosfet;
      for (let i = 0; i < posAttr.count; i++) {
        const vx = this.depletionWedgeBasePos[i * 3];
        const u = Math.max(-1, Math.min(1, vx / 1.8));
        const idx = Math.round(((u + 1) * 0.5) * (mf.xdNorm.length - 1));
        const dScale = mf.xdNorm[idx];
        const isBottom = this.depletionWedgeBasePos[i * 3 + 1] < 0;
        posAttr.setY(i, isBottom ? this.halfY - Math.max(0.18, 0.58 * dScale) : this.halfY);
      }
      posAttr.needsUpdate = true;
      this.depletionWedge.position.set(0, 0, zCenter);
      this.depletionWedge.scale.set(1.18, 1, zCutLen / zFull);
    }

    // Tapered 3D Inversion Electron Sheet (MOS strong inversion & MOSFET channel bridge!)
    const showMosInv = snap.stage === 'mos' && snap.mos && snap.mos.regime === 'strong-inversion';
    const showMosfetInv = snap.stage === 'mosfet' && snap.mosfet && snap.mosfet.Vgs > snap.mosfet.Vt;
    this.inversionMesh.visible = Boolean(showMosInv || showMosfetInv);
    if (this.inversionMesh.visible) {
      const posAttr = this.inversionGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < posAttr.count; i++) {
        const bx = this.inversionBasePos[i * 3];
        const by = this.inversionBasePos[i * 3 + 1];
        const bz = this.inversionBasePos[i * 3 + 2];
        let thickness = 0.16;
        if (showMosfetInv && snap.mosfet) {
          const u = Math.max(-1, Math.min(1, bx / 2.0));
          const idx = Math.round(((u + 1) * 0.5) * (snap.mosfet.qnSheetNorm.length - 1));
          thickness = Math.max(0.008, 0.24 * snap.mosfet.qnSheetNorm[idx]);
        } else if (showMosInv && snap.mos) {
          thickness = Math.min(0.24, 0.06 + Math.abs(snap.mos.Qn_uCcm2) * 0.22);
        }
        // Keep top glued to Si/SiO2 interface (local y=0) and taper downward
        const ny = by >= 0 ? 0 : -thickness;
        posAttr.setXYZ(i, bx, ny, bz);
      }
      posAttr.needsUpdate = true;
      this.inversionMesh.position.set(0, this.halfY - 0.01, zCenter);
      this.inversionMesh.scale.set(1.06, 1, zCutLen / zFull);
      const invMat = this.inversionMesh.material as THREE.MeshStandardMaterial;
      invMat.color.setHex(roleHex.electron);
      invMat.emissive.setHex(roleHex.electron);
      invMat.emissiveIntensity = (highlightedTarget === 'inversion-sheet' ? 0.85 : 0.45) * theme.emissiveScale;
      invMat.opacity = 0.72 * macroBodyFade;
    }

    // Current flow stream dots along device
    let flowSpeed = 0;
    if (snap.stage === 'solar' && snap.solar) flowSpeed = Math.max(-2.2, Math.min(2.2, Math.tanh(snap.solar.J_mAcm2 / 15) * 1.9));
    else if (snap.stage === 'pn' && snap.pn) flowSpeed = Math.max(-1.5, Math.min(2.5, Math.tanh(snap.pn.J_mAcm2 / 15) * 1.8));
    else if (snap.stage === 'bjt' && snap.bjt) flowSpeed = Math.min(2.8, snap.bjt.Ic_mA * 0.35);
    else if (snap.stage === 'ms' && snap.ms) flowSpeed = Math.max(-1.5, Math.min(2.5, Math.tanh(snap.ms.J_mAcm2 / 20) * 1.8));
    else if (snap.fet) flowSpeed = Math.min(2.6, snap.fet.Id_mA * 0.14);
    else if (snap.mosfet) flowSpeed = Math.min(2.8, snap.mosfet.Id_mA * 0.35);
    else if (snap.stage === 'transport') flowSpeed = -snap.transport.Efield[60] / 350;

    const isMsTunneling =
      snap.stage === 'ms' && Boolean(snap.ms && snap.ms.tunnelingFactor > 0.25 && snap.contact.gapNorm <= 0.001);
    const showStream = macroBodyFade >= 0.22 && (Math.abs(flowSpeed) > 0.04 || isMsTunneling);
    (this.streamDots.material as THREE.MeshBasicMaterial).color.setHex(roleHex.electron);
    this.streamDots.visible = showStream;
    if (showStream) {
      for (let i = 0; i < this.streamPhases.length; i++) {
        if (isMsTunneling && i % 2 === 0) {
          // Bidirectional high-frequency quantum tunneling through narrowed MS barrier
          const dirSign = i % 4 === 0 ? 1 : -1;
          this.streamPhases[i] = (this.streamPhases[i] + dt * dirSign * (1.2 + (snap.ms?.tunnelingFactor ?? 0.5) * 1.6) + 10) % 1;
          const t = this.streamPhases[i];
          const x = -0.48 + t * 1.02;
          const lane = ((i >> 1) % 4) - 1.5;
          const y = lane * 0.24;
          const z = zCenter + ((i % 3) - 1) * 0.2 * (zCutLen / zFull);
          this.dummy.position.set(x, y, z);
          this.dummy.scale.setScalar(highlightedTarget === 'tunnel-barrier' || highlightedTarget === 'current-stream' ? 1.5 : 1.05);
        } else {
          this.streamPhases[i] = (this.streamPhases[i] + dt * flowSpeed * 0.35 + 10) % 1;
          const t = this.streamPhases[i];
          const x = -this.halfX + t * this.halfX * 2;
          const lane = (i % 4) - 1.5;
          const y = snap.stage === 'mosfet' ? this.halfY - 0.12 - (i % 2) * 0.08 : lane * 0.28;
          const z = zCenter + ((i % 3) - 1) * 0.22 * (zCutLen / zFull);
          this.dummy.position.set(x, y, z);
          this.dummy.scale.setScalar(highlightedTarget === 'current-stream' ? 1.45 : 0.9);
        }
        this.dummy.updateMatrix();
        this.streamDots.setMatrixAt(i, this.dummy.matrix);
      }
      this.streamDots.instanceMatrix.needsUpdate = true;
    }
  }
}
