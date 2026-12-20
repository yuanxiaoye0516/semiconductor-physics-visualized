import katex from 'katex';
import { getSymbolNode } from '../math/symbolDictionary';
import {
  CORE_KNOWLEDGE_BRIDGES,
  getTactileSpec,
  SYMBOL_DOWNSTREAM_STAGES,
  SYMBOL_ORIGIN_STAGE,
  type TactileNode,
  type TactileStep,
} from '../math/tactileAlgebra';
import type { PhysicsSnapshot } from '../physics/snapshot';
import { getStageConfig, STAGES } from '../state/stages';
import type { AppState, StageId } from '../state/types';
import { getRoleColors, getThemeTokens } from '../theme/palette';
import { renderRichText } from '../utils/richText';

const SVG_NS = 'http://www.w3.org/2000/svg';

function renderFormulaHTML(latex: string, host: HTMLElement): void {
  katex.render(latex, host, { throwOnError: false, output: 'html' });
}

function guardFormulaButton(el: HTMLElement): void {
  el.addEventListener('selectstart', (e) => e.preventDefault());
  el.addEventListener('dragstart', (e) => e.preventDefault());
  el.addEventListener('copy', (e) => {
    e.preventDefault();
    e.stopPropagation();
  });
}

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>
): SVGElementTagNameMap[K] {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    n.setAttribute(k, String(v));
  }
  return n;
}

interface RingCoord {
  stage: StageId;
  x: number;
  y: number;
  angle: number;
}

export interface LawContinuumCallbacks {
  onSelectStage: (stage: StageId) => void;
  onJumpWithContext?: (
    targetStage: StageId,
    label: string,
    ctx: { trackIndex: number; stepIndex: number; expandedSymbols: string[] },
    target?: { trackId?: string; stepId?: string }
  ) => void;
  onReturnHistory?: () => void;
  onConsumePendingTarget?: () => void;
  onDiveToPhysicalScene: (symbolId: string) => void;
  onExitRingToCrystal?: () => void;
}

/**
 * Integrated Ouroboros Ring + Cardless Tactile Algebraic Derivation Layer (`zoomScale < 0.32`).
 * - Visual particle/chevron gestures replace imperative "drag..." instruction text.
 * - Free Multi-Branch Side-Unfolding lets users open ANY symbol inside the equation and trace
 *   its origin across the 12-stage Ouroboros Ring without retreating or closing prior steps.
 * - Smooth FLIP + glide animations soften every algebraic transition.
 */
export class LawContinuumLayer {
  private root: HTMLElement;
  private callbacks: LawContinuumCallbacks;

  private activeStage: StageId | null = null;
  private activeTrackIdx = 0;
  private activeStepIdx = 0;
  private activeSymbolId: string | null = null;
  private activeBridgeId: string | null = null;
  private sideExpanded = new Set<string>();
  private lastMountKey = '';
  private ringCoords = new Map<StageId, RingCoord>();
  private advancing = false;
  private gestureRefreshTimer: number | null = null;
  private wheelCooldownTs = 0;

  private activeAnimations: Animation[] = [];
  private fontsReady = false;
  private prevEquationClone: HTMLElement | null = null;
  private prevEquationLatexKeys = new Set<string>();
  private lastEquationHost: HTMLElement | null = null;

  private ringSvg: SVGSVGElement | null = null;
  private gestureSvg: SVGSVGElement | null = null;
  private stageEl: HTMLElement | null = null;
  private theoremChipEl: HTMLElement | null = null;
  private whisperEl: HTMLElement | null = null;
  private liveReadoutEl: HTMLElement | null = null;
  private bridgeBarEl: HTMLElement | null = null;

  constructor(root: HTMLElement, callbacks: LawContinuumCallbacks) {
    this.root = root;
    this.callbacks = callbacks;
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        this.fontsReady = true;
      });
    } else {
      this.fontsReady = true;
    }

    this.root.addEventListener('selectstart', (e) => e.preventDefault());
    this.root.addEventListener('dragstart', (e) => e.preventDefault());
    this.root.addEventListener('copy', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    this.root.addEventListener(
      'wheel',
      (e) => {
        if (this.root.classList.contains('hidden')) return;
        const now = performance.now();
        if (now - this.wheelCooldownTs < 500) return;
        if (e.deltaY < -25 && this.callbacks.onExitRingToCrystal) {
          this.wheelCooldownTs = now;
          this.callbacks.onExitRingToCrystal();
        }
      },
      { passive: true }
    );
  }

  private getCurrentStep(stage: StageId): TactileStep {
    const spec = getTactileSpec(stage);
    const track = spec.tracks[Math.min(this.activeTrackIdx, spec.tracks.length - 1)];
    return track.steps[Math.min(this.activeStepIdx, track.steps.length - 1)];
  }

  public cancelInFlightAnimations(): void {
    for (const anim of this.activeAnimations) {
      try {
        anim.cancel();
      } catch {
        // ignore already finished animations
      }
    }
    this.activeAnimations = [];
  }

  public getActiveTrackAndStep(): { trackIndex: number; stepIndex: number } {
    return { trackIndex: this.activeTrackIdx, stepIndex: this.activeStepIdx };
  }

  private captureRects(): Map<string, DOMRect> {
    const map = new Map<string, DOMRect>();
    this.root.querySelectorAll<HTMLElement>('[data-token-id]').forEach((el) => {
      const key = el.dataset.semanticKey || el.dataset.symbolId || el.dataset.tokenId;
      if (key && !map.has(key)) map.set(key, el.getBoundingClientRect());
    });
    return map;
  }

  private capturePrevEquationSnapshot(): void {
    const eqEl = this.root.querySelector('.tactile-equation') as HTMLElement | null;
    if (eqEl) {
      const clone = eqEl.cloneNode(true) as HTMLElement;
      clone.className = 'tactile-prev-thumb';
      this.prevEquationClone = clone;
      const keys = new Set<string>();
      eqEl.querySelectorAll<HTMLElement>('[data-token-id]').forEach((el) => {
        const key = el.dataset.semanticKey || el.dataset.symbolId;
        if (key) keys.add(key);
      });
      this.prevEquationLatexKeys = keys;
    } else {
      this.prevEquationClone = null;
      this.prevEquationLatexKeys = new Set();
    }
  }

  private runFlipFrom(prevRects: Map<string, DOMRect>, reducedMotion = false): void {
    this.cancelInFlightAnimations();
    if (reducedMotion || !this.fontsReady) return;

    // Detect if incoming & outgoing share ANY semantic physical term
    let sharedCount = 0;
    const incomingEls = Array.from(this.root.querySelectorAll<HTMLElement>('[data-token-id]'));
    for (const el of incomingEls) {
      const key = el.dataset.semanticKey || el.dataset.symbolId || el.dataset.tokenId;
      if (key && prevRects.has(key)) sharedCount++;
    }

    // Offscreen-friendly pure translate3d FLIP (0.2s pre-highlight + 0.55s glide + 0.25s settle, ZERO glyph distortion!)
    for (const el of incomingEls) {
      const key = el.dataset.semanticKey || el.dataset.symbolId || el.dataset.tokenId;
      if (!key) continue;
      const oldR = prevRects.get(key);
      if (oldR) {
        const newR = el.getBoundingClientRect();
        const dx = oldR.left + oldR.width * 0.5 - (newR.left + newR.width * 0.5);
        const dy = oldR.top + oldR.height * 0.5 - (newR.top + newR.height * 0.5);
        if (Math.hypot(dx, dy) > 1.5) {
          const anim = el.animate(
            [
              { transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`, offset: 0 },
              { transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`, opacity: 1, offset: 0.2 },
              { transform: 'translate3d(0px, 0px, 0)', offset: 0.75 },
              { transform: 'translate3d(0px, 0px, 0)', offset: 1 },
            ],
            { duration: 1000, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
          );
          this.activeAnimations.push(anim);
        }
      } else {
        const anim = el.animate(
          [
            { opacity: 0, transform: 'translate3d(0px, 12px, 0)', offset: 0 },
            { opacity: 0, transform: 'translate3d(0px, 12px, 0)', offset: 0.22 },
            { opacity: 1, transform: 'translate3d(0px, 0px, 0)', offset: 1 },
          ],
          { duration: 760, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
        );
        this.activeAnimations.push(anim);
      }
    }

    // If two consecutive equations share zero semantic tokens, keep compact previous equation thumbnail visible!
    if (sharedCount === 0 && this.prevEquationClone && this.lastEquationHost?.parentElement) {
      this.prevEquationClone.style.opacity = '0.68';
    }
  }

  private animateGlideThenAdvance(
    fromEl: HTMLElement,
    toEl: HTMLElement | null,
    latex: string,
    stage: StageId,
    snap: PhysicsSnapshot,
    state: AppState,
    width: number,
    height: number
  ): void {
    if (this.advancing) return;
    this.advancing = true;

    const rFrom = fromEl.getBoundingClientRect();
    const rTo = toEl?.getBoundingClientRect();
    const proxy = document.createElement('div');
    proxy.className = 'tactile-drag-proxy';
    renderFormulaHTML(latex, proxy);
    proxy.style.left = `${rFrom.left + rFrom.width * 0.5}px`;
    proxy.style.top = `${rFrom.top + rFrom.height * 0.5}px`;
    document.body.appendChild(proxy);

    const dx = rTo ? rTo.left + rTo.width * 0.5 - (rFrom.left + rFrom.width * 0.5) : 0;
    const dy = rTo ? rTo.top + rTo.height * 0.5 - (rFrom.top + rFrom.height * 0.5) : 0;

    proxy.animate(
      [
        { transform: 'translate(-50%, -50%) scale(1.0)', opacity: 0.95 },
        { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.92)`, opacity: 0.95 },
      ],
      { duration: 210, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }
    );

    setTimeout(() => {
      fromEl.classList.add('annihilated');
      toEl?.classList.add('annihilated');
      proxy.animate(
        [
          { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.92)`, opacity: 0.9 },
          { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.25)`, opacity: 0 },
        ],
        { duration: 130, easing: 'ease-out', fill: 'forwards' }
      );
      setTimeout(() => {
        proxy.remove();
        this.advancing = false;
        this.advanceStep(stage, snap, state, width, height);
      }, 130);
    }, 200);
  }

  private advanceStep(stage: StageId, snap: PhysicsSnapshot, state: AppState, width: number, height: number): void {
    const spec = getTactileSpec(stage);
    const track = spec.tracks[Math.min(this.activeTrackIdx, spec.tracks.length - 1)];
    if (this.activeStepIdx < track.steps.length - 1) {
      const prevRects = this.captureRects();
      this.capturePrevEquationSnapshot();
      this.sideExpanded.clear();
      this.activeStepIdx++;
      this.mountUI(state, snap, width, height);
      this.runFlipFrom(prevRects, Boolean(state.reducedMotion));
    }
  }

  private computeRingCoords(width: number, height: number): Map<StageId, RingCoord> {
    const cx = width * 0.5;
    const cy = height * 0.47;
    const rx = Math.min(width * 0.36, 505);
    const ry = Math.min(height * 0.35, 305);
    const map = new Map<StageId, RingCoord>();
    STAGES.forEach((st, idx) => {
      const angle = -Math.PI / 2 + (idx / STAGES.length) * Math.PI * 2;
      map.set(st.id, {
        stage: st.id,
        x: cx + Math.cos(angle) * rx,
        y: cy + Math.sin(angle) * ry,
        angle,
      });
    });
    return map;
  }

  private updateSymbolWhisper(symbolId: string | null, snap: PhysicsSnapshot, state: AppState): void {
    this.activeSymbolId = symbolId;
    if (!this.whisperEl) return;
    this.whisperEl.innerHTML = '';
    if (!symbolId) {
      this.whisperEl.classList.add('empty');
      return;
    }
    const node = getSymbolNode(symbolId);
    const roles = getRoleColors(state.lampOn);
    this.whisperEl.classList.remove('empty');

    const symBadge = document.createElement('span');
    symBadge.style.color = roles[node.role];
    symBadge.style.flexShrink = '0';
    renderFormulaHTML(node.symbol, symBadge);

    const text = document.createElement('span');
    text.className = 'tactile-whisper-text';
    const unitTag = node.unit ? ` [${node.unit}]` : '';
    const validTag = node.validity ? `（${node.validity}）` : '';
    renderRichText(text, `${node.nameZh}${unitTag} · ${node.evaluate(snap)} — ${node.intuition}${validTag}`);

    this.whisperEl.append(symBadge, text);

    // Upstream origin traceability button (preserves full learning scene in history stack!)
    const originStage = SYMBOL_ORIGIN_STAGE[symbolId];
    if (originStage && originStage !== state.stage) {
      const oCfg = getStageConfig(originStage);
      const originBtn = document.createElement('button');
      originBtn.type = 'button';
      originBtn.className = 'tactile-origin-btn';
      originBtn.dataset.originStage = originStage;
      originBtn.textContent = `↖ 溯源 ${oCfg.num}`;
      originBtn.title = `跳回 ${oCfg.num} ${oCfg.shortTitle} 查看推导来源（可一键原样返回）`;
      guardFormulaButton(originBtn);
      originBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
      originBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.callbacks.onJumpWithContext) {
          this.callbacks.onJumpWithContext(
            originStage,
            `${getStageConfig(state.stage).num} · ${node.nameZh}`,
            {
              trackIndex: this.activeTrackIdx,
              stepIndex: this.activeStepIdx,
              expandedSymbols: [...this.sideExpanded],
            }
          );
        } else {
          this.callbacks.onSelectStage(originStage);
        }
      });
      this.whisperEl.appendChild(originBtn);
    }

    // Downstream traceability buttons (preserves full learning scene in history stack!)
    const downstream = (SYMBOL_DOWNSTREAM_STAGES[symbolId] ?? []).filter((d) => d !== state.stage).slice(0, 3);
    for (const dst of downstream) {
      const dCfg = getStageConfig(dst);
      const downBtn = document.createElement('button');
      downBtn.type = 'button';
      downBtn.className = 'tactile-downstream-btn';
      downBtn.dataset.downstreamStage = dst;
      downBtn.textContent = `↘ 通向 ${dCfg.num}`;
      downBtn.title = `沿着此符号前往 ${dCfg.num} ${dCfg.shortTitle}（可一键原样返回）`;
      guardFormulaButton(downBtn);
      downBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
      downBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.callbacks.onJumpWithContext) {
          this.callbacks.onJumpWithContext(
            dst,
            `${getStageConfig(state.stage).num} · ${node.nameZh}`,
            {
              trackIndex: this.activeTrackIdx,
              stepIndex: this.activeStepIdx,
              expandedSymbols: [...this.sideExpanded],
            }
          );
        } else {
          this.callbacks.onSelectStage(dst);
        }
      });
      this.whisperEl.appendChild(downBtn);
    }

    const diveBtn = document.createElement('button');
    diveBtn.type = 'button';
    diveBtn.className = 'tactile-dive-btn';
    diveBtn.textContent = '⤵ 回到物理现场';
    guardFormulaButton(diveBtn);
    diveBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    diveBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onDiveToPhysicalScene(symbolId);
    });

    this.whisperEl.appendChild(diveBtn);
  }

  private toggleSideExpand(
    expandKey: string,
    symbolId: string,
    state: AppState,
    snap: PhysicsSnapshot,
    width: number,
    height: number
  ): void {
    const prevRects = this.captureRects();
    if (this.sideExpanded.has(expandKey)) {
      for (const k of [...this.sideExpanded]) {
        if (k === expandKey || k.startsWith(`${expandKey}>`)) {
          this.sideExpanded.delete(k);
        }
      }
    } else {
      this.sideExpanded.add(expandKey);
    }
    this.activeSymbolId = symbolId;
    this.mountUI(state, snap, width, height);
    this.runFlipFrom(prevRects);
  }

  private attachTokenBehavior(
    el: HTMLElement,
    node: TactileNode,
    step: TactileStep,
    state: AppState,
    snap: PhysicsSnapshot,
    width: number,
    height: number
  ): void {
    const inter = step.interaction;
    const isSource = Boolean(inter && inter.type !== 'ring-drop' && inter.sourceId === node.id);
    const isTarget = Boolean(
      inter &&
        ((inter.type === 'collide' && inter.targetId === node.id) ||
          (inter.type === 'ring-drop' && inter.targetId === node.id))
    );

    if (isSource || isTarget) {
      el.classList.add('interactive');
      if (isTarget || (inter?.type === 'unfold' && isSource)) {
        el.classList.add('target-hint');
      }
    }

    el.addEventListener('pointerenter', () => {
      if (node.symbolId) this.updateSymbolWhisper(node.symbolId, snap, state);
    });

    el.addEventListener('dblclick', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (node.symbolId) this.callbacks.onDiveToPhysicalScene(node.symbolId);
    });

    // Non-action symbol tokens can ALL be freely unfolded in place without retreating!
    if (!isSource && !isTarget) {
      if (node.symbolId) {
        el.style.cursor = 'pointer';
        el.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
          window.getSelection()?.removeAllRanges();
        });
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          window.getSelection()?.removeAllRanges();
          this.toggleSideExpand(node.id, node.symbolId!, state, snap, width, height);
        });
      }
      return;
    }

    el.addEventListener('pointerdown', (e) => {
      if (this.advancing || e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      window.getSelection()?.removeAllRanges();

      const startX = e.clientX;
      const startY = e.clientY;
      let moved = false;
      let proxy: HTMLElement | null = null;

      const partnerId =
        inter?.type === 'collide'
          ? inter.sourceId === node.id
            ? inter.targetId
            : inter.sourceId
          : null;
      const partnerEl = partnerId
        ? (this.root.querySelector(`[data-token-id="${partnerId}"]`) as HTMLElement | null)
        : null;

      const onMove = (ev: PointerEvent) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        if (!moved && Math.hypot(dx, dy) > 10) {
          moved = true;
          el.classList.add('dragging');
          if (inter?.type === 'collide' && node.kind === 'sym') {
            proxy = document.createElement('div');
            proxy.className = 'tactile-drag-proxy';
            renderFormulaHTML(node.latex, proxy);
            document.body.appendChild(proxy);
          }
        }
        if (proxy) {
          proxy.style.left = `${ev.clientX}px`;
          proxy.style.top = `${ev.clientY}px`;
        }
        if (moved && partnerEl) {
          const r = partnerEl.getBoundingClientRect();
          const near = Math.hypot(ev.clientX - (r.left + r.width * 0.5), ev.clientY - (r.top + r.height * 0.5)) < 88;
          partnerEl.classList.toggle('drop-ready', near);
        }
      };

      const onUp = (ev: PointerEvent) => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        el.classList.remove('dragging');
        partnerEl?.classList.remove('drop-ready');
        if (proxy) {
          proxy.remove();
          proxy = null;
        }
        window.getSelection()?.removeAllRanges();

        const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY);

        if (
          (inter?.type === 'unfold' ||
            inter?.type === 'eliminate' ||
            inter?.type === 'boundary' ||
            inter?.type === 'approx' ||
            inter?.type === 'integrate' ||
            inter?.type === 'convert') &&
          isSource
        ) {
          this.advanceStep(state.stage, snap, state, width, height);
          return;
        }

        if (inter?.type === 'collide' && partnerEl) {
          const r = partnerEl.getBoundingClientRect();
          const cx = r.left + r.width * 0.5;
          const cy = r.top + r.height * 0.5;
          const hit = Math.hypot(ev.clientX - cx, ev.clientY - cy) < 96;
          if (dist < 14) {
            // Smooth glide-to-collide visual feedback on click!
            this.animateGlideThenAdvance(
              el,
              partnerEl,
              node.kind === 'sym' ? node.latex : '',
              state.stage,
              snap,
              state,
              width,
              height
            );
          } else if (hit) {
            this.advancing = true;
            el.classList.add('annihilated');
            partnerEl.classList.add('annihilated');
            setTimeout(() => {
              this.advancing = false;
              this.advanceStep(state.stage, snap, state, width, height);
            }, 150);
          }
          return;
        }

        if (inter?.type === 'ring-drop' && isTarget && dist < 16) {
          this.animateGlideThenAdvance(
            this.theoremChipEl ?? el,
            el,
            inter.theorem.latex,
            state.stage,
            snap,
            state,
            width,
            height
          );
          return;
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  }

  private buildSideExpandedBrace(
    expandKey: string,
    symbolId: string,
    state: AppState,
    snap: PhysicsSnapshot,
    width: number,
    height: number
  ): HTMLElement {
    const dict = getSymbolNode(symbolId);
    const roles = getRoleColors(state.lampOn);

    const wrap = document.createElement('span');
    wrap.className = 'tactile-underbrace side-expanded';
    wrap.dataset.tokenId = expandKey;
    wrap.dataset.symbolId = symbolId;

    const body = document.createElement('span');
    body.className = 'tactile-underbrace-body';

    dict.unfoldedTokens.forEach((child, idx) => {
      const childKey = `${expandKey}>${child.symbolId ?? idx}`;
      if (child.symbolId && this.sideExpanded.has(childKey)) {
        body.appendChild(this.buildSideExpandedBrace(childKey, child.symbolId, state, snap, width, height));
        return;
      }
      const c = document.createElement('span');
      c.className = `tactile-token${child.symbolId ? '' : ' static-op'}`;
      c.style.color = roles[child.role];
      c.style.fontSize = '0.84em';
      renderFormulaHTML(child.latex, c);
      guardFormulaButton(c);
      if (child.symbolId) {
        c.style.cursor = 'pointer';
        c.addEventListener('pointerenter', () => this.updateSymbolWhisper(child.symbolId!, snap, state));
        c.addEventListener('pointerdown', (e) => e.stopPropagation());
        c.addEventListener('click', (e) => {
          e.stopPropagation();
          this.toggleSideExpand(childKey, child.symbolId!, state, snap, width, height);
        });
      }
      body.appendChild(c);
    });

    const lbl = document.createElement('span');
    lbl.className = 'tactile-underbrace-label';
    lbl.title = '收起此项展开';
    renderFormulaHTML(dict.symbol, lbl);
    guardFormulaButton(lbl);
    lbl.addEventListener('pointerdown', (e) => e.stopPropagation());
    lbl.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleSideExpand(expandKey, symbolId, state, snap, width, height);
    });

    wrap.append(body, lbl);
    return wrap;
  }

  private buildNodeEl(
    node: TactileNode,
    step: TactileStep,
    state: AppState,
    snap: PhysicsSnapshot,
    width: number,
    height: number
  ): HTMLElement {
    const roles = getRoleColors(state.lampOn);

    if (node.kind === 'sym') {
      if (node.symbolId && this.sideExpanded.has(node.id)) {
        return this.buildSideExpandedBrace(node.id, node.symbolId, state, snap, width, height);
      }
      const btn = document.createElement('span');
      btn.className = 'tactile-token';
      btn.dataset.tokenId = node.id;
      if (node.symbolId) btn.dataset.symbolId = node.symbolId;
      if (node.semanticKey) btn.dataset.semanticKey = node.semanticKey;
      if (node.role) {
        btn.style.color = roles[node.role];
      }
      if (!node.symbolId && !node.interactive) {
        btn.classList.add('static-op');
      }
      renderFormulaHTML(node.latex, btn);
      guardFormulaButton(btn);
      this.attachTokenBehavior(btn, node, step, state, snap, width, height);
      return btn;
    }

    if (node.kind === 'underbrace') {
      const wrap = document.createElement('span');
      wrap.className = 'tactile-underbrace';
      wrap.dataset.tokenId = node.id;
      if (node.symbolId) wrap.dataset.symbolId = node.symbolId;

      const body = document.createElement('span');
      body.className = 'tactile-underbrace-body';
      for (const child of node.body) {
        body.appendChild(this.buildNodeEl(child, step, state, snap, width, height));
      }

      const lbl = document.createElement('span');
      lbl.className = 'tactile-underbrace-label';
      renderFormulaHTML(node.labelLatex, lbl);
      guardFormulaButton(lbl);
      wrap.append(body, lbl);
      return wrap;
    }

    const frac = document.createElement('span');
    frac.className = 'tactile-frac';
    frac.dataset.tokenId = node.id;
    if (node.symbolId) frac.dataset.symbolId = node.symbolId;

    const num = document.createElement('span');
    num.className = 'tactile-frac-num';
    for (const c of node.num) num.appendChild(this.buildNodeEl(c, step, state, snap, width, height));

    const den = document.createElement('span');
    den.className = 'tactile-frac-den';
    for (const c of node.den) den.appendChild(this.buildNodeEl(c, step, state, snap, width, height));

    frac.append(num, den);
    if (node.symbolId) {
      frac.addEventListener('pointerenter', () => this.updateSymbolWhisper(node.symbolId!, snap, state));
    }
    return frac;
  }

  private renderGestureGuides(step: TactileStep, state: AppState, width: number, height: number): void {
    const svg = this.gestureSvg;
    if (!svg) return;
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.innerHTML = '';
    const inter = step.interaction;
    if (!inter) return;

    const roles = getRoleColors(state.lampOn);
    const defs = svgEl('defs', {});
    const mk = svgEl('marker', {
      id: 'gesture-arrow',
      viewBox: '0 0 10 10',
      refX: 8,
      refY: 5,
      markerWidth: 6,
      markerHeight: 6,
      orient: 'auto',
    });
    mk.appendChild(svgEl('path', { d: 'M 0 1.5 L 9 5 L 0 8.5 z', fill: roles.electron }));
    defs.appendChild(mk);
    svg.appendChild(defs);

    const addFlowArc = (x0: number, y0: number, x1: number, y1: number, lift = 56) => {
      const mx = 0.5 * (x0 + x1);
      const my = Math.min(y0, y1) - lift;
      const d = `M ${x0.toFixed(1)} ${y0.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`;
      svg.appendChild(
        svgEl('path', {
          d,
          fill: 'none',
          stroke: roles.electron,
          'stroke-width': 1.35,
          'stroke-dasharray': '4 5',
          opacity: 0.62,
          'marker-end': 'url(#gesture-arrow)',
        })
      );
      for (const begin of ['0s', '0.9s']) {
        const dot = svgEl('circle', { r: 3.1, fill: roles.electron, opacity: 0.9 });
        const anim = svgEl('animateMotion', {
          dur: '1.8s',
          repeatCount: 'indefinite',
          begin,
          path: d,
        });
        dot.appendChild(anim);
        svg.appendChild(dot);
      }
    };

    if (inter.type === 'collide') {
      const sEl = this.root.querySelector(`[data-token-id="${inter.sourceId}"]`) as HTMLElement | null;
      const tEl = this.root.querySelector(`[data-token-id="${inter.targetId}"]`) as HTMLElement | null;
      if (!sEl || !tEl) return;
      const sr = sEl.getBoundingClientRect();
      const tr = tEl.getBoundingClientRect();
      addFlowArc(
        sr.left + sr.width * 0.5,
        sr.top - 4,
        tr.left + tr.width * 0.5,
        tr.top - 6,
        52
      );
    } else if (inter.type === 'ring-drop') {
      const tEl = this.root.querySelector(`[data-token-id="${inter.targetId}"]`) as HTMLElement | null;
      if (!this.theoremChipEl || !tEl) return;
      const cr = this.theoremChipEl.getBoundingClientRect();
      const tr = tEl.getBoundingClientRect();
      addFlowArc(
        cr.left + cr.width * 0.5,
        cr.top + cr.height * 0.5,
        tr.left + tr.width * 0.5,
        tr.top - 6,
        44
      );
    } else if (inter.type === 'unfold') {
      const sEl = this.root.querySelector(`[data-token-id="${inter.sourceId}"]`) as HTMLElement | null;
      if (!sEl) return;
      const sr = sEl.getBoundingClientRect();
      const cx = sr.left + sr.width * 0.5;
      const inNumerator = Boolean(sEl.closest('.tactile-frac-num'));
      const g = svgEl('g', { opacity: 0.72 });
      const p1 = inNumerator
        ? svgEl('path', {
            d: `M ${cx - 10} ${sr.top - 6} L ${cx} ${sr.top - 12} L ${cx + 10} ${sr.top - 6}`,
            fill: 'none',
            stroke: roles.electron,
            'stroke-width': 1.4,
            'stroke-linecap': 'round',
          })
        : svgEl('path', {
            d: `M ${cx - 10} ${sr.bottom + 5} L ${cx} ${sr.bottom + 11} L ${cx + 10} ${sr.bottom + 5}`,
            fill: 'none',
            stroke: roles.electron,
            'stroke-width': 1.4,
            'stroke-linecap': 'round',
          });
      const p2 = inNumerator
        ? svgEl('path', {
            d: `M ${cx - 10} ${sr.top - 12} L ${cx} ${sr.top - 18} L ${cx + 10} ${sr.top - 12}`,
            fill: 'none',
            stroke: roles.electron,
            'stroke-width': 1.4,
            'stroke-linecap': 'round',
            opacity: 0.55,
          })
        : svgEl('path', {
            d: `M ${cx - 10} ${sr.bottom + 11} L ${cx} ${sr.bottom + 17} L ${cx + 10} ${sr.bottom + 11}`,
            fill: 'none',
            stroke: roles.electron,
            'stroke-width': 1.4,
            'stroke-linecap': 'round',
            opacity: 0.55,
          });
      const anim = svgEl('animateTransform', {
        attributeName: 'transform',
        type: 'translate',
        values: inNumerator ? '0 0; 0 -4; 0 0' : '0 0; 0 4; 0 0',
        dur: '1.8s',
        repeatCount: 'indefinite',
      });
      g.append(p1, p2, anim);
      svg.appendChild(g);
    }
  }

  private renderRingSvg(state: AppState, width: number, height: number): void {
    if (!this.ringSvg) return;
    const svg = this.ringSvg;
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.innerHTML = '';

    const theme = getThemeTokens(state.lampOn);
    const roles = getRoleColors(state.lampOn);
    const spec = getTactileSpec(state.stage);
    const coords = this.computeRingCoords(width, height);
    this.ringCoords = coords;

    const cx = width * 0.5;
    const cy = height * 0.47;
    const rx = Math.min(width * 0.36, 505);
    const ry = Math.min(height * 0.35, 305);

    svg.appendChild(
      svgEl('ellipse', {
        cx,
        cy,
        rx,
        ry,
        fill: 'none',
        stroke: theme.mutedCss,
        'stroke-width': 1,
        opacity: 0.24,
      })
    );

    const step = this.getCurrentStep(state.stage);
    const activeDepStages = new Set<StageId>(spec.dependencies);
    if (step.interaction?.type === 'ring-drop') {
      activeDepStages.add(step.interaction.theorem.fromStage);
    }

    const activeBridge = this.activeBridgeId
      ? CORE_KNOWLEDGE_BRIDGES.find((b) => b.id === this.activeBridgeId) ?? null
      : null;
    const bridgeSet = new Set<StageId>(activeBridge?.stages ?? []);

    if (activeBridge && activeBridge.stages.length >= 2) {
      const bColor = roles[activeBridge.role];
      for (let i = 0; i < activeBridge.stages.length - 1; i++) {
        const a = coords.get(activeBridge.stages[i]);
        const b = coords.get(activeBridge.stages[i + 1]);
        if (!a || !b) continue;
        // Route smoothly along the shorter angular arc on the Ouroboros ellipse perimeter so it never cuts across the equation!
        let dAng = b.angle - a.angle;
        while (dAng > Math.PI) dAng -= Math.PI * 2;
        while (dAng < -Math.PI) dAng += Math.PI * 2;
        const arcSteps = 14;
        let d = `M ${a.x.toFixed(1)} ${a.y.toFixed(1)}`;
        for (let k = 1; k < arcSteps; k++) {
          const u = k / arcSteps;
          const ang = a.angle + dAng * u;
          const bow = 0.96 - 0.04 * Math.sin(u * Math.PI);
          const px = cx + Math.cos(ang) * rx * bow;
          const py = cy + Math.sin(ang) * ry * bow;
          d += ` L ${px.toFixed(1)} ${py.toFixed(1)}`;
        }
        d += ` L ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
        svg.appendChild(
          svgEl('path', {
            d,
            fill: 'none',
            stroke: bColor,
            'stroke-width': 2.0,
            'stroke-linecap': 'round',
            opacity: 0.72,
          })
        );
      }
    }

    for (const depId of activeDepStages) {
      const c = coords.get(depId);
      if (!c) continue;
      const isHotDrop = step.interaction?.type === 'ring-drop' && step.interaction.theorem.fromStage === depId;
      const mx = cx + (c.x - cx) * 0.52;
      const my = cy + (c.y - cy) * 0.52 - 18;
      svg.appendChild(
        svgEl('path', {
          d: `M ${c.x.toFixed(1)} ${c.y.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${cx.toFixed(1)} ${cy.toFixed(1)}`,
          fill: 'none',
          stroke: isHotDrop ? roles.electron : theme.mutedCss,
          'stroke-width': isHotDrop ? 1.5 : 0.9,
          'stroke-dasharray': '4 5',
          opacity: isHotDrop ? 0.65 : activeBridge ? 0.12 : 0.24,
        })
      );
    }

    STAGES.forEach((st) => {
      const c = coords.get(st.id)!;
      const isActive = st.id === state.stage;
      const isDep = activeDepStages.has(st.id);
      const isBridgeHit = bridgeSet.has(st.id);
      const dotColor = isBridgeHit && activeBridge
        ? roles[activeBridge.role]
        : isActive
          ? roles.electron
          : isDep
            ? roles.fermi
            : theme.mutedCss;

      const g = svgEl('g', {
        class: `ouro-node${isActive ? ' active' : ''}${isDep ? ' dep' : ''}${isBridgeHit ? ' bridge-hit' : ''}`,
        'data-stage-id': st.id,
      });

      g.appendChild(
        svgEl('circle', {
          class: 'ouro-node-dot',
          cx: c.x,
          cy: c.y,
          r: isBridgeHit ? 6.5 : isActive ? 7 : isDep ? 5 : 3.5,
          fill: dotColor,
          opacity: isBridgeHit || isActive ? 1 : isDep ? 0.85 : activeBridge ? 0.28 : 0.45,
        })
      );

      const outDx = Math.cos(c.angle);
      const outDy = Math.sin(c.angle);
      const lx = c.x + outDx * 16;
      const ly = c.y + outDy * 16 + (outDy > 0.4 ? 5 : outDy < -0.4 ? -2 : 3);
      const anchor = outDx > 0.25 ? 'start' : outDx < -0.25 ? 'end' : 'middle';

      const txt = svgEl('text', {
        class: 'ouro-node-label',
        x: lx,
        y: ly,
        'text-anchor': anchor,
        opacity: isActive ? 1 : isDep ? 0.88 : 0.56,
      });
      txt.textContent = `${st.num} ${st.shortTitle.split(/[·（]/)[0].trim()}`;
      g.appendChild(txt);

      g.appendChild(svgEl('circle', { cx: c.x, cy: c.y, r: 24, fill: 'transparent' }));
      g.addEventListener('click', (e) => {
        e.stopPropagation();
        this.callbacks.onSelectStage(st.id);
      });

      svg.appendChild(g);
    });
  }

  private mountTheoremChip(
    step: TactileStep,
    state: AppState,
    snap: PhysicsSnapshot,
    width: number,
    height: number
  ): void {
    this.theoremChipEl?.remove();
    this.theoremChipEl = null;

    if (step.interaction?.type !== 'ring-drop') return;
    const { theorem, targetId } = step.interaction;
    const depCoord = this.ringCoords.get(theorem.fromStage);
    const cx = width * 0.5;
    const cy = height * 0.47;
    const chipX = depCoord ? cx + (depCoord.x - cx) * 0.68 : cx - 220;
    const chipY = depCoord ? cy + (depCoord.y - cy) * 0.68 : cy - 110;

    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'ouro-theorem-chip';
    chip.dataset.fromStage = theorem.fromStage;
    chip.style.left = `${Math.max(120, Math.min(width - 120, chipX))}px`;
    chip.style.top = `${Math.max(90, Math.min(height - 90, chipY))}px`;

    const tag = document.createElement('span');
    tag.className = 'ouro-theorem-tag';
    tag.textContent = theorem.tag;
    const math = document.createElement('span');
    math.style.color = getRoleColors(state.lampOn).electron;
    renderFormulaHTML(theorem.latex, math);
    chip.append(tag, math);
    guardFormulaButton(chip);

    chip.addEventListener('pointerdown', (e) => {
      if (this.advancing || e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      window.getSelection()?.removeAllRanges();

      const startX = e.clientX;
      const startY = e.clientY;
      let moved = false;
      let proxy: HTMLElement | null = null;
      const targetEl = this.root.querySelector(`[data-token-id="${targetId}"]`) as HTMLElement | null;

      const onMove = (ev: PointerEvent) => {
        if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 8) {
          moved = true;
          chip.classList.add('dragging');
          proxy = document.createElement('div');
          proxy.className = 'tactile-drag-proxy';
          renderFormulaHTML(theorem.latex, proxy);
          document.body.appendChild(proxy);
        }
        if (proxy) {
          proxy.style.left = `${ev.clientX}px`;
          proxy.style.top = `${ev.clientY}px`;
        }
        if (moved && targetEl) {
          const r = targetEl.getBoundingClientRect();
          const near = Math.hypot(ev.clientX - (r.left + r.width * 0.5), ev.clientY - (r.top + r.height * 0.5)) < 88;
          targetEl.classList.toggle('drop-ready', near);
        }
      };

      const onUp = (ev: PointerEvent) => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        chip.classList.remove('dragging');
        targetEl?.classList.remove('drop-ready');
        if (proxy) {
          proxy.remove();
          proxy = null;
        }
        if (!moved) {
          this.animateGlideThenAdvance(chip, targetEl, theorem.latex, state.stage, snap, state, width, height);
          return;
        }
        if (targetEl) {
          const r = targetEl.getBoundingClientRect();
          const hit = Math.hypot(ev.clientX - (r.left + r.width * 0.5), ev.clientY - (r.top + r.height * 0.5)) < 96;
          if (hit) {
            this.advanceStep(state.stage, snap, state, width, height);
          }
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });

    this.root.appendChild(chip);
    this.theoremChipEl = chip;
  }

  private mountUI(state: AppState, snap: PhysicsSnapshot, width: number, height: number): void {
    this.lastMountKey = `${state.stage}:${this.activeTrackIdx}:${this.activeStepIdx}:${state.lampOn ? 'L' : 'D'}:${width}x${height}`;

    // Persistent shell: never wipe `this.root.innerHTML = ''` on step changes (zero blank-screen flicker!)
    if (!this.ringSvg || !this.ringSvg.isConnected) {
      const svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('class', 'ouro-ring-svg');
      this.ringSvg = svg;
      this.root.appendChild(svg);
    }
    this.renderRingSvg(state, width, height);

    if (!this.gestureSvg || !this.gestureSvg.isConnected) {
      const gSvg = document.createElementNS(SVG_NS, 'svg');
      gSvg.setAttribute('class', 'tactile-gesture-svg');
      this.gestureSvg = gSvg;
      this.root.appendChild(gSvg);
    }

    if (!this.stageEl || !this.stageEl.isConnected) {
      const st = document.createElement('div');
      st.className = 'tactile-stage';
      this.stageEl = st;
      this.root.appendChild(st);
    }
    const stageEl = this.stageEl;
    stageEl.dataset.stageId = state.stage;
    stageEl.dataset.stepIdx = String(this.activeStepIdx);

    const spec = getTactileSpec(state.stage);
    const track = spec.tracks[Math.min(this.activeTrackIdx, spec.tracks.length - 1)];
    const step = track.steps[Math.min(this.activeStepIdx, track.steps.length - 1)];

    // Center Cardless Tactile Stage (no verbose "drag..." prompt text — flowing SVG gestures guide the eye!)
    const nextNodes: Node[] = [];

    const metaTop = document.createElement('div');
    metaTop.className = 'tactile-meta-top';
    const titleEl = document.createElement('div');
    titleEl.className = 'tactile-title';
    renderRichText(titleEl, spec.title);
    metaTop.appendChild(titleEl);

    if (state.learningHistory.length > 0 && this.callbacks.onReturnHistory) {
      const lastCtx = state.learningHistory[state.learningHistory.length - 1];
      const backBtn = document.createElement('button');
      backBtn.type = 'button';
      backBtn.className = 'tactile-history-back-btn';
      backBtn.dataset.historyReturn = 'true';
      backBtn.textContent = `↩ 返回原推导现场：${lastCtx.label}`;
      guardFormulaButton(backBtn);
      backBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
      backBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.callbacks.onReturnHistory?.();
      });
      metaTop.appendChild(backBtn);
    }

    const eqEl = document.createElement('div');
    eqEl.className = 'tactile-equation';
    let hasSharedKey = false;
    for (const node of step.tokens) {
      const k = node.kind === 'sym' ? node.semanticKey || node.symbolId : node.symbolId;
      if (k && this.prevEquationLatexKeys.has(k)) hasSharedKey = true;
      eqEl.appendChild(this.buildNodeEl(node, step, state, snap, width, height));
    }
    this.lastEquationHost = eqEl;

    // Non-destructive thumbnail of previous equation when equations share no semantic terms or reducedMotion is on
    const showThumb = this.prevEquationClone && (!hasSharedKey || state.reducedMotion);

    // Explicit interactive pill for new algebraic step operations (eliminate / boundary / approx / integrate / convert)
    if (
      step.interaction &&
      (step.interaction.type === 'eliminate' ||
        step.interaction.type === 'boundary' ||
        step.interaction.type === 'approx' ||
        step.interaction.type === 'integrate' ||
        step.interaction.type === 'convert') &&
      this.activeStepIdx < track.steps.length - 1
    ) {
      const actionPill = document.createElement('button');
      actionPill.type = 'button';
      actionPill.className = 'tactile-action-pill';
      actionPill.dataset.actionType = step.interaction.type;
      const lbl =
        step.interaction.type === 'eliminate'
          ? `⊘ 消去此项：${step.interaction.conditionLabel}`
          : step.interaction.type === 'boundary'
            ? `⊢ 代入边界：${step.interaction.label}`
            : step.interaction.type === 'approx'
              ? `≈ 采用近似：${step.interaction.label}`
              : step.interaction.type === 'integrate'
                ? `∫ 执行积分：${step.interaction.label}`
                : `⇄ 等价转换：${step.interaction.label}`;
      actionPill.textContent = lbl;
      guardFormulaButton(actionPill);
      actionPill.addEventListener('pointerdown', (e) => e.stopPropagation());
      actionPill.addEventListener('click', (e) => {
        e.stopPropagation();
        this.advanceStep(state.stage, snap, state, width, height);
      });
      metaTop.appendChild(actionPill);
    }

    const whisper = document.createElement('div');
    whisper.className = 'tactile-symbol-whisper empty';
    this.whisperEl = whisper;

    const controls = document.createElement('div');
    controls.className = 'tactile-controls';

    if (spec.tracks.length > 1) {
      const bRow = document.createElement('div');
      bRow.className = 'tactile-branch-row';
      spec.tracks.forEach((tr, idx) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `tactile-branch-btn${idx === this.activeTrackIdx ? ' active' : ''}`;
        b.dataset.trackId = tr.id;
        renderRichText(b, tr.label);
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          this.sideExpanded.clear();
          this.activeTrackIdx = idx;
          this.activeStepIdx = 0;
          this.mountUI(state, snap, width, height);
        });
        bRow.appendChild(b);
      });
      controls.appendChild(bRow);
    }

    const stepRow = document.createElement('div');
    stepRow.className = 'tactile-step-row';

    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.id = 'btn-tactile-prev';
    prevBtn.className = 'tactile-action-btn';
    prevBtn.textContent = '↺ 退一步';
    prevBtn.disabled = this.activeStepIdx === 0;
    prevBtn.style.opacity = this.activeStepIdx === 0 ? '0.4' : '1';
    prevBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.activeStepIdx > 0) {
        const prevRects = this.captureRects();
        this.sideExpanded.clear();
        this.activeStepIdx--;
        this.mountUI(state, snap, width, height);
        this.runFlipFrom(prevRects);
      }
    });

    const dots = document.createElement('div');
    dots.className = 'tactile-step-dots';
    track.steps.forEach((_, idx) => {
      const d = document.createElement('button');
      d.type = 'button';
      d.className = `tactile-dot${idx === this.activeStepIdx ? ' active' : idx < this.activeStepIdx ? ' done' : ''}`;
      d.title = `跳到第 ${idx + 1} 步`;
      d.addEventListener('click', (e) => {
        e.stopPropagation();
        const prevRects = this.captureRects();
        this.sideExpanded.clear();
        this.activeStepIdx = idx;
        this.mountUI(state, snap, width, height);
        this.runFlipFrom(prevRects);
      });
      dots.appendChild(d);
    });

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.id = 'btn-tactile-reset';
    resetBtn.className = 'tactile-action-btn';
    resetBtn.textContent = '重置';
    resetBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.sideExpanded.clear();
      this.activeStepIdx = 0;
      this.mountUI(state, snap, width, height);
    });

    stepRow.append(prevBtn, dots, resetBtn);

    if (step.advancedNote) {
      const advFold = document.createElement('details');
      advFold.className = 'tactile-advanced-fold';
      const sum = document.createElement('summary');
      sum.textContent = '进阶边界';
      const pop = document.createElement('div');
      pop.className = 'tactile-advanced-popover';
      renderRichText(pop, step.advancedNote);
      advFold.append(sum, pop);
      advFold.addEventListener('click', (e) => e.stopPropagation());
      stepRow.appendChild(advFold);
    }

    const cond = document.createElement('div');
    cond.className = 'tactile-condition';
    renderRichText(cond, step.conditionWhisper);

    const live = document.createElement('span');
    live.className = 'tactile-condition';
    live.style.color = getRoleColors(state.lampOn).fermi;
    if (step.liveReadout) renderRichText(live, step.liveReadout(snap));
    this.liveReadoutEl = live;

    controls.append(stepRow, cond);
    if (step.liveReadout) controls.appendChild(live);

    // Dynamic visual ruler-subtraction diagram for Stage ⑧ MS Contact (mrs-1 / mrs-2)
    let msRulerViz: SVGSVGElement | null = null;
    if (state.stage === 'ms' && (step.id === 'mrs-1' || step.id === 'mrs-2') && snap.ms) {
      const roles = getRoleColors(state.lampOn);
      const theme = getThemeTokens(state.lampOn);
      const pb = Math.max(0.05, snap.ms.phiBn);
      const vn = Math.max(0, Math.min(pb, snap.ms.Vn));
      const vbi = Math.max(0, pb - vn);
      const vizW = 460;
      const vizH = 86;
      const x0 = 40;
      const barW = 380;
      const scale = barW / Math.max(0.2, pb);
      const vnW = vn * scale;
      const vbiW = vbi * scale;

      const sSvg = svgEl('svg', {
        class: 'ms-ruler-sub-svg',
        viewBox: `0 0 ${vizW} ${vizH}`,
        width: vizW,
        height: vizH,
      }) as SVGSVGElement;
      // Full interface barrier ruler q*phi_Bn
      sSvg.appendChild(svgEl('rect', { x: x0, y: 18, width: barW, height: 14, rx: 3, fill: roles.electron, opacity: 0.24, stroke: roles.electron, 'stroke-width': 1.2 }));
      const tFull = svgEl('text', { x: x0 + barW * 0.5, y: 13, fill: roles.electron, 'font-size': 11, 'font-weight': 600, 'text-anchor': 'middle' });
      tFull.textContent = `界面势垒 qφ_Bn = ${snap.ms.phiBn.toFixed(3)} eV`;
      sSvg.appendChild(tFull);
      // Subtracted faint reference segment q*V_n (kept visible on left as dashed faint bar)
      sSvg.appendChild(svgEl('rect', { x: x0, y: 44, width: Math.max(4, vnW), height: 14, rx: 3, fill: roles.donor, opacity: 0.16, stroke: roles.donor, 'stroke-width': 1.2, 'stroke-dasharray': '4 3' }));
      const tVn = svgEl('text', { x: x0 + vnW * 0.5, y: 74, fill: roles.donor, 'font-size': 10.5, 'text-anchor': 'middle' });
      tVn.textContent = `减去 qV_n = ${snap.ms.Vn.toFixed(3)} eV`;
      sSvg.appendChild(tVn);
      // Remaining silicon band-bending segment q*V_bi
      sSvg.appendChild(svgEl('rect', { x: x0 + vnW + 2, y: 44, width: Math.max(2, vbiW - 2), height: 14, rx: 3, fill: roles.field, opacity: 0.72 }));
      const tVbi = svgEl('text', { x: x0 + vnW + vbiW * 0.5, y: 74, fill: theme.inkCss, 'font-size': 10.5, 'font-weight': 600, 'text-anchor': 'middle' });
      tVbi.textContent = `剩余 qV_bi = ${snap.ms.Vbi.toFixed(3)} eV`;
      sSvg.appendChild(tVbi);
      msRulerViz = sSvg;
    }

    if (showThumb && this.prevEquationClone) {
      nextNodes.push(metaTop);
      if (msRulerViz) nextNodes.push(msRulerViz);
      nextNodes.push(this.prevEquationClone, eqEl, whisper, controls);
    } else {
      nextNodes.push(metaTop);
      if (msRulerViz) nextNodes.push(msRulerViz);
      nextNodes.push(eqEl, whisper, controls);
    }
    stageEl.replaceChildren(...nextNodes);

    if (this.theoremChipEl && this.theoremChipEl.isConnected) {
      this.theoremChipEl.remove();
      this.theoremChipEl = null;
    }
    this.mountTheoremChip(step, state, snap, width, height);

    if (this.activeSymbolId) {
      this.updateSymbolWhisper(this.activeSymbolId, snap, state);
    }

    // Bottom 6-Bridge Cross-Module Knowledge Network Bar (updated in place without wiping root)
    if (!this.bridgeBarEl || !this.bridgeBarEl.isConnected) {
      const bw = document.createElement('div');
      bw.className = 'ouro-bridge-bar';
      this.bridgeBarEl = bw;
      this.root.appendChild(bw);
    }
    const bridgeWrap = this.bridgeBarEl;
    const bridgeChildren: Node[] = [];
    const pillsRow = document.createElement('div');
    pillsRow.className = 'ouro-bridge-pills';

    for (const br of CORE_KNOWLEDGE_BRIDGES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `ouro-bridge-pill${this.activeBridgeId === br.id ? ' active' : ''}`;
      b.dataset.bridgeId = br.id;
      const nameSpan = document.createElement('span');
      nameSpan.className = 'ouro-bridge-name';
      nameSpan.textContent = br.name;
      const mathSpan = document.createElement('span');
      mathSpan.style.color = getRoleColors(state.lampOn)[br.role];
      renderFormulaHTML(br.latex, mathSpan);
      b.append(nameSpan, mathSpan);
      guardFormulaButton(b);
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        this.activeBridgeId = this.activeBridgeId === br.id ? null : br.id;
        this.renderRingSvg(state, width, height);
        this.mountUI(state, snap, width, height);
      });
      pillsRow.appendChild(b);
    }
    bridgeChildren.push(pillsRow);

    if (this.activeBridgeId) {
      const activeBr = CORE_KNOWLEDGE_BRIDGES.find((b) => b.id === this.activeBridgeId);
      if (activeBr) {
        const detail = document.createElement('div');
        detail.className = 'ouro-bridge-detail';
        const txt = document.createElement('span');
        renderRichText(txt, activeBr.summary);
        detail.appendChild(txt);
        const jumps = document.createElement('span');
        jumps.className = 'ouro-bridge-jumps';
        for (const sid of activeBr.stages) {
          const cfg = getStageConfig(sid);
          const jb = document.createElement('button');
          jb.type = 'button';
          jb.className = `ouro-bridge-jump${sid === state.stage ? ' current' : ''}`;
          jb.textContent = `${cfg.num} ${cfg.shortTitle.split(/[·（]/)[0].trim()}`;
          jb.addEventListener('click', (e) => {
            e.stopPropagation();
            const tgt = activeBr.targets[sid];
            if (this.callbacks.onJumpWithContext) {
              this.callbacks.onJumpWithContext(
                sid,
                `${getStageConfig(state.stage).num} · 桥梁「${activeBr.name}」`,
                {
                  trackIndex: this.activeTrackIdx,
                  stepIndex: this.activeStepIdx,
                  expandedSymbols: [...this.sideExpanded],
                },
                tgt ? { trackId: tgt.trackId, stepId: tgt.stepId } : undefined
              );
            } else {
              this.callbacks.onSelectStage(sid);
            }
          });
          jumps.appendChild(jb);
        }
        detail.appendChild(jumps);
        bridgeChildren.push(detail);
      }
    }
    bridgeWrap.replaceChildren(...bridgeChildren);

    // Draw flowing SVG particle gesture guides after layout AND re-sync after FLIP finishes (~380ms)
    if (this.gestureRefreshTimer !== null) {
      window.clearTimeout(this.gestureRefreshTimer);
      this.gestureRefreshTimer = null;
    }
    requestAnimationFrame(() => this.renderGestureGuides(step, state, width, height));
    this.gestureRefreshTimer = window.setTimeout(() => {
      this.gestureRefreshTimer = null;
      if (!this.root.classList.contains('hidden')) {
        this.renderGestureGuides(step, state, width, height);
      }
    }, 390);
  }

  render(state: AppState, snap: PhysicsSnapshot, width: number, height: number): void {
    const visible = state.zoomScale < 0.32;
    this.root.classList.toggle('hidden', !visible);
    if (!visible) return;

    const stageChanged = this.activeStage !== state.stage;
    if (stageChanged) {
      this.cancelInFlightAnimations();
      this.prevEquationClone = null;
      this.prevEquationLatexKeys.clear();
      this.activeStage = state.stage;
      this.activeTrackIdx = 0;
      this.activeStepIdx = 0;
      this.activeSymbolId = null;
      this.sideExpanded.clear();
    }

    // Consume one-shot direct track/step/expandedSymbols target (from 6-Bridge jumps, Director cues, or history stack restore!)
    if (
      state.targetTrackIndex !== null ||
      state.targetStepIndex !== null ||
      state.targetExpandedSymbols !== null
    ) {
      const spec = getTactileSpec(state.stage);
      const tIdx = Math.max(0, Math.min(spec.tracks.length - 1, state.targetTrackIndex ?? this.activeTrackIdx));
      const tr = spec.tracks[tIdx];
      const sIdx = Math.max(0, Math.min(tr.steps.length - 1, state.targetStepIndex ?? 0));
      const stepChanged = tIdx !== this.activeTrackIdx || sIdx !== this.activeStepIdx;
      const shouldFlip = stepChanged && !stageChanged;
      const prevRects = shouldFlip ? this.captureRects() : null;
      if (shouldFlip) this.capturePrevEquationSnapshot();
      this.activeTrackIdx = tIdx;
      this.activeStepIdx = sIdx;
      if (state.targetExpandedSymbols !== null) {
        this.sideExpanded = new Set(state.targetExpandedSymbols);
      }
      this.callbacks.onConsumePendingTarget?.();
      if (prevRects) {
        this.mountUI(state, snap, width, height);
        this.runFlipFrom(prevRects, Boolean(state.reducedMotion));
        return;
      }
    }

    const mountKey = `${state.stage}:${this.activeTrackIdx}:${this.activeStepIdx}:${state.lampOn ? 'L' : 'D'}:${width}x${height}`;
    if (this.lastMountKey !== mountKey || !this.stageEl) {
      this.mountUI(state, snap, width, height);
      return;
    }

    const step = this.getCurrentStep(state.stage);
    if (this.liveReadoutEl && step.liveReadout) {
      const nextHtml = step.liveReadout(snap);
      if (this.liveReadoutEl.dataset.raw !== nextHtml) {
        this.liveReadoutEl.dataset.raw = nextHtml;
        renderRichText(this.liveReadoutEl, nextHtml);
      }
    }
  }
}
