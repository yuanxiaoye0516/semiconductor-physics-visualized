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

export interface AppParams {
  T: number; // Temperature (K), 50..720
  atomSpacing: number; // Interatomic spacing ratio r/r0 (1.0..2.2) for Stage I band splitting
  Nd: number; // Donor concentration (cm^-3), 1e14..1e19
  Na: number; // Acceptor concentration (cm^-3), 1e14..1e19
  dopingType: 'intrinsic' | 'n' | 'p' | 'compensated';
  Eext: number; // External electric field (V/cm), -600..25000
  gradStrength: number; // Concentration gradient strength 0..1
  equilibriumBalance: boolean; // Non-uniform doping balance (Einstein relation check)
  lightFlux: number; // Optical injection 0..1
  tauN_us: number; // Carrier lifetime (us)
  Vbias: number; // Two-terminal bias (PN / MS), -3..1 V
  Vbe: number; // BJT V_BE, 0..0.95 V
  Vce: number; // BJT V_CE, 0..5 V
  Wb_um: number; // BJT base width (um), 0.4..25 um
  phiM: number; // Metal work function (eV), 4.0..5.2 eV
  pinningS: number; // Fermi-level pinning factor S = d(phiBn)/d(phiM) in [0.05, 1.0]
  Vgs: number; // JFET / MESFET / MOSFET V_GS
  Vds: number; // JFET / MESFET / MOSFET V_DS
  Vg: number; // MOS Gate voltage V_G
  tox_nm: number; // SiO2 thickness (nm)
  Qox_1e10: number; // Equivalent fixed oxide charge Q_ox/q in 10^10 cm^-2
  Wp_um: number; // PN neutral P-region width (um) for finite-base coth(Wp/Ln)
  Wn_um: number; // PN neutral N-region width (um) for finite-base coth(Wn/Lp)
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

export interface AppState {
  stage: StageId;
  params: AppParams;
  lampOn: boolean; // Physical illumination toggle: darkroom (#0E0F12) vs illuminated paper (#F5F0E6) + photogeneration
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
  lawTrail: LawTrailEntry[]; // curiosity wormhole return trail in the abstract law layer
  highlightedTarget: string | null;
  showTraceGhost: boolean;
  activeHandlePopover: keyof AppParams | null;
}
