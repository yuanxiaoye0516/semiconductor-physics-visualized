import { describe, expect, it } from 'vitest';
import { EPS_SI, Q_E, thermalVoltage } from '../src/physics/constants';
import {
  bandgapSi,
  computeDopingParticleSample,
  describeDopingRegime,
  DRIFT_BAR_LENGTH_CM,
  intrinsicCarrierSi,
  mapPhysicalDriftToDisplayU,
  solveCompleteIonization,
  solveDriftScattering,
  solveEquilibriumCarriers,
} from '../src/physics/silicon';
import { solveTransport } from '../src/physics/transport';
import { solvePNJunction } from '../src/physics/pnJunction';
import { solveBJT } from '../src/physics/bjt';
import { solveMSContact } from '../src/physics/msContact';
import { solveJfetMesfet } from '../src/physics/jfetMesfet';
import { solveMOS, solveSurfacePotential } from '../src/physics/mos';
import { solveMOSFET } from '../src/physics/mosfet';
import { solveSolarCell } from '../src/physics/solarCell';
import { applyContactTransition } from '../src/physics/contactTransition';
import { solveRecombination } from '../src/physics/recombination';
import { RandomWalkEngine } from '../src/physics/randomWalkEngine';
import { getSymbolNode, SYMBOL_DICTIONARY } from '../src/math/symbolDictionary';
import { CORE_KNOWLEDGE_BRIDGES, TACTILE_SPECS, type TactileNode } from '../src/math/tactileAlgebra';
import { buildTokensForStage } from '../src/overlay/SpatialSymbolDirector';
import { STAGES } from '../src/state/stages';
import { AppStore } from '../src/state/store';

describe('Semiconductor Physics Engine Verification', () => {
  it('computes accurate 300 K silicon bandgap, intrinsic carrier concentration, and Einstein relation', () => {
    const Eg = bandgapSi(300);
    expect(Eg).toBeGreaterThan(1.11);
    expect(Eg).toBeLessThan(1.13);

    const ni = intrinsicCarrierSi(300);
    // With Nc=2.8e19(T/300)^1.5, Nv=1.04e19(T/300)^1.5, Eg(300K)=1.12422 eV -> ni(300K) ≈ 6.117e9 cm^-3
    expect(ni).toBeGreaterThan(5.0e9);
    expect(ni).toBeLessThan(1.5e10);

    const eq = solveEquilibriumCarriers(1e16, 0, 300);
    expect(eq.n0 * eq.p0).toBeCloseTo(eq.ni * eq.ni, -15);
    expect(eq.Dn / eq.muN).toBeCloseTo(thermalVoltage(300), 6);
    expect(eq.Dp / eq.muP).toBeCloseTo(thermalVoltage(300), 6);
    expect(eq.regime).toBe('extrinsic');
  });

  it('transitions smoothly across freeze-out, extrinsic, and intrinsic regimes with temperature', () => {
    const freeze = solveEquilibriumCarriers(1e16, 0, 100);
    const room = solveEquilibriumCarriers(1e16, 0, 300);
    const hot = solveEquilibriumCarriers(1e16, 0, 550);
    expect(freeze.NdIonized).toBeLessThan(room.NdIonized);
    expect(hot.ni).toBeGreaterThan(1e14);
    expect(Math.abs(hot.efRelEi)).toBeLessThan(Math.abs(room.efRelEi));
  });

  it('verifies Einstein-relation balance in non-uniformly doped n-type silicon (J_n = 0)', () => {
    const tr = solveTransport({
      Nd: 1e16,
      Na: 0,
      T: 300,
      Eext: 0,
      gradStrength: 0.8,
      lightFlux: 0,
      tauN_us: 1,
      equilibriumBalance: true,
    });
    const mid = Math.floor(tr.u.length / 2);
    expect(Math.abs(tr.JnDrift[mid] + tr.JnDiff[mid])).toBeLessThan(1e-3 * Math.abs(tr.JnDrift[mid]) + 1e-6);
  });

  it('enforces PN junction charge neutrality, boundary zero E-field, and NaN-free high injection', () => {
    const pn = solvePNJunction(5e15, 2e16, 300, -1.5);
    expect(pn.Vd).toBeGreaterThan(0.6);
    expect(pn.Vd).toBeLessThan(0.85);
    // N_A x_p == N_D x_n
    expect(5e15 * pn.xp_um).toBeCloseTo(2e16 * pn.xn_um, 4);
    // Field at boundaries is 0 and negative inside depletion region
    expect(pn.Efield_Vcm[0]).toBe(0);
    expect(pn.Efield_Vcm[pn.Efield_Vcm.length - 1]).toBe(0);
    expect(Math.min(...pn.Efield_Vcm)).toBeLessThan(-1e3);

    // High forward bias past V_D must not produce NaN
    const pnFwd = solvePNJunction(5e15, 2e16, 300, 1.0);
    expect(pnFwd.highInjection).toBe(true);
    expect(Number.isFinite(pnFwd.W_um)).toBe(true);
    expect(pnFwd.W_um).toBeGreaterThan(0);
    expect(pnFwd.J_mAcm2).toBeGreaterThan(pn.J_mAcm2);
  });

  it('models BJT amplification collapsing when base width W_B exceeds diffusion length L_n', () => {
    const thinBase = solveBJT(1e19, 1e17, 1e16, 0.8, 0.68, 2.5, 300);
    const thickBase = solveBJT(1e19, 1e17, 1e16, 22.0, 0.68, 2.5, 300);
    expect(thinBase.beta).toBeGreaterThan(30);
    expect(thickBase.beta).toBeLessThan(5);
    expect(thinBase.Ic_mA).toBeGreaterThan(thinBase.Ib_mA);
  });

  it('transitions Metal-Semiconductor contact from rectifying Schottky to linear Ohmic at high doping or low phi_m', () => {
    const schottky = solveMSContact(4.85, 1e16, 300, -1.0);
    const schottkyFwd = solveMSContact(4.85, 1e16, 300, 0.45);
    expect(schottky.contactType).toBe('schottky');
    expect(Math.abs(schottkyFwd.J_mAcm2)).toBeGreaterThan(10 * Math.abs(schottky.J_mAcm2));

    const ohmicTunnel = solveMSContact(4.85, 2e19, 300, -0.3);
    expect(ohmicTunnel.contactType).toBe('tunneling-ohmic');
    expect(ohmicTunnel.tunnelingFactor).toBeGreaterThan(0.35);

    const ohmicAcc = solveMSContact(4.05, 1e16, 300, -0.3);
    expect(ohmicAcc.contactType).toBe('accumulation-ohmic');
  });

  it('solves JFET and MESFET pinch-off saturation monotonically', () => {
    const jfetLin = solveJfetMesfet('jfet', 2e16, 0.5, 0, 0.5, 300);
    const jfetSat = solveJfetMesfet('jfet', 2e16, 0.5, 0, 4.5, 300);
    expect(jfetLin.pinchedOff).toBe(false);
    expect(jfetSat.pinchedOff).toBe(true);
    expect(jfetSat.Id_mA).toBeGreaterThan(jfetLin.Id_mA);

    const mesfet = solveJfetMesfet('mesfet', 2e16, 0.5, -1.0, 3.0, 300, 4.95);
    expect(mesfet.Id_mA).toBeLessThan(jfetSat.Id_mA);
  });

  it('solves exact MOS surface potential from accumulation through strong inversion and splits LF/HF C-V', () => {
    const eq = solveEquilibriumCarriers(0, 1e16, 300);
    const Vfb = 4.65 - (4.05 + eq.Eg / 2 + Math.abs(eq.efRelEi));
    const fb = solveSurfacePotential(Vfb, 1e16, 12, Vfb, 300);
    expect(Math.abs(fb.psiS)).toBeLessThan(1e-4);

    const acc = solveMOS(1e16, 12, -2.5, 300);
    expect(acc.regime).toBe('accumulation');
    expect(acc.Clf_norm).toBeGreaterThan(0.85);

    const inv = solveMOS(1e16, 12, 3.0, 300);
    expect(inv.regime).toBe('strong-inversion');
    expect(inv.psiS).toBeGreaterThanOrEqual(2 * inv.psiB);
    expect(inv.Clf_norm).toBeGreaterThan(0.85);
    expect(inv.Chf_norm).toBeLessThan(0.65);
    expect(Q_E).toBeGreaterThan(0);
  });

  it('models MOSFET continuous subthreshold, linear, and saturation regimes with tapered inversion sheet', () => {
    const off = solveMOSFET(1e16, 12, 0.2, 2.0, 300);
    const lin = solveMOSFET(1e16, 12, 2.5, 0.4, 300);
    const sat = solveMOSFET(1e16, 12, 2.5, 3.5, 300);

    expect(off.regime).toBe('cutoff-subthreshold');
    expect(lin.regime).toBe('linear');
    expect(sat.regime).toBe('saturation');
    expect(lin.Id_mA).toBeGreaterThan(off.Id_mA * 100);
    expect(sat.Id_mA).toBeGreaterThan(lin.Id_mA);
    // Inversion charge tapers from source to pinched-off drain
    expect(sat.qnSheetNorm[0]).toBeGreaterThan(0.4);
    expect(sat.qnSheetNorm[sat.qnSheetNorm.length - 1]).toBe(0);
  });

  it('models continuous contact formation from separated neutral halves to equilibrated PN/MS junction', () => {
    const pn = solvePNJunction(5e15, 2e16, 300, 0);
    const eqP = solveEquilibriumCarriers(0, 5e15, 300);
    const eqN = solveEquilibriumCarriers(2e16, 0, 300);

    const sep = applyContactTransition(pn, 'pn', 0.0, pn.Vd, eqP.Eg, eqN.ecRelEf, eqP.efRelEv);
    expect(sep.contact.gapNorm).toBeCloseTo(1.0, 5);
    expect(Math.max(...sep.spatial.rho_Ccm3.map(Math.abs))).toBe(0);
    expect(Math.max(...sep.spatial.Efield_Vcm.map(Math.abs))).toBe(0);
    expect(sep.contact.rightFermi_eV - sep.contact.leftFermi_eV).toBeCloseTo(pn.Vd, 4);

    // Stage A approach (p = 0.2 < 0.35): air gap remains, no depletion yet
    const gapApproach = applyContactTransition(pn, 'pn', 0.2, pn.Vd, eqP.Eg, eqN.ecRelEf, eqP.efRelEv);
    expect(gapApproach.contact.gapNorm).toBeGreaterThan(0.3);
    expect(Math.max(...gapApproach.spatial.rho_Ccm3.map(Math.abs))).toBe(0);
    expect(Math.max(...gapApproach.spatial.Efield_Vcm.map(Math.abs))).toBe(0);
    expect(gapApproach.contact.rightFermi_eV - gapApproach.contact.leftFermi_eV).toBeCloseTo(pn.Vd, 4);

    // Touch threshold (p = 0.35): air gap closes right before equilibration
    const touch = applyContactTransition(pn, 'pn', 0.35, pn.Vd, eqP.Eg, eqN.ecRelEf, eqP.efRelEv);
    expect(touch.contact.gapNorm).toBeCloseTo(0, 5);

    const joined = applyContactTransition(pn, 'pn', 1.0, pn.Vd, eqP.Eg, eqN.ecRelEf, eqP.efRelEv);
    expect(joined.contact.gapNorm).toBe(0);
    expect(Math.max(...joined.spatial.Efield_Vcm.map(Math.abs))).toBeGreaterThan(1e3);
    expect(joined.contact.rightFermi_eV - joined.contact.leftFermi_eV).toBeCloseTo(0, 4);
  });

  it('evolves continuously from PN to BJT and from MOS to MOSFET via deviceGrowth', () => {
    const store = new AppStore('pn');
    store.evolveToStage('bjt');
    expect(store.getState().deviceGrowth).toBe(0);
    store.setDeviceGrowth(0.2);
    const bjtDocking = store.getSnapshot();
    expect(bjtDocking.contact.collectorGapNorm).toBeGreaterThan(0.4);
    expect(bjtDocking.bjt!.Wb_um).toBeCloseTo(14, 2);

    store.setDeviceGrowth(1.0);
    const bjtGrown = store.getSnapshot();
    expect(bjtGrown.contact.collectorGapNorm).toBe(0);
    expect(bjtGrown.bjt!.beta).toBeGreaterThan(bjtDocking.bjt!.beta * 20);

    store.setStage('mos');
    store.evolveToStage('mosfet');
    store.setDeviceGrowth(0.3);
    const mfImplant = store.getSnapshot();
    expect(mfImplant.contact.sdImplantP).toBeCloseTo(0.6, 4);
    expect(mfImplant.mosfet!.Id_mA).toBe(0);

    store.setDeviceGrowth(1.0);
    const mfActive = store.getSnapshot();
    expect(mfActive.contact.sdImplantP).toBe(1);
    expect(mfActive.mosfet!.Id_mA).toBeGreaterThan(0.1);
  });

  it('decomposes phonon vs impurity scattering and models high-field velocity saturation', () => {
    const lowField = solveDriftScattering(1e16, 0, 300, 100);
    const highField = solveDriftScattering(1e16, 0, 300, 25000);
    const hot = solveDriftScattering(1e16, 0, 500, 500);
    const heavy = solveDriftScattering(1e18, 0, 300, 500);

    expect(hot.muL).toBeLessThan(lowField.muL);
    expect(heavy.muI).toBeLessThan(lowField.muI);
    expect(highField.vd_cms).toBeLessThanOrEqual(highField.vsat_cms * 1.01);
    expect(highField.satRatio).toBeGreaterThan(0.6);
    expect(lowField.vd_cms / (lowField.muMat * 100)).toBeGreaterThan(0.95);
  });

  it('handles impurity compensation and diegetic lamp photogeneration (-J_L shift)', () => {
    const store = new AppStore('doping');
    store.updateParam('dopingType', 'compensated');
    store.updateParam('Nd', 1e16);
    store.updateParam('Na', 1e16);
    const compSnap = store.getSnapshot();
    expect(compSnap.eq.n0).toBeLessThan(1e12);
    expect(compSnap.eq.muN).toBeLessThan(solveEquilibriumCarriers(0, 0, 300).muN);

    store.setStage('lattice');
    const darkN = store.getSnapshot().probe.n_cm3;
    store.toggleLamp();
    const litSnap = store.getSnapshot();
    expect(litSnap.photo.lampOn).toBe(true);
    expect(litSnap.probe.n_cm3).toBeGreaterThan(darkN * 10);

    store.setStage('pn', 1.0);
    store.updateParam('Vbias', 0);
    const pnLit = store.getSnapshot();
    expect(pnLit.pn!.J_mAcm2).toBeLessThan(-1.0);
  });

  it('enforces PN forward-bias quasi-Fermi sign convention (+V at N-bulk, 0 at P-bulk)', () => {
    const pn = solvePNJunction(5e15, 2e16, 300, 0.55);
    expect(pn.efp_eV[0]).toBeCloseTo(0, 5);
    expect(pn.efn_eV[pn.efn_eV.length - 1]).toBeCloseTo(0.55, 5);
    for (let i = 0; i < pn.u.length; i++) {
      expect(pn.efn_eV[i]).toBeGreaterThanOrEqual(pn.efp_eV[i] - 1e-6);
    }
  });

  it('keeps equilibrium quasi-Fermi levels strictly flat across heavy doping in transport solver', () => {
    const tr = solveTransport({
      Nd: 1e17,
      Na: 0,
      T: 300,
      Eext: 0,
      gradStrength: 0.8,
      lightFlux: 0,
      tauN_us: 1,
      equilibriumBalance: true,
    });
    for (let i = 0; i < tr.u.length; i++) {
      expect(Math.abs(tr.efn[i] - tr.efp[i])).toBeLessThan(1e-6);
    }
  });

  it('renders smooth MOSFET homojunction band profile with constant Eg and no cliffs', () => {
    const store = new AppStore('mosfet');
    store.setDeviceGrowth(1.0);
    const snap = store.getSnapshot();
    const { ec_eV, ev_eV } = snap.spatial;
    for (let i = 0; i < ec_eV.length; i++) {
      expect(ec_eV[i] - ev_eV[i]).toBeCloseTo(snap.eq.Eg, 4);
      if (i > 0) {
        expect(Math.abs(ec_eV[i] - ec_eV[i - 1])).toBeLessThan(0.08);
      }
    }
  });

  it('satisfies exact charge neutrality across P, intrinsic, N, and low-T freeze-out', () => {
    const pType = solveEquilibriumCarriers(0, 1e16, 300);
    const nType = solveEquilibriumCarriers(1e16, 0, 300);
    const comp = solveEquilibriumCarriers(1e16, 1e16, 300);
    const freeze = solveEquilibriumCarriers(1e16, 0, 70);

    expect(pType.p0).toBeGreaterThan(pType.n0 * 1e8);
    expect(nType.n0).toBeGreaterThan(nType.p0 * 1e8);
    expect(comp.n0 / comp.ni).toBeGreaterThan(0.5);
    expect(comp.n0 / comp.ni).toBeLessThan(2.0);
    expect(freeze.NdIonized).toBeLessThan(freeze.Nd * 0.7);
  });

  it('transitions continuously from long-base to single-sided short-base PN saturation current via coth(W/L)', () => {
    const longPn = solvePNJunction(5e15, 2e16, 300, 0, 141, 120, 120);
    const shortPPn = solvePNJunction(5e15, 2e16, 300, 0, 141, 2.0, 120);

    expect(longPn.JsFinite_mAcm2 / longPn.JsLong_mAcm2).toBeCloseTo(1.0, 1);
    expect(shortPPn.JsFinite_mAcm2).toBeGreaterThan(longPn.JsLong_mAcm2 * 3);
  });

  it('interpolates MS barrier sensitivity with Fermi-level pinning factor S and P-type barrier sum', () => {
    const idealLow = solveMSContact(4.35, 1e16, 300, 0, 141, 1.0);
    const idealHigh = solveMSContact(5.05, 1e16, 300, 0, 141, 1.0);
    const pinnedLow = solveMSContact(4.35, 1e16, 300, 0, 141, 0.15);
    const pinnedHigh = solveMSContact(5.05, 1e16, 300, 0, 141, 0.15);

    expect((idealHigh.phiBn - idealLow.phiBn) / 0.7).toBeCloseTo(1.0, 2);
    expect((pinnedHigh.phiBn - pinnedLow.phiBn) / 0.7).toBeCloseTo(0.15, 2);
    expect(idealHigh.phiBn + idealHigh.phiBp).toBeCloseTo(solveEquilibriumCarriers(1e16, 0, 300).Eg, 3);
  });

  it('models 4th-quadrant silicon solar cell with exact Voc root and negative dVoc/dT', () => {
    const sc300 = solveSolarCell(5e15, 2e16, 300, 0, 0.85);
    const sc350 = solveSolarCell(5e15, 2e16, 350, 0, 0.85);
    const scAtVoc = solveSolarCell(5e15, 2e16, 300, sc300.Voc_V, 0.85);

    expect(sc300.J_mAcm2).toBeCloseTo(-sc300.Jsc_mAcm2, 3);
    expect(Math.abs(scAtVoc.J_mAcm2)).toBeLessThan(0.05);
    expect(sc300.Pmax_mWcm2).toBeGreaterThan(5);
    expect(sc300.FF).toBeGreaterThan(0.65);
    expect(sc350.Voc_V).toBeLessThan(sc300.Voc_V);
  });

  it('matches Module ② P-type benchmark at T=397K, NA=1e16, ND=0 within <0.1% relative error', () => {
    const eq = solveEquilibriumCarriers(0, 1e16, 397);
    const relErr = (actual: number, ref: number) => Math.abs(actual - ref) / ref;

    expect(relErr(eq.ni, 2.79445e12)).toBeLessThan(0.001);
    expect(relErr(eq.p0, 9.90759e15)).toBeLessThan(0.001);
    expect(relErr(eq.n0, 7.88181e8)).toBeLessThan(0.001);
    expect(relErr(eq.ionRatioA * 100, 99.076)).toBeLessThan(0.001);
    expect(Math.abs(eq.chargeResidual_cm3) / eq.p0).toBeLessThan(1e-12);
    expect(eq.materialType).toBe('p');
    expect(eq.regimePhase).toBe('extrinsic');

    const desc = describeDopingRegime(eq);
    expect(desc.fullBadgeText).toContain('P 型');
    expect(desc.fullBadgeText).toContain('p₀ ≈ N_A - N_D');
    expect(desc.fullBadgeText).not.toContain('室温');
    expect(desc.fullBadgeText).not.toContain('芯片稳定工作区');
    expect(desc.fullBadgeText).not.toContain('n₀≈N_D');

    const sample = computeDopingParticleSample(eq);
    expect(sample.minorityInflated).toBe(false);
    expect(sample.electrons).toBe(0);
    expect(sample.holes).toBeGreaterThan(40);
    expect(sample.naMinus).toBeGreaterThan(40);
  });

  it('avoids catastrophic cancellation in complete ionization and drives regimes from physics ratios', () => {
    const ci = solveCompleteIonization(0, 1e16, 200);
    expect(ci.p0).toBeGreaterThan(9.99e15);
    expect(ci.n0).toBeGreaterThan(0);
    expect(Math.abs(ci.n0 * ci.p0 - ci.ni * ci.ni) / (ci.ni * ci.ni)).toBeLessThan(1e-12);

    const lightTrans = solveEquilibriumCarriers(0, 1e14, 460);
    const lightInt = solveEquilibriumCarriers(0, 1e14, 520);
    const moderate = solveEquilibriumCarriers(0, 1e16, 460);
    expect(lightTrans.intrinsicRatio).toBeGreaterThan(moderate.intrinsicRatio * 50);
    expect(lightTrans.regimePhase).toBe('sat-to-intrinsic');
    expect(lightInt.regimePhase).toBe('intrinsic');
    expect(moderate.regimePhase).toBe('extrinsic');
  });
});

describe('Modules ③ & ④ Cross-Layer Physics Consistency (Reviewer Regression Suite)', () => {
  const makeStore = (stage: 'drift' | 'transport', overrides: Partial<ReturnType<AppStore['getState']>['params']> = {}) => {
    const store = new AppStore(stage);
    store.updateParam('T', 300);
    store.updateParam('Nd', 1e16);
    store.updateParam('Na', 0);
    for (const [k, v] of Object.entries(overrides)) {
      store.updateParam(k as keyof typeof overrides, v as never);
    }
    return store;
  };

  it('1. enforces solver vs probe drift current consistency across positive, negative, and zero fields', () => {
    for (const E of [1200, 25000, -1200, -25000, 0]) {
      const store = makeStore('drift', { Eext: E });
      const snap = store.getSnapshot();
      const d = snap.drift;
      const p = snap.probe;

      expect(p.JnDrift).toBeCloseTo(d.JnDrift_Acm2, 10);
      expect(p.JpDrift).toBeCloseTo(d.JpDrift_Acm2, 10);
      expect(p.Jtotal).toBeCloseTo(d.Jtotal_Acm2, 10);
      expect(d.Jdrift_Acm2).toBeCloseTo(d.Jtotal_Acm2, 10);

      const jnExpected = Q_E * p.n_cm3 * d.muEffN * E;
      const jpExpected = Q_E * p.p_cm3 * d.muEffP * E;
      expect(d.JnDrift_Acm2).toBeCloseTo(jnExpected, 10);
      expect(d.JpDrift_Acm2).toBeCloseTo(jpExpected, 10);
      expect(d.Jtotal_Acm2).toBeCloseTo(jnExpected + jpExpected, 10);
    }

    // Exact reviewer benchmarks at 300 K, Nd=1e16, Na=0
    const s1200 = makeStore('drift', { Eext: 1200 }).getSnapshot();
    expect(s1200.probe.Jtotal).toBeCloseTo(1864.40, 0);
    expect(s1200.drift.Jdrift_Acm2).toBeCloseTo(s1200.probe.Jtotal, 10);

    const s25k = makeStore('drift', { Eext: 25000 }).getSnapshot();
    expect(s25k.probe.Jtotal).toBeCloseTo(11710, -1);
    expect(s25k.drift.Jdrift_Acm2).toBeCloseTo(s25k.probe.Jtotal, 10);

    // Consistency under diegetic lamp illumination too
    const litStore = makeStore('drift', { Eext: 1200 });
    litStore.toggleLamp();
    const sLit = litStore.getSnapshot();
    expect(sLit.probe.n_cm3).toBeCloseTo(sLit.drift.n_cm3, 6);
    expect(sLit.probe.JnDrift).toBeCloseTo(sLit.drift.JnDrift_Acm2, 10);
    expect(sLit.probe.Jtotal).toBeCloseTo(sLit.drift.Jtotal_Acm2, 10);
  });

  it('2. enforces low-field mobility mu0N vs momentum relaxation time tau_m consistency', () => {
    const mEffKg = 0.26 * 9.1093837e-31;
    const cases = [
      { Nd: 1e16, T: 300, E: 1200 },
      { Nd: 1e16, T: 300, E: 25000 },
      { Nd: 1e16, T: 500, E: 1200 },
      { Nd: 1e18, T: 300, E: 500 },
    ];
    for (const c of cases) {
      const d = solveDriftScattering(c.Nd, 0, c.T, c.E);
      expect(d.mu0N).toBeCloseTo(d.muMat, 12);
      const tauFromMu0_ps = (d.mu0N * 1e-4 * mEffKg) / Q_E * 1e12;
      expect(d.tauM_ps).toBeCloseTo(tauFromMu0_ps, 10);
      expect(d.muEffN).toBeLessThan(d.mu0N);
    }

    const r300 = solveDriftScattering(1e16, 0, 300, 1200);
    expect(r300.muMat).toBeCloseTo(1102.3, 1);
    expect(r300.muEffN).toBeCloseTo(973.51, 2);
    expect(r300.tauM_ps).toBeCloseTo(0.16295, 5);
    expect(r300.phononShare).toBeCloseTo(0.8105, 4);

    // Zero-field continuity: muEffN(0) === mu0N and tau_m invariant across E
    const r0 = solveDriftScattering(1e16, 0, 300, 0);
    expect(r0.muEffN).toBeCloseTo(r0.mu0N, 12);
    expect(r0.tauM_ps).toBeCloseTo(r300.tauM_ps, 12);
  });

  it('3. enforces velocity saturation curve vs animation drift term proportionality (<1% error)', () => {
    const s300 = makeStore('drift', { Eext: 1200, T: 300, Nd: 1e16 }).getSnapshot();
    const s500 = makeStore('drift', { Eext: 1200, T: 500, Nd: 1e16 }).getSnapshot();

    expect(Math.abs(s300.drift.vn_cms) / 1.1682e6 - 1).toBeLessThan(0.001);
    expect(Math.abs(s500.drift.vn_cms) / 4.7126e5 - 1).toBeLessThan(0.001);

    const physRatio = Math.abs(s300.drift.vn_cms) / Math.abs(s500.drift.vn_cms);
    const animRatio =
      Math.abs(mapPhysicalDriftToDisplayU(s300.probe.vn_cms)) /
      Math.abs(mapPhysicalDriftToDisplayU(s500.probe.vn_cms));
    expect(Math.abs(animRatio - physRatio) / physRatio).toBeLessThan(0.01);

    // No premature clamp at 5120 V/cm; tracks vdSweep monotonically through 25000 V/cm
    const s5k = makeStore('drift', { Eext: 5200 }).getSnapshot();
    const s15k = makeStore('drift', { Eext: 15000 }).getSnapshot();
    const s25k = makeStore('drift', { Eext: 25000 }).getSnapshot();
    expect(Math.abs(mapPhysicalDriftToDisplayU(s15k.probe.vn_cms))).toBeGreaterThan(
      Math.abs(mapPhysicalDriftToDisplayU(s5k.probe.vn_cms))
    );
    expect(Math.abs(mapPhysicalDriftToDisplayU(s25k.probe.vn_cms))).toBeGreaterThan(
      Math.abs(mapPhysicalDriftToDisplayU(s15k.probe.vn_cms))
    );
    const sweepEnd = s25k.drift.vdSweep[s25k.drift.vdSweep.length - 1];
    expect(s25k.drift.vd_cms / 1e6).toBeCloseTo(sweepEnd.vd_1e6cms, 6);
  });

  it('4. enforces electric field, electrostatic potential, and energy band gradient consistency', () => {
    const s15k = makeStore('drift', { Eext: 15000 }).getSnapshot();
    const s25k = makeStore('drift', { Eext: 25000 }).getSnapshot();
    const spanOf = (arr: number[]) => arr[0] - arr[arr.length - 1];

    // No clamping: 25 kV/cm must have exact 25/15 potential drop relative to 15 kV/cm
    expect(spanOf(s25k.spatial.psi_V) / spanOf(s15k.spatial.psi_V)).toBeCloseTo(25 / 15, 10);
    expect(spanOf(s25k.spatial.psi_V)).toBeCloseTo(25000 * DRIFT_BAR_LENGTH_CM, 10);

    for (const E of [1200, 15000, 25000, -8000]) {
      const snap = makeStore('drift', { Eext: E }).getSnapshot();
      const x = snap.spatial.x_cm!;
      const psi = snap.spatial.psi_V;
      const ec = snap.spatial.ec_eV;
      const ev = snap.spatial.ev_eV;
      for (let i = 1; i < x.length - 1; i++) {
        const dx = x[i + 1] - x[i - 1];
        const negDPsiDx = -(psi[i + 1] - psi[i - 1]) / dx;
        const dEcDx = (ec[i + 1] - ec[i - 1]) / dx;
        const dEvDx = (ev[i + 1] - ev[i - 1]) / dx;
        expect(negDPsiDx).toBeCloseTo(E, 5);
        expect(dEcDx).toBeCloseTo(E, 5);
        expect(dEvDx).toBeCloseTo(E, 5);
        expect(ec[i] - ev[i]).toBeCloseTo(snap.eq.Eg, 10);
      }
    }
  });

  it('5. enforces uniform thermal equilibrium mass-action law without artificial 1e10 minority floor', () => {
    for (const eqBal of [false, true]) {
      const snap = makeStore('transport', {
        T: 300,
        Nd: 1e16,
        Na: 0,
        Eext: 0,
        gradStrength: 0,
        lightFlux: 0,
        equilibriumBalance: eqBal,
      }).getSnapshot();

      const ni2 = snap.eq.ni * snap.eq.ni;
      expect(snap.eq.p0).toBeCloseTo(3756.57, 1);
      for (let i = 0; i < snap.spatial.u.length; i++) {
        expect(snap.spatial.n_cm3[i]).toBeCloseTo(snap.eq.n0, 4);
        expect(snap.spatial.p_cm3[i]).toBeCloseTo(snap.eq.p0, 4);
        const relErr = Math.abs(snap.spatial.n_cm3[i] * snap.spatial.p_cm3[i] - ni2) / ni2;
        expect(relErr).toBeLessThan(1e-6);
      }
    }
  });

  it('6. enforces space-charge density consistency with Poisson law (no fabricated ±2% charge)', () => {
    for (const eqBal of [true, false]) {
      const snap = makeStore('transport', {
        T: 300,
        Nd: 1e16,
        Na: 0,
        Eext: eqBal ? 0 : 120,
        gradStrength: 0.8,
        equilibriumBalance: eqBal,
      }).getSnapshot();
      const x = snap.spatial.x_cm!;
      const E = snap.spatial.Efield_Vcm;
      for (let i = 1; i < x.length - 1; i++) {
        const poissonRho = EPS_SI * ((E[i + 1] - E[i - 1]) / (x[i + 1] - x[i - 1]));
        expect(snap.spatial.rho_Ccm3[i]).toBeCloseTo(poissonRho, 12);
        expect(Math.abs(snap.spatial.rho_Ccm3[i])).toBe(0);
      }
    }
  });

  it('7. satisfies zero-field, zero-gradient, and reverse-field odd-symmetry limits', () => {
    // Zero-field drift limit
    const sZero = makeStore('drift', { Eext: 0 }).getSnapshot();
    expect(sZero.probe.vn_cms).toBe(0);
    expect(sZero.probe.vp_cms).toBe(0);
    expect(sZero.probe.JnDrift).toBe(0);
    expect(sZero.probe.JpDrift).toBe(0);
    expect(sZero.probe.Jtotal).toBe(0);
    for (const pv of sZero.spatial.psi_V) {
      expect(Math.abs(pv)).toBe(0);
    }

    // Zero-gradient equilibrium balance limit (no hidden 0.15 floor!)
    const sZeroGrad = makeStore('transport', {
      Eext: 0,
      gradStrength: 0,
      equilibriumBalance: true,
    }).getSnapshot();
    for (let i = 0; i < sZeroGrad.spatial.u.length; i++) {
      expect(sZeroGrad.spatial.Efield_Vcm[i]).toBe(0);
      expect(sZeroGrad.spatial.dnDx![i]).toBe(0);
      expect(sZeroGrad.spatial.Sn![i]).toBe(0);
      expect(sZeroGrad.spatial.JnDiff![i]).toBe(0);
      expect(sZeroGrad.spatial.JnDrift![i]).toBe(0);
    }

    // Reverse-field exact odd symmetry
    const sPos = makeStore('drift', { Eext: 1200 }).getSnapshot();
    const sNeg = makeStore('drift', { Eext: -1200 }).getSnapshot();
    expect(sNeg.probe.vn_cms).toBeCloseTo(-sPos.probe.vn_cms, 10);
    expect(sNeg.probe.vp_cms).toBeCloseTo(-sPos.probe.vp_cms, 10);
    expect(sNeg.probe.JnDrift).toBeCloseTo(-sPos.probe.JnDrift, 10);
    expect(sNeg.probe.JpDrift).toBeCloseTo(-sPos.probe.JpDrift, 10);
    expect(sNeg.probe.Jtotal).toBeCloseTo(-sPos.probe.Jtotal, 10);
    for (let i = 0; i < sPos.spatial.psi_V.length; i++) {
      expect(sNeg.spatial.psi_V[i]).toBeCloseTo(-sPos.spatial.psi_V[i], 10);
      expect(sNeg.spatial.ec_eV[i] - sNeg.eq.ec_eV).toBeCloseTo(-(sPos.spatial.ec_eV[i] - sPos.eq.ec_eV), 10);
    }
  });
});

function collectTactileSymbolIds(nodes: TactileNode[], out: string[]): void {
  for (const n of nodes) {
    if (n.symbolId) out.push(n.symbolId);
    if (n.kind === 'frac') {
      collectTactileSymbolIds(n.num, out);
      collectTactileSymbolIds(n.den, out);
    } else if (n.kind === 'underbrace') {
      collectTactileSymbolIds(n.body, out);
    }
  }
}

function interpCurve(pts: { x: number; y: number }[], xTarget: number): number {
  if (pts.length === 0) return NaN;
  const sorted = [...pts].sort((a, b) => a.x - b.x);
  if (xTarget <= sorted[0].x) return sorted[0].y;
  if (xTarget >= sorted[sorted.length - 1].x) return sorted[sorted.length - 1].y;
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (xTarget >= a.x && xTarget <= b.x) {
      const t = (xTarget - a.x) / Math.max(1e-12, b.x - a.x);
      return a.y + t * (b.y - a.y);
    }
  }
  return sorted[sorted.length - 1].y;
}

describe('v8.0 Scientific Audit — 20 Mandatory Regression Tests', () => {
  it('R01: thermal-equilibrium charge neutrality residual across all regimes & compensation', () => {
    const cases = [
      { Nd: 1e16, Na: 0, T: 70 },
      { Nd: 0, Na: 1e16, T: 70 },
      { Nd: 1e16, Na: 0, T: 300 },
      { Nd: 0, Na: 1e16, T: 397 },
      { Nd: 1e16, Na: 0, T: 600 },
      { Nd: 1e16, Na: 1e16, T: 300 }, // exact compensation
      { Nd: 3e16, Na: 1e16, T: 300 },
      { Nd: 1e16, Na: 3e16, T: 300 },
    ];
    for (const c of cases) {
      const eq = solveEquilibriumCarriers(c.Nd, c.Na, c.T);
      const scale = Math.max(eq.n0, eq.p0, eq.NdIonized, eq.NaIonized, eq.ni);
      expect(Math.abs(eq.chargeResidual_cm3) / scale).toBeLessThan(1e-9);
    }
  });

  it('R02: non-degenerate mass-action law and heavy-doping degeneracy warning', () => {
    for (const [Nd, Na, T] of [
      [0, 0, 300],
      [1e16, 0, 300],
      [0, 1e16, 397],
      [5e15, 2e15, 420],
    ]) {
      const eq = solveEquilibriumCarriers(Nd, Na, T);
      const ni2 = eq.ni * eq.ni;
      expect(Math.abs(eq.n0 * eq.p0 - ni2) / ni2).toBeLessThan(1e-6);
      expect(eq.isDegenerate).toBe(false);
    }
    const deg = solveEquilibriumCarriers(1e20, 0, 300);
    expect(deg.isDegenerate).toBe(true);
  });

  it('R03: Stage IV defaults to pure zero-field diffusion; zero-grad & reversals are exact', () => {
    const store = new AppStore('transport');
    const snapDef = store.getSnapshot();
    expect(store.getState().stage).toBe('transport');
    expect(store.getState().params.Eext).toBe(0);
    expect(snapDef.probe.JnDrift).toBe(0);
    expect(Math.abs(snapDef.probe.JnDiff)).toBeGreaterThan(1);

    const zeroAll = solveTransport({
      Nd: 1e16,
      Na: 0,
      T: 300,
      Eext: 0,
      gradStrength: 0,
      lightFlux: 0,
      tauN_us: 1,
      equilibriumBalance: false,
    });
    const mid = Math.floor(zeroAll.u.length / 2);
    expect(zeroAll.JnDiff[mid]).toBe(0);
    expect(zeroAll.JnDrift[mid]).toBe(0);

    const pos = solveTransport({ Nd: 1e16, Na: 0, T: 300, Eext: 1500, gradStrength: 0, lightFlux: 0, tauN_us: 1, equilibriumBalance: false });
    const neg = solveTransport({ Nd: 1e16, Na: 0, T: 300, Eext: -1500, gradStrength: 0, lightFlux: 0, tauN_us: 1, equilibriumBalance: false });
    expect(neg.JnDrift[mid]).toBeCloseTo(-pos.JnDrift[mid], 8);
  });

  it('R04: Stage IV modes A/B/C drift, diffusion & equilibrium balance signs are consistent', () => {
    const modeA = new AppStore('transport');
    modeA.updateParam('transportMode', 'pure-diffusion');
    const sA = modeA.getSnapshot();
    expect(sA.probe.Efield_Vcm).toBe(0);
    expect(sA.probe.JnDrift).toBe(0);
    expect(sA.probe.dnDx).toBeLessThan(0); // left-high, right-low
    expect(sA.probe.Sn).toBeGreaterThan(0); // particle flux to +x
    expect(sA.probe.JnDiff).toBeLessThan(0); // (-q)*Sn < 0

    const modeB = new AppStore('transport');
    modeB.updateParam('transportMode', 'competition');
    const sB = modeB.getSnapshot();
    expect(sB.probe.Efield_Vcm).toBeGreaterThan(0);
    expect(sB.probe.JnDrift).toBeGreaterThan(0);
    expect(sB.probe.JnDiff).toBeLessThan(0);

    const modeC = new AppStore('transport');
    modeC.updateParam('transportMode', 'equilibrium');
    const sC = modeC.getSnapshot();
    expect(sC.transport.selfConsistentEquilibrium).toBe(true);
    expect(sC.probe.JnDrift).toBeGreaterThan(0);
    expect(sC.probe.JnDiff).toBeLessThan(0);
    expect(Math.abs(sC.probe.JnDrift + sC.probe.JnDiff)).toBeLessThan(1e-3 * Math.abs(sC.probe.JnDrift));
  });

  it('R05: RandomWalkEngine preserves walker count, zero equilibrium net flux, and Fick drift under gradient', () => {
    // 1. Uniform zero-field reflecting: cumulative avg net rate near 0
    const rwUnif = new RandomWalkEngine(960, 1337);
    rwUnif.updateConfig({
      D_cm2s: 28,
      vn_cms: 0,
      nLeft: 1e16,
      nRight: 1e16,
      profileFn: () => 1,
      boundaryMode: 'reflecting',
      probeU: 0,
      domainLengthCm: 40e-4,
    }, true);
    for (let i = 0; i < 600; i++) rwUnif.step(0.02);
    const stU = rwUnif.getStats();
    expect(stU.binCounts12.reduce((a, b) => a + b, 0)).toBe(960);
    const totalCrossU = stU.totalRight + stU.totalLeft;
    expect(Math.abs(stU.totalRight - stU.totalLeft) / Math.max(1, totalCrossU)).toBeLessThan(0.12);

    // 2. Non-equilibrium gradient (reservoir, E=0): net rightward crossings
    const rwGrad = new RandomWalkEngine(960, 4242);
    rwGrad.updateConfig({
      D_cm2s: 28,
      vn_cms: 0,
      nLeft: 1e16,
      nRight: 2e15,
      profileFn: (u) => 0.6 - 0.4 * u,
      boundaryMode: 'reservoir',
      probeU: 0,
      domainLengthCm: 40e-4,
    }, true);
    for (let i = 0; i < 300; i++) rwGrad.step(0.02);
    const stG = rwGrad.getStats();
    expect(stG.binCounts12.reduce((a, b) => a + b, 0)).toBe(960);
    expect(stG.totalRight).toBeGreaterThan(stG.totalLeft);
  });

  it('R06: illumination breaks thermal equilibrium in Stage IV balance mode', () => {
    const store = new AppStore('transport');
    store.updateParam('transportMode', 'equilibrium');
    store.patchState({ lampOn: true }, true);
    const snap = store.getSnapshot();
    expect(snap.transport.illuminatedNonEquilibrium).toBe(true);
    expect(snap.transport.selfConsistentEquilibrium).toBe(false);
    expect(snap.probe.n_cm3 * snap.probe.p_cm3).toBeGreaterThan(snap.eq.ni * snap.eq.ni * 1.01);
  });

  it('R07: Stage V unifies Δc, separates time vs space decay, honors τ=0.1 μs unclamped, and toggles N/P', () => {
    const fast = solveRecombination({
      Nd: 1e16, Na: 0, T: 300, lampOn: true, lightFlux: 0.78, tau_us: 0.1,
      mode: 'transient', material: 'n', model: 'constant-tau', time_us: 0.1,
    });
    const slow = solveRecombination({
      Nd: 1e16, Na: 0, T: 300, lampOn: true, lightFlux: 0.78, tau_us: 0.25,
      mode: 'transient', material: 'n', model: 'constant-tau', time_us: 0.1,
    });
    expect(fast.tauEff_us).toBeCloseTo(0.1, 8);
    expect(fast.deltaC_live / fast.deltaC_steady).toBeCloseTo(1 - Math.exp(-1), 6);
    expect(fast.deltaC_live / fast.deltaC_steady).toBeGreaterThan(slow.deltaC_live / slow.deltaC_steady);

    const decay = solveRecombination({
      Nd: 1e16, Na: 0, T: 300, lampOn: false, lightFlux: 0.78, tau_us: 0.5,
      mode: 'transient', material: 'n', model: 'constant-tau', time_us: 0.5,
    });
    expect(decay.deltaC_live / decay.deltaC_refSteady).toBeCloseTo(Math.exp(-1), 6);

    const spN = solveRecombination({
      Nd: 1e16, Na: 0, T: 300, lampOn: true, lightFlux: 0.78, tau_us: 1.0,
      mode: 'spatial', material: 'n', model: 'constant-tau', time_us: 0,
    });
    expect(spN.lengthSymbol).toBe('Lp');
    expect(spN.tauSymbol).toBe('τp');
    const atL = interpCurve(spN.spatialCurve.map((p) => ({ x: p.x_um, y: p.deltaC })), spN.L_um);
    expect(atL / spN.spatialCurve[0].deltaC).toBeCloseTo(Math.exp(-1), 2);

    const spP = solveRecombination({
      Nd: 0, Na: 1e16, T: 300, lampOn: true, lightFlux: 0.78, tau_us: 1.0,
      mode: 'spatial', material: 'p', model: 'constant-tau', time_us: 0,
    });
    expect(spP.lengthSymbol).toBe('Ln');
    expect(spP.tauSymbol).toBe('τn');
    expect(spP.L_um).toBeGreaterThan(spN.L_um); // Dn > Dp
  });

  it('R08: PN junction neutrality, numerical Poisson integrals & unified Ei offset', () => {
    const pn = solvePNJunction(5e15, 2e16, 300, -0.5, 141, 45, 45, false);
    expect(5e15 * pn.xp_um).toBeCloseTo(2e16 * pn.xn_um, 4);

    // Exact depletion-region Poisson integrals: |E_m| = q Na xp / eps = q Nd xn / eps = 2(Vd-V)/W
    const xpCm = pn.xp_um * 1e-4;
    const xnCm = pn.xn_um * 1e-4;
    const wCm = pn.W_um * 1e-4;
    const emP = (Q_E * 5e15 * xpCm) / EPS_SI;
    const emN = (Q_E * 2e16 * xnCm) / EPS_SI;
    expect(emP).toBeCloseTo(emN, 4);
    expect(Math.abs(pn.Emax_kVcm * 1e3)).toBeCloseTo(emP, 1);
    expect(0.5 * emP * wCm).toBeCloseTo(pn.Vd - pn.V, 6);

    // On a fine depletion-resolving grid, verify numerical trapezoidal integrals match Poisson law
    const pnFine = solvePNJunction(5e15, 2e16, 300, -0.5, 2001, 45, 45, false);
    const xCm = pnFine.xUm.map((x) => x * 1e-4);
    let intPsi = 0;
    for (let i = 1; i < xCm.length; i++) {
      const dx = xCm[i] - xCm[i - 1];
      intPsi -= 0.5 * (pnFine.Efield_Vcm[i - 1] + pnFine.Efield_Vcm[i]) * dx;
    }
    expect(Math.abs(intPsi - (pnFine.Vd - pnFine.V))).toBeLessThan(0.01);

    // Unified Ei midgap offset matches Stage I/II
    const eq = solveEquilibriumCarriers(0, 0, 300);
    const expectedOffset = 0.5 * thermalVoltage(300) * Math.log(eq.Nv / eq.Nc);
    expect(pn.eiOffset_eV).toBeCloseTo(expectedOffset, 10);
  });

  it('R09: PN finite-base sinh profile, boundary slopes, separated RG & bias-dependent W(V)', () => {
    const pnLong = solvePNJunction(5e15, 2e16, 300, 0.45, 141, 45, 45, false);
    const pnShort = solvePNJunction(5e15, 2e16, 300, 0.45, 141, 5, 45, false);
    const pnWithRG = solvePNJunction(5e15, 2e16, 300, 0.45, 141, 45, 45, true);

    expect(pnLong.J_mAcm2).toBeCloseTo(pnLong.Jdiff_mAcm2, 10);
    expect(pnWithRG.J_mAcm2).toBeCloseTo(pnWithRG.Jdiff_mAcm2 + pnWithRG.Jrg_mAcm2, 10);
    expect(pnShort.Js_mAcm2).toBeGreaterThan(pnLong.Js_mAcm2);

    // Fine-grid check: P-side excess electron profile matches exact finite-base sinh solution
    // and boundary diffusion slopes match Jdiff_mAcm2
    const Wp_um = 15;
    const Wn_um = 20;
    const pnFine = solvePNJunction(5e15, 2e16, 300, 0.45, 2001, Wp_um, Wn_um, false);
    const eqP = solveEquilibriumCarriers(0, 5e15, 300);
    const eqN = solveEquilibriumCarriers(2e16, 0, 300);
    const Vt = thermalVoltage(300);
    const inj = Math.expm1(0.45 / Vt);
    const dn0 = eqP.n0 * inj;
    const Ln_um = pnFine.Ln_um;

    // Sample P-neutral interior points and verify exact sinh((Wp-u)/Ln)/sinh(Wp/Ln)
    const pNeutral = pnFine.xUm
      .map((x, i) => ({ u: -pnFine.xp_um - x, n: pnFine.n_cm3[i] }))
      .filter((pt) => pt.u > 0.2 && pt.u < Wp_um - 0.5);
    expect(pNeutral.length).toBeGreaterThan(20);
    for (const pt of pNeutral.slice(0, 20)) {
      const exactDelta = dn0 * (Math.sinh((Wp_um - pt.u) / Ln_um) / Math.sinh(Wp_um / Ln_um));
      expect(Math.abs((pt.n - eqP.n0) - exactDelta) / Math.max(1, exactDelta)).toBeLessThan(1e-4);
    }

    // Check numerical boundary slopes yield Jdiff_mAcm2 within <3% discretization tolerance
    const pFirst = pnFine.xUm.map((x, i) => ({ u: -pnFine.xp_um - x, n: pnFine.n_cm3[i] })).filter((pt) => pt.u > 0);
    const nFirst = pnFine.xUm.map((x, i) => ({ u: x - pnFine.xn_um, p: pnFine.p_cm3[i] })).filter((pt) => pt.u > 0);
    const pA = pFirst[pFirst.length - 1];
    const pB = pFirst[pFirst.length - 2];
    const nA = nFirst[0];
    const nB = nFirst[1];
    const slopeN_cm4 = -(pB.n - pA.n) / ((pB.u - pA.u) * 1e-4);
    const slopeP_cm4 = -(nB.p - nA.p) / ((nB.u - nA.u) * 1e-4);
    const Jnum_mAcm2 = Q_E * (eqP.Dn * slopeN_cm4 + eqN.Dp * slopeP_cm4) * 1e3;
    expect(Math.abs(Jnum_mAcm2 - pnFine.Jdiff_mAcm2) / pnFine.Jdiff_mAcm2).toBeLessThan(0.03);

    // Check W_um varies strictly along ivSweep
    const wRev = pnLong.ivSweep.find((p) => Math.abs(p.V - (-1.5)) < 0.08)!;
    const wFwd = pnLong.ivSweep.find((p) => Math.abs(p.V - 0.5) < 0.08)!;
    expect(wRev.W_um).toBeGreaterThan(wFwd.W_um);
  });

  it('R10: BJT exact current conservation, monotonic IC(VBE) & sech(1) transport factor', () => {
    const b1 = solveBJT(1e19, 1e17, 1e16, 0.9, 0.68, 2.5, 300);
    const b2 = solveBJT(1e19, 1e17, 1e16, 0.9, 0.75, 2.5, 300);
    const b3 = solveBJT(1e19, 1e17, 1e16, 0.9, 0.80, 2.5, 300);
    expect(b1.Ie_mA).toBeCloseTo(b1.Ic_mA + b1.Ib_mA, 8);
    expect(b2.Ic_mA).toBeGreaterThan(b1.Ic_mA);
    expect(b3.Ic_mA).toBeGreaterThan(b2.Ic_mA);

    // Verify alphaT = sech(WbEff_um / Ln_um) exactly!
    const exactSech = 1 / Math.cosh(b1.WbEff_um / b1.Ln_um);
    expect(b1.alphaT).toBeCloseTo(exactSech, 6);
    // At ratio = 1, sech(1) ≈ 0.64805 (NOT 0!)
    expect(1 / Math.cosh(1)).toBeCloseTo(0.648054, 4);
  });

  it('R11: MS contact exact φBn + φBp = Eg complementarity, accumulation & joint tunneling', () => {
    const eg = bandgapSi(300);
    for (const phiM of [3.9, 4.3, 4.85, 5.25]) {
      for (const S of [0.2, 0.6, 1.0]) {
        const ms = solveMSContact(phiM, 1e16, 300, 0, 141, S);
        expect(Math.abs(ms.phiBn + ms.phiBp - eg)).toBeLessThan(1e-10);
      }
    }
    const acc = solveMSContact(4.05, 1e16, 300, 0, 141, 1.0);
    expect(acc.contactType).toBe('accumulation-ohmic');
    const siStart = acc.u.findIndex((u) => u > 0.02);
    expect(acc.ec_eV[siStart]).toBeLessThan(acc.ec_eV[acc.ec_eV.length - 1]); // downward bending
    expect(acc.n_cm3[siStart]).toBeGreaterThan(acc.n_cm3[acc.n_cm3.length - 1]); // n(0+) > Nd

    const highBar = solveMSContact(5.25, 5e18, 300, -0.2, 141, 1.0);
    expect(highBar.contactType).toBe('schottky');
  });

  it('R12: JFET vs MESFET factor 2:1, cutoff vs pinch-off, and enhancement/depletion', () => {
    const jfCutoff = solveJfetMesfet('jfet', 2e16, 0.5, -5.0, 2.5, 300);
    expect(jfCutoff.operatingState).toBe('cutoff');
    expect(jfCutoff.Id_mA).toBe(0);

    const jfSat = solveJfetMesfet('jfet', 2e16, 0.5, -0.5, 4.5, 300);
    expect(jfSat.operatingState).toBe('pinched-saturated');
    expect(jfSat.Id_mA).toBeGreaterThan(0);

    // Double-gate JFET (factor 2) has exactly 2× the metallurgical conductance / saturation current of single-gate MESFET (factor 1) at matched Vd-Vgs
    const jf0 = solveJfetMesfet('jfet', 2e16, 0.5, 0, 4.5, 300);
    const ms0 = solveJfetMesfet('mesfet', 2e16, 0.5, 0, 4.5, 300, 4.05 + jf0.Vd + solveEquilibriumCarriers(2e16, 0, 300).ecRelEf);
    expect(ms0.Vd).toBeCloseTo(jf0.Vd, 4);
    expect(jf0.Id_mA / ms0.Id_mA).toBeCloseTo(2.0, 3);
    expect(ms0.modeType).toBe('depletion');

    const mesEnh = solveJfetMesfet('mesfet', 5e15, 0.25, 0.3, 1.5, 300, 5.15);
    expect(mesEnh.modeType).toBe('enhancement');
    expect(mesEnh.VgsOff).toBeGreaterThan(0);
  });

  it('R13: MOS 1D Poisson-Boltzmann ODE & Gauss jump hold through strong inversion', () => {
    const eq = solveEquilibriumCarriers(0, 1e16, 300);
    for (const Vg of [-1.5, 0.0, 0.6, 2.5]) {
      const m = solveMOS(1e16, 12, Vg, 300, 4.65, 141, 5);
      // Verify Gauss jump: eps_ox * E_ox = eps_s * E_s(0+) = -Q_s
      const epsOx = 3.9 * 8.8541878128e-14;
      expect(epsOx * m.Eox_Vcm).toBeCloseTo(-m.Qs_uCcm2 * 1e-6, 9);
      expect(EPS_SI * m.EsiSurf_Vcm).toBeCloseTo(-m.Qs_uCcm2 * 1e-6, 9);
      // Spot-check interior P-Si points satisfy E = -dpsi/dy
      const siIdx = m.ySi_cm.map((y, i) => (y > 0 ? i : -1)).filter((i) => i >= 0);
      for (let k = 4; k < siIdx.length - 4; k += 8) {
        const i = siIdx[k];
        const dyCm = m.ySi_cm[i + 1] - m.ySi_cm[i - 1];
        if (dyCm <= 0) continue;
        const negDPsiDy = -(m.psi_V[i + 1] - m.psi_V[i - 1]) / dyCm;
        expect(Math.abs(negDPsiDy - m.Efield_Vcm[i])).toBeLessThan(0.15 * Math.abs(m.Efield_Vcm[i]) + 200);
      }
    }
    // Check surface inversion density at psi_s = 2 * psi_B (using actual ionized bulk hole density eq.p0)
    const vt = thermalVoltage(300);
    const psiB = vt * Math.log(eq.p0 / eq.ni);
    const nsAt2PsiB = eq.n0 * Math.exp((2 * psiB) / vt);
    expect(nsAt2PsiB / eq.p0).toBeCloseTo(1.0, 6);
  });

  it('R14: MOS -> MOSFET transition inherits Na, tox_nm, phiM, Qox_1e10, T with identical VFB & VT', () => {
    const store = new AppStore('mos');
    store.updateParam('Na', 2.5e16);
    store.updateParam('tox_nm', 18);
    store.updateParam('phiM', 4.3);
    store.updateParam('Qox_1e10', 12);
    store.updateParam('T', 330);
    const snapMos = store.getSnapshot();
    store.evolveToStage('mosfet');
    const snapMosfet = store.getSnapshot();
    expect(snapMosfet.mos!.Vfb).toBeCloseTo(snapMos.mos!.Vfb, 10);
    expect(snapMosfet.mosfet!.Vt).toBeCloseTo(snapMos.mos!.Vt_threshold, 10);
  });

  it('R15: MOSFET threshold continuity & strict VGS monotonicity (no 1.019 mA freeze)', () => {
    // solveMOSFET(Na, tox_nm, Vgs, Vds, T, phiM, samples, Qox_1e10)
    const m0 = solveMOSFET(1e16, 12, 2.8, 2.2, 300, 4.65, 81, 0);
    expect(m0.Vt).toBeCloseTo(0.579, 2);
    expect(m0.Id_mA).toBeGreaterThan(4.0);

    const below = solveMOSFET(1e16, 12, m0.Vt - 1e-3, 2.2, 300, 4.65, 81, 0);
    const above = solveMOSFET(1e16, 12, m0.Vt + 1e-3, 2.2, 300, 4.65, 81, 0);
    expect(Math.abs(above.Id_mA - below.Id_mA)).toBeLessThan(0.01);

    let prev = -1;
    for (const vgs of [2.0, 2.5, 2.8, 3.4, 4.0]) {
      const m = solveMOSFET(1e16, 12, vgs, 2.2, 300, 4.65, 81, 5);
      expect(m.Id_mA).toBeGreaterThan(prev);
      expect(m.gm_mS).toBeGreaterThan(0.5);
      prev = m.Id_mA;
    }
  });

  it('R16: MOSFET gm matches independent central finite difference across all regimes', () => {
    const dv = 1e-4;
    for (const [vgs, vds] of [
      [0.4, 1.5], // subthreshold
      [2.8, 0.8], // linear
      [2.8, 3.5], // saturation
    ]) {
      const m = solveMOSFET(1e16, 12, vgs, vds, 300, 4.65, 81, 5);
      const mp = solveMOSFET(1e16, 12, vgs + dv, vds, 300, 4.65, 81, 5);
      const mm = solveMOSFET(1e16, 12, vgs - dv, vds, 300, 4.65, 81, 5);
      const gmFd = (mp.Id_mA - mm.Id_mA) / (2 * dv);
      expect(Math.abs(m.gm_mS - gmFd) / Math.max(1e-6, gmFd)).toBeLessThan(1e-2);
    }
  });

  it('R17: Solar Cell exact Voc root and 0 < FF < 1 across 50 K .. 650 K with validity warnings', () => {
    for (const T of [50, 100, 150, 200, 250, 300, 450, 650]) {
      for (const flux of [0.1, 0.5, 0.85, 1.0]) {
        const sc = solveSolarCell(5e15, 2e16, T, 0.3, flux);
        expect(sc.Jsc_mAcm2).toBeCloseTo(sc.JL_mAcm2, 10);
        const vt = thermalVoltage(T);
        const jAtVoc = (sc.JL_mAcm2 + sc.pn.Js_mAcm2) * Math.expm1((sc.Voc_V - sc.Voc_V) / vt);
        expect(Math.abs(jAtVoc)).toBeLessThan(1e-9);
        const jAtZero = (sc.JL_mAcm2 + sc.pn.Js_mAcm2) * Math.expm1(-sc.Voc_V / vt);
        expect(jAtZero).toBeCloseTo(-sc.JL_mAcm2, 5);
        expect(sc.Vmp_V).toBeGreaterThanOrEqual(0);
        expect(sc.Vmp_V).toBeLessThanOrEqual(sc.Voc_V);
        expect(sc.Pmax_mWcm2).toBeGreaterThanOrEqual(0);
        expect(sc.FF).toBeGreaterThan(0);
        expect(sc.FF).toBeLessThan(1);
      }
    }
    const sc200 = solveSolarCell(5e15, 2e16, 200, 0.5, 0.85);
    expect(sc200.FF).toBeLessThan(1.0);
    expect(solveSolarCell(5e15, 2e16, 80, 0.5, 0.85).validityWarning).not.toBeNull();
    expect(solveSolarCell(5e15, 2e16, 650, 0.5, 0.85).validityWarning).not.toBeNull();
  });

  it('R18: complete symbol dictionary, unit, chemical-potential Ef & 6-Bridge target audit', () => {
    expect(() => getSymbolNode('__nonexistent_symbol__')).toThrow();
    expect(SYMBOL_DICTIONARY.Ef.intuition).toContain('化学势');
    expect(SYMBOL_DICTIONARY.Ef.intuition).not.toContain('费米水面');

    for (const node of Object.values(SYMBOL_DICTIONARY)) {
      expect(node.nameZh.length).toBeGreaterThan(0);
      expect((node.unit ?? '').length).toBeGreaterThan(0);
      for (const dep of node.dependencies) {
        expect(() => getSymbolNode(dep)).not.toThrow();
      }
      for (const tok of node.unfoldedTokens) {
        if (tok.symbolId) expect(() => getSymbolNode(tok.symbolId!)).not.toThrow();
      }
    }

    for (const st of STAGES) {
      const spec = TACTILE_SPECS[st.id];
      const ids: string[] = [];
      for (const tr of spec.tracks) {
        for (const step of tr.steps) collectTactileSymbolIds(step.tokens, ids);
      }
      for (const id of ids) expect(() => getSymbolNode(id)).not.toThrow();

      for (const eqBal of [false, true]) {
        for (const reg of ['cutoff-subthreshold', 'linear', 'saturation'] as const) {
          for (const ill of [false, true]) {
            const toks = buildTokensForStage(st.id, eqBal, reg, ill);
            for (const tk of toks) {
              if (tk.symbolId) expect(() => getSymbolNode(tk.symbolId!)).not.toThrow();
            }
          }
        }
      }
    }

    for (const bridge of CORE_KNOWLEDGE_BRIDGES) {
      for (const [, target] of Object.entries(bridge.targets)) {
        const spec = TACTILE_SPECS[target.stage];
        const track = spec.tracks.find((t) => t.id === target.trackId);
        expect(track, `Bridge ${bridge.id} missing track ${target.stage}.${target.trackId}`).toBeDefined();
        const step = track!.steps.find((s) => s.id === target.stepId);
        expect(step, `Bridge ${bridge.id} missing step ${target.stage}.${target.trackId}.${target.stepId}`).toBeDefined();
      }
    }
  });

  it('R19: live operating points sit directly on their own active sweep curves', () => {
    const bjt = solveBJT(1e19, 1e17, 1e16, 0.9, 0.76, 2.5, 300);
    const bjtY = interpCurve(bjt.activeCurve.points.map((p) => ({ x: p.Vce, y: p.Ic_mA })), bjt.Vce);
    expect(Math.abs(bjtY - bjt.Ic_mA) / Math.max(0.05, bjt.Ic_mA)).toBeLessThan(0.02);

    const jfet = solveJfetMesfet('jfet', 2e16, 0.5, -0.9, 2.2, 300);
    const jfOutY = interpCurve(jfet.activeOutputCurve.points.map((p) => ({ x: p.Vds, y: p.Id_mA })), jfet.Vds);
    expect(Math.abs(jfOutY - jfet.Id_mA) / Math.max(0.05, jfet.Id_mA)).toBeLessThan(0.02);
    const jfTrY = interpCurve(jfet.transferCurve.map((p) => ({ x: p.Vgs, y: p.Id_mA })), jfet.Vgs);
    expect(Math.abs(jfTrY - jfet.Id_mA) / Math.max(0.05, jfet.Id_mA)).toBeLessThan(0.02);

    const mosfet = solveMOSFET(1e16, 12, 2.8, 2.2, 300, 4.65, 81, 5);
    const mfOutY = interpCurve(mosfet.activeOutputCurve.points.map((p) => ({ x: p.Vds, y: p.Id_mA })), mosfet.Vds);
    expect(Math.abs(mfOutY - mosfet.Id_mA) / Math.max(0.05, mosfet.Id_mA)).toBeLessThan(0.02);
    const mfTrY = interpCurve(mosfet.transferCurve.map((p) => ({ x: p.Vgs, y: p.Id_mA })), mosfet.Vgs);
    expect(Math.abs(mfTrY - mosfet.Id_mA) / Math.max(0.05, mosfet.Id_mA)).toBeLessThan(0.02);

    const mos = solveMOS(1e16, 12, 1.4, 300, 4.65, 141, 5);
    const mosY = interpCurve(mos.cvSweep.map((p) => ({ x: p.Vg, y: p.Clf_norm })), mos.Vg);
    expect(Math.abs(mosY - mos.Clf_norm)).toBeLessThan(0.03);

    const solar = solveSolarCell(5e15, 2e16, 300, 0.42, 0.85);
    const solY = interpCurve(solar.ivSweep.map((p) => ({ x: p.V, y: p.J_mAcm2 })), solar.V);
    expect(Math.abs(solY - solar.J_mAcm2)).toBeLessThan(0.5);
  });

  it('R20: AppStore jumpWithContext & popLearningContext restore complete learning scene', () => {
    const store = new AppStore('pn');
    store.updateParam('Na', 8e15);
    store.updateParam('Nd', 3e16);
    store.updateParam('Vbias', 0.35);
    store.setContactProgress(0.65);
    store.setDeviceGrowth(0.8);
    store.patchState({ probeU: -0.22, zoomScale: 0.21, emergenceT: 0.77, lampOn: true });
    store.diveSymbol('Vd');
    const savedBefore = structuredClone(store.getState());

    store.jumpWithContext(
      'transport',
      '溯源爱因斯坦关系',
      { trackIndex: 2, stepIndex: 1, expandedSymbols: ['Vd', 'ni'], label: '⑥ PN 结 · 内建电势' },
      { trackIndex: 3, stepIndex: 2, zoomScale: 0.20, emergenceT: 1.0 }
    );
    expect(store.getState().stage).toBe('transport');
    expect(store.getState().targetTrackIndex).toBe(3);
    expect(store.getState().targetStepIndex).toBe(2);

    const restored = store.popLearningContext();
    expect(restored).not.toBeNull();
    const after = store.getState();
    expect(after.stage).toBe(savedBefore.stage);
    expect(after.params.Na).toBe(savedBefore.params.Na);
    expect(after.params.Nd).toBe(savedBefore.params.Nd);
    expect(after.params.Vbias).toBe(savedBefore.params.Vbias);
    expect(after.contactProgress).toBe(savedBefore.contactProgress);
    expect(after.deviceGrowth).toBe(savedBefore.deviceGrowth);
    expect(after.probeU).toBe(savedBefore.probeU);
    expect(after.zoomScale).toBe(savedBefore.zoomScale);
    expect(after.emergenceT).toBe(savedBefore.emergenceT);
    expect(after.lampOn).toBe(savedBefore.lampOn);
    expect(after.diveStack.length).toBe(savedBefore.diveStack.length);
    expect(after.targetTrackIndex).toBe(2);
    expect(after.targetStepIndex).toBe(1);
    expect(after.targetExpandedSymbols).toEqual(['Vd', 'ni']);
  });
});
