import { thermalVoltage } from './constants';
import { solvePNJunction, type PNJunctionResult } from './pnJunction';

export interface SolarCellResult {
  pn: PNJunctionResult;
  lightFlux: number;
  V: number;
  JL_mAcm2: number;
  Jsc_mAcm2: number;
  Voc_V: number;
  Vmp_V: number;
  Jmp_mAcm2: number;
  Pmax_mWcm2: number;
  FF: number;
  J_mAcm2: number;
  deltaEf_eV: number;
  ivSweep: { V: number; J_mAcm2: number; P_mWcm2: number }[];
}

/**
 * Analytical Silicon Solar Cell model built directly on top of the PN junction solver.
 * Superposes photocurrent J_L onto dark Shockley + RG current: J(V) = J_dark(V) - J_L.
 * References: Liu Enke Ch. 10 §10.4; Meng Qingju Ch. 8.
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
  const pnBase = solvePNJunction(Na, Nd, T, Vload, samples);
  const Vt = thermalVoltage(T);

  // Representative AM1.5G silicon short-circuit current density (~38 mA/cm^2 at flux = 1.0)
  const JL_mAcm2 = 38.0 * flux;
  const Jsc_mAcm2 = JL_mAcm2;

  const evalDark = (vb: number): number => {
    const vClamped = Math.min(vb, pnBase.Vd + 0.08);
    const jDiff = pnBase.Js_mAcm2 * (Math.exp(Math.max(-40, Math.min(34, vClamped / Vt))) - 1);
    return jDiff;
  };
  const evalJ = (vb: number): number => evalDark(vb) - JL_mAcm2;

  // Solve exact open-circuit voltage V_oc via bisection where J(V_oc) = 0
  let Voc_V = 0;
  if (JL_mAcm2 > 1e-4) {
    let lo = 0;
    let hi = Math.max(0.2, Math.min(1.25, pnBase.Vd + 0.15));
    while (evalJ(hi) < 0 && hi < 1.35) hi += 0.05;
    for (let i = 0; i < 60; i++) {
      const mid = 0.5 * (lo + hi);
      if (evalJ(mid) < 0) lo = mid;
      else hi = mid;
    }
    Voc_V = 0.5 * (lo + hi);
  }

  // Sweep 4th quadrant (-0.15 V to Voc + 0.06 V) to locate MPP and FF
  const vMin = -0.15;
  const vMax = Math.max(0.45, Voc_V + 0.06);
  const ivSweep: { V: number; J_mAcm2: number; P_mWcm2: number }[] = [];
  let Vmp_V = 0;
  let Jmp_mAcm2 = 0;
  let Pmax_mWcm2 = 0;

  for (let i = 0; i <= 90; i++) {
    const vb = vMin + (i / 90) * (vMax - vMin);
    const jv = evalJ(vb);
    const pGen = vb > 0 && jv < 0 ? vb * (-jv) : 0; // mW/cm^2
    if (pGen > Pmax_mWcm2) {
      Pmax_mWcm2 = pGen;
      Vmp_V = vb;
      Jmp_mAcm2 = jv;
    }
    ivSweep.push({ V: vb, J_mAcm2: jv, P_mWcm2: pGen });
  }

  const FF = Voc_V * Jsc_mAcm2 > 1e-5 ? Pmax_mWcm2 / (Voc_V * Jsc_mAcm2) : 0;
  const J_mAcm2 = evalJ(Vload);
  const deltaEf_eV = Math.max(0, Math.min(Voc_V, Vload > 0 ? Vload : Voc_V * 0.55));

  return {
    pn: pnBase,
    lightFlux: flux,
    V: Vload,
    JL_mAcm2,
    Jsc_mAcm2,
    Voc_V,
    Vmp_V,
    Jmp_mAcm2,
    Pmax_mWcm2,
    FF,
    J_mAcm2,
    deltaEf_eV,
    ivSweep,
  };
}
