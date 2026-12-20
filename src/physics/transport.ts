import { EPS_SI, Q_E, thermalVoltage } from './constants';
import { solveEquilibriumCarriers } from './silicon';

export interface TransportProfile {
  xUm: number[]; // spatial axis in micrometers [-L/2, L/2]
  u: number[]; // normalized axis [-1, 1]
  n: number[]; // cm^-3
  p: number[]; // cm^-3
  rho_Ccm3: number[]; // C/cm^3 (consistent with Poisson: EPS_SI * dE/dx)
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
  vn_cms: number[]; // signed electron drift velocity (-muN * E) cm/s
  vp_cms: number[]; // signed hole drift velocity (+muP * E) cm/s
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
  illuminatedNonEquilibrium: boolean;
}

export interface TransportInput {
  Nd: number;
  Na: number;
  T: number;
  Eext: number; // V/cm external electric field
  gradStrength: number; // 0..1 carrier/doping gradient strength
  lightFlux: number; // 0..1 optical generation on left side (u = -1)
  tauN_us: number; // minority/excess carrier lifetime in us
  equilibriumBalance: boolean; // If true (and dark): non-uniform doping self-built field balances diffusion (J_n = 0)
  uniformPhotoDeltaN?: number; // Optional uniform excess pair density from diegetic lamp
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

  const nBase = eq.n0;
  const pBase = eq.p0;
  const grad = Math.max(0, input.gradStrength);
  const alpha = input.equilibriumBalance ? 1.6 * grad : 0;
  const photoUniform = Math.max(0, input.uniformPhotoDeltaN ?? 0);
  const deltaPeak = input.lightFlux > 0 ? input.lightFlux * Math.max(0.25 * Math.min(nBase, pBase), 2e14) : 0;

  for (let i = 0; i < N; i++) {
    const u = -1 + (2 * i) / (N - 1);
    const x_cm = 0.5 * u * L_cm;
    const xFromLeft = (u + 1) * 0.5 * L_cm;
    uArr.push(u);
    xUm.push(x_cm * 1e4);

    if (input.equilibriumBalance) {
      // Non-uniform n-type doping profile: n0(x) = nBase * exp(-alpha * u)
      // Built-in field E(x) = -(kT/q) * (1/n0) dn0/dx = +Vt * alpha / (L_cm/2)
      const n0x = nBase * Math.exp(-alpha * u);
      const p0x = n0x > 0 ? (eq.ni * eq.ni) / n0x : eq.p0;
      nArr.push(n0x + photoUniform);
      pArr.push(p0x + photoUniform);
      // Force balance: Jn_drift + Jn_diff = 0 => E(x) = +Vt * alpha / (L_cm / 2)
      Efield.push((Vt * alpha) / (0.5 * L_cm));
    } else {
      // Graded concentration + optical injection on left side decaying with L_n
      const gradFactor = 1 + grad * 2.2 * (0.5 * (1 - u));
      const excess = (deltaPeak > 0 ? deltaPeak * Math.exp(-xFromLeft / Math.max(1e-5, Ln_cm)) : 0) + photoUniform;
      nArr.push(nBase * gradFactor + excess);
      pArr.push(pBase * (input.lightFlux > 0 ? 1 : 1 + grad * 0.3 * (0.5 * (1 + u))) + excess);
      Efield.push(input.Eext);
    }
  }

  const dx_cm = L_cm / (N - 1);
  const rho_Ccm3: number[] = [];
  const vn_cms: number[] = [];
  const vp_cms: number[] = [];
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
    if (input.equilibriumBalance && photoUniform === 0) {
      // Exact analytical derivatives for exponential equilibrium profile (Jn_drift + Jn_diff === 0 everywhere)
      dndx = alpha === 0 ? 0 : (-alpha / (0.5 * L_cm)) * nArr[i];
      dpdx = alpha === 0 ? 0 : (alpha / (0.5 * L_cm)) * pArr[i];
    } else if (i === 0) {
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

    // Space-charge density strictly from Poisson's law: rho = epsilon_s * dE/dx
    let dEdx: number;
    if (i === 0) {
      dEdx = (Efield[1] - Efield[0]) / dx_cm;
    } else if (i === N - 1) {
      dEdx = (Efield[N - 1] - Efield[N - 2]) / dx_cm;
    } else {
      dEdx = (Efield[i + 1] - Efield[i - 1]) / (2 * dx_cm);
    }
    rho_Ccm3.push(dEdx === 0 ? 0 : EPS_SI * dEdx);
    vn_cms.push(Efield[i] === 0 ? 0 : -eq.muN * Efield[i]);
    vp_cms.push(Efield[i] === 0 ? 0 : eq.muP * Efield[i]);

    // S_n = -D_n dn/dx, S_p = -D_p dp/dx
    const sn = dndx === 0 ? 0 : -eq.Dn * dndx;
    const sp = dpdx === 0 ? 0 : -eq.Dp * dpdx;
    Sn.push(sn);
    Sp.push(sp);

    // J_n,diff = (-q) * S_n = +q D_n dn/dx; J_p,diff = (+q) * S_p = -q D_p dp/dx
    const jndiff = sn === 0 ? 0 : -Q_E * sn;
    const jpdiff = sp === 0 ? 0 : Q_E * sp;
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
  const illuminatedNonEquilibrium = photoUniform > 0 || input.lightFlux > 0;
  const selfConsistentEquilibrium = input.equilibriumBalance && !illuminatedNonEquilibrium;

  for (let i = 0; i < N; i++) {
    psi[i] -= psiMid;
    const eiVal = eq.ei_eV - psi[i]; // E_i = E_i,ref - q * psi
    ei.push(eiVal);
    ec.push(eiVal + eq.Eg / 2 - eq.ei_eV);
    ev.push(eiVal - eq.Eg / 2 - eq.ei_eV);
    efn.push(eiVal + Vt * Math.log(Math.max(Number.MIN_VALUE, nArr[i]) / eq.ni));
    efp.push(eiVal - Vt * Math.log(Math.max(Number.MIN_VALUE, pArr[i]) / eq.ni));
  }

  return {
    xUm,
    u: uArr,
    n: nArr,
    p: pArr,
    rho_Ccm3,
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
    vn_cms,
    vp_cms,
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
    selfConsistentEquilibrium,
    illuminatedNonEquilibrium,
  };
}
