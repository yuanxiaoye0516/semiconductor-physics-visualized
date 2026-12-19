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
  psiB: number; // bulk Fermi potential (V, positive for P-type)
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
  regime: MosRegime;
  // Spatial profile from gate metal (u=-1..-0.55), SiO2 (-0.55..-0.25), P-Si (-0.25..1)
  u: number[];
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
  const np0 = (ni * ni) / Math.max(1, pp0);

  const tox_cm = Math.max(1e-7, tox_nm * 1e-7);
  const Cox = EPS_OX / tox_cm; // F/cm^2
  const psiB = Math.max(0.05, Vt * Math.log(pp0 / ni));

  // Debye length L_D = sqrt(eps_s * Vt / (2 * q * pp0))
  const LD = Math.sqrt((EPS_SI * Vt) / (2 * Q_E * pp0));
  const prefactor = (EPS_SI * Vt) / LD; // = sqrt(2 * eps_s * q * pp0 * Vt)

  // Normalized F^2(us) where us = psiS / Vt
  const ratio = np0 / pp0; // = exp(-2*psiB/Vt)
  const evalG = (us: number): { Qs: number; Cs: number } => {
    const uClamped = Math.max(-55, Math.min(55, us));
    if (Math.abs(uClamped) < 1e-4) {
      // Taylor expansion to avoid 0/0 cancellation near flatband
      const s = uClamped;
      const g2 = s * s * (1 + ratio) + (s * s * s) * (-1 + ratio) / 3;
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

    // dQs / dpsiS = -Cs => Cs = prefactor / (2 * Vt * F) * ((1 - expNeg) + ratio*(expPos - 1)) * sign
    const num = (1 - expNeg) + ratio * (expPos - 1);
    const Cs = (prefactor / (2 * Vt * F)) * Math.abs(num);
    return { Qs, Cs };
  };

  // Solve f(psiS) = Vg - Vfb - psiS + Qs(psiS)/Cox = 0
  const residual = (psi: number): number => {
    const { Qs } = evalG(psi / Vt);
    return Vg - Vfb - psi + Qs / Cox;
  };

  let lo = -3.0;
  let hi = 3.0;
  // Ensure bracket covers root
  while (residual(lo) < 0 && lo > -20) lo -= 3;
  while (residual(hi) > 0 && hi < 20) hi += 3;

  let psiS = 0.5 * (lo + hi);
  for (let iter = 0; iter < 65; iter++) {
    const r = residual(psiS);
    if (Math.abs(r) < 1e-8) break;
    if (r > 0) lo = psiS;
    else hi = psiS;

    // Safeguarded Newton step
    const { Cs } = evalG(psiS / Vt);
    const deriv = -(1 + Cs / Cox);
    const next = psiS - r / deriv;
    if (next > lo && next < hi) {
      psiS = next;
    } else {
      psiS = 0.5 * (lo + hi);
    }
  }

  const { Qs, Cs } = evalG(psiS / Vt);
  // Depletion charge sheet estimate (clamped at 2*psiB in strong inversion)
  const psiDep = psiS > 0 ? Math.min(psiS, 2 * psiB) : 0;
  const Qd = psiS > 0 ? -Math.sqrt(2 * EPS_SI * Q_E * Na * psiDep) : 0;
  const Qn = psiS > 0 ? Math.min(0, Qs - Qd) : 0;

  // Low-frequency capacitance
  const ClfNorm = Cs / (Cox + Cs);

  // High-frequency capacitance: inversion carriers cannot follow high-f AC, depletion saturates at xdMax
  let ChfNorm = ClfNorm;
  if (psiS > 0) {
    const xdMax = Math.sqrt((4 * EPS_SI * psiB) / (Q_E * Na));
    const CdepMin = EPS_SI / xdMax;
    const xdCurr = Math.sqrt((2 * EPS_SI * Math.max(1e-4, psiDep)) / (Q_E * Na));
    const CdepCurr = EPS_SI / Math.max(1e-7, xdCurr);
    // Smooth blend near inversion onset using inversion-to-total capacitance weight
    const invWeight = 1 / (1 + Math.exp(-(psiS - 1.65 * psiB) / (2.5 * Vt)));
    const CsiHF = (1 - invWeight) * Math.min(Cs, CdepCurr) + invWeight * CdepMin;
    ChfNorm = CsiHF / (Cox + CsiHF);
  }

  return { psiS, psiB, Cox, Qs, Qn, Qd, ClfNorm, ChfNorm };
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
  const phiS = CHI_SI + Eg / 2 + Math.abs(eq.efRelEi);
  const phiMs = phiM - phiS;
  const tox_cm_fb = Math.max(1e-7, tox_nm * 1e-7);
  const Cox_fb = EPS_OX / tox_cm_fb;
  const Vfb = phiMs - (Q_E * (Qox_1e10 * 1e10)) / Cox_fb;

  const res = solveSurfacePotential(Vg, Na, tox_nm, Vfb, T);
  const { psiS, psiB, Cox, Qs, Qn, Qd, ClfNorm, ChfNorm } = res;
  const Vox = Vg - Vfb - psiS;

  const xdMax_cm = Math.sqrt((4 * EPS_SI * psiB) / (Q_E * Na));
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

  // Build spatial profile along u in [-1, 1]:
  // [-1, -0.58]: Metal Gate; [-0.58, -0.25]: SiO2; [-0.25, 1.0]: P-Si substrate
  const uOxLeft = -0.58;
  const uSiStart = -0.25;
  const siDepthUm = Math.max(0.6, xdMax_um * 2.1);

  const u: number[] = [];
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

  const tox_cm = Math.max(1e-7, tox_nm * 1e-7);
  const Eox = Vox / tox_cm;
  const EsiSurf = (EPS_OX / EPS_SI) * Eox;
  const eiBulk = psiB; // relative to bulk E_F = 0

  for (let i = 0; i < samples; i++) {
    const ui = -1 + (2 * i) / (samples - 1);
    u.push(ui);

    if (ui < uOxLeft) {
      // Metal Gate (E_Fm = -Vg relative to bulk E_Fp = 0)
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
      // SiO2 Insulator (linear potential drop, zero free carriers)
      const fOx = (ui - uOxLeft) / (uSiStart - uOxLeft); // 0 at metal, 1 at Si interface
      const psiHere = psiS + Vox * (1 - fOx);
      rho_Ccm3.push(0);
      Efield_Vcm.push(Eox);
      psi_V.push(psiHere);
      // SiO2 bandgap ~ 9 eV (shown clipped cleanly around Si bands)
      ec_eV.push(eiBulk - psiHere + 3.2);
      ev_eV.push(eiBulk - psiHere - 4.5);
      ei_eV.push(eiBulk - psiHere);
      efn_eV.push(0);
      efp_eV.push(0);
      n_cm3.push(1e2);
      p_cm3.push(1e2);
    } else {
      // P-Si substrate: depth y from 0 to siDepthUm
      const yUm = ((ui - uSiStart) / (1 - uSiStart)) * siDepthUm;
      const yCm = yUm * 1e-4;
      let psiY = 0;
      let rhoY = 0;
      let Ey = 0;

      if (psiS >= 0) {
        if (yCm <= xd_cm && xd_cm > 1e-9) {
          const rem = 1 - yCm / xd_cm;
          psiY = psiS * rem * rem;
          rhoY = -Q_E * Na;
          Ey = EsiSurf * rem;
          // Thin inversion electron spike right at interface when psiS > psiB
          if (yCm < 0.04 * siDepthUm * 1e-4 && Qn < -1e-10) {
            rhoY += Qn / (0.04 * siDepthUm * 1e-4);
          }
        }
      } else {
        // Accumulation: exponential hole sheet near surface
        const Lacc = Math.max(5e-7, 0.05 * siDepthUm * 1e-4);
        psiY = psiS * Math.exp(-yCm / Lacc);
        rhoY = (Math.abs(Qs) / Lacc) * Math.exp(-yCm / Lacc);
        Ey = EsiSurf * Math.exp(-yCm / Lacc);
      }

      rho_Ccm3.push(rhoY);
      Efield_Vcm.push(Ey);
      psi_V.push(psiY);

      const ei = eiBulk - psiY;
      ei_eV.push(ei);
      ec_eV.push(ei + Eg / 2);
      ev_eV.push(ei - Eg / 2);
      efn_eV.push(0);
      efp_eV.push(0);

      const nVal = Math.max(1e2, eq.ni * Math.exp(Math.max(-35, Math.min(35, -ei / Vt))));
      const pVal = Math.max(1e2, eq.ni * Math.exp(Math.max(-35, Math.min(35, ei / Vt))));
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
    regime,
    u,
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
