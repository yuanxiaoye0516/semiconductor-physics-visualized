import { describe, expect, it } from 'vitest';
import { Q_E, thermalVoltage } from '../src/physics/constants';
import { bandgapSi, intrinsicCarrierSi, solveDriftScattering, solveEquilibriumCarriers } from '../src/physics/silicon';
import { solveTransport } from '../src/physics/transport';
import { solvePNJunction } from '../src/physics/pnJunction';
import { solveBJT } from '../src/physics/bjt';
import { solveMSContact } from '../src/physics/msContact';
import { solveJfetMesfet } from '../src/physics/jfetMesfet';
import { solveMOS, solveSurfacePotential } from '../src/physics/mos';
import { solveMOSFET } from '../src/physics/mosfet';
import { solveSolarCell } from '../src/physics/solarCell';
import { applyContactTransition } from '../src/physics/contactTransition';
import { AppStore } from '../src/state/store';

describe('Semiconductor Physics Engine Verification', () => {
  it('computes accurate 300 K silicon bandgap, intrinsic carrier concentration, and Einstein relation', () => {
    const Eg = bandgapSi(300);
    expect(Eg).toBeGreaterThan(1.11);
    expect(Eg).toBeLessThan(1.13);

    const ni = intrinsicCarrierSi(300);
    expect(ni).toBeGreaterThan(1.0e10);
    expect(ni).toBeLessThan(2.0e10);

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
});
