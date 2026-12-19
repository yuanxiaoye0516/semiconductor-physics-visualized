import { K_B_EV, thermalVoltage } from './constants';

export interface EquilibriumResult {
  T: number;
  Eg: number;
  Nc: number;
  Nv: number;
  ni: number;
  Nd: number;
  Na: number;
  NdIonized: number;
  NaIonized: number;
  n0: number;
  p0: number;
  efRelEi: number; // E_F - E_i (eV)
  ecRelEf: number; // E_c - E_F (eV)
  efRelEv: number; // E_F - E_v (eV)
  muN: number; // cm^2/(V s)
  muP: number; // cm^2/(V s)
  Dn: number; // cm^2/s
  Dp: number; // cm^2/s
  tauM_n: number; // ps (effective momentum relaxation time scale)
  tauM_p: number; // ps
  regime: 'freeze-out' | 'extrinsic' | 'intrinsic';
}

export interface DosFermiProfile {
  energies: number[]; // relative to E_i (eV)
  ec: number;
  ev: number;
  ef: number;
  ed: number;
  ea: number;
  dosN: number[]; // g_c(E) normalized
  dosP: number[]; // g_v(E) normalized
  fermiE: number[]; // f(E)
  fermiH: number[]; // 1 - f(E)
  occN: number[]; // g_c(E)*f(E)
  occP: number[]; // g_v(E)*(1-f(E))
}

/**
 * Varshni bandgap model for Silicon (eV).
 * At 300 K: Eg ~ 1.121 eV.
 */
export function bandgapSi(T: number): number {
  const Tc = Math.max(50, T);
  return 1.170 - (4.73e-4 * Tc * Tc) / (Tc + 636);
}

/**
 * Conduction and valence band effective density of states (cm^-3).
 */
export function effectiveDOS(T: number): { Nc: number; Nv: number } {
  const ratio = Math.pow(Math.max(50, T) / 300, 1.5);
  return {
    Nc: 2.86e19 * ratio,
    Nv: 3.10e19 * ratio, // Textbook value at 300K gives ni ~ 1.08e10-1.45e10 cm^-3; using 1.04e19 yields ~1.45e10
  };
}

/**
 * Using Liu Enke standard Si effective DOS at 300K:
 * Nc(300K) = 2.8e19 cm^-3, Nv(300K) = 1.04e19 cm^-3 -> ni(300K) ~ 1.45e10 cm^-3 (with Eg=1.12 eV).
 */
export function effectiveDOSTextbook(T: number): { Nc: number; Nv: number } {
  const ratio = Math.pow(Math.max(50, T) / 300, 1.5);
  return {
    Nc: 2.86e19 * ratio,
    Nv: 3.10e19 * ratio,
  };
}

/**
 * Intrinsic carrier concentration ni(T) in Silicon (cm^-3).
 */
export function intrinsicCarrierSi(T: number): number {
  const { Nc, Nv } = effectiveDOSTextbook(T);
  const Eg = bandgapSi(T);
  const kT = K_B_EV * Math.max(50, T);
  return Math.sqrt(Nc * Nv) * Math.exp(-Eg / (2 * kT));
}

/**
 * Intrinsic Fermi level relative to midgap: E_i - E_mid = (3/4) kT ln(m_p* / m_n*) ~ (1/2) kT ln(Nv / Nc)
 */
export function intrinsicLevelOffset(T: number): number {
  const { Nc, Nv } = effectiveDOSTextbook(T);
  return 0.5 * K_B_EV * Math.max(50, T) * Math.log(Nv / Nc);
}

/**
 * Caughey-Thomas mobility model for Silicon (cm^2 / (V s)).
 */
export function mobilitySi(Ntotal: number, T: number): { muN: number; muP: number } {
  const Tr = Math.max(50, T) / 300;
  const N = Math.max(1e12, Ntotal);

  // Electrons
  const muMinN = 88 * Math.pow(Tr, -0.57);
  const mu0N = 1252 * Math.pow(Tr, -2.33);
  const NrefN = 1.26e17 * Math.pow(Tr, 2.4);
  const alphaN = 0.88 * Math.pow(Tr, -0.146);
  const muN = muMinN + mu0N / (1 + Math.pow(N / NrefN, alphaN));

  // Holes
  const muMinP = 54.3 * Math.pow(Tr, -0.57);
  const mu0P = 407 * Math.pow(Tr, -2.23);
  const NrefP = 2.35e17 * Math.pow(Tr, 2.4);
  const alphaP = 0.88 * Math.pow(Tr, -0.146);
  const muP = muMinP + mu0P / (1 + Math.pow(N / NrefP, alphaP));

  return { muN, muP };
}

/**
 * Einstein relation D = (k_B T / q) * mu = V_t * mu.
 */
export function diffusionCoeff(mu: number, T: number): number {
  return thermalVoltage(T) * mu;
}

/**
 * Exact charge-neutrality solver across freeze-out, extrinsic saturation, and intrinsic regimes.
 * Includes incomplete ionization with Ed = Ec - 0.044 eV (P) and Ea = Ev + 0.045 eV (B).
 */
export function solveEquilibriumCarriers(Nd: number, Na: number, T: number): EquilibriumResult {
  const Tc = Math.max(50, Math.min(800, T));
  const Eg = bandgapSi(Tc);
  const { Nc, Nv } = effectiveDOSTextbook(Tc);
  const ni = intrinsicCarrierSi(Tc);
  const kT = K_B_EV * Tc;

  // Energies relative to midgap (0):
  const ec = Eg / 2;
  const ev = -Eg / 2;
  const ei = 0.5 * kT * Math.log(Nv / Nc);
  const ed = ec - 0.044;
  const ea = ev + 0.045;
  const gD = 2; // Donor spin degeneracy
  const gA = 4; // Acceptor degeneracy in Si valence band

  const netCharge = (ef: number): number => {
    const n = Nc * Math.exp(Math.min(40, (ef - ec) / kT));
    const p = Nv * Math.exp(Math.min(40, (ev - ef) / kT));
    const ndPlus = Nd > 0 ? Nd / (1 + gD * Math.exp(Math.min(60, (ef - ed) / kT))) : 0;
    const naMinus = Na > 0 ? Na / (1 + gA * Math.exp(Math.min(60, (ea - ef) / kT))) : 0;
    return p + ndPlus - n - naMinus;
  };

  // Bisection on [ev - 0.1, ec + 0.1]
  let lo = ev - 0.15;
  let hi = ec + 0.15;
  for (let i = 0; i < 90; i++) {
    const mid = 0.5 * (lo + hi);
    if (netCharge(mid) > 0) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const ef = 0.5 * (lo + hi);
  const n0 = Nc * Math.exp(Math.min(40, (ef - ec) / kT));
  const p0 = Nv * Math.exp(Math.min(40, (ev - ef) / kT));
  const NdIonized = Nd > 0 ? Nd / (1 + gD * Math.exp(Math.min(60, (ef - ed) / kT))) : 0;
  const NaIonized = Na > 0 ? Na / (1 + gA * Math.exp(Math.min(60, (ea - ef) / kT))) : 0;

  const { muN, muP } = mobilitySi(Nd + Na, Tc);
  const Dn = diffusionCoeff(muN, Tc);
  const Dp = diffusionCoeff(muP, Tc);

  // Conductivity effective mass m_ce = 0.26 m0, m_ch = 0.386 m0 -> tau_m = mu * m* / q (in ps)
  const m0_over_q = 9.1093837e-31 / 1.602176634e-19; // V*s^2/m^2 = 1e4 V*s^2/cm^2
  const tauM_n = muN * 1e-4 * (0.26 * m0_over_q) * 1e12;
  const tauM_p = muP * 1e-4 * (0.386 * m0_over_q) * 1e12;

  const netImp = Math.abs(Nd - Na);
  let regime: EquilibriumResult['regime'] = 'extrinsic';
  if (netImp > 1e10 && ni > 0.15 * netImp) {
    regime = 'intrinsic';
  } else if (netImp <= 1e10) {
    regime = 'intrinsic';
  } else if ((Nd > Na && NdIonized < 0.7 * Nd) || (Na > Nd && NaIonized < 0.7 * Na)) {
    regime = 'freeze-out';
  }

  return {
    T: Tc,
    Eg,
    Nc,
    Nv,
    ni,
    Nd,
    Na,
    NdIonized,
    NaIonized,
    n0,
    p0,
    efRelEi: ef - ei,
    ecRelEf: ec - ef,
    efRelEv: ef - ev,
    muN,
    muP,
    Dn,
    Dp,
    tauM_n,
    tauM_p,
    regime,
  };
}

/**
 * Generates normalized DOS g(E), Fermi-Dirac f(E), and occupied carrier densities
 * for the visual g(E) x f(E) projection view.
 */
export function computeDosFermiProfile(efRelEi: number, T: number, samples = 140): DosFermiProfile {
  const Eg = bandgapSi(T);
  const kT = K_B_EV * Math.max(50, T);
  const ec = Eg / 2;
  const ev = -Eg / 2;
  const ei = intrinsicLevelOffset(T);
  const ef = ei + efRelEi;
  const eMin = ev - 0.55;
  const eMax = ec + 0.55;

  const energies: number[] = [];
  const dosN: number[] = [];
  const dosP: number[] = [];
  const fermiE: number[] = [];
  const fermiH: number[] = [];
  const occN: number[] = [];
  const occP: number[] = [];

  for (let i = 0; i < samples; i++) {
    const E = eMin + (i / (samples - 1)) * (eMax - eMin);
    energies.push(E);
    const gc = E >= ec ? Math.sqrt(E - ec) : 0;
    const gv = E <= ev ? Math.sqrt(ev - E) * 0.78 : 0;
    const expArg = Math.max(-50, Math.min(50, (E - ef) / kT));
    const f = 1 / (1 + Math.exp(expArg));
    const fh = 1 - f;

    dosN.push(gc);
    dosP.push(gv);
    fermiE.push(f);
    fermiH.push(fh);
    occN.push(gc * f);
    occP.push(gv * fh);
  }

  return {
    energies,
    ec,
    ev,
    ef,
    ed: ec - 0.044,
    ea: ev + 0.045,
    dosN,
    dosP,
    fermiE,
    fermiH,
    occN,
    occP,
  };
}

export interface DriftScatteringResult {
  T: number;
  Nd: number;
  Na: number;
  Efield_Vcm: number;
  muL: number; // lattice/phonon scattering mobility cm^2/(V s)
  muI: number; // ionized impurity scattering mobility cm^2/(V s)
  muMat: number; // combined Matthiessen mobility cm^2/(V s)
  muEffN: number; // high-field effective electron mobility cm^2/(V s)
  phononShare: number; // 0..1 contribution to total scattering rate 1/tau_m
  impurityShare: number; // 0..1 contribution to total scattering rate 1/tau_m
  tauL_ps: number;
  tauI_ps: number;
  tauM_ps: number;
  vsat_cms: number; // saturation velocity (~1e7 cm/s)
  vd_cms: number; // signed electron drift velocitymagnitude |v_d|
  vdOhm_cms: number; // hypothetical linear ohmic drift speed
  satRatio: number; // vd / vsat (0..1)
  sigma_Scm: number; // conductivity S/cm
  rho_OhmCm: number; // resistivity Ohm*cm
  Jdrift_Acm2: number; // drift current density A/cm^2
  vdSweep: { E_kVcm: number; vd_1e6cms: number; vdOhm_1e6cms: number }[];
}

/**
 * Decomposes Silicon mobility into phonon (lattice) and ionized-impurity scattering
 * via Matthiessen's rule, and models high-field drift velocity saturation.
 */
export function solveDriftScattering(
  Nd: number,
  Na: number,
  T: number,
  Efield_Vcm: number,
  nOverride?: number,
  pOverride?: number
): DriftScatteringResult {
  const Tc = Math.max(50, Math.min(800, T));
  const Tr = Tc / 300;
  const eq = solveEquilibriumCarriers(Nd, Na, Tc);

  const muL = 1360 * Math.pow(Tr, -2.25);
  const NI = Math.max(1e12, eq.NdIonized + eq.NaIonized);
  const logArg = 1 + (1.4e19 * Tr * Tr) / NI;
  const muI = (4.2e20 * Math.pow(Tr, 1.5)) / (NI * Math.max(0.5, Math.log(logArg)));

  const muMat = 1 / (1 / muL + 1 / muI);
  const phononShare = muMat / muL;
  const impurityShare = muMat / muI;

  const m0_over_q = 9.1093837e-31 / 1.602176634e-19;
  const convPs = 1e-4 * (0.26 * m0_over_q) * 1e12;
  const tauL_ps = muL * convPs;
  const tauI_ps = muI * convPs;
  const tauM_ps = muMat * convPs;

  const vsat_cms = 1.0e7 * Math.pow(1 / Tr, 0.22);
  const Eabs = Math.abs(Efield_Vcm);
  const vdOhm_cms = muMat * Eabs;
  const vd_cms = vdOhm_cms / (1 + vdOhm_cms / vsat_cms);
  const satRatio = vd_cms / vsat_cms;
  const muEffN = Eabs > 1 ? vd_cms / Eabs : muMat;
  const muEffP = eq.muP / (1 + (eq.muP * Eabs) / (vsat_cms * 0.85));

  const nUse = nOverride ?? eq.n0;
  const pUse = pOverride ?? eq.p0;
  const q = 1.602176634e-19;
  const sigma_Scm = q * (nUse * muEffN + pUse * muEffP);
  const rho_OhmCm = 1 / Math.max(1e-12, sigma_Scm);
  const Jdrift_Acm2 = sigma_Scm * Efield_Vcm;

  const vdSweep: { E_kVcm: number; vd_1e6cms: number; vdOhm_1e6cms: number }[] = [];
  for (let i = 0; i <= 50; i++) {
    const E_kVcm = (i / 50) * 25;
    const E_v = E_kVcm * 1e3;
    const vO = muMat * E_v;
    const vS = vO / (1 + vO / vsat_cms);
    vdSweep.push({
      E_kVcm,
      vd_1e6cms: vS / 1e6,
      vdOhm_1e6cms: Math.min(25, vO / 1e6),
    });
  }

  return {
    T: Tc,
    Nd,
    Na,
    Efield_Vcm,
    muL,
    muI,
    muMat,
    muEffN,
    phononShare,
    impurityShare,
    tauL_ps,
    tauI_ps,
    tauM_ps,
    vsat_cms,
    vd_cms,
    vdOhm_cms,
    satRatio,
    sigma_Scm,
    rho_OhmCm,
    Jdrift_Acm2,
    vdSweep,
  };
}

/**
 * Computes log10(majority) and log10(n_i) across 55 K .. 750 K
 * to illustrate freeze-out -> extrinsic saturation -> intrinsic runaway.
 */
export function computeTempRegimeCurve(
  Nd: number,
  Na: number
): { T: number; log10Maj: number; log10Ni: number }[] {
  const pts: { T: number; log10Maj: number; log10Ni: number }[] = [];
  const isN = Nd >= Na;
  for (let i = 0; i < 48; i++) {
    const T = 55 + (i / 47) * (750 - 55);
    const res = solveEquilibriumCarriers(Nd, Na, T);
    const maj = isN ? res.n0 : res.p0;
    pts.push({
      T,
      log10Maj: Math.log10(Math.max(1e6, maj)),
      log10Ni: Math.log10(Math.max(1e6, res.ni)),
    });
  }
  return pts;
}
