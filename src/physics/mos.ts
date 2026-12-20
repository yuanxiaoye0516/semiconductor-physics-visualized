import { CHI_SI, EPS_OX, EPS_SI, Q_E, thermalVoltage } from './constants';
import { solveEquilibriumCarriers } from './silicon';

export type MosRegime = 'accumulation' | 'flatband' | 'depletion' | 'weak-inversion' | 'strong-inversion';

export interface MosResult {
  Na: number;
  tox_nm: number;
  Vg: number;
  Vfb: number;
  phiMs: number;
  Qox_1e10: number;
  Vt_threshold: number; // V_T threshold voltage (V)
  psiB: number; // bulk Fermi potential (V, positive for P-type, unclamped!)
  phiF: number; // explicit alias for P-substrate bulk Fermi potential (E_i,bulk - E_F)/q
  nearIntrinsic: boolean; // true when p_p0 approaches n_i (psiB < 2*Vt or ni/Na > 0.1)
  psiS: number; // surface potential (V)
  Vox: number; // oxide voltage drop (V)
  Cox_nFcm2: number;
  Cd_nFcm2: number;
  Clf_norm: number; // C_LF / C_ox
  Chf_norm: number; // C_HF / C_ox
  Qs_uCcm2: number; // total semiconductor surface charge density (uC/cm^2)
  Qn_uCcm2: number; // inversion electron sheet charge density (uC/cm^2, negative)
  Qd_uCcm2: number; // depletion charge density (uC/cm^2, negative)
  xd_um: number; // depletion width into P-Si (um)
  xdMax_um: number;
  Eox_Vcm: number;
  EsiSurf_Vcm: number;
  regime: MosRegime;
  // Spatial profile from gate metal (u=-1..-0.58), SiO2 (-0.58..-0.25), P-Si (-0.25..1)
  u: number[];
  ySi_cm: number[]; // physical depth inside P-Si (0 for metal/oxide)
  rho_Ccm3: number[];
  Efield_Vcm: number[];
  psi_V: number[];
  ec_eV: number[];
  ev_eV: number[];
  ei_eV: number[];
  efn_eV: number[];
  efp_eV: number[];
  n_cm3: number[];
  p_cm3: number[];
  // C-V curves
  cvSweep: { Vg: number; Clf_norm: number; Chf_norm: number }[];
}

/**
 * Exact Kingston-Neustadter F(u_s, u_F) surface potential solver for P-type MOS.
 * References: Liu Enke 8th Ed. Ch. 8 §8.2.2 (p. 209 eqs 8-15 to 8-22) & §8.3 (p. 217 eqs 8-61 to 8-66).
 */
export function solveSurfacePotential(
  Vg: number,
  Na: number,
  tox_nm: number,
  Vfb: number,
  T: number
): {
  psiS: number;
  psiB: number;
  Cox: number;
  Qs: number;
  Qn: number;
  Qd: number;
  ClfNorm: number;
  ChfNorm: number;
} {
  const eq = solveEquilibriumCarriers(0, Na, T);
  const Vt = thermalVoltage(T);
  const ni = eq.ni;
  const pp0 = eq.p0;
  const np0 = eq.n0;

  const tox_cm = Math.max(1e-7, tox_nm * 1e-7);
  const Cox = EPS_OX / tox_cm; // F/cm^2
  // Remove silent 0.05 V floor so near-intrinsic regimes are reported truthfully (not disguised!)
  const psiB = Math.max(0, Vt * Math.log(Math.max(1, pp0 / ni)));

  // Debye length L_D = sqrt(eps_s * Vt / (2 * q * pp0))
  const LD = Math.sqrt((EPS_SI * Vt) / (2 * Q_E * pp0));
  const prefactor = (EPS_SI * Vt) / LD; // = sqrt(2 * eps_s * q * pp0 * Vt)
  const ratio = np0 / pp0; // = exp(-2*psiB/Vt)

  const evalG = (us: number): { Qs: number; Cs: number } => {
    const uClamped = Math.max(-55, Math.min(55, us));
    if (Math.abs(uClamped) < 1e-4) {
      const s = uClamped;
      const g2 = s * s * (1 + ratio) + (s * s * s * (-1 + ratio)) / 3;
      const F = Math.sqrt(Math.max(1e-24, g2));
      const Qs = -(s >= 0 ? 1 : -1) * prefactor * F;
      const Cs = (EPS_SI / (Math.SQRT2 * LD)) * Math.sqrt(1 + ratio);
      return { Qs, Cs };
    }
    const expNeg = Math.exp(-uClamped);
    const expPos = Math.exp(uClamped);
    const termP = Math.max(0, expNeg + uClamped - 1);
    const termN = ratio * Math.max(0, expPos - uClamped - 1);
    const F = Math.sqrt(Math.max(1e-24, termP + termN));
    const sign = uClamped >= 0 ? 1 : -1;
    const Qs = -sign * prefactor * F;
    const num = 1 - expNeg + ratio * (expPos - 1);
    const Cs = (prefactor / (2 * Vt * F)) * Math.abs(num);
    return { Qs, Cs };
  };

  const residual = (psi: number): number => {
    const { Qs } = evalG(psi / Vt);
    return Vg - Vfb - psi + Qs / Cox;
  };

  let lo = -4.0;
  let hi = 4.0;
  while (residual(lo) < 0 && lo > -25) lo -= 3;
  while (residual(hi) > 0 && hi < 25) hi += 3;

  let psiS = 0.5 * (lo + hi);
  for (let iter = 0; iter < 65; iter++) {
    const r = residual(psiS);
    if (Math.abs(r) < 1e-9) break;
    if (r > 0) lo = psiS;
    else hi = psiS;
    const { Cs } = evalG(psiS / Vt);
    const deriv = -(1 + Cs / Cox);
    const next = psiS - r / deriv;
    if (next > lo && next < hi) psiS = next;
    else psiS = 0.5 * (lo + hi);
  }

  const { Qs, Cs } = evalG(psiS / Vt);
  const psiDep = psiS > 0 ? Math.min(psiS, 2 * psiB) : 0;
  const Qd = psiS > 0 ? -Math.sqrt(2 * EPS_SI * Q_E * Na * psiDep) : 0;
  const Qn = psiS > 0 ? Math.min(0, Qs - Qd) : 0;

  const ClfNorm = Cs / (Cox + Cs);

  let ChfNorm = ClfNorm;
  if (psiS > 0) {
    const xdMax = Math.sqrt((4 * EPS_SI * Math.max(1e-6, psiB)) / (Q_E * Na));
    const CdepMin = EPS_SI / xdMax;
    const xdCurr = Math.sqrt((2 * EPS_SI * Math.max(1e-4, psiDep)) / (Q_E * Na));
    const CdepCurr = EPS_SI / Math.max(1e-7, xdCurr);
    const invWeight = 1 / (1 + Math.exp(-(psiS - 1.65 * psiB) / (2.5 * Vt)));
    const CsiHF = (1 - invWeight) * Math.min(Cs, CdepCurr) + invWeight * CdepMin;
    ChfNorm = CsiHF / (Cox + CsiHF);
  }

  return { psiS, psiB, Cox, Qs, Qn, Qd, ClfNorm, ChfNorm };
}

/**
 * Evaluates exact 1D Poisson-Boltzmann electric field E(psi) = -dpsi/dy in P-Si
 * consistent with Liu Enke Eq. 8-22 so E(0+) === -Qs/eps_s === (eps_ox/eps_s) E_ox
 * and dE/dy === rho/eps_s hold across accumulation, depletion, AND strong inversion!
 */
function evalPoissonField(psi: number, Vt: number, LD: number, ratio: number): number {
  const u = Math.max(-55, Math.min(55, psi / Vt));
  if (Math.abs(u) < 1e-5) {
    return (psi / (Math.SQRT2 * LD)) * Math.sqrt(1 + ratio) * Math.SQRT2;
  }
  const termP = Math.max(0, Math.exp(-u) + u - 1);
  const termN = ratio * Math.max(0, Math.exp(u) - u - 1);
  const F = Math.sqrt(Math.max(0, termP + termN));
  return (u >= 0 ? 1 : -1) * (Vt / LD) * F;
}

function interpolateDepth(ys: number[], vals: number[], yTarget: number): number {
  if (yTarget <= ys[0]) return vals[0];
  const last = ys.length - 1;
  if (yTarget >= ys[last]) return vals[last];
  let lo = 0;
  let hi = last;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (ys[mid] <= yTarget) lo = mid;
    else hi = mid;
  }
  const frac = (yTarget - ys[lo]) / Math.max(1e-30, ys[hi] - ys[lo]);
  return vals[lo] * (1 - frac) + vals[hi] * frac;
}

export function solveMOS(
  Na: number,
  tox_nm: number,
  Vg: number,
  T: number,
  phiM = 4.65,
  samples = 141,
  Qox_1e10 = 0
): MosResult {
  const eq = solveEquilibriumCarriers(0, Na, T);
  const Vt = thermalVoltage(T);
  const Eg = eq.Eg;
  const pp0 = eq.p0;
  const np0 = eq.n0;
  const phiS = CHI_SI + Eg / 2 + Math.abs(eq.efRelEi);
  const phiMs = phiM - phiS;
  const tox_cm = Math.max(1e-7, tox_nm * 1e-7);
  const Cox = EPS_OX / tox_cm;
  const Vfb = phiMs - (Q_E * (Qox_1e10 * 1e10)) / Cox;

  const res = solveSurfacePotential(Vg, Na, tox_nm, Vfb, T);
  const { psiS, psiB, Qs, Qn, Qd, ClfNorm, ChfNorm } = res;
  const Vox = Vg - Vfb - psiS;
  const Eox = Vox / tox_cm;
  const EsiSurf = (EPS_OX / EPS_SI) * Eox; // exact boundary condition: eps_ox * E_ox = eps_s * E_s(0+) = -Q_s

  const xdMax_cm = Math.sqrt((4 * EPS_SI * Math.max(1e-6, psiB)) / (Q_E * Na));
  const nearIntrinsic = psiB < 2 * Vt || eq.ni / Math.max(1, Na) > 0.1;
  const psiDep = psiS > 0 ? Math.min(psiS, 2 * psiB) : 0;
  const xd_cm = psiS > 0 ? Math.sqrt((2 * EPS_SI * psiDep) / (Q_E * Na)) : 0;
  const xd_um = xd_cm * 1e4;
  const xdMax_um = xdMax_cm * 1e4;

  const Vt_threshold = Vfb + 2 * psiB + Math.sqrt(4 * EPS_SI * Q_E * Na * psiB) / Cox;

  let regime: MosRegime = 'depletion';
  if (psiS < -1.5 * Vt) regime = 'accumulation';
  else if (Math.abs(psiS) <= 1.5 * Vt) regime = 'flatband';
  else if (psiS < psiB) regime = 'depletion';
  else if (psiS < 2 * psiB) regime = 'weak-inversion';
  else regime = 'strong-inversion';

  // Integrate 1D Poisson-Boltzmann ODE from y = 0 into P-Si bulk on a log-clustered grid
  // so the thin inversion/accumulation sheet is accurately resolved!
  const siDepthUm = Math.max(0.6, xdMax_um * 2.1);
  const siDepthCm = siDepthUm * 1e-4;
  const LD = Math.sqrt((EPS_SI * Vt) / (2 * Q_E * pp0));
  const ratio = np0 / pp0;

  const nSteps = 260;
  const yGrid: number[] = [0];
  const psiGrid: number[] = [psiS];
  for (let k = 1; k <= nSteps; k++) {
    const s = k / nSteps;
    // Cubic clustering keeps nanometer resolution near interface while covering full siDepthCm
    const yNext = siDepthCm * s * s * s;
    const h = yNext - yGrid[k - 1];
    const p0 = psiGrid[k - 1];
    const k1 = -evalPoissonField(p0, Vt, LD, ratio);
    const k2 = -evalPoissonField(p0 + 0.5 * h * k1, Vt, LD, ratio);
    const k3 = -evalPoissonField(p0 + 0.5 * h * k2, Vt, LD, ratio);
    const k4 = -evalPoissonField(p0 + h * k3, Vt, LD, ratio);
    let pNext = p0 + (h / 6) * (k1 + 2 * k2 + 2 * k3 + k4);
    // Keep same sign approaching 0 monotonically (prevent RK4 overshoot at huge strong-inversion slope)
    if (psiS > 0) pNext = Math.max(0, Math.min(p0, pNext));
    else if (psiS < 0) pNext = Math.min(0, Math.max(p0, pNext));
    else pNext = 0;
    yGrid.push(yNext);
    psiGrid.push(pNext);
  }

  // Spatial profile along u in [-1, 1]: [-1, -0.58] Metal, [-0.58, -0.25] SiO2, [-0.25, 1] P-Si
  const uOxLeft = -0.58;
  const uSiStart = -0.25;
  const eiBulk = psiB; // relative to bulk E_F = 0

  const u: number[] = [];
  const ySi_cm: number[] = [];
  const rho_Ccm3: number[] = [];
  const Efield_Vcm: number[] = [];
  const psi_V: number[] = [];
  const ec_eV: number[] = [];
  const ev_eV: number[] = [];
  const ei_eV: number[] = [];
  const efn_eV: number[] = [];
  const efp_eV: number[] = [];
  const n_cm3: number[] = [];
  const p_cm3: number[] = [];

  for (let i = 0; i < samples; i++) {
    const ui = -1 + (2 * i) / (samples - 1);
    u.push(ui);

    if (ui < uOxLeft) {
      ySi_cm.push(0);
      rho_Ccm3.push(0);
      Efield_Vcm.push(0);
      psi_V.push(psiS + Vox);
      ec_eV.push(-Vg - 0.6);
      ev_eV.push(-Vg - 2.4);
      ei_eV.push(-Vg - 1.2);
      efn_eV.push(-Vg);
      efp_eV.push(-Vg);
      n_cm3.push(1e22);
      p_cm3.push(1e2);
    } else if (ui < uSiStart) {
      const fOx = (ui - uOxLeft) / (uSiStart - uOxLeft);
      const psiHere = psiS + Vox * (1 - fOx);
      ySi_cm.push(0);
      rho_Ccm3.push(0);
      Efield_Vcm.push(Eox);
      psi_V.push(psiHere);
      ec_eV.push(eiBulk - psiHere + 3.2);
      ev_eV.push(eiBulk - psiHere - 4.5);
      ei_eV.push(eiBulk - psiHere);
      efn_eV.push(0);
      efp_eV.push(0);
      n_cm3.push(1e2);
      p_cm3.push(1e2);
    } else {
      const yCm = ((ui - uSiStart) / (1 - uSiStart)) * siDepthCm;
      ySi_cm.push(yCm);
      const psiY = interpolateDepth(yGrid, psiGrid, yCm);
      const Ey = evalPoissonField(psiY, Vt, LD, ratio);
      const uLoc = Math.max(-55, Math.min(55, psiY / Vt));
      const pVal = pp0 * Math.exp(-uLoc);
      const nVal = np0 * Math.exp(uLoc);
      // Exact Poisson-Boltzmann space-charge density rho = q(p - n - (pp0 - np0))
      const rhoY = Q_E * (pVal - nVal - (pp0 - np0));

      rho_Ccm3.push(rhoY);
      Efield_Vcm.push(Ey);
      psi_V.push(psiY);

      const ei = eiBulk - psiY;
      ei_eV.push(ei);
      ec_eV.push(ei + Eg / 2 - eq.ei_eV);
      ev_eV.push(ei - Eg / 2 - eq.ei_eV);
      efn_eV.push(0);
      efp_eV.push(0);
      n_cm3.push(nVal);
      p_cm3.push(pVal);
    }
  }

  // Generate C-V sweep from -3V to +4V
  const cvSweep: { Vg: number; Clf_norm: number; Chf_norm: number }[] = [];
  for (let i = 0; i <= 70; i++) {
    const vgTest = -3.0 + (i / 70) * 7.0;
    const r = solveSurfacePotential(vgTest, Na, tox_nm, Vfb, T);
    cvSweep.push({ Vg: vgTest, Clf_norm: r.ClfNorm, Chf_norm: r.ChfNorm });
  }

  return {
    Na,
    tox_nm,
    Vg,
    Vfb,
    phiMs,
    Qox_1e10,
    Vt_threshold,
    psiB,
    phiF: psiB,
    nearIntrinsic,
    psiS,
    Vox,
    Cox_nFcm2: Cox * 1e9,
    Cd_nFcm2: (xd_cm > 1e-9 ? EPS_SI / xd_cm : 0) * 1e9,
    Clf_norm: ClfNorm,
    Chf_norm: ChfNorm,
    Qs_uCcm2: Qs * 1e6,
    Qn_uCcm2: Qn * 1e6,
    Qd_uCcm2: Qd * 1e6,
    xd_um,
    xdMax_um,
    Eox_Vcm: Eox,
    EsiSurf_Vcm: EsiSurf,
    regime,
    u,
    ySi_cm,
    rho_Ccm3,
    Efield_Vcm,
    psi_V,
    ec_eV,
    ev_eV,
    ei_eV,
    efn_eV,
    efp_eV,
    n_cm3,
    p_cm3,
    cvSweep,
  };
}
