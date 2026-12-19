import { CHI_SI, EPS_SI, Q_E, thermalVoltage } from './constants';
import { solveEquilibriumCarriers } from './silicon';

export interface JfetMesfetResult {
  kind: 'jfet' | 'mesfet';
  Nd: number;
  a_um: number; // half-channel thickness (um)
  Vp: number; // pinch-off potential (positive magnitude, V)
  Vd: number; // built-in junction/Schottky barrier potential (V)
  VgsOff: number; // gate-source cutoff voltage V_GS(off) = -(Vp - Vd)
  Vgs: number;
  Vds: number;
  VdsSat: number;
  Id_mA: number;
  Idss_mA: number;
  Ig_mA: number; // Forward Schottky gate leakage current (MESFET)
  gm_mS: number;
  modeType: 'depletion' | 'enhancement';
  pinchedOff: boolean;
  // Along channel x in [0, L] (mapped to u in [-1, 1])
  u: number[];
  channelOpenRatio: number[]; // (a - h(x)) / a in [0, 1]
  depletionDepth_um: number[]; // h(x)
  channelV: number[]; // V(x)
  // Output curves Id vs Vds for 4 Vgs
  idCurves: { vgs: number; points: { Vds: number; Id_mA: number }[] }[];
}

/**
 * Unified N-channel JFET (P+N gate) and MESFET (Schottky metal gate) solver.
 * Textbook gradual-channel model (Meng Qingju Ch. 5).
 */
export function solveJfetMesfet(
  kind: 'jfet' | 'mesfet',
  Nd: number,
  a_um: number,
  Vgs: number,
  Vds: number,
  T: number,
  phiM = 4.95,
  samples = 81
): JfetMesfetResult {
  const eqN = solveEquilibriumCarriers(Nd, 0, T);
  const Vt = thermalVoltage(T);
  const a_cm = Math.max(0.2e-4, a_um * 1e-4);

  // Built-in potential Vd
  let Vd: number;
  if (kind === 'jfet') {
    const NaGate = 5e18;
    Vd = Math.max(0.5, Vt * Math.log((NaGate * Nd) / (eqN.ni * eqN.ni)));
  } else {
    const phiBn = Math.max(0.35, phiM - CHI_SI);
    Vd = Math.max(0.25, phiBn - eqN.ecRelEf);
  }

  // Pinch-off voltage Vp = q * Nd * a^2 / (2 * eps_s)
  const Vp = (Q_E * Nd * a_cm * a_cm) / (2 * EPS_SI);
  const VgsOff = -(Vp - Vd);
  const VdsSat = Math.max(0, Vp - Vd + Vgs);
  const pinchedOff = Vds >= VdsSat || Vgs <= VgsOff;

  // Channel conductance parameter: I_P = (Z * q * mu_n * Nd * a) / L * Vp / 3
  // Representative Z/L = 12 (e.g. Z=60um, L=5um)
  const ZoverL = 12;
  const G0 = ZoverL * Q_E * eqN.muN * Nd * a_cm; // A/V
  const Ip = (G0 * Vp) / 3;

  const evalId_A = (vg: number, vd: number): number => {
    if (vg <= VgsOff) return 0;
    const vSat = Math.max(0, Vp - Vd + vg);
    const vEff = Math.min(Math.max(0, vd), vSat);
    const u0 = Math.max(0, (Vd - vg) / Vp);
    const uD = Math.max(0, (Vd - vg + vEff) / Vp);
    const core =
      (vEff / Vp) - (2 / 3) * (Math.pow(uD, 1.5) - Math.pow(u0, 1.5));
    // Mild channel-length modulation in saturation (lambda ~ 0.025 V^-1)
    const clm = vd > vSat ? 1 + 0.025 * (vd - vSat) : 1;
    return Math.max(0, G0 * Vp * core * clm);
  };

  const Id_A = evalId_A(Vgs, Vds);
  const Idss_A = evalId_A(0, Math.max(10, Vp));
  const dV = 0.02;
  const gm_S = Math.max(0, (evalId_A(Vgs + dV, Vds) - evalId_A(Vgs - dV, Vds)) / (2 * dV));

  // Forward Schottky gate thermionic leakage for MESFET when Vgs > 0.2 V
  const phiBnGate = Math.max(0.35, phiM - CHI_SI);
  const Ig_A =
    kind === 'mesfet' && Vgs > 0.2
      ? 112 * T * T * Math.exp(-phiBnGate / Vt) * (Math.exp(Math.min(28, Vgs / (1.15 * Vt))) - 1) * 1.5e-6
      : 0;
  const modeType: JfetMesfetResult['modeType'] = VgsOff < 0 ? 'depletion' : 'enhancement';

  // Spatial channel depletion profile h(x) along u in [-1, 1]
  const u: number[] = [];
  const channelOpenRatio: number[] = [];
  const depletionDepth_um: number[] = [];
  const channelV: number[] = [];

  const vDrainEff = Math.min(Math.max(0, Vds), VdsSat);
  for (let i = 0; i < samples; i++) {
    const ui = -1 + (2 * i) / (samples - 1);
    const frac = 0.5 * (ui + 1); // 0 at source, 1 at drain
    u.push(ui);

    // Approximate V(x) in gradual channel: monotonic concave rise towards drain
    const vx = vDrainEff * (1 - Math.sqrt(Math.max(0, 1 - 0.92 * frac))) / (1 - Math.sqrt(0.08));
    const vxFull = Vds > vDrainEff && frac > 0.85
      ? vx + (Vds - vDrainEff) * Math.pow((frac - 0.85) / 0.15, 2)
      : vx;
    channelV.push(vxFull);

    const hRatio = Math.min(
      0.97,
      Math.sqrt(Math.max(0.02, (Vd - Vgs + vx) / Math.max(0.1, Vp)))
    );
    const open = Vgs <= VgsOff ? 0.03 : Math.max(0.03, 1 - hRatio);
    channelOpenRatio.push(open);
    depletionDepth_um.push(hRatio * a_um);
  }

  const vgsList = [0, -0.3 * Math.abs(VgsOff), -0.6 * Math.abs(VgsOff), -0.85 * Math.abs(VgsOff)].map(
    (v) => Number(v.toFixed(2))
  );
  // Ensure current Vgs is included if distinct
  const idCurves = vgsList.map((vg) => {
    const pts: { Vds: number; Id_mA: number }[] = [];
    for (let k = 0; k <= 50; k++) {
      const vd = (k / 50) * 6.0;
      pts.push({ Vds: vd, Id_mA: evalId_A(vg, vd) * 1e3 });
    }
    return { vgs: vg, points: pts };
  });

  void Ip;

  return {
    kind,
    Nd,
    a_um,
    Vp,
    Vd,
    VgsOff,
    Vgs,
    Vds,
    VdsSat,
    Id_mA: Id_A * 1e3,
    Idss_mA: Idss_A * 1e3,
    Ig_mA: Ig_A * 1e3,
    gm_mS: gm_S * 1e3,
    modeType,
    pinchedOff,
    u,
    channelOpenRatio,
    depletionDepth_um,
    channelV,
    idCurves,
  };
}
