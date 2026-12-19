import { EPS_SI, Q_E, thermalVoltage } from './constants';
import { solveEquilibriumCarriers } from './silicon';

export interface BJTResult {
  Vbe: number;
  Vce: number;
  Vcb: number;
  Wb_um: number;
  WbEff_um: number;
  Ln_um: number;
  gamma: number; // emitter injection efficiency
  alphaT: number; // base transport factor
  alpha: number; // common-base gain
  beta: number; // common-emitter gain
  Ic_mA: number;
  Ib_mA: number;
  Ie_mA: number;
  mode: 'active' | 'saturation' | 'cutoff' | 'reverse-active';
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
  // Output characteristic family Ic vs Vce for multiple Ib
  icCurves: { ib_uA: number; points: { Vce: number; Ic_mA: number }[] }[];
}

export function solveBJT(
  Ne: number,
  Nb: number,
  Nc: number,
  Wb_um: number,
  Vbe: number,
  Vce: number,
  T: number,
  samples = 141
): BJTResult {
  const Vt = thermalVoltage(T);
  const eqE = solveEquilibriumCarriers(Ne, 0, T);
  const eqB = solveEquilibriumCarriers(0, Nb, T);
  const ni = eqB.ni;
  const Eg = eqB.Eg;

  const Vcb = Vce - Vbe;
  const Vbc = -Vcb;

  // Built-in potentials
  const VdE = Math.max(0.1, Vt * Math.log((Ne * Nb) / (ni * ni)));
  const VdC = Math.max(0.1, Vt * Math.log((Nc * Nb) / (ni * ni)));

  // Effective barrier & depletion widths into base
  const VebBarrier = Math.max(2 * Vt, VdE - Vbe);
  const VcbBarrier = Math.max(2 * Vt, VdC + Vcb);

  const xpE_cm = Math.sqrt((2 * EPS_SI * VebBarrier * Ne) / (Q_E * Nb * (Ne + Nb)));
  const xnE_cm = Math.sqrt((2 * EPS_SI * VebBarrier * Nb) / (Q_E * Ne * (Ne + Nb)));
  const xpC_cm = Math.sqrt((2 * EPS_SI * VcbBarrier * Nc) / (Q_E * Nb * (Nc + Nb)));
  const xnC_cm = Math.sqrt((2 * EPS_SI * VcbBarrier * Nb) / (Q_E * Nc * (Nc + Nb)));

  const Wb_cm = Math.max(0.15e-4, Wb_um * 1e-4);
  // Early effect: base width modulated by depletion extensions
  const WbEff_cm = Math.max(0.08e-4, Wb_cm - 0.5 * (xpE_cm + xpC_cm));
  const WbEff_um = WbEff_cm * 1e4;

  // Diffusion lengths (tauB ~ 0.15 us so Ln ~ 20 um at 300K, making Wb=0.8 um << Ln -> high beta,
  // while dragging Wb up to 15-30 um clearly collapses beta!)
  const tauB_s = 0.08e-6;
  const Ln_cm = Math.sqrt(eqB.Dn * tauB_s);
  const Ln_um = Ln_cm * 1e4;
  const LpE_cm = Math.sqrt(eqE.Dp * 0.05e-6);

  // Base transport factor alphaT = 1 / cosh(Wb_eff / Ln)
  const wOverL = Math.min(12, WbEff_cm / Math.max(1e-6, Ln_cm));
  const alphaT = 1 / Math.cosh(wOverL);
  // Emitter injection efficiency gamma
  const gammaDen =
    1 + (eqE.Dp * Nb * Ln_cm * Math.tanh(wOverL)) / Math.max(1e-12, eqB.Dn * Ne * LpE_cm);
  const gamma = 1 / gammaDen;

  const alpha = Math.min(0.998, Math.max(0.01, gamma * alphaT));
  const beta = alpha / (1 - alpha);

  // Active device cross-section area A = 1e-4 cm^2
  const area = 1e-4;
  const nb0 = (ni * ni) / Nb;
  const Is_A = (area * Q_E * eqB.Dn * nb0) / Math.max(1e-5, WbEff_cm);

  // Ebers-Moll currents with capped exponent for numerical hygiene
  const expBE = Math.exp(Math.max(-35, Math.min(26, Vbe / Vt))) - 1;
  const expBC = Math.exp(Math.max(-35, Math.min(26, Vbc / Vt))) - 1;

  const alphaR = 0.45 * alphaT;
  const If = Is_A * expBE;
  const Ir = (Is_A * alpha / alphaR) * expBC;

  const Ic_A = alpha * If - Ir;
  const Ie_A = If - alphaR * Ir;
  const Ib_A = Ie_A - Ic_A;

  let mode: BJTResult['mode'] = 'active';
  if (Vbe < 0.35 && Vbc < 0.35) mode = 'cutoff';
  else if (Vbe >= 0.35 && Vbc >= 0.2) mode = 'saturation';
  else if (Vbe < 0.35 && Vbc >= 0.35) mode = 'reverse-active';

  // Spatial grid: Emitter [-2, -wNorm], Base [-wNorm, wNorm], Collector [wNorm, 2]
  // Map u in [-1, 1] onto physical xUm in [-Xhalf, Xhalf]
  const baseVisualHalfUm = Math.max(0.5, Wb_um * 0.5);
  const xHalfUm = Math.max(3.5, Wb_um * 1.35 + 2.0);
  const uE = -baseVisualHalfUm / xHalfUm; // BE metallurgical junction u
  const uC = baseVisualHalfUm / xHalfUm; // BC metallurgical junction u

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

  const expBE_disp = Math.exp(Math.max(-30, Math.min(24, Math.min(Vbe, VdE - 0.05) / Vt))) - 1;
  const expBC_disp = Math.exp(Math.max(-30, Math.min(24, Math.min(Vbc, VdC - 0.05) / Vt))) - 1;

  // Potential relative to Emitter: Emitter psi=0 -> Base rises by VebBarrier -> Collector rises further by VcbBarrier
  const psiBase = VebBarrier;
  const psiColl = VebBarrier + (Vcb >= 0 ? VcbBarrier - VdE * 0.0 : VcbBarrier);
  const eiE = -Vt * Math.log(Ne / ni);

  for (let i = 0; i < samples; i++) {
    const ui = -1 + (2 * i) / (samples - 1);
    const xu = ui * xHalfUm;
    const x_cm = xu * 1e-4;
    const xBE_cm = uE * xHalfUm * 1e-4;
    const xBC_cm = uC * xHalfUm * 1e-4;
    u.push(ui);
    xUm.push(xu);

    let rho = 0;
    let E = 0;
    let psi = 0;

    // Smooth analytic junctions centered at xBE_cm and xBC_cm
    const dE = x_cm - xBE_cm;
    const dC = x_cm - xBC_cm;
    const xEL = -xnE_cm;
    const xER = xpE_cm;
    const xCL = -xpC_cm;
    const xCR = xnC_cm;

    if (dE >= xEL && dE < 0) {
      // N+ Emitter depletion (+)
      rho = Q_E * Ne;
      const dx = dE - xEL;
      E = (Q_E * Ne * dx) / EPS_SI;
      psi = -(Q_E * Ne * dx * dx) / (2 * EPS_SI);
    } else if (dE >= 0 && dE <= xER) {
      // P Base BE depletion (-)
      rho = -Q_E * Nb;
      const dx = xER - dE;
      E = (Q_E * Nb * dx) / EPS_SI;
      psi = -VebBarrier + (Q_E * Nb * dx * dx) / (2 * EPS_SI);
    } else if (dC >= xCL && dC < 0) {
      // P Base BC depletion (-)
      rho = -Q_E * Nb;
      const dx = dC - xCL;
      E = -(Q_E * Nb * dx) / EPS_SI;
      psi = -VebBarrier + (Q_E * Nb * dx * dx) / (2 * EPS_SI);
    } else if (dC >= 0 && dC <= xCR) {
      // N Collector depletion (+)
      rho = Q_E * Nc;
      const dx = xCR - dC;
      E = -(Q_E * Nc * dx) / EPS_SI;
      psi = -VebBarrier + VcbBarrier - (Q_E * Nc * dx * dx) / (2 * EPS_SI);
    } else if (dE < xEL) {
      psi = 0;
    } else if (dE > xER && dC < xCL) {
      psi = -psiBase;
    } else {
      psi = -VebBarrier + VcbBarrier;
    }

    rho_Ccm3.push(rho);
    Efield_Vcm.push(E);
    psi_V.push(psi);

    const ei = eiE - psi;
    ei_eV.push(ei);
    ec_eV.push(ei + Eg / 2);
    ev_eV.push(ei - Eg / 2);

    // Smooth quasi-Fermi levels without artificial depletion-region spikes:
    // Emitter: E_Fn = 0; Base: E_Fp = -Vbe; Collector: E_Fn = -Vce.
    let nVal = Ne;
    let pVal = (ni * ni) / Ne;
    let efnOut = 0;
    let efpOut = -Vbe;
    if (dE < xEL) {
      nVal = Ne;
      pVal = Math.max(1e-6, (ni * ni) / Ne + ((ni * ni) / Ne) * expBE_disp * Math.exp(dE / Math.max(1e-5, LpE_cm * 0.2)));
      efnOut = 0;
      efpOut = Math.min(0, Math.max(-Vbe, ei - Vt * Math.log(pVal / ni)));
    } else if (dE >= xEL && dE <= xER) {
      // BE depletion region: flat E_Fn = 0, flat E_Fp = -Vbe
      efnOut = 0;
      efpOut = -Vbe;
      nVal = Math.max(1e-6, ni * Math.exp(Math.max(-35, Math.min(35, (efnOut - ei) / Vt))));
      pVal = Math.max(1e-6, ni * Math.exp(Math.max(-35, Math.min(35, (ei - efpOut) / Vt))));
    } else if (dE > xER && dC < xCL) {
      // Neutral Base: minority electron diffusion from E_Fn = 0 toward BC edge
      const z = Math.max(0, Math.min(1, dE / Math.max(1e-6, Wb_cm)));
      const argW = Math.min(10, Wb_cm / Math.max(1e-6, Ln_cm));
      const sinhW = Math.sinh(argW);
      const deltaN =
        (nb0 * expBE_disp * Math.sinh(argW * (1 - z)) + nb0 * expBC_disp * Math.sinh(argW * z)) /
        Math.max(1e-6, sinhW);
      nVal = Math.max(1e-6, nb0 + deltaN);
      pVal = Math.max(1e-6, Nb + Math.max(0, deltaN));
      efpOut = -Vbe;
      const efnDiff = ei + Vt * Math.log(nVal / ni);
      const lo = Math.min(0, -Vce);
      const hi = Math.max(0, -Vce);
      efnOut = Math.max(lo, Math.min(hi, efnDiff));
    } else if (dC >= xCL && dC <= xCR) {
      // BC depletion region: smooth bridge from Base minority level to Collector E_Fn = -Vce
      const fracC = (dC - xCL) / Math.max(1e-9, xCR - xCL);
      efnOut = -Vce * (0.25 + 0.75 * fracC);
      efpOut = -Vbe;
      nVal = Math.max(1e-6, ni * Math.exp(Math.max(-35, Math.min(35, (efnOut - ei) / Vt))));
      pVal = Math.max(1e-6, ni * Math.exp(Math.max(-35, Math.min(35, (ei - efpOut) / Vt))));
    } else {
      nVal = Nc;
      pVal = Math.max(1e-6, (ni * ni) / Nc + ((ni * ni) / Nc) * expBC_disp * Math.exp(-dC / Math.max(1e-5, Ln_cm * 0.2)));
      efnOut = -Vce;
      efpOut = Math.min(0, Math.max(-Vce - Math.abs(Vbe), ei - Vt * Math.log(pVal / ni)));
    }

    n_cm3.push(nVal);
    p_cm3.push(pVal);
    efn_eV.push(efnOut);
    efp_eV.push(efpOut);
    void psiColl;
  }

  // Output characteristic family Ic vs Vce for 4 base currents (uA)
  const ibTargets_uA = [10, 25, 45, 70];
  const Va = 35; // Early voltage (V)
  const icCurves = ibTargets_uA.map((ib_uA) => {
    const pts: { Vce: number; Ic_mA: number }[] = [];
    for (let k = 0; k <= 50; k++) {
      const vce = (k / 50) * 5.0;
      const satFactor = Math.tanh(vce / 0.22);
      const ic_mA = beta * (ib_uA * 1e-3) * satFactor * (1 + vce / Va);
      pts.push({ Vce: vce, Ic_mA: ic_mA });
    }
    return { ib_uA, points: pts };
  });

  return {
    Vbe,
    Vce,
    Vcb,
    Wb_um,
    WbEff_um,
    Ln_um,
    gamma,
    alphaT,
    alpha,
    beta,
    Ic_mA: Ic_A * 1e3,
    Ib_mA: Ib_A * 1e3,
    Ie_mA: Ie_A * 1e3,
    mode,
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
    icCurves,
  };
}
