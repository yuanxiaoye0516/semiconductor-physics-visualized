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
  xp_um: number;
  xn_um: number;
  W_um: number;
  Emax_kVcm: number;
  Cj_nFcm2: number;
  J_mAcm2: number;
  Js_mAcm2: number;
  JsLong_mAcm2: number;
  JsFinite_mAcm2: number;
  Ln_um: number;
  Lp_um: number;
  Wp_um: number;
  Wn_um: number;
  // Spatial profiles along normalized u in [-1, 1]
  u: number[];
  xUm: number[];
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
  // I-V sweep curve
  ivSweep: { V: number; J_mAcm2: number }[];
  xWindowUm: number;
}

function softFloorBarrier(rawBarrier: number, Vt: number): number {
  const floor = 2 * Vt;
  const diff = rawBarrier - floor;
  // softplus: floor + Vt * ln(1 + exp(diff / Vt)) -> smoothly floors at 2*Vt
  if (diff / Vt > 35) return rawBarrier;
  if (diff / Vt < -35) return floor;
  return floor + Vt * Math.log(1 + Math.exp(diff / Vt));
}

export function solvePNJunction(
  Na: number,
  Nd: number,
  T: number,
  V: number,
  samples = 141,
  Wp_um = 45,
  Wn_um = 45
): PNJunctionResult {
  const eqP = solveEquilibriumCarriers(0, Na, T);
  const eqN = solveEquilibriumCarriers(Nd, 0, T);
  const Vt = thermalVoltage(T);
  const ni = eqP.ni;

  const Vd = Math.max(0.05, Vt * Math.log((Na * Nd) / (ni * ni)));
  const rawBarrier = Vd - V;
  const Veff = softFloorBarrier(rawBarrier, Vt);
  const highInjection = V > Vd - 2.5 * Vt;

  const xp_cm = Math.sqrt((2 * EPS_SI * Veff * Nd) / (Q_E * Na * (Na + Nd)));
  const xn_cm = Math.sqrt((2 * EPS_SI * Veff * Na) / (Q_E * Nd * (Na + Nd)));
  const W_cm = xp_cm + xn_cm;
  const Emax_Vcm = -(Q_E * Na * xp_cm) / EPS_SI; // negative, points N -> P

  // Choose spatial window wide enough for depletion width + diffusion tails
  const xp_um = xp_cm * 1e4;
  const xn_um = xn_cm * 1e4;
  const W_um = W_cm * 1e4;
  const xHalfUm = Math.max(2.2, Math.min(18, Math.max(xp_um, xn_um) * 2.6 + 1.0));
  const xHalfCm = xHalfUm * 1e-4;

  // Minority diffusion lengths (representative Si tau ~ 0.5 us)
  const tau_s = 0.5e-6;
  const Ln_cm = Math.sqrt(eqP.Dn * tau_s);
  const Lp_cm = Math.sqrt(eqN.Dp * tau_s);

  const np0 = (ni * ni) / Na;
  const pn0 = (ni * ni) / Nd;
  const Vcap = Math.min(V, Vd - 0.04); // avoid non-physical exponential blowup in display profiles
  const injFactor = Math.exp(Math.max(-40, Math.min(32, Vcap / Vt))) - 1;

  const u: number[] = [];
  const xUm: number[] = [];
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

  const Eg = eqP.Eg;
  // Set E_Fp = 0 eV on P side as energy reference; on N side E_Fn = -q * V
  // In P neutral bulk: E_iP - E_Fp = Vt * ln(Na / ni)
  const eiP = Vt * Math.log(Na / ni);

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
    ec_eV.push(ei + Eg / 2);
    ev_eV.push(ei - Eg / 2);

    // Carrier concentration & quasi-Fermi levels across P, depletion, and N
    // Convention: P-bulk grounded (psi = 0, E_Fp = 0), N-bulk biased at E_Fn = +V (so psi_N = V_D - V).
    let nVal: number;
    let pVal: number;
    let efnOut: number;
    let efpOut: number;
    if (x_cm < -xp_cm) {
      const dist = -xp_cm - x_cm;
      const deltaN = np0 * injFactor * Math.exp(-dist / Math.max(1e-5, Ln_cm * 0.15));
      nVal = Math.max(1e-6, np0 + deltaN);
      pVal = Math.max(1e-6, Na + Math.max(0, deltaN));
      efpOut = 0;
      efnOut = ei + Vt * Math.log(nVal / ni);
    } else if (x_cm > xn_cm) {
      const dist = x_cm - xn_cm;
      const deltaP = pn0 * injFactor * Math.exp(-dist / Math.max(1e-5, Lp_cm * 0.15));
      pVal = Math.max(1e-6, pn0 + deltaP);
      nVal = Math.max(1e-6, Nd + Math.max(0, deltaP));
      efnOut = V;
      efpOut = ei - Vt * Math.log(pVal / ni);
    } else {
      // Standard Shockley flat quasi-Fermi approximation across depletion region: E_Fn = +V, E_Fp = 0
      efnOut = V;
      efpOut = 0;
      nVal = Math.max(1e-6, ni * Math.exp(Math.max(-35, Math.min(35, (efnOut - ei) / Vt))));
      pVal = Math.max(1e-6, ni * Math.exp(Math.max(-35, Math.min(35, (ei - efpOut) / Vt))));
    }

    n_cm3.push(nVal);
    p_cm3.push(pVal);

    efn_eV.push(efnOut);
    efp_eV.push(efpOut);
  }

  // Ideal Shockley + finite-base coth(W/L) + depletion RG current density (mA/cm^2)
  const Wp_cm = Math.max(0.5e-4, Wp_um * 1e-4);
  const Wn_cm = Math.max(0.5e-4, Wn_um * 1e-4);
  const cothWp = 1 / Math.tanh(Math.max(0.02, Math.min(20, Wp_cm / Math.max(1e-6, Ln_cm))));
  const cothWn = 1 / Math.tanh(Math.max(0.02, Math.min(20, Wn_cm / Math.max(1e-6, Lp_cm))));
  const JsLong_Acm2 = Q_E * ni * ni * (eqP.Dn / (Na * Ln_cm) + eqN.Dp / (Nd * Lp_cm));
  const JsFinite_Acm2 =
    Q_E * ni * ni * ((eqP.Dn / (Na * Ln_cm)) * cothWp + (eqN.Dp / (Nd * Lp_cm)) * cothWn);
  const Js_Acm2 = JsFinite_Acm2;
  const calcJ = (vBias: number): number => {
    const vEff = Math.min(vBias, Vd + 0.08);
    const jDiff = Js_Acm2 * (Math.exp(Math.max(-40, Math.min(34, vEff / Vt))) - 1);
    const jRg =
      ((Q_E * ni * W_cm) / (2 * tau_s)) * (Math.exp(Math.max(-40, Math.min(34, vEff / (2 * Vt)))) - 1);
    const totalA = jDiff + jRg;
    return totalA * 1e3; // mA/cm^2
  };

  const ivSweep: { V: number; J_mAcm2: number }[] = [];
  const vMin = -3.0;
  const vMax = Math.min(1.05, Vd + 0.05);
  for (let i = 0; i <= 80; i++) {
    const vb = vMin + (i / 80) * (vMax - vMin);
    ivSweep.push({ V: vb, J_mAcm2: calcJ(vb) });
  }

  return {
    Na,
    Nd,
    T,
    V,
    Vd,
    Veff,
    highInjection,
    xp_um,
    xn_um,
    W_um,
    Emax_kVcm: Emax_Vcm / 1e3,
    Cj_nFcm2: (EPS_SI / W_cm) * 1e9,
    J_mAcm2: calcJ(V),
    Js_mAcm2: Js_Acm2 * 1e3,
    JsLong_mAcm2: JsLong_Acm2 * 1e3,
    JsFinite_mAcm2: JsFinite_Acm2 * 1e3,
    Ln_um: Ln_cm * 1e4,
    Lp_um: Lp_cm * 1e4,
    Wp_um,
    Wn_um,
    u,
    xUm,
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
    ivSweep,
    xWindowUm: xHalfUm * 2,
  };
}
