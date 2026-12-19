import type { PhysicsSnapshot } from '../physics/snapshot';
import type { AppParams, AppState, StageId } from '../state/types';
import type { SiliconWorld3D } from '../world3d/SiliconWorld3D';
import { renderRichText } from '../utils/richText';

interface HandleSpec {
  id: string;
  label: string;
  axis: 'x' | 'y' | 'contact' | 'growth' | 'toggle';
  paramKey?: keyof AppParams;
  min?: number;
  max?: number;
  step?: number;
  scale?: 'linear' | 'log10';
  sensitivity?: number; // units per 120px drag
  unit: string;
  worldPos: (snap: PhysicsSnapshot, hx: number, hy: number, hz: number) => [number, number, number];
  visible?: (state: AppState, snap: PhysicsSnapshot) => boolean;
  readValue: (state: AppState, snap: PhysicsSnapshot) => string;
  onToggle?: () => void;
}

function fmtSci(v: number): string {
  const exp = Math.floor(Math.log10(Math.max(1, v)));
  const mant = v / Math.pow(10, exp);
  const supMap: Record<string, string> = {
    '0': '⁰',
    '1': '¹',
    '2': '²',
    '3': '³',
    '4': '⁴',
    '5': '⁵',
    '6': '⁶',
    '7': '⁷',
    '8': '⁸',
    '9': '⁹',
    '-': '⁻',
  };
  const sup = String(exp)
    .split('')
    .map((ch) => supMap[ch] ?? ch)
    .join('');
  return `${mant.toFixed(1)}×10${sup}`;
}

/**
 * Object-Attached Diegetic Controls:
 * Every slider and switch lives directly on the 3D crystal region, electrode,
 * oxide layer, or base wall it physically governs—eliminating disconnected control panels.
 */
export class DiegeticHandles {
  private container: HTMLElement;
  private onParamChange: <K extends keyof AppParams>(key: K, val: AppParams[K]) => void;
  private onContactChange: (progress: number) => void;
  private onGrowthChange: (growth: number) => void;
  private onStageMutate: (stage: StageId) => void;
  private onToggleBalance: () => void;
  private onCycleDoping: () => void;

  private activeStageKey = '';
  private handleEls = new Map<string, HTMLElement>();
  private specs: HandleSpec[] = [];
  private popoverEl: HTMLElement | null = null;
  private popoverKey: string | null = null;
  private lastStateRef: AppState | null = null;

  private getCurrentRecombToggle<K extends 'mode' | 'material' | 'model'>(
    kind: K
  ): K extends 'mode' ? 'transient' | 'spatial' : K extends 'material' ? 'n' | 'p' : 'constant-tau' | 'coupled-mechanisms' {
    const p = this.lastStateRef?.params;
    if (kind === 'mode') return ((p?.recombMode ?? 'transient') === 'transient' ? 'spatial' : 'transient') as never;
    if (kind === 'material') return ((p?.recombMaterial ?? 'n') === 'n' ? 'p' : 'n') as never;
    return ((p?.recombModel ?? 'constant-tau') === 'constant-tau' ? 'coupled-mechanisms' : 'constant-tau') as never;
  }

  constructor(
    container: HTMLElement,
    callbacks: {
      onParamChange: <K extends keyof AppParams>(key: K, val: AppParams[K]) => void;
      onContactChange: (progress: number) => void;
      onGrowthChange: (growth: number) => void;
      onStageMutate: (stage: StageId) => void;
      onToggleBalance: () => void;
      onCycleDoping: () => void;
    }
  ) {
    this.container = container;
    this.onParamChange = callbacks.onParamChange;
    this.onContactChange = callbacks.onContactChange;
    this.onGrowthChange = callbacks.onGrowthChange;
    this.onStageMutate = callbacks.onStageMutate;
    this.onToggleBalance = callbacks.onToggleBalance;
    this.onCycleDoping = callbacks.onCycleDoping;

    window.addEventListener('pointerdown', (e) => {
      if (!this.popoverEl) return;
      const target = e.target as Node | null;
      if (target && !this.popoverEl.contains(target) && !this.popoverEl.parentElement?.contains(target)) {
        this.popoverEl.remove();
        this.popoverEl = null;
        this.popoverKey = null;
      }
    });
  }

  private buildSpecs(stage: StageId): HandleSpec[] {
    const commonT: HandleSpec = {
      id: 'T',
      label: '🌡 温度 $T$',
      axis: 'x',
      paramKey: 'T',
      min: 50,
      max: 720,
      step: 5,
      sensitivity: 280,
      unit: 'K',
      worldPos: (_s, hx, hy, hz) => [-hx * 0.72, -hy - 0.12, hz * 0.8],
      readValue: (st) => `${st.params.T.toFixed(0)} K`,
    };

    switch (stage) {
      case 'lattice':
        return [
          commonT,
          {
            id: 'atomSpacing',
            label: '⟷ 原子间距 $r/r_0$',
            axis: 'x',
            paramKey: 'atomSpacing',
            min: 1.0,
            max: 2.2,
            step: 0.02,
            sensitivity: 0.8,
            unit: 'r₀',
            worldPos: (_s, hx, hy, hz) => [hx * 0.42, -hy - 0.12, hz * 0.8],
            readValue: (st) =>
              st.params.atomSpacing <= 1.05
                ? `${st.params.atomSpacing.toFixed(2)} r₀ (成键晶体)`
                : st.params.atomSpacing >= 1.9
                  ? `${st.params.atomSpacing.toFixed(2)} r₀ (孤立原子)`
                  : `${st.params.atomSpacing.toFixed(2)} r₀ (正在靠近)`,
          },
        ];
      case 'doping':
        return [
          {
            id: 'dopingType',
            label: '⇄ 掺杂原子',
            axis: 'toggle',
            unit: '',
            worldPos: () => [0, 0.05, 0.9],
            readValue: (st) =>
              st.params.dopingType === 'n'
                ? '磷 P⁺ (N型)'
                : st.params.dopingType === 'p'
                  ? '硼 B⁻ (P型)'
                  : st.params.dopingType === 'compensated'
                    ? '磷+硼 (杂质补偿)'
                    : '纯硅',
            onToggle: this.onCycleDoping,
          },
          {
            id: 'Nd',
            label: '施主 $N_D$',
            axis: 'x',
            paramKey: 'Nd',
            min: 14,
            max: 19,
            step: 0.1,
            scale: 'log10',
            sensitivity: 3.0,
            unit: 'cm⁻³',
            visible: (st) => st.params.dopingType === 'n' || st.params.dopingType === 'compensated',
            worldPos: (_s, hx, hy, hz) => [hx * 0.48, -hy - 0.12, hz * 0.7],
            readValue: (st) => fmtSci(st.params.Nd),
          },
          {
            id: 'Na',
            label: '受主 $N_A$',
            axis: 'x',
            paramKey: 'Na',
            min: 14,
            max: 19,
            step: 0.1,
            scale: 'log10',
            sensitivity: 3.0,
            unit: 'cm⁻³',
            visible: (st) => st.params.dopingType === 'p' || st.params.dopingType === 'compensated',
            worldPos: (_s, hx, hy, hz) => [hx * 0.02, -hy - 0.12, hz * 0.7],
            readValue: (st) => fmtSci(st.params.Na),
          },
          commonT,
        ];
      case 'drift':
        return [
          {
            id: 'Eext',
            label: '⇅ 外加电场 $\\mathcal{E}$',
            axis: 'y',
            paramKey: 'Eext',
            min: -25000,
            max: 25000,
            step: 100,
            sensitivity: 8000,
            unit: 'V/cm',
            worldPos: (_s, hx) => [hx + 0.28, 0, 0],
            readValue: (st, sc) => `${(st.params.Eext / 1000).toFixed(2)} kV/cm${sc.drift.satRatio > 0.65 ? ' (近饱和)' : ''}`,
          },
          {
            id: 'Nd',
            label: '施主掺杂 $N_D$',
            axis: 'x',
            paramKey: 'Nd',
            min: 14,
            max: 19,
            step: 0.1,
            scale: 'log10',
            sensitivity: 3.0,
            unit: 'cm⁻³',
            worldPos: (_s, hx, hy, hz) => [hx * 0.48, -hy - 0.12, hz * 0.7],
            readValue: (st) => fmtSci(st.params.Nd),
          },
          commonT,
        ];
      case 'transport':
        return [
          {
            id: 'gradStrength',
            label: '⇄ 浓度梯度 $\\nabla n$',
            axis: 'x',
            paramKey: 'gradStrength',
            min: 0,
            max: 1,
            step: 0.02,
            sensitivity: 0.8,
            unit: '',
            worldPos: (_s, hx, hy, hz) => [-hx * 0.45, -hy - 0.12, hz * 0.8],
            readValue: (st) => st.params.gradStrength.toFixed(2),
          },
          {
            id: 'Eext',
            label: '⇅ 外加电场 $\\mathcal{E}$',
            axis: 'y',
            paramKey: 'Eext',
            min: -500,
            max: 500,
            step: 10,
            sensitivity: 450,
            unit: 'V/cm',
            visible: (st) => !st.params.equilibriumBalance,
            worldPos: (_s, hx) => [hx + 0.25, 0, 0],
            readValue: (st) => `${st.params.Eext.toFixed(0)} V/cm`,
          },
          {
            id: 'eqBalance',
            label: '实验模式 A/B/C',
            axis: 'toggle',
            unit: '',
            worldPos: (_s, hx, hy, hz) => [hx * 0.48, -hy - 0.12, hz * 0.8],
            readValue: (st) =>
              st.params.transportMode === 'equilibrium'
                ? 'C·非均匀热平衡(J=0)'
                : st.params.transportMode === 'competition'
                  ? 'B·漂移扩散竞争'
                  : 'A·零场纯扩散',
            onToggle: this.onToggleBalance,
          },
          commonT,
        ];
      case 'recombination':
        return [
          {
            id: 'lightFlux',
            label: '☀ 左侧光照强度',
            axis: 'x',
            paramKey: 'lightFlux',
            min: 0,
            max: 1,
            step: 0.02,
            sensitivity: 0.8,
            unit: '',
            worldPos: (_s, hx, hy, hz) => [-hx * 0.72, hy * 0.65, hz * 0.7],
            readValue: (st) => `${Math.round(st.params.lightFlux * 100)}%`,
          },
          {
            id: 'tauN_us',
            label: '⏳ 复合寿命 $\\tau$',
            axis: 'x',
            paramKey: 'tauN_us',
            min: 0.1,
            max: 4.0,
            step: 0.05,
            sensitivity: 2.5,
            unit: 'μs',
            worldPos: (_s, hx, hy, hz) => [hx * 0.35, -hy - 0.12, hz * 0.8],
            readValue: (st, sc) => `${st.params.tauN_us.toFixed(2)} μs (${sc.recomb.lengthSymbol}=${sc.recomb.L_um.toFixed(0)} μm)`,
          },
          {
            id: 'recombTime_us',
            label: '⏱ 演化时刻 $t$',
            axis: 'x',
            paramKey: 'recombTime_us',
            min: 0,
            max: 8.0,
            step: 0.05,
            sensitivity: 4.0,
            unit: 'μs',
            visible: (st) => st.params.recombMode === 'transient',
            worldPos: (_s, hx, hy, hz) => [-hx * 0.15, -hy - 0.12, hz * 0.8],
            readValue: (_st, sc) => `${sc.recomb.time_us.toFixed(2)} μs`,
          },
          {
            id: 'recombMode',
            label: '模式 A/B',
            axis: 'toggle',
            unit: '',
            worldPos: (_s, hx, hy, hz) => [-hx * 0.65, hy + 0.12, hz * 0.7],
            readValue: (st) => (st.params.recombMode === 'spatial' ? 'B·边界空间扩散' : 'A·均匀时间响应'),
            onToggle: () =>
              this.onParamChange('recombMode', this.getCurrentRecombToggle('mode')),
          },
          {
            id: 'recombMaterial',
            label: '材料 N/P',
            axis: 'toggle',
            unit: '',
            worldPos: (_s, _hx, hy, hz) => [0.0, hy + 0.12, hz * 0.7],
            readValue: (st) => (st.params.recombMaterial === 'p' ? 'P型 (少子 e⁻)' : 'N型 (少子 h⁺)'),
            onToggle: () =>
              this.onParamChange('recombMaterial', this.getCurrentRecombToggle('material')),
          },
          {
            id: 'recombModel',
            label: '寿命模型',
            axis: 'toggle',
            unit: '',
            worldPos: (_s, hx, hy, hz) => [hx * 0.65, hy + 0.12, hz * 0.7],
            readValue: (st) => (st.params.recombModel === 'coupled-mechanisms' ? '三机制耦合' : '恒定有效τ'),
            onToggle: () =>
              this.onParamChange('recombModel', this.getCurrentRecombToggle('model')),
          },
          commonT,
        ];
      case 'pn':
        return [
          {
            id: 'contact',
            label: '⟷ 推拢接触',
            axis: 'contact',
            unit: '',
            worldPos: (s, _hx, hy) => [s.contact.gapNorm * 0.65, -hy - 0.56, 0.4],
            readValue: (st) =>
              st.contactProgress >= 0.99 ? '已结合（可拖开）' : `靠拢 ${Math.round(st.contactProgress * 100)}%`,
          },
          {
            id: 'Vbias',
            label: '⇅ 外部电压 $V$',
            axis: 'y',
            paramKey: 'Vbias',
            min: -3.0,
            max: 0.9,
            step: 0.02,
            sensitivity: 1.8,
            unit: 'V',
            visible: (st) => st.contactProgress > 0.7,
            worldPos: (s, hx) => [hx + s.contact.gapNorm * 0.65 + 0.25, 0, 0],
            readValue: (st) => `${st.params.Vbias >= 0 ? '+' : ''}${st.params.Vbias.toFixed(2)} V`,
          },
          {
            id: 'Na',
            label: 'P区掺硼 $N_A$',
            axis: 'x',
            paramKey: 'Na',
            min: 15,
            max: 18,
            step: 0.1,
            scale: 'log10',
            sensitivity: 2.5,
            unit: 'cm⁻³',
            worldPos: (s, hx, hy, hz) => [-hx * 0.62 - s.contact.gapNorm * 0.65, -hy - 0.12, hz * 0.6],
            readValue: (st) => fmtSci(st.params.Na),
          },
          {
            id: 'Nd',
            label: 'N区掺磷 $N_D$',
            axis: 'x',
            paramKey: 'Nd',
            min: 15,
            max: 18,
            step: 0.1,
            scale: 'log10',
            sensitivity: 2.5,
            unit: 'cm⁻³',
            worldPos: (s, hx, hy, hz) => [hx * 0.62 + s.contact.gapNorm * 0.65, -hy - 0.12, hz * 0.6],
            readValue: (st) => fmtSci(st.params.Nd),
          },
          {
            id: 'Wp_um',
            label: 'P区宽 $W_P$',
            axis: 'x',
            paramKey: 'Wp_um',
            min: 1.0,
            max: 60.0,
            step: 0.5,
            sensitivity: 28,
            unit: 'μm',
            worldPos: (s, hx, hy, hz) => [-hx * 0.72 - s.contact.gapNorm * 0.65, hy + 0.08, hz * 0.85],
            readValue: (st, sc) =>
              `${st.params.Wp_um.toFixed(1)} μm${sc.pn && st.params.Wp_um < sc.pn.Ln_um * 0.5 ? ' (短基区)' : ''}`,
          },
          {
            id: 'Wn_um',
            label: 'N区宽 $W_N$',
            axis: 'x',
            paramKey: 'Wn_um',
            min: 1.0,
            max: 60.0,
            step: 0.5,
            sensitivity: 28,
            unit: 'μm',
            worldPos: (s, hx, hy, hz) => [hx * 0.72 + s.contact.gapNorm * 0.65, hy + 0.08, hz * 0.85],
            readValue: (st, sc) =>
              `${st.params.Wn_um.toFixed(1)} μm${sc.pn && st.params.Wn_um < sc.pn.Lp_um * 0.5 ? ' (短基区)' : ''}`,
          },
          {
            id: 'pnIncludeRG',
            label: '电流模型',
            axis: 'toggle',
            unit: '',
            worldPos: (_s, _hx, hy, hz) => [0, -hy - 0.14, hz * 0.85],
            readValue: (st) => (st.params.pnIncludeRG ? '肖克利+势垒RG' : '理想肖克利'),
            onToggle: () => this.onParamChange('pnIncludeRG', !this.lastStateRef?.params.pnIncludeRG),
          },
        ];
      case 'solar':
        return [
          {
            id: 'lightFlux',
            label: '☀ 光照强度',
            axis: 'x',
            paramKey: 'lightFlux',
            min: 0.0,
            max: 1.0,
            step: 0.02,
            sensitivity: 0.9,
            unit: 'sun',
            worldPos: (_s, hx, hy, hz) => [hx * 0.48, -hy - 0.14, hz * 0.75],
            readValue: (st, sc) => `${Math.round(st.params.lightFlux * 100)}% (Jsc=${sc.solar?.Jsc_mAcm2.toFixed(1) ?? '0'} mA/cm²)`,
          },
          {
            id: 'Vbias',
            label: '⇅ 负载电压 $V$',
            axis: 'y',
            paramKey: 'Vbias',
            min: 0.0,
            max: 0.78,
            step: 0.02,
            sensitivity: 0.85,
            unit: 'V',
            worldPos: (_s, hx) => [hx + 0.25, 0, 0],
            readValue: (st, sc) => `${st.params.Vbias.toFixed(2)} V (Voc=${sc.solar?.Voc_V.toFixed(2) ?? '0'}V)`,
          },
          commonT,
        ];
      case 'bjt':
        return [
          {
            id: 'growth',
            label: '⟷ 结构生长 (PN结➔三极管)',
            axis: 'growth',
            unit: '',
            worldPos: (_s, hx, hy, hz) => [-hx * 0.35, -hy - 0.14, hz * 0.85],
            readValue: (st) => (st.deviceGrowth >= 0.99 ? '已长成 (可回拖)' : `${Math.round(st.deviceGrowth * 100)}%`),
          },
          {
            id: 'Wb_um',
            label: '⟷ 基区厚度 $W_B$',
            axis: 'x',
            paramKey: 'Wb_um',
            min: 0.4,
            max: 24,
            step: 0.2,
            sensitivity: 12,
            unit: 'μm',
            worldPos: (_s, hx, hy, hz) => [0.28 * hx, -hy - 0.14, hz * 0.85],
            readValue: (st, s) => `${(s.bjt?.Wb_um ?? st.params.Wb_um).toFixed(1)} μm (β=${s.bjt?.beta.toFixed(0) ?? '—'})`,
          },
          {
            id: 'Vbe',
            label: '⇅ 发射结 $V_{BE}$',
            axis: 'y',
            paramKey: 'Vbe',
            min: 0.2,
            max: 0.85,
            step: 0.01,
            sensitivity: 0.5,
            unit: 'V',
            worldPos: (_s, hx) => [-hx - 0.25, 0, 0],
            readValue: (st) => `${st.params.Vbe.toFixed(2)} V`,
          },
          {
            id: 'Vce',
            label: '⇅ 集电极 $V_{CE}$',
            axis: 'y',
            paramKey: 'Vce',
            min: 0.05,
            max: 5.0,
            step: 0.05,
            sensitivity: 2.5,
            unit: 'V',
            worldPos: (s, hx) => [hx + (s.contact.collectorGapNorm ?? 0) * 0.85 + 0.25, 0, 0],
            readValue: (st) => `${st.params.Vce.toFixed(2)} V`,
          },
        ];
      case 'ms':
        return [
          {
            id: 'contact',
            label: '⟷ 推拢接触',
            axis: 'contact',
            unit: '',
            worldPos: (s, _hx, hy) => [s.contact.gapNorm * 0.65, -hy - 0.56, 0.4],
            readValue: (st) => (st.contactProgress >= 0.99 ? '已结合' : `结合 ${Math.round(st.contactProgress * 100)}%`),
          },
          {
            id: 'phiM',
            label: '金属功函 $\\phi_m$',
            axis: 'x',
            paramKey: 'phiM',
            min: 4.0,
            max: 5.2,
            step: 0.02,
            sensitivity: 0.9,
            unit: 'eV',
            worldPos: (s, hx, hy, hz) => [-hx * 0.58 - s.contact.gapNorm * 0.65, -hy - 0.12, hz * 0.7],
            readValue: (st) => `${st.params.phiM.toFixed(2)} eV`,
          },
          {
            id: 'pinningS',
            label: '界面钉扎 $S$',
            axis: 'x',
            paramKey: 'pinningS',
            min: 0.05,
            max: 1.0,
            step: 0.05,
            sensitivity: 0.85,
            unit: '',
            worldPos: (s, hx, hy, hz) => [-hx * 0.70 - s.contact.gapNorm * 0.65, hy + 0.08, hz * 0.85],
            readValue: (st) =>
              st.params.pinningS > 0.85
                ? `S=${st.params.pinningS.toFixed(2)} (理想)`
                : st.params.pinningS < 0.25
                  ? `S=${st.params.pinningS.toFixed(2)} (强钉扎)`
                  : `S=${st.params.pinningS.toFixed(2)} (部分钉扎)`,
          },
          {
            id: 'Nd',
            label: '$N_D$（调高看隧穿）',
            axis: 'x',
            paramKey: 'Nd',
            min: 15,
            max: 19.3,
            step: 0.1,
            scale: 'log10',
            sensitivity: 3.0,
            unit: 'cm⁻³',
            worldPos: (s, hx, hy, hz) => [hx * 0.6 + s.contact.gapNorm * 0.65, -hy - 0.12, hz * 0.7],
            readValue: (st, sc) => `${fmtSci(st.params.Nd)} (${sc.ms?.contactType === 'schottky' ? '肖特基' : '欧姆'})`,
          },
          {
            id: 'Vbias',
            label: '⇅ 偏压 $V$',
            axis: 'y',
            paramKey: 'Vbias',
            min: -2.0,
            max: 0.7,
            step: 0.02,
            sensitivity: 1.5,
            unit: 'V',
            visible: (st) => st.contactProgress > 0.7,
            worldPos: (s, hx) => [hx + s.contact.gapNorm * 0.65 + 0.25, 0, 0],
            readValue: (st) => `${st.params.Vbias.toFixed(2)} V`,
          },
        ];
      case 'jfet':
      case 'mesfet':
        return [
          {
            id: 'Vgs',
            label: stage === 'jfet' ? '⇅ 结栅压 $V_{GS}$' : '⇅ 肖特基栅 $V_{GS}$',
            axis: 'y',
            paramKey: 'Vgs',
            min: -3.2,
            max: stage === 'jfet' ? 0 : 0.85,
            step: 0.05,
            sensitivity: 2.0,
            unit: 'V',
            worldPos: (_s, _hx, hy) => [0, hy + 0.35, 0],
            readValue: (st) => `${st.params.Vgs.toFixed(2)} V`,
          },
          {
            id: 'Vds',
            label: '⇅ 漏电极 $V_{DS}$',
            axis: 'y',
            paramKey: 'Vds',
            min: 0.0,
            max: 5.5,
            step: 0.05,
            sensitivity: 2.8,
            unit: 'V',
            worldPos: (_s, hx) => [hx + 0.25, 0, 0],
            readValue: (st) => `${st.params.Vds.toFixed(2)} V`,
          },
          {
            id: 'fetA_um',
            label: stage === 'jfet' ? '半厚 $a$' : '沟道厚 $a$',
            axis: 'y',
            paramKey: 'fetA_um',
            min: 0.15,
            max: 1.0,
            step: 0.02,
            sensitivity: 0.5,
            unit: 'μm',
            worldPos: (_s, hx, hy, hz) => [hx * 0.62, -hy - 0.12, hz * 0.8],
            readValue: (st, sc) => `${st.params.fetA_um.toFixed(2)} μm (${sc.fet?.modeType === 'enhancement' ? '增强型' : '耗尽型'})`,
          },
          {
            id: 'Nd',
            label: '沟道掺杂 $N_D$',
            axis: 'x',
            paramKey: 'Nd',
            min: 15,
            max: 17.5,
            step: 0.1,
            scale: 'log10',
            sensitivity: 2.0,
            unit: 'cm⁻³',
            worldPos: (_s, hx, hy, hz) => [-hx * 0.45, -hy - 0.12, hz * 0.8],
            readValue: (st) => fmtSci(st.params.Nd),
          },
          ...(stage === 'mesfet'
            ? [
                {
                  id: 'phiM',
                  label: '栅功函 $\\phi_m$',
                  axis: 'x' as const,
                  paramKey: 'phiM' as const,
                  min: 4.5,
                  max: 5.2,
                  step: 0.02,
                  sensitivity: 0.6,
                  unit: 'eV',
                  worldPos: (_s: PhysicsSnapshot, hx: number, hy: number, hz: number) => [hx * 0.55, hy + 0.3, hz * 0.6] as [number, number, number],
                  readValue: (st: AppState) => `${st.params.phiM.toFixed(2)} eV`,
                },
                {
                  id: 'mesfetModePreset',
                  label: '⇄ 常开耗尽 / 常关增强',
                  axis: 'toggle' as const,
                  unit: '',
                  worldPos: (_s: PhysicsSnapshot, _hx: number, hy: number, hz: number) => [0, -hy - 0.14, hz * 0.85] as [number, number, number],
                  readValue: (_st: AppState, sc: PhysicsSnapshot) =>
                    sc.fet?.modeType === 'enhancement' ? '当前：常关增强型' : '当前：常开耗尽型',
                  onToggle: () => {
                    const isEnh = this.lastStateRef && this.lastStateRef.params.fetA_um <= 0.32 && this.lastStateRef.params.Nd <= 6e15;
                    if (isEnh) {
                      this.onParamChange('Nd', 2e16);
                      this.onParamChange('fetA_um', 0.50);
                      this.onParamChange('phiM', 4.95);
                      this.onParamChange('Vgs', -0.6);
                    } else {
                      this.onParamChange('Nd', 4e15);
                      this.onParamChange('fetA_um', 0.24);
                      this.onParamChange('phiM', 5.00);
                      this.onParamChange('Vgs', 0.68);
                    }
                  },
                },
              ]
            : []),
          {
            id: 'swapGate',
            label: stage === 'jfet' ? '⇄ 原位换肖特基金属栅' : '⇄ 原位换 P⁺ 结栅',
            axis: 'toggle',
            unit: '',
            worldPos: (_s, hx, hy, hz) => [-hx * 0.55, hy + 0.3, hz * 0.6],
            readValue: () => (stage === 'jfet' ? 'MESFET' : 'JFET'),
            onToggle: () => this.onStageMutate(stage === 'jfet' ? 'mesfet' : 'jfet'),
          },
        ];
      case 'mos':
        return [
          {
            id: 'Vg',
            label: '⇅ 金属栅压 $V_G$',
            axis: 'y',
            paramKey: 'Vg',
            min: -2.8,
            max: 3.8,
            step: 0.05,
            sensitivity: 3.2,
            unit: 'V',
            worldPos: (_s, _hx, hy) => [0, hy + 0.45, 0],
            readValue: (st, sc) => {
              const map: Record<string, string> = {
                accumulation: '多子聚集',
                flatband: '平带临界',
                depletion: '表面耗尽',
                'weak-inversion': '即将反型',
                'strong-inversion': '强反型电子层已出现!',
              };
              return `${st.params.Vg.toFixed(2)} V (${map[sc.mos?.regime ?? 'depletion']})`;
            },
          },
          {
            id: 'tox_nm',
            label: '⇅ 绝缘层厚 $t_{\\mathrm{ox}}$',
            axis: 'y',
            paramKey: 'tox_nm',
            min: 4,
            max: 35,
            step: 1,
            sensitivity: 22,
            unit: 'nm',
            worldPos: (_s, hx, hy, hz) => [-hx * 0.56, hy + 0.14, hz * 0.85],
            readValue: (st) => `${st.params.tox_nm.toFixed(0)} nm`,
          },
          {
            id: 'Na',
            label: '衬底掺硼 $N_A$',
            axis: 'x',
            paramKey: 'Na',
            min: 15,
            max: 17.5,
            step: 0.1,
            scale: 'log10',
            sensitivity: 2.2,
            unit: 'cm⁻³',
            worldPos: (_s, hx, hy, hz) => [hx * 0.55, -hy - 0.12, hz * 0.7],
            readValue: (st) => fmtSci(st.params.Na),
          },
          {
            id: 'Qox_1e10',
            label: '氧化层电荷 $Q_{\\mathrm{ox}}$',
            axis: 'x',
            paramKey: 'Qox_1e10',
            min: 0,
            max: 50,
            step: 1,
            sensitivity: 35,
            unit: '',
            worldPos: (_s, hx, hy, hz) => [-hx * 0.58, -hy - 0.12, hz * 0.7],
            readValue: (st, sc) => `${st.params.Qox_1e10.toFixed(0)}×10¹⁰ (VFB=${sc.mos?.Vfb.toFixed(2) ?? '0'}V)`,
          },
        ];
      case 'mosfet':
        return [
          {
            id: 'growth',
            label: '⟷ 结构生长 (MOS➔MOSFET)',
            axis: 'growth',
            unit: '',
            worldPos: (_s, hx, hy, hz) => [-hx * 0.35, -hy - 0.14, hz * 0.85],
            readValue: (st) => (st.deviceGrowth >= 0.99 ? '已长成 (可回拖)' : `${Math.round(st.deviceGrowth * 100)}%`),
          },
          {
            id: 'Vgs',
            label: '⇅ 栅极电压 $V_{GS}$',
            axis: 'y',
            paramKey: 'Vgs',
            min: 0.0,
            max: 4.0,
            step: 0.05,
            sensitivity: 2.4,
            unit: 'V',
            worldPos: (_s, _hx, hy) => [0, hy + 0.48, 0],
            readValue: (st, sc) => `${st.params.Vgs.toFixed(2)} V (Vₜ=${sc.mosfet?.Vt.toFixed(2) ?? '—'}V)`,
          },
          {
            id: 'Vds',
            label: '⇅ 漏极电压 $V_{DS}$',
            axis: 'y',
            paramKey: 'Vds',
            min: 0.0,
            max: 4.8,
            step: 0.05,
            sensitivity: 2.6,
            unit: 'V',
            worldPos: (_s, hx) => [hx + 0.25, 0, 0],
            readValue: (st, sc) => `${st.params.Vds.toFixed(2)} V (${sc.mosfet?.Id_mA.toFixed(2) ?? '0'} mA)`,
          },
          {
            id: 'tox_nm',
            label: '⇅ 绝缘层厚 $t_{\\mathrm{ox}}$',
            axis: 'y',
            paramKey: 'tox_nm',
            min: 4,
            max: 30,
            step: 1,
            sensitivity: 20,
            unit: 'nm',
            worldPos: (_s, hx, hy, hz) => [-hx * 0.55, hy + 0.14, hz * 0.85],
            readValue: (st) => `${st.params.tox_nm.toFixed(0)} nm`,
          },
        ];
    }
  }

  private mountHandles(stage: StageId, stateProvider: () => AppState): void {
    this.activeStageKey = stage;
    this.container.innerHTML = '';
    this.handleEls.clear();
    this.popoverEl = null;
    this.popoverKey = null;
    this.specs = this.buildSpecs(stage);

    for (const spec of this.specs) {
      const btn = document.createElement('div');
      btn.className = `diegetic-handle axis-${spec.axis}`;
      btn.dataset.handleId = spec.id;
      const lblSpan = document.createElement('span');
      lblSpan.className = 'dh-label';
      renderRichText(lblSpan, spec.label);
      const valSpan = document.createElement('span');
      valSpan.className = 'dh-val';
      btn.append(lblSpan, valSpan);

      let startX = 0;
      let startY = 0;
      let startVal = 0;
      let moved = false;

      const onPointerDown = (e: PointerEvent) => {
        e.stopPropagation();
        if (spec.axis === 'toggle') {
          spec.onToggle?.();
          return;
        }
        const st = stateProvider();
        startX = e.clientX;
        startY = e.clientY;
        moved = false;

        if (spec.axis === 'contact') {
          startVal = st.contactProgress;
        } else if (spec.axis === 'growth') {
          startVal = st.deviceGrowth;
        } else if (spec.paramKey) {
          const raw = Number(st.params[spec.paramKey]);
          startVal = spec.scale === 'log10' ? Math.log10(Math.max(1e10, raw)) : raw;
        }

        const onMove = (me: PointerEvent) => {
          const dx = me.clientX - startX;
          const dy = startY - me.clientY; // up is positive
          if (Math.hypot(dx, dy) > 4) moved = true;
          if (!moved) return;

          if (spec.axis === 'contact') {
            // Dragging right block LEFT pushes together (progress -> 1); dragging RIGHT pulls apart (progress -> 0)
            const nextP = Math.max(0, Math.min(1, startVal - dx / 180));
            this.onContactChange(nextP);
            return;
          }
          if (spec.axis === 'growth') {
            const nextG = Math.max(0, Math.min(1, startVal + dx / 180));
            this.onGrowthChange(nextG);
            return;
          }

          if (spec.paramKey && spec.min !== undefined && spec.max !== undefined) {
            const deltaPx = spec.axis === 'y' ? dy : dx;
            const sens = spec.sensitivity ?? 1;
            const rawNext = Math.max(spec.min, Math.min(spec.max, startVal + (deltaPx / 120) * sens));
            const physVal = spec.scale === 'log10' ? Math.pow(10, rawNext) : rawNext;
            this.onParamChange(spec.paramKey, physVal as never);
          }
        };

        const onUp = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          if (!moved && spec.paramKey) {
            this.togglePopover(spec, btn, stateProvider);
          }
        };

        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
      };

      btn.addEventListener('pointerdown', onPointerDown);
      this.container.appendChild(btn);
      this.handleEls.set(spec.id, btn);
    }
  }

  private togglePopover(spec: HandleSpec, anchorEl: HTMLElement, stateProvider: () => AppState): void {
    if (this.popoverKey === spec.id && this.popoverEl) {
      this.popoverEl.remove();
      this.popoverEl = null;
      this.popoverKey = null;
      return;
    }
    if (this.popoverEl) this.popoverEl.remove();

    const st = stateProvider();
    const raw = Number(st.params[spec.paramKey!]);
    const val = spec.scale === 'log10' ? Math.log10(Math.max(1e10, raw)) : raw;

    const pop = document.createElement('div');
    pop.className = 'handle-popover';
    pop.addEventListener('pointerdown', (e) => e.stopPropagation());

    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = String(spec.min);
    slider.max = String(spec.max);
    slider.step = String(spec.step);
    slider.value = String(val);
    slider.addEventListener('input', () => {
      const n = parseFloat(slider.value);
      const phys = spec.scale === 'log10' ? Math.pow(10, n) : n;
      this.onParamChange(spec.paramKey!, phys as never);
    });

    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = '✓';
    close.className = 'pop-ok';
    close.addEventListener('click', () => {
      pop.remove();
      this.popoverEl = null;
      this.popoverKey = null;
    });

    pop.append(slider, close);
    anchorEl.appendChild(pop);
    this.popoverEl = pop;
    this.popoverKey = spec.id;
  }

  render(world: SiliconWorld3D, state: AppState, snap: PhysicsSnapshot, stateProvider: () => AppState): void {
    this.lastStateRef = state;
    if (this.activeStageKey !== state.stage) {
      this.mountHandles(state.stage, stateProvider);
    }

    const dims = world.getDimensions();
    const isLattice = state.zoomScale >= 1.35;
    const isLaw = state.zoomScale < 0.32;

    if (isLaw && this.popoverEl) {
      this.popoverEl.remove();
      this.popoverEl = null;
      this.popoverKey = null;
    }

    for (const spec of this.specs) {
      const el = this.handleEls.get(spec.id);
      if (!el) continue;

      const allowInLattice = spec.id === 'T' || spec.id === 'dopingType' || spec.id === 'atomSpacing';
      const isVis = !isLaw && (!isLattice || allowInLattice) && (spec.visible ? spec.visible(state, snap) : true);
      if (!isVis) {
        el.style.display = 'none';
        continue;
      }

      const scr = world.projectToScreen(spec.worldPos(snap, dims.halfX, dims.halfY, dims.halfZ));
      if (!scr.visible) {
        el.style.display = 'none';
        continue;
      }

      el.style.display = 'inline-flex';
      const clampedX = Math.max(88, Math.min(dims.width - 104, scr.x));
      const inCenterBarZone = Math.abs(clampedX - dims.width * 0.5) < 350;
      const bottomMargin = inCenterBarZone ? 116 : 74;
      const clampedY = Math.max(72, Math.min(dims.height - bottomMargin, scr.y));
      el.style.left = `${clampedX}px`;
      el.style.top = `${clampedY}px`;

      const valSpan = el.querySelector('.dh-val');
      if (valSpan) valSpan.textContent = spec.readValue(state, snap);
    }
  }
}
