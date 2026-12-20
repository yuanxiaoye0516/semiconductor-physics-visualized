export type StageId =
  | 'lattice'
  | 'doping'
  | 'drift'
  | 'transport'
  | 'recombination'
  | 'pn'
  | 'bjt'
  | 'ms'
  | 'jfet'
  | 'mesfet'
  | 'mos'
  | 'mosfet'
  | 'solar';

export type ModelBadgeKind =
  | 'analytical'
  | 'approximation'
  | 'log-scaled'
  | 'schematic'
  | 'out-of-range';

export interface ModelBadge {
  kind: ModelBadgeKind;
  label: string;
  detail: string;
}

export type TransportMode = 'pure-diffusion' | 'competition' | 'equilibrium';
export type RecombMode = 'transient' | 'spatial';
export type RecombMaterial = 'n' | 'p';
export type RecombModel = 'constant-tau' | 'coupled-mechanisms';

export interface AppParams {
  T: number; // Temperature (K), 50..720
  atomSpacing: number; // Interatomic spacing ratio r/r0 (1.0..2.2) for Stage I conceptual band splitting
  Nd: number; // Donor concentration (cm^-3), 1e14..1e19
  Na: number; // Acceptor concentration (cm^-3), 1e14..1e19
  dopingType: 'intrinsic' | 'n' | 'p' | 'compensated';
  Eext: number; // External electric field (V/cm), -600..25000
  gradStrength: number; // Concentration gradient strength 0..1
  equilibriumBalance: boolean; // Non-uniform doping balance (Einstein relation check)
  transportMode: TransportMode; // Stage IV explicit experiment mode: A pure-diff | B competition | C equilibrium
  lightFlux: number; // Optical injection 0..1
  tauN_us: number; // Carrier recombination lifetime (us) — distinct from momentum relaxation tau_m (ps)
  recombMode: RecombMode; // Stage V Mode A (transient time response) | Mode B (spatial diffusion decay)
  recombMaterial: RecombMaterial; // Stage V minority carrier side: 'n' (holes) | 'p' (electrons)
  recombModel: RecombModel; // Stage V constant effective tau vs self-consistent U_d + U_SRH + U_A
  recombTime_us: number; // Stage V elapsed time cursor (us) in transient mode
  Vbias: number; // Two-terminal bias (PN / MS / Solar), -3..1 V
  pnIncludeRG: boolean; // Stage VI toggle: ideal Shockley vs Shockley + depletion RG
  Vbe: number; // BJT V_BE, 0..0.95 V
  Vce: number; // BJT V_CE, 0..5 V
  Wb_um: number; // BJT geometric base width W_B0 (um), 0.4..25 um
  phiM: number; // Metal work function (eV), 4.0..5.2 eV
  pinningS: number; // Fermi-level pinning factor S = d(phiBn)/d(phiM) in [0.05, 1.0]
  Vgs: number; // JFET / MESFET / MOSFET V_GS
  Vds: number; // JFET / MESFET / MOSFET V_DS
  fetA_um: number; // JFET half-channel thickness a / MESFET channel thickness a (um), 0.15..1.0
  Vg: number; // MOS Gate voltage V_G
  tox_nm: number; // SiO2 thickness (nm)
  Qox_1e10: number; // Equivalent fixed oxide charge Q_ox/q in 10^10 cm^-2
  Wp_um: number; // PN neutral P-region width (um) for finite-base sinh/coth
  Wn_um: number; // PN neutral N-region width (um) for finite-base sinh/coth
}

export interface DiveCheckpoint {
  symbolId: string;
  prevZoom: number;
  prevProbeU: number;
  prevEmergenceT: number;
}

export interface LawTrailEntry {
  stage: StageId;
  question: string;
}

export interface LearningContextSnapshot {
  stage: StageId;
  zoomScale: number;
  trackIndex: number;
  stepIndex: number;
  expandedSymbols: string[];
  diveStack: DiveCheckpoint[];
  params: AppParams;
  probeU: number;
  emergenceT: number;
  lampOn: boolean;
  contactProgress: number;
  deviceGrowth: number;
  label: string;
}

export interface AppState {
  stage: StageId;
  params: AppParams;
  lampOn: boolean; // Physical illumination toggle: darkroom (#121316) vs illuminated paper (#EDE8DF) + photogeneration
  contactProgress: number; // 0 (separated halves) .. 1 (equilibrium contact)
  deviceGrowth: number; // 0..1 continuous physical growth between devices (PN->BJT, MOS->MOSFET, *->MOS)
  growthPlaying: boolean;
  zoomScale: number; // 0..2 (0-0.38 law continuum, 0.38-1.35 macro/meso, 1.35-2.0 atomic lattice)
  zCut: number; // 0..1 3D cross-section cut depth
  probeU: number; // -1..1 coaxial spatial probe cursor
  emergenceT: number; // 0..1 continuous phenomenon -> geometry -> symbol timeline
  emergencePlaying: boolean;
  emergenceSpeed: number; // -1, 0.5, 1, 1.5
  diveStack: DiveCheckpoint[]; // in-situ first-principles unfolding stack
  lawTrail: LawTrailEntry[]; // legacy breadcrumb trail for compatibility
  learningHistory: LearningContextSnapshot[]; // complete reversible learning-scene history stack
  targetTrackIndex: number | null; // one-shot direct track landing (from bridges or history return)
  targetStepIndex: number | null; // one-shot direct step landing
  targetExpandedSymbols: string[] | null; // one-shot restored expanded symbols
  highlightedTarget: string | null;
  showTraceGhost: boolean;
  activeHandlePopover: keyof AppParams | null;
  reducedMotion?: boolean;
  subtitlesAlwaysOn?: boolean;
}
