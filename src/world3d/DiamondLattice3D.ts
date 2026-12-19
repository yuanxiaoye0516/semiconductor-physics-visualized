import * as THREE from 'three';
import type { PhysicsSnapshot } from '../physics/snapshot';
import { getRoleHex, getThemeTokens } from '../theme/palette';

interface BondPair {
  a: number;
  b: number;
}

/**
 * Exact 2x2x2 Diamond Cubic Silicon supercell (8-atom conventional unit cell basis,
 * 109.47° tetrahedral sp3 covalent bonds) with live phonon vibration, substitutional P+/B-
 * doping, bond-hopping holes, and local field response at probe x0.
 */
export class DiamondLattice3D {
  readonly group = new THREE.Group();
  private basePositions: THREE.Vector3[] = [];
  private livePositions: THREE.Vector3[] = [];
  private bonds: BondPair[] = [];
  private centralAtomIdx = 0;

  private atomMesh: THREE.InstancedMesh;
  private bondMesh: THREE.InstancedMesh;
  private impurityMesh: THREE.Mesh;
  private holeRingMesh: THREE.Mesh;
  private relayElectronMesh: THREE.Mesh;
  private freeElectronsMesh: THREE.InstancedMesh;
  private bondFlashesMesh: THREE.InstancedMesh;
  private eFieldArrows: THREE.Group;

  private dummy = new THREE.Object3D();
  private upVec = new THREE.Vector3(0, 1, 0);
  private tmpDir = new THREE.Vector3();
  private tmpMid = new THREE.Vector3();
  private tmpQuat = new THREE.Quaternion();

  private freeElectronState: { pos: THREE.Vector3; vel: THREE.Vector3 }[] = [];
  private holeBondIdx = 0;
  private holeHopTimer = 0;

  constructor() {
    const a = 1.45; // world units per conventional cell
    const fccOffsets = [
      [0, 0, 0],
      [0, 0.5, 0.5],
      [0.5, 0, 0.5],
      [0.5, 0.5, 0],
    ];
    const basis = [
      [0, 0, 0],
      [0.25, 0.25, 0.25],
    ];

    // Generate 2x2x2 supercell centered around origin
    for (let ix = 0; ix < 2; ix++) {
      for (let iy = 0; iy < 2; iy++) {
        for (let iz = 0; iz < 2; iz++) {
          for (const f of fccOffsets) {
            for (const b of basis) {
              const x = (ix + f[0] + b[0] - 1.0) * a;
              const y = (iy + f[1] + b[1] - 1.0) * a;
              const z = (iz + f[2] + b[2] - 1.0) * a;
              // Trim outer corners slightly to form a balanced crystalline cluster
              if (Math.abs(x) <= a * 0.92 && Math.abs(y) <= a * 0.92 && Math.abs(z) <= a * 0.92) {
                this.basePositions.push(new THREE.Vector3(x, y, z));
                this.livePositions.push(new THREE.Vector3(x, y, z));
              }
            }
          }
        }
      }
    }

    // Find central atom closest to (0,0,0)
    let bestDist = Infinity;
    this.basePositions.forEach((p, idx) => {
      const d = p.length();
      if (d < bestDist) {
        bestDist = d;
        this.centralAtomIdx = idx;
      }
    });

    // Nearest-neighbor distance in diamond lattice = sqrt(3)/4 * a
    const nnDist = (Math.sqrt(3) / 4) * a;
    for (let i = 0; i < this.basePositions.length; i++) {
      for (let j = i + 1; j < this.basePositions.length; j++) {
        const d = this.basePositions[i].distanceTo(this.basePositions[j]);
        if (Math.abs(d - nnDist) < 0.08 * a) {
          this.bonds.push({ a: i, b: j });
        }
      }
    }

    const atomGeo = new THREE.SphereGeometry(0.11, 20, 16);
    const atomMat = new THREE.MeshStandardMaterial({
      color: 0x9aa4b4,
      roughness: 0.35,
      metalness: 0.25,
    });
    this.atomMesh = new THREE.InstancedMesh(atomGeo, atomMat, this.basePositions.length);

    const bondGeo = new THREE.CylinderGeometry(0.024, 0.024, 1, 10);
    const bondMat = new THREE.MeshStandardMaterial({
      color: 0xd8cfc2,
      roughness: 0.5,
      metalness: 0.1,
      transparent: true,
      opacity: 0.62,
    });
    this.bondMesh = new THREE.InstancedMesh(bondGeo, bondMat, Math.max(1, this.bonds.length));

    // Impurity highlight halo at central atom
    this.impurityMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.145, 22, 18),
      new THREE.MeshStandardMaterial({
        color: 0x5ab89d,
        emissive: 0x265445,
        emissiveIntensity: 0.7,
        roughness: 0.3,
      })
    );

    // Terracotta hole ring orbiting/hopping on covalent bond + counter-hopping covalent relay electron
    const initRole = getRoleHex(false);
    this.holeRingMesh = new THREE.Mesh(
      new THREE.TorusGeometry(0.075, 0.02, 12, 24),
      new THREE.MeshStandardMaterial({
        color: initRole.hole,
        emissive: initRole.hole,
        emissiveIntensity: 0.45,
        roughness: 0.34,
      })
    );
    this.relayElectronMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.044, 12, 10),
      new THREE.MeshStandardMaterial({
        color: initRole.electron,
        emissive: initRole.electron,
        emissiveIntensity: 0.45,
        roughness: 0.3,
      })
    );

    // Interstitial free electrons (up to 18)
    const eGeo = new THREE.SphereGeometry(0.048, 14, 12);
    const eMat = new THREE.MeshStandardMaterial({
      color: 0xf4b860,
      emissive: 0xc97b1c,
      emissiveIntensity: 1.1,
      roughness: 0.2,
    });
    this.freeElectronsMesh = new THREE.InstancedMesh(eGeo, eMat, 18);
    for (let i = 0; i < 18; i++) {
      this.freeElectronState.push({
        pos: new THREE.Vector3((Math.random() - 0.5) * 2.1, (Math.random() - 0.5) * 2.1, (Math.random() - 0.5) * 2.1),
        vel: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
      });
    }

    // Optical/thermal bond excitation flashes
    this.bondFlashesMesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.06, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xf4b860, transparent: true, opacity: 0.85 }),
      6
    );

    // Local electric field indicator arrows inside lattice
    this.eFieldArrows = new THREE.Group();
    const arrowColor = 0xc7d3bf;
    for (let k = -1; k <= 1; k++) {
      const arr = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, k * 0.65, -0.95), 0.75, arrowColor, 0.16, 0.09);
      this.eFieldArrows.add(arr);
    }

    this.group.add(
      this.atomMesh,
      this.bondMesh,
      this.impurityMesh,
      this.holeRingMesh,
      this.relayElectronMesh,
      this.freeElectronsMesh,
      this.bondFlashesMesh,
      this.eFieldArrows
    );
    this.group.visible = false;
  }

  update(
    dt: number,
    time: number,
    snap: PhysicsSnapshot,
    highlightedTarget: string | null,
    lampOn = false
  ): void {
    if (!this.group.visible) return;

    const theme = getThemeTokens(lampOn);
    const T = snap.eq.T;
    const spacing = snap.stage === 'lattice' ? snap.atomSpacing : 1.0;
    const vibAmp = 0.014 * Math.sqrt(Math.max(20, T) / 300) * (highlightedTarget === 'lattice-vibration' ? 1.8 : 1.0);
    const kind = snap.probe.regionKind;

    // Update theme-responsive materials
    const roleHex = getRoleHex(lampOn);
    const bMat = this.bondMesh.material as THREE.MeshStandardMaterial;
    bMat.color.setHex(theme.structHex);
    bMat.opacity = Math.max(0.06, (lampOn ? 0.52 : 0.62) * (1 - Math.max(0, (spacing - 1.25) / 0.95)));
    const hMat = this.holeRingMesh.material as THREE.MeshStandardMaterial;
    hMat.color.setHex(roleHex.hole);
    hMat.emissive.setHex(roleHex.hole);
    hMat.emissiveIntensity = 0.5 * theme.emissiveScale;
    const rMat = this.relayElectronMesh.material as THREE.MeshStandardMaterial;
    rMat.color.setHex(roleHex.electron);
    rMat.emissive.setHex(roleHex.electron);
    rMat.emissiveIntensity = 0.45 * theme.emissiveScale;
    const feMat = this.freeElectronsMesh.material as THREE.MeshStandardMaterial;
    feMat.color.setHex(roleHex.electron);
    feMat.emissive.setHex(roleHex.electron);
    feMat.emissiveIntensity = 0.55 * theme.emissiveScale;
    (this.bondFlashesMesh.material as THREE.MeshBasicMaterial).color.setHex(roleHex.electron);
    (this.impurityMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.45 * theme.emissiveScale;

    // 1. Update thermally vibrating Si atoms (scaled by interatomic spacing r/r0)
    for (let i = 0; i < this.basePositions.length; i++) {
      const b = this.basePositions[i];
      const phase = i * 1.73 + time * (4.0 + (T / 300) * 3.5);
      const dx = Math.sin(phase) * vibAmp;
      const dy = Math.cos(phase * 1.31) * vibAmp;
      const dz = Math.sin(phase * 0.87 + 1.2) * vibAmp;
      this.livePositions[i].set(b.x * spacing + dx, b.y * spacing + dy, b.z * spacing + dz);

      this.dummy.position.copy(this.livePositions[i]);
      const isCentral = i === this.centralAtomIdx && kind !== 'intrinsic';
      this.dummy.scale.setScalar(isCentral ? 0.001 : 1.0);
      this.dummy.updateMatrix();
      this.atomMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.atomMesh.instanceMatrix.needsUpdate = true;

    // 2. Central substitutional impurity atom
    const centerPos = this.livePositions[this.centralAtomIdx];
    this.impurityMesh.position.copy(centerPos);
    const impMat = this.impurityMesh.material as THREE.MeshStandardMaterial;
    if (kind === 'intrinsic' || kind === 'oxide' || kind === 'metal') {
      this.impurityMesh.visible = false;
    } else if (kind === 'p-neutral' || kind === 'inversion') {
      this.impurityMesh.visible = true;
      impMat.color.setHex(roleHex.acceptor); // Boron B-
      impMat.emissive.setHex(roleHex.acceptor);
    } else {
      this.impurityMesh.visible = true;
      impMat.color.setHex(roleHex.donor); // Phosphorus P+
      impMat.emissive.setHex(roleHex.donor);
    }

    // 3. Update sp3 covalent bonds
    for (let i = 0; i < this.bonds.length; i++) {
      const pair = this.bonds[i];
      const pa = this.livePositions[pair.a];
      const pb = this.livePositions[pair.b];
      this.tmpMid.addVectors(pa, pb).multiplyScalar(0.5);
      this.tmpDir.subVectors(pb, pa);
      const len = this.tmpDir.length();
      this.tmpDir.normalize();
      this.tmpQuat.setFromUnitVectors(this.upVec, this.tmpDir);

      this.dummy.position.copy(this.tmpMid);
      this.dummy.quaternion.copy(this.tmpQuat);
      this.dummy.scale.set(1, len, 1);
      this.dummy.updateMatrix();
      this.bondMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.bondMesh.instanceMatrix.needsUpdate = true;

    // 4. Valence-bond hopping hole + opposite-direction covalent electron relay bead
    const isFrozenIntrinsic = kind === 'intrinsic' && T < 85 && !snap.photo.lampOn;
    const showHole =
      !isFrozenIntrinsic &&
      (kind === 'p-neutral' ||
        (kind === 'intrinsic' && (T > 340 || snap.photo.lampOn)) ||
        snap.probe.p_cm3 > snap.probe.n_cm3 * 0.2);
    this.holeRingMesh.visible = showHole && this.bonds.length > 0 && spacing < 1.75;
    this.relayElectronMesh.visible = this.holeRingMesh.visible;
    if (this.holeRingMesh.visible) {
      this.holeHopTimer += dt * (0.95 + Math.abs(snap.probe.Efield_Vcm) / 1400);
      if (this.holeHopTimer >= 1) {
        this.holeHopTimer = 0;
        this.holeBondIdx = (this.holeBondIdx + 7) % this.bonds.length;
      }
      const b = this.bonds[this.holeBondIdx];
      const pa = this.livePositions[b.a];
      const pb = this.livePositions[b.b];
      const hopU = 0.2 + 0.6 * (0.5 + 0.5 * Math.sin(time * 4.2));
      this.holeRingMesh.position.lerpVectors(pa, pb, hopU);
      this.holeRingMesh.lookAt(pa);
      // Covalent electron visibly slides in the opposite direction to fill the hole!
      this.relayElectronMesh.position.lerpVectors(pb, pa, hopU);
    }

    // 5. Interstitial free electrons (0 at ~0 K intrinsic insulator baseline!)
    let activeElectrons = 2;
    if (isFrozenIntrinsic) activeElectrons = 0;
    else if (kind === 'n-neutral' || kind === 'channel') activeElectrons = 10;
    else if (kind === 'inversion') activeElectrons = 16;
    else if (kind === 'depletion') activeElectrons = 1;
    else if (kind === 'intrinsic') activeElectrons = snap.photo.lampOn ? 7 : T > 380 ? 5 : 2;
    else if (kind === 'p-neutral') activeElectrons = snap.photo.lampOn ? 4 : 1;

    const driftX = -Math.max(-2.0, Math.min(2.0, snap.probe.Efield_Vcm / 3500));
    const thermalSpeed = 0.75 * Math.sqrt(T / 300);

    for (let i = 0; i < this.freeElectronState.length; i++) {
      const e = this.freeElectronState[i];
      if (i >= activeElectrons) {
        this.dummy.position.set(0, -99, 0);
        this.dummy.scale.setScalar(0.001);
        this.dummy.updateMatrix();
        this.freeElectronsMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      e.pos.x += (e.vel.x * thermalSpeed + driftX) * dt;
      e.pos.y += e.vel.y * thermalSpeed * dt;
      e.pos.z += e.vel.z * thermalSpeed * dt;
      if (Math.random() < 0.04) {
        e.vel.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      }
      const bound = 1.15;
      if (e.pos.x > bound) e.pos.x = -bound;
      if (e.pos.x < -bound) e.pos.x = bound;
      if (e.pos.y > bound) e.pos.y = -bound;
      if (e.pos.y < -bound) e.pos.y = bound;
      if (e.pos.z > bound) e.pos.z = -bound;
      if (e.pos.z < -bound) e.pos.z = bound;

      this.dummy.position.copy(e.pos);
      this.dummy.quaternion.identity();
      this.dummy.scale.setScalar(highlightedTarget === 'electrons' ? 1.35 : 1.0);
      this.dummy.updateMatrix();
      this.freeElectronsMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.freeElectronsMesh.instanceMatrix.needsUpdate = true;

    // 6. Bond breaking excitation flashes when temperature or light is high
    const flashActivity = snap.stage === 'recombination' ? 0.8 : Math.max(0, (T - 340) / 210);
    for (let i = 0; i < 6; i++) {
      if (flashActivity < 0.1 || this.bonds.length === 0) {
        this.dummy.scale.setScalar(0.001);
        this.dummy.updateMatrix();
        this.bondFlashesMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      const pulse = Math.max(0, Math.sin(time * 4.5 + i * 1.4));
      const b = this.bonds[(i * 11 + Math.floor(time * 2)) % this.bonds.length];
      this.dummy.position.lerpVectors(this.livePositions[b.a], this.livePositions[b.b], 0.5);
      this.dummy.scale.setScalar(pulse * 1.3 * flashActivity);
      this.dummy.updateMatrix();
      this.bondFlashesMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.bondFlashesMesh.instanceMatrix.needsUpdate = true;

    // 7. Local E-field indicator
    const eMag = Math.abs(snap.probe.Efield_Vcm);
    this.eFieldArrows.visible = eMag > 50;
    if (this.eFieldArrows.visible) {
      const dir = new THREE.Vector3(snap.probe.Efield_Vcm >= 0 ? 1 : -1, 0, 0);
      this.eFieldArrows.children.forEach((c) => {
        if (c instanceof THREE.ArrowHelper) {
          c.setDirection(dir);
        }
      });
    }
  }
}
