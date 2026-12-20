import type { AppState, ModelBadge, StageId } from '../state/types';
import { thermalVoltage } from './constants';
import { solveBJT, type BJTResult } from './bjt';
import { solveJfetMesfet, type JfetMesfetResult } from './jfetMesfet';
import { solveMOS, type MosResult } from './mos';
import { solveMOSFET, type MosfetResult } from './mosfet';
import { solveMSContact, type MSContactResult } from './msContact';
import { solvePNJunction, type PNJunctionResult } from './pnJunction';
import { solveRecombination, type RecombinationResult } from './recombination';
import { solveSolarCell, type SolarCellResult } from './solarCell';
import {
  computeDosFermiProfile,
  computeTempRegimeCurve,
  DRIFT_BAR_LENGTH_CM,
  solveDriftScattering,
  solveEquilibriumCarriers,
  type DosFermiProfile,
  type DriftScatteringResult,
  type EquilibriumResult,
  type TempRegimePoint,
} from './silicon';
import { solveTransport, type TransportProfile } from './transport';
import { applyContactTransition, type ContactTransitionState } from './contactTransition';

export interface SpatialSlice {
  u: number[];
  x_cm?: number[];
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
  dnDx?: number[];
  Sn?: number[];
  Sp?: number[];
  JnDiff?: number[];
  JpDiff?: number[];
  JnDrift?: number[];
  JpDrift?: number[];
  Jtotal?: number[];
  vn_cms?: number[];
  vp_cms?: number[];
}

export interface ProbeLocalPhysics {
  u: number;
  regionLabel: string;
  regionKind: 'intrinsic' | 'n-neutral' | 'p-neutral' | 'depletion' | 'metal' | 'oxide' | 'inversion' | 'channel';
  n_cm3: number;
  p_cm3: number;
  Efield_Vcm: number;
  psi_V: number;
  rho_Ccm3: number;
  ec_eV: number;
  ev_eV: number;
  efn_eV: number;
  efp_eV: number;
  dnDx: number;
  Sn: number;
  Sp: number;
  JnDiff: number;
  JpDiff: number;
  JnDrift: number;
  JpDrift: number;
  Jtotal: number;
  vn_cms: number;
  vp_cms: number;
}

export interface PhysicsSnapshot {
  stage: StageId;
  Vt: number;
  atomSpacing: number;
  eq: EquilibriumResult;
  drift: DriftScatteringResult;
  dosFermi: DosFermiProfile;
  tempCurve: TempRegimePoint[];
  photo: { lampOn: boolean; deltaN_cm3: number; JL_mAcm2: number };
  recomb: RecombinationResult & {
    g_cm3s: number;
    deltaN_steady: number;
    deltaEf_eV: number;
    U_direct: number;
    U_srh: number;
    U_auger: number;
  };
  transport: TransportProfile;
  pn: PNJunctionResult | null;
  solar: SolarCellResult | null;
  bjt: BJTResult | null;
  ms: MSContactResult | null;
  fet: JfetMesfetResult | null;
  mos: MosResult | null;
  mosfet: MosfetResult | null;
  spatial: SpatialSlice;
  probe: ProbeLocalPhysics;
  contact: ContactTransitionState;
  badges: ModelBadge[];
}

function interpolateArray(arr: number[], uGrid: number[], uTarget: number): number {
  if (arr.length === 0) return 0;
  if (uTarget <= uGrid[0]) return arr[0];
  if (uTarget >= uGrid[uGrid.length - 1]) return arr[arr.length - 1];
  for (let i = 0; i < uGrid.length - 1; i++) {
    if (uTarget >= uGrid[i] && uTarget <= uGrid[i + 1]) {
      const f = (uTarget - uGrid[i]) / Math.max(1e-9, uGrid[i + 1] - uGrid[i]);
      return arr[i] * (1 - f) + arr[i + 1] * f;
    }
  }
  return arr[arr.length - 1];
}

function buildUniformFlatSlice(eq: EquilibriumResult, samples = 121): SpatialSlice {
  const u: number[] = [];
  const rho: number[] = [];
  const Ef: number[] = [];
  const psi: number[] = [];
  const ec: number[] = [];
  const ev: number[] = [];
  const ei: number[] = [];
  const efn: number[] = [];
  const efp: number[] = [];
  const n: number[] = [];
  const p: number[] = [];

  // Reference uniform flat slice to midgap (0 eV) using unified equilibrium energies
  for (let i = 0; i < samples; i++) {
    u.push(-1 + (2 * i) / (samples - 1));
    rho.push(0);
    Ef.push(0);
    psi.push(0);
    ei.push(eq.ei_eV);
    ec.push(eq.ec_eV);
    ev.push(eq.ev_eV);
    efn.push(eq.ef_eV);
    efp.push(eq.ef_eV);
    n.push(eq.n0);
    p.push(eq.p0);
  }
  return {
    u,
    rho_Ccm3: rho,
    Efield_Vcm: Ef,
    psi_V: psi,
    ec_eV: ec,
    ev_eV: ev,
    ei_eV: ei,
    efn_eV: efn,
    efp_eV: efp,
    n_cm3: n,
    p_cm3: p,
  };
}

export function computeSnapshot(state: AppState): PhysicsSnapshot {
  const { stage, params, probeU } = state;
  const Vt = thermalVoltage(params.T);

  const effectiveNd =
    stage === 'lattice'
      ? 0
      : stage === 'doping'
        ? params.dopingType === 'n' || params.dopingType === 'compensated'
          ? params.Nd
          : 0
        : params.Nd;
  const effectiveNa =
    stage === 'lattice'
      ? 0
      : stage === 'doping'
        ? params.dopingType === 'p' || params.dopingType === 'compensated'
          ? params.Na
          : 0
        : stage === 'drift' || stage === 'transport' || stage === 'recombination'
          ? 0
          : params.Na;

  const atomSpacing = stage === 'lattice' ? Math.max(1.0, Math.min(2.2, params.atomSpacing ?? 1.0)) : 1.0;
  const eq = solveEquilibriumCarriers(effectiveNd, effectiveNa, params.T);
  const dosFermi = computeDosFermiProfile(eq.efRelEi, params.T);
  const tempCurve = computeTempRegimeCurve(effectiveNd, effectiveNa);
  const driftE = stage === 'drift' ? params.Eext : 0;

  // Single unified Stage V recombination solver (eliminates the 3 conflicting deltaN values!)
  const recombSolver = solveRecombination({
    Nd: params.Nd,
    Na: params.Na,
    T: params.T,
    lampOn: state.lampOn,
    lightFlux: params.lightFlux,
    tau_us: params.tauN_us,
    mode: params.recombMode ?? 'transient',
    material: params.recombMaterial ?? 'n',
    model: params.recombModel ?? 'constant-tau',
    time_us: params.recombTime_us ?? 1.5,
  });

  const photoDeltaN = state.lampOn ? recombSolver.deltaC_live : 0;
  const photoJL_mAcm2 = state.lampOn ? 4.8 : 0;
  const drift = solveDriftScattering(
    effectiveNd,
    effectiveNa,
    params.T,
    driftE,
    eq.n0 + photoDeltaN,
    eq.p0 + photoDeltaN
  );

  // Stage IV mode logic: Mode A pure-diffusion forces Eext = 0, eq = false;
  // Mode B competition uses Eext != 0, eq = false;
  // Mode C equilibrium uses equilibriumBalance = true (automatically invalidated if lampOn!).
  const tMode = params.transportMode ?? (params.equilibriumBalance ? 'equilibrium' : params.Eext !== 0 ? 'competition' : 'pure-diffusion');
  const transportE = stage === 'transport' ? (tMode === 'pure-diffusion' ? 0 : params.Eext) : 0;
  const transportEqBal = stage === 'transport' ? tMode === 'equilibrium' : false;
  const transport = solveTransport({
    Nd: stage === 'recombination' ? recombSolver.eq.Nd : effectiveNd,
    Na: stage === 'recombination' ? recombSolver.eq.Na : effectiveNa,
    T: params.T,
    Eext: transportE,
    gradStrength: stage === 'transport' ? params.gradStrength : 0,
    lightFlux: 0,
    tauN_us: params.tauN_us,
    equilibriumBalance: transportEqBal,
    uniformPhotoDeltaN: stage === 'transport' && state.lampOn ? photoDeltaN : 0,
  });

  let pn: PNJunctionResult | null = null;
  let solar: SolarCellResult | null = null;
  let bjt: BJTResult | null = null;
  let ms: MSContactResult | null = null;
  let fet: JfetMesfetResult | null = null;
  let mos: MosResult | null = null;
  let mosfet: MosfetResult | null = null;
  let spatial: SpatialSlice = buildUniformFlatSlice(eq);

  // Stage I interatomic spacing visual band-gap modulation (exact equilibrium Eg & Ei offset at r = r0 = 1.0)
  if (stage === 'lattice' && atomSpacing > 1.01) {
    const splitFactor = Math.max(0.06, Math.pow(1 / atomSpacing, 2.2));
    spatial = {
      ...spatial,
      ec_eV: spatial.ei_eV.map((ei) => (ei - eq.ei_eV) + 0.5 * eq.Eg * splitFactor),
      ev_eV: spatial.ei_eV.map((ei) => (ei - eq.ei_eV) - 0.5 * eq.Eg * splitFactor),
      ei_eV: spatial.ei_eV.map((ei) => (ei - eq.ei_eV) + eq.ei_eV * splitFactor),
    };
  }

  const g = Math.max(0, Math.min(1, state.deviceGrowth ?? 1));
  let collectorGapNorm = 0;
  let oxideGrowP = 1;
  let sdImplantP = 1;

  if (stage === 'drift') {
    const N = 121;
    const uArr: number[] = [];
    const xCmArr: number[] = [];
    const rho: number[] = [];
    const EArr: number[] = [];
    const psi: number[] = [];
    const ec: number[] = [];
    const ev: number[] = [];
    const ei: number[] = [];
    const efn: number[] = [];
    const efp: number[] = [];
    const nArr: number[] = [];
    const pArr: number[] = [];
    const zeros: number[] = [];
    const jnDriftArr: number[] = [];
    const jpDriftArr: number[] = [];
    const jTotArr: number[] = [];
    const vnArr: number[] = [];
    const vpArr: number[] = [];
    const nUse = drift.n_cm3;
    const pUse = drift.p_cm3;
    const efnRelEi = Vt * Math.log(Math.max(Number.MIN_VALUE, nUse) / eq.ni);
    const efpRelEi = -Vt * Math.log(Math.max(Number.MIN_VALUE, pUse) / eq.ni);
    for (let i = 0; i < N; i++) {
      const ui = -1 + (2 * i) / (N - 1);
      const x_cm = 0.5 * ui * DRIFT_BAR_LENGTH_CM;
      // True electrostatic potential psi(x) = -E * x (no artificial clamping!)
      const pv = params.Eext === 0 || ui === 0 ? 0 : -params.Eext * x_cm;
      const eiV = eq.ei_eV - pv;
      uArr.push(ui);
      xCmArr.push(x_cm);
      rho.push(0);
      EArr.push(params.Eext);
      psi.push(pv);
      ei.push(eiV);
      ec.push(eq.ec_eV - pv);
      ev.push(eq.ev_eV - pv);
      efn.push(eiV + efnRelEi);
      efp.push(eiV + efpRelEi);
      nArr.push(nUse);
      pArr.push(pUse);
      zeros.push(0);
      jnDriftArr.push(drift.JnDrift_Acm2);
      jpDriftArr.push(drift.JpDrift_Acm2);
      jTotArr.push(drift.Jtotal_Acm2);
      vnArr.push(drift.vn_cms);
      vpArr.push(drift.vp_cms);
    }
    spatial = {
      u: uArr,
      x_cm: xCmArr,
      rho_Ccm3: rho,
      Efield_Vcm: EArr,
      psi_V: psi,
      ec_eV: ec,
      ev_eV: ev,
      ei_eV: ei,
      efn_eV: efn,
      efp_eV: efp,
      n_cm3: nArr,
      p_cm3: pArr,
      dnDx: zeros,
      Sn: zeros,
      Sp: zeros,
      JnDiff: zeros,
      JpDiff: zeros,
      JnDrift: jnDriftArr,
      JpDrift: jpDriftArr,
      Jtotal: jTotArr,
      vn_cms: vnArr,
      vp_cms: vpArr,
    };
  } else if (stage === 'transport') {
    spatial = {
      u: transport.u,
      x_cm: transport.xUm.map((x) => x * 1e-4),
      rho_Ccm3: transport.rho_Ccm3,
      Efield_Vcm: transport.Efield,
      psi_V: transport.psi,
      ec_eV: transport.ec,
      ev_eV: transport.ev,
      ei_eV: transport.ei,
      efn_eV: transport.efn,
      efp_eV: transport.efp,
      n_cm3: transport.n,
      p_cm3: transport.p,
      dnDx: transport.dnDx,
      Sn: transport.Sn,
      Sp: transport.Sp,
      JnDiff: transport.JnDiff,
      JpDiff: transport.JpDiff,
      JnDrift: transport.JnDrift,
      JpDrift: transport.JpDrift,
      Jtotal: transport.Jtotal,
      vn_cms: transport.vn_cms,
      vp_cms: transport.vp_cms,
    };
  } else if (stage === 'recombination') {
    const N = recombSolver.u.length;
    const xCm = recombSolver.xUm.map((x) => x * 1e-4);
    const dx = Math.max(1e-7, (recombSolver.xMax_um * 1e-4) / Math.max(1, N - 1));
    const dnDxArr: number[] = [];
    const snArr: number[] = [];
    const spArr: number[] = [];
    const jnDiffArr: number[] = [];
    const jpDiffArr: number[] = [];
    const zeros = new Array(N).fill(0);
    for (let i = 0; i < N; i++) {
      const dndx =
        i === 0
          ? (recombSolver.n_cm3[1] - recombSolver.n_cm3[0]) / dx
          : i === N - 1
            ? (recombSolver.n_cm3[N - 1] - recombSolver.n_cm3[N - 2]) / dx
            : (recombSolver.n_cm3[i + 1] - recombSolver.n_cm3[i - 1]) / (2 * dx);
      dnDxArr.push(dndx);
      const sn = -recombSolver.Dn_cm2s * dndx;
      const sp = -recombSolver.Dp_cm2s * dndx;
      snArr.push(sn);
      spArr.push(sp);
      jnDiffArr.push(-1.602176634e-19 * sn);
      jpDiffArr.push(1.602176634e-19 * sp);
    }
    spatial = {
      u: recombSolver.u,
      x_cm: xCm,
      rho_Ccm3: zeros,
      Efield_Vcm: zeros,
      psi_V: zeros,
      ec_eV: new Array(N).fill(recombSolver.eq.ec_eV),
      ev_eV: new Array(N).fill(recombSolver.eq.ev_eV),
      ei_eV: new Array(N).fill(recombSolver.eq.ei_eV),
      efn_eV: recombSolver.efn_eV,
      efp_eV: recombSolver.efp_eV,
      n_cm3: recombSolver.n_cm3,
      p_cm3: recombSolver.p_cm3,
      dnDx: dnDxArr,
      Sn: snArr,
      Sp: spArr,
      JnDiff: jnDiffArr,
      JpDiff: jpDiffArr,
      JnDrift: zeros,
      JpDrift: zeros,
      Jtotal: jnDiffArr.map((v, idx) => v + jpDiffArr[idx]),
      vn_cms: zeros,
      vp_cms: zeros,
    };
  } else if (stage === 'pn') {
    pn = solvePNJunction(
      params.Na,
      params.Nd,
      params.T,
      params.Vbias,
      141,
      params.Wp_um,
      params.Wn_um,
      Boolean(params.pnIncludeRG)
    );
    spatial = pn;
  } else if (stage === 'solar') {
    const flux = state.lampOn ? Math.max(0.05, params.lightFlux) : 0;
    solar = solveSolarCell(params.Na, params.Nd, params.T, params.Vbias, flux, 141);
    pn = solar.pn;
    spatial = pn;
  } else if (stage === 'bjt') {
    // 3-beat geometric growth order:
    //  0..0.25: establish asymmetric N+|P emitter-base junction
    //  0.25..0.60: dock right N collector across air gap -> N+|P|N
    //  0.60..1.00: activate collector reverse bias & thin P-base W_B
    collectorGapNorm = g < 0.25 ? 1.0 : g < 0.60 ? 1 - (g - 0.25) / 0.35 : 0;
    const squeezeP = g <= 0.60 ? 0 : (g - 0.60) / 0.40;
    const effWb = 14.0 * (1 - squeezeP) + params.Wb_um * squeezeP;
    const effVce = g < 0.60 ? 0.08 : 0.08 + (params.Vce - 0.08) * Math.min(1, squeezeP * 1.25);
    bjt = solveBJT(1e19, params.Na, Math.min(params.Nd, 2e16), effWb, params.Vbe, effVce, params.T);
    spatial = bjt;
  } else if (stage === 'ms') {
    ms = solveMSContact(params.phiM, params.Nd, params.T, params.Vbias, 141, params.pinningS);
    spatial = ms;
  } else if (stage === 'jfet' || stage === 'mesfet') {
    fet = solveJfetMesfet(stage, params.Nd, params.fetA_um ?? 0.5, params.Vgs, params.Vds, params.T, params.phiM);
    // Build longitudinal channel potential / uncovered donor space-charge / carrier slice
    const N = fet.u.length;
    const ec: number[] = [];
    const ev: number[] = [];
    const ei: number[] = [];
    const efn: number[] = [];
    const efp: number[] = [];
    const Efield: number[] = [];
    const rho: number[] = [];
    const nArr: number[] = [];
    const pArr: number[] = [];
    for (let i = 0; i < N; i++) {
      const v = fet.channelV[i];
      const vPrev = i > 0 ? fet.channelV[i - 1] : v;
      const dx = 10e-4 / (N - 1);
      Efield.push(-(v - vPrev) / dx);
      rho.push(1.602176634e-19 * params.Nd * Math.max(0, 1 - fet.channelOpenRatio[i]));
      const eiV = -eq.efRelEi - v;
      ei.push(eiV);
      ec.push(eiV + eq.Eg / 2 - eq.ei_eV);
      ev.push(eiV - eq.Eg / 2 - eq.ei_eV);
      efn.push(-v);
      efp.push(-v);
      nArr.push(params.Nd * Math.max(0.05, fet.channelOpenRatio[i]));
      pArr.push((eq.ni * eq.ni) / Math.max(1e10, params.Nd));
    }
    spatial = {
      u: fet.u,
      rho_Ccm3: rho,
      Efield_Vcm: Efield,
      psi_V: fet.channelV,
      ec_eV: ec,
      ev_eV: ev,
      ei_eV: ei,
      efn_eV: efn,
      efp_eV: efp,
      n_cm3: nArr,
      p_cm3: pArr,
    };
  } else if (stage === 'mos') {
    oxideGrowP = Math.min(1, g / 0.55);
    const fieldRamp = g <= 0.35 ? 0 : (g - 0.35) / 0.65;
    mos = solveMOS(params.Na, params.tox_nm, params.Vg * fieldRamp, params.T, params.phiM, 141, params.Qox_1e10);
    spatial = mos;
  } else if (stage === 'mosfet') {
    sdImplantP = Math.min(1, g / 0.5);
    const drainRamp = g <= 0.5 ? 0 : (g - 0.5) / 0.5;
    const effVds = params.Vds * drainRamp;
    mos = solveMOS(params.Na, params.tox_nm, params.Vgs, params.T, params.phiM, 81, params.Qox_1e10);
    mosfet = solveMOSFET(params.Na, params.tox_nm, params.Vgs, effVds, params.T, params.phiM, 161, params.Qox_1e10);
    // Longitudinal source -> channel -> drain spatial slice
    const N = mosfet.u.length;
    const ec: number[] = [];
    const ev: number[] = [];
    const ei: number[] = [];
    const efn: number[] = [];
    const efp: number[] = [];
    const Efield: number[] = [];
    const rho: number[] = [];
    const nArr: number[] = [];
    const pArr: number[] = [];
    const smoothstep = (e0: number, e1: number, x: number): number => {
      const t = Math.max(0, Math.min(1, (x - e0) / Math.max(1e-6, e1 - e0)));
      return t * t * (3 - 2 * t);
    };
    const gatePull = Math.min(1, Math.max(0, (mosfet.Vgs - (mosfet.Vt - 1.1)) / 1.5));
    const eiCh0 = 0.34 - 0.78 * gatePull; // OFF: +0.34 eV barrier hill; ON: pulled down to -0.44 eV
    const eiSd0 = 0.34 * (1 - sdImplantP) + (0.04 - eq.Eg / 2) * sdImplantP; // N+ S/D: Ec sits ~0.04 eV above E_Fn
    for (let i = 0; i < N; i++) {
      const ui = mosfet.u[i];
      const vx = mosfet.channelV[i];
      const vPrev = i > 0 ? mosfet.channelV[i - 1] : vx;
      const dx = 4e-4 / (N - 1);
      Efield.push(-(vx - vPrev) / dx);
      // Smooth homojunction transition across source/channel & channel/drain (constant Eg = Ec - Ev everywhere)
      const sdBlend = smoothstep(0.56, 0.82, Math.abs(ui));
      const invRatio = mosfet.qnSheetNorm[i];
      const eiV = eiCh0 * (1 - sdBlend) + eiSd0 * sdBlend - vx;
      ei.push(eiV);
      ec.push(eiV + eq.Eg / 2 - eq.ei_eV);
      ev.push(eiV - eq.Eg / 2 - eq.ei_eV);
      efn.push(-vx);
      efp.push(0);
      rho.push((1 - sdBlend) * (-1.6e-19 * params.Na * 0.2));
      const nCh = Math.max(1e9, 1e12 + invRatio * 3e18);
      const nSd = Math.max(1e12, 5e19 * sdImplantP);
      nArr.push(nCh * (1 - sdBlend) + nSd * sdBlend);
      const pCh = params.Na * (1 - 0.65 * invRatio);
      const pSd = Math.max(1e3, params.Na * (1 - sdImplantP));
      pArr.push(pCh * (1 - sdBlend) + pSd * sdBlend);
    }
    spatial = {
      u: mosfet.u,
      rho_Ccm3: rho,
      Efield_Vcm: Efield,
      psi_V: mosfet.channelV,
      ec_eV: ec,
      ev_eV: ev,
      ei_eV: ei,
      efn_eV: efn,
      efp_eV: efp,
      n_cm3: nArr,
      p_cm3: pArr,
    };
  }

  // Apply continuous pre-contact -> contact formation transition for PN / MS junctions
  let contact: ContactTransitionState = {
    progress: 1,
    gapNorm: 0,
    leftFermi_eV: spatial.efp_eV[0] ?? 0,
    rightFermi_eV: spatial.efn_eV[spatial.efn_eV.length - 1] ?? 0,
    collectorGapNorm,
    oxideGrowP,
    sdImplantP,
  };
  if (stage === 'pn' && pn) {
    const eqP = solveEquilibriumCarriers(0, params.Na, params.T);
    const eqN = solveEquilibriumCarriers(params.Nd, 0, params.T);
    const tr = applyContactTransition(
      spatial,
      stage,
      state.contactProgress,
      pn.Vd,
      eqP.Eg,
      eqN.ecRelEf,
      eqP.efRelEv,
      eqP.ei_eV
    );
    spatial = tr.spatial;
    contact = tr.contact;
  } else if (stage === 'ms' && ms) {
    const eqN = solveEquilibriumCarriers(params.Nd, 0, params.T);
    const tr = applyContactTransition(
      spatial,
      stage,
      state.contactProgress,
      ms.Vd,
      eqN.Eg,
      eqN.ecRelEf,
      0,
      eqN.ei_eV
    );
    spatial = tr.spatial;
    contact = tr.contact;
  }

  // Diegetic Lamp Photogeneration: hν > Eg illuminates semiconductor, generates excess e-h pairs,
  // splits quasi-Fermi levels E_Fn / E_Fp, and shifts PN/MS J-V curve down by -J_L (4th quadrant photovoltaic effect!).
  // Stages drift / transport / recombination already incorporate photoDeltaN self-consistently in their solver inputs.
  if (state.lampOn && stage !== 'recombination' && stage !== 'drift' && stage !== 'transport' && stage !== 'solar') {
    const nextN = [...spatial.n_cm3];
    const nextP = [...spatial.p_cm3];
    const nextEfn = [...spatial.efn_eV];
    const nextEfp = [...spatial.efp_eV];
    const niSafe = Math.max(1e6, eq.ni);
    for (let i = 0; i < spatial.u.length; i++) {
      const ui = spatial.u[i];
      const skip =
        (stage === 'ms' && ui < 0) ||
        (stage === 'mos' && ui < -0.25);
      if (skip) continue;
      nextN[i] = nextN[i] + photoDeltaN;
      nextP[i] = nextP[i] + photoDeltaN;
      nextEfn[i] = spatial.ei_eV[i] + Vt * Math.log(Math.max(1, nextN[i]) / niSafe);
      nextEfp[i] = spatial.ei_eV[i] - Vt * Math.log(Math.max(1, nextP[i]) / niSafe);
    }
    spatial = {
      ...spatial,
      n_cm3: nextN,
      p_cm3: nextP,
      efn_eV: nextEfn,
      efp_eV: nextEfp,
    };
    if (pn && contact.gapNorm <= 0.001) {
      pn = {
        ...pn,
        J_mAcm2: pn.J_mAcm2 - photoJL_mAcm2,
        ivSweep: pn.ivSweep.map((pt) => ({ ...pt, J_mAcm2: pt.J_mAcm2 - photoJL_mAcm2 })),
      };
    }
    if (ms && contact.gapNorm <= 0.001) {
      ms = {
        ...ms,
        J_mAcm2: ms.J_mAcm2 - photoJL_mAcm2,
        ivSweep: ms.ivSweep.map((pt) => ({ V: pt.V, J_mAcm2: pt.J_mAcm2 - photoJL_mAcm2 })),
      };
    }
  }

  // Evaluate probe physics at probeU
  const uG = spatial.u;
  const nVal = interpolateArray(spatial.n_cm3, uG, probeU);
  const pVal = interpolateArray(spatial.p_cm3, uG, probeU);
  const evalE = interpolateArray(spatial.Efield_Vcm, uG, probeU);
  const evalPsi = interpolateArray(spatial.psi_V, uG, probeU);
  const evalRho = interpolateArray(spatial.rho_Ccm3, uG, probeU);
  const evalEc = interpolateArray(spatial.ec_eV, uG, probeU);
  const evalEv = interpolateArray(spatial.ev_eV, uG, probeU);
  const evalEfn = interpolateArray(spatial.efn_eV, uG, probeU);
  const evalEfp = interpolateArray(spatial.efp_eV, uG, probeU);

  // Finite-difference dn/dx for any spatial slice
  const idx = Math.max(1, Math.min(uG.length - 2, Math.round(((probeU + 1) * 0.5) * (uG.length - 1))));
  const du = Math.max(1e-4, uG[idx + 1] - uG[idx - 1]);
  const windowCm = 20e-4;
  const dnDx =
    spatial.dnDx
      ? interpolateArray(spatial.dnDx, uG, probeU)
      : (spatial.n_cm3[idx + 1] - spatial.n_cm3[idx - 1]) / (du * 0.5 * windowCm);
  const Sn = spatial.Sn ? interpolateArray(spatial.Sn, uG, probeU) : -eq.Dn * dnDx;
  const Sp = spatial.Sp ? interpolateArray(spatial.Sp, uG, probeU) : 0;
  const JnDiff = spatial.JnDiff ? interpolateArray(spatial.JnDiff, uG, probeU) : -1.602176634e-19 * Sn;
  const JpDiff = spatial.JpDiff ? interpolateArray(spatial.JpDiff, uG, probeU) : 1.602176634e-19 * Sp;
  const JnDrift = spatial.JnDrift
    ? interpolateArray(spatial.JnDrift, uG, probeU)
    : 1.602176634e-19 * nVal * eq.muN * evalE;
  const JpDrift = spatial.JpDrift
    ? interpolateArray(spatial.JpDrift, uG, probeU)
    : 1.602176634e-19 * pVal * eq.muP * evalE;
  const Jtotal = spatial.Jtotal
    ? interpolateArray(spatial.Jtotal, uG, probeU)
    : JnDrift + JpDrift + JnDiff + JpDiff;
  const vn_cms = spatial.vn_cms ? interpolateArray(spatial.vn_cms, uG, probeU) : -eq.muN * evalE;
  const vp_cms = spatial.vp_cms ? interpolateArray(spatial.vp_cms, uG, probeU) : eq.muP * evalE;

  let regionLabel = '硅晶体内部';
  let regionKind: ProbeLocalPhysics['regionKind'] = 'intrinsic';
  if (stage === 'lattice') {
    regionLabel = '纯净硅晶格';
    regionKind = 'intrinsic';
  } else if (stage === 'doping') {
    regionLabel =
      eq.materialType === 'n'
        ? `N 型硅（施主 P⁺ 电离 ${(eq.ionRatioD * 100).toFixed(1)}%）`
        : eq.materialType === 'p'
          ? `P 型硅（受主 B⁻ 电离 ${(eq.ionRatioA * 100).toFixed(1)}%）`
          : eq.materialType === 'compensated-neutral'
            ? `完全补偿硅（N_D ≈ N_A = ${eq.Nd.toExponential(1)}）`
            : '纯净本征硅晶体';
    regionKind =
      eq.materialType === 'n'
        ? 'n-neutral'
        : eq.materialType === 'p'
          ? 'p-neutral'
          : 'intrinsic';
  } else if (stage === 'drift') {
    regionLabel = drift.satRatio > 0.65 ? '强电场区（速度趋向饱和 v_sat）' : '均匀电场漂移区';
    regionKind = 'n-neutral';
  } else if (stage === 'transport' || stage === 'recombination') {
    regionLabel = probeU < -0.35 ? '高浓度起始区' : '浓度平缓区';
    regionKind = 'n-neutral';
  } else if (stage === 'pn' && pn) {
    if (Math.abs(evalRho) > 1e-6) {
      regionLabel = evalRho < 0 ? '耗尽层 P 侧（固定负离子 B⁻）' : '耗尽层 N 侧（固定正离子 P⁺）';
      regionKind = 'depletion';
    } else if (probeU < 0) {
      regionLabel = 'P 型中性区（空穴居多）';
      regionKind = 'p-neutral';
    } else {
      regionLabel = 'N 型中性区（电子居多）';
      regionKind = 'n-neutral';
    }
  } else if (stage === 'solar' && solar) {
    if (Math.abs(evalRho) > 1e-6) {
      regionLabel = '耗尽层光生分离区（强内建电场把电子拉右、空穴拉左）';
      regionKind = 'depletion';
    } else if (probeU < 0) {
      regionLabel = 'P 型吸光区（收集光生空穴）';
      regionKind = 'p-neutral';
    } else {
      regionLabel = 'N 型发射区（收集光生电子）';
      regionKind = 'n-neutral';
    }
  } else if (stage === 'bjt') {
    if (probeU < -0.28) {
      regionLabel = '发射区 (N⁺)';
      regionKind = 'n-neutral';
    } else if (probeU <= 0.28) {
      regionLabel = Math.abs(evalRho) > 1e-6 ? '基区耗尽边缘' : '中间 P 基区（扩散少子电子）';
      regionKind = Math.abs(evalRho) > 1e-6 ? 'depletion' : 'p-neutral';
    } else {
      regionLabel = Math.abs(evalRho) > 1e-6 ? '集电结耗尽区（强内建电场）' : '集电区 (N)';
      regionKind = Math.abs(evalRho) > 1e-6 ? 'depletion' : 'n-neutral';
    }
  } else if (stage === 'ms' && ms) {
    if (probeU < 0) {
      regionLabel = '金属电极';
      regionKind = 'metal';
    } else if (Math.abs(evalRho) > 1e-6) {
      regionLabel = '金属-半导体耗尽层';
      regionKind = 'depletion';
    } else {
      regionLabel = 'N 型半导体内部';
      regionKind = 'n-neutral';
    }
  } else if (stage === 'jfet' || stage === 'mesfet') {
    regionLabel = fet?.pinchedOff && probeU > 0.55 ? '漏端沟道夹断处' : 'N 型导电沟道';
    regionKind = fet?.pinchedOff && probeU > 0.55 ? 'depletion' : 'channel';
  } else if (stage === 'mos' && mos) {
    if (probeU < -0.58) {
      regionLabel = '金属栅电极';
      regionKind = 'metal';
    } else if (probeU < -0.25) {
      regionLabel = 'SiO₂ 绝缘层（阻挡电荷、放行电场）';
      regionKind = 'oxide';
    } else if (probeU < -0.05 && mos.regime === 'strong-inversion') {
      regionLabel = '表面强反型电子层';
      regionKind = 'inversion';
    } else if (Math.abs(evalRho) > 1e-6) {
      regionLabel = '表面耗尽层';
      regionKind = 'depletion';
    } else {
      regionLabel = 'P 型硅衬底深处';
      regionKind = 'p-neutral';
    }
  } else if (stage === 'mosfet' && mosfet) {
    if (probeU < -0.72) {
      regionLabel = '源极 (N⁺)';
      regionKind = 'n-neutral';
    } else if (probeU > 0.72) {
      regionLabel = '漏极 (N⁺)';
      regionKind = 'n-neutral';
    } else if (mosfet.regime === 'cutoff-subthreshold') {
      regionLabel = '关闭态表面（未形成导电反型层）';
      regionKind = 'p-neutral';
    } else {
      const invLocal = interpolateArray(mosfet.qnSheetNorm, mosfet.u, probeU);
      regionLabel = invLocal > 0.06 ? '表面反型电子导电沟道' : '漏端夹断高场区';
      regionKind = invLocal > 0.06 ? 'inversion' : 'depletion';
    }
  }

  const probe: ProbeLocalPhysics = {
    u: probeU,
    regionLabel,
    regionKind,
    n_cm3: nVal,
    p_cm3: pVal,
    Efield_Vcm: evalE,
    psi_V: evalPsi,
    rho_Ccm3: evalRho,
    ec_eV: evalEc,
    ev_eV: evalEv,
    efn_eV: evalEfn,
    efp_eV: evalEfp,
    dnDx,
    Sn,
    Sp,
    JnDiff,
    JpDiff,
    JnDrift,
    JpDrift,
    Jtotal,
    vn_cms,
    vp_cms,
  };

  // Build unified model-fidelity & scaling badges for this snapshot
  const badges: ModelBadge[] = [];
  if (stage === 'lattice') {
    badges.push({
      kind: atomSpacing > 1.01 ? 'schematic' : 'analytical',
      label: atomSpacing > 1.01 ? '概念示意 · r/r₀ 能带分裂' : '定量解析 · Varshni & E_g(T)',
      detail:
        atomSpacing > 1.01
          ? '拉伸晶格间距时的带隙收缩为紧束缚概念示意；定量 n_i(T) 始终基于平衡晶格 r = r₀'
          : '采用硅间接带隙 Varshni 模型与 N_C, N_V ∝ T^(3/2)；光跃迁需声子满足动量守恒',
    });
  } else if (stage === 'doping') {
    badges.push({
      kind: 'analytical',
      label: '定量解析 · 部分电离自洽解',
      detail: '二分求根联立电中性与孤立浅杂质电离统计（g_D=2, g_A=4）',
    });
    if (eq.isDegenerate) {
      badges.push({
        kind: 'out-of-range',
        label: '超出非简并适用范围',
        detail: `E_F 距能带边仅 ${eq.degeneracyMargin_kT.toFixed(2)} k_BT (< 3 k_BT)，玻尔兹曼近似失效，需费米-狄拉克积分 F_{1/2}`,
      });
    }
  } else if (stage === 'drift') {
    badges.push({
      kind: 'approximation',
      label: '近似模型 · 马西森 + 经验饱和',
      detail: '声子 T^(-2.25) 与离化杂质散射按马西森规则合成，强场使用经验速度饱和式',
    });
  } else if (stage === 'transport') {
    badges.push({
      kind: transport.selfConsistentEquilibrium ? 'analytical' : 'approximation',
      label: transport.illuminatedNonEquilibrium
        ? '非平衡光照态（平衡已打破）'
        : transport.selfConsistentEquilibrium
          ? '定量解析 · 热平衡 J_n=0'
          : '随机游走与连续扩散模型',
      detail: transport.illuminatedNonEquilibrium
        ? '光照产生过剩载流子使 np > n_i²，准费米能级分裂，不再满足热平衡净电流为零'
        : '粒子穿越计数与 12 柱分箱来自真实随机游走轨迹，零人为偏置',
    });
  } else if (stage === 'recombination') {
    badges.push({
      kind: recombSolver.model === 'constant-tau' ? 'approximation' : 'analytical',
      label:
        recombSolver.model === 'constant-tau'
          ? '教学近似 · 恒定有效寿命 τ'
          : '自洽耦合 · U_d+U_SRH+U_A',
      detail: recombSolver.isLowInjection
        ? '当前为小注入区间（Δc ≤ 10% 多子浓度）'
        : '已进入大注入区间：有效寿命与准费米分裂受多子调制',
    });
  } else if (stage === 'pn') {
    if (contact.isQuasiStaticSchematic) {
      badges.push({
        kind: 'schematic',
        label: '成结准静态插值示意',
        detail: '接近与平衡成结过程采用准静态插值示意，非瞬态自洽泊松数值解',
      });
    } else {
      badges.push({
        kind: 'analytical',
        label: pn?.includeRG ? '定量解析 · 肖克利+势垒RG' : '定量解析 · 有限基区肖克利',
        detail: '使用精确有限基区 sinh/coth 解，I-V 曲线逐点重算 W(V)',
      });
    }
    if (pn && !pn.depletionApproxValid) {
      badges.push({
        kind: 'out-of-range',
        label: '超出耗尽/小注入近似',
        detail: '偏压接近内建电势或少子注入超多子 10%，根式 W(V) 仅作参考',
      });
    }
  } else if (stage === 'bjt') {
    badges.push({
      kind: 'analytical',
      label: '有限基区 Ebers-Moll 模型',
      detail: '严格满足 I_E = I_C + I_B，工作点落在实时 I_B 对应曲线上',
    });
    if (bjt?.highInjection) {
      badges.push({
        kind: 'out-of-range',
        label: '接近大注入边界',
        detail: '基区注入少子超多子 10%，理想低注入指数规律开始偏离',
      });
    }
  } else if (stage === 'ms') {
    badges.push({
      kind: contact.isQuasiStaticSchematic ? 'schematic' : 'approximation',
      label: contact.isQuasiStaticSchematic
        ? '成结准静态插值示意'
        : `巴丁钉扎 + ${ms?.transportMechanism ?? 'TE'} 输运`,
      detail: '满足 qφ_Bn + qφ_Bp = E_g；按 E_00/k_BT 与势垒共同判别整流/隧穿',
    });
    if (ms && !ms.depletionApproxValid && ms.Vbi > 1e-4) {
      badges.push({
        kind: 'out-of-range',
        label: '⚠ 接近或超过平带，耗尽近似受限',
        detail: 'V_bi - V < 2V_t 时不能继续套用标准肖特基耗尽宽度公式',
      });
    }
  } else if (stage === 'jfet' || stage === 'mesfet') {
    badges.push({
      kind: 'approximation',
      label: stage === 'jfet' ? '渐变沟道 · 对称双栅 (×2)' : '渐变沟道 · 单顶栅 (×1)',
      detail: '明确区分内夹断电势 V_P0、截止栅压 V_GS(off) 与饱和漏压 V_DS,sat',
    });
  } else if (stage === 'mos') {
    badges.push({
      kind: 'analytical',
      label: '一维泊松-玻尔兹曼 RK4 积分',
      detail: '严格满足 E=-dψ/dy、dE/dy=ρ/ε 与界面电位移连续 ε_oxE_ox = ε_sE_s',
    });
    if (mos?.nearIntrinsic) {
      badges.push({
        kind: 'out-of-range',
        label: '⚠ 接近本征，φ_F 趋近 0',
        detail: '当前温度或低掺杂下 p_p0 接近 n_i，传统耗尽阈值判据适用性下降',
      });
    }
  } else if (stage === 'mosfet') {
    badges.push({
      kind: 'approximation',
      label: '全区域 C¹ 渐变沟道积分',
      detail: '无截断 softplus 连续衔接亚阈值/线性/饱和，与第⑪幕共享 V_FB 与 V_T',
    });
  } else if (stage === 'solar') {
    badges.push({
      kind: solar?.isOutOfValidity ? 'out-of-range' : 'analytical',
      label: solar?.isOutOfValidity ? '⚠ 超出理想光伏模型范围' : '理想单二极管光伏解析解',
      detail:
        solar?.validityWarning ??
        '精确对数域闭式求解 V_oc 与牛顿法求解 MPP，不人工截断 FF',
    });
  }

  return {
    stage,
    Vt,
    atomSpacing,
    eq,
    drift,
    dosFermi,
    tempCurve,
    photo: { lampOn: state.lampOn, deltaN_cm3: photoDeltaN, JL_mAcm2: solar ? solar.JL_mAcm2 : photoJL_mAcm2 },
    recomb: {
      ...recombSolver,
      g_cm3s: recombSolver.g_cm3s,
      deltaN_steady: recombSolver.deltaC_steady,
      deltaEf_eV: recombSolver.deltaEf_eV,
      U_direct: recombSolver.U_direct,
      U_srh: recombSolver.U_srh,
      U_auger: recombSolver.U_auger,
    },
    transport,
    pn,
    solar,
    bjt,
    ms,
    fet,
    mos,
    mosfet,
    spatial,
    probe,
    contact,
    badges,
  };
}
