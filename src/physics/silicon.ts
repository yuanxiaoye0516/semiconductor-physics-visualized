import { K_B_EV, Q_E, thermalVoltage } from './constants';

export const SILICON_EQUILIBRIUM_PARAMS = {
  Nc300_cm3: 2.8e19,
  Nv300_cm3: 1.04e19,
  Eg0_eV: 1.17,
  varshniAlpha_eVK: 4.73e-4,
  varshniBeta_K: 636,
  deltaEd_eV: 0.044,
  deltaEa_eV: 0.045,
  gD: 2,
  gA: 4,
  kB_eVK: K_B_EV,
} as const;

export type MaterialType = 'n' | 'p' | 'compensated-neutral' | 'intrinsic';
export type RegimePhase = 'freeze-out' | 'freeze-to-sat' | 'extrinsic' | 'sat-to-intrinsic' | 'intrinsic';

export interface RegimeWeights {
  freeze: number;
  extrinsic: number;
  intrinsic: number;
}

export interface DopingParticleSample {
  scalePerParticle_cm3: number;
  budget: number;
  electrons: number;
  holes: number;
  ndPlus: number;
  ndNeutral: number;
  naMinus: number;
  naNeutral: number;
  minorityInflated: false;
  summaryText: string;
}

export interface TempRegimePoint {
  T: number;
  n0: number;
  p0: number;
  ni: number;
  log10N: number;
  log10P: number;
  log10Ni: number;
  log10Maj: number;
  ionRatioD: number;
  ionRatioA: number;
  ionRatioEff: number;
}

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
  NdNeutral: number;
  NaNeutral: number;
  ionRatioD: number;
  ionRatioA: number;
  ionRatioEff: number;
  intrinsicRatio: number;
  n0: number;
  p0: number;
  n0FullIon: number;
  p0FullIon: number;
  chargeResidual_cm3: number;
  ec_eV: number;
  ev_eV: number;
  ei_eV: number;
  ef_eV: number;
  ed_eV: number;
  ea_eV: number;
  efRelEi: number; // E_F - E_i (eV)
  ecRelEf: number; // E_c - E_F (eV)
  efRelEv: number; // E_F - E_v (eV)
  degeneracyMargin_kT: number; // min(E_c - E_F, E_F - E_v) / (k_B T)
  isDegenerate: boolean; // true when E_F is within 3 k_B T of either band edge (Boltzmann approx invalid)
  muN: number; // unified low-field electron mobility cm^2/(V s)
  muP: number; // unified low-field hole mobility cm^2/(V s)
  Dn: number; // cm^2/s
  Dp: number; // cm^2/s
  tauM_n: number; // ps (effective momentum relaxation time scale)
  tauM_p: number; // ps
  materialType: MaterialType;
  regime: 'freeze-out' | 'extrinsic' | 'intrinsic';
  regimePhase: RegimePhase;
  regimeWeights: RegimeWeights;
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
 * Varshni bandgap model for Silicon (eV):
 * Eg(T) = 1.17 - 4.73e-4 * T^2 / (T + 636).
 */
export function bandgapSi(T: number): number {
  const Tc = Math.max(50, T);
  const { Eg0_eV, varshniAlpha_eVK, varshniBeta_K } = SILICON_EQUILIBRIUM_PARAMS;
  return Eg0_eV - (varshniAlpha_eVK * Tc * Tc) / (Tc + varshniBeta_K);
}

/**
 * Conduction and valence band effective density of states (cm^-3):
 * Nc(T) = 2.8e19 * (T / 300)^1.5, Nv(T) = 1.04e19 * (T / 300)^1.5.
 */
export function effectiveDOS(T: number): { Nc: number; Nv: number } {
  const ratio = Math.pow(Math.max(50, T) / 300, 1.5);
  return {
    Nc: SILICON_EQUILIBRIUM_PARAMS.Nc300_cm3 * ratio,
    Nv: SILICON_EQUILIBRIUM_PARAMS.Nv300_cm3 * ratio,
  };
}

/**
 * Textbook Silicon effective DOS at T (cm^-3), unified with effectiveDOS().
 */
export function effectiveDOSTextbook(T: number): { Nc: number; Nv: number } {
  return effectiveDOS(T);
}

/**
 * Cancellation-free complete-ionization equilibrium solver.
 * Always computes the majority carrier first, then derives the minority via mass-action law.
 */
export function solveCompleteIonization(
  Nd: number,
  Na: number,
  T: number
): { deltaN: number; ni: number; n0: number; p0: number } {
  const Tc = Math.max(50, Math.min(800, T));
  const ni = intrinsicCarrierSi(Tc);
  const deltaN = Nd - Na;
  const rad = Math.hypot(deltaN, 2 * ni);
  if (deltaN >= 0) {
    const n0 = 0.5 * (deltaN + rad);
    const p0 = n0 > 0 ? (ni * ni) / n0 : 0;
    return { deltaN, ni, n0, p0 };
  }
  const p0 = 0.5 * (-deltaN + rad);
  const n0 = p0 > 0 ? (ni * ni) / p0 : 0;
  return { deltaN, ni, n0, p0 };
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
 * Unified Matthiessen low-field Silicon mobility model (phonon + ionized impurity scattering).
 * Shared identically by Stage ② equilibrium, Stage ③ drift, Stage ④ diffusion/Einstein,
 * Stage ⑤ recombination, and downstream device bulk parameters.
 *
 * At 300 K, Nd = 1e16, Na = 0: mu0N = 1102.28 cm^2/(V·s), tauM_n = 0.16295 ps, phononShare = 0.8105.
 * Note on temperature exponents: idealized acoustic-phonon scattering gives T^-3/2;
 * Silicon experiments include intervalley/optical phonon scattering (~T^-2.25 electrons, ~T^-2.20 holes).
 */
export function computeLowFieldMobilitySi(
  NI_ionized: number,
  T: number
): {
  muLn: number;
  muIn: number;
  mu0N: number;
  muLp: number;
  muIp: number;
  mu0P: number;
  phononShareN: number;
  impurityShareN: number;
} {
  const Tr = Math.max(50, Math.min(800, T)) / 300;
  const NI = Math.max(1e12, NI_ionized);
  const logArg = 1 + (1.4e19 * Tr * Tr) / NI;
  const logTerm = Math.max(0.5, Math.log(logArg));

  const muLn = 1360 * Math.pow(Tr, -2.25);
  const muIn = (4.2e20 * Math.pow(Tr, 1.5)) / (NI * logTerm);
  const mu0N = 1 / (1 / muLn + 1 / muIn);

  const muLp = 480 * Math.pow(Tr, -2.20);
  const muIp = (1.6e20 * Math.pow(Tr, 1.5)) / (NI * logTerm);
  const mu0P = 1 / (1 / muLp + 1 / muIp);

  return {
    muLn,
    muIn,
    mu0N,
    muLp,
    muIp,
    mu0P,
    phononShareN: mu0N / muLn,
    impurityShareN: mu0N / muIn,
  };
}

/**
 * Legacy helper aliased to the unified Matthiessen low-field mobility model so
 * no two modules can ever disagree on Silicon low-field mobility.
 */
export function mobilitySi(Ntotal: number, T: number): { muN: number; muP: number } {
  const m = computeLowFieldMobilitySi(Ntotal, T);
  return { muN: m.mu0N, muP: m.mu0P };
}

/**
 * Einstein relation D = (k_B T / q) * mu = V_t * mu.
 */
export function diffusionCoeff(mu: number, T: number): number {
  return thermalVoltage(T) * mu;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function safeExp(x: number): number {
  return Math.exp(Math.max(-650, Math.min(650, x)));
}

/**
 * Exact charge-neutrality solver across freeze-out, extrinsic saturation, and intrinsic regimes.
 * Includes incomplete ionization with Ed = Ec - 0.044 eV (P, gD=2) and Ea = Ev + 0.045 eV (B, gA=4).
 */
export function solveEquilibriumCarriers(Nd: number, Na: number, T: number): EquilibriumResult {
  const Tc = Math.max(50, Math.min(800, T));
  const Eg = bandgapSi(Tc);
  const { Nc, Nv } = effectiveDOS(Tc);
  const ni = intrinsicCarrierSi(Tc);
  const kT = K_B_EV * Tc;

  // Energies relative to midgap (0 eV):
  const ec = Eg / 2;
  const ev = -Eg / 2;
  const ei = 0.5 * kT * Math.log(Nv / Nc);
  const ed = ec - SILICON_EQUILIBRIUM_PARAMS.deltaEd_eV;
  const ea = ev + SILICON_EQUILIBRIUM_PARAMS.deltaEa_eV;
  const { gD, gA } = SILICON_EQUILIBRIUM_PARAMS;

  const netCharge = (ef: number): number => {
    const n = Nc * safeExp((ef - ec) / kT);
    const p = Nv * safeExp((ev - ef) / kT);
    const ndPlus = Nd > 0 ? Nd / (1 + gD * safeExp((ef - ed) / kT)) : 0;
    const naMinus = Na > 0 ? Na / (1 + gA * safeExp((ea - ef) / kT)) : 0;
    return p + ndPlus - n - naMinus;
  };

  // Bisection on [ev - 0.5, ec + 0.5] (100 iterations => < 1e-30 eV bracket width)
  let lo = ev - 0.5;
  let hi = ec + 0.5;
  for (let i = 0; i < 100; i++) {
    const mid = 0.5 * (lo + hi);
    if (netCharge(mid) > 0) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const ef = 0.5 * (lo + hi);

  // Majority-first evaluation + mass-action minority to avoid cancellation error
  let n0: number;
  let p0: number;
  if (ef >= ei) {
    n0 = Nc * safeExp((ef - ec) / kT);
    p0 = n0 > 0 ? (ni * ni) / n0 : Nv * safeExp((ev - ef) / kT);
  } else {
    p0 = Nv * safeExp((ev - ef) / kT);
    n0 = p0 > 0 ? (ni * ni) / p0 : Nc * safeExp((ef - ec) / kT);
  }

  const NdIonized = Nd > 0 ? Nd / (1 + gD * safeExp((ef - ed) / kT)) : 0;
  const NaIonized = Na > 0 ? Na / (1 + gA * safeExp((ea - ef) / kT)) : 0;
  const NdNeutral = Math.max(0, Nd - NdIonized);
  const NaNeutral = Math.max(0, Na - NaIonized);
  const ionRatioD = Nd > 0 ? NdIonized / Nd : 0;
  const ionRatioA = Na > 0 ? NaIonized / Na : 0;
  const chargeResidual_cm3 = p0 + NdIonized - n0 - NaIonized;

  const fullIon = solveCompleteIonization(Nd, Na, Tc);

  const lowMob = computeLowFieldMobilitySi(NdIonized + NaIonized, Tc);
  const muN = lowMob.mu0N;
  const muP = lowMob.mu0P;
  const Dn = diffusionCoeff(muN, Tc);
  const Dp = diffusionCoeff(muP, Tc);

  const ecRelEf = ec - ef;
  const efRelEv = ef - ev;
  const degeneracyMargin_kT = Math.min(ecRelEf, efRelEv) / kT;
  const isDegenerate = degeneracyMargin_kT < 3.0;

  // Conductivity effective mass m_ce = 0.26 m0, m_ch = 0.386 m0 -> tau_m = mu * m* / q (in ps)
  const m0_over_q = 9.1093837e-31 / 1.602176634e-19; // V*s^2/m^2 = 1e4 V*s^2/cm^2
  const tauM_n = muN * 1e-4 * (0.26 * m0_over_q) * 1e12;
  const tauM_p = muP * 1e-4 * (0.386 * m0_over_q) * 1e12;

  const totalImp = Nd + Na;
  const deltaN = Nd - Na;
  const netImp = Math.abs(deltaN);

  let materialType: MaterialType;
  if (totalImp === 0) {
    materialType = 'intrinsic';
  } else if (netImp <= 1e-4 * totalImp) {
    materialType = 'compensated-neutral';
  } else if (deltaN > 0) {
    materialType = 'n';
  } else {
    materialType = 'p';
  }

  const ionRatioEff =
    materialType === 'n'
      ? clamp01((NdIonized - NaIonized) / deltaN)
      : materialType === 'p'
        ? clamp01((NaIonized - NdIonized) / -deltaN)
        : Nd > 0
          ? ionRatioD
          : 1;

  const intrinsicRatio = netImp > 1e10 ? ni / netImp : Infinity;
  const sInt = netImp > 1e10 ? (intrinsicRatio * intrinsicRatio) / (0.25 + intrinsicRatio * intrinsicRatio) : 1;
  const regimeWeights: RegimeWeights = {
    intrinsic: sInt,
    extrinsic: (1 - sInt) * ionRatioEff,
    freeze: (1 - sInt) * (1 - ionRatioEff),
  };

  let regime: EquilibriumResult['regime'];
  let regimePhase: RegimePhase;
  if (netImp <= 1e10 || intrinsicRatio >= 1.0) {
    regime = 'intrinsic';
    regimePhase = 'intrinsic';
  } else if (intrinsicRatio >= 0.15) {
    regime = intrinsicRatio >= 0.5 ? 'intrinsic' : 'extrinsic';
    regimePhase = 'sat-to-intrinsic';
  } else if (ionRatioEff < 0.70) {
    regime = 'freeze-out';
    regimePhase = 'freeze-out';
  } else if (ionRatioEff < 0.90) {
    regime = 'extrinsic';
    regimePhase = 'freeze-to-sat';
  } else {
    regime = 'extrinsic';
    regimePhase = 'extrinsic';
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
    NdNeutral,
    NaNeutral,
    ionRatioD,
    ionRatioA,
    ionRatioEff,
    intrinsicRatio,
    n0,
    p0,
    n0FullIon: fullIon.n0,
    p0FullIon: fullIon.p0,
    chargeResidual_cm3,
    ec_eV: ec,
    ev_eV: ev,
    ei_eV: ei,
    ef_eV: ef,
    ed_eV: ed,
    ea_eV: ea,
    efRelEi: ef - ei,
    ecRelEf,
    efRelEv,
    degeneracyMargin_kT,
    isDegenerate,
    muN,
    muP,
    Dn,
    Dp,
    tauM_n,
    tauM_p,
    materialType,
    regime,
    regimePhase,
    regimeWeights,
  };
}

/**
 * Generates consistent UI wording for Module ② strictly from real-time EquilibriumResult.
 * Never labels arbitrary elevated temperatures as "室温" or makes absolute "芯片稳定工作区" claims.
 */
export function describeDopingRegime(eq: EquilibriumResult): {
  typeBadgeZh: string;
  regimeTitleZh: string;
  satFormulaLatex: string;
  fullBadgeText: string;
  bottomNarrative: string;
} {
  const isN = eq.materialType === 'n';
  const isP = eq.materialType === 'p';
  const typeBadgeZh = isN
    ? 'N 型'
    : isP
      ? 'P 型'
      : eq.materialType === 'compensated-neutral'
        ? '完全补偿'
        : '本征硅';

  const satFormulaLatex = isN
    ? 'n_0 \\approx N_D - N_A'
    : isP
      ? 'p_0 \\approx N_A - N_D'
      : 'n_0 \\approx p_0 \\approx n_i';
  const satFormulaPlain = isN
    ? 'n₀ ≈ N_D - N_A'
    : isP
      ? 'p₀ ≈ N_A - N_D'
      : 'n₀ ≈ p₀ ≈ n_i';

  const ionPct = isN
    ? (eq.ionRatioD * 100).toFixed(1)
    : isP
      ? (eq.ionRatioA * 100).toFixed(1)
      : (eq.ionRatioEff * 100).toFixed(1);
  const netRatioPct = (eq.ionRatioEff * 100).toFixed(1);

  const degNote = eq.isDegenerate
    ? ' · ⚠ 简并区：玻尔兹曼近似失效（需费米-狄拉克积分 F₁/₂）'
    : '';

  if (eq.regimePhase === 'intrinsic') {
    const compNote =
      eq.materialType === 'compensated-neutral'
        ? `（N_D ≈ N_A 抵消，n₀ ≈ p₀ ≈ n_i = ${eq.ni.toExponential(2)} cm⁻³）`
        : `（n_i = ${eq.ni.toExponential(2)} cm⁻³ 主导）`;
    return {
      typeBadgeZh,
      regimeTitleZh: '本征激发主导区',
      satFormulaLatex: 'n_0 \\approx p_0 \\approx n_i',
      fullBadgeText: `当前 ${eq.T.toFixed(0)} K · ${typeBadgeZh} · 本征主导区 ${compNote}${degNote}`,
      bottomNarrative: `当前 $${eq.T.toFixed(0)}\\text{ K}$ 下本征激发主导：$${'n_0 \\approx p_0 \\approx n_i = ' + eq.ni.toExponential(2)}\\text{ cm}^{-3}$${eq.isDegenerate ? '（⚠ 已进入简并边界）' : ''}`,
    };
  }
  if (eq.regimePhase === 'sat-to-intrinsic') {
    return {
      typeBadgeZh,
      regimeTitleZh: '饱和→本征过渡区',
      satFormulaLatex,
      fullBadgeText: `当前 ${eq.T.toFixed(0)} K · ${typeBadgeZh} · 饱和→本征过渡区（n_i/|N_D-N_A|=${(eq.intrinsicRatio * 100).toFixed(0)}%）${degNote}`,
      bottomNarrative: `当前 $${eq.T.toFixed(0)}\\text{ K}$ 处于饱和→本征过渡区（$n_i/|\\Delta N|=${(eq.intrinsicRatio * 100).toFixed(0)}\\%$），热激发正抬升少子浓度`,
    };
  }
  if (eq.regimePhase === 'freeze-out') {
    return {
      typeBadgeZh,
      regimeTitleZh: '弱电离（冻结）区',
      satFormulaLatex,
      fullBadgeText: `当前 ${eq.T.toFixed(0)} K · ${typeBadgeZh} · 弱电离（冻结）区（有效电离率 ${netRatioPct}%）${degNote}`,
      bottomNarrative: `当前 $${eq.T.toFixed(0)}\\text{ K}$ 处于弱电离（冻结）区（${isP ? `受主电离率 $${ionPct}\\%$` : `施主电离率 $${ionPct}\\%$` }），多数载流子低于净掺杂 $|N_D-N_A|$`,
    };
  }
  if (eq.regimePhase === 'freeze-to-sat') {
    return {
      typeBadgeZh,
      regimeTitleZh: '弱电离→饱和过渡区',
      satFormulaLatex,
      fullBadgeText: `当前 ${eq.T.toFixed(0)} K · ${typeBadgeZh} · 弱电离→饱和过渡区（有效电离率 ${netRatioPct}%）${degNote}`,
      bottomNarrative: `当前 $${eq.T.toFixed(0)}\\text{ K}$ 处于弱电离→饱和过渡区（${isP ? `受主电离率 $${ionPct}\\%$` : `施主电离率 $${ionPct}\\%$` }），正趋向 $${satFormulaLatex}$`,
    };
  }
  return {
    typeBadgeZh,
    regimeTitleZh: '杂质电离饱和区',
    satFormulaLatex,
    fullBadgeText: `当前 ${eq.T.toFixed(0)} K · ${typeBadgeZh} · 杂质电离饱和区（${satFormulaPlain} · 电离率 ${ionPct}%）${degNote}`,
    bottomNarrative: `当前 $${eq.T.toFixed(0)}\\text{ K}$ 为 ${typeBadgeZh} 杂质电离饱和区（${isP ? `受主电离率 $${ionPct}\\%$` : `施主电离率 $${ionPct}\\%$` }）：$${satFormulaLatex}$${eq.isDegenerate ? '（⚠ 重掺杂接近简并边界）' : ''}`,
  };
}

/**
 * Unified 1:1 statistical concentration sampling for Module ②'s 5 species.
 * Never secretly inflates minority carriers.
 */
export function computeDopingParticleSample(
  eq: EquilibriumResult,
  nLive?: number,
  pLive?: number
): DopingParticleSample {
  const n = nLive ?? eq.n0;
  const p = pLive ?? eq.p0;
  const cRef = Math.max(n, p, eq.Nd, eq.Na, 1e8);
  const budget = cRef < 1e12 ? 16 : cRef < 1e15 ? 36 : cRef < 1e17 ? 56 : 76;
  const scalePerParticle_cm3 = cRef / budget;

  const sampleCount = (conc: number) => Math.min(96, Math.max(0, Math.round(conc / scalePerParticle_cm3)));
  const electrons = sampleCount(n);
  const holes = sampleCount(p);
  const ndPlus = sampleCount(eq.NdIonized);
  const ndNeutral = sampleCount(eq.NdNeutral);
  const naMinus = sampleCount(eq.NaIonized);
  const naNeutral = sampleCount(eq.NaNeutral);

  const minNote =
    electrons === 0 && n > 0
      ? ` · 少子电子 ${n.toExponential(1)} cm⁻³ 不足 1 颗未放大`
      : holes === 0 && p > 0
        ? ` · 少子空穴 ${p.toExponential(1)} cm⁻³ 不足 1 颗未放大`
        : '';

  return {
    scalePerParticle_cm3,
    budget,
    electrons,
    holes,
    ndPlus,
    ndNeutral,
    naMinus,
    naNeutral,
    minorityInflated: false,
    summaryText: `同比例体元采样：1 颗 ≈ ${scalePerParticle_cm3.toExponential(1)} cm⁻³${minNote}`,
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

export const DRIFT_BAR_LENGTH_UM = 4.0;
export const DRIFT_BAR_LENGTH_CM = DRIFT_BAR_LENGTH_UM * 1e-4; // 4.0e-4 cm (x in [-2 um, +2 um])
export const DRIFT_DISPLAY_VELOCITY_SCALE = 1.4e-7; // world-u/s per (cm/s); linear, zero field cutoff

export function mapPhysicalDriftToDisplayU(v_cms: number): number {
  return v_cms * DRIFT_DISPLAY_VELOCITY_SCALE;
}

export interface DriftScatteringResult {
  T: number;
  Nd: number;
  Na: number;
  Efield_Vcm: number;
  barLength_cm: number;
  n_cm3: number;
  p_cm3: number;
  muL: number; // lattice/phonon scattering mobility cm^2/(V s)
  muI: number; // ionized impurity scattering mobility cm^2/(V s)
  muMat: number; // combined Matthiessen low-field mobility cm^2/(V s)
  mu0N: number; // low-field electron mobility μ_n0 (= muMat, paired with tauM_ps)
  mu0P: number; // low-field hole mobility μ_p0 (= eq.muP)
  muEffN: number; // field-dependent effective electron mobility μ_eff,n(E) cm^2/(V s)
  muEffP: number; // field-dependent effective hole mobility μ_eff,p(E) cm^2/(V s)
  phononShare: number; // 0..1 contribution to total scattering rate 1/tau_m
  impurityShare: number; // 0..1 contribution to total scattering rate 1/tau_m
  tauL_ps: number;
  tauI_ps: number;
  tauM_ps: number;
  vsat_cms: number; // saturation velocity (~1e7 cm/s)
  vn_cms: number; // signed electron drift velocity (-muEffN * E) cm/s
  vp_cms: number; // signed hole drift velocity (+muEffP * E) cm/s
  vd_cms: number; // electron drift speed magnitude |v_n| cm/s
  vdOhm_cms: number; // hypothetical linear ohmic drift speed
  satRatio: number; // |vn| / vsat (0..1)
  sigma0_Scm: number; // low-field conductivity S/cm
  sigma_Scm: number; // effective field-dependent conductivity S/cm
  rho_OhmCm: number; // effective resistivity Ohm*cm
  JnDrift_Acm2: number; // electron drift current density q n muEffN E (A/cm^2)
  JpDrift_Acm2: number; // hole drift current density q p muEffP E (A/cm^2)
  Jtotal_Acm2: number; // total drift current density JnDrift + JpDrift (A/cm^2)
  Jdrift_Acm2: number; // alias of Jtotal_Acm2 for compatibility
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

  const lowMob = computeLowFieldMobilitySi(eq.NdIonized + eq.NaIonized, Tc);
  const muL = lowMob.muLn;
  const muI = lowMob.muIn;
  const muMat = lowMob.mu0N;
  const phononShare = lowMob.phononShareN;
  const impurityShare = lowMob.impurityShareN;

  const m0_over_q = 9.1093837e-31 / 1.602176634e-19;
  const convPs = 1e-4 * (0.26 * m0_over_q) * 1e12;
  const tauL_ps = muL * convPs;
  const tauI_ps = muI * convPs;
  const tauM_ps = muMat * convPs;

  const vsat_cms = 1.0e7 * Math.pow(1 / Tr, 0.22);
  const Eabs = Math.abs(Efield_Vcm);
  const mu0N = muMat;
  const mu0P = lowMob.mu0P;
  const muEffN = mu0N / (1 + (mu0N * Eabs) / vsat_cms);
  const muEffP = mu0P / (1 + (mu0P * Eabs) / (vsat_cms * 0.85));
  const vdOhm_cms = mu0N * Eabs;
  const vn_cms = Efield_Vcm === 0 ? 0 : -muEffN * Efield_Vcm;
  const vp_cms = Efield_Vcm === 0 ? 0 : muEffP * Efield_Vcm;
  const vd_cms = Math.abs(vn_cms);
  const satRatio = vd_cms / vsat_cms;

  const nUse = nOverride ?? eq.n0;
  const pUse = pOverride ?? eq.p0;
  const sigma0_Scm = Q_E * (nUse * mu0N + pUse * mu0P);
  const JnDrift_Acm2 = Q_E * nUse * muEffN * Efield_Vcm;
  const JpDrift_Acm2 = Q_E * pUse * muEffP * Efield_Vcm;
  const Jtotal_Acm2 = JnDrift_Acm2 + JpDrift_Acm2;
  const sigma_Scm = Q_E * (nUse * muEffN + pUse * muEffP);
  const rho_OhmCm = 1 / Math.max(1e-12, sigma_Scm);
  const Jdrift_Acm2 = Jtotal_Acm2;

  const vdSweep: { E_kVcm: number; vd_1e6cms: number; vdOhm_1e6cms: number }[] = [];
  for (let i = 0; i <= 50; i++) {
    const E_kVcm = (i / 50) * 25;
    const E_v = E_kVcm * 1e3;
    const vO = mu0N * E_v;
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
    barLength_cm: DRIFT_BAR_LENGTH_CM,
    n_cm3: nUse,
    p_cm3: pUse,
    muL,
    muI,
    muMat,
    mu0N,
    mu0P,
    muEffN,
    muEffP,
    phononShare,
    impurityShare,
    tauL_ps,
    tauI_ps,
    tauM_ps,
    vsat_cms,
    vn_cms,
    vp_cms,
    vd_cms,
    vdOhm_cms,
    satRatio,
    sigma0_Scm,
    sigma_Scm,
    rho_OhmCm,
    JnDrift_Acm2,
    JpDrift_Acm2,
    Jtotal_Acm2,
    Jdrift_Acm2,
    vdSweep,
  };
}

/**
 * Computes equilibrium n0(T), p0(T), ni(T), and ionization fractions across 50 K .. 720 K
 * to illustrate freeze-out -> extrinsic saturation -> intrinsic transition.
 */
export function computeTempRegimeCurve(Nd: number, Na: number): TempRegimePoint[] {
  const pts: TempRegimePoint[] = [];
  const samples = 72;
  const isN = Nd >= Na;
  for (let i = 0; i < samples; i++) {
    const T = 50 + (i / (samples - 1)) * (720 - 50);
    const res = solveEquilibriumCarriers(Nd, Na, T);
    const maj = isN ? res.n0 : res.p0;
    pts.push({
      T,
      n0: res.n0,
      p0: res.p0,
      ni: res.ni,
      log10N: Math.log10(Math.max(1e-2, res.n0)),
      log10P: Math.log10(Math.max(1e-2, res.p0)),
      log10Ni: Math.log10(Math.max(1e-2, res.ni)),
      log10Maj: Math.log10(Math.max(1e-2, maj)),
      ionRatioD: res.ionRatioD,
      ionRatioA: res.ionRatioA,
      ionRatioEff: res.ionRatioEff,
    });
  }
  return pts;
}
