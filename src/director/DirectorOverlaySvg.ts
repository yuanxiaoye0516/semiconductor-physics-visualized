import type { DirectorOverlayMode } from './DirectorTypes';
import type { PhysicsSnapshot } from '../physics/snapshot';
import { getRoleColors, getThemeTokens } from '../theme/palette';

const SVG_NS = 'http://www.w3.org/2000/svg';

function el<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>
): SVGElementTagNameMap[K] {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    n.setAttribute(k, String(v));
  }
  return n;
}

export function renderDirectorOverlaySvg(
  svg: SVGSVGElement,
  mode: DirectorOverlayMode,
  snap: PhysicsSnapshot,
  localTimeSec: number,
  width: number,
  height: number,
  lampOn: boolean
): void {
  if (mode === 'none' || mode === 'epilogue-return') {
    svg.classList.add('hidden');
    svg.innerHTML = '';
    return;
  }
  svg.classList.remove('hidden');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.innerHTML = '';

  const roles = getRoleColors(lampOn && mode !== 'recomb-trap');
  const theme = getThemeTokens(lampOn && mode !== 'recomb-trap');
  const cx = width * 0.5;
  const cy = height * 0.48;

  if (mode === 'prologue-circuit') {
    const fade = localTimeSec < 5 ? 0.92 : Math.max(0.08, 1 - (localTimeSec - 5) / 4.8);
    const g = el('g', { opacity: fade.toFixed(2) });
    // Simple wire loop entering the silicon block + analog ammeter dial
    const r = Math.min(width, height) * 0.30;
    g.appendChild(
      el('path', {
        d: `M ${cx - r} ${cy} L ${cx - r} ${cy - 92} L ${cx + r} ${cy - 92} L ${cx + r} ${cy}`,
        fill: 'none',
        stroke: roles.lattice,
        'stroke-width': 2.2,
      })
    );
    const dialX = cx;
    const dialY = cy - 92;
    g.appendChild(el('circle', { cx: dialX, cy: dialY, r: 28, fill: 'rgba(18,19,22,0.85)', stroke: roles.fermi, 'stroke-width': 1.8 }));
    // Pointer smoothly deflects from vertical (-90 deg) to +38 deg
    const deflect = -18 + Math.min(1, localTimeSec / 2.2) * 56;
    const rad = ((deflect - 90) * Math.PI) / 180;
    g.appendChild(
      el('line', {
        x1: dialX,
        y1: dialY + 4,
        x2: dialX + Math.cos(rad) * 20,
        y2: dialY + 4 + Math.sin(rad) * 20,
        stroke: roles.electron,
        'stroke-width': 2.2,
      })
    );
    const lbl = el('text', { x: dialX, y: dialY + 18, fill: roles.fermi, 'font-size': 10, 'text-anchor': 'middle' });
    lbl.textContent = 'A';
    g.appendChild(lbl);
    svg.appendChild(g);
  } else if (mode === 'drift-trajectory') {
    // Schematic single-electron parabolic acceleration + sudden scattering deflection
    const pts = [
      [cx + 120, cy - 22],
      [cx + 76, cy - 42],
      [cx + 50, cy + 16],
      [cx + 4, cy - 30],
      [cx - 38, cy + 28],
      [cx - 96, cy - 8],
    ];
    let d = `M ${pts[0][0]} ${pts[0][1]}`;
    for (let i = 1; i < pts.length; i++) {
      d += ` L ${pts[i][0]} ${pts[i][1]}`;
    }
    svg.appendChild(el('path', { d, fill: 'none', stroke: roles.electron, 'stroke-width': 2.2, 'stroke-dasharray': '5 3', opacity: 0.9 }));
    for (let i = 1; i < pts.length - 1; i++) {
      svg.appendChild(el('circle', { cx: pts[i][0], cy: pts[i][1], r: 4.5, fill: roles.hole, opacity: 0.85 }));
    }
    const lbl = el('text', { x: cx, y: cy + 56, fill: theme.inkCss, 'font-size': 11, 'text-anchor': 'middle' });
    lbl.textContent = '单粒子轨迹示意：加速 → 散射偏折 → 再加速';
    svg.appendChild(lbl);
  } else if (mode === 'recomb-trap') {
    // Sequential capture at midgap deep-level trap E_t
    const lx = cx - 90;
    const rx = cx + 90;
    svg.appendChild(el('line', { x1: lx, y1: cy - 52, x2: rx, y2: cy - 52, stroke: roles.electron, 'stroke-width': 2 }));
    svg.appendChild(el('line', { x1: lx, y1: cy + 52, x2: rx, y2: cy + 52, stroke: roles.hole, 'stroke-width': 2 }));
    svg.appendChild(el('line', { x1: lx + 30, y1: cy, x2: rx - 30, y2: cy, stroke: roles.acceptor, 'stroke-width': 2, 'stroke-dasharray': '6 4' }));
    const lblT = el('text', { x: rx - 18, y: cy + 4, fill: roles.acceptor, 'font-size': 11 });
    lblT.textContent = '复合中心';
    const phase = ((localTimeSec-10) % 5) / 5;
    const dotY = cy-52+52*Math.min(1,phase/.32)+52*Math.max(0,Math.min(1,(phase-.55)/.27));
    if(phase<.82)svg.appendChild(el('circle',{cx,cy:cy+52,r:7,fill:'none',stroke:roles.hole,'stroke-width':2}));
    if(phase<.82)svg.appendChild(el('circle', { cx, cy: dotY, r: 5, fill: roles.electron }));
    const stepTxt = el('text', { x: cx, y: cy - 64, fill: theme.inkCss, 'font-size': 11, 'text-anchor': 'middle' });
    stepTxt.textContent = phase < 0.5 ? '缺陷俘获电子' : '电子填入空穴，发生复合';
    svg.append(lblT, stepTxt);
  } else if (mode === 'mesfet-ghost-outline') {
    // Faint dashed JFET PN-gate outline kept behind MESFET metal gate during swap
    svg.appendChild(
      el('rect', {
        x: cx - 108,
        y: cy - 92,
        width: 216,
        height: 44,
        rx: 6,
        fill: 'none',
        stroke: roles.acceptor,
        'stroke-width': 1.6,
        'stroke-dasharray': '6 4',
        opacity: 0.72,
      })
    );
    const lbl = el('text', { x: cx, y: cy - 100, fill: roles.acceptor, 'font-size': 10.5, 'text-anchor': 'middle' });
    lbl.textContent = '原 JFET PN 结栅轮廓（保持沟道尺寸不变）';
    svg.appendChild(lbl);
  } else if (
    (mode === 'solar-meter-short' || mode === 'solar-meter-open' || mode === 'solar-meter-load') &&
    snap.solar
  ) {
    const sol = snap.solar;
    const jOut = -sol.J_mAcm2;
    const pOut = sol.V * jOut;
    const badgeY = Math.max(82, cy - 148);
    const box = el('rect', {
      x: cx - 145,
      y: badgeY - 22,
      width: 290,
      height: 36,
      rx: 18,
      fill: lampOn ? 'rgba(246,242,235,0.92)' : 'rgba(18,19,22,0.85)',
      stroke: roles.fermi,
      'stroke-width': 1.3,
    });
    const txt = el('text', {
      x: cx,
      y: badgeY,
      fill: theme.inkCss,
      'font-size': 11.5,
      'font-weight': 600,
      'text-anchor': 'middle',
    });
    if (mode === 'solar-meter-short') {
      txt.textContent = `短路：V = 0.000 V · 电流表 J_sc = ${sol.Jsc_mAcm2.toFixed(1)} mA/cm²`;
    } else if (mode === 'solar-meter-open') {
      txt.textContent = `开路：J = 0.0 mA/cm² · 电压表 V_oc = ${sol.Voc_V.toFixed(3)} V`;
    } else {
      txt.textContent = `负载：V=${sol.V.toFixed(2)}V · J_out=${jOut.toFixed(1)} · P_out/A=${pOut.toFixed(2)} mW/cm²`;
    }
    svg.append(box, txt);
  }
}
