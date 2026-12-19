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
    (u) => store.patchState({ probeU: u }, true),
    () => {
      const curZoom = store.getState().zoomScale;
      settleForScaleSwitch(curZoom >= 1.35 ? 0.55 : 1.72);
    },
    (targetZoom) => settleForScaleSwitch(targetZoom)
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

  // 3. Fullscreen SVG Coaxial Geometric Overlay
  const worldOverlay = new WorldOverlayCanvas(worldSvg, (symId) => symbolDirector.getAnchorCoord(symId));

  // 4. Diegetic Object-Attached Handles
  const diegeticHandles = new DiegeticHandles(diegeticHandlesEl, {
    onParamChange: (k, v) => store.updateParam(k, v),
    onContactChange: (p) => store.setContactProgress(p),
    onGrowthChange: (g) => store.setDeviceGrowth(g),
    onStageMutate: (st) => store.evolveToStage(st),
    onToggleBalance: () => {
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
      const order: ('n' | 'p' | 'compensated' | 'intrinsic')[] = ['n', 'p', 'compensated', 'intrinsic'];
      const cur = store.getState().params.dopingType;
      const next = order[(order.indexOf(cur) + 1) % order.length];
      store.updateParam('dopingType', next);
    },
  });

  // 5. Borderless Trace Ghost
  const traceGhost = new FloatingTraceGhost(canvasTraceGhost, (k, v) => store.updateParam(k, v));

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

    const ghostShown = !inLawLayer && traceGhost.render(snap, state.showTraceGhost);
    traceGhostWrap.classList.toggle('hidden', !ghostShown);
    traceGhostWrap.classList.toggle('collapsed', !state.showTraceGhost);
  };

  store.subscribe(syncDOM);
  syncDOM(store.getState(), store.getSnapshot());

  viewport3d.addEventListener('pointerdown', () => {
    if (cutDrawer && cutDrawer.open) cutDrawer.open = false;
  });

  // Wire HUD listeners
  sliderZcut.addEventListener('input', () => store.patchState({ zCut: parseFloat(sliderZcut.value) }));
  sliderProbe.addEventListener('input', () => store.patchState({ probeU: parseFloat(sliderProbe.value) }, true));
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
    store.patchState({ emergenceT: parseFloat(sliderEmergence.value), emergencePlaying: false });
  });
  btnPlay.addEventListener('click', () => {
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

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement) return;
    if (e.code === 'Escape') {
      if (!ouroborosModal.classList.contains('hidden')) {
        ouroborosModal.classList.add('hidden');
      } else if (store.getState().diveStack.length > 0) {
        store.popDive();
      }
    } else if (e.code === 'Space') {
      e.preventDefault();
      btnPlay.click();
    } else if (e.code === 'ArrowRight') {
      store.patchState({ emergenceT: Math.min(1, store.getState().emergenceT + 0.05), emergencePlaying: false });
    } else if (e.code === 'ArrowLeft') {
      store.patchState({ emergenceT: Math.max(0, store.getState().emergenceT - 0.05), emergencePlaying: false });
    }
  });

  // Continuous Coaxial Frame Loop (keeps SVG vectors, floating symbols & diegetic handles glued to 3D camera!)
  let prevTs = performance.now();
  const frame = (now: number) => {
    const dt = Math.min(0.05, Math.max(0.001, (now - prevTs) / 1000));
    prevTs = now;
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
    symbolDirector.render(world3d, latest, snap);
    const riseTrails = symbolDirector.getRiseTrails(world3d, snap, latest.emergenceT);
    worldOverlay.render(world3d, latest, snap, riseTrails);
    lawLayer.render(latest, snap, dims.width, dims.height);
    diegeticHandles.render(world3d, latest, snap, () => store.getState());

    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  // Read-only test inspection hook
  (window as unknown as { __APP_STORE__?: AppStore }).__APP_STORE__ = store;
}

bootstrap();
