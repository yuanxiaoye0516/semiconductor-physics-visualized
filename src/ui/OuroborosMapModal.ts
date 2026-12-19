import { STAGES } from '../state/stages';
import type { StageId } from '../state/types';

/**
 * Renders the circular "Ouroboros Knowledge Continuum" SVG showing how
 * atomic diamond lattice -> statistical bands -> transport -> Poisson -> 7 devices
 * loops cleanly back into the same atomic physics inside every device.
 */
export function renderOuroborosMap(
  host: HTMLElement,
  activeStage: StageId,
  onSelectStage: (id: StageId) => void
): void {
  const cx = 390;
  const cy = 205;
  const rx = 285;
  const ry = 152;
  const svgNS = 'http://www.w3.org/2000/svg';

  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '-75 -10 930 430');

  // Outer ouroboros ring
  const ring = document.createElementNS(svgNS, 'ellipse');
  ring.setAttribute('cx', String(cx));
  ring.setAttribute('cy', String(cy));
  ring.setAttribute('rx', String(rx));
  ring.setAttribute('ry', String(ry));
  ring.setAttribute('fill', 'none');
  ring.setAttribute('stroke', 'var(--border-warm)');
  ring.setAttribute('stroke-width', '2');
  ring.setAttribute('stroke-dasharray', '6 4');
  svg.appendChild(ring);

  // Center core badge
  const centerText1 = document.createElementNS(svgNS, 'text');
  centerText1.setAttribute('x', String(cx));
  centerText1.setAttribute('y', String(cy - 8));
  centerText1.setAttribute('text-anchor', 'middle');
  centerText1.setAttribute('fill', 'var(--sem-gold)');
  centerText1.setAttribute('font-size', '15');
  centerText1.setAttribute('font-weight', '700');
  centerText1.textContent = '物理闭环核心：费米能级 E_F 齐平 + 漂移扩散 + 泊松方程';

  const centerText2 = document.createElementNS(svgNS, 'text');
  centerText2.setAttribute('x', String(cx));
  centerText2.setAttribute('y', String(cy + 16));
  centerText2.setAttribute('text-anchor', 'middle');
  centerText2.setAttribute('fill', 'var(--ink-muted)');
  centerText2.setAttribute('font-size', '12');
  centerText2.textContent = '点击任意节点直达该阶段 · 所有器件共享同一套物理定律与三维晶格';
  svg.append(centerText1, centerText2);

  STAGES.forEach((st, idx) => {
    const angle = -Math.PI / 2 + (idx / STAGES.length) * Math.PI * 2;
    const x = cx + rx * Math.cos(angle);
    const y = cy + ry * Math.sin(angle);
    const isActive = st.id === activeStage;
    const isFoundation = st.group === 'foundations';

    const g = document.createElementNS(svgNS, 'g');
    g.setAttribute('class', 'ouro-node');
    g.addEventListener('click', () => onSelectStage(st.id));

    const circle = document.createElementNS(svgNS, 'circle');
    circle.setAttribute('cx', String(x));
    circle.setAttribute('cy', String(y));
    circle.setAttribute('r', isActive ? '23' : '19');
    circle.setAttribute('fill', isActive ? 'rgba(217, 119, 6, 0.18)' : 'var(--bg-elevated)');
    circle.setAttribute('stroke', isActive ? 'var(--sem-electron)' : isFoundation ? 'var(--sem-donor)' : 'var(--sem-gold)');
    circle.setAttribute('stroke-width', isActive ? '2.5' : '1.4');

    const numTxt = document.createElementNS(svgNS, 'text');
    numTxt.setAttribute('x', String(x));
    numTxt.setAttribute('y', String(y + 4));
    numTxt.setAttribute('text-anchor', 'middle');
    numTxt.setAttribute('fill', isActive ? 'var(--sem-electron)' : 'var(--ink-ivory)');
    numTxt.setAttribute('font-size', '13');
    numTxt.setAttribute('font-weight', '700');
    numTxt.textContent = st.num;

    const lbl = document.createElementNS(svgNS, 'text');
    const lblY = Math.sin(angle) > 0.35 ? y + 36 : Math.sin(angle) < -0.35 ? y - 28 : y + 4;
    const lblX = Math.sin(angle) > 0.35 || Math.sin(angle) < -0.35 ? x : Math.cos(angle) > 0 ? x + 28 : x - 28;
    const anchor =
      Math.sin(angle) > 0.35 || Math.sin(angle) < -0.35 ? 'middle' : Math.cos(angle) > 0 ? 'start' : 'end';
    lbl.setAttribute('x', String(lblX));
    lbl.setAttribute('y', String(lblY));
    lbl.setAttribute('text-anchor', anchor);
    lbl.setAttribute('fill', isActive ? 'var(--sem-electron)' : 'var(--ink-ivory)');
    lbl.setAttribute('font-size', '12');
    lbl.textContent = st.shortTitle;

    g.append(circle, numTxt, lbl);
    svg.appendChild(g);
  });

  host.innerHTML = '';
  host.appendChild(svg);
}
