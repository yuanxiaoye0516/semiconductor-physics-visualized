import {Interlude} from './director/Interlude';
import 'katex/dist/katex.min.css';
import './styles/main.css';

import katex from 'katex';
import { getSymbolNode } from './math/symbolDictionary';
import { getRoleColors } from './theme/palette';
import { renderRichText } from './utils/richText';
import { DiegeticHandles } from './overlay/DiegeticHandles';
import { FloatingTraceGhost } from './overlay/FloatingTraceGhost';
import { LawContinuumLayer } from './overlay/LawContinuumLayer';
import { SpatialSymbolDirector } from './overlay/SpatialSymbolDirector';
import { WorldOverlayCanvas } from './overlay/WorldOverlayCanvas';
import { describeDopingRegime } from './physics/silicon';
import type { PhysicsSnapshot } from './physics/snapshot';
import { getStageConfig } from './state/stages';
import { AppStore } from './state/store';
import type { AppState } from './state/types';
import { getTactileSpec } from './math/tactileAlgebra';
import { SiliconWorld3D } from './world3d/SiliconWorld3D';
import { DirectorPlayer } from './director/DirectorPlayer';
import { renderDirectorOverlaySvg } from './director/DirectorOverlaySvg';
import { MotionGuide } from './director/MotionGuide';
import { FocusTrack } from './director/FocusTrack';
import { evaluateDirectorAt, getChapterScript } from './director/directorScript';
import type { ChapterId, EvaluatedDirectorFrame } from './director/DirectorTypes';
import { WelcomeOverlay } from './ui/WelcomeOverlay';
import { ChapterMapModal } from './ui/ChapterMapModal';
import { OnboardingHints } from './ui/OnboardingHints';
import { computeSnapshot } from './physics/snapshot';

function bootstrap(): void {
  const store = new AppStore('lattice');

  // DOM References (Unified Fullscreen World)
  const viewport3d = document.getElementById('viewport-3d')!;
  const worldSvg = document.getElementById('world-svg') as unknown as SVGSVGElement;
  const lawContinuumEl = document.getElementById('law-continuum')!;
  const worldSymbols = document.getElementById('world-symbols')!;
  const diegeticHandlesEl = document.getElementById('diegetic-handles')!;
  const traceGhostWrap = document.getElementById('trace-ghost-wrap')!;
  const canvasTraceGhost = document.getElementById('canvas-trace-ghost') as HTMLCanvasElement;
  const btnToggleGhost = document.getElementById('btn-toggle-ghost')!;

  const btnOuroboros = document.getElementById('btn-ouroboros')!;
  const btnQuickDiffusion = document.getElementById('btn-quick-diffusion')!;
  const modelBadgesStrip = document.getElementById('model-badges-strip')!;
  const activeStageBadge = document.getElementById('active-stage-badge')!;
  const stageBridgeWhisper = document.getElementById('stage-bridge-whisper')!;
  const diveBreadcrumbs = document.getElementById('dive-breadcrumbs')!;
  diveBreadcrumbs.addEventListener('selectstart', (e) => e.preventDefault());

  const mutationActions = document.getElementById('mutation-actions')!;
  const btnEndoscope = document.getElementById('btn-endoscope')!;
  const btnMacroScale = document.getElementById('btn-macro-scale')!;
  const btnLawLayer = document.getElementById('btn-law-layer')!;
  const btnLamp = document.getElementById('btn-lamp')!;
  const cutDrawer = document.getElementById('cut-drawer') as HTMLDetailsElement | null;
  const sliderZcut = document.getElementById('slider-zcut') as HTMLInputElement;
  const sliderProbe = document.getElementById('slider-probe') as HTMLInputElement;
  const probeReadout = document.getElementById('probe-readout')!;
  const emergenceBar = document.getElementById('emergence-bar')!;

  const emergenceNarrative = document.getElementById('emergence-narrative')!;
  const btnPlay = document.getElementById('btn-play')!;
  const btnReverse = document.getElementById('btn-reverse')!;
  const sliderEmergence = document.getElementById('slider-emergence') as HTMLInputElement;
  const milestoneDots = document.getElementById('milestone-dots')!;
  const btnContactAnim = document.getElementById('btn-contact-anim')!;

  const ouroborosModal = document.getElementById('ouroboros-modal')!;
  const btnCloseOuroboros = document.getElementById('btn-close-ouroboros')!;
  const directorOverlaySvg = document.getElementById('director-overlay-svg') as unknown as SVGSVGElement;
  const bandLevelPopover = document.getElementById('band-level-popover')!;
  const guide=new MotionGuide();
  const focusTrack=new FocusTrack();
  const directorSubtitleWrap = document.getElementById('director-subtitle-wrap')!;
  const directorBadgeNote = document.getElementById('director-badge-note')!;
  const directorSubtitle = document.getElementById('director-subtitle')!;
  const directorTakeoverBar = document.getElementById('director-takeover-bar')!;
  const btnTakeoverResume = document.getElementById('btn-takeover-resume')!;
  const btnTakeoverLeave = document.getElementById('btn-takeover-leave')!;
  const epilogueActions = document.getElementById('epilogue-actions')!;
  const btnEpilogueTry = document.getElementById('btn-epilogue-try')!;
  const btnEpilogueMap = document.getElementById('btn-epilogue-map')!;
  const btnOpenMap = document.getElementById('btn-open-map')!;
  const btnToggleReduced = document.getElementById('btn-toggle-reduced')!;
  const btnToggleSubtitles = document.getElementById('btn-toggle-subtitles')!;
  const btnReplayHints = document.getElementById('btn-replay-hints')!;
  const btnDirectorToggle = document.getElementById('btn-director-toggle')!;
  const pauseMetaFooter = document.getElementById('pause-meta-footer')!;
  const btnTryGoal = document.getElementById('btn-try-goal')!;
  const btnWhyNote = document.getElementById('btn-why-note')!;
  const pauseMetaBody = document.getElementById('pause-meta-body')!;

  const director = new DirectorPlayer();
  const interlude=new Interlude();
  const hints = new OnboardingHints(document.getElementById('world-stage')!);
  let subtitlesAlwaysOn = false;
  window.addEventListener('keydown',e=>{
    if (!director.isActive() || e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.code!=='KeyC' || (e.target as HTMLElement)?.matches('input,textarea,[contenteditable]')) return;
    btnToggleSubtitles.click();
  });
  let reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let activeDirectorFrame: EvaluatedDirectorFrame | null = null;
  let applyingDirectorFrame = false;
  let expandedMetaMode: 'none' | 'try' | 'why' = 'none';
  let lastDirectorCueId = '';

  const showBandMeaning = (symbolId: string | undefined, fallbackText?: string) => {
    hints.complete('level');
    bandLevelPopover.innerHTML = '';
    const head = document.createElement('div');
    head.className = 'band-level-popover-head';
    const title = document.createElement('span');
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'tl-btn';
    closeBtn.textContent = '收起';
    closeBtn.addEventListener('click', () => bandLevelPopover.classList.add('hidden'));
    head.append(title, closeBtn);
    const body = document.createElement('div');
    if (symbolId) {
      try {
        const node = getSymbolNode(symbolId);
        title.textContent = `${node.nameZh} (${node.unit ?? '无量纲'})`;
        renderRichText(body, `${node.intuition} 适用范围：${node.validity ?? '见模型说明'}。当前读数：${node.evaluate(store.getSnapshot())}`);
      } catch {
        title.textContent = fallbackText ?? symbolId;
        body.textContent = '当前能级位置由实时物理求解器给出。';
      }
    } else {
      title.textContent = fallbackText ?? '能级标注';
      body.textContent = '当前能级位置由实时物理求解器给出。';
    }
    bandLevelPopover.append(head, body);
    bandLevelPopover.classList.remove('hidden');
  };

  // Leave the simulation running while the viewer borrows the camera or a control.
  let handUntil=0, handDown=false, handCue='';
  const borrowed=new Map<string,{value:number,base:number}>();
  let orbitFrom:ReturnType<SiliconWorld3D['getCameraPose']>|null=null;
  let orbitHeld=false;
  function clearHand(){
    handUntil=0;handCue='';borrowed.clear();orbitFrom=null;orbitHeld=false;
    document.body.classList.remove('exploring','adjusting');
  }
  function borrow(key?:string,value?:number,base?:number){
    if(!director.isPlaying()||applyingDirectorFrame)return;
    handCue=director.getFrame().cueId;
    handUntil=performance.now()+1050;
    if(key==='orbit'){orbitHeld=true;orbitFrom=null}
    else if(key && value!==undefined && base!==undefined)borrowed.set(key,{value,base:borrowed.get(key)?.base??base});
  }
  window.addEventListener('pointerdown',()=>{handDown=true},true);
  function releaseHand(){handDown=false;if(handCue)handUntil=performance.now()+1100}
  window.addEventListener('pointerup',releaseHand,true);
  window.addEventListener('pointercancel',releaseHand,true);
  window.addEventListener('blur',releaseHand);
  let hideHandles=0;
  const revealHandles=()=>{
    if(!director.isActive())return;
    document.body.classList.add('show-handles');
    clearTimeout(hideHandles);
    hideHandles=window.setTimeout(()=>document.body.classList.remove('show-handles'),2100);
  };
  window.addEventListener('pointermove',revealHandles,{passive:true});
  window.addEventListener('pointerdown',revealHandles,{passive:true});
  function handWeight(){
    if(!handCue)return 0;
    if(handDown)return 1;
    const a=Math.min(1,Math.max(0,(performance.now()-handUntil)/1250));
    return 1-a*a*(3-2*a)
  }
  const triggerManualTakeover = () => {
    if (applyingDirectorFrame) return;
    if (director.isPlaying()) {
      director.triggerTakeover(store.getState());
      world3d.setDirectorWalkLocked(false);
      directorTakeoverBar.classList.remove('hidden');
      pauseMetaFooter.classList.remove('hidden');
      btnDirectorToggle.textContent = '退出导览';
    }
  };

  // 1. Unified 3D World
  const settleForScaleSwitch = (targetZoom: number) => {
    const st = store.getState();
    if ((st.stage === 'pn' || st.stage === 'ms') && st.contactProgress < 0.98) {
      store.setContactProgress(1.0);
    }
    store.patchState({
      zoomScale: targetZoom,
      emergenceT: 1.0,
      emergencePlaying: false,
      deviceGrowth: 1,
      growthPlaying: false,
    });
  };

  const world3d = new SiliconWorld3D(
    viewport3d,
    store.getSnapshot(),
    (u) => {
      borrow('probeU',u,store.getState().probeU);
      hints.complete('handle');
      store.patchState({ probeU: u }, true);
    },
    () => {
      hints.complete('zoom');
      const curZoom = store.getState().zoomScale;
      settleForScaleSwitch(curZoom >= 1.35 ? 0.55 : 1.72);
    },
    (targetZoom) => {
      hints.complete('zoom');
      settleForScaleSwitch(targetZoom);
    },
    (kind) => {
      if (kind === 'orbit') {
        hints.complete('orbit');
        borrow('orbit');
      } else if (kind === 'zoom') {
        hints.complete('zoom'); borrow('orbit');
      } else if (kind === 'probe') {
        hints.complete('handle');
        borrow();
      }
    }
  );

  // 1b. Integrated Ouroboros Ring + Tactile Algebraic Derivation Layer
  const lawLayer = new LawContinuumLayer(lawContinuumEl, {
    onSelectStage: (targetStage) => {
      store.setStage(targetStage);
      store.patchState({ zoomScale: 0.20, emergenceT: 1.0, emergencePlaying: false });
    },
    onJumpWithContext: (targetStage, label, ctx, target) => {
      let trackIdx = 0;
      let stepIdx = 0;
      if (target?.trackId) {
        const spec = getTactileSpec(targetStage);
        const foundT = spec.tracks.findIndex((tr) => tr.id === target.trackId);
        if (foundT >= 0) {
          trackIdx = foundT;
          if (target.stepId) {
            const foundS = spec.tracks[foundT].steps.findIndex((st) => st.id === target.stepId);
            if (foundS >= 0) stepIdx = foundS;
          }
        }
      }
      store.jumpWithContext(targetStage, label, ctx, {
        trackIndex: trackIdx,
        stepIndex: stepIdx,
        zoomScale: 0.20,
        emergenceT: 1.0,
      });
    },
    onReturnHistory: () => {
      store.popLearningContext();
    },
    onConsumePendingTarget: () => {
      store.clearPendingJumpTarget();
    },
    onDiveToPhysicalScene: (symbolId) => {
      const node = getSymbolNode(symbolId);
      const st = store.getState();
      if ((st.stage === 'pn' || st.stage === 'ms') && st.contactProgress < 0.98) {
        store.setContactProgress(1.0);
      }
      store.patchState({
        zoomScale: 0.55,
        highlightedTarget: `sym:${symbolId}`,
        emergenceT: 1.0,
        emergencePlaying: false,
        deviceGrowth: 1,
        growthPlaying: false,
      });
      if (symbolDirector.hasSymbol(symbolId)) {
        store.setDivePath([symbolId]);
      } else {
        store.patchState({ highlightedTarget: node.highlightTarget });
      }
    },
    onExitRingToCrystal: () => settleForScaleSwitch(0.55),
  });

  // 2. World-Anchored Living Symbols + In-Situ Dive (Free Multi-Branch!)
  const symbolDirector = new SpatialSymbolDirector(
    worldSymbols,
    (target) => store.patchState({ highlightedTarget: target }),
    (symbolId) => store.diveSymbol(symbolId),
    (toIndex) => store.popDive(toIndex),
    (chain) => store.setDivePath(chain)
  );

  // 3. Fullscreen SVG Coaxial Geometric Overlay (with unified BandRulerOverlay)
  const worldOverlay = new WorldOverlayCanvas(
    worldSvg,
    (symId) => symbolDirector.getAnchorCoord(symId),
    (symbolId, item) => showBandMeaning(symbolId, item.text)
  );

  // 4. Diegetic Object-Attached Handles
  const diegeticHandles = new DiegeticHandles(diegeticHandlesEl, {
    onParamChange: (k, v) => {
      if(typeof v==='number')borrow(k,v,Number(store.getState().params[k]));
      else triggerManualTakeover();
      hints.complete('handle');
      store.updateParam(k, v);
    },
    onContactChange: (p) => {
      triggerManualTakeover();
      hints.complete('handle');
      store.setContactProgress(p);
    },
    onGrowthChange: (g) => {
      triggerManualTakeover();
      store.setDeviceGrowth(g);
    },
    onStageMutate: (st) => {
      director.stop();
      world3d.setDirectorWalkLocked(false);
      store.evolveToStage(st);
    },
    onToggleBalance: () => {
      triggerManualTakeover();
      const order: ('pure-diffusion' | 'competition' | 'equilibrium')[] = [
        'pure-diffusion',
        'competition',
        'equilibrium',
      ];
      const cur = store.getState().params.transportMode ?? 'pure-diffusion';
      const next = order[(order.indexOf(cur) + 1) % order.length];
      store.updateParam('transportMode', next);
    },
    onCycleDoping: () => {
      triggerManualTakeover();
      const order: ('n' | 'p' | 'compensated' | 'intrinsic')[] = ['n', 'p', 'compensated', 'intrinsic'];
      const cur = store.getState().params.dopingType;
      const next = order[(order.indexOf(cur) + 1) % order.length];
      store.updateParam('dopingType', next);
    },
  });

  // 5. Borderless Trace Ghost
  const traceGhost = new FloatingTraceGhost(canvasTraceGhost, (k,v)=>{if(typeof v==="number")borrow(k,v,Number(store.getState().params[k]));store.updateParam(k,v)});

  let contactAnimPlaying = false;
  let lastRenderedStage = '';
  let lastDiveLen = -1;
  let lastHistoryLen = -1;
  let lastBadgesKey = '';
  let lastNarrative = '';

  const rebuildStageChrome = (state: AppState) => {
    const cfg = getStageConfig(state.stage);
    lastRenderedStage = state.stage;

    activeStageBadge.textContent = `${cfg.num} ${cfg.shortTitle}`;
    renderRichText(stageBridgeWhisper, cfg.evolutionBridge);

    // Top-right structural mutation pills
    mutationActions.innerHTML = '';
    for (const mut of cfg.nextMutations) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mutation-pill';
      btn.dataset.mutateTo = mut.targetStage;
      btn.title = mut.physicsWhy;
      renderRichText(btn, mut.actionLabel);
      btn.addEventListener('click', () => store.evolveToStage(mut.targetStage));
      mutationActions.appendChild(btn);
    }

    // Emergence timeline milestones
    milestoneDots.innerHTML = '';
    for (const ms of cfg.milestones) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'milestone-btn';
      btn.dataset.t = String(ms.t);
      renderRichText(btn, ms.shortLabel);
      btn.addEventListener('click', () => store.patchState({ emergenceT: ms.t, emergencePlaying: false }));
      milestoneDots.appendChild(btn);
    }
  };

  const renderBreadcrumbs = (state: AppState) => {
    if (state.diveStack.length === 0) {
      diveBreadcrumbs.classList.add('hidden');
      diveBreadcrumbs.innerHTML = '';
      return;
    }
    diveBreadcrumbs.classList.remove('hidden');
    diveBreadcrumbs.innerHTML = '';

    state.diveStack.forEach((chk, idx) => {
      if (idx > 0) {
        const sep = document.createElement('span');
        sep.textContent = '▸';
        sep.style.color = '#9E9A8E';
        diveBreadcrumbs.appendChild(sep);
      }
      const node = getSymbolNode(chk.symbolId);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'crumb-btn';
      b.style.color = getRoleColors(state.lampOn)[node.role];
      katex.render(node.symbol, b, { throwOnError: false, output: 'html' });
      b.addEventListener('mousedown', (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
      b.addEventListener('mouseup', (e) => e.stopPropagation());
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        store.popDive(idx);
      });
      diveBreadcrumbs.appendChild(b);
    });

    const back = document.createElement('button');
    back.type = 'button';
    back.id = 'btn-dive-back';
    back.className = 'crumb-back';
    back.textContent = '↩ 回到上一步 (Esc)';
    back.addEventListener('click', () => store.popDive());
    diveBreadcrumbs.appendChild(back);
  };

  const syncDOM = (state: AppState, snap: PhysicsSnapshot) => {
    const cfg = getStageConfig(state.stage);
    if (lastRenderedStage !== state.stage) {
      rebuildStageChrome(state);
    }
    const badgesKey = snap.badges.map((b) => `${b.kind}:${b.label}`).join('|');
    if (badgesKey !== lastBadgesKey) {
      lastBadgesKey = badgesKey;
      modelBadgesStrip.innerHTML = '';
      for (const b of snap.badges) {
        const chip = document.createElement('span');
        chip.className = `model-badge model-badge-${b.kind}`;
        chip.textContent = b.label;
        chip.title = b.detail;
        modelBadgesStrip.appendChild(chip);
      }
    }

    if (lastDiveLen !== state.diveStack.length || lastHistoryLen !== state.learningHistory.length) {
      lastDiveLen = state.diveStack.length;
      lastHistoryLen = state.learningHistory.length;
      renderBreadcrumbs(state);
      if (state.learningHistory.length > 0 && state.diveStack.length === 0) {
        diveBreadcrumbs.classList.remove('hidden');
        const lastCtx = state.learningHistory[state.learningHistory.length - 1];
        const retBtn = document.createElement('button');
        retBtn.type = 'button';
        retBtn.className = 'crumb-back';
        retBtn.textContent = `↩ 返回原推导现场：${lastCtx.label}`;
        retBtn.addEventListener('click', () => store.popLearningContext());
        diveBreadcrumbs.appendChild(retBtn);
      }
    }
    document.documentElement.dataset.theme = state.lampOn ? 'light' : 'dark';
    const inLattice = state.zoomScale >= 1.35;
    const inLawLayer = state.zoomScale < 0.32;
    const inMacro = !inLattice && !inLawLayer;

    btnQuickDiffusion.classList.toggle('hidden', state.stage === 'transport' || inLawLayer);

    btnLamp.textContent = state.lampOn ? '☀ 光照激发' : '☾ 无光照';
    btnLamp.classList.toggle('active', state.lampOn);
    btnEndoscope.classList.toggle('active', inLattice);
    btnMacroScale.classList.toggle('active', inMacro);
    btnLawLayer.classList.toggle('active', inLawLayer);
    btnOuroboros.classList.toggle('active', inLawLayer);

    mutationActions.classList.toggle('hidden', inLawLayer);
    emergenceBar.classList.toggle('hidden', inLawLayer);
    stageBridgeWhisper.classList.toggle('hidden', inLawLayer);
    if (cutDrawer && inLawLayer) cutDrawer.open = false;

    sliderZcut.value = String(state.zCut);
    const zcutWrap = sliderZcut.closest('.micro-slider') as HTMLElement | null;
    if (zcutWrap) zcutWrap.style.opacity = inLattice || inLawLayer ? '0.45' : '1';
    sliderProbe.value = String(state.probeU);
    const scalePrefix = inLattice ? '晶格微镜 @ ' : inLawLayer ? '法则环 @ ' : '';
    probeReadout.textContent =
      state.stage === 'doping'
        ? `${scalePrefix}${snap.probe.regionLabel} · n=${snap.eq.n0.toExponential(2)} · p=${snap.eq.p0.toExponential(2)}`
        : `${scalePrefix}${snap.probe.regionLabel} · n=${snap.probe.n_cm3.toExponential(1)}`;

    sliderEmergence.value = String(state.emergenceT);
    btnPlay.textContent = state.emergencePlaying && state.emergenceSpeed > 0 ? '⏸ 暂停' : '▶ 显化';
    btnPlay.classList.toggle('active', state.emergencePlaying && state.emergenceSpeed > 0);
    btnReverse.classList.toggle('active', state.emergencePlaying && state.emergenceSpeed < 0);

    // Narrative from nearest milestone <= emergenceT; Module ② last milestone reflects live equilibrium state
    let activeMs = cfg.milestones[0];
    for (const ms of cfg.milestones) {
      if (state.emergenceT >= ms.t - 0.08) activeMs = ms;
    }
    const narrativeText =
      state.stage === 'doping' && activeMs.t >= 0.9
        ? describeDopingRegime(snap.eq).bottomNarrative
        : activeMs.narrative;
    if (narrativeText !== lastNarrative) {
      lastNarrative = narrativeText;
      renderRichText(emergenceNarrative, narrativeText);
    }

    milestoneDots.querySelectorAll('.milestone-btn').forEach((el) => {
      const mt = parseFloat((el as HTMLElement).dataset.t ?? '0');
      el.classList.toggle('active', Math.abs(state.emergenceT - mt) < 0.14);
    });

    // Show quick push-to-contact button in PN/MS when separated, or device-growth replay in BJT / MOSFET
    const canPushContact = (state.stage === 'pn' || state.stage === 'ms') && state.contactProgress < 0.96;
    if (canPushContact) {
      btnContactAnim.textContent = '▶ 推拢两块材料成结';
      btnContactAnim.classList.remove('hidden');
    } else if (state.stage === 'bjt') {
      btnContactAnim.textContent = state.growthPlaying
        ? '⏳ 正在从 PN 结长成三极管...'
        : '▶ 重演：从 PN 结长成三极管';
      btnContactAnim.classList.remove('hidden');
    } else if (state.stage === 'mosfet') {
      btnContactAnim.textContent = state.growthPlaying
        ? '⏳ 正在从 MOS 电容长成 MOSFET...'
        : '▶ 重演：从 MOS 电容长成 MOSFET';
      btnContactAnim.classList.remove('hidden');
    } else {
      btnContactAnim.classList.add('hidden');
    }

    world3d.syncState(
      snap,
      state.zoomScale,
      state.zCut,
      state.probeU,
      state.emergenceT,
      state.highlightedTarget,
      state.lampOn
    );

    const dimsNow = world3d.getDimensions();
    const ghostShown =
      !inLawLayer &&
      traceGhost.render(snap, state.showTraceGhost, {
        waferBounds: world3d.getWaferScreenBounds(),
        viewportW: dimsNow.width,
        viewportH: dimsNow.height,
      });
    traceGhostWrap.classList.toggle('hidden', !ghostShown);
    traceGhostWrap.classList.toggle('collapsed', !state.showTraceGhost);

    // Pause / Free-mode "自己试" & "为什么" footer (hidden while tour auto-plays or during silent beats)
    const showPauseMeta = (!director.isActive() || !director.isPlaying()) && !inLawLayer;
    pauseMetaFooter.classList.toggle('hidden', !showPauseMeta);
    btnDirectorToggle.classList.remove('hidden');
    btnDirectorToggle.textContent = director.isActive() ? '退出导览' : '▷ 导览';
  };

  store.subscribe(syncDOM);
  syncDOM(store.getState(), store.getSnapshot());

  viewport3d.addEventListener('pointerdown', () => {
    if (cutDrawer && cutDrawer.open) cutDrawer.open = false;
  });

  const applyDirectorFrame = (df: EvaluatedDirectorFrame, _forceCameraImmediate = false) => {
    applyingDirectorFrame = true;
    const prevStage = store.getState().stage;
    if (prevStage !== df.stage) {
      store.setStage(df.stage, df.contactProgress);
      expandedMetaMode = 'none';
      pauseMetaBody.classList.add('hidden');
    }
    const baseState = store.getState();
    const nextParams = { ...baseState.params, ...df.params };

    // Live exact drift-diffusion cancelling field in Stage IV beat 5: E = -D_n (dn/dx) / (n * mu_n)
    if (df.useExactCancelField && df.stage === 'transport') {
      const probeSnap = computeSnapshot({
        ...baseState,
        stage: 'transport',
        params: { ...nextParams, Eext: 0, transportMode: 'competition', equilibriumBalance: false },
        probeU: df.probeU,
      });
      const nLoc = Math.max(1, probeSnap.probe.n_cm3);
      const dnDxLoc = probeSnap.probe.dnDx;
      const DnLoc = probeSnap.transport.Dn;
      const muLoc = Math.max(1, probeSnap.transport.muN);
      nextParams.Eext = (-DnLoc * dnDxLoc) / (nLoc * muLoc);
    }

    let targetTrackIndex: number | null = null;
    let targetStepIndex: number | null = null;
    if (df.lawTrackId) {
      const spec = getTactileSpec(df.stage);
      const ti = spec.tracks.findIndex((tr) => tr.id === df.lawTrackId);
      if (ti >= 0) {
        targetTrackIndex = ti;
        if (df.lawStepId) {
          const si = spec.tracks[ti].steps.findIndex((st) => st.id === df.lawStepId);
          targetStepIndex = si >= 0 ? si : 0;
        } else {
          targetStepIndex = 0;
        }
      }
    }

    const cueChanged = df.cueId !== lastDirectorCueId;
    lastDirectorCueId = df.cueId;

    const patchPayload: Partial<AppState> = {
      params: nextParams,
      lampOn: df.lampOn,
      zoomScale: df.zoomScale,
      emergenceT: df.emergenceT,
      emergencePlaying: false,
      contactProgress: df.contactProgress,
      deviceGrowth: df.deviceGrowth,
      probeU: df.probeU,
      highlightedTarget: df.highlightedTarget,
      reducedMotion,
      subtitlesAlwaysOn,
    };
    if ((cueChanged || _forceCameraImmediate) && targetTrackIndex !== null) {
      patchPayload.targetTrackIndex = targetTrackIndex;
      patchPayload.targetStepIndex = targetStepIndex ?? 0;
    }
    if(_forceCameraImmediate||handCue!==df.cueId||handWeight()===0)clearHand();
    const weight=handWeight();
    if(weight>0){
      for(const [key,item] of borrowed){
        if(key==='probeU'){patchPayload.probeU=df.probeU+(item.value-df.probeU)*weight;continue}
        const target=Number((df.params as Record<string,unknown>)[key]??item.base);
        const v=key==='Eext'&&df.useExactCancelField?nextParams.Eext:target;
        if(Number.isFinite(v))Object.assign(nextParams,{[key]:v+(item.value-v)*weight});
      }
    }
    document.body.classList.toggle('exploring',weight>0);
    store.patchState(patchPayload, true);

    worldOverlay.setHighlightedRulers(df.highlightRulers);
    world3d.setEntryBondHighlight(df.chapterId === 'prologue' || df.chapterId === 'epilogue');

    if (df.cameraPose && !reducedMotion && !director.isTakenOver()) {
      // Keep both terminals in frame on narrower screens, with no jump
      // during a continuous move from the lattice into the wafer.
      const pose=df.cameraPose;
      const widthRatio=innerWidth/Math.max(1,innerHeight);
      const distance=pose.pos[2];
      const extra=Math.max(0,Math.min(22,10.45/widthRatio)-distance);
      const fit=Math.min(1,Math.max(0,(distance-3.85)/3.1));
      const cameraPos:[number,number,number]=[pose.pos[0],pose.pos[1],distance+extra*fit];
      if(!orbitHeld) world3d.setCameraPose(cameraPos, pose.target, true);
      else if(weight<1){
        orbitFrom??=world3d.getCameraPose();
        const mix=(a:number[],b:number[])=>a.map((x,i)=>x+(b[i]-x)*weight) as [number,number,number];
        world3d.setCameraPose(mix(cameraPos,orbitFrom.pos),mix(df.cameraPose.target,orbitFrom.target),true);
      }
    }

    // Deterministic RandomWalk checkpoint sync for Stage IV
    if (df.stage === 'transport') {
      world3d.setDirectorWalkLocked(true);
      director.syncRandomWalkAt(
        world3d.getRandomWalkEngine(),
        df.chapterId,
        df.localTimeSec,
        (simT, _eng, forceReset) => {
          const simF = evaluateDirectorAt(df.chapterId, simT);
          const simState = store.getState();
          const simParams = { ...simState.params, ...simF.params };
          if (simF.useExactCancelField) {
            const ps = computeSnapshot({
              ...simState,
              stage: 'transport',
              params: { ...simParams, Eext: 0, transportMode: 'competition', equilibriumBalance: false },
              probeU: simF.probeU,
            });
            simParams.Eext = (-ps.transport.Dn * ps.probe.dnDx) / (Math.max(1, ps.probe.n_cm3) * Math.max(1, ps.transport.muN));
          }
          const simSnap = computeSnapshot({
            ...simState,
            stage: 'transport',
            params: simParams,
            probeU: simF.probeU,
          });
          world3d.syncWalkDeterministic(0, simSnap, forceReset);
        }
      );
      world3d.refreshWalkStats();
    } else {
      world3d.setDirectorWalkLocked(false);
    }

    const showSub = (!df.silent && df.subtitle.length > 0) || (subtitlesAlwaysOn && df.subtitle.length > 0);
    directorSubtitleWrap.classList.toggle('hidden', !showSub && !df.badgeNote);
    if (directorSubtitle.textContent !== df.subtitle) {
      directorSubtitle.textContent = df.subtitle;
      if (!reducedMotion) directorSubtitle.animate([{opacity:0,transform:'translateY(5px)'},{opacity:1,transform:'none'}],{duration:540,easing:'ease-out'});
    }
    document.body.dataset.cue=df.cueId;
    document.body.classList.toggle('law-shot',df.zoomScale<.3);
    directorSubtitle.classList.toggle('hidden', !showSub);
    directorBadgeNote.textContent = df.badgeNote ?? '';
    directorBadgeNote.classList.toggle('hidden', !df.badgeNote);

    epilogueActions.classList.toggle('hidden', !(df.chapterId === 'epilogue' && df.localTimeSec >= 7));
    directorTakeoverBar.classList.toggle('hidden', !director.isTakenOver());

    const dims = world3d.getDimensions();
    renderDirectorOverlaySvg(directorOverlaySvg, df.overlayMode, store.getSnapshot(), df.localTimeSec, dims.width, dims.height, df.lampOn);
    activeDirectorFrame = df;
    applyingDirectorFrame = false;
  };

  const chapterMap = new ChapterMapModal(document.body, {
    onTryStage: (stage) => {
      welcome.hide();
      document.body.dataset.welcomeOpen = 'false';
      director.stop();
      world3d.setDirectorWalkLocked(false);
      world3d.setEntryBondHighlight(false);
      directorSubtitleWrap.classList.add('hidden');
      directorTakeoverBar.classList.add('hidden');
      epilogueActions.classList.add('hidden');
      directorOverlaySvg.classList.add('hidden');
      store.setStage(stage);
      store.patchState({ emergenceT: 0.92, emergencePlaying: false });
      hints.showNext(true);
    },
    onWatchChapter: (stage) => {
      welcome.hide();
      document.body.dataset.welcomeOpen = 'false';
      const ch = getChapterScript(stage);
      const df = director.start(ch.id, 0, false);
      applyDirectorFrame(df, true);
    },
    onEnterCurrentDirect: () => {
      welcome.hide();
      document.body.dataset.welcomeOpen = 'false';
      world3d.setEntryBondHighlight(false);
      hints.showNext(true);
    },
  });

  const welcome = new WelcomeOverlay(document.body, {
    onStartTour: (chId, tSec) => {
      document.body.dataset.welcomeOpen = 'false';
      hints.hide();
      const df = director.start(chId, tSec, true);
      applyDirectorFrame(df, true);
    },
    onOpenChapterMap: () => {
      chapterMap.show();
    },
    onEnterFreeDirect: () => {
      document.body.dataset.welcomeOpen = 'false';
      world3d.setEntryBondHighlight(false);
      store.setStage('lattice');
      store.patchState({ zoomScale: 0.55, emergenceT: 0.94, emergencePlaying: false });
      hints.showNext(true);
    },
  });

  btnTakeoverResume.addEventListener('click', () => {
    const df = director.resumeFromTakeover();
    directorTakeoverBar.classList.add('hidden');
    applyDirectorFrame(df, false);
  });
  btnTakeoverLeave.addEventListener('click', () => {
    const saved = director.leaveInExperiment();
    world3d.setDirectorWalkLocked(false);
    directorTakeoverBar.classList.add('hidden');
    directorSubtitleWrap.classList.add('hidden');
    directorOverlaySvg.classList.add('hidden');
    if (saved) store.patchState({ params: saved.params, probeU: saved.probeU, lampOn: saved.lampOn });
    hints.showNext(true);
  });
  btnEpilogueTry.addEventListener('click', () => {
    director.stop();
    epilogueActions.classList.add('hidden');
    directorSubtitleWrap.classList.add('hidden');
    world3d.setEntryBondHighlight(false);
    store.setStage('lattice');
    store.patchState({ zoomScale: 1.72, emergenceT: 0.5, emergencePlaying: false });
  });
  btnEpilogueMap.addEventListener('click', () => {
    director.stop();
    epilogueActions.classList.add('hidden');
    chapterMap.show();
  });

  btnOpenMap.addEventListener('click', () => chapterMap.show());
  btnToggleReduced.classList.toggle('active', reducedMotion);
  btnToggleReduced.addEventListener('click', () => {
    reducedMotion = !reducedMotion;
    btnToggleReduced.classList.toggle('active', reducedMotion);
    store.patchState({ reducedMotion });
  });
  btnToggleSubtitles.addEventListener('click', () => {
    subtitlesAlwaysOn = !subtitlesAlwaysOn;
    btnToggleSubtitles.textContent='完整解说 · C';
  btnToggleSubtitles.classList.toggle('active', subtitlesAlwaysOn);
    store.patchState({ subtitlesAlwaysOn });
  });
  btnReplayHints.addEventListener('click', () => hints.replay());
  const finishGuide = () => {
      director.stop();
      activeDirectorFrame = null;
      lastDirectorCueId = '';
      clearHand();
      document.body.classList.remove('screening','rolling','adjusting','law-shot');
      delete document.body.dataset.cue;
      store.patchState({highlightedTarget:null, emergencePlaying:false});
      btnDirectorToggle.textContent='▷ 导览';
      world3d.setDirectorWalkLocked(false);
      directorSubtitleWrap.classList.add('hidden');
      directorTakeoverBar.classList.add('hidden');
      epilogueActions.classList.add('hidden');
      directorOverlaySvg.classList.add('hidden');
      worldOverlay.setHighlightedRulers([]);
  };
  btnDirectorToggle.addEventListener('click', () => {
    if (director.isActive()) {
      finishGuide();
    } else {
      const df = director.start(store.getState().stage as ChapterId, 0);
      applyDirectorFrame(df, true);
    }
  });

  const renderPauseMeta = () => {
    const cfg = getStageConfig(store.getState().stage);
    btnTryGoal.classList.toggle('active', expandedMetaMode === 'try');
    btnWhyNote.classList.toggle('active', expandedMetaMode === 'why');
    if (expandedMetaMode === 'none') {
      pauseMetaBody.classList.add('hidden');
      return;
    }
    pauseMetaBody.classList.remove('hidden');
    pauseMetaBody.textContent = expandedMetaMode === 'try' ? `自己试：${cfg.tryGoal}` : `为什么：${cfg.whyNote}`;
  };
  btnTryGoal.addEventListener('click', () => {
    expandedMetaMode = expandedMetaMode === 'try' ? 'none' : 'try';
    renderPauseMeta();
  });
  btnWhyNote.addEventListener('click', () => {
    expandedMetaMode = expandedMetaMode === 'why' ? 'none' : 'why';
    renderPauseMeta();
  });

  // Wire HUD listeners
  sliderZcut.addEventListener('input', () => store.patchState({ zCut: parseFloat(sliderZcut.value) }));
  sliderProbe.addEventListener('input', () => {
    triggerManualTakeover();
    store.patchState({ probeU: parseFloat(sliderProbe.value) }, true);
  });
  btnEndoscope.addEventListener('click', () => {
    settleForScaleSwitch(1.72);
  });
  btnMacroScale.addEventListener('click', () => {
    settleForScaleSwitch(0.55);
  });
  btnLawLayer.addEventListener('click', () => {
    const cur = store.getState().zoomScale;
    settleForScaleSwitch(cur < 0.32 ? 0.55 : 0.20);
  });
  btnLamp.addEventListener('click', () => store.toggleLamp());

  sliderEmergence.addEventListener('input', () => {
    hints.complete('timeline');
    triggerManualTakeover();
    store.patchState({ emergenceT: parseFloat(sliderEmergence.value), emergencePlaying: false });
  });
  btnPlay.addEventListener('click', () => {
    if (director.isActive()) {
      director.togglePlay();
      directorTakeoverBar.classList.toggle('hidden', !director.isTakenOver());
      return;
    }
    const st = store.getState();
    if (st.emergencePlaying && st.emergenceSpeed > 0) {
      store.patchState({ emergencePlaying: false });
    } else {
      store.patchState({
        emergenceT: st.emergenceT >= 0.98 ? 0 : st.emergenceT,
        emergencePlaying: true,
        emergenceSpeed: 1,
      });
    }
  });
  btnReverse.addEventListener('click', () => {
    const st = store.getState();
    store.patchState({
      emergenceT: st.emergenceT <= 0.02 ? 1.0 : st.emergenceT,
      emergencePlaying: true,
      emergenceSpeed: -1,
    });
  });

  btnContactAnim.addEventListener('click', () => {
    const st = store.getState();
    if (st.stage === 'bjt' || st.stage === 'mosfet') {
      store.patchState({ deviceGrowth: 0, growthPlaying: true, emergenceT: 0.82 }, true);
    } else {
      contactAnimPlaying = true;
    }
  });

  btnToggleGhost.addEventListener('click', () => {
    store.patchState({ showTraceGhost: !store.getState().showTraceGhost });
  });

  // Unified Ouroboros Ring toggles between Macro Crystal and Integrated Abstract Ring
  btnOuroboros.addEventListener('click', () => {
    const cur = store.getState().zoomScale;
    settleForScaleSwitch(cur < 0.32 ? 0.55 : 0.20);
  });
  btnQuickDiffusion.addEventListener('click', () => {
    store.setStage('transport');
    store.patchState({ zoomScale: 0.55, emergenceT: 0.92, emergencePlaying: false });
  });
  btnCloseOuroboros.addEventListener('click', () => ouroborosModal.classList.add('hidden'));
  ouroborosModal.addEventListener('click', (e) => {
    if (e.target === ouroborosModal) ouroborosModal.classList.add('hidden');
  });

  // Hold without stealing clicks, orbit drags, sliders or multi-touch gestures.
  let holdTimer=0,boost=false,holdId:number|null=null,origin=[0,0];
  function endHold(){
    clearTimeout(holdTimer);holdId=null;boost=false;
    document.body.classList.remove('tour-fast');
  }
  function armHold(id:number,x=0,y=0){
    if(!director.isPlaying())return;
    endHold();holdId=id;origin=[x,y];
    holdTimer=window.setTimeout(()=>{
      if(director.isPlaying()&&holdId===id){
        boost=true;
        document.body.classList.add('tour-fast');
      }
    },360);
  }
  window.addEventListener('pointerdown',e=>{
    if(!e.isPrimary){endHold();return}
    if(e.button!==0||!(e.target instanceof Element)||!e.target.closest('#viewport-3d,#world-stage')||
       e.target.closest('button,input,a,label,[role=slider],[data-token-id],#world-symbols,#world-svg'))return;
    armHold(e.pointerId,e.clientX,e.clientY);
  },true);
  window.addEventListener('pointermove',e=>{
    if(e.pointerId===holdId&&Math.hypot(e.clientX-origin[0],e.clientY-origin[1])>10)endHold();
  },true);
  for(const name of ['pointerup','pointercancel','blur','pagehide'])window.addEventListener(name,endHold,true);
  document.addEventListener('visibilitychange',endHold);
  window.addEventListener('keyup',e=>{
    if(e.code!=='ArrowRight'||holdId!==-1)return;
    const step=!boost&&director.isActive();
    endHold();
    if(step)applyDirectorFrame(director.stepCue(1),false);
  });


  // Keyboard shortcuts (strictly guard text/input controls!)
  window.addEventListener('keydown', (e) => {
    if (
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement ||
      e.target instanceof HTMLSelectElement ||
      (e.target as HTMLElement | null)?.isContentEditable
    ) {
      return;
    }
    if (e.code === 'Escape') {
      if (!bandLevelPopover.classList.contains('hidden')) {
        bandLevelPopover.classList.add('hidden');
      } else if (chapterMap.isVisible()) {
        chapterMap.hide();
      } else if (expandedMetaMode !== 'none') {
        expandedMetaMode = 'none';
        renderPauseMeta();
      } else if (!ouroborosModal.classList.contains('hidden')) {
        ouroborosModal.classList.add('hidden');
      } else if (store.getState().diveStack.length > 0) {
        store.popDive();
      }
    } else if (e.code === 'Space') {
      e.preventDefault();
      btnPlay.click();
    } else if (e.code === 'ArrowRight') {
      if (director.isActive()) {
        e.preventDefault();
        if(e.repeat)return;
        if(director.isPlaying())armHold(-1);
        else applyDirectorFrame(director.stepCue(1), false);
      } else {
        store.patchState({ emergenceT: Math.min(1, store.getState().emergenceT + 0.05), emergencePlaying: false });
      }
    } else if (e.code === 'ArrowLeft') {
      if (director.isActive()) {
        applyDirectorFrame(director.stepCue(-1), false);
      } else {
        store.patchState({ emergenceT: Math.max(0, store.getState().emergenceT - 0.05), emergencePlaying: false });
      }
    }
  });

  // Continuous Coaxial Frame Loop (keeps SVG vectors, floating symbols & diegetic handles glued to 3D camera!)
  let prevTs = performance.now();
  const frame = (now: number) => {
    document.body.classList.toggle('screening',director.isActive() && !director.isTakenOver());
    document.body.classList.toggle('rolling',director.isPlaying());
    const dt = Math.min(0.05, Math.max(0.001, (now - prevTs) / 1000));
    prevTs = now;

    if (!director.isPlaying() && holdId!==null)endHold();
    if (director.isPlaying()) {
      const weight=handWeight();
      let advance=dt*1.2*interlude.pace(reducedMotion || director.getCurrentChapterId()==='pn')*(1-.94*weight);
      if(weight>0 && activeDirectorFrame){
        const nowFrame=activeDirectorFrame;
        const end=getChapterScript(nowFrame.chapterId).cues.find(c=>c.id===nowFrame.cueId)?.endSec;
        if(end)advance=Math.min(advance,Math.max(0,(end-nowFrame.localTimeSec)*.06));
      }
      const ticked = director.tick(advance,boost?3:1);
      applyDirectorFrame(ticked.frame, ticked.chapterChanged);
      if (ticked.finished && !director.isContinuous()) finishGuide();
    }

    const st = store.getState();

    if (st.emergencePlaying) {
      // Auto-close contact smoothly during opening playback of PN / MS so bands never stall on air-gap
      if (st.emergenceSpeed > 0 && (st.stage === 'pn' || st.stage === 'ms') && st.contactProgress < 1) {
        const nextP = Math.min(1.0, st.contactProgress + dt * 0.72);
        store.setContactProgress(nextP);
      }
      let nextT = st.emergenceT + dt * 0.14 * st.emergenceSpeed;
      let playing = true;
      if (nextT >= 1.0) {
        nextT = 1.0;
        playing = false;
      } else if (nextT <= 0.0) {
        nextT = 0.0;
        playing = false;
      }
      store.patchState({ emergenceT: nextT, emergencePlaying: playing });
    }

    if (contactAnimPlaying) {
      if (st.stage !== 'pn' && st.stage !== 'ms') {
        contactAnimPlaying = false;
      } else {
        const nextP = Math.min(1.0, st.contactProgress + dt * 0.55);
        store.setContactProgress(nextP);
        if (nextP >= 1.0) contactAnimPlaying = false;
      }
    }

    if (st.growthPlaying) {
      if (st.stage !== 'bjt' && st.stage !== 'mosfet' && st.stage !== 'mos') {
        store.patchState({ growthPlaying: false });
      } else {
        const nextG = Math.min(1.0, st.deviceGrowth + dt * 0.36);
        store.setDeviceGrowth(nextG);
        if (nextG >= 1.0) {
          store.patchState({ growthPlaying: false });
        }
      }
    }

    // Live transient evolution clock for Stage V (uniform optical growth / post-lamp decay)
    if (st.stage === 'recombination' && st.params.recombMode === 'transient' && st.emergencePlaying) {
      const tMax = Math.max(0.5, st.params.tauN_us * 4.5);
      const nextT = (st.params.recombTime_us + dt * 1.1) % (tMax + 0.01);
      store.updateParam('recombTime_us', Number(Math.min(tMax, nextT).toFixed(3)));
    }

    const latest = store.getState();
    const snap = store.getSnapshot();
    const dims = world3d.getDimensions();
    if (activeDirectorFrame && director.isActive()) {
      renderDirectorOverlaySvg(directorOverlaySvg, activeDirectorFrame.overlayMode, snap, activeDirectorFrame.localTimeSec, dims.width, dims.height, latest.lampOn);
    }
    symbolDirector.render(world3d, latest, snap);
    const riseTrails = symbolDirector.getRiseTrails(world3d, snap, latest.emergenceT);
    worldOverlay.render(world3d, latest, snap, riseTrails);
    lawLayer.render(latest, snap, dims.width, dims.height);
    diegeticHandles.render(world3d, latest, snap, () => store.getState());

    interlude.followBands(snap,director.isActive()&&!director.isPlaying());
    if(activeDirectorFrame && director.isActive() && !director.isTakenOver()){
      const adjusting=borrowed.size>0 && handWeight()>.08;
      interlude.render(activeDirectorFrame,dt,director.isPlaying(),reducedMotion,!!handCue,director.isContinuous());
      guide.draw(world3d,activeDirectorFrame,snap,reducedMotion,adjusting);
      document.body.classList.toggle('adjusting',adjusting);
      focusTrack.draw(world3d,activeDirectorFrame,subtitlesAlwaysOn,reducedMotion,!director.isPlaying());
    }else {interlude.clear();focusTrack.clear();guide.clear();if(handCue)clearHand()}
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  // URL query bypass for automated verification & deep links
  const qs = new URLSearchParams(window.location.search);
  const autoTour = qs.get('tour') === '1';
  const autoFree = qs.get('autostart') === 'free' || qs.get('test') === '1';
  const stageParam = qs.get('stage') as AppState['stage'] | null;
  if (autoTour) {
    document.body.dataset.welcomeOpen = 'false';
    const ch = (qs.get('chapter') as ChapterId | null) ?? 'prologue';
    const tSec = parseFloat(qs.get('t') ?? '0') || 0;
    const df = director.start(ch, tSec);
    applyDirectorFrame(df, true);
  } else if (autoFree) {
    document.body.dataset.welcomeOpen = 'false';
    if (stageParam) store.setStage(stageParam);
    store.patchState({ emergenceT: 0.94, emergencePlaying: false });
    world3d.setEntryBondHighlight(false);
  } else {
    store.setStage('lattice');
    store.patchState({ zoomScale: 1.72, emergenceT: 0.1, emergencePlaying: false });
    world3d.setEntryBondHighlight(true);
    document.body.dataset.welcomeOpen = 'true';
    welcome.show();
  }

  // Test & recording inspection hooks
  (window as unknown as {
    __APP_STORE__?: AppStore;
    __DIRECTOR__?: {
      start: (ch: ChapterId, t?: number) => void;
      seek: (ch: ChapterId, t: number) => void;
      pause: () => void;
      resume: () => void;
      takeover: () => void;
      leave: () => void;
      getState: () => { active: boolean; playing: boolean; takenOver: boolean; chapterId: ChapterId; localTimeSec: number; subtitle: string };
      getWalkStats: () => ReturnType<SiliconWorld3D['getCrossingStats']>;
      setTheme: (lamp: boolean) => void;
      hideWelcome: () => void;
    };
  }).__APP_STORE__ = store;
  (window as unknown as { __DIRECTOR__?: unknown }).__DIRECTOR__ = {
    start: (ch: ChapterId, t = 0) => {
      document.body.dataset.welcomeOpen = 'false';
      welcome.hide();
      applyDirectorFrame(director.start(ch, t), true);
    },
    seek: (ch: ChapterId, t: number) => {
      document.body.dataset.welcomeOpen = 'false';
      welcome.hide();
      if (!director.isActive()) director.start(ch, t);
      applyDirectorFrame(director.seek(ch, t), true);
    },
    pause: () => director.pause(),
    resume: () => {
      director.resume();
      applyDirectorFrame(director.getFrame(), false);
    },
    takeover: () => triggerManualTakeover(),
    leave: () => btnTakeoverLeave.click(),
    getState: () => {
      const f = director.getFrame();
      return {
        active: director.isActive(),
        playing: director.isPlaying(),
        takenOver: director.isTakenOver(),
        chapterId: f.chapterId,
        localTimeSec: f.localTimeSec,
        subtitle: f.subtitle,
      };
    },
    getWalkStats: () => world3d.getCrossingStats(),
    setTheme: (lamp: boolean) => {
      if (director.isPlaying()) director.pause();
      store.patchState({ lampOn: lamp }, true);
    },
    hideWelcome: () => {
      document.body.dataset.welcomeOpen = 'false';
      welcome.hide();
    },
  };
}

bootstrap();

