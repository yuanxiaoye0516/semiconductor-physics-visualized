import { Q_E, thermalVoltage } from './constants';
import { solveEquilibriumCarriers } from './silicon';

export interface TransportProfile {
  xUm: number[]; // spatial axis in micrometers [-L/2, L/2]
  u: number[]; // normalized axis [-1, 1]
  n: number[]; // cm^-3
  p: number[]; // cm^-3
  dnDx: number[]; // cm^-4
  dpDx: number[]; // cm^-4
  Sn: number[]; // cm^-2 s^-1 (electron diffusion flux)
  Sp: number[]; // cm^-2 s^-1 (hole diffusion flux)
  JnDiff: number[]; // A/cm^2
  JnDrift: number[]; // A/cm^2
  JpDiff: number[]; // A/cm^2
  JpDrift: number[]; // A/cm^2
  Jtotal: number[]; // A/cm^2
  Efield: number[]; // V/cm
  psi: number[]; // V
  ec: number[]; // eV
  ev: number[]; // eV
  ei: number[]; // eV
  efn: number[]; // eV
  efp: number[]; // eV
  Dn: number;
  Dp: number;
  muN: number;
  muP: number;
  LnUm: number;
  LpUm: number;
  tauN_us: number;
  selfConsistentEquilibrium: boolean;
}

export interface TransportInput {
  Nd: number;
  Na: number;
  T: number;
  Eext: number; // V/cm external electric field
  gradStrength: number; // 0..1 carrier/doping gradient strength
  lightFlux: number; // 0..1 optical generation on left side (u = -1)
  tauN_us: number; // minority/excess carrier lifetime in us
  equilibriumBalance: boolean; // If true: non-uniform doping self-built field balances diffusion (J_n = 0)
  samples?: number;
}

/**
 * Computes drift, diffusion (S_n, J_n_diff), Einstein-relation built-in field,
 * and steady-state generation-recombination continuity profile.
 */
export function solveTransport(input: TransportInput): TransportProfile {
  const N = input.samples ?? 121;
  const L_um = 40; // 40 um active window
  const L_cm = L_um * 1e-4;
  const eq = solveEquilibriumCarriers(input.Nd, input.Na, input.T);
  const Vt = thermalVoltage(input.T);
  const tauS = Math.max(0.05, input.tauN_us) * 1e-6;
  const Ln_cm = Math.sqrt(eq.Dn * tauS);
  const Lp_cm = Math.sqrt(eq.Dp * tauS);
  const LnUm = Ln_cm * 1e4;
  const LpUm = Lp_cm * 1e4;

  const xUm: number[] = [];
  const uArr: number[] = [];
  const nArr: number[] = [];
  const pArr: number[] = [];
  const Efield: number[] = [];

  const nBase = Math.max(eq.n0, 1e10);
  const pBase = Math.max(eq.p0, 1e10);
  const deltaPeak = input.lightFlux * Math.max(0.25 * Math.min(nBase, pBase), 2e14);

  for (let i = 0; i < N; i++) {
    const u = -1 + (2 * i) / (N - 1);
    const x_cm = 0.5 * u * L_cm;
    const xFromLeft = (u + 1) * 0.5 * L_cm;
    uArr.push(u);
    xUm.push(x_cm * 1e4);

    if (input.equilibriumBalance) {
      // Non-uniform n-type doping profile: n0(x) = nBase * exp(-alpha * u)
      // Built-in field E(x) = -(kT/q) * (1/n0) dn0/dx = +Vt * alpha / (L_cm/2)
      const alpha = 1.6 * Math.max(0.15, input.gradStrength);
      const n0x = nBase * Math.exp(-alpha * u);
      const p0x = (eq.ni * eq.ni) / Math.max(1e-12, n0x);
      nArr.push(n0x);
      pArr.push(p0x);
      // Force balance: Jn_drift + Jn_diff = 0 => E(x) = +Vt * alpha / (L_cm / 2)
      Efield.push((Vt * alpha) / (0.5 * L_cm));
    } else {
      // Graded concentration + optical injection on left side decaying with L_n
      const gradFactor = 1 + input.gradStrength * 2.2 * (0.5 * (1 - u));
      const excess = deltaPeak * Math.exp(-xFromLeft / Math.max(1e-5, Ln_cm));
      nArr.push(nBase * gradFactor + excess);
      pArr.push(pBase * (input.lightFlux > 0 ? 1 : 1 + input.gradStrength * 0.3 * (0.5 * (1 + u))) + excess);
      Efield.push(input.Eext);
    }
  }

  const dx_cm = L_cm / (N - 1);
  const dnDx: number[] = [];
  const dpDx: number[] = [];
  const Sn: number[] = [];
  const Sp: number[] = [];
  const JnDiff: number[] = [];
  const JpDiff: number[] = [];
  const JnDrift: number[] = [];
  const JpDrift: number[] = [];
  const Jtotal: number[] = [];
  const psi: number[] = new Array(N).fill(0);

  for (let i = 0; i < N; i++) {
    let dndx: number;
    let dpdx: number;
    if (i === 0) {
      dndx = (nArr[1] - nArr[0]) / dx_cm;
      dpdx = (pArr[1] - pArr[0]) / dx_cm;
    } else if (i === N - 1) {
      dndx = (nArr[N - 1] - nArr[N - 2]) / dx_cm;
      dpdx = (pArr[N - 1] - pArr[N - 2]) / dx_cm;
    } else {
      dndx = (nArr[i + 1] - nArr[i - 1]) / (2 * dx_cm);
      dpdx = (pArr[i + 1] - pArr[i - 1]) / (2 * dx_cm);
    }
    dnDx.push(dndx);
    dpDx.push(dpdx);

    // S_n = -D_n dn/dx, S_p = -D_p dp/dx
    const sn = -eq.Dn * dndx;
    const sp = -eq.Dp * dpdx;
    Sn.push(sn);
    Sp.push(sp);

    // J_n,diff = (-q) * S_n = +q D_n dn/dx; J_p,diff = (+q) * S_p = -q D_p dp/dx
    const jndiff = -Q_E * sn;
    const jpdiff = Q_E * sp;
    JnDiff.push(jndiff);
    JpDiff.push(jpdiff);

    const jndrift = Q_E * nArr[i] * eq.muN * Efield[i];
    const jpdrift = Q_E * pArr[i] * eq.muP * Efield[i];
    JnDrift.push(jndrift);
    JpDrift.push(jpdrift);

    Jtotal.push(jndiff + jpdiff + jndrift + jpdrift);

    if (i > 0) {
      psi[i] = psi[i - 1] - 0.5 * (Efield[i - 1] + Efield[i]) * dx_cm;
    }
  }

  // Shift psi so center u=0 is 0 V
  const psiMid = psi[Math.floor(N / 2)];
  const ec: number[] = [];
  const ev: number[] = [];
  const ei: number[] = [];
  const efn: number[] = [];
  const efp: number[] = [];
  for (let i = 0; i < N; i++) {
    psi[i] -= psiMid;
    const eiVal = -psi[i]; // E_i = -q * psi (in eV numerically equal to -psi)
    ei.push(eiVal);
    ec.push(eiVal + eq.Eg / 2);
    ev.push(eiVal - eq.Eg / 2);
    efn.push(eiVal + Vt * Math.log(Math.max(1e-12, nArr[i]) / eq.ni));
    efp.push(eiVal - Vt * Math.log(Math.max(1e-12, pArr[i]) / eq.ni));
  }

  return {
    xUm,
    u: uArr,
    n: nArr,
    p: pArr,
    dnDx,
    dpDx,
    Sn,
    Sp,
    JnDiff,
    JnDrift,
    JpDiff,
    JpDrift,
    Jtotal,
    Efield,
    psi,
    ec,
    ev,
    ei,
    efn,
    efp,
    Dn: eq.Dn,
    Dp: eq.Dp,
    muN: eq.muN,
    muP: eq.muP,
    LnUm,
    LpUm,
    tauN_us: input.tauN_us,
    selfConsistentEquilibrium: input.equilibriumBalance,
  };
}
