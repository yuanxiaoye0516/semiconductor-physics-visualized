import { SILICON_EQUILIBRIUM_PARAMS as si } from '../physics/silicon';
import { getRoleColors, getThemeTokens } from '../theme/palette';

// Diamond cubic lattice. Coordinates in quarters of the conventional cell.
const atoms: number[][] = [];
for (let x = -9; x <= 9; x++) {
  for (let y = -5; y <= 5; y++) {
    for (let z = -5; z <= 5; z++) {
      const b = x & 1;
      if ((y & 1) === b && (z & 1) === b && (x + y + z - 3 * b) % 4 === 0 && x * x * 0.24 + y * y + z * z <= 21) {
        atoms.push([x, y, z]);
      }
    }
  }
}

const edges: [number, number][] = [];
const neighborMap: number[][] = atoms.map(() => []);
atoms.forEach(([x, y, z], i) => {
  atoms.forEach(([a, b, c], j) => {
    if (j > i && (x - a) ** 2 + (y - b) ** 2 + (z - c) ** 2 === 3) {
      edges.push([i, j]);
      neighborMap[i].push(j);
      neighborMap[j].push(i);
    }
  });
});

export function portrait(root: HTMLElement): () => void {
  const canvas = document.createElement('canvas');
  canvas.className = 'silicon-portrait';
  canvas.setAttribute('aria-hidden', 'true');
  root.prepend(canvas);
  const ctx = canvas.getContext('2d')!;

  const edMeV = Math.round(si.deltaEd_eV * 1000);
  const eaMeV = Math.round(si.deltaEa_eV * 1000);

  const panel = document.createElement('div');
  panel.className = 'crystal-lab';
  panel.innerHTML = `<div class="elements" aria-label="替换当前原子">
    <button type="button" data-element="0"><span class="el-sym">Si</span><span class="el-name">硅</span></button>
    <button type="button" data-element="1"><span class="el-sym">P</span><span class="el-name">磷</span></button>
    <button type="button" data-element="2"><span class="el-sym">B</span><span class="el-name">硼</span></button>
  </div>
  <div class="bands">
    <span class="energy-axis" aria-hidden="true"><i>E</i> ↑</span>
    <div class="edge conduction"><span class="band-label"><i>E</i><sub>C</sub> 导带底</span></div>
    <div class="level donor">
      <span class="band-label"><i>E</i><sub>D</sub> 施主能级</span>
    </div>
    <div class="level acceptor">
      <span class="band-label"><i>E</i><sub>A</sub> 受主能级</span>
    </div>
    <div class="edge valence"><span class="band-label"><i>E</i><sub>V</sub> 价带顶</span></div>
    <span class="caliper-span donor-span" aria-hidden="true"><em>${edMeV} meV</em></span>
    <span class="caliper-span acceptor-span" aria-hidden="true"><em>${eaMeV} meV</em></span>
    <span class="transition" aria-hidden="true"></span>
    <span class="hole-mark" aria-hidden="true"></span>
    <small>浅能级间距放大示意</small>
  </div>
  <div class="lab-note" aria-live="polite"></div>`;
  root.append(panel);

  const note = panel.querySelector<HTMLElement>('.lab-note')!;
  const buttons = Array.from(panel.querySelectorAll<HTMLButtonElement>('.elements button'));
  const dot = panel.querySelector<HTMLElement>('.transition')!;
  const holeMark = panel.querySelector<HTMLElement>('.hole-mark')!;

  const types = atoms.map(() => 0);
  let selected = atoms.findIndex((a) => a.every((v) => !v));
  if (selected < 0) selected = 0;
  let hover = -1;
  let raf = 0;
  let last = -100;
  let ax = 0;
  let ay = 0;
  let auto = 0;
  let orbitPhase = 0;
  let resumeAt = 0;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let hits: { x: number; y: number; i: number; d: number }[] = [];

  function update(): void {
    last = -100;
    const k = types[selected];
    const p = types.includes(1);
    const b = types.includes(2);
    buttons.forEach((btn, i) => btn.setAttribute('aria-pressed', String(i === k)));
    panel.classList.toggle('has-p', p);
    panel.classList.toggle('has-b', b);
    panel.classList.toggle('has-comp', p && b);
    panel.dataset.kind = String(k);

    note.textContent =
      p && b
        ? '磷的电子可以填入硼的受主能级，形成补偿。'
        : p
          ? '磷多出的电子只需很少的能量，就能进入导带。'
          : b
            ? '硼接受价带中的电子，价带里就留下一个空穴。'
            : '';

    dot.getAnimations().forEach((a) => a.cancel());
    holeMark.getAnimations().forEach((a) => a.cancel());
    holeMark.style.opacity = '0';

    if (!still.matches && (p || b)) {
      if (p && b) {
        // Compensation: donor electron drops from E_D (30%) into E_A (70%)
        dot.style.left = '73%';
        dot.animate(
          [
            { top: '30%', opacity: 0 },
            { top: '30%', opacity: 0.95, offset: 0.2 },
            { top: '70%', opacity: 0.95, offset: 0.78 },
            { top: '70%', opacity: 0 },
          ],
          { duration: 1750, iterations: 2, easing: 'ease-in-out' }
        );
      } else if (p && k === 1) {
        // Donor ionization: E_D (30%) -> E_C (0%)
        dot.style.left = '71%';
        dot.animate(
          [
            { top: '30%', opacity: 0 },
            { top: '30%', opacity: 0.95, offset: 0.22 },
            { top: '0%', opacity: 1, offset: 0.8 },
            { top: '0%', opacity: 0 },
          ],
          { duration: 1600, iterations: 2, easing: 'ease-in-out' }
        );
      } else if (b && k === 2) {
        // Acceptor ionization: valence electron E_V (100%) -> E_A (70%), leaving hole on E_V
        dot.style.left = '76%';
        holeMark.style.left = '76%';
        dot.animate(
          [
            { top: '100%', opacity: 0 },
            { top: '100%', opacity: 0.92, offset: 0.2 },
            { top: '70%', opacity: 0.95, offset: 0.78 },
            { top: '70%', opacity: 0 },
          ],
          { duration: 1600, iterations: 2, easing: 'ease-in-out' }
        );
        holeMark.animate(
          [
            { opacity: 0, transform: 'translate(-50%, -50%) scale(0.7)' },
            { opacity: 0.95, transform: 'translate(-50%, -50%) scale(1)', offset: 0.36 },
            { opacity: 0.92, transform: 'translate(-50%, -50%) scale(1)', offset: 0.82 },
            { opacity: 0, transform: 'translate(-50%, -50%) scale(0.85)' },
          ],
          { duration: 1600, iterations: 2, easing: 'ease-in-out' }
        );
      }
    } else if (still.matches && b && !p) {
      holeMark.style.left = '76%';
      holeMark.style.opacity = '0.85';
    }
  }

  buttons.forEach((btn, i) => {
    btn.onclick = () => {
      resumeAt = performance.now()+1450;
      types[selected] = i;
      update();
    };
  });
  update();

  function pick(e: PointerEvent): number {
    let id = -1;
    let dist = e.pointerType === 'touch' ? 26 : 18;
    for (const p of hits) {
      const r = Math.hypot(e.clientX - p.x, e.clientY - p.y);
      if (r < dist) {
        id = p.i;
        dist = r;
      }
    }
    return id;
  }

  let press: { x: number; y: number; a: number; b: number; id: number; drag: boolean } | null = null;
  canvas.onpointerdown = (e) => {
    if (press || e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    resumeAt = performance.now()+1450;
    press = { x: e.clientX, y: e.clientY, a: ax, b: ay, id: e.pointerId, drag: false };
  };
  canvas.onpointermove = (e) => {
    if (press && press.id === e.pointerId) {
      const x = e.clientX - press.x;
      const y = e.clientY - press.y;
      if (Math.hypot(x, y) > 5) press.drag = true;
      if (press.drag) {
        ax = press.a + x * 0.008;
        ay = Math.max(-1.15, Math.min(1.15, press.b + y * 0.008));
        hover = -1;
      }
    } else {
      hover = pick(e);
    }
    canvas.style.cursor = press ? 'grabbing' : hover >= 0 ? 'pointer' : 'grab';
    last = -100;
  };
  canvas.onpointerleave = () => {
    hover = -1;
    last = -100;
  };
  canvas.onpointercancel = () => {
    resumeAt = performance.now()+1350;
    press = null;
  };
  canvas.onpointerup = (e) => {
    if (press?.id !== e.pointerId) return;
    const i = pick(e);
    if (!press.drag && i >= 0) {
      selected = i;
      types[i] = (types[i] + 1) % 3;
      update();
    }
    resumeAt = performance.now()+1350;
    press = null;
    canvas.style.cursor = 'grab';
  };

  const draw = (ms: number) => {
    raf = requestAnimationFrame(draw);
    const w = innerWidth;
    const h = innerHeight;
    const r = Math.min(2, devicePixelRatio || 1);
    const canvasH = Math.round(h * 0.53);
    const dirty = canvas.width !== Math.round(w * r) || canvas.height !== Math.round(canvasH * r);
    const stopped = !!press || ms<resumeAt;
    const hasDopant = types.some((t) => t !== 0);
    const animateCarriers = !still.matches && hasDopant;

    if (!dirty && (ms - last < 30 || ((still.matches || (stopped && !animateCarriers)) && last > 0))) {
      return;
    }
    const dtMs = last > 0 ? Math.min(70, ms - last) : 16;
    if (!stopped && !still.matches && last > 0) auto += dtMs * 0.00017;
    if (!still.matches && last > 0) orbitPhase += dtMs * 0.0022;
    last = ms;

    if (dirty) {
      canvas.width = Math.round(w * r);
      canvas.height = Math.round(canvasH * r);
    }

    const isLight = document.documentElement.dataset.theme === 'light';
    const roles = getRoleColors(isLight);
    const theme = getThemeTokens(isLight);

    // Mineral sphere palettes harmonized directly with src/theme/palette.ts & DiamondLattice3D
    const atomStyles = isLight
      ? [
          { hi: '#FAF6F0', mid: '#A59D90', lo: '#575148', rim: roles.electron, label: '#1F1D1A' }, // Si
          { hi: '#DCF0E8', mid: '#568D7A', lo: '#214237', rim: roles.donor, label: '#10211B' }, // P
          { hi: '#EAE4F4', mid: '#7D6A96', lo: '#3A2E4A', rim: roles.acceptor, label: '#1A1423' }, // B
        ]
      : [
          { hi: '#F6F0E4', mid: '#AE9F8C', lo: '#36322D', rim: roles.electron, label: '#171512' }, // Si
          { hi: '#CBEADF', mid: '#79AD9A', lo: '#243C33', rim: roles.donor, label: '#0F1B16' }, // P
          { hi: '#DDD4EC', mid: '#9B89B3', lo: '#31293E', rim: roles.acceptor, label: '#16111E' }, // B
        ];

    ctx.setTransform(r, 0, 0, r, 0, 0);
    ctx.clearRect(0, 0, w, canvasH);

    const cx = w * 0.5;
    const cy = h * 0.252;
    const scale = Math.min(w * 0.064, h * 0.044);
    ctx.save();
    ctx.translate(cx, cy);

    const a = 0.41 + auto + ax;
    const b = 0.25 + ay;
    const points = atoms.map(([x, y, z], i) => {
      const u = x * Math.cos(a) + z * Math.sin(a);
      const v = z * Math.cos(a) - x * Math.sin(a);
      const d = v * Math.cos(b) - y * Math.sin(b);
      const k = (scale * 26) / (26 - d);
      return {
        i,
        x: u * k,
        y: (y * Math.cos(b) + v * Math.sin(b)) * k,
        d,
        k,
        core: x * x + y * y + z * z <= 3,
      };
    });

    hits = points.map((p) => ({ ...p, x: p.x + cx, y: p.y + cy })).sort((p1, p2) => p2.d - p1.d);
    const tau = 2 * Math.PI;

    // Sort sp3 covalent bonds by average depth for authentic 3D tetrahedral layering
    const sortedEdges = edges
      .map(([i, j]) => ({ i, j, z: (points[i].d + points[j].d) * 0.5 }))
      .sort((e1, e2) => e1.z - e2.z);

    const bondBaseStroke = isLight ? '#7E776B' : '#9B9283';
    const bondCoreStroke = isLight ? '#ABA395' : '#CFC5B4';

    for (const { i, j, z } of sortedEdges) {
      const p = points[i];
      const q = points[j];
      const nearSelected = i === selected || j === selected;
      const dopantKind = types[i] || types[j];
      const depthAlpha = Math.max(0.11, Math.min(0.72, 0.34 + z * 0.055));
      const rodW = Math.max(1.1, ((p.k + q.k) * 0.5) * (nearSelected ? 0.088 : 0.064));

      ctx.globalAlpha = nearSelected ? 0.92 : dopantKind ? Math.min(0.84, depthAlpha + 0.16) : depthAlpha;
      ctx.lineCap = 'round';
      ctx.lineWidth = rodW;
      ctx.strokeStyle = nearSelected
        ? atomStyles[types[selected]].rim
        : dopantKind
          ? atomStyles[dopantKind].mid
          : bondBaseStroke;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(q.x, q.y);
      ctx.stroke();

      // Subtle cylindrical specular core along foreground bonds
      if (z > -1.5 || nearSelected) {
        ctx.globalAlpha = nearSelected ? 0.5 : depthAlpha * 0.38;
        ctx.lineWidth = Math.max(0.6, rodW * 0.36);
        ctx.strokeStyle = nearSelected ? '#EFE6D5' : bondCoreStroke;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(q.x, q.y);
        ctx.stroke();
      }
    }

    // Draw valence-bond hole rings adjacent to Boron acceptors on the clearest projected neighbor bond
    for (let idx = 0; idx < atoms.length; idx++) {
      if (types[idx] !== 2) continue;
      const nbs = neighborMap[idx];
      if (!nbs.length) continue;
      const p = points[idx];
      let bestNb = nbs[0];
      let bestSpan = -1;
      for (const cand of nbs) {
        const qc = points[cand];
        const span = Math.hypot(qc.x - p.x, qc.y - p.y);
        if (span > bestSpan) {
          bestSpan = span;
          bestNb = cand;
        }
      }
      const q = points[bestNb];
      const hx = p.x + (q.x - p.x) * 0.56;
      const hy = p.y + (q.y - p.y) * 0.56;
      const hr = Math.max(3.8, p.k * 0.145);
      ctx.globalAlpha = 0.94;
      ctx.fillStyle = theme.bgCss;
      ctx.strokeStyle = roles.hole;
      ctx.lineWidth = 2;
      ctx.shadowBlur = 9;
      ctx.shadowColor = roles.hole;
      ctx.beginPath();
      ctx.arc(hx, hy, hr, 0, tau);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    // True 3D depth-sorted spheres so rotation feels genuinely volumetric
    const depthPoints = [...points].sort((p1, p2) => p1.d - p2.d);
    const hasCompensation = types.includes(1) && types.includes(2);

    for (const p of depthPoints) {
      const { x, y, d, k, i } = p;
      const kind = types[i];
      const isSelected = i === selected;
      const isHover = i === hover;
      const active = isSelected || isHover;
      const lit = active || kind !== 0;
      const style = atomStyles[kind];
      const R = lit ? Math.max(10.5, k * 0.33) : Math.max(3.2, k * (p.core ? 0.21 : 0.155));

      ctx.globalAlpha = lit ? 0.98 : Math.max(0.22, Math.min(0.92, 0.62 + d * 0.075));

      const g = ctx.createRadialGradient(x - R * 0.32, y - R * 0.36, R * 0.06, x, y, R);
      g.addColorStop(0, style.hi);
      g.addColorStop(0.48, style.mid);
      g.addColorStop(1, style.lo);

      ctx.fillStyle = g;
      if (lit) {
        ctx.shadowBlur = isSelected ? 20 : 12;
        ctx.shadowColor = `${style.rim}66`;
      }
      ctx.beginPath();
      ctx.arc(x, y, R, 0, tau);
      ctx.fill();
      ctx.shadowBlur = 0;

      // Subtle rim contour so stone spheres read crisply against darkroom obsidian
      ctx.strokeStyle = lit ? `${style.hi}78` : isLight ? 'rgba(38,37,34,0.14)' : 'rgba(221,215,204,0.15)';
      ctx.lineWidth = lit ? 0.95 : 0.6;
      ctx.stroke();

      if (lit) {
        ctx.fillStyle = style.label;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `600 ${Math.round(Math.max(10, R * 0.82))}px Georgia, "Times New Roman", serif`;
        ctx.fillText(['Si', 'P', 'B'][kind], x, y + 0.5);
      }

      // Extra 5th weakly-bound donor electron in large effective-Bohr orbit outside focus brackets
      if (kind === 1) {
        const orbRx = R + Math.max(13.5, k * 0.44);
        const orbRy = orbRx * 0.52;
        const tilt = -0.28;
        const ang = orbitPhase + i * 0.9;
        const lx = Math.cos(ang) * orbRx;
        const ly = Math.sin(ang) * orbRy;
        const ex = x + lx * Math.cos(tilt) - ly * Math.sin(tilt);
        const ey = y + lx * Math.sin(tilt) + ly * Math.cos(tilt);
        ctx.save();
        ctx.globalAlpha = hasCompensation ? 0.24 : 0.38;
        ctx.strokeStyle = roles.electron;
        ctx.lineWidth = 0.9;
        ctx.setLineDash([2.8, 3]);
        ctx.beginPath();
        ctx.ellipse(x, y, orbRx, orbRy, tilt, 0, tau);
        ctx.stroke();
        ctx.setLineDash([]);
        if (!hasCompensation) {
          ctx.globalAlpha = 0.96;
          ctx.fillStyle = roles.electron;
          ctx.shadowBlur = 11;
          ctx.shadowColor = roles.electron;
          ctx.beginPath();
          ctx.arc(ex, ey, 3.1, 0, tau);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    // Architectural corner-bracket focus reticle on selected / hovered atom (matches inner MotionGuide `[  ]`)
    const focusIdx = selected >= 0 ? selected : hover;
    if (focusIdx >= 0) {
      const fp = points[focusIdx];
      const fKind = types[focusIdx];
      const fColor = atomStyles[fKind].rim;
      const fR = Math.max(10.5, fp.k * 0.33);
      const pad = fR + 6.5;
      const arm = Math.max(4.5, fR * 0.44);

      ctx.globalAlpha = 0.92;
      ctx.strokeStyle = fColor;
      ctx.lineWidth = 1.25;
      ctx.lineCap = 'square';
      ctx.shadowBlur = 8;
      ctx.shadowColor = theme.bgCss;

      ctx.beginPath();
      // Left bracket [
      ctx.moveTo(fp.x - pad + arm * 0.75, fp.y - pad * 0.82);
      ctx.lineTo(fp.x - pad, fp.y - pad * 0.82);
      ctx.lineTo(fp.x - pad, fp.y + pad * 0.82);
      ctx.lineTo(fp.x - pad + arm * 0.75, fp.y + pad * 0.82);
      // Right bracket ]
      ctx.moveTo(fp.x + pad - arm * 0.75, fp.y - pad * 0.82);
      ctx.lineTo(fp.x + pad, fp.y - pad * 0.82);
      ctx.lineTo(fp.x + pad, fp.y + pad * 0.82);
      ctx.lineTo(fp.x + pad - arm * 0.75, fp.y + pad * 0.82);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    ctx.restore();
    ctx.globalAlpha = 1;
  };

  raf = requestAnimationFrame(draw);
  return () => {
    cancelAnimationFrame(raf);
    panel.remove();
    canvas.remove();
  };
}
