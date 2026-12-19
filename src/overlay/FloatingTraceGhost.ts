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
  private dragging = false;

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
    const padL = 24;
    const padR = 10;
    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left - padL) / Math.max(20, rect.width - padL - padR)));
    const [x0, x1] = this.activeXRange;
    const v = x0 + frac * (x1 - x0);
    this.onBiasChange(this.activeParamKey, Number(v.toFixed(2)) as never);
  }

  render(snap: PhysicsSnapshot, visible: boolean): boolean {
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
    if (!visible || !showForStage || snap.contact.progress < 0.7) {
      return false;
    }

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

    if (snap.stage === 'doping') {
      this.activeParamKey = 'T';
      this.activeXRange = [55, 750];
      const pts = snap.tempCurve.map((p) => ({ x: p.T, y: p.log10Maj }));
      const curLog = Math.log10(Math.max(1e6, snap.eq.Nd >= snap.eq.Na ? snap.eq.n0 : snap.eq.p0));
      drawCurve(pts, snap.eq.T, curLog, roles.electron, '三大温区 log₁₀n(T)');
      // Overlay intrinsic n_i(T) dashed line
      const ys = snap.tempCurve.flatMap((p) => [p.log10Maj, p.log10Ni]);
      const y0 = Math.min(...ys);
      const y1 = Math.max(...ys);
      const tx = (x: number) => padL + ((x - 55) / (750 - 55)) * pw;
      const ty = (y: number) => padT + ph - ((y - y0) / Math.max(0.5, y1 - y0)) * ph;
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = roles.fermi;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      snap.tempCurve.forEach((p, i) => (i === 0 ? ctx.moveTo(tx(p.T), ty(p.log10Ni)) : ctx.lineTo(tx(p.T), ty(p.log10Ni))));
      ctx.stroke();
      ctx.restore();
    } else if (snap.stage === 'drift') {
      this.activeParamKey = 'Eext';
      this.activeXRange = [0, 25000];
      const pts = snap.drift.vdSweep.map((p) => ({ x: p.E_kVcm * 1e3, y: p.vd_1e6cms }));
      drawCurve(pts, Math.abs(snap.drift.Efield_Vcm), snap.drift.vd_cms / 1e6, roles.field, '漂移速度饱和 v_d-ℰ');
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
