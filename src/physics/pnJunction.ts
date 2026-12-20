import { EPS_SI, Q_E, thermalVoltage } from './constants';
import { solveEquilibriumCarriers } from './silicon';

export interface PNJunctionResult {
  Na: number;
  Nd: number;
  T: number;
  V: number;
  Vd: number; // built-in potential (V)
  Veff: number; // effective barrier (V)
  highInjection: boolean;
  depletionApproxValid: boolean; // false when V >= Vd - 3*Vt or high injection
  includeRG: boolean;
  xp_um: number;
  xn_um: number;
  W_um: number;
  Emax_kVcm: number;
  Cj_nFcm2: number;
  J_mAcm2: number; // active total current density (depends on includeRG)
  Jdiff_mAcm2: number; // pure ideal Shockley diffusion current density
  Jrg_mAcm2: number; // depletion-region Sah-Noyce-Shockley G-R current density
  Js_mAcm2: number;
  JsLong_mAcm2: number;
  JsFinite_mAcm2: number;
  Ln_um: number;
  Lp_um: number;
  Wp_um: number;
  Wn_um: number;
  WpOverLn: number;
  WnOverLp: number;
  eiOffset_eV: number; // E_i - (E_c + E_v)/2 = (1/2) kT ln(Nv/Nc), consistent with Stages I & II
  // Spatial profiles along normalized u in [-1, 1]
  u: number[];
  xUm: number[];
  rho_Ccm3: number[];
  Efield_Vcm: number[];
  psi_V: number[];
  ec_eV: number[];
  zeroBiasEc_eV: number[]; // zero-bias conduction-band reference on identical xUm grid (eV)
  ev_eV: number[];
  ei_eV: number[];
  efn_eV: number[];
  efp_eV: number[];
  n_cm3: number[];
  p_cm3: number[];
  // I-V sweep curve (with bias-dependent W(V) recomputed at every point!)
  ivSweep: { V: number; J_mAcm2: number; Jdiff_mAcm2: number; Jrg_mAcm2: number; W_um: number }[];
  xWindowUm: number;
}

function softFloorBarrier(rawBarrier: number, Vt: number): number {
  const floor = 2 * Vt;
  const diff = rawBarrier - floor;
  if (diff / Vt > 35) return rawBarrier;
  if (diff / Vt < -35) return floor;
  return floor + Vt * Math.log(1 + Math.exp(diff / Vt));
}

/**
 * Overflow-safe evaluation of sinh((W - u) / L) / sinh(W / L) for u in [0, W].
 */
function finiteBaseRatio(u_cm: number, W_cm: number, L_cm: number): number {
  if (u_cm <= 0) return 1;
  if (u_cm >= W_cm) return 0;
  const wL = W_cm / Math.max(1e-9, L_cm);
  const uL = u_cm / Math.max(1e-9, L_cm);
  if (wL > 18) {
    // Exact asymptotic form with zero overflow: exp(-u/L) * (1 - exp(-2(W-u)/L)) / (1 - exp(-2W/L))
    return Math.exp(-uL) * (1 - Math.exp(-2 * (wL - uL)));
  }
  const denom = Math.sinh(wL);
  return denom > 0 ? Math.sinh(wL - uL) / denom : 1 - u_cm / W_cm;
}

function cothSafe(x: number): number {
  const xc = Math.max(1e-4, x);
  if (xc > 18) return 1;
  return 1 / Math.tanh(xc);
}

export function solvePNJunction(
  Na: number,
  Nd: number,
  T: number,
  V: number,
  samples = 141,
  Wp_um = 45,
  Wn_um = 45,
  includeRG = false
): PNJunctionResult {
  const eqP = solveEquilibriumCarriers(0, Na, T);
  const eqN = solveEquilibriumCarriers(Nd, 0, T);
  const Vt = thermalVoltage(T);
  const ni = eqP.ni;
  const Eg = eqP.Eg;
  const eiOffset_eV = eqP.ei_eV; // (1/2) kT ln(Nv / Nc)

  // Unified built-in potential from both sides' equilibrium Fermi levels
  const Vd = Math.max(0.05, eqN.ef_eV - eqP.ef_eV);
  const rawBarrier = Vd - V;
  const Veff = softFloorBarrier(rawBarrier, Vt);

  const np0 = eqP.n0;
  const pn0 = eqN.p0;
  const pBulk = eqP.p0;
  const nBulk = eqN.n0;

  const expV = Math.exp(Math.max(-650, Math.min(650, V / Vt))) - 1;
  const deltaNp0 = np0 * expV;
  const deltaPn0 = pn0 * expV;
  const highInjection = deltaNp0 > 0.1 * pBulk || deltaPn0 > 0.1 * nBulk;
  const depletionApproxValid = V < Vd - 3 * Vt && !highInjection;

  const computeW = (vBias: number): { xp_cm: number; xn_cm: number; W_cm: number; vEff: number } => {
    const ve = softFloorBarrier(Vd - vBias, Vt);
    const xp = Math.sqrt((2 * EPS_SI * ve * Nd) / (Q_E * Na * (Na + Nd)));
    const xn = Math.sqrt((2 * EPS_SI * ve * Na) / (Q_E * Nd * (Na + Nd)));
    return { xp_cm: xp, xn_cm: xn, W_cm: xp + xn, vEff: ve };
  };

  const { xp_cm, xn_cm, W_cm } = computeW(V);
  const Emax_Vcm = -(Q_E * Na * xp_cm) / EPS_SI;

  const xp_um = xp_cm * 1e4;
  const xn_um = xn_cm * 1e4;
  const W_um = W_cm * 1e4;

  // Minority diffusion lengths (representative Si tau = 0.5 us)
  const tau_s = 0.5e-6;
  const Ln_cm = Math.sqrt(eqP.Dn * tau_s);
  const Lp_cm = Math.sqrt(eqN.Dp * tau_s);
  const Wp_cm = Math.max(0.5e-4, Wp_um * 1e-4);
  const Wn_cm = Math.max(0.5e-4, Wn_um * 1e-4);
  const WpOverLn = Wp_cm / Math.max(1e-8, Ln_cm);
  const WnOverLp = Wn_cm / Math.max(1e-8, Lp_cm);

  // Spatial window spans depletion width plus enough neutral diffusion region to reveal sinh/coth curvature
  const minDiffSpan = Math.min(28, Math.max(Wp_um, Wn_um) * 0.45);
  const xHalfUm = Math.max(2.4, Math.min(55, Math.max(xp_um, xn_um) * 2.2 + minDiffSpan));
  const xHalfCm = xHalfUm * 1e-4;

  // Safe display injection factor (matches exact exp(V/Vt)-1 up to flatband limit)
  const Vdisp = Math.min(V, Vd - 0.02);
  const injDisp = Math.exp(Math.max(-60, Math.min(60, Vdisp / Vt))) - 1;

  const u: number[] = [];
  const xUm: number[] = [];
  const rho_Ccm3: number[] = [];
  const Efield_Vcm: number[] = [];
  const psi_V: number[] = [];
  const ec_eV: number[] = [];
  const zeroBiasEc_eV: number[] = [];
  const ev_eV: number[] = [];
  const ei_eV: number[] = [];
  const efn_eV: number[] = [];
  const efp_eV: number[] = [];
  const n_cm3: number[] = [];
  const p_cm3: number[] = [];

  // Reference: P-side quasi-Fermi E_Fp = 0 eV; P-bulk E_iP = eqP.ei_eV - eqP.ef_eV (includes intrinsic offset!)
  const eiP = eqP.ei_eV - eqP.ef_eV;

  for (let i = 0; i < samples; i++) {
    const ui = -1 + (2 * i) / (samples - 1);
    const x_um = ui * xHalfUm;
    const x_cm = ui * xHalfCm;
    u.push(ui);
    xUm.push(x_um);

    let rho = 0;
    let E = 0;
    let psi = 0;

    if (x_cm < -xp_cm) {
      rho = 0;
      E = 0;
      psi = 0;
    } else if (x_cm >= -xp_cm && x_cm < 0) {
      rho = -Q_E * Na;
      const dx = x_cm + xp_cm;
      E = -(Q_E * Na * dx) / EPS_SI;
      psi = (Q_E * Na * dx * dx) / (2 * EPS_SI);
    } else if (x_cm >= 0 && x_cm <= xn_cm) {
      rho = Q_E * Nd;
      const dx = xn_cm - x_cm;
      E = -(Q_E * Nd * dx) / EPS_SI;
      psi = Veff - (Q_E * Nd * dx * dx) / (2 * EPS_SI);
    } else {
      rho = 0;
      E = 0;
      psi = Veff;
    }

    rho_Ccm3.push(rho);
    Efield_Vcm.push(E);
    psi_V.push(psi);

    const ei = eiP - psi;
    ei_eV.push(ei);
    ec_eV.push(ei + Eg / 2 - eiOffset_eV);
    ev_eV.push(ei - Eg / 2 - eiOffset_eV);

    // Zero-bias conduction-band reference on the same spatial axis (for biased dashed overlay)
    const { xp_cm: xp0, xn_cm: xn0 } = computeW(0);
    let psi0 = 0;
    if (x_cm < -xp0) psi0 = 0;
    else if (x_cm < 0) {
      const dx0 = x_cm + xp0;
      psi0 = (Q_E * Na * dx0 * dx0) / (2 * EPS_SI);
    } else if (x_cm <= xn0) {
      const dx0 = xn0 - x_cm;
      psi0 = Vd - (Q_E * Nd * dx0 * dx0) / (2 * EPS_SI);
    } else {
      psi0 = Vd;
    }
    const ei0 = eiP - psi0;
    zeroBiasEc_eV.push(ei0 + Eg / 2 - eiOffset_eV);

    let nVal: number;
    let pVal: number;
    let efnOut: number;
    let efpOut: number;
    if (x_cm < -xp_cm) {
      // Exact finite-base hyperbolic sine solution in P-neutral region (NO 0.15*Ln fake length!)
      const uP = -xp_cm - x_cm;
      const shape = finiteBaseRatio(uP, Wp_cm, Ln_cm);
      const deltaN = np0 * injDisp * shape;
      nVal = Math.max(1e-12, np0 + deltaN);
      pVal = Math.max(1e-12, pBulk + Math.max(0, deltaN));
      efpOut = 0;
      efnOut = ei + Vt * Math.log(nVal / ni);
    } else if (x_cm > xn_cm) {
      // Exact finite-base hyperbolic sine solution in N-neutral region (NO 0.15*Lp fake length!)
      const uN = x_cm - xn_cm;
      const shape = finiteBaseRatio(uN, Wn_cm, Lp_cm);
      const deltaP = pn0 * injDisp * shape;
      pVal = Math.max(1e-12, pn0 + deltaP);
      nVal = Math.max(1e-12, nBulk + Math.max(0, deltaP));
      efnOut = V;
      efpOut = ei - Vt * Math.log(pVal / ni);
    } else {
      efnOut = V;
      efpOut = 0;
      nVal = Math.max(1e-12, ni * Math.exp(Math.max(-60, Math.min(60, (efnOut - ei) / Vt))));
      pVal = Math.max(1e-12, ni * Math.exp(Math.max(-60, Math.min(60, (ei - efpOut) / Vt))));
    }

    n_cm3.push(nVal);
    p_cm3.push(pVal);
    efn_eV.push(efnOut);
    efp_eV.push(efpOut);
  }

  // Exact long-base & finite-base saturation current densities (Meng Qingju p. 77 eq. 2-3-17, Liu Enke p. 166)
  const cothWp = cothSafe(WpOverLn);
  const cothWn = cothSafe(WnOverLp);
  const JsLong_Acm2 = Q_E * ((eqP.Dn * np0) / Ln_cm + (eqN.Dp * pn0) / Lp_cm);
  const JsFinite_Acm2 = Q_E * ((eqP.Dn * np0) / Ln_cm) * cothWp + Q_E * ((eqN.Dp * pn0) / Lp_cm) * cothWn;
  const Js_Acm2 = JsFinite_Acm2;

  const evalCurrentComponents = (vBias: number): { jDiff_mA: number; jRg_mA: number; jTot_mA: number; W_um: number } => {
    const { W_cm: wBias } = computeW(vBias);
    const vCap = Math.min(vBias, Vd + 0.15);
    const jDiffA = Js_Acm2 * Math.expm1(Math.max(-60, Math.min(60, vCap / Vt)));
    // Sah-Noyce-Shockley depletion G-R current using W(vBias) recomputed at EACH bias!
    const jRgA =
      ((Q_E * ni * wBias) / (2 * tau_s)) * Math.expm1(Math.max(-60, Math.min(60, vCap / (2 * Vt))));
    const jDiff_mA = jDiffA * 1e3;
    const jRg_mA = jRgA * 1e3;
    return {
      jDiff_mA,
      jRg_mA,
      jTot_mA: includeRG ? jDiff_mA + jRg_mA : jDiff_mA,
      W_um: wBias * 1e4,
    };
  };

  const curr = evalCurrentComponents(V);

  const ivSweep: PNJunctionResult['ivSweep'] = [];
  const vMin = -3.0;
  const vMax = Math.min(1.05, Vd + 0.05);
  for (let i = 0; i <= 80; i++) {
    const vb = vMin + (i / 80) * (vMax - vMin);
    const c = evalCurrentComponents(vb);
    ivSweep.push({
      V: vb,
      J_mAcm2: c.jTot_mA,
      Jdiff_mAcm2: c.jDiff_mA,
      Jrg_mAcm2: c.jRg_mA,
      W_um: c.W_um,
    });
  }

  return {
    Na,
    Nd,
    T,
    V,
    Vd,
    Veff,
    highInjection,
    depletionApproxValid,
    includeRG,
    xp_um,
    xn_um,
    W_um,
    Emax_kVcm: Emax_Vcm / 1e3,
    Cj_nFcm2: (EPS_SI / W_cm) * 1e9,
    J_mAcm2: curr.jTot_mA,
    Jdiff_mAcm2: curr.jDiff_mA,
    Jrg_mAcm2: curr.jRg_mA,
    Js_mAcm2: Js_Acm2 * 1e3,
    JsLong_mAcm2: JsLong_Acm2 * 1e3,
    JsFinite_mAcm2: JsFinite_Acm2 * 1e3,
    Ln_um: Ln_cm * 1e4,
    Lp_um: Lp_cm * 1e4,
    Wp_um,
    Wn_um,
    WpOverLn,
    WnOverLp,
    eiOffset_eV,
    u,
    xUm,
    rho_Ccm3,
    Efield_Vcm,
    psi_V,
    ec_eV,
    zeroBiasEc_eV,
    ev_eV,
    ei_eV,
    efn_eV,
    efp_eV,
    n_cm3,
    p_cm3,
    ivSweep,
    xWindowUm: xHalfUm * 2,
  };
}
