import katex from 'katex';
import type { PhysicsSnapshot } from '../physics/snapshot';
import { getSymbolNode, type SemanticColorRole } from '../math/symbolDictionary';
import type { AppState, StageId } from '../state/types';
import { getRoleColors } from '../theme/palette';
import { renderRichText } from '../utils/richText';
import type { SiliconWorld3D } from '../world3d/SiliconWorld3D';

interface FloatingTokenDef {
  id: string;
  latex: string;
  role: SemanticColorRole;
  symbolId?: string;
  isOperator?: boolean;
  appearAt: number; // staggered emergence threshold
  flyAt: number;    // staggered flight-to-sky threshold
  birthWorld: (snap: PhysicsSnapshot, hx: number, hy: number) => [number, number, number];
  skyXFrac: number; // 0.31 .. 0.76 to clear top-left whisper and top-right capsule
  skyYFrac: number; // ~0.082 high sky band
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(a: number, b: number, x: number): number {
  const u = clamp01((x - a) / Math.max(1e-5, b - a));
  return u * u * (3 - 2 * u);
}

function renderFormulaHTML(latex: string, host: HTMLElement): void {
  katex.render(latex, host, { throwOnError: false, output: 'html' });
}

function guardFormulaButton(btn: HTMLElement): void {
  btn.addEventListener('mousedown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    window.getSelection()?.removeAllRanges();
  });
  btn.addEventListener('mouseup', (e) => {
    e.stopPropagation();
    window.getSelection()?.removeAllRanges();
  });
  btn.addEventListener('copy', (e) => {
    e.preventDefault();
    e.stopPropagation();
  });
}

export function buildTokensForStage(
  stage: StageId,
  equilibriumBalance: boolean,
  mosfetRegime: 'cutoff-subthreshold' | 'linear' | 'saturation' = 'linear',
  illuminatedNonEq = false
): FloatingTokenDef[] {
  const y = 0.082;
  switch (stage) {
    case 'lattice':
      return [
        { id: 'ni', latex: 'n_i', role: 'fermi', symbolId: 'ni', appearAt: 0.46, flyAt: 0.62, birthWorld: () => [-0.5, -0.05, 0.25], skyXFrac: 0.40, skyYFrac: y },
        { id: 'eq', latex: '=', role: 'lattice', isOperator: true, appearAt: 0.72, flyAt: 0.72, birthWorld: () => [0, 0.2, 0.22], skyXFrac: 0.445, skyYFrac: y },
        { id: 'ncnv', latex: '\\sqrt{N_c N_v}', role: 'lattice', symbolId: 'NcNv', appearAt: 0.52, flyAt: 0.64, birthWorld: (_s, _hx, hy) => [-0.2, hy + 0.82, 0.22], skyXFrac: 0.515, skyYFrac: y },
        { id: 'exp', latex: 'e^{-E_g / (2k_B T)}', role: 'electron', symbolId: 'boltzmann_Eg', appearAt: 0.56, flyAt: 0.66, birthWorld: (_s, hx, hy) => [0.55 * hx, hy + 0.55, 0.22], skyXFrac: 0.625, skyYFrac: y },
      ];
    case 'doping':
      // Two DISTINCT coupled equations (never multiply ni^2 * ND+ * NA-!)
      return [
        { id: 'np', latex: 'n_0 p_0', role: 'electron', symbolId: 'n0', appearAt: 0.44, flyAt: 0.58, birthWorld: (_s, hx) => [-0.4 * hx, 0.4, 0], skyXFrac: 0.31, skyYFrac: y },
        { id: 'eq1', latex: '=', role: 'fermi', isOperator: true, appearAt: 0.68, flyAt: 0.68, birthWorld: () => [0, 0.2, 0], skyXFrac: 0.365, skyYFrac: y },
        { id: 'ni2', latex: 'n_i^2(T)', role: 'fermi', symbolId: 'ni', appearAt: 0.50, flyAt: 0.60, birthWorld: () => [0, 0.7, 0], skyXFrac: 0.42, skyYFrac: y },
        { id: 'sep', latex: '\\;\\Big|\\;', role: 'lattice', isOperator: true, appearAt: 0.70, flyAt: 0.70, birthWorld: () => [0, 0.9, 0], skyXFrac: 0.48, skyYFrac: y },
        { id: 'pnd', latex: 'p_0 + N_D^+', role: 'donor', symbolId: 'Nd_ion', appearAt: 0.54, flyAt: 0.64, birthWorld: () => [-0.3, 1.0, 0], skyXFrac: 0.555, skyYFrac: y },
        { id: 'eq2', latex: '=', role: 'fermi', isOperator: true, appearAt: 0.72, flyAt: 0.72, birthWorld: () => [0, 0.9, 0], skyXFrac: 0.625, skyYFrac: y },
        { id: 'nna', latex: 'n_0 + N_A^-', role: 'acceptor', symbolId: 'Na_ion', appearAt: 0.58, flyAt: 0.66, birthWorld: () => [0.3, 1.0, 0], skyXFrac: 0.69, skyYFrac: y },
      ];
    case 'drift':
      // Textbook drift current density with explicit field-dependent effective mobility
      return [
        { id: 'jdr', latex: 'J_{\\text{漂移}}', role: 'electron', symbolId: 'J_drift_total', appearAt: 0.46, flyAt: 0.62, birthWorld: () => [-0.9, 0.25, 0.2], skyXFrac: 0.31, skyYFrac: y },
        { id: 'eq1', latex: '=', role: 'lattice', isOperator: true, appearAt: 0.74, flyAt: 0.74, birthWorld: () => [-0.3, 0.25, 0.2], skyXFrac: 0.37, skyYFrac: y },
        { id: 'qn', latex: 'q(n', role: 'electron', symbolId: 'n0', appearAt: 0.50, flyAt: 0.64, birthWorld: () => [0.1, 0.3, 0.2], skyXFrac: 0.415, skyYFrac: y },
        { id: 'mun', latex: '\\mu_{\\mathrm{eff},n}', role: 'electron', symbolId: 'mu_eff', appearAt: 0.53, flyAt: 0.66, birthWorld: () => [0.55, 0.35, 0.2], skyXFrac: 0.47, skyYFrac: y },
        { id: 'pterm', latex: '+ p\\mu_{\\mathrm{eff},p})', role: 'hole', symbolId: 'p0', appearAt: 0.56, flyAt: 0.68, birthWorld: () => [0.95, 0.2, 0.2], skyXFrac: 0.545, skyYFrac: y },
        { id: 'efld', latex: '\\mathcal{E}', role: 'field', symbolId: 'Efield', appearAt: 0.60, flyAt: 0.70, birthWorld: () => [1.35, 0.2, 0.2], skyXFrac: 0.605, skyYFrac: y },
        { id: 'eq2', latex: '=', role: 'lattice', isOperator: true, appearAt: 0.78, flyAt: 0.78, birthWorld: () => [0.2, 0.2, 0.2], skyXFrac: 0.64, skyYFrac: y },
        { id: 'sigE', latex: '\\sigma\\mathcal{E}', role: 'field', symbolId: 'sigma_cond', appearAt: 0.64, flyAt: 0.72, birthWorld: () => [1.55, -0.05, 0.2], skyXFrac: 0.685, skyYFrac: y },
      ];
    case 'transport':
      if (equilibriumBalance && !illuminatedNonEq) {
        return [
          { id: 'jdr', latex: 'q n_0 \\mu_n \\mathcal{E}', role: 'field', symbolId: 'Jn_drift', appearAt: 0.44, flyAt: 0.66, birthWorld: (s, hx) => [s.probe.u * hx - 1.1, -0.25, 0.2], skyXFrac: 0.34, skyYFrac: y },
          { id: 'plus', latex: '+', role: 'lattice', isOperator: true, appearAt: 0.74, flyAt: 0.74, birthWorld: (s, hx) => [s.probe.u * hx - 0.1, 0.0, 0.2], skyXFrac: 0.415, skyYFrac: y },
          { id: 'jdf', latex: 'q D_n \\frac{\\mathrm{d}n_0}{\\mathrm{d}x}', role: 'electron', symbolId: 'Dn', appearAt: 0.52, flyAt: 0.70, birthWorld: (s, hx, hy) => [s.probe.u * hx + 0.9, hy * 0.42, 0.2], skyXFrac: 0.49, skyYFrac: y },
          { id: 'eq0', latex: '= 0 \\;\\Rightarrow\\;', role: 'fermi', isOperator: true, appearAt: 0.76, flyAt: 0.76, birthWorld: (s, hx) => [s.probe.u * hx + 0.2, 0.35, 0.2], skyXFrac: 0.59, skyYFrac: y },
          { id: 'ein', latex: 'D_n = \\frac{k_B T}{q}\\mu_n', role: 'electron', symbolId: 'Dn', appearAt: 0.66, flyAt: 0.76, birthWorld: (s, hx, hy) => [s.probe.u * hx - 0.5, hy + 0.75, 0.1], skyXFrac: 0.70, skyYFrac: y },
        ];
      }
      if (equilibriumBalance && illuminatedNonEq) {
        return [
          { id: 'np', latex: 'np', role: 'electron', symbolId: 'n_live', appearAt: 0.44, flyAt: 0.64, birthWorld: () => [-0.8, 0.5, 0.2], skyXFrac: 0.36, skyYFrac: y },
          { id: 'gt', latex: '>', role: 'hole', isOperator: true, appearAt: 0.72, flyAt: 0.72, birthWorld: () => [-0.2, 0.5, 0.2], skyXFrac: 0.415, skyYFrac: y },
          { id: 'ni2', latex: 'n_i^2 e^{\\Delta E_F/k_BT}', role: 'fermi', symbolId: 'delta_EF', appearAt: 0.52, flyAt: 0.66, birthWorld: () => [0.2, 0.5, 0.2], skyXFrac: 0.52, skyYFrac: y },
          { id: 'arr', latex: '\\Rightarrow J_n \\neq 0', role: 'hole', symbolId: 'Jn_total', appearAt: 0.64, flyAt: 0.74, birthWorld: () => [0.9, 0.3, 0.2], skyXFrac: 0.65, skyYFrac: y },
        ];
      }
      return [
        { id: 'grad', latex: '\\frac{\\mathrm{d}n}{\\mathrm{d}x}', role: 'electron', symbolId: 'dndx', appearAt: 0.44, flyAt: 0.66, birthWorld: (s, hx, hy) => [s.probe.u * hx + 0.45, hy + 0.92, 0.1], skyXFrac: 0.70, skyYFrac: y },
        { id: 'dn', latex: 'D_n', role: 'electron', symbolId: 'Dn', appearAt: 0.54, flyAt: 0.70, birthWorld: (s, hx, hy) => [s.probe.u * hx - 0.95, hy * 0.38, 0.2], skyXFrac: 0.64, skyYFrac: y },
        { id: 'eq2', latex: '= +q', role: 'electron', symbolId: 'q_positive', appearAt: 0.78, flyAt: 0.78, birthWorld: (s, hx, hy) => [s.probe.u * hx + 1.35, hy * 0.42, 0.2], skyXFrac: 0.58, skyYFrac: y },
        { id: 'sn', latex: 'S_n', role: 'donor', symbolId: 'Sn', appearAt: 0.56, flyAt: 0.72, birthWorld: (s, hx, hy) => [s.probe.u * hx + 0.72, hy * 0.42, 0.2], skyXFrac: 0.52, skyYFrac: y },
        { id: 'qn', latex: '(-q)', role: 'electron', symbolId: 'q_electron', appearAt: 0.64, flyAt: 0.75, birthWorld: (s, hx) => [s.probe.u * hx - 0.1, -0.45, 0.2], skyXFrac: 0.465, skyYFrac: y },
        { id: 'eq', latex: '=', role: 'lattice', isOperator: true, appearAt: 0.78, flyAt: 0.78, birthWorld: (s, hx) => [s.probe.u * hx - 0.65, -0.1, 0.2], skyXFrac: 0.415, skyYFrac: y },
        { id: 'jn', latex: 'J_{n,\\text{扩散}}', role: 'electron', symbolId: 'Jn_diff', appearAt: 0.68, flyAt: 0.76, birthWorld: (s, hx) => [s.probe.u * hx - 1.25, -0.35, 0.2], skyXFrac: 0.345, skyYFrac: y },
      ];
    case 'recombination':
      return [
        { id: 'cont', latex: '\\frac{\\partial n}{\\partial t} = g_n - U_n + \\frac{1}{q}\\frac{\\partial J_n}{\\partial x}', role: 'fermi', symbolId: 'cont_eq', appearAt: 0.48, flyAt: 0.68, birthWorld: (_s, hx, hy) => [-0.4 * hx, hy + 0.7, 0], skyXFrac: 0.445, skyYFrac: y },
        { id: 'arr', latex: '\\Rightarrow', role: 'lattice', isOperator: true, appearAt: 0.78, flyAt: 0.78, birthWorld: () => [0, 0.5, 0], skyXFrac: 0.565, skyYFrac: y },
        { id: 'ln', latex: 'L_n', role: 'electron', symbolId: 'Ln', appearAt: 0.58, flyAt: 0.72, birthWorld: (_s, hx, hy) => [0.1 * hx, hy + 0.55, 0], skyXFrac: 0.615, skyYFrac: y },
        { id: 'eq', latex: '=', role: 'lattice', isOperator: true, appearAt: 0.80, flyAt: 0.80, birthWorld: () => [0, 0.5, 0], skyXFrac: 0.65, skyYFrac: y },
        { id: 'sqrt', latex: '\\sqrt{D_n \\tau_n}', role: 'donor', symbolId: 'tauN', appearAt: 0.64, flyAt: 0.74, birthWorld: (_s, hx, hy) => [0.3 * hx, hy + 0.4, 0], skyXFrac: 0.71, skyYFrac: y },
      ];
    case 'solar':
      return [
        { id: 'j', latex: 'J', role: 'electron', symbolId: 'J_solar', appearAt: 0.46, flyAt: 0.66, birthWorld: () => [-0.9, 1.25, 0], skyXFrac: 0.34, skyYFrac: y },
        { id: 'eq', latex: '=', role: 'lattice', isOperator: true, appearAt: 0.74, flyAt: 0.74, birthWorld: () => [-0.3, 1.15, 0], skyXFrac: 0.38, skyYFrac: y },
        { id: 'js', latex: 'J_s(e^{qV/k_BT}-1)', role: 'fermi', symbolId: 'Js_sat', appearAt: 0.54, flyAt: 0.68, birthWorld: () => [0.1, 1.2, 0], skyXFrac: 0.48, skyYFrac: y },
        { id: 'minus', latex: '-', role: 'lattice', isOperator: true, appearAt: 0.76, flyAt: 0.76, birthWorld: () => [0.6, 1.2, 0], skyXFrac: 0.58, skyYFrac: y },
        { id: 'jl', latex: 'J_L', role: 'donor', symbolId: 'JL_photo', appearAt: 0.60, flyAt: 0.70, birthWorld: () => [0.9, 1.2, 0], skyXFrac: 0.625, skyYFrac: y },
        { id: 'voc', latex: '\\Rightarrow V_{oc}', role: 'electron', symbolId: 'Voc', appearAt: 0.66, flyAt: 0.74, birthWorld: () => [1.2, 1.25, 0], skyXFrac: 0.705, skyYFrac: y },
      ];
    case 'pn':
      return [
        { id: 'vd', latex: 'V_D', role: 'field', symbolId: 'Vd', appearAt: 0.50, flyAt: 0.66, birthWorld: () => [-0.85, 1.38, 0], skyXFrac: 0.38, skyYFrac: y },
        { id: 'eq', latex: '=', role: 'lattice', isOperator: true, appearAt: 0.76, flyAt: 0.76, birthWorld: () => [-0.25, 1.15, 0], skyXFrac: 0.43, skyYFrac: y },
        { id: 'vt', latex: '\\frac{k_B T}{q}', role: 'fermi', symbolId: 'Vthermal', appearAt: 0.58, flyAt: 0.70, birthWorld: () => [0.25, 1.25, 0], skyXFrac: 0.495, skyYFrac: y },
        { id: 'ln', latex: '\\ln\\frac{N_A N_D}{n_i^2}', role: 'donor', symbolId: 'ln_doping_ratio', appearAt: 0.64, flyAt: 0.74, birthWorld: () => [1.05, 1.18, 0], skyXFrac: 0.60, skyYFrac: y },
      ];
    case 'bjt':
      return [
        { id: 'ic', latex: 'I_C', role: 'electron', symbolId: 'Ic_bjt', appearAt: 0.46, flyAt: 0.66, birthWorld: (_s, hx) => [0.4 * hx, 0.4, 0], skyXFrac: 0.38, skyYFrac: y },
        { id: 'eq', latex: '=', role: 'lattice', isOperator: true, appearAt: 0.74, flyAt: 0.74, birthWorld: () => [0, 0.4, 0], skyXFrac: 0.43, skyYFrac: y },
        { id: 'beta', latex: '\\beta', role: 'electron', symbolId: 'beta', appearAt: 0.56, flyAt: 0.70, birthWorld: (_s, _hx, hy) => [0, hy + 0.4, 0], skyXFrac: 0.475, skyYFrac: y },
        { id: 'ib', latex: 'I_B,\\;\\beta=\\frac{\\alpha}{1-\\alpha}', role: 'acceptor', symbolId: 'alpha_bjt', appearAt: 0.62, flyAt: 0.74, birthWorld: () => [0, 0.2, 0], skyXFrac: 0.595, skyYFrac: y },
      ];
    case 'ms':
      return [
        { id: 'phibn', latex: '\\phi_{Bn}', role: 'field', symbolId: 'phiBn', appearAt: 0.48, flyAt: 0.68, birthWorld: () => [0, 1.25, 0], skyXFrac: 0.40, skyYFrac: y },
        { id: 'eq', latex: '=', role: 'lattice', isOperator: true, appearAt: 0.74, flyAt: 0.74, birthWorld: () => [0, 0.9, 0], skyXFrac: 0.455, skyYFrac: y },
        { id: 'diff', latex: '\\phi_m - \\chi_{\\text{Si}}', role: 'fermi', symbolId: 'Vd', appearAt: 0.58, flyAt: 0.72, birthWorld: () => [-0.4, 0.6, 0], skyXFrac: 0.555, skyYFrac: y },
      ];
    case 'jfet':
    case 'mesfet':
      return [
        { id: 'vp', latex: 'V_{P0}', role: 'field', symbolId: 'Vp0_jfet', appearAt: 0.46, flyAt: 0.66, birthWorld: (_s, hx) => [0.3 * hx, 0.2, 0], skyXFrac: 0.36, skyYFrac: y },
        { id: 'eq', latex: '=', role: 'lattice', isOperator: true, appearAt: 0.74, flyAt: 0.74, birthWorld: () => [0, 0.3, 0], skyXFrac: 0.41, skyYFrac: y },
        { id: 'qna', latex: '\\frac{q N_D a^2}{2\\varepsilon_s}', role: 'donor', symbolId: 'Vp0_jfet', appearAt: 0.56, flyAt: 0.70, birthWorld: () => [-0.3, 0.3, 0], skyXFrac: 0.505, skyYFrac: y },
        { id: 'sat', latex: '(V_{DS,\\text{sat}}=V_{GS}-V_{GS(\\text{off})})', role: 'electron', symbolId: 'Vp', appearAt: 0.62, flyAt: 0.74, birthWorld: (_s, hx) => [0.55 * hx, 0.1, 0], skyXFrac: 0.66, skyYFrac: y },
      ];
    case 'mos':
      return [
        { id: 'psis', latex: '\\psi_s', role: 'field', symbolId: 'psiS', appearAt: 0.46, flyAt: 0.66, birthWorld: (_s, _hx, hy) => [0, hy + 0.1, 0], skyXFrac: 0.38, skyYFrac: y },
        { id: 'ge', latex: '\\ge 2', role: 'lattice', isOperator: true, appearAt: 0.74, flyAt: 0.74, birthWorld: () => [0, 0.8, 0], skyXFrac: 0.435, skyYFrac: y },
        { id: 'psib', latex: '\\psi_B', role: 'fermi', symbolId: 'psiB', appearAt: 0.56, flyAt: 0.70, birthWorld: (_s, hx) => [0.4 * hx, 0.4, 0], skyXFrac: 0.49, skyYFrac: y },
        { id: 'arr', latex: '\\Rightarrow\\; V_T', role: 'electron', symbolId: 'Vt_mos', appearAt: 0.64, flyAt: 0.74, birthWorld: (_s, _hx, hy) => [0, hy + 0.45, 0], skyXFrac: 0.59, skyYFrac: y },
      ];
    case 'mosfet':
      if (mosfetRegime === 'cutoff-subthreshold') {
        return [
          { id: 'id', latex: 'I_D', role: 'electron', symbolId: 'Id_mos', appearAt: 0.46, flyAt: 0.64, birthWorld: (_s, hx, hy) => [0.4 * hx, hy - 0.1, 0], skyXFrac: 0.35, skyYFrac: y },
          { id: 'eq', latex: '\\approx 0', role: 'lattice', isOperator: true, appearAt: 0.72, flyAt: 0.72, birthWorld: () => [0, 0.7, 0], skyXFrac: 0.41, skyYFrac: y },
          { id: 'cond', latex: '(V_{GS} \\le V_T:\\; \\text{截止/亚阈值扩散})', role: 'acceptor', symbolId: 'Vt_mos', appearAt: 0.58, flyAt: 0.70, birthWorld: (_s, _hx, hy) => [0, hy + 0.2, 0], skyXFrac: 0.57, skyYFrac: y },
        ];
      }
      if (mosfetRegime === 'saturation') {
        return [
          { id: 'id', latex: 'I_D', role: 'electron', symbolId: 'Id_mos', appearAt: 0.46, flyAt: 0.64, birthWorld: (_s, hx, hy) => [0.4 * hx, hy - 0.1, 0], skyXFrac: 0.34, skyYFrac: y },
          { id: 'eq', latex: '=', role: 'lattice', isOperator: true, appearAt: 0.72, flyAt: 0.72, birthWorld: () => [0, 0.7, 0], skyXFrac: 0.39, skyYFrac: y },
          { id: 'k', latex: '\\tfrac{1}{2} K_n', role: 'lattice', symbolId: 'Kn_mos', appearAt: 0.54, flyAt: 0.68, birthWorld: (_s, _hx, hy) => [0, hy + 0.2, 0], skyXFrac: 0.455, skyYFrac: y },
          { id: 'sat', latex: '(V_{GS}-V_T)^2(1+\\lambda\\Delta V_{DS})', role: 'electron', symbolId: 'Qn', appearAt: 0.60, flyAt: 0.70, birthWorld: (_s, _hx, hy) => [-0.2, hy - 0.1, 0.2], skyXFrac: 0.62, skyYFrac: y },
        ];
      }
      return [
        { id: 'id', latex: 'I_D', role: 'electron', symbolId: 'Id_mos', appearAt: 0.46, flyAt: 0.64, birthWorld: (_s, hx, hy) => [0.4 * hx, hy - 0.1, 0], skyXFrac: 0.34, skyYFrac: y },
        { id: 'eq', latex: '=', role: 'lattice', isOperator: true, appearAt: 0.72, flyAt: 0.72, birthWorld: () => [0, 0.7, 0], skyXFrac: 0.39, skyYFrac: y },
        { id: 'k', latex: 'K_n', role: 'lattice', symbolId: 'Kn_mos', appearAt: 0.54, flyAt: 0.68, birthWorld: (_s, _hx, hy) => [0, hy + 0.2, 0], skyXFrac: 0.445, skyYFrac: y },
        { id: 'trap', latex: '\\big[(V_{GS}-V_T)V_{DS}-\\tfrac{1}{2}V_{DS}^2\\big]', role: 'electron', symbolId: 'Qn', appearAt: 0.60, flyAt: 0.70, birthWorld: (_s, _hx, hy) => [-0.2, hy - 0.1, 0.2], skyXFrac: 0.62, skyYFrac: y },
      ];
  }
}

/**
 * World-Anchored Living Mathematical Symbol Layer.
 * - Pre-formula phase: hidden so physical intuition comes first.
 * - Pictographic emergence: physical terms condense directly beside their 3D origins and rise cleanly into the high sky band,
 *   while pure operators (`=`, `+`) gently appear once terms arrive.
 * - Free Multi-Branch Expansion: users can open ANY sibling or nested symbol simultaneously without retreating or pressing Esc.
 */
export class SpatialSymbolDirector {
  private container: HTMLElement;
  private onHoverSymbol: (target: string | null) => void;
  private onDiveSymbol: (symbolId: string) => void;
  private onPopDive: (toIndex?: number) => void;
  private onSetDivePath?: (symbolIds: string[]) => void;

  private activeStageKey = '';
  private tokenEls = new Map<string, HTMLElement>();
  private tokenDefs: FloatingTokenDef[] = [];
  private anchorCoords = new Map<string, { x: number; y: number }>();
  private inlineUnfoldRow: HTMLElement | null = null;
  private deepBracketEl: HTMLElement | null = null;
  private lastDiveStackKey = '';
  private expandedPaths = new Set<string>();
  private activeFocusSym: string | null = null;
  private dirtyExpand = false;
  private lastSyncedDiveDepth = 0;
  private cachedTokenWidths = new Map<string, number>();
  private lastLayoutDimKey = '';

  constructor(
    container: HTMLElement,
    onHoverSymbol: (target: string | null) => void,
    onDiveSymbol: (symbolId: string) => void,
    onPopDive?: (toIndex?: number) => void,
    onSetDivePath?: (symbolIds: string[]) => void
  ) {
    this.container = container;
    this.onHoverSymbol = onHoverSymbol;
    this.onDiveSymbol = onDiveSymbol;
    this.onPopDive = onPopDive ?? (() => {});
    this.onSetDivePath = onSetDivePath;

    this.container.addEventListener('selectstart', (e) => e.preventDefault());
    this.container.addEventListener('dragstart', (e) => e.preventDefault());
    this.container.addEventListener('copy', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
  }

  getAnchorCoord(symbolId: string): { x: number; y: number } | null {
    return this.anchorCoords.get(symbolId) ?? null;
  }

  hasSymbol(symbolId: string): boolean {
    return this.tokenDefs.some((d) => d.symbolId === symbolId);
  }

  getRiseTrails(
    world: SiliconWorld3D,
    snap: PhysicsSnapshot,
    t: number
  ): { x0: number; y0: number; x1: number; y1: number; color: string; opacity: number }[] {
    if (t < 0.48 || t > 0.92 || this.expandedPaths.size > 0) return [];
    const dims = world.getDimensions();
    const out: { x0: number; y0: number; x1: number; y1: number; color: string; opacity: number }[] = [];
    for (const def of this.tokenDefs) {
      if (def.isOperator || !def.symbolId) continue;
      const flyP = smoothstep(def.flyAt, def.flyAt + 0.18, t);
      if (flyP <= 0.04 || flyP >= 0.96) continue;
      const birthScr = world.projectToScreen(def.birthWorld(snap, dims.halfX, dims.halfY));
      const cur = this.anchorCoords.get(def.symbolId);
      if (!birthScr.visible || !cur) continue;
      out.push({
        x0: birthScr.x,
        y0: birthScr.y,
        x1: cur.x,
        y1: cur.y,
        color: def.role,
        opacity: Math.sin(flyP * Math.PI) * 0.42,
      });
    }
    return out;
  }

  private mountStageTokens(
    stageKey: string,
    stage: StageId,
    equilibriumBalance: boolean,
    lampOn: boolean,
    mosfetRegime: 'cutoff-subthreshold' | 'linear' | 'saturation' = 'linear',
    illuminatedNonEq = false
  ): void {
    this.activeStageKey = stageKey;
    this.container.innerHTML = '';
    this.tokenEls.clear();
    this.inlineUnfoldRow = null;
    this.deepBracketEl = null;
    this.lastDiveStackKey = '';
    this.expandedPaths.clear();
    this.activeFocusSym = null;
    this.dirtyExpand = false;
    this.lastSyncedDiveDepth = 0;
    this.cachedTokenWidths.clear();
    this.lastLayoutDimKey = '';
    this.tokenDefs = buildTokensForStage(stage, equilibriumBalance, mosfetRegime, illuminatedNonEq);
    const roles = getRoleColors(lampOn);

    for (const def of this.tokenDefs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'world-sym-token';
      btn.style.color = roles[def.role];
      guardFormulaButton(btn);
      if (def.symbolId) {
        btn.dataset.symbolId = def.symbolId;
        btn.title = '点击自由原位展开（可同时展开多个符号）';
        btn.addEventListener('pointerenter', () => this.onHoverSymbol(`sym:${def.symbolId}`));
        btn.addEventListener('pointerleave', () => this.onHoverSymbol(null));
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          window.getSelection()?.removeAllRanges();
          if (def.symbolId) {
            this.expandedPaths.add(def.symbolId);
            this.activeFocusSym = def.symbolId;
            this.dirtyExpand = true;
            this.onDiveSymbol(def.symbolId);
          }
        });
      } else {
        btn.style.cursor = 'default';
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          window.getSelection()?.removeAllRanges();
        });
      }
      renderFormulaHTML(def.latex, btn);
      this.container.appendChild(btn);
      this.tokenEls.set(def.id, btn);
    }
  }

  private buildRecursiveBracket(
    pathKey: string,
    symId: string,
    depth: number,
    snap: PhysicsSnapshot,
    lampOn: boolean
  ): HTMLElement {
    const node = getSymbolNode(symId);
    const roles = getRoleColors(lampOn);
    const isFocus = symId === this.activeFocusSym;

    const wrap = document.createElement('span');
    wrap.className = `inline-bracket depth-${Math.min(depth, 3)} ${isFocus ? 'deepest' : ''}`;
    wrap.style.borderColor = roles[node.role];
    if (isFocus) {
      this.deepBracketEl = wrap;
    }

    const openB = document.createElement('span');
    openB.className = 'bracket-punct';
    openB.style.color = roles[node.role];
    openB.textContent = '[';
    wrap.appendChild(openB);

    for (const child of node.unfoldedTokens) {
      const childPath = child.symbolId ? `${pathKey}>${child.symbolId}` : '';
      if (child.symbolId && this.expandedPaths.has(childPath)) {
        wrap.appendChild(this.buildRecursiveBracket(childPath, child.symbolId, depth + 1, snap, lampOn));
        continue;
      }
      const cBtn = document.createElement('button');
      cBtn.type = 'button';
      cBtn.className = `inline-child-btn ${child.symbolId ? 'clickable' : ''}`;
      cBtn.style.color = roles[child.role];
      guardFormulaButton(cBtn);
      renderFormulaHTML(child.latex, cBtn);
      if (child.symbolId) {
        cBtn.title = '点击展开此符号（不关闭其他已展开项）';
        cBtn.addEventListener('pointerenter', () => this.onHoverSymbol(`sym:${child.symbolId}`));
        cBtn.addEventListener('pointerleave', () => this.onHoverSymbol(null));
        cBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          window.getSelection()?.removeAllRanges();
          this.expandedPaths.add(childPath);
          this.activeFocusSym = child.symbolId!;
          this.dirtyExpand = true;
          if (this.onSetDivePath) {
            this.onSetDivePath(childPath.split('>'));
          } else {
            this.onDiveSymbol(child.symbolId!);
          }
        });
      } else {
        cBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          window.getSelection()?.removeAllRanges();
        });
      }
      wrap.appendChild(cBtn);
    }

    // Subscript fold-back tag (folds ONLY this branch path & its descendants, keeping siblings open!)
    const subBtn = document.createElement('button');
    subBtn.type = 'button';
    subBtn.className = 'bracket-sub-fold';
    subBtn.style.color = roles[node.role];
    subBtn.title = '仅折叠这一支（其他分支保持展开）';
    guardFormulaButton(subBtn);
    renderFormulaHTML(`\\text{]}_{${node.symbol}}`, subBtn);
    subBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      window.getSelection()?.removeAllRanges();
      for (const p of [...this.expandedPaths]) {
        if (p === pathKey || p.startsWith(`${pathKey}>`)) {
          this.expandedPaths.delete(p);
        }
      }
      if (this.expandedPaths.size === 0) {
        this.activeFocusSym = null;
        this.onPopDive(0);
      } else {
        const remaining = [...this.expandedPaths];
        const lastChain = remaining[remaining.length - 1].split('>');
        this.activeFocusSym = lastChain[lastChain.length - 1];
        this.dirtyExpand = true;
        this.onSetDivePath?.(lastChain);
      }
    });
    wrap.appendChild(subBtn);

    if (isFocus) {
      wrap.dataset.deepValSym = symId;
    }

    return wrap;
  }

  private mountInlineUnfold(snap: PhysicsSnapshot, lampOn: boolean): void {
    if (this.inlineUnfoldRow) {
      this.inlineUnfoldRow.remove();
      this.inlineUnfoldRow = null;
    }
    this.deepBracketEl = null;
    this.dirtyExpand = false;

    if (this.expandedPaths.size === 0) return;

    const roles = getRoleColors(lampOn);
    const focusId = this.activeFocusSym ?? [...this.expandedPaths][0].split('>')[0];
    const topNode = getSymbolNode(focusId);

    const row = document.createElement('div');
    row.className = 'inline-unfold-equation';

    const eqLine = document.createElement('div');
    eqLine.className = 'inline-eq-line';

    const orderedDefs = [...this.tokenDefs].sort((a, b) => a.skyXFrac - b.skyXFrac);
    const renderedRoots = new Set<string>();
    for (const def of orderedDefs) {
      if (def.symbolId && this.expandedPaths.has(def.symbolId) && !renderedRoots.has(def.symbolId)) {
        renderedRoots.add(def.symbolId);
        eqLine.appendChild(this.buildRecursiveBracket(def.symbolId, def.symbolId, 0, snap, lampOn));
        continue;
      }
      // Once Sn is unpacked inline as [- Dn dn/dx]_Sn, omit the redundant "= +q Dn dn/dx" tail
      if (this.expandedPaths.has('Sn') && this.activeStageKey.startsWith('transport:diff') && (def.id === 'eq2' || def.id === 'dn' || def.id === 'grad')) {
        continue;
      }
      const spanBtn = document.createElement('button');
      spanBtn.type = 'button';
      spanBtn.className = `inline-child-btn ${def.symbolId ? 'clickable' : ''} root-neighbor`;
      spanBtn.style.color = roles[def.role];
      guardFormulaButton(spanBtn);
      renderFormulaHTML(def.latex, spanBtn);
      if (def.symbolId) {
        spanBtn.title = '点击同时展开此项';
        spanBtn.addEventListener('pointerenter', () => this.onHoverSymbol(`sym:${def.symbolId}`));
        spanBtn.addEventListener('pointerleave', () => this.onHoverSymbol(null));
        spanBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          window.getSelection()?.removeAllRanges();
          this.expandedPaths.add(def.symbolId!);
          this.activeFocusSym = def.symbolId!;
          this.dirtyExpand = true;
          this.onSetDivePath ? this.onSetDivePath([def.symbolId!]) : this.onDiveSymbol(def.symbolId!);
        });
      } else {
        spanBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          window.getSelection()?.removeAllRanges();
        });
      }
      eqLine.appendChild(spanBtn);
    }

    const whisper = document.createElement('div');
    whisper.className = 'inline-unfold-whisper';
    const valSpan = document.createElement('span');
    valSpan.className = 'inline-whisper-val';
    valSpan.dataset.unfoldVal = focusId;
    valSpan.style.color = roles[topNode.role];
    valSpan.textContent = `${topNode.evaluate(snap)}`;

    const textSpan = document.createElement('span');
    renderRichText(textSpan, `${topNode.nameZh} · ${topNode.intuition}`);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'inline-fold-all-btn';
    closeBtn.textContent = '全部收起 Esc';
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.expandedPaths.clear();
      this.activeFocusSym = null;
      this.onPopDive(0);
    });

    whisper.append(valSpan, textSpan, closeBtn);
    row.append(eqLine, whisper);
    this.container.appendChild(row);
    this.inlineUnfoldRow = row;
  }

  render(world: SiliconWorld3D, state: AppState, snap: PhysicsSnapshot): void {
    const mfReg = snap.mosfet?.regime ?? 'linear';
    const illNonEq = snap.transport.illuminatedNonEquilibrium;
    const stageKey = `${state.stage}:${state.params.equilibriumBalance ? 'eq' : 'diff'}:${state.lampOn ? 'light' : 'dark'}:${state.stage === 'mosfet' ? mfReg : ''}:${illNonEq ? 'ill' : ''}`;
    if (this.activeStageKey !== stageKey) {
      this.mountStageTokens(stageKey, state.stage, state.params.equilibriumBalance, state.lampOn, mfReg, illNonEq);
    }

    const dims = world.getDimensions();
    const t = state.emergenceT;
    const isMicroLattice = state.zoomScale >= 1.35;
    const isLawLayer = state.zoomScale < 0.32;

    // Sync store diveStack -> expandedPaths (supports popDive, breadcrumb jump, Esc, and programmatic diveSymbol)
    if (state.diveStack.length === 0 && this.expandedPaths.size > 0 && !this.dirtyExpand) {
      this.expandedPaths.clear();
      this.activeFocusSym = null;
      if (this.inlineUnfoldRow) {
        this.inlineUnfoldRow.remove();
        this.inlineUnfoldRow = null;
        this.deepBracketEl = null;
      }
    } else if (state.diveStack.length > 0 && this.expandedPaths.size === 0) {
      const chain = state.diveStack.map((d) => d.symbolId);
      for (let i = 0; i < chain.length; i++) {
        this.expandedPaths.add(chain.slice(0, i + 1).join('>'));
      }
      this.activeFocusSym = chain[chain.length - 1];
      this.dirtyExpand = true;
    } else if (state.diveStack.length < this.lastSyncedDiveDepth && !this.dirtyExpand) {
      const maxDepth = state.diveStack.length;
      const keepSet = new Set<string>(state.diveStack.map((d) => d.symbolId));
      for (const p of [...this.expandedPaths]) {
        const parts = p.split('>');
        if (parts.length > maxDepth || !keepSet.has(parts[parts.length - 1])) {
          this.expandedPaths.delete(p);
        }
      }
      if (maxDepth > 0 && this.expandedPaths.size === 0) {
        const chain = state.diveStack.map((d) => d.symbolId);
        for (let i = 0; i < chain.length; i++) {
          this.expandedPaths.add(chain.slice(0, i + 1).join('>'));
        }
      }
      this.activeFocusSym = maxDepth > 0 ? state.diveStack[maxDepth - 1].symbolId : null;
      this.dirtyExpand = true;
    }
    this.lastSyncedDiveDepth = state.diveStack.length;

    const isDiving = this.expandedPaths.size > 0;
    this.anchorCoords.clear();

    // Measure HUD exclusion rects dynamically so sky tokens NEVER collide with top-left or top-right controls
    const hudL = document.querySelector('.hud-top-left')?.getBoundingClientRect();
    const hudR = document.querySelector('.hud-top-right')?.getBoundingClientRect();
    const safeLeft = (hudL ? hudL.right : 280) + 18;
    const safeRight = (hudR ? hudR.left : dims.width - 300) - 18;
    const hudRBottom = hudR ? hudR.bottom : 76;
    const dimKey = `${dims.width}x${dims.height}`;
    if (this.lastLayoutDimKey !== dimKey) {
      this.lastLayoutDimKey = dimKey;
      this.cachedTokenWidths.clear();
    }

    const orderedDefs = [...this.tokenDefs].sort((a, b) => a.skyXFrac - b.skyXFrac);
    const gapPx = 10;
    let totalW = 0;
    for (const def of orderedDefs) {
      const el = this.tokenEls.get(def.id);
      if (!el) continue;
      let w = this.cachedTokenWidths.get(def.id);
      if (!w || w < 8) {
        w = el.offsetWidth || 36;
        this.cachedTokenWidths.set(def.id, w);
      }
      totalW += w;
    }
    totalW += Math.max(0, orderedDefs.length - 1) * gapPx;

    const availMid = Math.max(120, safeRight - safeLeft);
    const fitsMiddle = totalW <= availMid;
    const rowLeft = fitsMiddle
      ? safeLeft + (availMid - totalW) * 0.5
      : Math.max(safeLeft, (dims.width - totalW) * 0.5);
    const skyY = fitsMiddle
      ? Math.max(40, dims.height * 0.068)
      : Math.max(82, hudRBottom + 18);

    const skyTargetX = new Map<string, number>();
    let cursorX = rowLeft;
    for (const def of orderedDefs) {
      const w = this.cachedTokenWidths.get(def.id) ?? 36;
      skyTargetX.set(def.id, cursorX + w * 0.5);
      cursorX += w + gapPx;
    }

    for (const def of this.tokenDefs) {
      const el = this.tokenEls.get(def.id);
      if (!el) continue;

      const visibility = def.isOperator
        ? smoothstep(def.appearAt - 0.04, def.appearAt + 0.14, t)
        : smoothstep(def.appearAt - 0.08, def.appearAt + 0.06, t);
      const flyToSky = def.isOperator ? 1 : smoothstep(def.flyAt, def.flyAt + 0.18, t);

      if (visibility < 0.02 || isDiving || isMicroLattice || isLawLayer) {
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
        continue;
      }

      const birthScr = world.projectToScreen(def.birthWorld(snap, dims.halfX, dims.halfY));
      const skyX = skyTargetX.get(def.id) ?? def.skyXFrac * dims.width;
      const bx = birthScr.visible ? birthScr.x : skyX;
      const by = birthScr.visible ? birthScr.y - 24 : skyY;

      const arc = Math.sin(flyToSky * Math.PI) * -22;
      const x = bx * (1 - flyToSky) + skyX * flyToSky;
      const y = by * (1 - flyToSky) + skyY * flyToSky + arc;

      const halfW = (this.cachedTokenWidths.get(def.id) ?? 36) * 0.5;
      el.style.left = `${Math.max(halfW + 16, Math.min(dims.width - halfW - 16, x))}px`;
      el.style.top = `${Math.max(36, Math.min(dims.height - 96, y))}px`;
      el.style.opacity = `${visibility}`;
      el.style.pointerEvents = visibility > 0.3 && def.symbolId ? 'auto' : 'none';
      el.style.background = flyToSky > 0.85 ? '' : 'transparent';
      el.classList.remove('dived-active');

      if (def.symbolId) {
        this.anchorCoords.set(def.symbolId, { x, y });
      }
    }

    const diveKey = `${[...this.expandedPaths].sort().join('|')}:${this.activeFocusSym ?? ''}:${state.lampOn ? 'L' : 'D'}`;
    if (this.dirtyExpand || diveKey !== this.lastDiveStackKey) {
      this.lastDiveStackKey = diveKey;
      if (isDiving) {
        this.mountInlineUnfold(snap, state.lampOn);
      } else if (this.inlineUnfoldRow) {
        this.inlineUnfoldRow.remove();
        this.inlineUnfoldRow = null;
        this.deepBracketEl = null;
      }
    }

    if (this.inlineUnfoldRow) {
      this.inlineUnfoldRow.style.display = isLawLayer || isMicroLattice ? 'none' : 'flex';
    }

    if (this.inlineUnfoldRow && isDiving && !isLawLayer && !isMicroLattice) {
      const topId = this.activeFocusSym ?? [...this.expandedPaths][0].split('>')[0];
      const topNode = getSymbolNode(topId);
      const valEl = this.inlineUnfoldRow.querySelector('[data-unfold-val]') as HTMLElement | null;
      if (valEl) valEl.textContent = topNode.evaluate(snap);

      const uW = this.inlineUnfoldRow.offsetWidth || 480;
      const fitsRowMid = uW <= availMid;
      let centerX = fitsRowMid
        ? safeLeft + availMid * 0.5
        : Math.max(safeLeft + uW * 0.5, dims.width * 0.5);
      centerX = Math.max(uW * 0.5 + 16, Math.min(dims.width - uW * 0.5 - 16, centerX));
      const topY = fitsRowMid ? 44 : Math.max(84, hudRBottom + 12);
      this.inlineUnfoldRow.style.left = `${centerX}px`;
      this.inlineUnfoldRow.style.top = `${topY}px`;

      const targetRect = this.deepBracketEl?.getBoundingClientRect();
      if (targetRect && targetRect.width > 0) {
        this.anchorCoords.set(topId, {
          x: targetRect.left + targetRect.width * 0.5,
          y: targetRect.top + targetRect.height * 0.65,
        });
      }
    }
  }
}
