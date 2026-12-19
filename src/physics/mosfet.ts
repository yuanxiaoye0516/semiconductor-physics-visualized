import { EPS_SI, Q_E, thermalVoltage } from './constants';
import { solveEquilibriumCarriers } from './silicon';
import { solveMOS } from './mos';

export interface MosfetResult {
  Vgs: number;
  Vds: number;
  Vfb: number;
  Vt: number;
  VdsSat: number;
  Qox_1e10: number;
  Cox_nFcm2: number;
  Kn_mAV2: number;
  lambda: number;
  Id_mA: number;
  gm_mS: number;
  regime: 'cutoff-subthreshold' | 'linear' | 'saturation';
  // Spatial profile along channel x in [0, L] (u in [-1, 1])
  u: number[];
  channelV: number[]; // V(x)
  qnSheetNorm: number[]; // |Qn(x)| normalized 0..1 (drives 3D tapered inversion wedge!)
  qnSheet_uCcm2: number[]; // physical |Qn(x)| (uC/cm^2)
  xdNorm: number[]; // depletion depth normalized
  // Exact linear |Qn|-V trapezoid representation for gradual-channel integral visualization
  qnVTrapezoid: { V: number; Qn_uCcm2: number }[];
  // Active output curve at exact LIVE V_GS so operating point always lies on its own curve!
  activeOutputCurve: { vgs: number; points: { Vds: number; Id_mA: number }[] };
  // Output characteristic curves Id vs Vds
  idCurves: { vgs: number; points: { Vds: number; Id_mA: number }[] }[];
  // Transfer curve Id vs Vgs at current fixed Vds
  transferCurve: { Vgs: number; Id_mA: number }[];
}

/**
 * Numerically stable, unclamped softplus: ln(1 + exp(x)) = max(x, 0) + log1p(exp(-|x|)).
 * Never plateaus at large positive x!
 */
export function softplus(x: number): number {
  return Math.max(x, 0) + Math.log1p(Math.exp(-Math.abs(x)));
}

/**
 * All-region C^1-continuous gradual-channel charge integral using composite Simpson quadrature:
 *   I_D = K_n * [1 + lambda * softplus_pos(Vds - VdsSat)] * integral_0^Vds eta * softplus((Vgs - Vt - V) / eta) dV
 *
 * Properties:
 *  - Strong-inversion linear region (Vgs > Vt, Vds < Vgs - Vt): matches Sah equation K_n [(Vgs-Vt)Vds - Vds^2/2]
 *  - Strong-inversion saturation (Vds >= Vgs - Vt): matches (1/2) K_n (Vgs - Vt)^2 (1 + lambda (Vds - VdsSat))
 *  - Subthreshold (Vgs < Vt): smooth exponential diffusion current with zero jump at V_T
 *  - Never clamps high Vgs! gm = dId/dVgs is strictly positive and matches finite differences.
 *
 * References: Meng Qingju 2nd Ed. Ch. 6 §6.5 (p. 214 eqs 6-5-1 to 6-5-4, p. 216 eq 6-5-9),
 * channel-length modulation (p. 217), small-signal gm (p. 218 eqs 6-6-4 to 6-6-6).
 */
export function solveMOSFET(
  Na: number,
  tox_nm: number,
  Vgs: number,
  Vds: number,
  T: number,
  phiM = 4.65,
  samples = 81,
  Qox_1e10 = 0
): MosfetResult {
  // Pass Qox_1e10 directly to solveMOS so Stage XI & Stage XII share the EXACT same Vfb and Vt!
  const mos = solveMOS(Na, tox_nm, Vgs, T, phiM, 41, Qox_1e10);
  const eq = solveEquilibriumCarriers(0, Na, T);
  const Vt_therm = thermalVoltage(T);
  const Vt = mos.Vt_threshold;
  const Cox = mos.Cox_nFcm2 * 1e-9; // F/cm^2

  // Effective surface mobility ~ 0.55 * bulk low-field mobility due to interface roughness scattering
  const muEff = 0.55 * eq.muN;
  const WoverL = 10;
  const K = WoverL * muEff * Cox; // A/V^2

  // Subthreshold ideality factor n = 1 + C_d / C_ox
  const xdMax_cm = Math.max(1e-6, mos.xdMax_um * 1e-4);
  const Cd = EPS_SI / xdMax_cm;
  const nIdeality = 1 + Cd / Math.max(1e-12, Cox);
  const eta = nIdeality * Vt_therm;
  const lambda = 0.03; // channel-length modulation (V^-1)

  const integrateCharge = (vg: number, a: number, b: number, nSeg = 32): number => {
    if (b <= a) return 0;
    const h = (b - a) / nSeg;
    const qAt = (v: number) => eta * softplus((vg - Vt - v) / eta);
    let sum = qAt(a) + qAt(b);
    for (let i = 1; i < nSeg; i++) {
      sum += (i % 2 === 1 ? 4 : 2) * qAt(a + i * h);
    }
    return (h / 3) * sum;
  };

  const evalId_A = (vg: number, vd: number): number => {
    const vdPos = Math.max(0, vd);
    if (vdPos <= 0) return 0;
    // Split integration around pinch-off knee V_k for high quadrature accuracy across all Vds
    const vov = vg - Vt;
    const vk = Math.max(0, Math.min(vdPos, vov));
    const integral =
      (vk > 0 ? integrateCharge(vg, 0, vk, 24) : 0) +
      (vdPos > vk ? integrateCharge(vg, vk, Math.min(vdPos, vk + 12 * eta), 24) : 0);
    const excessV = Math.max(0, vdPos - Math.max(0, vov));
    const clm = 1 + lambda * excessV;
    return Math.max(0, K * integral * clm);
  };

  const Id_A = evalId_A(Vgs, Vds);
  const dV = 1e-3;
  const gm_S = Math.max(0, (evalId_A(Vgs + dV, Vds) - evalId_A(Vgs - dV, Vds)) / (2 * dV));

  const VdsSat = Math.max(0, Vgs - Vt);
  let regime: MosfetResult['regime'] = 'cutoff-subthreshold';
  if (Vgs <= Vt) regime = 'cutoff-subthreshold';
  else if (Vds < VdsSat) regime = 'linear';
  else regime = 'saturation';

  // Spatial channel potential V(x) & inversion charge sheet |Qn(x)| along u in [-1, 1]
  const u: number[] = [];
  const channelV: number[] = [];
  const qnSheetNorm: number[] = [];
  const qnSheet_uCcm2: number[] = [];
  const xdNorm: number[] = [];

  const vovPos = Math.max(0, Vgs - Vt);
  const vDrainGradual = Math.min(Math.max(0, Vds), vovPos);
  const maxRefVov = 3.0;

  for (let i = 0; i < samples; i++) {
    const ui = -1 + (2 * i) / (samples - 1);
    const frac = 0.5 * (ui + 1);
    u.push(ui);

    let vx = 0;
    if (vovPos > 1e-4) {
      const ratio = vDrainGradual / vovPos;
      const eps = 0.06;
      const endTerm = (1 - ratio) * (1 - ratio);
      const term = Math.max(0, 1 - frac * (2 * ratio - ratio * ratio));
      const root0 = Math.sqrt(1 + eps);
      const denom = root0 - Math.sqrt(endTerm + eps);
      vx = denom > 1e-9 ? vDrainGradual * ((root0 - Math.sqrt(term + eps)) / denom) : vDrainGradual * frac;
      if (Vds > vDrainGradual && frac > 0.72) {
        const pFrac = (frac - 0.72) / 0.28;
        vx += (Vds - vDrainGradual) * pFrac * pFrac * (3 - 2 * pFrac);
      }
    } else {
      vx = Vds * frac;
    }
    channelV.push(vx);

    const localVov = Math.max(0, vovPos - Math.min(vx, vovPos));
    qnSheetNorm.push(Vgs > Vt ? Math.min(1, localVov / maxRefVov) : 0);
    qnSheet_uCcm2.push(Vgs > Vt ? Cox * localVov * 1e6 : 0);

    const depPotential = Math.max(0.05, 2 * mos.psiB + vx);
    const depDepth = Math.sqrt((2 * EPS_SI * depPotential) / (Q_E * Na));
    xdNorm.push(Math.min(1.8, depDepth / Math.max(1e-7, mos.xdMax_um * 1e-4)));
  }

  // Exact linear |Q_n|-V trapezoid vertices for change-of-variable visualization
  const qnVTrapezoid: { V: number; Qn_uCcm2: number }[] = [];
  const vMaxTrap = Math.max(0.05, vDrainGradual);
  for (let i = 0; i <= 20; i++) {
    const v = (i / 20) * vMaxTrap;
    qnVTrapezoid.push({ V: v, Qn_uCcm2: Vgs > Vt ? Cox * Math.max(0, vovPos - v) * 1e6 : 0 });
  }

  // Active output curve at exact LIVE V_GS
  const activeOutputCurve = {
    vgs: Number(Vgs.toFixed(2)),
    points: Array.from({ length: 51 }, (_, k) => {
      const vd = (k / 50) * 5.0;
      return { Vds: vd, Id_mA: evalId_A(Vgs, vd) * 1e3 };
    }),
  };

  // Output curve family for reference V_GS values
  const vgSteps = [
    Math.max(Vt + 0.5, 1.2),
    Math.max(Vt + 1.2, 2.0),
    Math.max(Vt + 2.0, 2.8),
    Math.max(Vt + 2.8, 3.6),
  ];
  const idCurves = vgSteps.map((vg) => ({
    vgs: Number(vg.toFixed(2)),
    points: Array.from({ length: 51 }, (_, k) => {
      const vd = (k / 50) * 5.0;
      return { Vds: vd, Id_mA: evalId_A(vg, vd) * 1e3 };
    }),
  }));

  // Transfer curve I_D vs V_GS at exact fixed current V_DS
  const transferCurve: { Vgs: number; Id_mA: number }[] = [];
  for (let k = 0; k <= 60; k++) {
    const vg = (k / 60) * 4.5;
    transferCurve.push({ Vgs: vg, Id_mA: evalId_A(vg, Math.max(0, Vds)) * 1e3 });
  }

  return {
    Vgs,
    Vds,
    Vfb: mos.Vfb,
    Vt,
    VdsSat,
    Qox_1e10,
    Cox_nFcm2: mos.Cox_nFcm2,
    Kn_mAV2: K * 1e3,
    lambda,
    Id_mA: Id_A * 1e3,
    gm_mS: gm_S * 1e3,
    regime,
    u,
    channelV,
    qnSheetNorm,
    qnSheet_uCcm2,
    xdNorm,
    qnVTrapezoid,
    activeOutputCurve,
    idCurves,
    transferCurve,
  };
}
