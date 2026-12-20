import type { PhysicsSnapshot } from '../physics/snapshot';
import type { AppParams } from '../state/types';
import { getRoleColors, getThemeTokens } from '../theme/palette';

/**
 * Minimal, borderless floating I-V / C-V trace ghost tucked unobtrusively
 * into the lower-right sky space. Shows the operating point tracing across
 * the curve as the user drags 3D electrode handles, and supports direct dragging.
 */
export interface TraceGhostLayout {
  waferBounds: { left: number; right: number; top: number; bottom: number };
  viewportW: number;
  viewportH: number;
}

export class FloatingTraceGhost {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private onBiasChange: <K extends keyof AppParams>(key: K, val: AppParams[K]) => void;
  private activeParamKey: keyof AppParams | null = null;
  private activeXRange: [number, number] = [0, 5];
  private activePadL = 24;
  private activePadR = 10;
  private dragging = false;
  private dopingView: 'conc' | 'ion' = 'conc';
  private dopingCurves = { n0: true, p0: true, ni: true };
  private dopingToolbarEl: HTMLElement | null = null;
  private fetChartMode: 'output' | 'transfer' = 'output';
  private fetToolbarEl: HTMLElement | null = null;
  private lastSnap: PhysicsSnapshot | null = null;
  
  private lastDockPos: { left: number; top: number } | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    onBiasChange: <K extends keyof AppParams>(key: K, val: AppParams[K]) => void
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D context unavailable for FloatingTraceGhost');
    this.ctx = ctx;
    this.onBiasChange = onBiasChange;

    this.canvas.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (!this.activeParamKey) return;
      this.dragging = true;
      this.applyDrag(e);
    });
    window.addEventListener('pointermove', (e) => {
      if (this.dragging) this.applyDrag(e);
    });
    window.addEventListener('pointerup', () => {
      this.dragging = false;
    });
  }

  private applyDrag(e: PointerEvent): void {
    if (!this.activeParamKey) return;
    const rect = this.canvas.getBoundingClientRect();
    const scale = rect.width / (this.lastSnap?.stage === "doping" ? 276 : 256);
    const padL = this.activePadL*scale;
    const padR = this.activePadR*scale;
    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left - padL) / Math.max(20, rect.width - padL - padR)));
    const [x0, x1] = this.activeXRange;
    const rawV = x0 + frac * (x1 - x0);
    const v =
      this.activeParamKey === 'Eext' && (this.lastSnap?.drift.Efield_Vcm ?? 0) < 0 ? -rawV : rawV;
    this.onBiasChange(this.activeParamKey, Number(v.toFixed(2)) as never);
  }

  private ensureFetToolbar(): HTMLElement {
    if (this.fetToolbarEl) return this.fetToolbarEl;
    const wrap = this.canvas.parentElement;
    const bar = document.createElement('div');
    bar.className = 'doping-ghost-toolbar hidden';
    const mkBtn = (mode: 'output' | 'transfer', label: string) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'dg-btn';
      b.dataset.fetMode = mode;
      b.textContent = label;
      b.addEventListener('pointerdown', (e) => e.stopPropagation());
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        this.fetChartMode = mode;
        if (this.lastSnap) this.render(this.lastSnap, true);
      });
      return b;
    };
    bar.append(mkBtn('output', '输出 Iᴅ–Vᴅꜱ'), mkBtn('transfer', '转移 Iᴅ–Vɢꜱ'));
    wrap?.insertBefore(bar, this.canvas);
    this.fetToolbarEl = bar;
    return bar;
  }

  private renderAxisTicks(
    ctx: CanvasRenderingContext2D,
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    xUnit: string,
    yUnit: string,
    padL: number,
    padT: number,
    w: number,
    h: number,
    padR: number,
    padB: number,
    mutedCss: string
  ): void {
    const fmtTick = (v: number) => Math.abs(v)>9999 ? v.toExponential(0) : Math.abs(v)<0.005 ? "0" : (Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(0)}k` : Math.abs(v) >= 10 ? v.toFixed(0) : Math.abs(v) >= 1 ? v.toFixed(1) : v.toFixed(2));
    ctx.save();
    ctx.font = '7.6px system-ui, sans-serif';
    ctx.fillStyle = mutedCss;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillText(fmtTick(x0), padL, h - padB + 2);
    ctx.textAlign = 'right';
    ctx.fillText(`${fmtTick(x1)}${xUnit}`, w - padR, h - padB + 2);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    ctx.fillText(fmtTick(y1), padL - 2, padT + 4);
    ctx.fillText(`${fmtTick(y0)}`, padL - 2, h - padB - 2);
    if (yUnit) {
      ctx.textAlign = 'left';
      ctx.fillText(yUnit, 2, padT + (h - padT - padB) * 0.5);
    }
    ctx.restore();
  }

  private ensureDopingToolbar(): HTMLElement {
    if (this.dopingToolbarEl) return this.dopingToolbarEl;
    const wrap = this.canvas.parentElement;
    const bar = document.createElement('div');
    bar.className = 'doping-ghost-toolbar hidden';

    const makeBtn = (label: string, attrs: Record<string, string>, onClick: () => void) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'dg-btn';
      b.textContent = label;
      for (const [k, v] of Object.entries(attrs)) b.dataset[k] = v;
      b.addEventListener('pointerdown', (e) => e.stopPropagation());
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        onClick();
        if (this.lastSnap) this.render(this.lastSnap, true);
      });
      return b;
    };

    const viewGrp = document.createElement('span');
    viewGrp.className = 'dg-group';
    viewGrp.append(
      makeBtn('浓度', { dopingView: 'conc' }, () => {
        this.dopingView = 'conc';
      }),
      makeBtn('电离率 η%', { dopingView: 'ion' }, () => {
        this.dopingView = 'ion';
      })
    );

    const curveGrp = document.createElement('span');
    curveGrp.className = 'dg-group dg-curves';
    const toggleCurve = (key: 'n0' | 'p0' | 'ni') => {
      const next = !this.dopingCurves[key];
      const activeCount = Number(this.dopingCurves.n0) + Number(this.dopingCurves.p0) + Number(this.dopingCurves.ni);
      if (!next && activeCount <= 1) return; // keep at least 1 curve visible
      this.dopingCurves[key] = next;
    };
    curveGrp.append(
      makeBtn('n₀', { dopingCurve: 'n0' }, () => toggleCurve('n0')),
      makeBtn('p₀', { dopingCurve: 'p0' }, () => toggleCurve('p0')),
      makeBtn('nᵢ', { dopingCurve: 'ni' }, () => toggleCurve('ni'))
    );

    bar.append(viewGrp, curveGrp);
    wrap?.appendChild(bar);
    this.dopingToolbarEl = bar;
    return bar;
  }

  private renderDopingGhost(snap: PhysicsSnapshot, visible: boolean): boolean {
    const bar = this.ensureDopingToolbar();
    if (!visible) {
      bar.classList.add('hidden');
      return false;
    }
    bar.classList.remove('hidden');
    bar.querySelectorAll<HTMLButtonElement>('[data-doping-view]').forEach((b) => {
      b.classList.toggle('active', b.dataset.dopingView === this.dopingView);
    });
    const curvesGrp = bar.querySelector('.dg-curves') as HTMLElement | null;
    if (curvesGrp) curvesGrp.style.display = this.dopingView === 'conc' ? 'inline-flex' : 'none';
    const roles = getRoleColors(snap.photo.lampOn);
    const theme = getThemeTokens(snap.photo.lampOn);
    const curveColors = { n0: roles.electron, p0: roles.hole, ni: roles.fermi };
    bar.querySelectorAll<HTMLButtonElement>('[data-doping-curve]').forEach((b) => {
      const k = b.dataset.dopingCurve as 'n0' | 'p0' | 'ni';
      const on = this.dopingCurves[k];
      b.classList.toggle('active', on);
      b.style.color = on ? curveColors[k] : theme.mutedCss;
    });

    this.activeParamKey = 'T';
    this.activeXRange = [50, 720];
    this.activePadL = 38;
    this.activePadR = 12;

    const dpr = Math.min(Math.max(1.5,window.devicePixelRatio || 1), 2);
    const w = 276;
    const h = 166;
    if (this.canvas.width !== w * dpr || this.canvas.height !== h * dpr) {
      this.canvas.width = w * dpr;
      this.canvas.height = h * dpr;
    }
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;

    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const padL = this.activePadL;
    const padR = this.activePadR;
    const padT = 24;
    const padB = 28;
    const pw = w - padL - padR;
    const ph = h - padT - padB;
    const tMin = 50;
    const tMax = 720;
    const tx = (T: number) => padL + ((T - tMin) / (tMax - tMin)) * pw;

    // Axes & faint grid
    const axisCol = theme.lampOn ? 'rgba(30, 32, 38, 0.28)' : 'rgba(236, 230, 216, 0.24)';
    const gridCol = theme.lampOn ? 'rgba(30, 32, 38, 0.08)' : 'rgba(236, 230, 216, 0.08)';
    ctx.strokeStyle = axisCol;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, padT);
    ctx.lineTo(padL, h - padB);
    ctx.lineTo(w - padR, h - padB);
    ctx.stroke();

    // X-axis ticks (K)
    ctx.fillStyle = theme.mutedCss;
    ctx.font = '9.2px system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (const tickT of [100, 300, 500, 700]) {
      const gx = tx(tickT);
      ctx.strokeStyle = gridCol;
      ctx.beginPath();
      ctx.moveTo(gx, padT);
      ctx.lineTo(gx, h - padB);
      ctx.stroke();
      ctx.fillText(String(tickT), gx, h - padB + 11);
    }
    ctx.fillStyle = theme.inkCss;
    ctx.font = '9.5px system-ui, sans-serif';
    ctx.fillText('温度 T (K)', padL + pw * 0.5, h - 4);

    // Current T cursor hairline
    const curX = Math.max(padL, Math.min(w - padR, tx(snap.eq.T)));
    ctx.save();
    ctx.setLineDash([2, 2]);
    ctx.strokeStyle = theme.lampOn ? 'rgba(38, 37, 34, 0.35)' : 'rgba(221, 215, 204, 0.32)';
    ctx.beginPath();
    ctx.moveTo(curX, padT);
    ctx.lineTo(curX, h - padB);
    ctx.stroke();
    ctx.restore();

    if (this.dopingView === 'ion') {
      // Auxiliary ionization fraction view (strictly separate 0%..100% dimension)
      const ty = (pct: number) => padT + ph - (pct / 100) * ph;
      ctx.textAlign = 'right';
      ctx.font = '9.2px system-ui, sans-serif';
      for (const p of [0, 50, 100]) {
        const gy = ty(p);
        ctx.strokeStyle = gridCol;
        ctx.beginPath();
        ctx.moveTo(padL, gy);
        ctx.lineTo(w - padR, gy);
        ctx.stroke();
        ctx.fillStyle = theme.mutedCss;
        ctx.fillText(`${p}%`, padL - 4, gy + 3);
      }

      ctx.textAlign = 'left';
      ctx.fillStyle = theme.inkCss;
      ctx.font = '10px system-ui, sans-serif';
      const hasD = snap.eq.Nd > 0;
      const hasA = snap.eq.Na > 0;
      const ionHead = hasA && !hasD
        ? `受主电离率 η_A = ${(snap.eq.ionRatioA * 100).toFixed(1)}% (${snap.eq.T.toFixed(0)} K)`
        : hasD && !hasA
          ? `施主电离率 η_D = ${(snap.eq.ionRatioD * 100).toFixed(1)}% (${snap.eq.T.toFixed(0)} K)`
          : hasD && hasA
            ? `η_D=${(snap.eq.ionRatioD * 100).toFixed(1)}% · η_A=${(snap.eq.ionRatioA * 100).toFixed(1)}%`
            : '本征硅无浅杂质电离率';
      ctx.fillText(ionHead, padL, 14);

      if (hasD) {
        ctx.strokeStyle = roles.donor;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        snap.tempCurve.forEach((pt, i) => {
          const y = ty(pt.ionRatioD * 100);
          i === 0 ? ctx.moveTo(tx(pt.T), y) : ctx.lineTo(tx(pt.T), y);
        });
        ctx.stroke();
        ctx.fillStyle = roles.donor;
        ctx.beginPath();
        ctx.arc(curX, ty(snap.eq.ionRatioD * 100), 3.6, 0, Math.PI * 2);
        ctx.fill();
      }
      if (hasA) {
        ctx.strokeStyle = roles.acceptor;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        snap.tempCurve.forEach((pt, i) => {
          const y = ty(pt.ionRatioA * 100);
          i === 0 ? ctx.moveTo(tx(pt.T), y) : ctx.lineTo(tx(pt.T), y);
        });
        ctx.stroke();
        ctx.fillStyle = roles.acceptor;
        ctx.beginPath();
        ctx.arc(curX, ty(snap.eq.ionRatioA * 100), 3.6, 0, Math.PI * 2);
        ctx.fill();
      }
      return true;
    }

    // Concentration view: log10(c / cm^-3) with independent n0, p0, ni toggles
    const isP = snap.eq.materialType === 'p';
    const yMin = 2;
    const yMax = Math.max(19, Math.ceil(Math.max(Math.log10(Math.max(1e15, snap.eq.Nd, snap.eq.Na)) + 1.5, 19)));
    const ty = (lv: number) => padT + ph - ((Math.max(yMin, Math.min(yMax, lv)) - yMin) / (yMax - yMin)) * ph;

    ctx.textAlign = 'right';
    ctx.font = '9.2px system-ui, sans-serif';
    for (const tick of [4, 8, 12, 16, 20]) {
      if (tick > yMax) continue;
      const gy = ty(tick);
      ctx.strokeStyle = gridCol;
      ctx.beginPath();
      ctx.moveTo(padL, gy);
      ctx.lineTo(w - padR, gy);
      ctx.stroke();
      ctx.fillStyle = theme.mutedCss;
      ctx.fillText(String(tick), padL - 4, gy + 3);
    }

    // Header showing active majority carrier and explicit unit
    ctx.textAlign = 'left';
    ctx.fillStyle = theme.inkCss;
    ctx.font = '9.8px system-ui, sans-serif';
    const headStr = isP
      ? `log₁₀ c (cm⁻³) · p₀=${snap.eq.p0.toExponential(2)}`
      : snap.eq.materialType === 'n'
        ? `log₁₀ c (cm⁻³) · n₀=${snap.eq.n0.toExponential(2)}`
        : `log₁₀ c (cm⁻³) · nᵢ=${snap.eq.ni.toExponential(2)}`;
    ctx.fillText(headStr, padL - 28, 14);

    ctx.save();
    ctx.beginPath();
    ctx.rect(padL, padT, pw, ph);
    ctx.clip();

    const plotSeries = (
      vals: (p: typeof snap.tempCurve[number]) => number,
      color: string,
      width: number,
      dashed = false,
      alpha = 1
    ) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      if (dashed) ctx.setLineDash([4, 3]);
      ctx.beginPath();
      let started = false;
      for (const pt of snap.tempCurve) {
        const v = vals(pt);
        if (!Number.isFinite(v)) continue;
        const px = tx(pt.T);
        const py = ty(v);
        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
      }
      ctx.stroke();
      ctx.restore();
    };

    if (this.dopingCurves.ni) {
      plotSeries((p) => p.log10Ni, roles.fermi, 1.35, true, 0.88);
    }
    if (this.dopingCurves.n0) {
      plotSeries((p) => p.log10N, roles.electron, isP ? 1.25 : 2.3, false, isP ? 0.65 : 1.0);
    }
    if (this.dopingCurves.p0) {
      plotSeries((p) => p.log10P, roles.hole, isP ? 2.3 : 1.25, false, isP ? 1.0 : 0.65);
    }
    ctx.restore();

    // Operating point dots at live T
    const drawDot = (val: number, color: string, r: number) => {
      const lv = Math.log10(Math.max(1e-2, val));
      if (lv < yMin) return;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(curX, ty(lv), r, 0, Math.PI * 2);
      ctx.fill();
    };
    if (this.dopingCurves.ni) drawDot(snap.eq.ni, roles.fermi, 2.5);
    if (this.dopingCurves.n0) drawDot(snap.eq.n0, roles.electron, isP ? 2.6 : 4.0);
    if (this.dopingCurves.p0) drawDot(snap.eq.p0, roles.hole, isP ? 4.0 : 2.6);

    return true;
  }

  private applyAdaptivePlacement(layout?: TraceGhostLayout): void {
    const wrap = this.canvas.parentElement;
    if (!wrap || !layout) return;
    const vw = layout.viewportW;
    const vh = layout.viewportH;
    const wide=vw-layout.waferBounds.right>315 && vw>990;
    wrap.dataset.dockMode=wide?'right':'top';
    const width=Math.min(276,Math.max(182,vw*.184),vw-36);
    wrap.style.width=width+'px';wrap.style.right='auto';wrap.style.bottom='auto';
    const targetLeft=Math.round(vw-width-Math.min(52,vw*.04));
    const targetTop=Math.round(wide ? Math.min(vh-220,Math.max(94,vh*.29)) : (vh>650?84:52));
    if(this.lastDockPos && targetLeft===this.lastDockPos.left && targetTop===this.lastDockPos.top && wrap.style.left) return;
    this.lastDockPos = { left: targetLeft, top: targetTop };
    wrap.style.left = `${targetLeft}px`;
    wrap.style.top = `${targetTop}px`;
  }

  render(snap: PhysicsSnapshot, visible: boolean, layout?: TraceGhostLayout): boolean {
    this.lastSnap = snap;
    const showForStage = Boolean(
      snap.stage === 'doping' ||
        snap.stage === 'drift' ||
        snap.stage === 'recombination' ||
        snap.solar ||
        snap.pn ||
        snap.bjt ||
        snap.ms ||
        snap.fet ||
        snap.mos ||
        snap.mosfet
    );
    if (snap.stage !== 'doping' && this.dopingToolbarEl) {
      this.dopingToolbarEl.classList.add('hidden');
    }
    if (!visible || !showForStage || snap.contact.progress < 0.7) {
      return false;
    }
    this.applyAdaptivePlacement(layout);

    const isFetStage = snap.stage === 'jfet' || snap.stage === 'mesfet' || snap.stage === 'mosfet';
    if (this.fetToolbarEl) {
      this.fetToolbarEl.classList.toggle('hidden', !visible || !isFetStage);
    } else if (isFetStage && visible) {
      this.ensureFetToolbar().classList.remove('hidden');
    }
    if (this.fetToolbarEl && isFetStage) {
      this.fetToolbarEl.querySelectorAll<HTMLButtonElement>('button[data-fet-mode]').forEach((b) => {
        b.classList.toggle('active', b.dataset.fetMode === this.fetChartMode);
      });
    }

    if (snap.stage === 'doping') {
      return this.renderDopingGhost(snap, visible);
    }

    this.activePadL = 34;
    this.activePadR = 10;
    this.canvas.style.width = '';
    this.canvas.style.height = '';

    const theme = getThemeTokens(snap.photo.lampOn);
    const roles = getRoleColors(snap.photo.lampOn);
    const dpr = Math.min(Math.max(1.5,window.devicePixelRatio || 1), 2);
    const w = 256;
    const h = 134;
    if (this.canvas.width !== w * dpr || this.canvas.height !== h * dpr) {
      this.canvas.width = w * dpr;
      this.canvas.height = h * dpr;
    }

    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const padL = 34;
    const padR = 10;
    const padT = 18;
    const padB = 16;
    const pw = w - padL - padR;
    const ph = h - padT - padB;

    // Faint axis
    ctx.strokeStyle = theme.lampOn ? 'rgba(30, 32, 38, 0.24)' : 'rgba(236, 230, 216, 0.2)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, padT);
    ctx.lineTo(padL, h - padB);
    ctx.lineTo(w - padR, h - padB);
    ctx.stroke();

    const drawCurve = (
      pts: { x: number; y: number }[],
      curX: number,
      curY: number,
      color: string,
      title: string
    ) => {
      const x0 = pts[0].x;
      const x1 = pts[pts.length - 1].x;
      const ys = [...pts.map((p) => p.y), curY];
      let y0 = Math.min(...ys);
      let y1 = Math.max(...ys);
      if (Math.abs(y1 - y0) < 1e-6) {
        y0 -= 1;
        y1 += 1;
      }
      const tx = (x: number) => padL + ((x - x0) / Math.max(1e-6, x1 - x0)) * pw;
      const ty = (y: number) => padT + ph - ((y - y0) / (y1 - y0)) * ph;

      ctx.strokeStyle = color;
      ctx.lineWidth = 1.45;
      ctx.beginPath();
      pts.forEach((p, i) => (i === 0 ? ctx.moveTo(tx(p.x), ty(p.y)) : ctx.lineTo(tx(p.x), ty(p.y))));
      ctx.stroke();

      const ox = Math.max(padL, Math.min(w - padR, tx(curX)));
      const oy = Math.max(padT, Math.min(padT + ph, ty(curY)));
      ctx.save();
      ctx.strokeStyle=color;
      ctx.setLineDash([2,4]);ctx.globalAlpha=.5;ctx.lineWidth=.85;
      ctx.beginPath();ctx.moveTo(padL,oy);ctx.lineTo(ox,oy);ctx.lineTo(ox,h-padB);ctx.stroke();
      ctx.restore();
      ctx.fillStyle = theme.inkCss;
      ctx.beginPath();
      ctx.arc(ox, oy, 3, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = theme.inkCss;
      ctx.textBaseline = 'alphabetic';
      ctx.textAlign = 'left';
      let cursorX = padL;
      const baseFont = '10.5px system-ui, sans-serif';
      const subFont = '7.8px system-ui, sans-serif';
      const tokenRe = /([A-Za-z0-9\u0391-\u03C9\u2130]+)_(\{([^}]+)\}|([A-Za-z0-9]+))/g;
      let lastIdx = 0;
      let match: RegExpExecArray | null;
      while ((match = tokenRe.exec(title)) !== null) {
        if (match.index > lastIdx) {
          const pre = title.slice(lastIdx, match.index);
          ctx.font = baseFont;
          ctx.fillText(pre, cursorX, 11);
          cursorX += ctx.measureText(pre).width;
        }
        const stem = match[1];
        const sub = match[3] ?? match[4];
        ctx.font = baseFont;
        ctx.fillText(stem, cursorX, 11);
        cursorX += ctx.measureText(stem).width;
        ctx.font = subFont;
        ctx.fillText(sub, cursorX + 0.4, 13.5);
        cursorX += ctx.measureText(sub).width + 0.8;
        lastIdx = tokenRe.lastIndex;
      }
      ctx.font = baseFont;
      if (lastIdx < title.length) {
        ctx.font = baseFont;
        ctx.fillText(title.slice(lastIdx), cursorX, 11);
      }
      this.renderAxisTicks(ctx, x0, x1, y0, y1, '', '', padL, padT, w, h, padR, padB, theme.mutedCss);
    };

    if (snap.stage === 'drift') {
      this.activeParamKey = 'Eext';
      this.activeXRange = [0, 25000];
      const pts = snap.drift.vdSweep.map((p) => ({ x: p.E_kVcm * 1e3, y: p.vd_1e6cms }));
      drawCurve(pts, Math.abs(snap.drift.Efield_Vcm), snap.drift.vd_cms / 1e6, roles.field, '漂移速率 (10⁶ cm/s)  ·  电场 (V/cm)');
      const ysAll = [...pts.map((p) => p.y), snap.drift.vd_cms / 1e6, snap.drift.vsat_cms / 1e6];
      const yMinD = Math.min(...pts.map((p) => p.y), 0);
      const yMaxD = Math.max(1e-3, ...ysAll);
      const txD = (x: number) => padL + (x / 25000) * pw;
      const tyD = (y: number) => padT + ph - ((y - yMinD) / Math.max(1e-3, yMaxD - yMinD)) * ph;

      // Dashed weak-field linear tangent v = mu_0 * E
      const mu0Slope = snap.drift.mu0N / 1e6; // (10^6 cm/s) / (V/cm)
      const eTanEnd = Math.min(25000, yMaxD / Math.max(1e-9, mu0Slope));
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = roles.donor;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(txD(0), tyD(0));
      ctx.lineTo(txD(eTanEnd), tyD(mu0Slope * eTanEnd));
      ctx.stroke();
      ctx.fillStyle = roles.donor;
      ctx.font = '8px system-ui, sans-serif';
      ctx.fillText('μ₀切线', Math.min(w - padR - 26, txD(eTanEnd * 0.62)), Math.max(padT + 9, tyD(mu0Slope * eTanEnd * 0.62) - 3));
      ctx.restore();

      // Origin-to-operating-point secant line mu_eff
      const eAbs = Math.abs(snap.drift.Efield_Vcm);
      if (eAbs > 200) {
        ctx.save();
        ctx.strokeStyle = roles.electron;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(txD(0), tyD(0));
        ctx.lineTo(txD(eAbs), tyD(snap.drift.vd_cms / 1e6));
        ctx.stroke();
        ctx.fillStyle = roles.electron;
        ctx.font = '8px system-ui, sans-serif';
        ctx.fillText('μ_eff割线', txD(eAbs * 0.5) + 3, Math.min(h - padB - 6, tyD((snap.drift.vd_cms / 1e6) * 0.5) + 9));
        ctx.restore();
      }

      const ySat = tyD(snap.drift.vsat_cms / 1e6);
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = roles.hole;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(padL, ySat);
      ctx.lineTo(w - padR, ySat);
      ctx.stroke();
      ctx.restore();
    } else if (snap.stage === 'recombination') {
      // Unified Stage V transient / spatial curve with explicit 1/e (36.8%) height guide
      if (snap.recomb.mode === 'spatial') {
        this.activeParamKey = null;
        this.activeXRange = [0, snap.recomb.xMax_um];
        const pts = snap.recomb.spatialCurve.map((p) => ({ x: p.x_um, y: p.deltaC / 1e14 }));
        const probeXUm = ((snap.probe.u + 1) * 0.5) * snap.recomb.xMax_um;
        const probeDC = (snap.recomb.deltaC_live * Math.exp(-probeXUm / Math.max(1e-3, snap.recomb.L_um))) / 1e14;
        drawCurve(
          pts,
          probeXUm,
          probeDC,
          roles.donor,
          `稳态扩散 Δ${snap.recomb.minoritySymbol}(x) (${snap.recomb.lengthSymbol}=${snap.recomb.L_um.toFixed(0)}μm)`
        );
        if (pts.length > 0) {
          const y0 = Math.min(...pts.map((p) => p.y), probeDC);
          const y1 = Math.max(...pts.map((p) => p.y), probeDC);
          const yE = padT + ph - (((pts[0].y * Math.exp(-1)) - y0) / Math.max(1e-6, y1 - y0)) * ph;
          ctx.save();
          ctx.setLineDash([3, 3]);
          ctx.strokeStyle = roles.fermi;
          ctx.beginPath(); ctx.moveTo(padL, yE); ctx.lineTo(w - padR, yE); ctx.stroke();
          ctx.fillStyle = roles.fermi; ctx.font = '7.8px system-ui, sans-serif';
          ctx.fillText('36.8% (1/e)', w - padR - 46, Math.max(padT + 9, yE - 3));
          ctx.restore();
        }
      } else {
        this.activeParamKey = 'recombTime_us';
        this.activeXRange = [0, snap.recomb.timeMax_us];
        const pts = snap.recomb.transientCurve.map((p) => ({ x: p.t_us, y: p.deltaC / 1e14 }));
        drawCurve(
          pts,
          snap.recomb.time_us,
          snap.recomb.deltaC_live / 1e14,
          roles.donor,
          `${snap.recomb.lampOn ? '开灯增长' : '关灯衰减'} Δ${snap.recomb.minoritySymbol}(t) (τ=${snap.recomb.tauEff_us.toFixed(2)}μs)`
        );
        if (!snap.recomb.lampOn && pts.length > 0) {
          const y0 = Math.min(...pts.map((p) => p.y), snap.recomb.deltaC_live / 1e14);
          const y1 = Math.max(...pts.map((p) => p.y), snap.recomb.deltaC_live / 1e14);
          const yE = padT + ph - (((pts[0].y * Math.exp(-1)) - y0) / Math.max(1e-6, y1 - y0)) * ph;
          ctx.save();
          ctx.setLineDash([3, 3]);
          ctx.strokeStyle = roles.fermi;
          ctx.beginPath(); ctx.moveTo(padL, yE); ctx.lineTo(w - padR, yE); ctx.stroke();
          ctx.fillStyle = roles.fermi; ctx.font = '7.8px system-ui, sans-serif';
          ctx.fillText('36.8% (t=τ)', w - padR - 46, Math.max(padT + 9, yE - 3));
          ctx.restore();
        }
      }
    } else if (snap.stage === 'solar' && snap.solar) {
      this.activeParamKey = 'Vbias';
      const pts = snap.solar.ivSweep.map((p) => ({ x: p.V, y: p.J_mAcm2 }));
      const x0 = pts[0].x;
      const x1 = pts[pts.length - 1].x;
      this.activeXRange = [x0, x1];
      const ys = [...pts.map((p) => p.y), snap.solar.J_mAcm2, 0, -snap.solar.Jsc_mAcm2];
      const y0 = Math.min(...ys);
      const y1 = Math.max(...ys);
      const tx = (x: number) => padL + ((x - x0) / Math.max(1e-6, x1 - x0)) * pw;
      const ty = (y: number) => padT + ph - ((y - y0) / Math.max(1e-6, y1 - y0)) * ph;

      // Shaded Maximum Power Rectangle (0 -> Vmp, 0 -> Jmp)
      if (snap.solar.Pmax_mWcm2 > 0) {
        const rx0 = tx(0);
        const rx1 = tx(snap.solar.Vmp_V);
        const ry0 = ty(0);
        const ry1 = ty(snap.solar.Jmp_mAcm2);
        ctx.fillStyle = theme.lampOn ? 'rgba(158, 110, 36, 0.16)' : 'rgba(200, 155, 84, 0.16)';
        ctx.fillRect(Math.min(rx0, rx1), Math.min(ry0, ry1), Math.abs(rx1 - rx0), Math.abs(ry1 - ry0));
      }

      drawCurve(
        pts,
        snap.solar.V,
        snap.solar.J_mAcm2,
        roles.electron,
        `J-V (FF=${(snap.solar.FF * 100).toFixed(1)}% · V_oc=${snap.solar.Voc_V.toFixed(2)}V)`
      );

      // J = 0 axis + V_oc, J_sc, MPP markers
      if (y0 < 0 && y1 > 0) {
        const ty0 = ty(0);
        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = roles.fermi;
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.moveTo(padL, ty0);
        ctx.lineTo(w - padR, ty0);
        ctx.stroke();
        ctx.restore();
      }
      ctx.font = '8.5px system-ui, sans-serif';
      ctx.fillStyle = roles.donor;
      // J_sc dot
      ctx.beginPath(); ctx.arc(tx(0), ty(-snap.solar.Jsc_mAcm2), 2.8, 0, Math.PI * 2); ctx.fill();
      ctx.fillText('Jsc', tx(0) + 4, ty(-snap.solar.Jsc_mAcm2) - 2);
      // V_oc dot
      ctx.beginPath(); ctx.arc(tx(snap.solar.Voc_V), ty(0), 2.8, 0, Math.PI * 2); ctx.fill();
      ctx.fillText('Voc', tx(snap.solar.Voc_V) - 18, ty(0) - 4);
      // MPP dot
      if (snap.solar.Pmax_mWcm2 > 0) {
        ctx.fillStyle = roles.hole;
        ctx.beginPath(); ctx.arc(tx(snap.solar.Vmp_V), ty(snap.solar.Jmp_mAcm2), 3.2, 0, Math.PI * 2); ctx.fill();
        ctx.fillText('MPP', tx(snap.solar.Vmp_V) - 18, ty(snap.solar.Jmp_mAcm2) + 10);
      }
    } else if (snap.pn) {
      this.activeParamKey = 'Vbias';
      const pts = snap.pn.ivSweep.map((p) => ({ x: p.V, y: p.J_mAcm2 }));
      this.activeXRange = [pts[0].x, pts[pts.length - 1].x];
      drawCurve(
        pts,
        snap.pn.V,
        snap.pn.J_mAcm2,
        roles.electron,
        snap.pn.includeRG ? 'J-V (肖克利+势垒RG, mA/cm²)' : 'J (mA/cm²)    ·    偏压 (V)'
      );
    } else if (snap.ms) {
      this.activeParamKey = 'Vbias';
      const maxY = Math.max(25, ...snap.ms.ivSweep.map((p) => Math.abs(p.J_mAcm2)));
      const pts = snap.ms.ivSweep.map((p) => ({ x: p.V, y: Math.max(-maxY, Math.min(maxY, p.J_mAcm2)) }));
      this.activeXRange = [pts[0].x, pts[pts.length - 1].x];
      drawCurve(pts, snap.ms.V, Math.max(-maxY, Math.min(maxY, snap.ms.J_mAcm2)), roles.donor, `M-S J-V (${snap.ms.transportMechanism})`);
    } else if (snap.bjt) {
      this.activeParamKey = 'Vce';
      this.activeXRange = [0, 5];
      // Plot the LIVE I_B active curve so the operating point (Vce, Ic) sits EXACTLY on its own curve!
      const liveCurve = snap.bjt.activeCurve.points.map((p) => ({ x: p.Vce, y: p.Ic_mA }));
      drawCurve(
        liveCurve,
        snap.bjt.Vce,
        snap.bjt.Ic_mA,
        roles.electron,
        `I_C-V_CE (I_B=${snap.bjt.activeCurve.ib_uA.toFixed(1)}μA, β=${snap.bjt.beta.toFixed(0)})`
      );
    } else if (snap.fet) {
      if (this.fetChartMode === 'transfer') {
        const tPts = snap.fet.transferCurve.map((p) => ({ x: p.Vgs, y: p.Id_mA }));
        this.activeParamKey = 'Vgs';
        this.activeXRange = [tPts[0].x, tPts[tPts.length - 1].x];
        drawCurve(
          tPts,
          snap.fet.Vgs,
          snap.fet.Id_mA,
          roles.field,
          `${snap.fet.kind.toUpperCase()} I_D-V_GS (V_DS=${snap.fet.Vds.toFixed(1)}V)`
        );
      } else {
        this.activeParamKey = 'Vds';
        this.activeXRange = [0, 6];
        const livePts = snap.fet.activeOutputCurve.points.map((p) => ({ x: p.Vds, y: p.Id_mA }));
        drawCurve(
          livePts,
          snap.fet.Vds,
          snap.fet.Id_mA,
          roles.field,
          `${snap.fet.kind.toUpperCase()} I_D-V_DS (V_GS=${snap.fet.Vgs.toFixed(2)}V)`
        );
      }
    } else if (snap.stage === 'mos' && snap.mos) {
      this.activeParamKey = 'Vg';
      this.activeXRange = [-3, 4];
      const ptsLF = snap.mos.cvSweep.map((p) => ({ x: p.Vg, y: p.Clf_norm }));
      const ptsHF = snap.mos.cvSweep.map((p) => ({ x: p.Vg, y: p.Chf_norm }));
      // SHARED [0, 1.05] Y-axis and [-3, 4] V X-axis for BOTH LF & HF C-V curves!
      const tx = (x: number) => padL + ((x - (-3)) / 7) * pw;
      const ty = (y: number) => padT + ph - (y / 1.05) * ph;
      ctx.strokeStyle = roles.donor;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ptsLF.forEach((p, i) => (i === 0 ? ctx.moveTo(tx(p.x), ty(p.y)) : ctx.lineTo(tx(p.x), ty(p.y))));
      ctx.stroke();
      ctx.strokeStyle = roles.electron;
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ptsHF.forEach((p, i) => (i === 0 ? ctx.moveTo(tx(p.x), ty(p.y)) : ctx.lineTo(tx(p.x), ty(p.y))));
      ctx.stroke();
      // Operating points on BOTH curves at exact live V_G
      const ox = Math.max(padL, Math.min(w - padR, tx(snap.mos.Vg)));
      ctx.fillStyle = roles.donor;
      ctx.beginPath(); ctx.arc(ox, ty(snap.mos.Clf_norm), 3.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = roles.electron;
      ctx.beginPath(); ctx.arc(ox, ty(snap.mos.Chf_norm), 3.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = theme.inkCss;
      ctx.font = '9.5px system-ui, sans-serif';
      ctx.fillText('C/C_ox · 低频(绿) 高频(琥珀) V_G(V)', padL, 11);
      ctx.font = '8px system-ui, sans-serif';
      ctx.fillStyle = theme.mutedCss;
      ctx.fillText('1.0', 2, ty(1.0) + 3);
      ctx.fillText('0.0', 2, ty(0.0) + 2);
      ctx.fillText('-3V', padL, h - 4);
      ctx.fillText('4V', w - padR - 14, h - 4);
    } else if (snap.mosfet) {
      if (this.fetChartMode === 'transfer') {
        const tPts = snap.mosfet.transferCurve.map((p) => ({ x: p.Vgs, y: p.Id_mA }));
        this.activeParamKey = 'Vgs';
        this.activeXRange = [tPts[0].x, tPts[tPts.length - 1].x];
        drawCurve(
          tPts,
          snap.mosfet.Vgs,
          snap.mosfet.Id_mA,
          roles.electron,
          `I_D-V_GS (固定 V_DS=${snap.mosfet.Vds.toFixed(1)}V, mA)`
        );
      } else {
        this.activeParamKey = 'Vds';
        this.activeXRange = [0, 5];
        const livePts = snap.mosfet.activeOutputCurve.points.map((p) => ({ x: p.Vds, y: p.Id_mA }));
        drawCurve(
          livePts,
          snap.mosfet.Vds,
          snap.mosfet.Id_mA,
          roles.electron,
          `I_D-V_DS (V_GS=${snap.mosfet.Vgs.toFixed(2)}V, mA)`
        );
        ctx.save();
        ctx.globalAlpha = 0.25;
        const ysAll = [...livePts.map((p) => p.y), snap.mosfet.Id_mA];
        const yMax = Math.max(1e-4, ...ysAll);
        const tx = (x: number) => padL + (x / 5) * pw;
        const ty = (y: number) => padT + ph - (Math.min(y, yMax) / yMax) * ph;
        ctx.strokeStyle = roles.electron;
        ctx.lineWidth = 1.0;
        snap.mosfet.idCurves.forEach((c) => {
          ctx.beginPath();
          c.points.forEach((p, i) => (i === 0 ? ctx.moveTo(tx(p.Vds), ty(p.Id_mA)) : ctx.lineTo(tx(p.Vds), ty(p.Id_mA))));
          ctx.stroke();
        });
        ctx.restore();
      }
    }

    return true;
  }
}
