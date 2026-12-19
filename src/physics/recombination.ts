import { thermalVoltage } from './constants';
import { solveEquilibriumCarriers, type EquilibriumResult } from './silicon';
import type { RecombMaterial, RecombMode, RecombModel } from '../state/types';

export interface RecombinationInput {
  Nd: number;
  Na: number;
  T: number;
  lampOn: boolean;
  lightFlux: number; // 0..1
  tau_us: number; // nominal effective lifetime in us (0.1..4.0)
  mode: RecombMode; // 'transient' (Mode A) | 'spatial' (Mode B)
  material: RecombMaterial; // 'n' (minority = holes: Dp, tau_p, Lp) | 'p' (minority = electrons: Dn, tau_n, Ln)
  model: RecombModel; // 'constant-tau' | 'coupled-mechanisms'
  time_us: number; // elapsed time cursor t in us (Mode A)
}

export interface RecombinationResult {
  eq: EquilibriumResult;
  mode: RecombMode;
  material: RecombMaterial;
  model: RecombModel;
  lampOn: boolean;
  minorityLabel: string;
  minoritySymbol: 'p' | 'n';
  tauSymbol: 'τp' | 'τn';
  diffSymbol: 'Dp' | 'Dn';
  lengthSymbol: 'Lp' | 'Ln';
  D_min: number; // cm^2/s
  tauNominal_us: number; // user-selected tau (us)
  tauEff_us: number; // effective lifetime used by kinetics (us)
  L_um: number; // sqrt(D_min * tauEff) in um
  g_cm3s: number; // live optical generation rate g (cm^-3 s^-1)
  gRef_cm3s: number; // reference generation rate (used for decay-after-lamp-off curve)
  deltaC_steady: number; // steady-state excess carrier density g * tauEff (cm^-3)
  deltaC_refSteady: number; // peak steady state before lamp turned off (cm^-3)
  deltaC_live: number; // live excess carrier density at current time_us (Mode A) or mean (Mode B)
  time_us: number; // clamped cursor
  timeMax_us: number; // curve horizontal span (us)
  // Self-consistent carrier concentrations at live state
  nLive: number;
  pLive: number;
  deltaEf_eV: number;
  // Recombination rates evaluated at live excess density
  U_direct: number;
  U_srh: number;
  U_auger: number;
  U_total: number;
  // Mode A transient curve Δc(t) over [0, timeMax_us]
  transientCurve: { t_us: number; deltaC: number }[];
  // Mode B steady-state spatial diffusion curve Δc(x) over [0, xMax_um]
  spatialCurve: { x_um: number; deltaC: number }[];
  xMax_um: number;
  // Spatial arrays aligned to u in [-1, 1] for 3D slice & probe consistency
  u: number[];
  xUm: number[];
  n_cm3: number[];
  p_cm3: number[];
  efn_eV: number[];
  efp_eV: number[];
  Dn_cm2s: number;
  Dp_cm2s: number;
  isLowInjection: boolean;
}

const G_SCALE_CM3S = 2.0e20; // At lightFlux = 0.78, tau = 1 us -> g = 1.56e20, deltaC_ss = 1.56e14 cm^-3

/**
 * Evaluates the three Silicon recombination mechanisms (cm^-3 s^-1) for a given excess density Δc.
 * Reference: Liu Enke 8th Ed. Ch. 5 §5.4 (SRH Eq. 5-44, direct, Auger).
 */
export function evalRecombinationRates(
  n: number,
  p: number,
  ni: number,
  tauSRH_s: number
): { U_direct: number; U_srh: number; U_auger: number; U_total: number } {
  const npExcess = Math.max(0, n * p - ni * ni);
  // Radiative direct coeff r ~ 2e-15 cm^3/s (indirect Si is small)
  const U_direct = 2e-15 * npExcess;
  // Symmetric midgap SRH center (E_t = E_i, tau_n0 = tau_p0 = tauSRH_s)
  const U_srh = npExcess / Math.max(1e-18, tauSRH_s * (n + p + 2 * ni));
  // Silicon Auger coefficients C_n = 2.8e-31, C_p = 9.9e-32 cm^6/s
  const U_auger = (2.8e-31 * n + 9.9e-32 * p) * npExcess;
  return {
    U_direct,
    U_srh,
    U_auger,
    U_total: U_direct + U_srh + U_auger,
  };
}

/**
 * Solves U_total(Δc) = G_L via log-space bisection for coupled-mechanisms mode.
 */
function solveCoupledSteadyExcess(
  n0: number,
  p0: number,
  ni: number,
  tauSRH_s: number,
  G_L: number
): number {
  if (G_L <= 0) return 0;
  let loLog = 6; // 1e6 cm^-3
  let hiLog = 20; // 1e20 cm^-3
  for (let i = 0; i < 64; i++) {
    const midLog = 0.5 * (loLog + hiLog);
    const dc = Math.pow(10, midLog);
    const { U_total } = evalRecombinationRates(n0 + dc, p0 + dc, ni, tauSRH_s);
    if (U_total < G_L) loLog = midLog;
    else hiLog = midLog;
  }
  return Math.pow(10, 0.5 * (loLog + hiLog));
}

/**
 * Single source of truth for Stage ⑤ Generation & Recombination.
 * Distinguishes clearly between:
 *  - Mode A (transient): uniform optical injection time response Δc(t) = g*τ(1 - e^-t/τ) (lamp ON)
 *    or exponential decay Δc(t) = Δc(0)e^-t/τ (lamp OFF).
 *  - Mode B (spatial): boundary optical injection steady-state diffusion Δc(x) = Δc(0)e^-x/L.
 *  - Material 'n' (minority holes: Dp, τp, Lp) vs 'p' (minority electrons: Dn, τn, Ln).
 */
export function solveRecombination(input: RecombinationInput, samples = 121): RecombinationResult {
  const NdUse = input.material === 'n' ? Math.max(1e14, input.Nd) : 0;
  const NaUse = input.material === 'p' ? Math.max(1e14, input.Na) : 0;
  const eq = solveEquilibriumCarriers(NdUse, NaUse, input.T);
  const Vt = thermalVoltage(input.T);

  const tauNominal_us = Math.max(0.1, Math.min(4.0, input.tau_us));
  const tauNominal_s = tauNominal_us * 1e-6;
  const fluxRef = Math.max(0.05, Math.min(1.0, input.lightFlux));
  const gRef_cm3s = fluxRef * G_SCALE_CM3S;
  const g_cm3s = input.lampOn ? gRef_cm3s : 0;

  // Steady-state excess concentration (ref = peak when lamp is ON, live steady = 0 when lamp is OFF)
  let deltaC_refSteady: number;
  let tauEff_s: number;
  if (input.model === 'coupled-mechanisms') {
    deltaC_refSteady = solveCoupledSteadyExcess(eq.n0, eq.p0, eq.ni, tauNominal_s, gRef_cm3s);
    const rRef = evalRecombinationRates(
      eq.n0 + deltaC_refSteady,
      eq.p0 + deltaC_refSteady,
      eq.ni,
      tauNominal_s
    );
    tauEff_s = rRef.U_total > 0 ? deltaC_refSteady / rRef.U_total : tauNominal_s;
  } else {
    deltaC_refSteady = gRef_cm3s * tauNominal_s;
    tauEff_s = tauNominal_s;
  }
  const deltaC_steady = input.lampOn ? deltaC_refSteady : 0;
  const tauEff_us = tauEff_s * 1e6;

  const D_min = input.material === 'n' ? eq.Dp : eq.Dn;
  const L_cm = Math.sqrt(Math.max(1e-6, D_min) * Math.max(1e-12, tauEff_s));
  const L_um = L_cm * 1e4;

  // Horizontal span of transient curve covers ~4 * tauEff (never clamps tau < 0.25 us!)
  const timeMax_us = Math.max(0.5, tauEff_us * 4.5);
  const time_us = Math.max(0, Math.min(timeMax_us, input.time_us));

  // Live excess concentration at cursor t
  let deltaC_live: number;
  if (input.mode === 'transient') {
    if (input.lampOn) {
      deltaC_live = deltaC_refSteady * (1 - Math.exp(-time_us / Math.max(1e-4, tauEff_us)));
    } else {
      deltaC_live = deltaC_refSteady * Math.exp(-time_us / Math.max(1e-4, tauEff_us));
    }
  } else {
    // Spatial mode: boundary concentration equals steady-state g*tau when lamp ON, 0 when OFF
    deltaC_live = input.lampOn ? deltaC_refSteady : 0;
  }

  const nLive = eq.n0 + deltaC_live;
  const pLive = eq.p0 + deltaC_live;
  const deltaEf_eV =
    deltaC_live > 0
      ? Math.max(0, Vt * Math.log(Math.max(1, (nLive * pLive) / Math.max(1, eq.ni * eq.ni))))
      : 0;

  const rates = evalRecombinationRates(nLive, pLive, eq.ni, tauNominal_s);
  const maj0 = input.material === 'n' ? eq.n0 : eq.p0;
  const isLowInjection = deltaC_live <= 0.1 * Math.max(1e10, maj0);

  // Mode A transient curve (0 .. timeMax_us) — exact tauEff_us with NO lower clamp at 0.25 us
  const transientCurve: { t_us: number; deltaC: number }[] = [];
  for (let i = 0; i <= 80; i++) {
    const t = (i / 80) * timeMax_us;
    const dc = input.lampOn
      ? deltaC_refSteady * (1 - Math.exp(-t / Math.max(1e-4, tauEff_us)))
      : deltaC_refSteady * Math.exp(-t / Math.max(1e-4, tauEff_us));
    transientCurve.push({ t_us: t, deltaC: dc });
  }

  // Mode B spatial decay curve (0 .. xMax_um)
  const xMax_um = Math.max(40, Math.min(260, L_um * 3.8));
  const spatialCurve: { x_um: number; deltaC: number }[] = [];
  for (let i = 0; i <= 80; i++) {
    const x = (i / 80) * xMax_um;
    const dc = deltaC_live * Math.exp(-x / Math.max(1e-3, L_um));
    spatialCurve.push({ x_um: x, deltaC: dc });
  }

  // Build spatial slice along u in [-1, 1] matching active mode
  const u: number[] = [];
  const xUm: number[] = [];
  const n_cm3: number[] = [];
  const p_cm3: number[] = [];
  const efn_eV: number[] = [];
  const efp_eV: number[] = [];
  for (let i = 0; i < samples; i++) {
    const ui = -1 + (2 * i) / (samples - 1);
    const frac = 0.5 * (ui + 1); // 0 at left illuminated face, 1 at right end
    const xPosUm = frac * xMax_um;
    const dcHere =
      input.mode === 'spatial'
        ? deltaC_live * Math.exp(-xPosUm / Math.max(1e-3, L_um))
        : deltaC_live;
    const nHere = eq.n0 + dcHere;
    const pHere = eq.p0 + dcHere;
    u.push(ui);
    xUm.push(xPosUm);
    n_cm3.push(nHere);
    p_cm3.push(pHere);
    efn_eV.push(eq.ei_eV + Vt * Math.log(Math.max(1e-6, nHere) / eq.ni));
    efp_eV.push(eq.ei_eV - Vt * Math.log(Math.max(1e-6, pHere) / eq.ni));
  }

  return {
    eq,
    mode: input.mode,
    material: input.material,
    model: input.model,
    lampOn: input.lampOn,
    minorityLabel: input.material === 'n' ? '少子空穴' : '少子电子',
    minoritySymbol: input.material === 'n' ? 'p' : 'n',
    tauSymbol: input.material === 'n' ? 'τp' : 'τn',
    diffSymbol: input.material === 'n' ? 'Dp' : 'Dn',
    lengthSymbol: input.material === 'n' ? 'Lp' : 'Ln',
    D_min,
    tauNominal_us,
    tauEff_us,
    L_um,
    g_cm3s,
    gRef_cm3s,
    deltaC_steady,
    deltaC_refSteady,
    deltaC_live,
    time_us,
    timeMax_us,
    nLive,
    pLive,
    deltaEf_eV,
    U_direct: rates.U_direct,
    U_srh: rates.U_srh,
    U_auger: rates.U_auger,
    U_total: rates.U_total,
    transientCurve,
    spatialCurve,
    xMax_um,
    u,
    xUm,
    n_cm3,
    p_cm3,
    efn_eV,
    efp_eV,
    Dn_cm2s: eq.Dn,
    Dp_cm2s: eq.Dp,
    isLowInjection,
  };
}
