import { CHI_SI, EPS_SI, Q_E, thermalVoltage } from './constants';
import { solveEquilibriumCarriers } from './silicon';

export interface JfetMesfetResult {
  kind: 'jfet' | 'mesfet';
  gateStructure: 'double-gate' | 'single-gate'; // JFET: symmetric double-gate (total 2a, coeff 2); MESFET: single top Schottky gate (thickness a, coeff 1)
  conductanceFactor: 2 | 1;
  Nd: number;
  a_um: number; // half-channel thickness a (double-gate JFET) or total active thickness a (single-gate MESFET)
  Vp: number; // internal pinch-off potential V_P0 = q Nd a^2 / (2 eps_s) (positive magnitude, V)
  Vp0: number; // explicit alias of internal pinch-off potential V_P0 (V)
  Vd: number; // built-in junction/Schottky barrier potential (V)
  VgsOff: number; // external gate cutoff voltage V_GS(off) = V_D - V_P0 (<0 depletion-mode, >0 enhancement-mode)
  Vgs: number;
  Vds: number;
  VdsSat: number; // drain-end pinch-off saturation voltage max(0, V_GS - V_GS(off))
  Id_mA: number;
  Idss_mA: number;
  Ig_mA: number; // forward Schottky gate leakage current (MESFET)
  gm_mS: number;
  modeType: 'depletion' | 'enhancement';
  operatingState: 'cutoff' | 'linear' | 'pinched-saturated';
  pinchedOff: boolean; // drain-end pinched off (Vds >= VdsSat while operating in saturation or cutoff)
  // Along channel x in [0, L] (mapped to u in [-1, 1])
  u: number[];
  channelOpenRatio: number[]; // (a - w(x)) / a in [0, 1]
  depletionDepth_um: number[]; // w(x)
  channelV: number[]; // V(x)
  // Active output curve at exact LIVE V_GS so operating point always sits on its own curve!
  activeOutputCurve: { vgs: number; points: { Vds: number; Id_mA: number }[] };
  // Output curves Id vs Vds for reference Vgs family
  idCurves: { vgs: number; points: { Vds: number; Id_mA: number }[] }[];
  // Transfer curve Id vs Vgs at current fixed Vds
  transferCurve: { Vgs: number; Id_mA: number }[];
}

/**
 * Unified N-channel JFET (symmetric double-gate P+N, factor 2) and MESFET (single top Schottky gate, factor 1).
 * References: Meng Qingju 2nd Ed. Ch. 5 §5.2 (p. 173–175, eqs 5-2-1 to 5-2-6) & §5.7 (p. 184–185, eq. 5-7-1).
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
  const a_cm = Math.max(0.15e-4, a_um * 1e-4);
  const gateStructure = kind === 'jfet' ? 'double-gate' : 'single-gate';
  const conductanceFactor: 2 | 1 = kind === 'jfet' ? 2 : 1;

  // Built-in potential V_D
  let Vd: number;
  if (kind === 'jfet') {
    const NaGate = 5e18;
    const eqGate = solveEquilibriumCarriers(0, NaGate, T);
    Vd = Math.max(0.5, eqN.ef_eV - eqGate.ef_eV);
  } else {
    const phiBn = Math.max(0.30, phiM - CHI_SI);
    Vd = Math.max(0.20, phiBn - eqN.ecRelEf);
  }

  // Internal pinch-off potential V_P0 = q Nd a^2 / (2 eps_s) (Meng Qingju eq. 5-2-3)
  const Vp0 = (Q_E * Nd * a_cm * a_cm) / (2 * EPS_SI);
  // External gate cutoff voltage: V_GS(off) = V_D - V_P0 (negative = depletion/normally-ON; positive = enhancement/normally-OFF)
  const VgsOff = Vd - Vp0;
  const VdsSat = Math.max(0, Vgs - VgsOff);

  const isCutoff = Vgs <= VgsOff;
  const pinchedOff = isCutoff || Vds >= VdsSat;
  const operatingState: JfetMesfetResult['operatingState'] = isCutoff
    ? 'cutoff'
    : Vds >= VdsSat
      ? 'pinched-saturated'
      : 'linear';

  // Metallurgical channel conductance G0 (Meng Qingju eq. 5-2-6: 2*q*a*Z*mu_n*Nd/L for double-gate JFET; half for single-gate MESFET)
  const ZoverL = 12;
  const G0 = conductanceFactor * ZoverL * Q_E * eqN.muN * Nd * a_cm; // A/V

  const evalId_A = (vg: number, vd: number): number => {
    if (vg <= VgsOff) return 0;
    const vSat = Math.max(0, vg - VgsOff);
    const vEff = Math.min(Math.max(0, vd), vSat);
    const u0 = Math.max(0, (Vd - vg) / Vp0);
    const uD = Math.max(0, (Vd - vg + vEff) / Vp0);
    const core = vEff / Vp0 - (2 / 3) * (Math.pow(uD, 1.5) - Math.pow(u0, 1.5));
    const clm = vd > vSat ? 1 + 0.025 * (vd - vSat) : 1;
    return Math.max(0, G0 * Vp0 * core * clm);
  };

  const Id_A = evalId_A(Vgs, Vds);
  const Idss_A = VgsOff < 0 ? evalId_A(0, Math.max(0, -VgsOff)) : 0;
  const dV = 0.015;
  const gm_S = Math.max(0, (evalId_A(Vgs + dV, Vds) - evalId_A(Vgs - dV, Vds)) / (2 * dV));

  // Forward Schottky gate thermionic leakage for MESFET when V_GS > 0.2 V
  const phiBnGate = Math.max(0.30, phiM - CHI_SI);
  const Ig_A =
    kind === 'mesfet' && Vgs > 0.2
      ? 112 * T * T * Math.exp(-phiBnGate / Vt) * Math.expm1(Math.min(55, Vgs / (1.15 * Vt))) * 1.5e-6
      : 0;
  const modeType: JfetMesfetResult['modeType'] = VgsOff < 0 ? 'depletion' : 'enhancement';

  // Spatial channel depletion profile w(x) along u in [-1, 1]
  const u: number[] = [];
  const channelOpenRatio: number[] = [];
  const depletionDepth_um: number[] = [];
  const channelV: number[] = [];

  const vDrainEff = Math.min(Math.max(0, Vds), VdsSat);
  for (let i = 0; i < samples; i++) {
    const ui = -1 + (2 * i) / (samples - 1);
    const frac = 0.5 * (ui + 1); // 0 source -> 1 drain
    u.push(ui);

    const vx =
      (vDrainEff * (1 - Math.sqrt(Math.max(0, 1 - 0.92 * frac)))) / (1 - Math.sqrt(0.08));
    const vxFull =
      Vds > vDrainEff && frac > 0.85
        ? vx + (Vds - vDrainEff) * Math.pow((frac - 0.85) / 0.15, 2)
        : vx;
    channelV.push(vxFull);

    const hRatio = Math.min(
      0.97,
      Math.sqrt(Math.max(0.02, (Vd - Vgs + vx) / Math.max(0.05, Vp0)))
    );
    const open = isCutoff ? 0.03 : Math.max(0.03, 1 - hRatio);
    channelOpenRatio.push(open);
    depletionDepth_um.push(hRatio * a_um);
  }

  // Output curve at exact LIVE V_GS
  const activeOutputCurve = {
    vgs: Number(Vgs.toFixed(2)),
    points: Array.from({ length: 51 }, (_, k) => {
      const vd = (k / 50) * 6.0;
      return { Vds: vd, Id_mA: evalId_A(Vgs, vd) * 1e3 };
    }),
  };

  // Reference family spans active gate range for either depletion or enhancement mode
  const vgsList =
    modeType === 'depletion'
      ? [0, 0.3 * VgsOff, 0.6 * VgsOff, 0.85 * VgsOff]
      : [VgsOff + 0.15, VgsOff + 0.35, VgsOff + 0.55, VgsOff + 0.75];
  const idCurves = vgsList.map((vgRaw) => {
    const vg = Number(vgRaw.toFixed(2));
    return {
      vgs: vg,
      points: Array.from({ length: 51 }, (_, k) => {
        const vd = (k / 50) * 6.0;
        return { Vds: vd, Id_mA: evalId_A(vg, vd) * 1e3 };
      }),
    };
  });

  // Transfer curve I_D vs V_GS at exact fixed current V_DS
  const vgMin = Math.min(-4.0, VgsOff - 0.6, Vgs - 0.5);
  const vgMax = Math.max(modeType === 'enhancement' ? VgsOff + 1.0 : 0.6, Vgs + 0.4);
  const transferCurve = Array.from({ length: 61 }, (_, k) => {
    const vg = vgMin + (k / 60) * (vgMax - vgMin);
    return { Vgs: vg, Id_mA: evalId_A(vg, Vds) * 1e3 };
  });

  return {
    kind,
    gateStructure,
    conductanceFactor,
    Nd,
    a_um,
    Vp: Vp0,
    Vp0,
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
    operatingState,
    pinchedOff,
    u,
    channelOpenRatio,
    depletionDepth_um,
    channelV,
    activeOutputCurve,
    idCurves,
    transferCurve,
  };
}
