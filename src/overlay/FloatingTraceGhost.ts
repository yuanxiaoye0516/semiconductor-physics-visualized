import type { PhysicsSnapshot } from '../physics/snapshot';
import type { AppParams } from '../state/types';
import { getRoleColors, getThemeTokens } from '../theme/palette';

/**
 * Minimal, borderless floating I-V / C-V trace ghost tucked unobtrusively
 * into the lower-right sky space. Shows the operating point tracing across
 * the curve as the user drags 3D electrode handles, and supports direct dragging.
 */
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
  private lastSnap: PhysicsSnapshot | null = null;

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
    const padL = this.activePadL;
    const padR = this.activePadR;
    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left - padL) / Math.max(20, rect.width - padL - padR)));
    const [x0, x1] = this.activeXRange;
    const rawV = x0 + frac * (x1 - x0);
    const v =
      this.activeParamKey === 'Eext' && (this.lastSnap?.drift.Efield_Vcm ?? 0) < 0 ? -rawV : rawV;
    this.onBiasChange(this.activeParamKey, Number(v.toFixed(2)) as never);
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

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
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

  render(snap: PhysicsSnapshot, visible: boolean): boolean {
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

    if (snap.stage === 'doping') {
      return this.renderDopingGhost(snap, visible);
    }

    this.activePadL = 24;
    this.activePadR = 10;
    this.canvas.style.width = '';
    this.canvas.style.height = '';

    const theme = getThemeTokens(snap.photo.lampOn);
    const roles = getRoleColors(snap.photo.lampOn);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = 212;
    const h = 122;
    if (this.canvas.width !== w * dpr || this.canvas.height !== h * dpr) {
      this.canvas.width = w * dpr;
      this.canvas.height = h * dpr;
    }

    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const padL = 24;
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
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      pts.forEach((p, i) => (i === 0 ? ctx.moveTo(tx(p.x), ty(p.y)) : ctx.lineTo(tx(p.x), ty(p.y))));
      ctx.stroke();

      const ox = Math.max(padL, Math.min(w - padR, tx(curX)));
      const oy = Math.max(padT, Math.min(padT + ph, ty(curY)));
      ctx.fillStyle = theme.inkCss;
      ctx.beginPath();
      ctx.arc(ox, oy, 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = theme.inkCss;
      ctx.textBaseline = 'alphabetic';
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
      if (lastIdx < title.length) {
        ctx.font = baseFont;
        ctx.fillText(title.slice(lastIdx), cursorX, 11);
      }
    };

    if (snap.stage === 'drift') {
      this.activeParamKey = 'Eext';
      this.activeXRange = [0, 25000];
      const pts = snap.drift.vdSweep.map((p) => ({ x: p.E_kVcm * 1e3, y: p.vd_1e6cms }));
      drawCurve(pts, Math.abs(snap.drift.Efield_Vcm), snap.drift.vd_cms / 1e6, roles.field, '漂移速度饱和 |v_n|-|ℰ|');
      // Dashed v_sat ceiling
      const maxY = Math.max(snap.drift.vsat_cms / 1e6, ...pts.map((p) => p.y));
      const ySat = padT + ph - ((snap.drift.vsat_cms / 1e6) / Math.max(1, maxY)) * ph;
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
      this.activeParamKey = 'tauN_us';
      this.activeXRange = [0.2, 5.0];
      const tau = Math.max(0.1, snap.transport.tauN_us);
      const pts: { x: number; y: number }[] = [];
      for (let i = 0; i <= 40; i++) {
        const tNorm = (i / 40) * 4.0;
        const val = snap.photo.lampOn ? 1 - Math.exp(-tNorm / Math.max(0.25, tau)) : Math.exp(-tNorm / Math.max(0.25, tau));
        pts.push({ x: tNorm, y: val });
      }
      drawCurve(pts, Math.min(4, tau), snap.photo.lampOn ? 1 - Math.exp(-1) : Math.exp(-1), roles.donor, snap.photo.lampOn ? '开灯增长 Δn(t)' : '关灯衰减 e^{-t/τ}');
    } else if (snap.stage === 'solar' && snap.solar) {
      this.activeParamKey = 'Vbias';
      const pts = snap.solar.ivSweep.map((p) => ({ x: p.V, y: p.J_mAcm2 }));
      this.activeXRange = [pts[0].x, pts[pts.length - 1].x];
      drawCurve(
        pts,
        snap.solar.V,
        snap.solar.J_mAcm2,
        roles.electron,
        `光伏 J-V (V_oc=${snap.solar.Voc_V.toFixed(2)}V)`
      );
      // Draw horizontal J = 0 line for clear 4th-quadrant reading
      const ys = [...pts.map((p) => p.y), snap.solar.J_mAcm2];
      const y0 = Math.min(...ys);
      const y1 = Math.max(...ys);
      if (y0 < 0 && y1 > 0) {
        const ty0 = padT + ph - ((0 - y0) / Math.max(1e-5, y1 - y0)) * ph;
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
    } else if (snap.pn) {
      this.activeParamKey = 'Vbias';
      const pts = snap.pn.ivSweep.map((p) => ({ x: p.V, y: Math.max(-10, Math.min(80, p.J_mAcm2)) }));
      this.activeXRange = [pts[0].x, pts[pts.length - 1].x];
      drawCurve(
        pts,
        snap.pn.V,
        Math.max(-10, Math.min(80, snap.pn.J_mAcm2)),
        roles.electron,
        snap.photo.lampOn ? 'J-V (光照下移 -J_L)' : 'J-V 轨迹'
      );
    } else if (snap.ms) {
      this.activeParamKey = 'Vbias';
      const maxY = Math.max(25, ...snap.ms.ivSweep.map((p) => Math.abs(p.J_mAcm2)));
      const pts = snap.ms.ivSweep.map((p) => ({ x: p.V, y: Math.max(-maxY, Math.min(maxY, p.J_mAcm2)) }));
      this.activeXRange = [pts[0].x, pts[pts.length - 1].x];
      drawCurve(pts, snap.ms.V, Math.max(-maxY, Math.min(maxY, snap.ms.J_mAcm2)), roles.donor, 'M-S J-V');
    } else if (snap.bjt) {
      this.activeParamKey = 'Vce';
      this.activeXRange = [0, 5];
      const topCurve = snap.bjt.icCurves[snap.bjt.icCurves.length - 1].points.map((p) => ({ x: p.Vce, y: p.Ic_mA }));
      drawCurve(topCurve, snap.bjt.Vce, snap.bjt.Ic_mA, roles.electron, `I_C-V_CE (β=${snap.bjt.beta.toFixed(0)})`);
    } else if (snap.fet) {
      this.activeParamKey = 'Vds';
      this.activeXRange = [0, 6];
      const topCurve = snap.fet.idCurves[0].points.map((p) => ({ x: p.Vds, y: p.Id_mA }));
      drawCurve(topCurve, snap.fet.Vds, snap.fet.Id_mA, roles.field, `${snap.fet.kind.toUpperCase()} I_D-V_DS`);
    } else if (snap.stage === 'mos' && snap.mos) {
      this.activeParamKey = 'Vg';
      this.activeXRange = [-3, 4];
      const ptsLF = snap.mos.cvSweep.map((p) => ({ x: p.Vg, y: p.Clf_norm }));
      const ptsHF = snap.mos.cvSweep.map((p) => ({ x: p.Vg, y: p.Chf_norm }));
      drawCurve(ptsLF, snap.mos.Vg, snap.mos.Clf_norm, roles.donor, '低频 C_LF / 高频 C_HF');
      const tx = (x: number) => padL + ((x - (-3)) / 7) * pw;
      const ty = (y: number) => padT + ph - y * ph;
      ctx.strokeStyle = roles.electron;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ptsHF.forEach((p, i) => (i === 0 ? ctx.moveTo(tx(p.x), ty(p.y)) : ctx.lineTo(tx(p.x), ty(p.y))));
      ctx.stroke();
    } else if (snap.mosfet) {
      this.activeParamKey = 'Vds';
      this.activeXRange = [0, 5];
      const topCurve = snap.mosfet.idCurves[snap.mosfet.idCurves.length - 1].points.map((p) => ({ x: p.Vds, y: p.Id_mA }));
      drawCurve(topCurve, snap.mosfet.Vds, snap.mosfet.Id_mA, roles.electron, `I_D-V_DS`);
    }

    return true;
  }
}
