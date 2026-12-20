import { computeDopingParticleSample, describeDopingRegime } from '../physics/silicon';
import type { PhysicsSnapshot } from '../physics/snapshot';
import { getSymbolNode } from '../math/symbolDictionary';
import type { AppState } from '../state/types';
import { getRoleColors, getThemeTokens } from '../theme/palette';
import { setSvgMathText } from '../utils/richText';
import type { SiliconWorld3D } from '../world3d/SiliconWorld3D';
import { BandRulerOverlay, type BandLabelItem } from './BandRulerOverlay';

const SVG_NS = 'http://www.w3.org/2000/svg';

function smoothstep(a: number, b: number, x: number): number {
  const u = Math.max(0, Math.min(1, (x - a) / Math.max(1e-5, b - a)));
  return u * u * (3 - 2 * u);
}

function el<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  return node;
}

/**
 * Fullscreen transparent SVG overlay locked frame-by-frame to SiliconWorld3D's camera.
 * Draws:
 *  - Local tangent slope right-triangle (Δx, Δn) directly on the 3D n(x) curve
 *  - Cross-section diffusion flux vector S_n & 180°-flipped current vector J_n,diff
 *  - MOSFET/JFET trapezoidal charge geometry & BJT base minority slope triangle
 *  - Luminous Bezier tether connecting hovered/dived symbols to their 3D crystal origin
 */
export class WorldOverlayCanvas {
  private svg: SVGSVGElement;
  private symbolAnchorProvider: (symbolId: string) => { x: number; y: number } | null;
  private bandOverlay: BandRulerOverlay;
  private highlightedRulerIds = new Set<string>();

  constructor(
    svg: SVGSVGElement,
    symbolAnchorProvider: (symbolId: string) => { x: number; y: number } | null,
    onBandLevelClick?: (symbolId: string | undefined, item: BandLabelItem) => void
  ) {
    this.svg = svg;
    this.symbolAnchorProvider = symbolAnchorProvider;
    this.bandOverlay = new BandRulerOverlay(onBandLevelClick);
  }

  setHighlightedRulers(ids: string[]): void {
    this.highlightedRulerIds = new Set(ids);
  }

  render(
    world: SiliconWorld3D,
    state: AppState,
    snap: PhysicsSnapshot,
    riseTrails: { x0: number; y0: number; x1: number; y1: number; color: string; opacity: number }[] = []
  ): void {
    const dims = world.getDimensions();
    this.svg.setAttribute('viewBox', `0 0 ${dims.width} ${dims.height}`);
    this.svg.innerHTML = '';

    const theme = getThemeTokens(state.lampOn);
    const roles = getRoleColors(state.lampOn);
    const inkColor = theme.inkCss;
    const mutedColor = theme.mutedCss;

    // Defs for crisp vector arrowheads (dual-background restrained mineral palette)
    const defs = el('defs', {});
    const addMarker = (id: string, color: string) => {
      const m = el('marker', {
        id,
        viewBox: '0 0 10 10',
        refX: 8,
        refY: 5,
        markerWidth: 6,
        markerHeight: 6,
        orient: 'auto-start-reverse',
      });
      m.appendChild(el('path', { d: 'M 0 1.5 L 9 5 L 0 8.5 z', fill: color }));
      defs.appendChild(m);
    };
    addMarker('arrow-donor', roles.donor);
    addMarker('arrow-electron', roles.electron);
    addMarker('arrow-field', roles.field);
    addMarker('arrow-ivory', inkColor);
    this.svg.appendChild(defs);

    const isLattice = state.zoomScale >= 1.35;
    const isLaw = state.zoomScale < 0.24;
    const t = state.emergenceT;

    // Keep active highlighted rulers/slope visible at calm opacity behind the Law Ring (continuous cognitive anchor!)
    if (isLaw) {
      this.svg.style.opacity = '0.52';
      this.bandOverlay.renderIntoSvg(
        this.svg,
        world,
        snap,
        state.lampOn,
        state.probeU,
        t,
        this.highlightedRulerIds,
        true
      );
      return;
    }
    this.svg.style.opacity = state.zoomScale >= 0.34 ? '1' : String(0.52 + 0.48 * smoothstep(0.23, 0.34, state.zoomScale));

    // 0. Stage I Macro 3D Band-Fork World-Projected Labels, Sub-levels, E-k Curvature & 3-part g(E)×f(E)=N_c
    if (!isLattice && state.stage === 'lattice' && t >= 0.28) {
      const anchors = world.getLatticeBandAnchors();
      if (anchors) {
        const sSingle = world.projectToScreen(anchors.singleLevel);
        const sEc = world.projectToScreen(anchors.ecMid);
        const sEv = world.projectToScreen(anchors.evMid);
        const sGapTop = world.projectToScreen(anchors.gapTop);
        const sGapBot = world.projectToScreen(anchors.gapBot);
        const sRightEc = world.projectToScreen(anchors.rightEc);
        const sRightEv = world.projectToScreen(anchors.rightEv);
        const sRightMid = world.projectToScreen(anchors.rightMid);

        if (sSingle.visible) {
          this.svg.appendChild(
            el('circle', {
              cx: sSingle.x,
              cy: sSingle.y,
              r: 3.5,
              fill: inkColor,
              opacity: 0.9,
            })
          );
          const lblIso = el('text', {
            x: Math.max(20, sSingle.x - 10),
            y: sSingle.y - 14,
            fill: inkColor,
            'font-size': 11,
            'text-anchor': 'middle',
          });
          lblIso.textContent =
            snap.atomSpacing > 1.45 ? '孤立原子：1 条分立能级' : '拉近轨道交叠 ➔ 1 裂成 N 条';
          this.svg.appendChild(lblIso);
        }

        // Faint sub-level density lines inside valence & conduction bands
        if (t >= 0.36 && sEc.visible && sEv.visible) {
          const halfSpanX = Math.max(120, Math.abs(sRightEc.x - sEc.x) * 0.9);
          for (const dy of [-2, -5, -8]) {
            this.svg.appendChild(
              el('line', {
                x1: sEc.x - halfSpanX,
                y1: sEc.y + dy,
                x2: sEc.x + halfSpanX,
                y2: sEc.y + dy,
                stroke: roles.electron,
                'stroke-width': 0.6,
                opacity: 0.28,
              })
            );
            this.svg.appendChild(
              el('line', {
                x1: sEv.x - halfSpanX,
                y1: sEv.y - dy,
                x2: sEv.x + halfSpanX,
                y2: sEv.y - dy,
                stroke: roles.hole,
                'stroke-width': 0.6,
                opacity: 0.34,
              })
            );
          }

          const lblEc = el('text', {
            x: sEc.x,
            y: sEc.y + 15,
            fill: roles.electron,
            'font-size': 11,
            'font-weight': 600,
            'text-anchor': 'middle',
          });
          lblEc.textContent = '导带 E_c（反键自由态）';
          setSvgMathText(lblEc, lblEc.textContent);
          const lblEv = el('text', {
            x: sEv.x,
            y: sEv.y - 7,
            fill: roles.hole,
            'font-size': 11,
            'font-weight': 600,
            'text-anchor': 'middle',
          });
          lblEv.textContent = '价带 E_v（共价满带 ±k 对称不导电）';
          setSvgMathText(lblEv, lblEv.textContent);
          this.svg.append(lblEc, lblEv);
        }

        // Compact E-k curvature / effective mass m* badge
        if (t >= 0.42 && sEc.visible && sEv.visible) {
          const midY = 0.5 * (sEc.y + sEv.y);
          const ekLbl = el('text', {
            x: sEc.x - 160,
            y: midY - 6,
            fill: mutedColor,
            'font-size': 10,
            'text-anchor': 'middle',
          });
          setSvgMathText(ekLbl, 'E-k 曲率 ➔ m^* = ħ^2/(d^2E/dk^2) · 缺1电子≡+q空穴');
          this.svg.appendChild(ekLbl);
        }

        // E_g vertical double-headed span arrow between Ec and Ev (t >= 0.42)
        if (t >= 0.42 && sGapTop.visible && sGapBot.visible && sGapBot.y - sGapTop.y > 14) {
          this.svg.appendChild(
            el('line', {
              x1: sGapTop.x,
              y1: sGapTop.y + 4,
              x2: sGapBot.x,
              y2: sGapBot.y - 4,
              stroke: inkColor,
              'stroke-width': 1.25,
              'marker-start': 'url(#arrow-ivory)',
              'marker-end': 'url(#arrow-ivory)',
              opacity: 0.85,
            })
          );
          const lblGap = el('text', {
            x: sGapTop.x - 8,
            y: sGapTop.y + (sGapBot.y - sGapTop.y) * 0.3,
            fill: inkColor,
            'font-size': 10.5,
            'text-anchor': 'end',
          });
          setSvgMathText(lblGap, `禁带宽度 E_g ≈ ${snap.eq.Eg.toFixed(2)} eV`);
          this.svg.appendChild(lblGap);
        }

        // 3-part g(E) x f(E) = occupied carrier packets docked right beside the 3D band ribbon (t >= 0.56)
        if (t >= 0.56 && sEc.visible && sEv.visible && sRightEc.visible && sRightEv.visible) {
          for (const offsetPx of [95, 132]) {
            const jx = sEc.x + offsetPx;
            this.svg.appendChild(
              el('line', {
                x1: jx,
                y1: sEv.y - 4,
                x2: jx,
                y2: sEc.y + 5,
                stroke: roles.electron,
                'stroke-width': 1.25,
                'stroke-dasharray': '4 3',
                'marker-end': 'url(#arrow-electron)',
                opacity: 0.8,
              })
            );
          }

          const fx0 = sRightEc.x + 14;
          const availW = dims.width - fx0 - 18;
          const fW = Math.min(116, Math.max(70, availW));
          const topY = Math.min(sRightEc.y, sRightEv.y) - 24;
          const botY = Math.max(sRightEc.y, sRightEv.y) + 24;
          const midY = sRightMid.visible ? sRightMid.y : 0.5 * (topY + botY);
          const ecPx = Math.min(sRightEc.y, sRightEv.y);
          const evPx = Math.max(sRightEc.y, sRightEv.y);
          const kBT_px = 11 + Math.max(0, (state.params.T - 150) * 0.055);

          // Axis baseline
          this.svg.appendChild(
            el('line', {
              x1: fx0,
              y1: topY,
              x2: fx0,
              y2: botY,
              stroke: mutedColor,
              'stroke-width': 1,
              opacity: 0.55,
            })
          );

          let dDosC = '';
          let dDosV = '';
          let dFermi = '';
          const steps = 32;
          for (let k = 0; k <= steps; k++) {
            const py = topY + (k / steps) * (botY - topY);
            const f = 1 / (1 + Math.exp((midY - py) / kBT_px));
            const pxF = fx0 + f * fW * 0.62;
            dFermi += `${k === 0 ? 'M' : 'L'} ${pxF.toFixed(1)} ${py.toFixed(1)} `;

            if (py <= ecPx) {
              const gc = Math.sqrt(Math.max(0, (ecPx - py) / Math.max(12, ecPx - topY)));
              const pxG = fx0 + gc * fW * 0.92;
              dDosC += `${dDosC === '' ? 'M' : 'L'} ${pxG.toFixed(1)} ${py.toFixed(1)} `;
            }
            if (py >= evPx) {
              const gv = Math.sqrt(Math.max(0, (py - evPx) / Math.max(12, botY - evPx)));
              const pxG = fx0 + gv * fW * 0.85;
              dDosV += `${dDosV === '' ? 'M' : 'L'} ${pxG.toFixed(1)} ${py.toFixed(1)} `;
            }
          }

          // Bug A: Build dOccN strictly upward (ecPx -> topY) and dOccP strictly downward (evPx -> botY)
          // so filled carrier-packet polygons never self-intersect.
          const occSteps = 20;
          let dOccN = `M ${fx0.toFixed(1)} ${ecPx.toFixed(1)} `;
          const spanC = Math.max(2, ecPx - topY);
          for (let m = 0; m <= occSteps; m++) {
            const py = ecPx - (m / occSteps) * spanC;
            const gc = Math.sqrt(Math.max(0, (ecPx - py) / Math.max(12, spanC)));
            const occ = Math.min(1, gc * Math.exp(-(ecPx - py) / Math.max(7, kBT_px * 0.72)) * 2.1);
            dOccN += `L ${(fx0 + occ * fW * 0.72).toFixed(1)} ${py.toFixed(1)} `;
          }
          dOccN += `L ${fx0.toFixed(1)} ${topY.toFixed(1)} Z`;

          let dOccP = `M ${fx0.toFixed(1)} ${evPx.toFixed(1)} `;
          const spanV = Math.max(2, botY - evPx);
          for (let m = 0; m <= occSteps; m++) {
            const py = evPx + (m / occSteps) * spanV;
            const gv = Math.sqrt(Math.max(0, (py - evPx) / Math.max(12, spanV)));
            const occ = Math.min(1, gv * Math.exp(-(py - evPx) / Math.max(7, kBT_px * 0.72)) * 2.1);
            dOccP += `L ${(fx0 + occ * fW * 0.72).toFixed(1)} ${py.toFixed(1)} `;
          }
          dOccP += `L ${fx0.toFixed(1)} ${botY.toFixed(1)} Z`;

          this.svg.appendChild(
            el('path', { d: dOccN, fill: roles.electron, opacity: 0.42 })
          );
          this.svg.appendChild(
            el('path', { d: dOccP, fill: roles.hole, opacity: 0.42 })
          );
          if (dDosC) {
            this.svg.appendChild(
              el('path', { d: dDosC, fill: 'none', stroke: roles.lattice, 'stroke-width': 1.25, 'stroke-dasharray': '3 2' })
            );
          }
          if (dDosV) {
            this.svg.appendChild(
              el('path', { d: dDosV, fill: 'none', stroke: roles.lattice, 'stroke-width': 1.25, 'stroke-dasharray': '3 2' })
            );
          }
          this.svg.appendChild(
            el('path', { d: dFermi, fill: 'none', stroke: roles.donor, 'stroke-width': 1.8 })
          );

          const fLbl = el('text', {
            x: fx0 + fW * 0.46,
            y: topY - 10,
            fill: roles.donor,
            'font-size': 10,
            'font-weight': 600,
            'text-anchor': 'middle',
          });
          fLbl.textContent = '空座位 g(E) × 概率 f(E)';
          const ncLbl = el('text', {
            x: fx0 + fW * 0.48,
            y: botY + 13,
            fill: mutedColor,
            'font-size': 9.2,
            'text-anchor': 'middle',
          });
          setSvgMathText(ncLbl, '∫g_c(E)f(E)dE = n₀；指数尾部系数记为 N_c, N_v');
          this.svg.append(fLbl, ncLbl);
        }
      }
    }

    // 0b. Stage II Doping: Complete 6-level band diagram (Ec, ED, Ei, EF, EA, Ev), unified regime badge & 5-species sampling legend
    if (!isLattice && state.stage === 'doping') {
      const dop = world.getDopingBandAnchors();
      if (t >= 0.14 && dop) {
        const levelFade = smoothstep(0.14, 0.28, t);
        const sEcL = world.projectToScreen(dop.ecLeft);
        const sEcR = world.projectToScreen(dop.ecRight);
        const sEvL = world.projectToScreen(dop.evLeft);
        const sEvR = world.projectToScreen(dop.evRight);
        const sEiL = world.projectToScreen([dop.ecLeft[0], dop.eiY, 0.22]);
        const sEiR = world.projectToScreen([dop.ecRight[0], dop.eiY, 0.22]);
        const sEfR = world.projectToScreen([dop.ecRight[0], dop.efY, 0.22]);
        const sEdL = world.projectToScreen([dop.ecLeft[0], dop.edY, 0.22]);
        const sEdR = world.projectToScreen([dop.ecRight[0], dop.edY, 0.22]);
        const sEaL = world.projectToScreen([dop.evLeft[0], dop.eaY, 0.22]);
        const sEaR = world.projectToScreen([dop.evRight[0], dop.eaY, 0.22]);

        if (sEcL.visible && sEcR.visible && sEvL.visible && sEvR.visible && sEdL.visible && sEaL.visible) {
          const hasD = snap.eq.Nd > 0;
          const hasA = snap.eq.Na > 0;

          // Reference lines for E_D, E_i, E_A (always visible; dashed muted if dopant absent)
          this.svg.appendChild(
            el('line', {
              x1: sEdL.x,
              y1: sEdL.y,
              x2: sEdR.x,
              y2: sEdR.y,
              stroke: roles.donor,
              'stroke-width': hasD ? 1.45 : 1.0,
              'stroke-dasharray': hasD ? '6 4' : '2 4',
              opacity: (hasD ? 0.95 : 0.34) * levelFade,
            })
          );
          this.svg.appendChild(
            el('line', {
              x1: sEiL.x,
              y1: sEiL.y,
              x2: sEiR.x,
              y2: sEiR.y,
              stroke: roles.lattice,
              'stroke-width': 1.15,
              'stroke-dasharray': '4 3',
              opacity: 0.72 * levelFade,
            })
          );
          this.svg.appendChild(
            el('line', {
              x1: sEaL.x,
              y1: sEaL.y,
              x2: sEaR.x,
              y2: sEaR.y,
              stroke: roles.acceptor,
              'stroke-width': hasA ? 1.45 : 1.0,
              'stroke-dasharray': hasA ? '6 4' : '2 4',
              opacity: (hasA ? 0.95 : 0.34) * levelFade,
            })
          );

          // Helper to resolve vertical collisions cleanly with leader tick marks
          const resolveVertical = (items: { rawY: number; text: string; color: string; opacity: number }[], minGap = 15) => {
            const sorted = [...items].sort((a, b) => a.rawY - b.rawY).map((it) => ({ ...it, y: it.rawY }));
            for (let i = 1; i < sorted.length; i++) {
              if (sorted[i].y - sorted[i - 1].y < minGap) {
                sorted[i].y = sorted[i - 1].y + minGap;
              }
            }
            // Pull back upward slightly if pushed too close to wafer top
            const limitBot = Math.max(sEvR.y + 18, sorted[sorted.length - 1].rawY + 18);
            if (sorted[sorted.length - 1].y > limitBot) {
              sorted[sorted.length - 1].y = limitBot;
              for (let i = sorted.length - 2; i >= 0; i--) {
                if (sorted[i + 1].y - sorted[i].y < minGap) {
                  sorted[i].y = sorted[i + 1].y - minGap;
                }
              }
            }
            return sorted;
          };

          // Left-side labels: Ec, Ei, Ev
          const leftLabels = resolveVertical([
            { rawY: sEcL.y, text: `导带底 E_c`, color: roles.electron, opacity: 0.96 * levelFade },
            { rawY: sEiL.y, text: `本征 E_i`, color: mutedColor, opacity: 0.9 * levelFade },
            { rawY: sEvL.y, text: `价带顶 E_v`, color: roles.hole, opacity: 0.96 * levelFade },
          ], 16);
          for (const it of leftLabels) {
            this.svg.appendChild(
              el('line', {
                x1: sEcL.x - 10,
                y1: it.y - 3,
                x2: sEcL.x - 2,
                y2: it.rawY,
                stroke: it.color,
                'stroke-width': 0.85,
                opacity: it.opacity * 0.65,
              })
            );
            const tEl = el('text', {
              x: Math.max(12, sEcL.x - 13),
              y: it.y,
              fill: it.color,
              'font-size': 10.5,
              'font-weight': 500,
              'text-anchor': 'end',
              opacity: it.opacity,
            });
            setSvgMathText(tEl, it.text);
            this.svg.appendChild(tEl);
          }

          // Right-side labels: ED, EF, EA (exact ionization rates + EF - Ei readout)
          const ionD = (snap.eq.ionRatioD * 100).toFixed(1);
          const ionA = (snap.eq.ionRatioA * 100).toFixed(1);
          const efSign = snap.eq.efRelEi >= 0 ? '+' : '';
          const rightLabels = resolveVertical([
            {
              rawY: sEdR.y,
              text: hasD
                ? `施主 E_D (电离 ${ionD}%)`
                : `参考 E_D (E_c-0.044eV)`,
              color: roles.donor,
              opacity: (hasD ? 0.98 : 0.62) * levelFade,
            },
            {
              rawY: sEfR.y,
              text: `费米能级 E_F (E_i${efSign}${snap.eq.efRelEi.toFixed(3)} eV)`,
              color: roles.fermi,
              opacity: 1.0 * levelFade,
            },
            {
              rawY: sEaR.y,
              text: hasA
                ? `受主 E_A (电离 ${ionA}%)`
                : `参考 E_A (E_v+0.045eV)`,
              color: roles.acceptor,
              opacity: (hasA ? 0.98 : 0.62) * levelFade,
            },
          ], 16);
          for (const it of rightLabels) {
            this.svg.appendChild(
              el('line', {
                x1: sEcR.x + 2,
                y1: it.rawY,
                x2: sEcR.x + 10,
                y2: it.y - 3,
                stroke: it.color,
                'stroke-width': 0.85,
                opacity: it.opacity * 0.65,
              })
            );
            const tEl = el('text', {
              x: Math.min(dims.width - 12, sEcR.x + 13),
              y: it.y,
              fill: it.color,
              'font-size': 10.2,
              'font-weight': 500,
              'text-anchor': 'start',
              opacity: it.opacity,
            });
            setSvgMathText(tEl, it.text);
            this.svg.appendChild(tEl);
          }

          // Micro transition cue: acceptor capture (P-type) or donor->acceptor compensation
          if (hasA && !hasD) {
            const ax = sEvL.x + (sEvR.x - sEvL.x) * 0.34;
            this.svg.appendChild(
              el('line', {
                x1: ax,
                y1: sEvL.y + 12,
                x2: ax,
                y2: sEaL.y - 1,
                stroke: roles.acceptor,
                'stroke-width': 1.4,
                opacity: 0.92 * levelFade,
                'marker-end': 'url(#arrow-ivory)',
              })
            );
            const capLbl = el('text', {
              x: ax + 10,
              y: sEvL.y + 13,
              fill: roles.acceptor,
              'font-size': 9.8,
              'paint-order': 'stroke',
              stroke: state.lampOn ? 'rgba(237, 232, 223, 0.92)' : 'rgba(18, 19, 22, 0.9)',
              'stroke-width': 3.5,
              opacity: 0.94 * levelFade,
            });
            setSvgMathText(capLbl, '价带电子被受主俘获 → 留下空穴');
            this.svg.appendChild(capLbl);
          } else if (hasD && hasA) {
            const midX = 0.5 * (sEdL.x + sEdR.x);
            const midYEd = 0.5 * (sEdL.y + sEdR.y);
            const midYEa = 0.5 * (sEaL.y + sEaR.y);
            this.svg.appendChild(
              el('line', {
                x1: midX,
                y1: midYEd + 4,
                x2: midX,
                y2: midYEa - 4,
                stroke: roles.fermi,
                'stroke-width': 1.3,
                'stroke-dasharray': '3 3',
                opacity: 0.88 * levelFade,
                'marker-end': 'url(#arrow-ivory)',
              })
            );
            const compLbl = el('text', {
              x: midX + 8,
              y: 0.5 * (midYEd + midYEa) + 2,
              fill: roles.fermi,
              'font-size': 10,
              opacity: 0.9 * levelFade,
            });
            setSvgMathText(compLbl, '杂质补偿：E_D 电子落入 E_A 空位，净浓度 |N_D-N_A|');
            this.svg.appendChild(compLbl);
          }

          // Regime badge derived strictly from unified equilibrium result
          const regInfo = describeDopingRegime(snap.eq);
          const regColor =
            snap.eq.regimePhase === 'extrinsic'
              ? snap.eq.materialType === 'p'
                ? roles.acceptor
                : roles.donor
              : snap.eq.regimePhase === 'intrinsic'
                ? roles.hole
                : roles.fermi;
          const regEl = el('text', {
            x: 0.5 * (sEcL.x + sEcR.x),
            y: Math.min(sEcL.y, sEcR.y) - 18,
            fill: regColor,
            'font-size': 11,
            'font-weight': 600,
            'text-anchor': 'middle',
            opacity: levelFade,
          });
          setSvgMathText(regEl, regInfo.fullBadgeText);
          this.svg.appendChild(regEl);
        }
      }

      // Bottom-left 5-species legend & exact statistical sampling ratio (crystal macro view)
      const sample = computeDopingParticleSample(snap.eq, snap.probe.n_cm3, snap.probe.p_cm3);
      const legY = dims.height - 32;
      const legItems = [
        { glyph: '●', text: `电子 ${sample.electrons}`, color: roles.electron, step: 62 },
        { glyph: '◯', text: `空穴 ${sample.holes}`, color: roles.hole, step: 64 },
        { glyph: '◇', text: `N_D⁺ ${sample.ndPlus}`, color: roles.donor, step: 68 },
        { glyph: '□', text: `N_A⁻ ${sample.naMinus}`, color: roles.acceptor, step: 68 },
        { glyph: '◌', text: `未电离 ${sample.ndNeutral + sample.naNeutral}`, color: mutedColor, step: 74 },
      ];
      let curX = 18;
      for (const it of legItems) {
        const gEl = el('text', { x: curX, y: legY, fill: it.color, 'font-size': 10.5, 'font-weight': 600 });
        gEl.textContent = it.glyph;
        this.svg.appendChild(gEl);
        const lEl = el('text', { x: curX + 12, y: legY, fill: mutedColor, 'font-size': 9.8 });
        setSvgMathText(lEl, it.text);
        this.svg.appendChild(lEl);
        curX += it.step;
      }
      const smpEl = el('text', { x: 18, y: legY + 15, fill: mutedColor, 'font-size': 9.5, opacity: 0.92 });
      smpEl.textContent = sample.summaryText;
      this.svg.appendChild(smpEl);
    }

    // 0c. Stage III Drift: Opposing E & v_d vectors (fade in 0.08..0.22) + Live Phonon vs Impurity Scattering Bar (fade in 0.34..0.48)
    if (!isLattice && state.stage === 'drift') {
      const vecFade = smoothstep(0.08, 0.22, t);
      const barFade = smoothstep(0.34, 0.48, t);
      const sL = world.projectToScreen([-dims.halfX * 0.58, 0.2, 0.9]);
      const sR = world.projectToScreen([dims.halfX * 0.58, 0.2, 0.9]);
      const sTop = world.projectToScreen([0, dims.halfY + 1.25, 0.2]);
      if (sL.visible && sR.visible && vecFade > 0.02 && !(document.body.classList.contains('screening') && ['dri-2','dri-5'].includes(document.body.dataset.cue??''))) {
        const yE = sL.y - 24;
        const yV = sL.y + 18;
        const eVal = snap.drift.Efield_Vcm;
        if (Math.abs(eVal) < 1e-6) {
          const zeroLbl = el('text', {
            x: 0.5 * (sL.x + sR.x),
            y: yE + 18,
            fill: mutedColor,
            'font-size': 11,
            'font-weight': 600,
            'text-anchor': 'middle',
            opacity: vecFade,
          });
          setSvgMathText(zeroLbl, '外加电场 ℰ = 0.00 kV/cm · 无定向漂移 (v_n = 0，仅无规则热运动)');
          this.svg.appendChild(zeroLbl);
        } else {
          const ePos = eVal > 0;
          const eSign = ePos ? '+' : '';
          const vSign = snap.drift.vn_cms > 0 ? '+' : '';
          this.svg.appendChild(
            el('line', {
              x1: ePos ? sL.x : sR.x,
              y1: yE,
              x2: ePos ? sR.x : sL.x,
              y2: yE,
              stroke: roles.field,
              'stroke-width': 2.2,
              opacity: vecFade,
              'marker-end': 'url(#arrow-field)',
            })
          );
          const eLbl = el('text', {
            x: ePos ? sL.x + 12 : sR.x - 12,
            y: yE - 6,
            fill: roles.field,
            'font-size': 11,
            'font-weight': 600,
            'text-anchor': ePos ? 'start' : 'end',
            opacity: vecFade,
          });
          setSvgMathText(
            eLbl,
            ePos
              ? `外加电场 ℰ = ${eSign}${(eVal / 1000).toFixed(2)} kV/cm →`
              : `← 外加电场 ℰ = ${eSign}${(eVal / 1000).toFixed(2)} kV/cm`
          );
          this.svg.appendChild(eLbl);

          this.svg.appendChild(
            el('line', {
              x1: ePos ? sR.x : sL.x,
              y1: yV,
              x2: ePos ? sL.x : sR.x,
              y2: yV,
              stroke: roles.electron,
              'stroke-width': 2.2,
              opacity: vecFade,
              'marker-end': 'url(#arrow-electron)',
            })
          );
          const vLbl = el('text', {
            x: ePos ? sL.x + 12 : sR.x - 12,
            y: yV + 15,
            fill: roles.electron,
            'font-size': 11,
            'font-weight': 600,
            'text-anchor': ePos ? 'start' : 'end',
            opacity: vecFade,
          });
          setSvgMathText(
            vLbl,
            ePos
              ? `← 电子平均漂移速度 v_n = ${vSign}${(snap.drift.vn_cms / 1e6).toFixed(2)}×10^6 cm/s${snap.drift.satRatio > 0.65 ? ' · 趋向速度饱和 v_{sat}' : ''}`
              : `电子平均漂移速度 v_n = ${vSign}${(snap.drift.vn_cms / 1e6).toFixed(2)}×10^6 cm/s${snap.drift.satRatio > 0.65 ? ' · 趋向速度饱和 v_{sat}' : ''} →`
          );
          this.svg.appendChild(vLbl);
        }
      }

      if (sTop.visible && barFade > 0.02) {
        const bw = 276;
        const bx = sTop.x - bw * 0.5;
        const by = Math.max(150, sTop.y - 10);
        const pShare = Math.max(0.02, Math.min(0.98, snap.drift.phononShare));
        this.svg.appendChild(el('rect', { x: bx, y: by, width: bw * pShare, height: 10, rx: 4, fill: roles.hole, opacity: 0.85 * barFade }));
        this.svg.appendChild(el('rect', { x: bx + bw * pShare, y: by, width: bw * (1 - pShare), height: 10, rx: 4, fill: roles.donor, opacity: 0.85 * barFade }));
        const barLbl = el('text', { x: sTop.x, y: by - 6, fill: inkColor, 'font-size': 10.5, 'font-weight': 600, 'text-anchor': 'middle', opacity: barFade });
        setSvgMathText(barLbl, `声子散射 ${(pShare * 100).toFixed(0)}%  |  电离杂质散射 ${((1 - pShare) * 100).toFixed(0)}%  ➔  τ_m=${snap.drift.tauM_ps.toFixed(3)} ps · μ_{n0}=${snap.drift.mu0N.toFixed(0)} · μ_{eff,n}=${snap.drift.muEffN.toFixed(0)}`);
        this.svg.appendChild(barLbl);
      }
    }

    // 0d. Stage V Recombination: Mid-gap SRH deep-level stepping-stone trap E_t (strictly gated AFTER 3D bands emerge!)
    if (!isLattice && state.stage === 'recombination' && t >= 0.56) {
      const srhFade = smoothstep(0.56, 0.72, t);
      const stack = world.getJunctionStackMeta(snap);
      const sTop = world.projectToScreen([0, stack.bandTopY - 0.06, 0.2]);
      const sBot = world.projectToScreen([0, stack.bandBotY + 0.06, 0.2]);
      if (sTop.visible && sBot.visible) {
        const midY = 0.5 * (sTop.y + sBot.y);
        this.svg.appendChild(
          el('line', {
            x1: sTop.x - 100,
            y1: midY,
            x2: sTop.x + 100,
            y2: midY,
            stroke: roles.fermi,
            'stroke-width': 1.4,
            'stroke-dasharray': '5 3',
            opacity: srhFade,
          })
        );
        this.svg.appendChild(
          el('line', { x1: sTop.x - 28, y1: sTop.y, x2: sTop.x - 14, y2: midY - 3, stroke: roles.electron, 'stroke-width': 1.2, opacity: srhFade, 'marker-end': 'url(#arrow-electron)' })
        );
        this.svg.appendChild(
          el('line', { x1: sTop.x + 14, y1: midY + 3, x2: sTop.x + 28, y2: sBot.y, stroke: roles.hole, 'stroke-width': 1.2, opacity: srhFade, 'marker-end': 'url(#arrow-ivory)' })
        );
        const etLbl = el('text', { x: sTop.x + 106, y: midY + 4, fill: roles.fermi, 'font-size': 10, 'font-weight': 600, opacity: srhFade });
        setSvgMathText(etLbl, `深能级复合中心 E_t（SRH 踏脚石 · 决定寿命 ${snap.recomb.tauSymbol}）`);
        this.svg.appendChild(etLbl);
      }
    }

    // 1. Tangent slope triangle & Live Probe Crossing Tally + Sn/Jn vectors on 3D n(x) curve
    if (!isLattice && (state.stage === 'transport' || state.stage === 'recombination') && t >= 0.12) {
      const planeTop = world.projectToScreen([state.probeU * dims.halfX, dims.halfY * 0.35, 0.2]);
      const planeBot = world.projectToScreen([state.probeU * dims.halfX, -dims.halfY * 0.25, 0.2]);

      // Live Cross-Section Crossing Tally (100% genuine random-walk crossings, NO forced offset!)
      if (state.stage === 'transport' && planeTop.visible && planeBot.visible) {
        const stats = world.getCrossingStats();
        const diff = stats.netCount;
        const avgStr = `${stats.avgNetRatePerSec >= 0 ? '+' : ''}${stats.avgNetRatePerSec.toFixed(1)}/s`;
        const tallyTxt = el('text', {
          x: planeTop.x,
          y: planeBot.y + 42,
          fill: diff === 0 ? mutedColor : roles.donor,
          'font-size': 11,
          'font-weight': 600,
          'text-anchor': 'middle',
        });
        tallyTxt.textContent = `真实随机游走(${stats.windowSeconds.toFixed(0)}s窗)：右 ${stats.rightCount} | 左 ${stats.leftCount} · 净 ${diff >= 0 ? `+${diff}` : diff}（均率 ${avgStr}）`;
        if(document.body.classList.contains('screening')){
          tallyTxt.setAttribute('data-crossings','');
          tallyTxt.textContent = '← '+stats.leftCount+'     ·     '+stats.rightCount+' →';
        }
        this.svg.appendChild(tallyTxt);
      }
    }

    if (!isLattice && (state.stage === 'transport' || state.stage === 'recombination') && t >= 0.48) {
      const du = 0.08;
      const uL = Math.max(-0.92, state.probeU - du);
      const uR = Math.min(0.92, state.probeU + du);
      const pL = world.projectToScreen(world.getConcCurveWorldPos(uL));
      const pM = world.projectToScreen(world.getConcCurveWorldPos(state.probeU));
      const pR = world.projectToScreen(world.getConcCurveWorldPos(uR));

      if (pL.visible && pM.visible && pR.visible) {
        // Tangent line segment
        const dxScreen = pR.x - pL.x;
        const dyScreen = pR.y - pL.y;
        const extend = 1.65;
        this.svg.appendChild(
          el('line', {
            x1: pM.x - dxScreen * 0.5 * extend,
            y1: pM.y - dyScreen * 0.5 * extend,
            x2: pM.x + dxScreen * 0.5 * extend,
            y2: pM.y + dyScreen * 0.5 * extend,
            stroke: inkColor,
            'stroke-width': state.highlightedTarget === 'tangent-slope' ? 2.4 : 1.6,
          })
        );

        // Right triangle Δx, Δn
        const triX1 = pM.x - 28;
        const triY1 = pM.y - (dyScreen / Math.max(1, dxScreen)) * 28;
        const triX2 = pM.x + 28;
        const triY2 = pM.y + (dyScreen / Math.max(1, dxScreen)) * 28;
        this.svg.appendChild(
          el('polyline', {
            points: `${triX1},${triY1} ${triX2},${triY1} ${triX2},${triY2}`,
            fill: state.lampOn ? 'rgba(158, 110, 36, 0.12)' : 'rgba(200, 155, 84, 0.12)',
            stroke: inkColor,
            'stroke-width': 1.15,
            'stroke-dasharray': '3 2',
            opacity: 0.72,
          })
        );

        const lblDx = el('text', {
          x: (triX1 + triX2) * 0.5,
          y: triY1 - 6,
          fill: mutedColor,
          'font-size': 11,
          'text-anchor': 'middle',
        });
        lblDx.textContent = 'Δx';
        const lblDn = el('text', {
          x: triX2 + 12,
          y: (triY1 + triY2) * 0.5 + 14,
          fill: roles.electron,
          'font-size': 11,
          'font-weight': 600,
          'paint-order': 'stroke',
          stroke: state.lampOn ? 'rgba(237, 232, 223, 0.92)' : 'rgba(18, 19, 22, 0.82)',
          'stroke-width': 3.5,
        });
        lblDn.textContent = 'Δn';
        this.svg.append(lblDx, lblDn);

        // Cross-section diffusion flux vector S_n & current vector J_n,diff (or Einstein balance opposition)
        const planeTop = world.projectToScreen([state.probeU * dims.halfX, dims.halfY * 0.35, 0.2]);
        const planeBot = world.projectToScreen([state.probeU * dims.halfX, -dims.halfY * 0.25, 0.2]);
        const activeDiveSym = state.diveStack.length > 0 ? state.diveStack[state.diveStack.length - 1].symbolId : null;
        const focusSn = activeDiveSym === 'Sn' || state.highlightedTarget === 'sym:Sn';
        const focusDn = activeDiveSym === 'Dn' || state.highlightedTarget === 'sym:Dn';

        if ((focusSn || focusDn) && planeTop.visible && planeBot.visible) {
          // Draw cross-section gate plane + particle crossing ticks for Sn / thermal step halo for Dn
          this.svg.appendChild(
            el('line', {
              x1: planeTop.x,
              y1: planeTop.y - 26,
              x2: planeTop.x,
              y2: planeBot.y + 26,
              stroke: focusSn ? roles.donor : roles.electron,
              'stroke-width': 2.0,
              'stroke-dasharray': '5 3',
            })
          );
          if (focusDn) {
            const cx = planeTop.x;
            const cy = (planeTop.y + planeBot.y) * 0.5;
            this.svg.appendChild(
              el('circle', {
                cx,
                cy,
                r: 22 + Math.min(24, (state.params.T - 200) * 0.08),
                fill: state.lampOn ? 'rgba(158, 110, 36, 0.08)' : 'rgba(200, 155, 84, 0.08)',
                stroke: roles.electron,
                'stroke-width': 1.4,
                'stroke-dasharray': '3 3',
              })
            );
          }
        }

        if (state.stage === 'transport' && state.params.equilibriumBalance && planeTop.visible && planeBot.visible) {
          // Project TRUE 3D +x direction onto screen so even camera rotation preserves physical arrow sign!
          const pOrigin = world.projectToScreen([state.probeU * dims.halfX, dims.halfY * 0.6, 0.25]);
          const pPlusX = world.projectToScreen([state.probeU * dims.halfX + 0.6, dims.halfY * 0.6, 0.25]);
          const dpx = pPlusX.x - pOrigin.x;
          const dpy = pPlusX.y - pOrigin.y;
          const dLen = Math.hypot(dpx, dpy) || 1;
          const txX = dpx / dLen;
          const txY = dpy / dLen;

          if (snap.transport.illuminatedNonEquilibrium) {
            const netTxt = el('text', {
              x: planeTop.x,
              y: planeBot.y + 18,
              fill: roles.hole,
              'font-size': 11.5,
              'font-weight': 600,
              'text-anchor': 'middle',
            });
            setSvgMathText(netTxt, `⚠ 光照已打破热平衡（np > n_i²，J_n = ${snap.probe.Jtotal.toFixed(1)} A/cm²）`);
            this.svg.appendChild(netTxt);
          } else if (Math.abs(snap.probe.JnDiff) < 1e-12 && Math.abs(snap.probe.JnDrift) < 1e-12) {
            const netTxt = el('text', {
              x: planeTop.x,
              y: planeBot.y + 18,
              fill: mutedColor,
              'font-size': 11.5,
              'font-weight': 600,
              'text-anchor': 'middle',
            });
            setSvgMathText(netTxt, '均匀热平衡 (∇n = 0, ℰ = 0, J_n = 0)');
            this.svg.appendChild(netTxt);
          } else {
            const len = 54;
            const driftSign = snap.probe.JnDrift >= 0 ? 1 : -1;
            const diffSign = snap.probe.JnDiff >= 0 ? 1 : -1;
            const dxDr = driftSign * txX * len;
            const dyDr = driftSign * txY * len;
            const dxDf = diffSign * txX * len;
            const dyDf = diffSign * txY * len;
            // Drive arrow directions strictly by the REAL signed values of JnDrift and JnDiff!
            this.svg.appendChild(
              el('line', {
                x1: planeTop.x,
                y1: planeTop.y,
                x2: planeTop.x + dxDr,
                y2: planeTop.y + dyDr,
                stroke: roles.field,
                'stroke-width': 2.4,
                'marker-end': 'url(#arrow-field)',
              })
            );
            const drTxt = el('text', {
              x: planeTop.x + dxDr + (dxDr >= 0 ? 8 : -8),
              y: planeTop.y + dyDr + 4,
              fill: roles.field,
              'font-size': 11,
              'text-anchor': dxDr >= 0 ? 'start' : 'end',
            });
            setSvgMathText(drTxt, `漂移 J_n,drift (${snap.probe.JnDrift >= 0 ? '+' : ''}${snap.probe.JnDrift.toFixed(1)})`);
            this.svg.appendChild(
              el('line', {
                x1: planeTop.x,
                y1: planeTop.y + 24,
                x2: planeTop.x + dxDf,
                y2: planeTop.y + 24 + dyDf,
                stroke: roles.electron,
                'stroke-width': 2.4,
                'marker-end': 'url(#arrow-electron)',
              })
            );
            const dfTxt = el('text', {
              x: planeTop.x + dxDf + (dxDf >= 0 ? 8 : -8),
              y: planeTop.y + 24 + dyDf + 4,
              fill: roles.electron,
              'font-size': 11,
              'text-anchor': dxDf >= 0 ? 'start' : 'end',
            });
            setSvgMathText(dfTxt, `扩散 J_n,diff (${snap.probe.JnDiff >= 0 ? '+' : ''}${snap.probe.JnDiff.toFixed(1)})`);
            const netTxt = el('text', {
              x: planeTop.x,
              y: planeBot.y + 18,
              fill: inkColor,
              'font-size': 11.5,
              'font-weight': 600,
              'text-anchor': 'middle',
            });
            setSvgMathText(netTxt, '暗态热平衡对消 = 0 ⇒ D_n = (k_BT/q)μ_n');
            this.svg.append(drTxt, dfTxt, netTxt);
          }
        } else if (Math.abs(snap.probe.dnDx) > 1e10 && planeTop.visible && planeBot.visible) {
          const pOrigin = world.projectToScreen([state.probeU * dims.halfX, dims.halfY * 0.6, 0.25]);
          const pPlusX = world.projectToScreen([state.probeU * dims.halfX + 0.6, dims.halfY * 0.6, 0.25]);
          const dpx = pPlusX.x - pOrigin.x;
          const dpy = pPlusX.y - pOrigin.y;
          const dLen = Math.hypot(dpx, dpy) || 1;
          const txX = dpx / dLen;
          const txY = dpy / dLen;
          const snSign = snap.probe.Sn >= 0 ? 1 : -1;
          const jnSign = snap.probe.JnDiff >= 0 ? 1 : -1;
          const len = 58;
          const snDx = snSign * txX * len;
          const snDy = snSign * txY * len;

          this.svg.appendChild(
            el('line', {
              x1: planeTop.x,
              y1: planeTop.y,
              x2: planeTop.x + snDx,
              y2: planeTop.y + snDy,
              stroke: roles.donor,
              'stroke-width': 2.4,
              'stroke-dasharray': '5 3',
              'marker-end': 'url(#arrow-donor)',
            })
          );
          const snTxt = el('text', {
            x: planeTop.x + snDx + (snDx >= 0 ? 8 : -8),
            y: planeTop.y + snDy + 4,
            fill: roles.donor,
            'font-size': 11.5,
            'font-weight': 600,
            'text-anchor': snDx >= 0 ? 'start' : 'end',
            'paint-order': 'stroke',
            stroke: state.lampOn ? 'rgba(237, 232, 223, 0.92)' : 'rgba(18, 19, 22, 0.82)',
            'stroke-width': 3.5,
          });
          snTxt.textContent = 'Sₙ 粒子流';
          this.svg.appendChild(snTxt);

          if (t >= 0.65) {
            const jnDx = jnSign * txX * len;
            const jnDy = jnSign * txY * len;
            this.svg.appendChild(
              el('line', {
                x1: planeBot.x,
                y1: planeBot.y,
                x2: planeBot.x + jnDx,
                y2: planeBot.y + jnDy,
                stroke: roles.electron,
                'stroke-width': 2.6,
                'marker-end': 'url(#arrow-electron)',
              })
            );
            const jnTxt = el('text', {
              x: planeBot.x + jnDx + (jnDx >= 0 ? 8 : -8),
              y: planeBot.y + jnDy + 4,
              fill: roles.electron,
              'font-size': 11.5,
              'font-weight': 600,
              'text-anchor': jnDx >= 0 ? 'start' : 'end',
              'paint-order': 'stroke',
              stroke: state.lampOn ? 'rgba(237, 232, 223, 0.92)' : 'rgba(18, 19, 22, 0.82)',
              'stroke-width': 3.5,
            });
            jnTxt.textContent = 'Jₙ=(-q)Sₙ 电流';
            this.svg.appendChild(jnTxt);
          }
        }
      }
    }

    // 2. MOSFET Trapezoidal Charge Overlay right over the 3D inversion channel
    if (!isLattice && state.stage === 'mosfet' && snap.mosfet && snap.mosfet.Vgs > snap.mosfet.Vt && t >= 0.4) {
      const mf = snap.mosfet;
      const srcTop = world.projectToScreen([-dims.halfX * 0.62, dims.halfY - 0.02, dims.halfZ * 0.95]);
      const drnTop = world.projectToScreen([dims.halfX * 0.62, dims.halfY - 0.02, dims.halfZ * 0.95]);
      const hSrc = 8 + mf.qnSheetNorm[0] * 34;
      const hDrn = 3 + mf.qnSheetNorm[mf.qnSheetNorm.length - 1] * 34;
      if (srcTop.visible && drnTop.visible) {
        this.svg.appendChild(
          el('polygon', {
            points: `${srcTop.x},${srcTop.y} ${drnTop.x},${drnTop.y} ${drnTop.x},${drnTop.y + hDrn} ${srcTop.x},${srcTop.y + hSrc}`,
            fill: state.lampOn ? 'rgba(158, 110, 36, 0.12)' : 'rgba(200, 155, 84, 0.12)',
            stroke: roles.electron,
            'stroke-width': 1.4,
            'stroke-dasharray': '4 3',
          })
        );
        // Dynamic |Q_n(V)| trapezoid schematic showing change-of-variable integration over channel potential V
        if (mf.qnVTrapezoid && mf.qnVTrapezoid.length >= 2) {
          const boxX = drnTop.x + 18;
          const boxY = Math.max(96, srcTop.y - 84);
          const boxW = 92;
          const boxH = 50;
          const maxQ = Math.max(0.05, ...mf.qnVTrapezoid.map((q) => q.Qn_uCcm2));
          const maxV = Math.max(0.1, mf.qnVTrapezoid[mf.qnVTrapezoid.length - 1].V);
          const polyPts = [
            `${boxX},${boxY + boxH}`,
            ...mf.qnVTrapezoid.map(
              (pt) => `${(boxX + (pt.V / maxV) * boxW).toFixed(1)},${(boxY + boxH - (pt.Qn_uCcm2 / maxQ) * (boxH - 8)).toFixed(1)}`
            ),
            `${boxX + boxW},${boxY + boxH}`,
          ].join(' ');
          this.svg.appendChild(
            el('polygon', {
              points: polyPts,
              fill: state.lampOn ? 'rgba(158, 110, 36, 0.18)' : 'rgba(200, 155, 84, 0.18)',
              stroke: roles.electron,
              'stroke-width': 1.2,
            })
          );
          const trapLbl = el('text', {
            x: boxX + boxW * 0.5,
            y: boxY - 4,
            fill: inkColor,
            'font-size': 9.2,
            'text-anchor': 'middle',
          });
          setSvgMathText(trapLbl, '换元 |Q_n(V)| 梯形面积');
          const vAxisLbl = el('text', {
            x: boxX + boxW,
            y: boxY + boxH + 10,
            fill: mutedColor,
            'font-size': 8.5,
            'text-anchor': 'end',
          });
          setSvgMathText(vAxisLbl, `V ∈ [0, ${maxV.toFixed(2)}V]`);
          this.svg.append(trapLbl, vAxisLbl);
        }
      }
    }

    // 3. BJT Base Minority Slope Triangle right above the P-base
    if (!isLattice && state.stage === 'bjt' && snap.bjt && t >= 0.35 && (snap.contact.collectorGapNorm ?? 0) <= 0.05) {
      const rightEdgeU = -0.22 + 0.22 + Math.min(0.48, snap.bjt.Wb_um * 0.032);
      const pBE = world.projectToScreen([-0.22 * dims.halfX, dims.halfY + 0.18, 0.2]);
      const pBC = world.projectToScreen([rightEdgeU * dims.halfX, dims.halfY + 0.18, 0.2]);
      const sag = Math.min(28, (snap.bjt.Wb_um / Math.max(1, snap.bjt.Ln_um)) * 32);
      if (pBE.visible && pBC.visible) {
        const peakY = pBE.y - 44;
        const midX = (pBE.x + pBC.x) * 0.5;
        const midY = (peakY + pBC.y) * 0.5 + sag;
        this.svg.appendChild(
          el('path', {
            d: `M ${pBE.x} ${pBE.y} L ${pBE.x} ${peakY} Q ${midX} ${midY} ${pBC.x} ${pBC.y} Z`,
            fill: state.lampOn ? 'rgba(158, 110, 36, 0.14)' : 'rgba(200, 155, 84, 0.14)',
            stroke: roles.electron,
            'stroke-width': 1.6,
          })
        );
      }
    }

    // 3.5 Vertical X-Axis Alignment Guides + Tier Labels for Stacked Junction Diagrams (pn, bjt, ms, mos)
    const stackMeta = world.getJunctionStackMeta(snap);
    if (!isLattice && stackMeta.isStacked && t >= 0.24) {
      const guideFade = smoothstep(0.24, 0.44, t);
      for (const gx of stackMeta.guideXs) {
        const pBot = world.projectToScreen([gx, stackMeta.deviceTopY, 0.20]);
        const pTop = world.projectToScreen([gx, stackMeta.eTopY, 0.20]);
        if (pBot.visible && pTop.visible) {
          this.svg.appendChild(
            el('line', {
              x1: pBot.x,
              y1: pBot.y,
              x2: pTop.x,
              y2: pTop.y,
              stroke: mutedColor,
              'stroke-width': 1,
              'stroke-dasharray': '3 4',
              opacity: 0.34 * guideFade,
            })
          );
        }
      }

      const anchors = world.getPoissonCalloutWorldAnchors();
      const candidates: { pt: [number, number, number] | null; text: string; color: string; dy: number; op: number }[] = [];
      if (t >= 0.14) candidates.push({ pt: anchors.rho, text: '空间电荷 ρ(x) 与电场 ℰ(x)', color: roles.field, dy: -6, op: smoothstep(0.14, 0.32, t) });
      if (t >= 0.48) candidates.push({ pt: anchors.psi, text: '静电势 ψ(x)', color: roles.fermi, dy: 0, op: smoothstep(0.48, 0.64, t) });
      if (state.stage === 'bjt') candidates.push({ pt: anchors.ec, text: '能带 E_c(x) / E_v(x)', color: roles.electron, dy: 0, op: 1 });

      for (const c of candidates) {
        if (!c.pt || c.op < 0.02) continue;
        const scr = world.projectToScreen(c.pt);
        if (!scr.visible) continue;
        const lbl = el('text', {
          x: Math.min(dims.width - 170, scr.x + 12),
          y: Math.max(88, scr.y + c.dy),
          fill: c.color,
          'font-size': 10.5,
          'font-weight': 500,
          opacity: c.op,
        });
        setSvgMathText(lbl, c.text);
        this.svg.appendChild(lbl);
      }
    }

    // 4. Unified World-Projected Band Annotation & Energy Ruler Layer (all devices)
    if (!isLattice) {
      this.bandOverlay.renderIntoSvg(
        this.svg,
        world,
        snap,
        state.lampOn,
        state.probeU,
        t,
        this.highlightedRulerIds,
        false
      );
    }

    // 5. Pictographic rise-trails (oracle-bone -> sky symbol) during emergence
    for (const tr of riseTrails) {
      const roleCol = roles[tr.color as keyof typeof roles] ?? inkColor;
      this.svg.appendChild(
        el('line', {
          x1: tr.x0,
          y1: tr.y0,
          x2: tr.x1,
          y2: tr.y1,
          stroke: roleCol,
          'stroke-width': 1.1,
          'stroke-dasharray': '2 5',
          opacity: tr.opacity,
        })
      );
    }

    // 5. Luminous Bezier Tether connecting hovered or active dived symbol to 3D crystal origin
    const activeSymId =
      state.diveStack.length > 0
        ? state.diveStack[state.diveStack.length - 1].symbolId
        : null;
    const targetFromHover = state.highlightedTarget;
    if (activeSymId) {
      this.drawSymbolTether(world, snap, dims, activeSymId, state.lampOn);
    } else if (targetFromHover && targetFromHover.startsWith('sym:')) {
      this.drawSymbolTether(world, snap, dims, targetFromHover.slice(4), state.lampOn);
    }
  }

  private drawSymbolTether(
    world: SiliconWorld3D,
    snap: PhysicsSnapshot,
    dims: { halfX: number; halfY: number },
    symbolId: string,
    lampOn: boolean
  ): void {
    const node = getSymbolNode(symbolId);
    const symPos = this.symbolAnchorProvider(symbolId);
    const worldPt = node.anchorWorldPos(snap, dims.halfX, dims.halfY);
    const scrPt = world.projectToScreen(worldPt);
    if (!symPos || !scrPt.visible) return;

    const color = getRoleColors(lampOn)[node.role];
    const cy1 = symPos.y + 42;
    const cy2 = scrPt.y - 42;
    this.svg.appendChild(
      el('path', {
        d: `M ${symPos.x} ${symPos.y + 12} C ${symPos.x} ${cy1}, ${scrPt.x} ${cy2}, ${scrPt.x} ${scrPt.y}`,
        fill: 'none',
        stroke: color,
        'stroke-width': 1.8,
        'stroke-dasharray': '5 4',
        opacity: 0.9,
      })
    );
    this.svg.appendChild(
      el('circle', {
        cx: scrPt.x,
        cy: scrPt.y,
        r: 6,
        fill: 'none',
        stroke: color,
        'stroke-width': 2,
      })
    );
  }
}
