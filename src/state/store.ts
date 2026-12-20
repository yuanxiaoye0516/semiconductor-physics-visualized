import { computeSnapshot, type PhysicsSnapshot } from '../physics/snapshot';
import { getSymbolNode } from '../math/symbolDictionary';
import { getStageConfig } from './stages';
import type { AppParams, AppState, LearningContextSnapshot, StageId } from './types';

export type StoreListener = (state: AppState, snapshot: PhysicsSnapshot) => void;

const INITIAL_PARAMS: AppParams = {
  T: 300,
  atomSpacing: 1.0,
  Nd: 1e16,
  Na: 1e16,
  dopingType: 'n',
  Eext: 0, // Stage IV defaults to pure zero-field diffusion!
  gradStrength: 0.8,
  equilibriumBalance: false,
  transportMode: 'pure-diffusion',
  lightFlux: 0.78,
  tauN_us: 1.0,
  recombMode: 'transient',
  recombMaterial: 'n',
  recombModel: 'constant-tau',
  recombTime_us: 1.2,
  Vbias: 0,
  pnIncludeRG: false,
  Vbe: 0.68,
  Vce: 2.5,
  Wb_um: 0.9,
  phiM: 4.85,
  pinningS: 1.0,
  Vgs: 2.8,
  Vds: 2.2,
  fetA_um: 0.5,
  Vg: 2.2,
  tox_nm: 12,
  Qox_1e10: 5,
  Wp_um: 45,
  Wn_um: 45,
};

/**
 * Shared physical structure parameters preserved when evolving directly from one device into another
 * (e.g., MOS -> MOSFET inherits exact Na, tox_nm, phiM, Qox_1e10, T so V_FB and V_T stay identical!).
 */
function buildInheritedParams(
  curStage: StageId,
  targetStage: StageId,
  curParams: AppParams,
  targetDefaults: Partial<AppParams>
): AppParams {
  const merged: AppParams = { ...curParams, ...targetDefaults };
  if (
    (curStage === 'mos' && targetStage === 'mosfet') ||
    (curStage === 'mosfet' && targetStage === 'mos')
  ) {
    merged.Na = curParams.Na;
    merged.tox_nm = curParams.tox_nm;
    merged.phiM = curParams.phiM;
    merged.Qox_1e10 = curParams.Qox_1e10;
    merged.T = curParams.T;
  } else if (
    (curStage === 'pn' && (targetStage === 'solar' || targetStage === 'bjt')) ||
    (curStage === 'solar' && targetStage === 'pn') ||
    (curStage === 'bjt' && targetStage === 'pn')
  ) {
    merged.Na = curParams.Na;
    merged.Nd = curParams.Nd;
    merged.T = curParams.T;
  } else if (
    (curStage === 'jfet' && targetStage === 'mesfet') ||
    (curStage === 'mesfet' && targetStage === 'jfet')
  ) {
    merged.Nd = curParams.Nd;
    merged.fetA_um = curParams.fetA_um;
    merged.T = curParams.T;
  } else if (curStage === 'ms' && targetStage === 'mesfet') {
    merged.Nd = curParams.Nd;
    merged.phiM = curParams.phiM;
    merged.T = curParams.T;
  }
  return merged;
}

export class AppStore {
  private state: AppState;
  private snapshot: PhysicsSnapshot;
  private listeners = new Set<StoreListener>();
  private autoLampFromStage = false;

  constructor(initialStage: StageId = 'lattice') {
    const cfg = getStageConfig(initialStage);
    this.state = {
      stage: initialStage,
      params: { ...INITIAL_PARAMS, ...cfg.defaults },
      lampOn: false,
      contactProgress: cfg.defaultContactProgress,
      deviceGrowth: 1,
      growthPlaying: false,
      zoomScale: cfg.defaultZoom,
      zCut: 0.0,
      probeU: cfg.defaultProbeU,
      emergenceT: 0.42,
      emergencePlaying: false,
      emergenceSpeed: 1,
      diveStack: [],
      lawTrail: [],
      learningHistory: [],
      targetTrackIndex: null,
      targetStepIndex: null,
      targetExpandedSymbols: null,
      highlightedTarget: null,
      showTraceGhost: true,
      activeHandlePopover: null,
    };
    this.snapshot = computeSnapshot(this.state);
  }

  getState(): AppState {
    return this.state;
  }

  getSnapshot(): PhysicsSnapshot {
    return this.snapshot;
  }

  subscribe(fn: StoreListener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(recompute = true): void {
    if (recompute) {
      this.snapshot = computeSnapshot(this.state);
    }
    for (const fn of this.listeners) {
      fn(this.state, this.snapshot);
    }
  }

  private resolveLampForStage(nextStage: StageId): boolean {
    if (nextStage === 'recombination' || nextStage === 'solar') {
      if (!this.state.lampOn) {
        this.autoLampFromStage = true;
      }
      return true;
    }
    if (this.autoLampFromStage) {
      this.autoLampFromStage = false;
      return false;
    }
    return this.state.lampOn;
  }

  setStage(stage: StageId, contactOverride?: number): void {
    const cfg = getStageConfig(stage);
    const inRing = this.state.zoomScale < 0.32;
    const nextLamp = this.resolveLampForStage(stage);
    // Chapter entry loads a clean, explicit sample without leaking unrelated bias from the prior chapter.
    const cleanParams: AppParams = { ...INITIAL_PARAMS, ...cfg.defaults };
    this.state = {
      ...this.state,
      stage,
      params: cleanParams,
      lampOn: nextLamp,
      contactProgress: inRing ? (contactOverride ?? 1) : (contactOverride ?? cfg.defaultContactProgress),
      deviceGrowth: 1,
      growthPlaying: false,
      zoomScale: inRing ? 0.20 : cfg.defaultZoom,
      probeU: cfg.defaultProbeU,
      emergenceT: inRing ? 1.0 : 0.0,
      emergencePlaying: !inRing,
      emergenceSpeed: 1,
      diveStack: [],
      highlightedTarget: null,
      activeHandlePopover: null,
    };
    this.emit(true);
  }

  /**
   * Transitions with real physical device growth, always starting emergence playback from t = 0:
   * - PN -> BJT: docks right N collector onto P base then squeezes W_B thin
   * - MOS -> MOSFET: implants N+ source/drain pockets then opens V_DS trapezoid
   * - * -> MOS: lowers frosted SiO2 insulator then turns on vertical electric field
   */
  evolveToStage(targetStage: StageId): void {
    const curStage = this.state.stage;
    const hasContinuousGrowth =
      (curStage === 'pn' && targetStage === 'bjt') ||
      (curStage === 'mos' && targetStage === 'mosfet') ||
      (targetStage === 'mos' && curStage !== 'mosfet');

    const cfg = getStageConfig(targetStage);
    const nextLamp = this.resolveLampForStage(targetStage);
    const nextParams = buildInheritedParams(curStage, targetStage, this.state.params, cfg.defaults);
    this.state = {
      ...this.state,
      stage: targetStage,
      params: nextParams,
      lampOn: nextLamp,
      contactProgress: cfg.defaultContactProgress,
      deviceGrowth: hasContinuousGrowth ? 0 : 1,
      growthPlaying: hasContinuousGrowth,
      zoomScale: cfg.defaultZoom,
      probeU: cfg.defaultProbeU,
      emergenceT: 0.0,
      emergencePlaying: true,
      emergenceSpeed: 1,
      diveStack: [],
      highlightedTarget: null,
      activeHandlePopover: null,
    };
    this.emit(true);
  }

  setDeviceGrowth(growth: number): void {
    const clamped = Math.max(0, Math.min(1, growth));
    this.state = {
      ...this.state,
      deviceGrowth: clamped,
    };
    this.emit(true);
  }

  setContactProgress(progress: number): void {
    const clamped = Math.max(0, Math.min(1, progress));
    this.state = {
      ...this.state,
      contactProgress: clamped,
      // Automatically reveal band bending emergence as user brings halves together
      emergenceT: clamped > 0.25 ? Math.max(this.state.emergenceT, 0.45 + 0.45 * clamped) : this.state.emergenceT,
    };
    this.emit(true);
  }

  updateParam<K extends keyof AppParams>(key: K, value: AppParams[K]): void {
    const snapGrowth =
      this.state.deviceGrowth < 1 &&
      (key === 'Wb_um' ||
        key === 'Vce' ||
        key === 'Vbe' ||
        key === 'Vds' ||
        key === 'Vgs' ||
        key === 'Vg' ||
        key === 'tox_nm');
    const nextLamp =
      key === 'lightFlux' ? Number(value) > 0.03 : this.state.lampOn;
    if (key === 'lightFlux') {
      this.autoLampFromStage = true;
    }
    let nextParams: AppParams = { ...this.state.params, [key]: value };
    // Keep transportMode and equilibriumBalance / Eext mutually consistent!
    if (key === 'transportMode') {
      if (value === 'pure-diffusion') {
        nextParams.equilibriumBalance = false;
        nextParams.Eext = 0;
      } else if (value === 'competition') {
        nextParams.equilibriumBalance = false;
        if (nextParams.Eext === 0) nextParams.Eext = 120;
      } else if (value === 'equilibrium') {
        nextParams.equilibriumBalance = true;
      }
    } else if (key === 'equilibriumBalance') {
      nextParams.transportMode = value
        ? 'equilibrium'
        : nextParams.Eext !== 0
          ? 'competition'
          : 'pure-diffusion';
    } else if (key === 'Eext' && this.state.stage === 'transport' && !nextParams.equilibriumBalance) {
      nextParams.transportMode = Number(value) === 0 ? 'pure-diffusion' : 'competition';
    }
    this.state = {
      ...this.state,
      lampOn: nextLamp,
      deviceGrowth: snapGrowth ? 1 : this.state.deviceGrowth,
      growthPlaying: snapGrowth ? false : this.state.growthPlaying,
      params: nextParams,
    };
    this.emit(true);
  }

  toggleLamp(): void {
    const next = !this.state.lampOn;
    this.autoLampFromStage = false;
    const isRecomb = this.state.stage === 'recombination';
    this.state = {
      ...this.state,
      lampOn: next,
      params:
        isRecomb || this.state.stage === 'solar'
          ? {
              ...this.state.params,
              lightFlux: next ? Math.max(0.5, this.state.params.lightFlux || 0.78) : 0,
              // Reset transient clock to t=0 on lamp switch so user watches real growth or decay!
              ...(isRecomb ? { recombTime_us: 0.0 } : {}),
            }
          : this.state.params,
    };
    this.emit(true);
  }

  /**
   * Jumps to a target stage/track/step while saving the COMPLETE learning context
   * (stage, zoom, trackIndex, stepIndex, expandedSymbols, diveStack, params, probeU, emergenceT, lampOn, contactProgress, deviceGrowth).
   */
  jumpWithContext(
    targetStage: StageId,
    label: string,
    contextToSave: Omit<LearningContextSnapshot, 'params' | 'diveStack' | 'stage' | 'zoomScale' | 'probeU' | 'emergenceT' | 'lampOn' | 'contactProgress' | 'deviceGrowth' | 'label'> & {
      label?: string;
    },
    target?: {
      trackIndex?: number | null;
      stepIndex?: number | null;
      zoomScale?: number;
      emergenceT?: number;
    }
  ): void {
    const saved: LearningContextSnapshot = {
      stage: this.state.stage,
      zoomScale: this.state.zoomScale,
      trackIndex: contextToSave.trackIndex,
      stepIndex: contextToSave.stepIndex,
      expandedSymbols: [...contextToSave.expandedSymbols],
      diveStack: this.state.diveStack.map((d) => ({ ...d })),
      params: { ...this.state.params },
      probeU: this.state.probeU,
      emergenceT: this.state.emergenceT,
      lampOn: this.state.lampOn,
      contactProgress: this.state.contactProgress,
      deviceGrowth: this.state.deviceGrowth,
      label: contextToSave.label ?? label,
    };
    const cfg = getStageConfig(targetStage);
    const inRing = (target?.zoomScale ?? this.state.zoomScale) < 0.32;
    this.state = {
      ...this.state,
      stage: targetStage,
      params: { ...this.state.params, ...cfg.defaults },
      contactProgress: targetStage === 'pn' || targetStage === 'ms' ? 1 : cfg.defaultContactProgress,
      deviceGrowth: 1,
      growthPlaying: false,
      zoomScale: target?.zoomScale ?? (inRing ? 0.20 : cfg.defaultZoom),
      probeU: cfg.defaultProbeU,
      emergenceT: target?.emergenceT ?? (inRing ? 1.0 : 0.92),
      emergencePlaying: false,
      diveStack: [],
      lawTrail: [...this.state.lawTrail, { stage: this.state.stage, question: label }],
      learningHistory: [...this.state.learningHistory, saved],
      targetTrackIndex: target?.trackIndex ?? 0,
      targetStepIndex: target?.stepIndex ?? 0,
      targetExpandedSymbols: [],
      highlightedTarget: null,
      activeHandlePopover: null,
    };
    this.emit(true);
  }

  /**
   * Restores the exact previous learning scene (stage, track, step, expanded symbols, params, probe, zoom, lamp, etc.).
   */
  popLearningContext(): LearningContextSnapshot | null {
    if (this.state.learningHistory.length === 0) return null;
    const restored = this.state.learningHistory[this.state.learningHistory.length - 1];
    const nextHistory = this.state.learningHistory.slice(0, -1);
    const nextTrail = this.state.lawTrail.slice(0, Math.max(0, this.state.lawTrail.length - 1));
    this.state = {
      ...this.state,
      stage: restored.stage,
      zoomScale: restored.zoomScale,
      params: { ...restored.params },
      probeU: restored.probeU,
      emergenceT: restored.emergenceT,
      emergencePlaying: false,
      lampOn: restored.lampOn,
      contactProgress: restored.contactProgress,
      deviceGrowth: restored.deviceGrowth,
      growthPlaying: false,
      diveStack: restored.diveStack.map((d) => ({ ...d })),
      lawTrail: nextTrail,
      learningHistory: nextHistory,
      targetTrackIndex: restored.trackIndex,
      targetStepIndex: restored.stepIndex,
      targetExpandedSymbols: [...restored.expandedSymbols],
      highlightedTarget: null,
      activeHandlePopover: null,
    };
    this.emit(true);
    return restored;
  }

  clearPendingJumpTarget(): void {
    if (
      this.state.targetTrackIndex === null &&
      this.state.targetStepIndex === null &&
      this.state.targetExpandedSymbols === null
    ) {
      return;
    }
    this.state = {
      ...this.state,
      targetTrackIndex: null,
      targetStepIndex: null,
      targetExpandedSymbols: null,
    };
  }

  followCuriosityWormhole(targetStage: StageId, question: string): void {
    this.jumpWithContext(
      targetStage,
      question,
      { trackIndex: 0, stepIndex: 0, expandedSymbols: [], label: question },
      { zoomScale: 0.22, emergenceT: 0.92 }
    );
  }

  popCuriosityWormhole(): void {
    if (this.state.learningHistory.length > 0) {
      this.popLearningContext();
      return;
    }
    if (this.state.lawTrail.length === 0) return;
    const nextTrail = this.state.lawTrail.slice(0, -1);
    const dest = this.state.lawTrail[this.state.lawTrail.length - 1].stage;
    const cfg = getStageConfig(dest);
    this.state = {
      ...this.state,
      stage: dest,
      params: { ...this.state.params, ...cfg.defaults },
      contactProgress: dest === 'pn' || dest === 'ms' ? 1 : cfg.defaultContactProgress,
      deviceGrowth: 1,
      growthPlaying: false,
      zoomScale: 0.22,
      probeU: cfg.defaultProbeU,
      emergenceT: 0.92,
      emergencePlaying: false,
      diveStack: [],
      lawTrail: nextTrail,
      highlightedTarget: null,
      activeHandlePopover: null,
    };
    this.emit(true);
  }

  patchState(patch: Partial<AppState>, recompute = false): void {
    let nextZoom = patch.zoomScale;
    if (
      this.state.stage === 'lattice' &&
      patch.emergenceT !== undefined &&
      nextZoom === undefined &&
      this.state.diveStack.length === 0 &&
      this.state.zoomScale >= 0.38
    ) {
      if (this.state.emergenceT < 0.28 && patch.emergenceT >= 0.28 && this.state.zoomScale >= 1.35) {
        nextZoom = 0.55;
      } else if (this.state.emergenceT >= 0.28 && patch.emergenceT < 0.28 && this.state.zoomScale < 1.35) {
        nextZoom = 1.72;
      }
    }
    this.state = {
      ...this.state,
      ...patch,
      ...(nextZoom !== undefined ? { zoomScale: nextZoom } : {}),
    };
    this.emit(recompute);
  }

  /**
   * Free multi-branch in-situ symbol dive helper: updates diveStack chain cleanly without closing sibling brackets.
   */
  setDivePath(symbolIds: string[]): void {
    if (symbolIds.length === 0) {
      this.state = { ...this.state, diveStack: [], highlightedTarget: null };
      this.emit(false);
      return;
    }
    const basePrevZoom = this.state.diveStack[0]?.prevZoom ?? this.state.zoomScale;
    const basePrevProbeU = this.state.diveStack[0]?.prevProbeU ?? this.state.probeU;
    const basePrevEmergenceT = this.state.diveStack[0]?.prevEmergenceT ?? this.state.emergenceT;
    const lastSym = symbolIds[symbolIds.length - 1];
    const node = getSymbolNode(lastSym);
    this.state = {
      ...this.state,
      diveStack: symbolIds.map((symbolId, idx) => ({
        symbolId,
        prevZoom: idx === 0 ? basePrevZoom : this.state.zoomScale,
        prevProbeU: idx === 0 ? basePrevProbeU : this.state.probeU,
        prevEmergenceT: idx === 0 ? basePrevEmergenceT : this.state.emergenceT,
      })),
      highlightedTarget: node.highlightTarget,
      emergenceT: Math.max(this.state.emergenceT, 0.92),
    };
    this.emit(false);
  }

  /**
   * In-situ first-principles symbol unfolding & camera dive.
   * Keeps zoom within the Crystal/Meso band (< 1.35) when initiated from Crystal Layer
   * so the unfolded equation remains visible rather than vanishing into Micro Lattice.
   */
  diveSymbol(symbolId: string): void {
    const node = getSymbolNode(symbolId);
    if (this.state.diveStack.some((d) => d.symbolId === symbolId)) return;
    const checkpoint = {
      symbolId,
      prevZoom: this.state.zoomScale,
      prevProbeU: this.state.probeU,
      prevEmergenceT: this.state.emergenceT,
    };
    const nextZoom =
      this.state.zoomScale < 1.35
        ? Math.min(1.12, Math.max(0.50, node.diveZoom))
        : node.diveZoom;
    this.state = {
      ...this.state,
      diveStack: [...this.state.diveStack, checkpoint],
      zoomScale: nextZoom,
      highlightedTarget: node.highlightTarget,
      emergenceT: Math.max(this.state.emergenceT, 0.72),
    };
    this.emit(false);
  }

  /**
   * Pops back one or more steps in the in-situ dive stack, restoring
   * the exact reasoning zoom and focus prior to diving.
   */
  popDive(toIndex?: number): void {
    const stack = this.state.diveStack;
    if (stack.length === 0) return;
    const cutIdx = toIndex !== undefined ? Math.max(0, toIndex) : stack.length - 1;
    const restored = stack[cutIdx];
    const nextStack = stack.slice(0, cutIdx);
    const topTarget = nextStack.length > 0 ? getSymbolNode(nextStack[nextStack.length - 1].symbolId).highlightTarget : null;
    this.state = {
      ...this.state,
      diveStack: nextStack,
      zoomScale: restored.prevZoom,
      probeU: restored.prevProbeU,
      emergenceT: restored.prevEmergenceT,
      highlightedTarget: topTarget,
    };
    this.emit(false);
  }
}
