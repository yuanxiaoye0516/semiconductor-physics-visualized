import { EPS_SI, Q_E, thermalVoltage } from './constants';
import { solveEquilibriumCarriers } from './silicon';
import { solveMOS } from './mos';

export interface MosfetResult {
  Vgs: number;
  Vds: number;
  Vt: number;
  VdsSat: number;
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
  xdNorm: number[]; // depletion depth normalized
  // Output characteristic curves Id vs Vds
  idCurves: { vgs: number; points: { Vds: number; Id_mA: number }[] }[];
  // Transfer curve Id vs Vgs at current Vds
  transferCurve: { Vgs: number; Id_mA: number }[];
}

/**
 * N-channel enhancement MOSFET solver reusing MOS threshold & oxide capacitance.
 * Includes smooth subthreshold diffusion current, linear triode, and pinched-off saturation.
 */
export function solveMOSFET(
  Na: number,
  tox_nm: number,
  Vgs: number,
  Vds: number,
  T: number,
  phiM = 4.65,
  samples = 81
): MosfetResult {
  const mos = solveMOS(Na, tox_nm, Vgs, T, phiM, 41);
  const eq = solveEquilibriumCarriers(0, Na, T);
  const Vt_therm = thermalVoltage(T);
  const Vt = mos.Vt_threshold;
  const Cox = mos.Cox_nFcm2 * 1e-9; // F/cm^2

  // Effective surface mobility ~ 0.55 * bulk mobility due to interface scattering
  const muEff = 0.55 * eq.muN;
  const WoverL = 10; // W/L = 10
  const K = WoverL * muEff * Cox; // A/V^2

  // Subthreshold ideality factor n = 1 + C_d / C_ox
  const xdMax_cm = Math.max(1e-6, mos.xdMax_um * 1e-4);
  const Cd = EPS_SI / xdMax_cm;
  const nIdeality = 1 + Cd / Math.max(1e-12, Cox);
  const Isub0 = K * (nIdeality - 1) * Vt_therm * Vt_therm;
  const lambda = 0.03; // channel length modulation V^-1

  const evalId_A = (vg: number, vd: number): number => {
    const vdPos = Math.max(0, vd);
    const vov = vg - Vt;
    // Smooth overdrive interpolation so subthreshold & above-threshold join C^1-smoothly
    const vovSmooth = nIdeality * Vt_therm * Math.log(1 + Math.exp(Math.max(-30, Math.min(35, vov / (nIdeality * Vt_therm)))));
    const vdsat = vovSmooth;
    const vdEff = Math.min(vdPos, vdsat);
    const idAbove = K * (vovSmooth * vdEff - 0.5 * vdEff * vdEff) * (1 + lambda * Math.max(0, vdPos - vdsat));
    const idSub =
      Isub0 *
      Math.exp(Math.max(-35, Math.min(0, vov / (nIdeality * Vt_therm)))) *
      (1 - Math.exp(-vdPos / Vt_therm));
    return idAbove + (vov < 0 ? idSub : 0);
  };

  const Id_A = evalId_A(Vgs, Vds);
  const dV = 0.02;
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
  const xdNorm: number[] = [];

  const vovPos = Math.max(0, Vgs - Vt);
  const vDrainGradual = Math.min(Math.max(0, Vds), vovPos);
  const maxRefVov = 3.0; // normalization reference for visual thickness

  for (let i = 0; i < samples; i++) {
    const ui = -1 + (2 * i) / (samples - 1);
    const frac = 0.5 * (ui + 1); // 0 source -> 1 drain
    u.push(ui);

    let vx = 0;
    if (vovPos > 1e-4) {
      const ratio = vDrainGradual / vovPos;
      // Gradual channel V(x) regularized smoothly across all linear-to-pinch-off ratios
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

    const depPotential = Math.max(0.05, 2 * mos.psiB + vx);
    const depDepth = Math.sqrt((2 * EPS_SI * depPotential) / (Q_E * Na));
    xdNorm.push(Math.min(1.8, depDepth / Math.max(1e-7, mos.xdMax_um * 1e-4)));
  }

  // Output curve family for Vgs steps
  const vgSteps = [
    Math.max(Vt + 0.5, 1.2),
    Math.max(Vt + 1.2, 2.0),
    Math.max(Vt + 2.0, 2.8),
    Math.max(Vt + 2.8, 3.6),
  ];
  const idCurves = vgSteps.map((vg) => {
    const pts: { Vds: number; Id_mA: number }[] = [];
    for (let k = 0; k <= 50; k++) {
      const vd = (k / 50) * 5.0;
      pts.push({ Vds: vd, Id_mA: evalId_A(vg, vd) * 1e3 });
    }
    return { vgs: Number(vg.toFixed(2)), points: pts };
  });

  const transferCurve: { Vgs: number; Id_mA: number }[] = [];
  for (let k = 0; k <= 50; k++) {
    const vg = (k / 50) * 4.5;
    transferCurve.push({ Vgs: vg, Id_mA: evalId_A(vg, Math.max(0.1, Vds)) * 1e3 });
  }

  return {
    Vgs,
    Vds,
    Vt,
    VdsSat,
    Cox_nFcm2: mos.Cox_nFcm2,
    Kn_mAV2: K * 1e3,
    lambda,
    Id_mA: Id_A * 1e3,
    gm_mS: gm_S * 1e3,
    regime,
    u,
    channelV,
    qnSheetNorm,
    xdNorm,
    idCurves,
    transferCurve,
  };
}
