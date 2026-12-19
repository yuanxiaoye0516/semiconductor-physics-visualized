import { EPS_SI, Q_E, thermalVoltage } from './constants';
import { solveEquilibriumCarriers } from './silicon';

export interface BJTResult {
  Vbe: number;
  Vce: number;
  Vcb: number;
  Wb_um: number; // geometric base width W_B0 (um)
  WbEff_um: number; // effective neutral base width W_B,eff (um) after subtracting xpE & xpC
  Ln_um: number;
  gamma: number; // emitter injection efficiency
  alphaT: number; // base transport factor sech(Wb_eff / Ln)
  alpha: number; // common-base gain gamma * alphaT (no arbitrary 0.998 cap!)
  beta: number; // common-emitter gain alpha / (1 - alpha)
  Ic_mA: number;
  Ib_mA: number;
  Ie_mA: number;
  highInjection: boolean;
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
  // Active output curve evaluated at exact LIVE Ib_mA so the operating point sits identically on its curve!
  activeCurve: { ib_uA: number; points: { Vce: number; Ic_mA: number }[] };
  // Reference family Ic vs Vce for comparison
  icCurves: { ib_uA: number; points: { Vce: number; Ic_mA: number }[] }[];
}

function cothSafe(x: number): number {
  const xc = Math.max(1e-4, x);
  return xc > 18 ? 1 : 1 / Math.tanh(xc);
}

function cschSafe(x: number): number {
  const xc = Math.max(1e-4, x);
  if (xc > 18) return 2 * Math.exp(-xc);
  return 1 / Math.sinh(xc);
}

function safeExpm1(x: number): number {
  return Math.expm1(Math.max(-650, Math.min(60, x)));
}

/**
 * Unified finite-base Ebers-Moll NPN BJT solver.
 * References: Meng Qingju 2nd Ed. Ch. 3 §3.2 (p. 111–112 eqs 3-2-1 to 3-2-12),
 * §3.3 (p. 116–117 eqs 3-3-16 to 3-3-22), §3.4 (p. 120 eqs 3-4-5, 3-4-6).
 *
 * Strictly satisfies:
 *  - I_E = I_C + I_B to machine precision
 *  - Monotonic I_C(V_BE) across forward-active low-injection regime (no V_BE/V_t <= 26 cap!)
 *  - No artificial 0.998 cap on alpha
 *  - Exact neutral-base sinh minority profile over [0, W_B,eff]
 *  - Operating point (V_CE, I_C) sits identically on `activeCurve` for the live I_B
 */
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
  const eqC = solveEquilibriumCarriers(Nc, 0, T);
  const ni = eqB.ni;
  const Eg = eqB.Eg;
  const area = 1e-4; // 1e-4 cm^2 active emitter area

  const VdE = Math.max(0.1, eqE.ef_eV - eqB.ef_eV);
  const VdC = Math.max(0.1, eqC.ef_eV - eqB.ef_eV);

  const tauB_s = 0.08e-6;
  const Ln_cm = Math.sqrt(eqB.Dn * tauB_s);
  const Ln_um = Ln_cm * 1e4;
  const LpE_cm = Math.sqrt(eqE.Dp * 0.05e-6);
  const LpC_cm = Math.sqrt(eqC.Dp * 0.08e-6);

  const nb0 = eqB.n0;
  const pE0 = eqE.p0;
  const pC0 = eqC.p0;
  const Wb_cm = Math.max(0.15e-4, Wb_um * 1e-4);

  const evalCore = (vbe: number, vce: number) => {
    const vcb = vce - vbe;
    const vbc = -vcb;
    const VebBarrier = Math.max(2 * Vt, VdE - vbe);
    const VcbBarrier = Math.max(2 * Vt, VdC + vcb);

    const xpE_cm = Math.sqrt((2 * EPS_SI * VebBarrier * Ne) / (Q_E * Nb * (Ne + Nb)));
    const xnE_cm = Math.sqrt((2 * EPS_SI * VebBarrier * Nb) / (Q_E * Ne * (Ne + Nb)));
    const xpC_cm = Math.sqrt((2 * EPS_SI * VcbBarrier * Nc) / (Q_E * Nb * (Nc + Nb)));
    const xnC_cm = Math.sqrt((2 * EPS_SI * VcbBarrier * Nb) / (Q_E * Nc * (Nc + Nb)));

    // Exact effective neutral base width (geometric width minus BE & BC depletion encroachment)
    const WbEff_cm = Math.max(0.05e-4, Wb_cm - xpE_cm - xpC_cm);
    const wOverL = Math.max(1e-4, WbEff_cm / Math.max(1e-8, Ln_cm));

    const alphaT = 1 / Math.cosh(Math.min(18, wOverL));
    const cothW = cothSafe(wOverL);
    const cschW = cschSafe(wOverL);

    const qADnNb0OverL = (area * Q_E * eqB.Dn * nb0) / Math.max(1e-8, Ln_cm);
    const qADpE = (area * Q_E * eqE.Dp * pE0) / Math.max(1e-8, LpE_cm);
    const qADpC = (area * Q_E * eqC.Dp * pC0) / Math.max(1e-8, LpC_cm);

    // Exact emitter injection efficiency (finite base eq 3-3-18 vs 3-3-13)
    const gamma = 1 / (1 + qADpE / Math.max(1e-30, qADnNb0OverL * cothW));
    const alpha = gamma * alphaT;
    const beta = alpha / Math.max(1e-9, 1 - alpha);

    // Unclamped Ebers-Moll / coupled diffusion currents (overflow safe up to exp(60))
    const eBE = safeExpm1(vbe / Vt);
    const eBC = safeExpm1(vbc / Vt);

    const InE_A = qADnNb0OverL * (cothW * eBE - cschW * eBC);
    const InC_A = qADnNb0OverL * (cschW * eBE - cothW * eBC);
    const IpE_A = qADpE * eBE;
    const IpC_A = qADpC * eBC;

    const Ie_A = InE_A + IpE_A;
    const Ic_A = InC_A - IpC_A;
    const Ib_A = Ie_A - Ic_A; // Strictly satisfies I_E = I_C + I_B!

    return {
      vcb,
      vbc,
      VebBarrier,
      VcbBarrier,
      xpE_cm,
      xnE_cm,
      xpC_cm,
      xnC_cm,
      WbEff_cm,
      alphaT,
      gamma,
      alpha,
      beta,
      Ie_A,
      Ic_A,
      Ib_A,
      eBE,
      eBC,
    };
  };

  const op = evalCore(Vbe, Vce);
  const deltaNB0 = nb0 * op.eBE;
  const highInjection = deltaNB0 > 0.1 * eqB.p0 || Vbe > VdE - 3 * Vt;

  let mode: BJTResult['mode'] = 'active';
  if (Vbe < 0.35 && op.vbc < 0.35) mode = 'cutoff';
  else if (Vbe >= 0.35 && op.vbc >= 0.2) mode = 'saturation';
  else if (Vbe < 0.35 && op.vbc >= 0.35) mode = 'reverse-active';

  // Helper: solve V_BE yielding target I_B at given V_CE (strictly monotonic in forward regime)
  const solveIcForIbAtVce = (ibTarget_A: number, vce: number): number => {
    if (ibTarget_A <= 1e-18) return Math.max(0, evalCore(0, vce).Ic_A * 1e3);
    let lo = 0.0;
    let hi = Math.min(1.15, VdE + 0.15);
    for (let iter = 0; iter < 54; iter++) {
      const mid = 0.5 * (lo + hi);
      const r = evalCore(mid, vce);
      if (r.Ib_A < ibTarget_A) lo = mid;
      else hi = mid;
    }
    return Math.max(0, evalCore(0.5 * (lo + hi), vce).Ic_A * 1e3);
  };

  // Spatial grid centered on geometric base [-Wb_um/2, +Wb_um/2]
  const baseVisualHalfUm = Math.max(0.5, Wb_um * 0.5);
  const xHalfUm = Math.max(3.5, Wb_um * 1.35 + 2.0);
  const uE = -baseVisualHalfUm / xHalfUm;
  const uC = baseVisualHalfUm / xHalfUm;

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

  const eBE_disp = safeExpm1(Math.min(Vbe, VdE - 0.03) / Vt);
  const eBC_disp = safeExpm1(Math.min(op.vbc, VdC - 0.03) / Vt);
  const eiE = eqE.ei_eV - eqE.ef_eV; // Emitter E_Fn = 0 eV reference

  for (let i = 0; i < samples; i++) {
    const ui = -1 + (2 * i) / (samples - 1);
    const xu = ui * xHalfUm;
    const x_cm = xu * 1e-4;
    const xBE_cm = uE * xHalfUm * 1e-4;
    const xBC_cm = uC * xHalfUm * 1e-4;
    u.push(ui);
    xUm.push(xu);

    const dE = x_cm - xBE_cm;
    const dC = x_cm - xBC_cm;
    const xEL = -op.xnE_cm;
    const xER = op.xpE_cm;
    const xCL = -op.xpC_cm;
    const xCR = op.xnC_cm;

    let rho = 0;
    let E = 0;
    let psi = 0;

    if (dE >= xEL && dE < 0) {
      rho = Q_E * Ne;
      const dx = dE - xEL;
      E = (Q_E * Ne * dx) / EPS_SI;
      psi = -(Q_E * Ne * dx * dx) / (2 * EPS_SI);
    } else if (dE >= 0 && dE <= xER) {
      rho = -Q_E * Nb;
      const dx = xER - dE;
      E = (Q_E * Nb * dx) / EPS_SI;
      psi = -op.VebBarrier + (Q_E * Nb * dx * dx) / (2 * EPS_SI);
    } else if (dC >= xCL && dC < 0) {
      rho = -Q_E * Nb;
      const dx = dC - xCL;
      E = -(Q_E * Nb * dx) / EPS_SI;
      psi = -op.VebBarrier + (Q_E * Nb * dx * dx) / (2 * EPS_SI);
    } else if (dC >= 0 && dC <= xCR) {
      rho = Q_E * Nc;
      const dx = xCR - dC;
      E = -(Q_E * Nc * dx) / EPS_SI;
      psi = -op.VebBarrier + op.VcbBarrier - (Q_E * Nc * dx * dx) / (2 * EPS_SI);
    } else if (dE < xEL) {
      psi = 0;
    } else if (dE > xER && dC < xCL) {
      psi = -op.VebBarrier;
    } else {
      psi = -op.VebBarrier + op.VcbBarrier;
    }

    rho_Ccm3.push(rho);
    Efield_Vcm.push(E);
    psi_V.push(psi);

    const ei = eiE - psi;
    ei_eV.push(ei);
    ec_eV.push(ei + Eg / 2 - eqE.ei_eV);
    ev_eV.push(ei - Eg / 2 - eqE.ei_eV);

    let nVal = eqE.n0;
    let pVal = pE0;
    let efnOut = 0;
    let efpOut = -Vbe;
    if (dE < xEL) {
      nVal = eqE.n0;
      pVal = Math.max(1e-12, pE0 + pE0 * eBE_disp * Math.exp((dE - xEL) / Math.max(1e-6, LpE_cm)));
      efnOut = 0;
      efpOut = Math.min(0, Math.max(-Vbe, ei - Vt * Math.log(pVal / ni)));
    } else if (dE >= xEL && dE <= xER) {
      efnOut = 0;
      efpOut = -Vbe;
      nVal = Math.max(1e-12, ni * Math.exp(Math.max(-60, Math.min(60, (efnOut - ei) / Vt))));
      pVal = Math.max(1e-12, ni * Math.exp(Math.max(-60, Math.min(60, (ei - efpOut) / Vt))));
    } else if (dE > xER && dC < xCL) {
      // Exact neutral-base coordinate z in [0, 1] using WbEff_cm (NOT Wb_cm!)
      const z = Math.max(0, Math.min(1, (dE - xER) / Math.max(1e-8, op.WbEff_cm)));
      const argW = Math.min(18, op.WbEff_cm / Math.max(1e-8, Ln_cm));
      const sinhW = Math.sinh(argW);
      const deltaN =
        sinhW > 1e-8
          ? (nb0 * eBE_disp * Math.sinh(argW * (1 - z)) + nb0 * eBC_disp * Math.sinh(argW * z)) / sinhW
          : nb0 * (eBE_disp * (1 - z) + eBC_disp * z);
      nVal = Math.max(1e-12, nb0 + deltaN);
      pVal = Math.max(1e-12, eqB.p0 + Math.max(0, deltaN));
      efpOut = -Vbe;
      efnOut = Math.max(Math.min(0, -Vce), Math.min(Math.max(0, -Vce), ei + Vt * Math.log(nVal / ni)));
    } else if (dC >= xCL && dC <= xCR) {
      const fracC = (dC - xCL) / Math.max(1e-9, xCR - xCL);
      efnOut = -Vce * (0.25 + 0.75 * fracC);
      efpOut = -Vbe;
      nVal = Math.max(1e-12, ni * Math.exp(Math.max(-60, Math.min(60, (efnOut - ei) / Vt))));
      pVal = Math.max(1e-12, ni * Math.exp(Math.max(-60, Math.min(60, (ei - efpOut) / Vt))));
    } else {
      nVal = eqC.n0;
      pVal = Math.max(1e-12, pC0 + pC0 * eBC_disp * Math.exp(-(dC - xCR) / Math.max(1e-6, LpC_cm)));
      efnOut = -Vce;
      efpOut = Math.min(0, Math.max(-Vce - Math.abs(Vbe), ei - Vt * Math.log(pVal / ni)));
    }

    n_cm3.push(nVal);
    p_cm3.push(pVal);
    efn_eV.push(efnOut);
    efp_eV.push(efpOut);
  }

  // Live Ib curve: operating point (Vce, Ic_mA) lies EXACTLY on this curve!
  const ibLive_uA = Math.max(0, op.Ib_A * 1e6);
  const activePts: { Vce: number; Ic_mA: number }[] = [];
  for (let k = 0; k <= 50; k++) {
    const vc = (k / 50) * 5.0;
    activePts.push({
      Vce: vc,
      Ic_mA: Math.abs(vc - Vce) < 1e-4 ? op.Ic_A * 1e3 : solveIcForIbAtVce(Math.max(0, op.Ib_A), vc),
    });
  }
  const activeCurve = { ib_uA: ibLive_uA, points: activePts };

  // Reference family scaled sensibly around the live Ib order of magnitude
  const scaleRef = ibLive_uA > 0.1 ? Math.pow(10, Math.floor(Math.log10(ibLive_uA))) : 1;
  const ibTargets_uA = [0.5 * scaleRef, 1.5 * scaleRef, 3.0 * scaleRef, 5.0 * scaleRef].map((v) =>
    Number(v.toPrecision(2))
  );
  const icCurves = ibTargets_uA.map((ib_uA) => {
    const pts: { Vce: number; Ic_mA: number }[] = [];
    for (let k = 0; k <= 50; k++) {
      const vc = (k / 50) * 5.0;
      pts.push({ Vce: vc, Ic_mA: solveIcForIbAtVce(ib_uA * 1e-6, vc) });
    }
    return { ib_uA, points: pts };
  });

  return {
    Vbe,
    Vce,
    Vcb: op.vcb,
    Wb_um,
    WbEff_um: op.WbEff_cm * 1e4,
    Ln_um,
    gamma: op.gamma,
    alphaT: op.alphaT,
    alpha: op.alpha,
    beta: op.beta,
    Ic_mA: op.Ic_A * 1e3,
    Ib_mA: op.Ib_A * 1e3,
    Ie_mA: op.Ie_A * 1e3,
    highInjection,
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
    activeCurve,
    icCurves,
  };
}
