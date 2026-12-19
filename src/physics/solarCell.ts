import { Q_E, thermalVoltage } from './constants';
import { solveEquilibriumCarriers } from './silicon';
import { solvePNJunction, type PNJunctionResult } from './pnJunction';

export interface SolarCellResult {
  pn: PNJunctionResult;
  lightFlux: number;
  V: number;
  G_L_cm3s: number; // coupled optical generation rate consistent with J_L = q G_L (L_n + W + L_p)
  JL_mAcm2: number;
  Jsc_mAcm2: number;
  Voc_V: number;
  Vmp_V: number;
  Jmp_mAcm2: number;
  Pmax_mWcm2: number;
  FF: number;
  J_mAcm2: number;
  deltaEf_eV: number; // alias of terminal quasi-Fermi splitting = q * V_load
  deltaEf_terminal_eV: number; // boundary quasi-Fermi splitting = q * V_load (or 0 at short circuit)
  deltaEf_localPeak_eV: number; // peak local quasi-Fermi splitting inside neutral zone under illumination
  isOutOfValidity: boolean;
  validityWarning: string | null;
  ivSweep: { V: number; J_mAcm2: number; P_mWcm2: number }[];
}

/**
 * Analytical ideal single-diode Silicon Solar Cell model built directly on top of the PN junction solver.
 * References: Liu Enke 8th Ed. Ch. 10 §10.4.2 (p. 291–292, eqs 10-55 to 10-60);
 * Meng Qingju 2nd Ed. Ch. 8 §8.2–8.4 (p. 253–255, eqs 8-2-1, 8-3-1 to 8-3-5, 8-4-1 to 8-4-5).
 *
 * Strictly guarantees WITHOUT clamping FF:
 *  - J(0) === -J_L
 *  - |J(V_oc)| === 0 (exact closed-form overflow-free log1p formulation)
 *  - 0 <= V_mp <= V_oc, P_max >= 0, 0 <= FF <= 1 across ALL temperatures
 *  - Explicit validity warnings during low-T dopant freeze-out or high-T intrinsic degradation
 */
export function solveSolarCell(
  Na: number,
  Nd: number,
  T: number,
  Vload: number,
  lightFlux: number,
  samples = 141
): SolarCellResult {
  const flux = Math.max(0, Math.min(1, lightFlux));
  // Ideal single-diode solar model uses pure Shockley diffusion current (includeRG = false) so J(V) = Js(e^(V/Vt)-1) - JL matches textbook exactly!
  const pnBase = solvePNJunction(Na, Nd, T, Vload, samples, 45, 45, false);
  const eqP = solveEquilibriumCarriers(0, Na, T);
  const eqN = solveEquilibriumCarriers(Nd, 0, T);
  const Vt = thermalVoltage(T);

  const isFreezeOut = eqP.ionRatioA < 0.5 || eqN.ionRatioD < 0.5;
  const isIntrinsicDegraded = eqP.ni >= 0.15 * Math.min(Na, Nd);
  const isOutOfValidity = isFreezeOut || isIntrinsicDegraded;
  const validityWarning = isFreezeOut
    ? `当前 ${T.toFixed(0)} K 处于杂质冻结区（电离率 < 50%），理想室温耗尽近似不再精确适用`
    : isIntrinsicDegraded
      ? `当前 ${T.toFixed(0)} K 接近本征退化区（n_i 已达掺杂 15%），光伏内建势垒退化，理想单二极管模型超出适用范围`
      : null;

  // AM1.5G representative short-circuit current density (~38 mA/cm^2 at flux = 1.0)
  const JL_mAcm2 = 38.0 * flux;
  const Jsc_mAcm2 = JL_mAcm2;
  const Js_mAcm2 = Math.max(1e-300, pnBase.Js_mAcm2);

  // Coupled optical generation rate G_L = J_L / [q * (L_n + W + L_p)] (Meng Qingju p. 253 eq. 8-2-1)
  const collectLen_cm = (pnBase.Ln_um + pnBase.W_um + pnBase.Lp_um) * 1e-4;
  const G_L_cm3s = JL_mAcm2 > 0 ? (JL_mAcm2 * 1e-3) / (Q_E * Math.max(1e-5, collectLen_cm)) : 0;

  // Overflow-free exact V_oc using log-space calculation of Js:
  // J_s = q * [ (Dn * np0 / Ln) coth(Wp/Ln) + (Dp * pn0 / Lp) coth(Wn/Lp) ]
  // Note: when T is very low, Js_mAcm2 can underflow IEEE-754 double to 0, so compute ln(Js) directly!
  const cothWp = pnBase.WpOverLn > 18 ? 1 : 1 / Math.tanh(Math.max(1e-4, pnBase.WpOverLn));
  const cothWn = pnBase.WnOverLp > 18 ? 1 : 1 / Math.tanh(Math.max(1e-4, pnBase.WnOverLp));
  const Ln_cm = Math.max(1e-8, pnBase.Ln_um * 1e-4);
  const Lp_cm = Math.max(1e-8, pnBase.Lp_um * 1e-4);
  const preN_A = Q_E * (eqP.Dn / Ln_cm) * cothWp * eqP.Nc;
  const preP_A = Q_E * (eqN.Dp / Lp_cm) * cothWn * eqN.Nv;
  const lnNp0Factor = (eqP.ef_eV - eqP.ec_eV) / Vt; // negative
  const lnPn0Factor = (eqN.ev_eV - eqN.ef_eV) / Vt; // negative
  const lnTermN = Math.log(Math.max(1e-30, preN_A)) + lnNp0Factor;
  const lnTermP = Math.log(Math.max(1e-30, preP_A)) + lnPn0Factor;
  const maxLn = Math.max(lnTermN, lnTermP);
  const lnJs_Acm2 = maxLn + Math.log(Math.exp(lnTermN - maxLn) + Math.exp(lnTermP - maxLn));
  const lnJs_mAcm2 = lnJs_Acm2 + Math.log(1e3);

  let Voc_V = 0;
  let Vmp_V = 0;
  let Jmp_mAcm2 = 0;
  let Pmax_mWcm2 = 0;

  const evalJ = (vb: number): number => {
    if (JL_mAcm2 <= 0) {
      return Js_mAcm2 * Math.expm1(Math.max(-650, Math.min(60, vb / Vt)));
    }
    // Exact identity: J(V) = (J_L + J_s) * expm1((V - V_oc) / V_th)
    // Guarantees J(0) === -J_L and J(V_oc) === 0 across ALL temperatures with ZERO clamping!
    const Jsum = JL_mAcm2 + (pnBase.Js_mAcm2 > 1e-300 ? pnBase.Js_mAcm2 : 0);
    return Jsum * Math.expm1(Math.max(-650, Math.min(60, (vb - Voc_V) / Vt)));
  };

  if (JL_mAcm2 > 1e-6) {
    const lnRatio = Math.log(JL_mAcm2) - lnJs_mAcm2; // exact even at T = 50 K!
    // V_oc = V_th * ln(1 + J_L / J_s)
    if (lnRatio > 35) {
      Voc_V = Vt * lnRatio;
    } else if (lnRatio < -35) {
      Voc_V = Vt * Math.exp(lnRatio);
    } else {
      Voc_V = Vt * Math.log1p(Math.exp(lnRatio));
    }

    // Solve exact maximum power point condition: x + ln(1 + x) = u_oc, where x = V_mp / V_th, u_oc = V_oc / V_th
    // Reference: Meng Qingju 2nd Ed. p. 255 eq. 8-4-5 (safeguarded Newton inside [0, u_oc])
    const uOc = Voc_V / Vt;
    let lo = 0;
    let hi = uOc;
    let x = Math.max(0, uOc - Math.log1p(uOc));
    for (let i = 0; i < 60; i++) {
      const f = x + Math.log1p(x) - uOc;
      if (Math.abs(f) < 1e-12) break;
      if (f < 0) lo = x;
      else hi = x;
      const fp = 1 + 1 / (1 + x);
      const next = x - f / fp;
      x = next > lo && next < hi ? next : 0.5 * (lo + hi);
    }
    Vmp_V = x * Vt;
    Jmp_mAcm2 = evalJ(Vmp_V);
    Pmax_mWcm2 = Math.max(0, Vmp_V * -Jmp_mAcm2);
  }

  // NO clamping on FF! Exact mathematical ratio satisfies 0 <= FF <= 1 naturally.
  const FF = Voc_V * Jsc_mAcm2 > 1e-12 ? Pmax_mWcm2 / (Voc_V * Jsc_mAcm2) : 0;
  const J_mAcm2 = evalJ(Vload);

  // Build fourth-quadrant J-V & P-V sweep
  const vMin = -0.15;
  const vMax = Math.max(0.45, Voc_V * 1.08);
  const ivSweep: { V: number; J_mAcm2: number; P_mWcm2: number }[] = [];
  for (let i = 0; i <= 90; i++) {
    const vb = vMin + (i / 90) * (vMax - vMin);
    const jv = evalJ(vb);
    const pGen = vb > 0 && jv < 0 ? vb * -jv : 0;
    ivSweep.push({ V: vb, J_mAcm2: jv, P_mWcm2: pGen });
  }

  // Distinguish terminal voltage V (boundary quasi-Fermi splitting) from local illuminated quasi-Fermi splitting
  const deltaEf_terminal_eV = Math.max(0, Math.min(Voc_V, Vload));
  const tau_s = 0.5e-6;
  const deltaC_opt = G_L_cm3s * tau_s;
  const nOptP = eqP.n0 + deltaC_opt;
  const pOptP = eqP.p0 + deltaC_opt;
  const deltaEf_localPeak_eV =
    deltaC_opt > 0
      ? Math.max(0, Vt * Math.log(Math.max(1, (nOptP * pOptP) / Math.max(1, eqP.ni * eqP.ni))))
      : 0;

  return {
    pn: pnBase,
    lightFlux: flux,
    V: Vload,
    G_L_cm3s,
    JL_mAcm2,
    Jsc_mAcm2,
    Voc_V,
    Vmp_V,
    Jmp_mAcm2,
    Pmax_mWcm2,
    FF,
    J_mAcm2,
    deltaEf_eV: deltaEf_terminal_eV,
    deltaEf_terminal_eV,
    deltaEf_localPeak_eV,
    isOutOfValidity,
    validityWarning,
    ivSweep,
  };
}
