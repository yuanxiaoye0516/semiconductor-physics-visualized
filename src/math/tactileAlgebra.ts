import type { PhysicsSnapshot } from '../physics/snapshot';
import type { StageId } from '../state/types';
import type { SemanticColorRole } from '../theme/palette';

export type TactileNode =
  | {
      kind: 'sym';
      id: string;
      latex: string;
      role?: SemanticColorRole;
      symbolId?: string;
      semanticKey?: string;
      interactive?: 'source' | 'target';
    }
  | {
      kind: 'underbrace';
      id: string;
      body: TactileNode[];
      labelLatex: string;
      symbolId?: string;
      semanticKey?: string;
      interactive?: 'source' | 'target';
    }
  | {
      kind: 'frac';
      id: string;
      num: TactileNode[];
      den: TactileNode[];
      symbolId?: string;
    };

export type TactileInteraction =
  | { type: 'unfold'; sourceId: string }
  | { type: 'collide'; sourceId: string; targetId: string }
  | {
      type: 'ring-drop';
      targetId: string;
      theorem: { fromStage: StageId; latex: string; tag: string };
    }
  | { type: 'eliminate'; sourceId: string; conditionLabel: string }
  | { type: 'boundary'; sourceId: string; label: string }
  | { type: 'approx'; sourceId: string; label: string }
  | { type: 'integrate'; sourceId: string; label: string }
  | { type: 'convert'; sourceId: string; label: string };

export interface TactileStep {
  id: string;
  tokens: TactileNode[];
  interaction?: TactileInteraction;
  conditionWhisper: string;
  advancedNote?: string;
  liveReadout?: (snap: PhysicsSnapshot) => string;
}

export interface TactileTrack {
  id: string;
  label: string;
  steps: TactileStep[];
}

export interface TactileStageSpec {
  stage: StageId;
  title: string;
  dependencies: StageId[];
  tracks: TactileTrack[];
}

export interface BridgeJumpTarget {
  stage: StageId;
  trackId: string;
  stepId: string;
}

export interface CoreKnowledgeBridge {
  id: string;
  name: string;
  latex: string;
  stages: StageId[];
  targets: Record<string, BridgeJumpTarget>;
  role: SemanticColorRole;
  summary: string;
}

/** 6 Core Cross-Module Bridges knitting the entire 13-node semiconductor universe together. */
export const CORE_KNOWLEDGE_BRIDGES: CoreKnowledgeBridge[] = [
  {
    id: 'mass-action',
    name: '质量作用定律',
    latex: 'n_0 p_0 = n_i^2',
    stages: ['lattice', 'doping', 'pn'],
    targets: {
      lattice: { stage: 'lattice', trackId: 'ni-derive', stepId: 'l-4' },
      doping: { stage: 'doping', trackId: 'full-9-chain', stepId: 'd9-5' },
      pn: { stage: 'pn', trackId: 'vd-derive', stepId: 'pv-1' },
    },
    role: 'fermi',
    summary: '固定材料与温度下乘积与 $E_F$ 无关，串联本征、掺杂与 PN 结内建电势',
  },
  {
    id: 'einstein',
    name: '爱因斯坦关系',
    latex: 'D/\\mu = k_BT/q',
    stages: ['lattice', 'drift', 'transport'],
    targets: {
      lattice: { stage: 'lattice', trackId: 'fermi-stat', stepId: 'lf-1' },
      drift: { stage: 'drift', trackId: 'jdrift', stepId: 'dr-4' },
      transport: { stage: 'transport', trackId: 'einstein-derive', stepId: 'te-1' },
    },
    role: 'electron',
    summary: '热平衡下 $J_n=0$ 锁定扩散与漂移同源，把随机热运动与迁移率相连',
  },
  {
    id: 'diff-len',
    name: '扩散长度',
    latex: 'L = \\sqrt{D\\tau}',
    stages: ['transport', 'recombination', 'pn', 'bjt', 'solar'],
    targets: {
      transport: { stage: 'transport', trackId: 'rw-fick', stepId: 'rw-1' },
      recombination: { stage: 'recombination', trackId: 'continuity-elim', stepId: 'ce-3' },
      pn: { stage: 'pn', trackId: 'js-finite', stepId: 'pn-1' },
      bjt: { stage: 'bjt', trackId: 'general-gain', stepId: 'bg-2' },
      solar: { stage: 'solar', trackId: 'pv-eq', stepId: 'sv-1' },
    },
    role: 'donor',
    summary: '决定少子衰减尺度、PN 结 $J_s$、BJT 薄基区增益 $\\beta$ 与太阳电池收集效率',
  },
  {
    id: 'quasi-fermi',
    name: '准费米分裂',
    latex: 'np = n_i^2 e^{\\Delta E_F/k_BT}',
    stages: ['recombination', 'pn', 'bjt', 'solar'],
    targets: {
      recombination: { stage: 'recombination', trackId: 'quasi-fermi', stepId: 'rq-1' },
      pn: { stage: 'pn', trackId: 'shockley-eq', stepId: 'ps-1' },
      bjt: { stage: 'bjt', trackId: 'general-gain', stepId: 'bg-1' },
      solar: { stage: 'solar', trackId: 'pv-eq', stepId: 'sv-2' },
    },
    role: 'fermi',
    summary: '非平衡统一判据：连接光生注入、复合推动力、正偏 PN 结与太阳电池 $V_{oc}$',
  },
  {
    id: 'continuity',
    name: '连续性方程',
    latex: '\\partial_t n = g_n - U_n + \\tfrac{1}{q}\\partial_x J_n',
    stages: ['drift', 'transport', 'recombination', 'pn'],
    targets: {
      drift: { stage: 'drift', trackId: 'jdrift', stepId: 'dr-1' },
      transport: { stage: 'transport', trackId: 'hole-total', stepId: 'th-2' },
      recombination: { stage: 'recombination', trackId: 'continuity-elim', stepId: 'ce-1' },
      pn: { stage: 'pn', trackId: 'shockley-eq', stepId: 'ps-1' },
    },
    role: 'hole',
    summary: '把产生、复合、漂移与扩散收拢进同一条守恒账本',
  },
  {
    id: 'poisson',
    name: '泊松方程',
    latex: '\\nabla^2\\varphi = -\\rho/\\varepsilon_s',
    stages: ['pn', 'bjt', 'ms', 'jfet', 'mesfet', 'mos', 'mosfet', 'solar'],
    targets: {
      pn: { stage: 'pn', trackId: 'poisson-pn', stepId: 'pp-1' },
      bjt: { stage: 'bjt', trackId: 'general-gain', stepId: 'bg-1' },
      ms: { stage: 'ms', trackId: 'ms-barrier', stepId: 'ms-1' },
      jfet: { stage: 'jfet', trackId: 'jfet-vp', stepId: 'jf-2' },
      mesfet: { stage: 'mesfet', trackId: 'mesfet-vp', stepId: 'mf-1' },
      mos: { stage: 'mos', trackId: 'mos-vt', stepId: 'mo-2' },
      mosfet: { stage: 'mosfet', trackId: 'mosfet-id', stepId: 'mfet-1' },
      solar: { stage: 'solar', trackId: 'pv-eq', stepId: 'sv-1' },
    },
    role: 'field',
    summary: '空间电荷 $\\to$ 电场 $\\to$ 电势 $\\to$ 能带弯曲，统一全部半导体器件',
  },
];

const s = (
  id: string,
  latex: string,
  opts?: { role?: SemanticColorRole; symbolId?: string; semanticKey?: string; interactive?: 'source' | 'target' }
): TactileNode => ({ kind: 'sym', id, latex, ...opts });

const ub = (
  id: string,
  body: TactileNode[],
  labelLatex: string,
  opts?: { symbolId?: string; interactive?: 'source' | 'target' }
): TactileNode => ({ kind: 'underbrace', id, body, labelLatex, ...opts });

const fr = (
  id: string,
  num: TactileNode[],
  den: TactileNode[],
  symbolId?: string
): TactileNode => ({ kind: 'frac', id, num, den, symbolId });

/** Maps each symbol back to its origin stage (upstream traceability). */
export const SYMBOL_ORIGIN_STAGE: Partial<Record<string, StageId>> = {
  ni: 'lattice',
  NcNv: 'lattice',
  Nc_dos: 'lattice',
  Nv_dos: 'lattice',
  Eg: 'lattice',
  boltzmann_Eg: 'lattice',
  f_FD: 'lattice',
  mstar: 'lattice',
  mConductivityN: 'lattice',
  mDosN: 'lattice',
  mDosP: 'lattice',
  T_param: 'lattice',
  q_positive: 'lattice',
  q_electron: 'lattice',
  q_hole: 'lattice',
  kBT: 'lattice',
  Ec: 'lattice',
  Ev: 'lattice',
  Ei: 'lattice',
  Ed: 'doping',
  Ea: 'doping',
  EFm: 'ms',
  Evac: 'ms',
  n0: 'doping',
  p0: 'doping',
  n_live: 'recombination',
  p_live: 'recombination',
  Ef: 'doping',
  EFn: 'recombination',
  EFp: 'recombination',
  Nd_ion: 'doping',
  Na_ion: 'doping',
  mun: 'drift',
  mu_eff: 'drift',
  mup: 'drift',
  tauM: 'drift',
  sigma_cond: 'drift',
  rho_resistivity: 'drift',
  vsat: 'drift',
  Jn_drift: 'drift',
  J_drift_total: 'drift',
  J_total: 'drift',
  Jn_total: 'transport',
  Jp_total: 'transport',
  Dn: 'transport',
  Dp: 'transport',
  Sn: 'transport',
  Sp: 'transport',
  dndx: 'transport',
  Jn_diff: 'transport',
  q_neg: 'transport',
  Vt: 'transport',
  Vthermal: 'transport',
  delta_n: 'recombination',
  tauN: 'recombination',
  Un_rec: 'recombination',
  delta_EF: 'recombination',
  cont_eq: 'recombination',
  Ln: 'recombination',
  rho: 'pn',
  rho_space: 'pn',
  ln_doping_ratio: 'pn',
  Efield: 'pn',
  Vd: 'pn',
  W_dep: 'pn',
  Cj: 'pn',
  Js_sat: 'pn',
  Ic_bjt: 'bjt',
  beta: 'bjt',
  alpha_bjt: 'bjt',
  gamma_e: 'bjt',
  alpha_T: 'bjt',
  Wb: 'bjt',
  phiBn: 'ms',
  phiBp: 'ms',
  S_pin: 'ms',
  Vp: 'jfet',
  Vp0_jfet: 'jfet',
  psiS: 'mos',
  psiB: 'mos',
  Vfb: 'mos',
  Cox: 'mos',
  Cd_mos: 'mos',
  Qd_max_mos: 'mos',
  Vt_mos: 'mos',
  Qn: 'mosfet',
  Kn_mos: 'mosfet',
  gm_mos: 'mosfet',
  Id_mos: 'mosfet',
  JL_photo: 'solar',
  J_solar: 'solar',
  Voc: 'solar',
};

/** Maps each symbol forward to downstream stages it directly powers (downstream traceability). */
export const SYMBOL_DOWNSTREAM_STAGES: Partial<Record<string, StageId[]>> = {
  ni: ['doping', 'pn', 'solar'],
  Eg: ['doping', 'ms', 'solar'],
  mstar: ['drift', 'lattice'],
  mConductivityN: ['drift', 'transport'],
  mDosN: ['lattice', 'doping'],
  mDosP: ['lattice', 'doping'],
  kBT: ['doping', 'transport', 'pn', 'solar'],
  Vthermal: ['transport', 'pn', 'solar', 'mos'],
  q_positive: ['drift', 'transport', 'pn', 'mos', 'solar'],
  q_electron: ['drift', 'transport'],
  q_hole: ['lattice', 'transport'],
  T_param: ['lattice', 'doping', 'drift', 'transport', 'pn', 'solar'],
  n0: ['drift', 'transport', 'pn'],
  p0: ['transport', 'pn'],
  n_live: ['recombination', 'pn'],
  p_live: ['recombination', 'pn'],
  Ef: ['pn', 'ms', 'mos'],
  EFn: ['recombination', 'pn', 'solar'],
  EFp: ['recombination', 'pn', 'solar'],
  mun: ['transport', 'mosfet'],
  mu_eff: ['drift', 'mosfet'],
  tauM: ['drift'],
  rho_resistivity: ['drift'],
  J_drift_total: ['drift'],
  J_total: ['drift', 'transport'],
  Jn_total: ['transport', 'recombination'],
  Jp_total: ['transport', 'recombination'],
  Dn: ['recombination', 'pn', 'bjt'],
  Vt: ['pn', 'solar', 'mos'],
  Ln: ['pn', 'bjt', 'solar'],
  tauN: ['pn', 'solar'],
  delta_EF: ['pn', 'bjt', 'solar'],
  cont_eq: ['pn', 'bjt'],
  rho: ['bjt', 'ms', 'jfet', 'mos'],
  rho_space: ['pn', 'bjt', 'ms', 'jfet', 'mos'],
  ln_doping_ratio: ['pn'],
  Vd: ['jfet', 'mesfet', 'solar'],
  W_dep: ['jfet', 'ms', 'solar'],
  Js_sat: ['bjt', 'solar'],
  phiBn: ['mesfet'],
  Vp: ['mesfet'],
  Vp0_jfet: ['jfet', 'mesfet'],
  Cox: ['mosfet'],
  Qd_max_mos: ['mos', 'mosfet'],
  Vt_mos: ['mosfet'],
  Qn: ['mosfet'],
  JL_photo: ['solar'],
  J_solar: ['solar'],
};

export const TACTILE_SPECS: Record<StageId, TactileStageSpec> = {
  // ① 纯硅晶格（《半导体物理学》第8版 第1章 §1.2–1.4；第3章 §3.1–3.3 第65页 式3-31、3-32）
  lattice: {
    stage: 'lattice',
    title: '① 纯硅晶格 · 能带曲率、态密度与本征浓度',
    dependencies: ['doping'],
    tracks: [
      {
        id: 'ni-derive',
        label: '本征 $n_i$',
        steps: [
          {
            id: 'l-1',
            tokens: [
              s('ni2', 'n_i^2', { role: 'fermi', symbolId: 'ni' }),
              s('eq', '='),
              s('n0', 'n_0', { role: 'electron', symbolId: 'n0', interactive: 'source' }),
              s('dot', '\\cdot'),
              s('p0', 'p_0', { role: 'hole', symbolId: 'p0' }),
            ],
            interaction: { type: 'unfold', sourceId: 'n0' },
            conditionWhisper: '热平衡未掺杂纯硅：$n_0 = p_0 = n_i$（非简并玻尔兹曼近似）',
            liveReadout: (sn) => `$n_i = ${sn.eq.ni.toExponential(2)}\\text{ cm}^{-3}$`,
          },
          {
            id: 'l-2',
            tokens: [
              s('ni2', 'n_i^2', { role: 'fermi', symbolId: 'ni' }),
              s('eq', '='),
              s('nc', 'N_C N_V', { role: 'lattice', symbolId: 'NcNv' }),
              s('e1', 'e^{-(E_c - E_F)/k_BT}', { role: 'electron', symbolId: 'Ef', interactive: 'source' }),
              s('e2', 'e^{-(E_F - E_v)/k_BT}', { role: 'hole', symbolId: 'Ef', interactive: 'target' }),
            ],
            interaction: { type: 'collide', sourceId: 'e1', targetId: 'e2' },
            conditionWhisper: '指数相加时 $+E_F$ 与 $-E_F$ 相消：乘积只取决于 $E_g = E_c - E_v$，与 $E_F$ 无关',
            liveReadout: (sn) => `$E_g = ${sn.eq.Eg.toFixed(3)}\\text{ eV},\\; T = ${sn.eq.T.toFixed(0)}\\text{ K}$`,
          },
          {
            id: 'l-3',
            tokens: [
              s('ni', 'n_i', { role: 'fermi', symbolId: 'ni' }),
              s('sq', '^2', { role: 'fermi', interactive: 'source' }),
              s('eq', '='),
              s('nc', 'N_C N_V', { role: 'lattice', symbolId: 'NcNv' }),
              s('eg', 'e^{-E_g / (k_B T)}', { role: 'electron', symbolId: 'boltzmann_Eg', interactive: 'target' }),
            ],
            interaction: { type: 'collide', sourceId: 'sq', targetId: 'eg' },
            conditionWhisper: '两侧开平方后，指数分母自然出现 $2 k_B T$',
          },
          {
            id: 'l-4',
            tokens: [
              s('ni', 'n_i', { role: 'fermi', symbolId: 'ni' }),
              s('eq', '='),
              s('sqrt', '\\sqrt{N_C N_V}', { role: 'lattice', symbolId: 'NcNv' }),
              s('exp', 'e^{-E_g / (2 k_B T)}', { role: 'electron', symbolId: 'boltzmann_Eg' }),
            ],
            conditionWhisper: '出处：《半导体物理学》第8版 §3.2.4、§3.3（第65页 式3-31、3-32）',
            liveReadout: (sn) => `$n_i = ${sn.eq.ni.toExponential(2)}\\text{ cm}^{-3}$`,
          },
        ],
      },
      {
        id: 'band-hole',
        label: '满带抵消→空穴',
        steps: [
          {
            id: 'bh-1',
            tokens: [
              s('sum', '\\sum_{k\\in\\text{满带}}'),
              s('qe', '(-q)', { role: 'electron', symbolId: 'q_electron' }),
              s('vk', 'v(k)'),
              s('eq', '= 0', { role: 'fermi', interactive: 'source' }),
            ],
            interaction: { type: 'eliminate', sourceId: 'eq', conditionLabel: 'E(-k) = E(k) 速度成对对称抵消' },
            conditionWhisper: '满价带中波矢 $+k$ 与 $-k$ 的电子速度严格反向抵消，总电流为零（刘恩科第8版 p. 15 图1-16）',
          },
          {
            id: 'bh-2',
            tokens: [
              s('j', 'J', { role: 'hole', symbolId: 'J_total' }),
              s('eq', '= 0 -'),
              s('qe', '(-q)', { role: 'electron', symbolId: 'q_electron', interactive: 'source' }),
              s('vi', 'v(k_i)'),
              s('eq2', '='),
              s('qh', '(+q)', { role: 'hole', symbolId: 'q_hole', interactive: 'target' }),
              s('vi2', 'v(k_i)'),
            ],
            interaction: { type: 'collide', sourceId: 'qe', targetId: 'qh' },
            conditionWhisper: '价带空出 $k_i$ 态等价于带 $+q$ 的准粒子空穴；硅为间接带隙，光跃迁还需声子参与满足波矢守恒（p. 15 式 1-35；p. 278 式 10-28~10-29）',
          },
        ],
      },
      {
        id: 'mstar-dos',
        label: '$m^*$ 与 $N_C, N_V$',
        steps: [
          {
            id: 'ld-1',
            tokens: [
              fr('inv', [s('one', '1')], [s('ms', 'm_{cn}^*', { role: 'lattice', symbolId: 'mConductivityN', interactive: 'source' })]),
              s('eq', '='),
              fr('hb', [s('h1', '1')], [s('hb2', '\\hbar^2')]),
              fr('d2', [s('d2e', '\\mathrm{d}^2 E')], [s('dk2', '\\mathrm{d}k^2')]),
            ],
            interaction: { type: 'unfold', sourceId: 'ms' },
            conditionWhisper: '电导有效质量 $m_{cn}^* \\approx 0.26 m_0$ 决定迁移率；态密度有效质量 $m_{dn}^* \\approx 1.08 m_0$ 含 6 能谷简并决定 $N_C$（第1章 §1.3）',
          },
          {
            id: 'ld-2',
            tokens: [
              s('nc', 'N_C', { role: 'lattice', symbolId: 'Nc_dos' }),
              s('eq', '='),
              s('two', '2'),
              s('lp', '\\Big('),
              fr('f1', [s('num', '2\\pi m_{dn}^* k_B T', { role: 'lattice', symbolId: 'mDosN' })], [s('h2', 'h^2')]),
              s('rp', '\\Big)^{3/2}'),
            ],
            interaction: { type: 'unfold', sourceId: 'nc' },
            conditionWhisper: '导带有效状态密度（采用态密度有效质量 $m_{dn}^*$，已计入硅 6 个等价能谷简并）',
            liveReadout: (sn) => `$N_C = ${sn.eq.Nc.toExponential(2)}\\text{ cm}^{-3}$`,
          },
          {
            id: 'ld-3',
            tokens: [
              s('nv', 'N_V', { role: 'hole', symbolId: 'Nv_dos' }),
              s('eq', '='),
              s('two', '2'),
              s('lp', '\\Big('),
              fr('f2', [s('num2', '2\\pi m_{dp}^* k_B T', { role: 'hole', symbolId: 'mDosP' })], [s('h2v', 'h^2')]),
              s('rp', '\\Big)^{3/2}'),
            ],
            conditionWhisper: '出处：《半导体物理学》第8版 §1.3、§3.1（空穴态密度有效质量 $m_{dp}^* \\approx 0.56 m_0$ 综合重/轻空穴带）',
            liveReadout: (sn) => `$N_C = ${sn.eq.Nc.toExponential(2)},\\; N_V = ${sn.eq.Nv.toExponential(2)}\\text{ cm}^{-3}$`,
          },
        ],
      },
      {
        id: 'fermi-stat',
        label: '费米统计 $f(E)$',
        steps: [
          {
            id: 'lf-1',
            tokens: [
              s('f', 'f(E)', { role: 'fermi', symbolId: 'f_FD', interactive: 'source' }),
              s('eq', '='),
              fr('ff', [s('o', '1')], [s('d', '1 + e^{(E-E_F)/k_BT}', { role: 'fermi', symbolId: 'Ef' })]),
            ],
            interaction: { type: 'unfold', sourceId: 'f' },
            conditionWhisper: '费米-狄拉克分布：温度越高，$E_F$ 附近的台阶越平缓，尾端电子越多',
          },
          {
            id: 'lf-2',
            tokens: [
              s('n0', 'n_0', { role: 'electron', symbolId: 'n0' }),
              s('eq', '= \\int_{E_c}^{\\infty} g_c(E)\\,f(E)\\,dE \\approx'),
              s('nc', 'N_C', { role: 'lattice', symbolId: 'Nc_dos' }),
              s('ex', 'e^{-(E_c-E_F)/k_BT}', { role: 'electron', symbolId: 'Ef' }),
            ],
            conditionWhisper: '出处：《半导体物理学》第8版 §3.2.1–3.2.3（非简并 $E_c - E_F \\gg k_BT$ 时化为玻尔兹曼分布）',
          },
        ],
      },
    ],
  },

  // ② 杂质浅能级与电中性（《半导体物理学》第8版 第2章 §2.1；第3章 §3.2–3.7）
  doping: {
    stage: 'doping',
    title: '② 杂质浅能级 · 从费米统计到补偿与三大温区',
    dependencies: ['lattice'],
    tracks: [
      {
        id: 'full-9-chain',
        label: '完整推导链 ①→⑨',
        steps: [
          {
            id: 'd9-1',
            tokens: [
              s('f', 'f(E)', { role: 'fermi', symbolId: 'f_FD', interactive: 'source' }),
              s('eq1', '='),
              fr('fd', [s('o1', '1')], [s('d1', '1 + e^{(E-E_F)/k_BT}', { role: 'fermi', symbolId: 'Ef' })]),
              s('ap', '\\approx'),
              s('bx', 'e^{-(E-E_F)/k_BT}', { role: 'electron' }),
            ],
            interaction: { type: 'unfold', sourceId: 'f' },
            conditionWhisper: '① 费米分布与非简并近似（当 $E - E_F \\gg k_BT$ 时化为玻尔兹曼分布）',
            advancedNote: '适用边界：要求非简并条件（通常 $E_c - E_F \\ge 3k_BT$ 且 $E_F - E_v \\ge 3k_BT$）。重掺杂进入简并态时必须保留完整费米-狄拉克积分 $F_{1/2}$。',
            liveReadout: (sn) => `$k_B T = ${(sn.eq.T * 8.617333262e-2).toFixed(2)}\\text{ meV}$`,
          },
          {
            id: 'd9-2',
            tokens: [
              s('nc', 'N_C', { role: 'lattice', symbolId: 'Nc_dos', interactive: 'source' }),
              s('eq1', '='),
              s('nct', '2.8\\times10^{19}', { role: 'lattice' }),
              s('tr1', '(T/300)^{3/2}'),
              s('sep', '\\;'),
              s('nv', 'N_V', { role: 'hole', symbolId: 'Nv_dos' }),
              s('eq2', '='),
              s('nvt', '1.04\\times10^{19}', { role: 'hole' }),
              s('tr2', '(T/300)^{3/2}'),
            ],
            interaction: { type: 'unfold', sourceId: 'nc' },
            conditionWhisper: '② 导带和价带有效态密度（单位 $\\text{cm}^{-3}$，随 $T^{3/2}$ 缓慢变化）',
            advancedNote: '参数来源：采用刘恩科《半导体物理学》第8版及器件物理常用硅基准 $N_C(300\\text{ K})=2.8\\times10^{19}$、$N_V(300\\text{ K})=1.04\\times10^{19}\\text{ cm}^{-3}$，Varshni 禁带 $E_g(T)=1.17-4.73\\times10^{-4}T^2/(T+636)\\text{ eV}$。',
            liveReadout: (sn) => `$N_C=${sn.eq.Nc.toExponential(2)},\\; N_V=${sn.eq.Nv.toExponential(2)}\\text{ cm}^{-3}$`,
          },
          {
            id: 'd9-3',
            tokens: [
              s('n0', 'n_0', { role: 'electron', symbolId: 'n0', interactive: 'source' }),
              s('eq1', '='),
              s('nc', 'N_C', { role: 'lattice', symbolId: 'Nc_dos' }),
              s('en', 'e^{(E_F-E_c)/k_BT}', { role: 'electron' }),
              s('sep', '\\;'),
              s('p0', 'p_0', { role: 'hole', symbolId: 'p0' }),
              s('eq2', '='),
              s('nv', 'N_V', { role: 'hole', symbolId: 'Nv_dos' }),
              s('ep', 'e^{(E_v-E_F)/k_BT}', { role: 'hole' }),
            ],
            interaction: { type: 'unfold', sourceId: 'n0' },
            conditionWhisper: '③ 电子与空穴平衡浓度：统一由同一个 $E_F$ 指数调控',
            advancedNote: '物理含义：$E_F$ 靠近 $E_c$ 时电子占绝对多数（N 型）；$E_F$ 靠近 $E_v$ 时空穴占绝对多数（P 型）。本征费米能级 $E_i = \\frac{E_c+E_v}{2}+\\frac{1}{2}k_BT\\ln(N_V/N_C)$ 略低于禁带中央。',
            liveReadout: (sn) => `$E_F - E_i = ${sn.eq.efRelEi >= 0 ? '+' : ''}${sn.eq.efRelEi.toFixed(3)}\\text{ eV}$`,
          },
          {
            id: 'd9-4',
            tokens: [
              s('ni', 'n_i', { role: 'fermi', symbolId: 'ni', interactive: 'source' }),
              s('eq', '='),
              s('sq', '\\sqrt{N_C N_V}', { role: 'lattice', symbolId: 'NcNv' }),
              s('ex', 'e^{-E_g/(2k_BT)}', { role: 'electron', symbolId: 'boltzmann_Eg' }),
            ],
            interaction: { type: 'unfold', sourceId: 'ni' },
            conditionWhisper: '④ 本征载流子浓度：随温度呈指数级剧增，受 $E_g(T)$ 调控',
            advancedNote: '数值参考：$T=300\\text{ K}$ 时 $E_g\\approx 1.124\\text{ eV},\\; n_i\\approx 6.12\\times10^9\\text{ cm}^{-3}$；$T=397\\text{ K}$ 时 $E_g\\approx 1.098\\text{ eV},\\; n_i\\approx 2.794\\times10^{12}\\text{ cm}^{-3}$。',
            liveReadout: (sn) => `$n_i = ${sn.eq.ni.toExponential(3)}\\text{ cm}^{-3},\\; E_g = ${sn.eq.Eg.toFixed(4)}\\text{ eV}$`,
          },
          {
            id: 'd9-5',
            tokens: [
              s('n0', 'n_0', { role: 'electron', symbolId: 'n0', interactive: 'source' }),
              s('p0', 'p_0', { role: 'hole', symbolId: 'p0', interactive: 'target' }),
              s('eq1', '='),
              s('ncv', 'N_C N_V', { role: 'lattice', symbolId: 'NcNv' }),
              s('eg', 'e^{-E_g/k_BT}', { role: 'electron', symbolId: 'boltzmann_Eg' }),
              s('eq2', '='),
              s('ni2', 'n_i^2(T)', { role: 'fermi', symbolId: 'ni' }),
            ],
            interaction: { type: 'collide', sourceId: 'n0', targetId: 'p0' },
            conditionWhisper: '⑤ 质量作用定律：非简并热平衡下乘积恒等于 $n_i^2(T)$，与 $E_F$ 无关',
            advancedNote: '数值技巧：实际计算时先算多数载流子，再用少子 $= n_i^2 / $ 多子求少数载流子，彻底避免浮点相消误差。',
            liveReadout: (sn) => `$n_0 p_0 = ${(sn.eq.n0 * sn.eq.p0).toExponential(3)},\\; n_i^2 = ${(sn.eq.ni * sn.eq.ni).toExponential(3)}$`,
          },
          {
            id: 'd9-6',
            tokens: [
              s('ndp', 'N_D^+', { role: 'donor', symbolId: 'Nd_ion', interactive: 'source' }),
              s('eq1', '='),
              fr('fd', [s('nd', 'N_D')], [s('dd', '1+2e^{(E_F-E_D)/k_BT}', { role: 'fermi' })]),
              s('sep', '\\;'),
              s('nam', 'N_A^-', { role: 'acceptor', symbolId: 'Na_ion' }),
              s('eq2', '='),
              fr('fa', [s('na', 'N_A')], [s('da', '1+4e^{(E_A-E_F)/k_BT}', { role: 'acceptor' })]),
            ],
            interaction: { type: 'unfold', sourceId: 'ndp' },
            conditionWhisper: '⑥ 杂质电离概率（孤立浅杂质模型：施主 $g_D=2$，硅受主 $g_A=4$）',
            advancedNote: '硅中磷施主 $E_c - E_D = 0.044\\text{ eV}$，硼受主 $E_A - E_v = 0.045\\text{ eV}$；受主简并因子取 $4$ 反映硅价带重/轻空穴带与自旋简并。',
            liveReadout: (sn) =>
              `$\\eta_D=${sn.eq.Nd > 0 ? (sn.eq.ionRatioD * 100).toFixed(2) : '—'}\\%,\\; \\eta_A=${sn.eq.Na > 0 ? (sn.eq.ionRatioA * 100).toFixed(2) : '—'}\\%$`,
          },
          {
            id: 'd9-7',
            tokens: [
              s('p0', 'p_0', { role: 'hole', symbolId: 'p0' }),
              s('pl1', '+'),
              s('ndp', 'N_D^+', { role: 'donor', symbolId: 'Nd_ion' }),
              s('eq1', '='),
              s('n0', 'n_0', { role: 'electron', symbolId: 'n0', interactive: 'target' }),
              s('pl2', '+'),
              s('nam', 'N_A^-', { role: 'acceptor', symbolId: 'Na_ion' }),
            ],
            interaction: {
              type: 'ring-drop',
              targetId: 'n0',
              theorem: { fromStage: 'lattice', latex: 'n_0 p_0 = n_i^2(T)', tag: '① 质量作用定律' },
            },
            conditionWhisper: '⑦ 电中性条件：整块硅宏观电中性，代入 $E_F$ 表达式二分求根自洽求解',
            advancedNote: '程序求解器采用 100 步二分法在 $[E_v-0.5,\\, E_c+0.5]$ 内直接求解 $p_0+N_D^+-n_0-N_A^-=0$，不再人工硬编码电离率。',
            liveReadout: (sn) => `$|\\Delta\\rho|/q = ${Math.abs(sn.eq.chargeResidual_cm3).toExponential(1)}\\text{ cm}^{-3}$`,
          },
          {
            id: 'd9-8',
            tokens: [
              s('n0', 'n_0', { role: 'electron', symbolId: 'n0', interactive: 'source' }),
              s('eq1', '='),
              s('nform', '\\tfrac{\\Delta N+\\sqrt{\\Delta N^2+4n_i^2}}{2}', { role: 'donor' }),
              s('sep', '\\;'),
              s('p0', 'p_0', { role: 'hole', symbolId: 'p0' }),
              s('eq2', '='),
              s('pform', '\\tfrac{-\\Delta N+\\sqrt{\\Delta N^2+4n_i^2}}{2}', { role: 'acceptor' }),
            ],
            interaction: { type: 'unfold', sourceId: 'n0' },
            conditionWhisper: '⑧ 补偿半导体浓度求解（完全电离近似下令 $\\Delta N = N_D - N_A$）— 对比下方部分电离数值自洽解',
            advancedNote: '数值防相消：当 $\\Delta N \\ge 0$ 时先算 $n_0$，再由 $p_0 = n_i^2/n_0$；当 $\\Delta N < 0$ 时先算 $p_0$，再由 $n_0 = n_i^2/p_0$。出处：《半导体物理学》第8版 §3.4–3.5（p. 68, 77 式 3-37~3-40, 3-78~3-83）。',
            liveReadout: (sn) =>
              `完全电离 $n_0=${sn.eq.n0FullIon.toExponential(2)},\\, p_0=${sn.eq.p0FullIon.toExponential(2)}$ | 部分电离 $n_0=${sn.eq.n0.toExponential(2)},\\, p_0=${sn.eq.p0.toExponential(2)}\\text{ cm}^{-3}$`,
          },
          {
            id: 'd9-9',
            tokens: [
              s('frz', '\\text{冻结区}', { role: 'lattice' }),
              s('a1', '\\to'),
              s('sat', '\\text{电离饱和区}', { role: 'donor' }),
              s('a2', '\\to'),
              s('int', '\\text{本征区}', { role: 'hole' }),
            ],
            conditionWhisper: '⑨ 三大温区及连续过渡：仅在杂质电离饱和区才满足 N型 $n_0\\approx N_D-N_A$ / P型 $p_0\\approx N_A-N_D$',
            advancedNote: '温区判别不依赖固定温度阈值，而由实时电离率 $\\eta_{\\text{eff}}$ 与 $n_i/|N_D-N_A|$ 连续决定；若进入简并区（$E_F$ 距带边 $<3k_BT$）玻尔兹曼近似失效。',
            liveReadout: (sn) => {
              const deg = sn.eq.isDegenerate ? ' · ⚠ 简并边界' : '';
              if (sn.eq.regimePhase === 'freeze-out' || sn.eq.regimePhase === 'freeze-to-sat') {
                return `$${sn.eq.T.toFixed(0)}\\text{ K}$ 弱电离区（电离率 $${(sn.eq.ionRatioEff * 100).toFixed(1)}\\%$）：多子 $< |N_D-N_A|$${deg}`;
              }
              if (sn.eq.regimePhase === 'intrinsic' || sn.eq.regimePhase === 'sat-to-intrinsic') {
                return `$${sn.eq.T.toFixed(0)}\\text{ K}$ 本征主导/过渡区：$n_0\\approx p_0\\approx n_i=${sn.eq.ni.toExponential(2)}\\text{ cm}^{-3}$${deg}`;
              }
              return `$${sn.eq.T.toFixed(0)}\\text{ K}$ 饱和区：$${sn.eq.materialType === 'p' ? 'p_0\\approx N_A-N_D' : 'n_0\\approx N_D-N_A'}$${deg}`;
            },
          },
        ],
      },
      {
        id: 'ef-np-sym',
        label: 'N/P 型 $E_F$ 对称',
        steps: [
          {
            id: 'de-1',
            tokens: [
              s('efn', 'E_F - E_i', { role: 'fermi', symbolId: 'Ef' }),
              s('eq1', '\\approx'),
              s('vt1', 'k_B T', { role: 'fermi', symbolId: 'kBT' }),
              s('ln1', '\\ln\\!\\frac{N_D - N_A}{n_i}', { role: 'donor' }),
            ],
            interaction: { type: 'unfold', sourceId: 'efn' },
            conditionWhisper: 'N 型饱和近似（$N_D - N_A \\gg n_i$ 且充分电离）：$E_F$ 位于 $E_i$ 上方',
          },
          {
            id: 'de-2',
            tokens: [
              s('efp', 'E_i - E_F', { role: 'fermi', symbolId: 'Ef' }),
              s('eq2', '\\approx'),
              s('vt2', 'k_B T', { role: 'fermi', symbolId: 'kBT' }),
              s('ln2', '\\ln\\!\\frac{N_A - N_D}{n_i}', { role: 'acceptor' }),
            ],
            conditionWhisper: '出处：《半导体物理学》第8版 §3.4–3.5（P 型对称关系：$E_F$ 位于 $E_i$ 下方）',
          },
        ],
      },
    ],
  },

  // ③ 漂移导电（《半导体物理学》第8版 第4章 §4.1–4.3、§4.6）
  drift: {
    stage: 'drift',
    title: '③ 漂移导电 · 欧姆律、散射与速度饱和',
    dependencies: ['doping'],
    tracks: [
      {
        id: 'jdrift',
        label: '$J_{\\text{漂移}}$ 推导',
        steps: [
          {
            id: 'dr-1',
            tokens: [
              s('jn', 'J_{n,\\mathrm{drift}}', { role: 'electron', symbolId: 'Jn_drift' }),
              s('eq', '='),
              s('qneg', '(-q)', { role: 'electron', symbolId: 'q_neg' }),
              s('n', 'n', { role: 'electron', symbolId: 'n0' }),
              s('vd', 'v_n', { role: 'field', symbolId: 'mun', interactive: 'source' }),
            ],
            interaction: { type: 'unfold', sourceId: 'vd' },
            conditionWhisper: '电子逆场漂移 $v_n = -\\mu_n\\mathcal{E}$，空穴同场漂移 $v_p = +\\mu_p\\mathcal{E}$',
            liveReadout: (sn) => `$\\sigma = ${sn.drift.sigma_Scm.toFixed(2)}\\text{ S/cm},\\; J_{\\text{total}} = ${sn.drift.Jtotal_Acm2.toExponential(2)}\\text{ A/cm}^2$`,
          },
          {
            id: 'dr-2',
            tokens: [
              s('jn', 'J_{n,\\mathrm{drift}}', { role: 'electron', symbolId: 'Jn_drift' }),
              s('eq', '='),
              s('lp1', '('),
              s('minus1', '-', { role: 'electron', symbolId: 'q_neg', interactive: 'source' }),
              s('q1', 'q', { role: 'fermi', symbolId: 'q_positive' }),
              s('rp1', ')'),
              s('n', 'n', { role: 'electron', symbolId: 'n0' }),
              ub(
                'vdu',
                [
                  s('lp2', '('),
                  s('minus2', '-', { role: 'field', symbolId: 'mu_eff', interactive: 'target' }),
                  s('mun', '\\mu_{\\mathrm{eff},n}', { role: 'electron', symbolId: 'mu_eff' }),
                  s('ef', '\\mathcal{E}', { role: 'field', symbolId: 'Efield' }),
                  s('rp2', ')'),
                ],
                'v_n',
                { symbolId: 'mu_eff' }
              ),
            ],
            interaction: { type: 'collide', sourceId: 'minus1', targetId: 'minus2' },
            conditionWhisper: '双负号相消：电子与空穴电流均沿外电场 $\\mathcal{E}$ 正方向叠加',
            liveReadout: (sn) => `$J_{n,\\mathrm{drift}} = ${sn.drift.JnDrift_Acm2.toExponential(2)}\\text{ A/cm}^2,\\; \\mu_{\\mathrm{eff},n} = ${sn.drift.muEffN.toFixed(1)}\\text{ cm}^2/(\\text{V}\\cdot\\text{s})$`,
          },
          {
            id: 'dr-3',
            tokens: [
              s('jtot', 'J_{\\mathrm{drift}}', { role: 'electron', symbolId: 'J_drift_total' }),
              s('eq', '= q\\big(n'),
              s('mun', '\\mu_{\\mathrm{eff},n}', { role: 'electron', symbolId: 'mu_eff', interactive: 'source' }),
              s('pl', '+ p'),
              s('mup', '\\mu_{\\mathrm{eff},p}', { role: 'hole', symbolId: 'mup' }),
              s('rp', '\\big)\\mathcal{E} ='),
              s('sig', '\\sigma', { role: 'field', symbolId: 'sigma_cond' }),
              s('ef2', '\\mathcal{E}', { role: 'field', symbolId: 'Efield' }),
            ],
            interaction: { type: 'unfold', sourceId: 'mun' },
            conditionWhisper: '漂移电流通用表达：弱场下 $\\mu_{\\mathrm{eff}}\\to\\mu_0$ 回归欧姆定律（第4章 §4.1）',
            liveReadout: (sn) => `$J_{\\text{total}} = ${sn.drift.Jtotal_Acm2.toExponential(2)}\\text{ A/cm}^2$`,
          },
          {
            id: 'dr-4',
            tokens: [
              s('mu', '\\mu_{n0}', { role: 'electron', symbolId: 'mun' }),
              s('eq', '='),
              fr('mf', [s('qt', 'q\\,\\tau_m', { role: 'lattice', symbolId: 'tauM' })], [s('ms', 'm_n^*', { role: 'lattice', symbolId: 'mstar' })]),
              s('sep', ',\\quad'),
              s('tm', '\\tau_m', { role: 'lattice', symbolId: 'tauM' }),
              s('neq', '\\neq'),
              s('tn', '\\tau_n', { role: 'fermi', symbolId: 'tauN' }),
            ],
            conditionWhisper: '出处：《半导体物理学》第8版 §4.1–4.3（$\\tau_m$ 对应低场迁移率 $\\mu_{n0}$，与强场 $\\mu_{\\mathrm{eff},n}$ 及复合寿命 $\\tau_n$ 严格区分）',
            liveReadout: (sn) => `$\\mu_{n0} = ${sn.drift.mu0N.toFixed(1)}\\text{ cm}^2/(\\text{V}\\cdot\\text{s}),\\; \\tau_m = ${sn.drift.tauM_ps.toFixed(3)}\\text{ ps}\\;(\\mu_{\\mathrm{eff},n} = ${sn.drift.muEffN.toFixed(1)})$`,
          },
        ],
      },
      {
        id: 'matthiessen',
        label: '散射与马西森',
        steps: [
          {
            id: 'dm-1',
            tokens: [
              fr('m1', [s('o1', '1')], [s('mu', '\\mu', { role: 'electron', symbolId: 'mun' })]),
              s('eq', '\\approx'),
              fr('m2', [s('o2', '1')], [s('mul', '\\mu_{\\text{晶格}}', { role: 'lattice' })]),
              s('pl', '+'),
              fr('m3', [s('o3', '1')], [s('mui', '\\mu_{\\text{杂质}}', { role: 'donor' })]),
              s('dots', '+ \\cdots'),
            ],
            conditionWhisper: '出处：《半导体物理学》第8版 §4.2–4.3（晶格声子散射 $\\propto T^{-3/2}$ 附近；电离杂质散射 $\\propto T^{3/2}/N_I$）',
          },
        ],
      },
      {
        id: 'vsat-track',
        label: '强场速度饱和',
        steps: [
          {
            id: 'dv-1',
            tokens: [
              s('vd', 'v_n(\\mathcal{E})', { role: 'field', symbolId: 'vsat' }),
              s('eq', '='),
              s('neg', '-'),
              fr('vsf', [s('num', '\\mu_{n0}\\mathcal{E}', { role: 'electron', symbolId: 'mun' })], [s('den', '1+\\mu_{n0}|\\mathcal{E}|/v_{\\mathrm{sat}}', { role: 'hole', symbolId: 'vsat' })]),
              s('eq2', '='),
              s('neg2', '-'),
              s('mueff', '\\mu_{\\mathrm{eff},n}', { role: 'electron', symbolId: 'mu_eff' }),
              s('ef', '\\mathcal{E}', { role: 'field', symbolId: 'Efield' }),
            ],
            conditionWhisper: '出处：《半导体物理学》第8版 §4.6（强场热载流子发射光学声子，速度饱和于 $v_{\\mathrm{sat}}\\approx 10^7\\text{ cm/s}$）',
            liveReadout: (sn) => `$v_n = ${(sn.drift.vn_cms / 1e6).toFixed(2)}\\times 10^6\\text{ cm/s},\\; \\mu_{n0} = ${sn.drift.mu0N.toFixed(1)},\\; \\mu_{\\mathrm{eff},n} = ${sn.drift.muEffN.toFixed(1)}$`,
          },
        ],
      },
    ],
  },

  // ④ 扩散与爱因斯坦关系（《半导体物理学》第8版 第5章 §5.6 第143页起、§5.7 第147页起）
  transport: {
    stage: 'transport',
    title: '④ 扩散与漂移扩散 · 爱因斯坦关系推导',
    dependencies: ['drift'],
    tracks: [
      {
        id: 'diff-main',
        label: '电子扩散推导',
        steps: [
          {
            id: 'tr-1',
            tokens: [
              s('jn', 'J_{n,\\mathrm{diff}}', { role: 'electron', symbolId: 'Jn_diff' }),
              s('eq', '='),
              s('qneg', '(-q)', { role: 'electron', symbolId: 'q_neg' }),
              s('sn', 'S_n', { role: 'donor', symbolId: 'Sn', interactive: 'source' }),
            ],
            interaction: { type: 'unfold', sourceId: 'sn' },
            conditionWhisper: '电子带负电 $(-q)$，所以扩散电流方向与电子净粒子流 $S_n$ 相反',
            liveReadout: (sn) => `$S_n = ${sn.probe.Sn.toExponential(2)}\\text{ cm}^{-2}/\\text{s}$`,
          },
          {
            id: 'tr-2',
            tokens: [
              s('jn', 'J_{n,\\mathrm{diff}}', { role: 'electron', symbolId: 'Jn_diff' }),
              s('eq', '='),
              s('lp1', '('),
              s('minus1', '-', { role: 'electron', symbolId: 'q_neg', interactive: 'source' }),
              s('q1', 'q', { role: 'fermi', symbolId: 'q_positive' }),
              s('rp1', ')'),
              ub(
                'sn-ub',
                [
                  s('lp2', '('),
                  s('minus2', '-', { role: 'donor', symbolId: 'Sn', interactive: 'target' }),
                  s('dn1', 'D_n', { role: 'electron', symbolId: 'Dn' }),
                  fr('dndx1', [s('dn_t', 'dn')], [s('dx_t', 'dx')], 'dndx'),
                  s('rp2', ')'),
                ],
                'S_n',
                { symbolId: 'Sn' }
              ),
            ],
            interaction: { type: 'collide', sourceId: 'minus1', targetId: 'minus2' },
            conditionWhisper: '$(-q)$ 的负号与 Fick 定律 $(-D_n\\,\\mathrm{d}n/\\mathrm{d}x)$ 的负号相乘得正',
            liveReadout: (sn) => `$\\mathrm{d}n/\\mathrm{d}x = ${sn.probe.dnDx.toExponential(2)}\\text{ cm}^{-4}$`,
          },
          {
            id: 'tr-3',
            tokens: [
              s('jn', 'J_{n,\\mathrm{diff}}', { role: 'electron', symbolId: 'Jn_diff' }),
              s('eq', '='),
              s('q_out', 'q', { role: 'fermi', symbolId: 'q_positive' }),
              s('dn_tgt', 'D_n', { role: 'electron', symbolId: 'Dn', interactive: 'target' }),
              fr('dndx2', [s('dn_t2', 'dn')], [s('dx_t2', 'dx')], 'dndx'),
            ],
            interaction: {
              type: 'ring-drop',
              targetId: 'dn_tgt',
              theorem: { fromStage: 'drift', latex: 'D_n = \\frac{k_B T}{q}\\mu_n', tag: '③ 爱因斯坦关系' },
            },
            conditionWhisper: '扩散与漂移同源：正系数 $+q D_n$ 不代表实际电流总为正（方向仍由 $\\mathrm{d}n/\\mathrm{d}x$ 决定！）',
            liveReadout: (sn) => `$D_n = ${sn.eq.Dn.toFixed(1)}\\text{ cm}^2/\\text{s},\\; \\mu_n = ${sn.eq.muN.toFixed(0)}$`,
          },
          {
            id: 'tr-4',
            tokens: [
              s('jn', 'J_{n,\\mathrm{diff}}', { role: 'electron', symbolId: 'Jn_diff' }),
              s('eq', '='),
              s('q_num', 'q', { role: 'fermi', symbolId: 'q_positive', interactive: 'source' }),
              ub(
                'dn-ub',
                [
                  s('lp3', '('),
                  fr(
                    'vt-frac',
                    [s('kbt', 'k_B T', { role: 'fermi', symbolId: 'kBT' })],
                    [s('q_den', 'q', { role: 'fermi', symbolId: 'q_positive', interactive: 'target' })],
                    'Vthermal'
                  ),
                  s('mun', '\\mu_n', { role: 'electron', symbolId: 'mun' }),
                  s('rp3', ')'),
                ],
                'D_n',
                { symbolId: 'Dn' }
              ),
              fr('dndx3', [s('dn_t3', 'dn')], [s('dx_t3', 'dx')], 'dndx'),
            ],
            interaction: { type: 'collide', sourceId: 'q_num', targetId: 'q_den' },
            conditionWhisper: '正元电荷 $q$ 在分子与分母中约去，说明扩散驱动力来自热能 $k_B T$',
          },
          {
            id: 'tr-5',
            tokens: [
              s('jn', 'J_{n,\\mathrm{diff}}', { role: 'electron', symbolId: 'Jn_diff' }),
              s('eq', '='),
              s('kbt_f', 'k_B T', { role: 'fermi', symbolId: 'kBT' }),
              s('mun_f', '\\mu_n', { role: 'electron', symbolId: 'mun' }),
              fr('dndx_f', [s('dn_tf', 'dn')], [s('dx_tf', 'dx')], 'dndx'),
            ],
            conditionWhisper: '出处：《半导体物理学》第8版 §5.6（p. 144–145 式 5-93）、§5.7（p. 147–148 式 5-123~5-125）· 非简并缓变浓度',
            liveReadout: (sn) => `$J_{n,\\mathrm{diff}} = ${sn.probe.JnDiff.toExponential(2)}\\text{ A/cm}^2$`,
          },
        ],
      },
      {
        id: 'rw-fick',
        label: '随机游走→菲克',
        steps: [
          {
            id: 'rw-1',
            tokens: [
              s('sn', 'S_n', { role: 'donor', symbolId: 'Sn', interactive: 'source' }),
              s('eq', '='),
              fr('rwf', [s('num', '\\tfrac{1}{2}n_L A\\ell - \\tfrac{1}{2}n_R A\\ell')], [s('den', 'A\\,\\Delta t')]),
            ],
            interaction: { type: 'unfold', sourceId: 'sn' },
            conditionWhisper: '一维随机游走模型：相邻间距 $\\ell$ 内各半数电子在 $\\Delta t$ 跳向左右，净穿越除以面积与时间',
          },
          {
            id: 'rw-2',
            tokens: [
              s('sn', 'S_n', { role: 'donor', symbolId: 'Sn' }),
              s('eq', '='),
              s('neg', '-'),
              ub('d_rw', [fr('df', [s('l2', '\\ell^2')], [s('dt2', '2\\Delta t')])], 'D_n', { symbolId: 'Dn', interactive: 'source' }),
              s('dot', '\\cdot'),
              fr('gr', [s('nr', 'n_R - n_L')], [s('ll', '\\ell')], 'dndx'),
            ],
            interaction: { type: 'approx', sourceId: 'd_rw', label: '取连续极限 ℓ → 0' },
            conditionWhisper: '连续极限（$\\ell$ 远小于浓度变化尺度）得菲克第一定律 $S_n = -D_n\\,\\mathrm{d}n/\\mathrm{d}x$（3D 各向同性为 $\\frac{1}{3}v_{\\mathrm{th}}^2\\tau_m$）',
            liveReadout: (sn) => `$D_n = ${sn.eq.Dn.toFixed(2)}\\text{ cm}^2/\\text{s}$`,
          },
        ],
      },
      {
        id: 'hole-total',
        label: '空穴与总电流',
        steps: [
          {
            id: 'th-1',
            tokens: [
              s('sp', 'S_p', { role: 'hole', symbolId: 'Sp', interactive: 'source' }),
              s('eq1', '='),
              s('neg', '-'),
              s('dp', 'D_p', { role: 'hole', symbolId: 'Dp' }),
              fr('dpdx', [s('d1', 'dp')], [s('d2', 'dx')]),
            ],
            interaction: { type: 'unfold', sourceId: 'sp' },
            conditionWhisper: '空穴带正电 $(+q)$，扩散电流 $J_{p,\\mathrm{diff}} = (+q)S_p$ 与粒子流同向',
          },
          {
            id: 'th-2',
            tokens: [
              s('jn', 'J_n', { role: 'electron', symbolId: 'Jn_total', interactive: 'source' }),
              s('eq1', '='),
              s('q1', 'q n'),
              s('mun', '\\mu_n', { role: 'electron', symbolId: 'mun' }),
              s('ef1', '\\mathcal{E}', { role: 'field', symbolId: 'Efield' }),
              s('pl', '+'),
              s('q2', 'q'),
              s('dn', 'D_n', { role: 'electron', symbolId: 'Dn' }),
              fr('dndx', [s('dn1', 'dn')], [s('dx1', 'dx')], 'dndx'),
            ],
            interaction: { type: 'unfold', sourceId: 'jn' },
            conditionWhisper: '电子漂移-扩散总电流（第8版 §5.7 第147页起）',
          },
          {
            id: 'th-3',
            tokens: [
              s('jp', 'J_p', { role: 'hole', symbolId: 'Jp_total' }),
              s('eq2', '='),
              s('q3', 'q p'),
              s('mup', '\\mu_p', { role: 'hole', symbolId: 'mup' }),
              s('ef2', '\\mathcal{E}', { role: 'field', symbolId: 'Efield' }),
              s('mn', '-'),
              s('q4', 'q'),
              s('dp2', 'D_p', { role: 'hole', symbolId: 'Dp' }),
              fr('dpdx2', [s('dp1', 'dp')], [s('dx2', 'dx')]),
            ],
            conditionWhisper: '出处：《半导体物理学》第8版 §5.7（第147页起）· 空穴漂移-扩散总电流',
          },
        ],
      },
      {
        id: 'einstein-derive',
        label: '8步推爱因斯坦',
        steps: [
          {
            id: 'te-1',
            tokens: [
              s('ef', 'E_F', { role: 'fermi', symbolId: 'Ef' }),
              s('efc', '= \\text{const}'),
              s('arr', '\\;\\Rightarrow\\;'),
              s('ec', 'E_c(x)'),
              s('eceq', '= E_{c0} - q'),
              s('ecp', '\\psi(x)', { role: 'field', symbolId: 'psiS' }),
            ],
            interaction: { type: 'convert', sourceId: 'ec', label: '对 x 求导' },
            conditionWhisper: '第 1–2 步：等温热平衡下费米能级处处相等；电子势能 $-q\\psi$ 随静电势反号起伏',
          },
          {
            id: 'te-2',
            tokens: [
              s('e', '\\mathcal{E}', { role: 'field', symbolId: 'Efield' }),
              s('eeq', '= -\\frac{\\mathrm{d}\\psi}{\\mathrm{d}x}'),
              s('arr', '\\;\\Rightarrow\\;'),
              s('decl', '\\frac{\\mathrm{d}E_c}{\\mathrm{d}x} = +q'),
              s('dec', '\\mathcal{E}', { role: 'field', symbolId: 'Efield', interactive: 'source' }),
            ],
            interaction: { type: 'unfold', sourceId: 'dec' },
            conditionWhisper: '第 3–4 步：电场定义为 $-\\mathrm{d}\\psi/\\mathrm{d}x$，因此导带坡度 $\\mathrm{d}E_c/\\mathrm{d}x = q\\mathcal{E}$',
          },
          {
            id: 'te-3',
            tokens: [
              s('n0', 'n_0(x)', { role: 'electron', symbolId: 'n0', interactive: 'source' }),
              s('n0r', '= N_C\\exp\\!\\left(\\frac{E_F-E_c(x)}{k_BT}\\right)'),
              s('arr', '\\;\\Rightarrow\\;'),
              s('dn', '\\frac{\\mathrm{d}n_0}{\\mathrm{d}x}', { role: 'electron', symbolId: 'dndx' }),
              s('dnr', '= -\\frac{q n_0\\mathcal{E}}{k_BT}'),
            ],
            interaction: { type: 'unfold', sourceId: 'n0' },
            conditionWhisper: '第 5–6 步：对非简并玻尔兹曼分布链式求导并代入 $\\mathrm{d}E_c/\\mathrm{d}x = q\\mathcal{E}$',
          },
          {
            id: 'te-4',
            tokens: [
              s('jn0', 'q n_0\\mu_n\\mathcal{E}', { role: 'field', symbolId: 'mun', interactive: 'source' }),
              s('mn', '-'),
              s('jdf', 'q D_n', { role: 'electron', symbolId: 'Dn' }),
              fr('sub', [s('qne', 'q n_0\\mathcal{E}', { role: 'field', interactive: 'target' })], [s('kbt', 'k_B T', { role: 'fermi', symbolId: 'kBT' })]),
              s('eq', '= 0'),
            ],
            interaction: { type: 'collide', sourceId: 'jn0', targetId: 'qne' },
            conditionWhisper: '第 7 步：热平衡 $J_n = 0$，点击约去两侧公共因子 $q n_0\\mathcal{E}$',
          },
          {
            id: 'te-5',
            tokens: [
              fr('r1', [s('dn', 'D_n', { role: 'electron', symbolId: 'Dn' })], [s('mn', '\\mu_n', { role: 'electron', symbolId: 'mun' })]),
              s('eq', '='),
              fr('r2', [s('dp', 'D_p', { role: 'hole', symbolId: 'Dp' })], [s('mp', '\\mu_p', { role: 'hole', symbolId: 'mup' })]),
              s('eq2', '='),
              fr('r3', [s('kbt', 'k_B T', { role: 'fermi', symbolId: 'kBT' })], [s('q', 'q', { role: 'fermi', symbolId: 'q_positive' })]),
            ],
            conditionWhisper: '第 8 步 · 出处：《半导体物理学》第8版 §5.7（p. 147–148 式 5-109~5-124）爱因斯坦关系式',
            liveReadout: (sn) => `$D_n/\\mu_n = ${(sn.eq.Dn / sn.eq.muN * 1e3).toFixed(2)}\\text{ mV} = V_{\\mathrm{th}}$`,
          },
        ],
      },
    ],
  },

  // ⑤ 非平衡载流子、准费米能级、复合与连续性方程（第5章 §5.1–5.4, §5.8–5.9）
  recombination: {
    stage: 'recombination',
    title: '⑤ 非平衡载流子 · 准费米、复合与连续性方程',
    dependencies: ['transport'],
    tracks: [
      {
        id: 'inject-relax',
        label: '注入与衰减',
        steps: [
          {
            id: 'ri-1',
            tokens: [
              fr('dd', [s('dp', '\\mathrm{d}\\Delta p', { role: 'hole', symbolId: 'delta_n', interactive: 'source' })], [s('dt', '\\mathrm{d}t')]),
              s('eq', '='),
              s('g', 'g', { role: 'donor' }),
              s('mn', '-'),
              s('u', 'U', { role: 'hole', symbolId: 'Un_rec' }),
            ],
            interaction: { type: 'unfold', sourceId: 'dp' },
            conditionWhisper: '均匀光注入且电中性：$\\Delta n = \\Delta p$；小注入恒定寿命下 $U = R - G_{\\mathrm{th}} = \\Delta p/\\tau_p$',
            liveReadout: (sn) => `$\\Delta n_{\\text{稳态}} = ${sn.recomb.deltaN_steady.toExponential(2)}\\text{ cm}^{-3}$`,
          },
          {
            id: 'ri-2',
            tokens: [
              s('lbl1', '\\text{稳态：}'),
              s('dn1', '\\Delta p', { role: 'donor', symbolId: 'delta_n' }),
              s('eq1', '='),
              s('gt', 'g'),
              s('tau1', '\\tau_p', { role: 'donor', symbolId: 'tauN' }),
              s('sep', '\\quad\\big|\\quad'),
              s('lbl2', '\\text{关灯：}'),
              s('dpt', '\\Delta p(t)', { role: 'hole', symbolId: 'delta_n' }),
              s('eq2', '='),
              s('dp0', '\\Delta p(0)\\,e^{-t/\\tau_p}', { role: 'hole' }),
            ],
            conditionWhisper: '出处：《半导体物理学》第8版 §5.1–5.2（注意与皮秒级 $\\tau_m$ 彻底区分）',
          },
        ],
      },
      {
        id: 'quasi-fermi',
        label: '准费米能级',
        steps: [
          {
            id: 'rq-1',
            tokens: [
              s('nl', 'n = n_i\\exp[\\,('),
              s('n', 'E_{Fn}', { role: 'electron', symbolId: 'EFn', interactive: 'source' }),
              s('nr', '-E_i)/(k_BT)\\,]'),
              s('sep', '\\;;\\quad'),
              s('pl', 'p = n_i\\exp[\\,(E_i-'),
              s('p', 'E_{Fp}', { role: 'hole', symbolId: 'EFp', interactive: 'target' }),
              s('pr', ')/(k_BT)\\,]'),
            ],
            interaction: { type: 'collide', sourceId: 'n', targetId: 'p' },
            conditionWhisper: '分别写下电子与空穴的非平衡准费米表达式，再将两式逐边相乘！',
          },
          {
            id: 'rq-2',
            tokens: [
              s('np', 'n\\,p', { role: 'electron' }),
              s('eq', '='),
              s('ni2', 'n_i^2', { role: 'fermi', symbolId: 'ni' }),
              s('ex', 'e^{(E_{Fn}-E_{Fp})/k_BT}', { role: 'fermi', symbolId: 'delta_EF' }),
            ],
            conditionWhisper: '出处：《半导体物理学》第8版 §5.3（p. 130 式 5-11）· 张口越大越偏离热平衡',
            liveReadout: (sn) => `$E_{Fn}-E_{Fp} = ${sn.recomb.deltaEf_eV.toFixed(3)}\\text{ eV}$`,
          },
        ],
      },
      {
        id: 'continuity-elim',
        label: '连续性→扩散长度',
        steps: [
          {
            id: 'ce-1',
            tokens: [
              s('dt', '\\frac{\\partial n}{\\partial t}', { role: 'fermi', symbolId: 'cont_eq', interactive: 'source' }),
              s('eq', '='),
              s('gn', 'g_n', { role: 'donor' }),
              s('mn', '- U_n +'),
              s('div', '\\frac{1}{q}\\frac{\\partial J_n}{\\partial x}', { role: 'electron', symbolId: 'Jn_diff' }),
            ],
            interaction: { type: 'eliminate', sourceId: 'dt', conditionLabel: '稳态 ∂n/∂t = 0' },
            conditionWhisper: '控制体 $[x,x+\\Delta x]$ 守恒：电子 $J_n=(-q)S_n$ 与空穴 $J_p=(+q)S_p$ 反号，故散度项一正一负（刘恩科 p. 149 式 5-127~5-129）',
          },
          {
            id: 'ce-2',
            tokens: [
              s('zero', '0 ='),
              s('gn2', 'g_n', { role: 'donor', interactive: 'source' }),
              s('mn2', '- \\frac{\\Delta n}{\\tau_n} + D_n\\frac{\\mathrm{d}^2\\Delta n}{\\mathrm{d}x^2}'),
            ],
            interaction: { type: 'eliminate', sourceId: 'gn2', conditionLabel: '样品内部无额外光产生 g_n = 0' },
            conditionWhisper: '零场忽略漂移项并代入线性复合 $U_n=\\Delta n/\\tau_n$，再消去内部产生项 $g_n=0$',
          },
          {
            id: 'ce-3',
            tokens: [
              s('ode', 'D_n\\frac{\\mathrm{d}^2\\Delta n}{\\mathrm{d}x^2} = \\frac{\\Delta n}{\\tau_n}', { role: 'electron', interactive: 'source' }),
              s('arr', '\\;\\Rightarrow\\;'),
              s('ln', 'L_n', { role: 'donor', symbolId: 'Ln' }),
              s('lneq', '= \\sqrt{D_n\\tau_n}'),
            ],
            interaction: { type: 'boundary', sourceId: 'ode', label: '代入厚样品边界 Δn(∞)=0' },
            conditionWhisper: '出处：《半导体物理学》第8版 §5.6（p. 144–145 式 5-81~5-84, 5-94）· 厚样品得 $e^{-x/L_n}$，有限宽度 $W$ 得 $\\sinh$',
            liveReadout: (sn) => `$${sn.recomb.lengthSymbol} = ${sn.recomb.L_um.toFixed(1)}\\text{ μm}$`,
          },
        ],
      },
      {
        id: 'recomb-mechs',
        label: '三大复合机制',
        steps: [
          {
            id: 'rm-1',
            tokens: [
              s('ud', 'U_d', { role: 'electron', symbolId: 'Un_rec' }),
              s('eq1', '= r(np-n_i^2)'),
              s('sep1', ',\\quad'),
              s('ua', 'U_A', { role: 'hole', symbolId: 'Un_rec' }),
              s('eq2', '= (C_n n + C_p p)(np-n_i^2)'),
            ],
            conditionWhisper: '直接辐射复合（§5.4.1）与重掺杂/高注入俄歇复合（§5.4.4）',
          },
          {
            id: 'rm-2',
            tokens: [
              s('us', 'U_{\\mathrm{SRH}}', { role: 'fermi', symbolId: 'Un_rec' }),
              s('eq', '='),
              fr('srh', [s('num', 'np - n_i^2', { role: 'electron' })], [s('den', '\\tau_{p0}(n+n_1) + \\tau_{n0}(p+p_1)', { role: 'fermi' })]),
            ],
            conditionWhisper: '出处：《半导体物理学》第8版 §5.4.2（深能级复合中心 $E_t$；间接带隙硅中常占主导）',
          },
        ],
      },
      {
        id: 'continuity',
        label: '连续性方程',
        steps: [
          {
            id: 'rc-0',
            tokens: [
              fr('dn', [s('p1', '\\partial n')], [s('p2', '\\partial t')]),
              s('eq', '='),
              s('gu', 'g_n - U_n', { role: 'donor', symbolId: 'Un_rec' }),
              s('pl', '+'),
              fr('dj', [s('o', '1')], [s('q', 'q')]),
              fr('djj', [s('djn', '\\partial J_n', { role: 'electron', symbolId: 'cont_eq' })], [s('dx', '\\partial x')]),
            ],
            conditionWhisper: '电子守恒账本；空穴因带正电，末项为 $-\\frac{1}{q}\\frac{\\partial J_p}{\\partial x}$（第8版 §5.8 第149页起）',
          },
        ],
      },
      {
        id: 'ln-derive',
        label: '扩散长度 $L_n$',
        steps: [
          {
            id: 'rc-1',
            tokens: [
              s('dn_c', 'D_n', { role: 'electron', symbolId: 'Dn' }),
              fr('d2', [s('d2n', 'd^2(\\Delta n)')], [s('dx2', 'dx^2')], 'dndx'),
              s('eq', '='),
              fr('rcf', [s('dn', '\\Delta n', { role: 'electron', symbolId: 'delta_n', interactive: 'source' })], [s('tau', '\\tau_n', { role: 'fermi', symbolId: 'tauN' })]),
            ],
            interaction: { type: 'unfold', sourceId: 'dn' },
            conditionWhisper: '前提：稳态、忽略漂移、区域内无额外产生、恒定有效寿命线性复合（无需限定为 SRH）',
          },
          {
            id: 'rc-2',
            tokens: [
              s('dn_c', 'D_n', { role: 'electron', symbolId: 'Dn' }),
              fr('l2f', [s('dn_l', '\\Delta n', { role: 'electron', symbolId: 'delta_n', interactive: 'source' })], [s('l2', 'L_n^2', { role: 'electron', symbolId: 'Ln' })]),
              s('eq', '='),
              fr('rcf2', [s('dn_r', '\\Delta n', { role: 'electron', symbolId: 'delta_n', interactive: 'target' })], [s('tau', '\\tau_n', { role: 'fermi', symbolId: 'tauN' })]),
            ],
            interaction: { type: 'collide', sourceId: 'dn_l', targetId: 'dn_r' },
            conditionWhisper: '厚样品边界下代入单一指数衰减试探解 $\\Delta n(0)e^{-x/L_n}$，约去 $\\Delta n$',
          },
          {
            id: 'rc-3',
            tokens: [
              s('ln', 'L_n', { role: 'electron', symbolId: 'Ln' }),
              s('eq', '='),
              s('rt', '\\sqrt{D_n \\tau_n}', { role: 'donor', symbolId: 'tauN' }),
            ],
            conditionWhisper: '出处：《半导体物理学》第8版 §5.8–5.9（第149页起）',
            liveReadout: (sn) => `$L_n = ${sn.transport.LnUm.toFixed(1)}\\text{ μm}$`,
          },
        ],
      },
    ],
  },

  // ⑥ PN 结（《半导体物理学》第8版 第6章 §6.1–6.3；《半导体器件物理》第2版 第2章 §2.1–2.3）
  pn: {
    stage: 'pn',
    title: '⑥ PN 结 · 内建电势、泊松方程与肖克利方程',
    dependencies: ['doping', 'recombination'],
    tracks: [
      {
        id: 'vd-derive',
        label: 'A: 内建电势 $V_D$',
        steps: [
          {
            id: 'pv-1',
            tokens: [
              fr('rat', [s('nn0', 'n_{N0}', { role: 'electron', symbolId: 'n0', interactive: 'source' })], [s('np0', 'n_{P0}', { role: 'electron', symbolId: 'p0' })]),
              s('eq', '='),
              s('ex', 'e^{q V_D / k_B T}', { role: 'field', symbolId: 'Vd' }),
            ],
            interaction: { type: 'unfold', sourceId: 'nn0' },
            conditionWhisper: '热平衡下两侧 $E_F$ 相等，代入 $n_{N0}\\approx N_D,\\; n_{P0}\\approx n_i^2/N_A$',
          },
          {
            id: 'pv-2',
            tokens: [
              s('vd', 'V_D', { role: 'field', symbolId: 'Vd' }),
              s('eq', '='),
              fr('vt', [s('kbt', 'k_B T', { role: 'fermi', symbolId: 'kBT' })], [s('q', 'q', { role: 'fermi', symbolId: 'q_positive' })], 'Vthermal'),
              s('ln', '\\ln\\!\\left(\\frac{N_A N_D}{n_i^2}\\right)', { role: 'donor', symbolId: 'ln_doping_ratio' }),
            ],
            conditionWhisper: '出处：《半导体物理学》第8版 §6.1.4；《半导体器件物理》第2章 §2.1（充分电离非简并同质结）',
            liveReadout: (sn) => `$V_D = ${(sn.pn?.Vd ?? 0).toFixed(3)}\\text{ V}$`,
          },
        ],
      },
      {
        id: 'poisson-pn',
        label: 'B: 泊松四拍与电容',
        steps: [
          {
            id: 'pp-1',
            tokens: [
              fr('de', [s('d1', '\\mathrm{d}\\mathcal{E}')], [s('d2', '\\mathrm{d}x')]),
              s('eq', '='),
              fr('rs', [s('rh', '\\rho', { role: 'acceptor', symbolId: 'rho_space', interactive: 'source' })], [s('ep', '\\varepsilon_s')]),
              s('sep', ',\\quad'),
              s('neu', 'N_A x_p = N_D x_n', { role: 'donor' }),
            ],
            interaction: { type: 'integrate', sourceId: 'rh', label: '积分空间电荷密度得三角形电场' },
            conditionWhisper: '第 1 拍：空间电荷 $\\rho = q(p - n + N_D^+ - N_A^-)$ 与耗尽区总电荷守恒 $N_A x_p = N_D x_n$',
          },
          {
            id: 'pp-2',
            tokens: [
              s('em', '|\\mathcal{E}_m|', { role: 'field', symbolId: 'Efield', interactive: 'source' }),
              s('eq1', '='),
              fr('emf', [s('qnx', 'q N_A x_p', { role: 'acceptor', symbolId: 'rho_space' })], [s('eps', '\\varepsilon_s')]),
              s('sep', ',\\quad'),
              s('dv', 'V_D - V', { role: 'field', symbolId: 'Vd' }),
              s('eq2', '= \\tfrac{1}{2}|\\mathcal{E}_m|W'),
            ],
            interaction: { type: 'integrate', sourceId: 'em', label: '求三角形电场面积得电势差 V_D - V' },
            conditionWhisper: '第 2–3 拍：三角形电场峰值 $|\\mathcal{E}_m|$ 下的面积即为结区总电势降 $V_D - V$，再乘 $(-q)$ 翻成能带弯曲',
          },
          {
            id: 'pp-3',
            tokens: [
              s('w', 'W', { role: 'field', symbolId: 'W_dep' }),
              s('eq', '='),
              s('rt', '\\sqrt{\\frac{2\\varepsilon_s}{q}\\left(\\frac{1}{N_A}+\\frac{1}{N_D}\\right)(V_D-V)}', { role: 'field' }),
              s('sep', ',\\;'),
              s('cj', "C_j'", { role: 'lattice', symbolId: 'Cj' }),
              s('eq2', '='),
              fr('cjf', [s('eps', '\\varepsilon_s')], [s('wd', 'W', { role: 'field', symbolId: 'W_dep' })]),
            ],
            conditionWhisper: '第 4 拍 · 出处：《半导体物理学》第8版 p. 174 式 (6-75)~(6-80)；§6.3.2 势垒电容（仅突变结耗尽近似 $V < V_D$ 成立）',
            liveReadout: (sn) => `$W = ${(sn.pn?.W_um ?? 0).toFixed(2)}\\text{ μm},\\; C_j' = ${(sn.pn?.Cj_nFcm2 ?? 0).toFixed(1)}\\text{ nF/cm}^2$`,
          },
        ],
      },
      {
        id: 'shockley-eq',
        label: 'C: 肖克利方程',
        steps: [
          {
            id: 'ps-1',
            tokens: [
              s('dn0', '\\Delta n_p(0)', { role: 'electron', symbolId: 'delta_EF', interactive: 'source' }),
              s('eq1', '= n_{p0}(e^{qV/k_BT}-1)'),
              s('sep', ',\\;'),
              s('dp0', '\\Delta p_n(0)', { role: 'hole' }),
              s('eq2', '= p_{n0}(e^{qV/k_BT}-1)'),
            ],
            interaction: { type: 'unfold', sourceId: 'dn0' },
            conditionWhisper: '正偏压 $V$ 把准费米能级张开 $qV$，指数抬高两侧耗尽层边界少子浓度',
          },
          {
            id: 'ps-2',
            tokens: [
              s('j', 'J', { role: 'electron' }),
              s('eq', '='),
              s('js', 'J_s', { role: 'fermi', symbolId: 'Js_sat' }),
              s('ex', '(e^{qV/k_BT}-1)', { role: 'field', symbolId: 'Vthermal' }),
            ],
            conditionWhisper: '出处：《半导体物理学》第8版 §6.2.2；《半导体器件物理》第2章 §2.2（边界扩散流叠加）',
            liveReadout: (sn) => `$J = ${(sn.pn?.J_mAcm2 ?? 0).toExponential(2)}\\text{ mA/cm}^2$`,
          },
        ],
      },
      {
        id: 'js-finite',
        label: 'D: 有限基区 $J_s$',
        steps: [
          {
            id: 'pn-1',
            tokens: [
              s('js', 'J_s', { role: 'fermi', symbolId: 'Js_sat' }),
              s('eq', '='),
              s('qni', 'q n_i^2', { role: 'fermi', symbolId: 'ni' }),
              s('lb', '\\big['),
              fr('f1', [s('dn', 'D_n', { role: 'electron', symbolId: 'Dn' })], [s('nl', 'N_A L_n')]),
              s('c1', '\\coth\\!\\tfrac{W_P}{L_n}', { role: 'acceptor', symbolId: 'Ln', interactive: 'source' }),
              s('pl', '+'),
              fr('f2', [s('dp', 'D_p', { role: 'hole', symbolId: 'Dp' })], [s('nr', 'N_D L_p')]),
              s('c2', '\\coth\\!\\tfrac{W_N}{L_p}', { role: 'donor' }),
              s('rb', '\\big]'),
            ],
            interaction: { type: 'unfold', sourceId: 'c1' },
            conditionWhisper: '统一表达式：分别独立判断 $W_P\\ll L_n$ 与 $W_N\\ll L_p$（仅满足短基区的一侧替换为 $W$）',
            liveReadout: (sn) => `$J_s = ${(sn.pn?.Js_mAcm2 ?? 0).toExponential(2)}\\text{ mA/cm}^2$`,
          },
          {
            id: 'pn-2',
            tokens: [
              s('js', 'J_s^{\\text{长}}', { role: 'fermi', symbolId: 'Js_sat' }),
              s('eq', '= q n_i^2\\Big('),
              fr('f9', [s('o1', '1')], [s('na3', 'N_A', { role: 'acceptor' })]),
              s('r1', '\\sqrt{\\frac{D_n}{\\tau_n}}', { role: 'electron', symbolId: 'Dn' }),
              s('pl', '+'),
              fr('f10', [s('o2', '1')], [s('nd3', 'N_D', { role: 'donor' })]),
              s('r2', '\\sqrt{\\frac{D_p}{\\tau_p}}', { role: 'hole', symbolId: 'Dp' }),
              s('rp', '\\Big)'),
            ],
            conditionWhisper: '出处：《半导体器件物理》第2版 第2章（双侧长基区 $\\coth\\to 1$ 时退化为经典三写法）',
          },
        ],
      },
    ],
  },

  // ⑦ BJT（《半导体器件物理》第2版 第3章 §3.2–3.4）
  bjt: {
    stage: 'bjt',
    title: '⑦ BJT 三极管 · 一般增益 $\\alpha=\\gamma\\alpha_T$ 与薄基区',
    dependencies: ['pn', 'recombination'],
    tracks: [
      {
        id: 'general-gain',
        label: '一般增益 $\\alpha=\\gamma\\alpha_T$',
        steps: [
          {
            id: 'bg-1',
            tokens: [
              s('al', '\\alpha', { role: 'electron', symbolId: 'alpha_bjt' }),
              s('eq1', '='),
              fr('icf', [s('ic', 'I_C')], [s('ie', 'I_E')]),
              s('ap', '\\approx'),
              s('gm', '\\gamma', { role: 'donor', symbolId: 'gamma_e', interactive: 'source' }),
              s('at', '\\alpha_T', { role: 'electron', symbolId: 'alpha_T' }),
              s('sep', ',\\;'),
              s('bt', '\\beta', { role: 'fermi', symbolId: 'beta' }),
              s('eq2', '='),
              fr('btf', [s('a1', '\\alpha')], [s('a2', '1-\\alpha')]),
            ],
            interaction: { type: 'unfold', sourceId: 'gm' },
            conditionWhisper: '发射效率 $\\gamma$（压制基区空穴倒流）与基区输运系数 $\\alpha_T$ 共同决定实际电流增益（$I_E=I_C+I_B$）',
            liveReadout: (sn) => `$\\gamma=${(sn.bjt?.gamma ?? 0).toFixed(3)},\\; \\alpha_T=${(sn.bjt?.alphaT ?? 0).toFixed(3)},\\; \\beta=${(sn.bjt?.beta ?? 0).toFixed(1)}$`,
          },
          {
            id: 'bg-2',
            tokens: [
              s('at', '\\alpha_T', { role: 'electron', symbolId: 'alpha_T' }),
              s('eq', '='),
              fr('ch', [s('o', '1')], [s('csh', '\\cosh(W_B/L_n)', { role: 'acceptor', symbolId: 'Wb' })]),
              s('ap', '\\approx 1 -'),
              fr('wf', [s('w2', 'W_B^2', { role: 'acceptor', symbolId: 'Wb' })], [s('l2', '2L_n^2', { role: 'electron', symbolId: 'Ln' })]),
            ],
            conditionWhisper: '出处：《半导体器件物理》第2版 第3章 §3.2–3.4（仅 $W_B\\ll L_n$ 且 $\\gamma\\approx 1$ 时简化为 $2L_n^2/W_B^2$）',
          },
        ],
      },
      {
        id: 'beta-derive',
        label: '理想薄基区电荷控制',
        steps: [
          {
            id: 'b-2',
            tokens: [
              s('bt', '\\beta', { role: 'electron', symbolId: 'beta' }),
              s('eq', '\\approx'),
              fr(
                'bf2',
                [s('qan1', 'q A \\Delta n_B(0)', { role: 'electron', interactive: 'source' }), s('dnw', '\\frac{D_n}{W_B}', { role: 'electron', symbolId: 'Dn' })],
                [s('qan2', 'q A \\Delta n_B(0)', { role: 'acceptor', interactive: 'target' }), s('wt', '\\frac{W_B}{2\\tau_n}', { role: 'acceptor', symbolId: 'Wb' })]
              ),
            ],
            interaction: { type: 'collide', sourceId: 'qan1', targetId: 'qan2' },
            conditionWhisper: '明确使用过剩少子 $\\Delta n_B(0)$：分子分母约去 $q A \\Delta n_B(0)$',
          },
          {
            id: 'b-4',
            tokens: [
              s('bt', '\\beta', { role: 'electron', symbolId: 'beta' }),
              s('eq', '\\approx'),
              fr('bf4', [s('two2', '2\\,L_n^2', { role: 'electron', symbolId: 'Ln' })], [s('wb2_f', 'W_B^2', { role: 'acceptor', symbolId: 'Wb' })]),
            ],
            conditionWhisper: '出处：《半导体器件物理》第2版 第3章 §3.2–3.4（理想薄基区极限：$\\gamma\\approx 1,\\; W_B\\ll L_n$）',
          },
        ],
      },
    ],
  },

  // ⑧ 金半接触（《半导体物理学》第8版 第7章；《半导体器件物理》第2版 第4章）
  ms: {
    stage: 'ms',
    title: '⑧ 金半接触 · 势垒、热电子发射与费米钉扎',
    dependencies: ['pn'],
    tracks: [
      {
        id: 'ms-barrier',
        label: 'N/P 势垒与耗尽',
        steps: [
          {
            id: 'ms-1',
            tokens: [
              s('pb', '\\phi_{Bn}', { role: 'field', symbolId: 'phiBn', interactive: 'source' }),
              s('eq1', '= \\phi_m - \\chi_{\\mathrm{Si}}'),
              s('sep', ',\\quad'),
              s('pp', '\\phi_{Bp}', { role: 'hole', symbolId: 'phiBp' }),
              s('eq2', '='),
              fr('egf', [s('eg', 'E_g', { role: 'lattice', symbolId: 'Eg' })], [s('q', 'q', { role: 'fermi', symbolId: 'q_positive' })]),
              s('mn', '-'),
              s('pb2', '\\phi_{Bn}', { role: 'field', symbolId: 'phiBn' }),
            ],
            interaction: { type: 'unfold', sourceId: 'pb' },
            conditionWhisper: '理想肖特基-莫特接触：统一电势单位下 N/P 势垒严格互补 $\\phi_{Bn} + \\phi_{Bp} = E_g/q$',
            liveReadout: (sn) => `$\\phi_{Bn}=${(sn.ms?.phiBn ?? 0).toFixed(2)}\\text{ eV},\\; \\phi_{Bp}=${(sn.ms?.phiBp ?? 0).toFixed(2)}\\text{ eV}$`,
          },
          {
            id: 'ms-2',
            tokens: [
              s('vd', 'V_D', { role: 'field', symbolId: 'Vd' }),
              s('eq1', '='),
              s('pb', '\\phi_{Bn}', { role: 'field', symbolId: 'phiBn' }),
              s('mn', '-'),
              fr('ecf', [s('ec', 'E_c - E_F')], [s('q', 'q')]),
              s('sep', ',\\quad'),
              s('w', 'W', { role: 'donor', symbolId: 'W_dep' }),
              s('eq2', '= \\sqrt{\\frac{2\\varepsilon_s(V_D-V)}{qN_D}}'),
            ],
            conditionWhisper: '出处：《半导体物理学》第8版 第7章 §7.1；《半导体器件物理》第2版 第4章',
          },
        ],
      },
      {
        id: 'ms-te',
        label: '热电子发射整流',
        steps: [
          {
            id: 'mt-1',
            tokens: [
              s('j', 'J', { role: 'electron' }),
              s('eq', '= A^{**} T^2'),
              s('ex1', '\\exp\\!\\Big(-\\frac{q\\phi_{Bn}}{k_BT}\\Big)', { role: 'field', symbolId: 'phiBn' }),
              s('ex2', '\\big(e^{qV/k_BT}-1\\big)'),
            ],
            conditionWhisper: '出处：《半导体物理学》第8版 §7.2.2、§7.3.2（重掺杂可减薄势垒增强隧穿，良好欧姆还取决于势垒与界面质量）',
          },
        ],
      },
      {
        id: 'ms-pinning',
        label: '费米钉扎系数 $S$',
        steps: [
          {
            id: 'mp-1',
            tokens: [
              s('sp', 'S', { role: 'fermi', symbolId: 'S_pin' }),
              s('eq', '='),
              fr('dp', [s('d1', '\\partial\\phi_{Bn}', { role: 'field', symbolId: 'phiBn' })], [s('d2', '\\partial\\phi_m')]),
            ],
            conditionWhisper: '出处：《半导体物理学》第8版 §7.1.3（$S=1$ 为理想肖特基-莫特，$S\\to 0$ 为强费米钉扎）',
            liveReadout: (sn) => `$S = ${(sn.ms?.pinningS ?? 1).toFixed(2)}$`,
          },
        ],
      },
      {
        id: 'ruler-sub',
        label: '标尺相减 $V_{bi}=\\phi_{Bn}-V_n$',
        steps: [
          {
            id: 'mrs-1',
            tokens: [
              s('qvbi', 'qV_{bi}', { role: 'field', symbolId: 'Vd', semanticKey: 'vbi' }),
              s('eq', '='),
              s('qpb', 'q\\phi_{Bn}', { role: 'electron', symbolId: 'phiBn', semanticKey: 'phibn' }),
              s('mn', '-'),
              s('qvn', 'qV_n', { role: 'donor', symbolId: 'Ec', semanticKey: 'vn' }),
            ],
            interaction: { type: 'eliminate', sourceId: 'qpb', conditionLabel: '两项同除元电荷 q（电势单位 V，能差单位 eV）' },
            conditionWhisper: '把短尺 $qV_n$（体内导带底到费米能级）从长尺 $q\\phi_{Bn}$（界面势垒）底部减掉，剩余就是硅内部的能带弯曲',
            liveReadout: (sn) => {
              const pb = sn.ms?.phiBn ?? 0;
              const vn = sn.ms?.Vn ?? 0;
              const vb = sn.ms?.Vbi ?? 0;
              return `$${pb.toFixed(3)} - ${vn.toFixed(3)} = ${vb.toFixed(3)}\\text{ V}$`;
            },
          },
          {
            id: 'mrs-2',
            tokens: [
              s('vbi2', 'V_{bi}', { role: 'field', symbolId: 'Vd', semanticKey: 'vbi' }),
              s('eq2', '='),
              s('pb2', '\\phi_{Bn}', { role: 'electron', symbolId: 'phiBn', semanticKey: 'phibn' }),
              s('mn2', '-'),
              s('vn2', 'V_n', { role: 'donor', symbolId: 'Ec', semanticKey: 'vn' }),
            ],
            conditionWhisper: '理想无钉扎时 $\\phi_{Bn}=\\phi_m-\\chi$；外加偏压 $V$ 改变的是硅内弯曲 $V_{bi}-V$，界面势垒高度保持不变',
            liveReadout: (sn) => {
              const pb = sn.ms?.phiBn ?? 0;
              const vn = sn.ms?.Vn ?? 0;
              const bend = sn.ms?.bending_V ?? 0;
              return `$\\phi_{Bn}=${pb.toFixed(3)}\\text{ V},\\; V_n=${vn.toFixed(3)}\\text{ V},\\; \\text{当前弯曲}=${bend.toFixed(3)}\\text{ V}$`;
            },
          },
        ],
      },
    ],
  },

  // ⑨ JFET（《半导体器件物理》第2版 第5章 §5.1–5.6）
  jfet: {
    stage: 'jfet',
    title: '⑨ JFET 结型场效应 · 耗尽沟道与输出/转移特性',
    dependencies: ['pn'],
    tracks: [
      {
        id: 'jfet-vp',
        label: '夹断 $w(x)$ 与 $V_P$',
        steps: [
          {
            id: 'jf-1',
            tokens: [
              s('w', 'w(x)', { role: 'acceptor', symbolId: 'Vp', interactive: 'source' }),
              s('eq', '='),
              s('rt', '\\sqrt{\\frac{2\\varepsilon_s[V_{bi} - V_{GS} + V(x)]}{q N_D}}', { role: 'field' }),
            ],
            interaction: { type: 'integrate', sourceId: 'w', label: '令耗尽边界触底 w(x) = a 解 V_P0' },
            conditionWhisper: '对称双栅半厚度 $a$（全厚 $2a$，电导系数 $2$）：沟道电压 $V(x)$ 沿源到漏递增，耗尽层呈楔形',
          },
          {
            id: 'jf-2',
            tokens: [
              ub('vpu', [s('vd', 'V_D', { role: 'field', symbolId: 'Vd' }), s('mn', '-'), s('vgsoff', 'V_{GS(\\mathrm{off})}', { role: 'fermi' })], 'V_{P0}', { symbolId: 'Vp0_jfet' }),
              s('eq', '='),
              fr('vpf', [s('qnda', 'q\\,N_D\\,a^2', { role: 'donor', symbolId: 'Vp0_jfet', interactive: 'source' })], [s('eps', '2\\varepsilon_s')]),
            ],
            interaction: { type: 'approx', sourceId: 'qnda', label: '代入单边突变耗尽近似 w=a' },
            conditionWhisper: '出处：《半导体器件物理》第2版 p. 174 式 (5-2-1)~(5-2-6)（对称双栅全厚 $2a$，系数 $2$）',
            liveReadout: (sn) => `$V_{P0} = ${(sn.fet?.Vp0 ?? 0).toFixed(2)}\\text{ V},\\; V_{GS(\\mathrm{off})} = ${(sn.fet?.VgsOff ?? 0).toFixed(2)}\\text{ V}$`,
          },
        ],
      },
      {
        id: 'jfet-iv',
        label: '电流与转移近似',
        steps: [
          {
            id: 'ji-1',
            tokens: [
              s('id', 'I_D', { role: 'electron', interactive: 'source' }),
              s('eq', '= 2q'),
              s('mu', '\\mu_n', { role: 'electron', symbolId: 'mun' }),
              s('nz', 'N_D Z\\big[a - w(x)\\big]'),
              fr('dv', [s('d1', 'dV')], [s('d2', 'dx')]),
            ],
            interaction: { type: 'integrate', sourceId: 'id', label: '沿沟道 [0, L] 积分输出与转移特性' },
            conditionWhisper: '沿对称双栅沟道积分得到完整输出特性 $I_D\\text{–}V_{DS}$（漏端夹断 $\\neq$ 截止）',
          },
          {
            id: 'ji-2',
            tokens: [
              s('id', 'I_D', { role: 'field' }),
              s('ap', '\\approx'),
              s('idss', 'I_{DSS}'),
              s('br', '\\left(1 - \\frac{V_{GS}}{V_{GS(\\mathrm{off})}}\\right)^2', { role: 'field' }),
            ],
            conditionWhisper: '出处：《半导体器件物理》第2版 第5章 §5.4–5.6（饱和区常用平方律近似）',
          },
        ],
      },
    ],
  },

  // ⑩ MESFET（《半导体器件物理》第2版 第5章 §5.7–5.9）
  mesfet: {
    stage: 'mesfet',
    title: '⑩ MESFET · 肖特基栅阈值与高频特征',
    dependencies: ['ms', 'jfet'],
    tracks: [
      {
        id: 'mesfet-vp',
        label: '耗尽/增强阈值',
        steps: [
          {
            id: 'mf-1',
            tokens: [
              s('vth', 'V_{GS(\\mathrm{off})}', { role: 'field', symbolId: 'Vp', interactive: 'source' }),
              s('eq', '= V_D -'),
              fr('mpf', [s('qnda', 'q\\,N_D\\,a^2', { role: 'donor', symbolId: 'Vp0_jfet' })], [s('eps', '2\\varepsilon_s')]),
            ],
            interaction: { type: 'boundary', sourceId: 'vth', label: '判别耗尽型 V_P0 > V_D 与增强型 V_P0 < V_D' },
            conditionWhisper: '单顶栅 MESFET（无下栅，电流系数为双栅 JFET 一半）· 孟庆巨 p. 184–185 式 (5-7-1)',
            liveReadout: (sn) => `$I_G = ${(sn.fet?.Ig_mA ?? 0).toFixed(3)}\\text{ mA}\\;(${sn.fet?.modeType === 'depletion' ? '耗尽型' : '增强型'})$`,
          },
          {
            id: 'mf-2',
            tokens: [
              s('dep', 'V_{P0} > V_D \\Rightarrow V_{GS(\\mathrm{off})} < 0', { role: 'donor' }),
              s('sep', '\\quad\\big|\\quad'),
              s('enh', 'V_{P0} < V_D \\Rightarrow V_{GS(\\mathrm{off})} > 0', { role: 'electron' }),
            ],
            conditionWhisper: '调低沟道厚度 $a$ 或掺杂 $N_D$、调高金属功函数 $\\phi_m$，可将常开耗尽型切换为常关增强型（§5.7–5.9）',
          },
        ],
      },
      {
        id: 'mesfet-gate',
        label: '栅漏电流限制',
        steps: [
          {
            id: 'mg-1',
            tokens: [
              s('ig', 'I_G', { role: 'hole' }),
              s('ap', '\\approx A_{\\text{gate}} A^{**} T^2'),
              s('ex1', '\\exp\\!\\Big(-\\frac{q\\phi_{Bn}}{k_BT}\\Big)', { role: 'field', symbolId: 'phiBn' }),
              s('ex2', '\\big(e^{qV_{GS}/nk_BT}-1\\big)'),
            ],
            conditionWhisper: '肖特基栅无绝缘层，正偏时存在栅极漏电流限制，但无少子存储适合微波高频（§5.7–5.9）',
          },
        ],
      },
    ],
  },

  // ⑪ MOS 电容（《半导体物理学》第8版 第8章 §8.2–8.3；《半导体器件物理》第2版 第6章 §6.1–6.4）
  mos: {
    stage: 'mos',
    title: '⑪ MOS 电容 · 平带、阈值 $V_T$ 与高/低频 $C\\text{–}V$',
    dependencies: ['ms', 'pn'],
    tracks: [
      {
        id: 'mos-vfb',
        label: '平带与栅压平衡',
        steps: [
          {
            id: 'mv-1',
            tokens: [
              s('cox', 'C_{\\mathrm{ox}}', { role: 'lattice', symbolId: 'Cox', interactive: 'source' }),
              s('eq1', '='),
              fr('cf1', [s('e1', '\\varepsilon_{\\mathrm{ox}}')], [s('t1', 't_{\\mathrm{ox}}')]),
              s('sep1', ',\\;'),
              s('pb', '\\psi_B', { role: 'fermi', symbolId: 'psiB' }),
              s('eq2', '= \\tfrac{k_BT}{q}\\ln\\tfrac{N_A}{n_i}'),
              s('sep2', ',\\;'),
              s('vfb', 'V_{FB}', { role: 'fermi', symbolId: 'Vfb' }),
              s('eq3', '= \\phi_{ms} - \\tfrac{Q_{\\mathrm{ox}}}{C_{\\mathrm{ox}}}'),
            ],
            interaction: { type: 'unfold', sourceId: 'cox' },
            conditionWhisper: '等效氧化层正电荷使 $V_{FB}$ 与整条 $C\\text{–}V$ 曲线左移（《半导体物理学》第8版 p. 221 式 8-72~8-73）',
            liveReadout: (sn) => `$V_{FB}=${(sn.mos?.Vfb ?? 0).toFixed(2)}\\text{ V},\\; C_{\\mathrm{ox}}=${(sn.mos?.Cox_nFcm2 ?? 0).toFixed(0)}\\text{ nF/cm}^2$`,
          },
          {
            id: 'mv-2',
            tokens: [
              s('vg', 'V_G', { role: 'field' }),
              s('eq1', '='),
              s('vfb', 'V_{FB}', { role: 'fermi', symbolId: 'Vfb' }),
              s('pl', '+'),
              s('ps', '\\psi_s', { role: 'field', symbolId: 'psiS' }),
              s('mn', '-'),
              fr('qsf', [s('qs', 'Q_s')], [s('cx', 'C_{\\mathrm{ox}}', { role: 'lattice', symbolId: 'Cox' })]),
              s('sep', ',\\;'),
              s('qd', 'Q_d'),
              s('eq2', '= -\\sqrt{2q\\varepsilon_s N_A\\psi_s}'),
            ],
            conditionWhisper: '出处：《半导体物理学》第8版 第8章 §8.2；《半导体器件物理》第2版 第6章 §6.1–6.2',
          },
        ],
      },
      {
        id: 'mos-vt',
        label: '阈值电压 $V_T$',
        steps: [
          {
            id: 'mo-2',
            tokens: [
              s('vt', 'V_T', { role: 'fermi', symbolId: 'Vt_mos' }),
              s('eq', '= V_{FB} + 2\\psi_B +'),
              fr('qdf', [s('qdm', '\\sqrt{4\\varepsilon_s q N_A\\psi_B}', { role: 'acceptor', symbolId: 'Qd_max_mos', interactive: 'source' })], [s('cox2', 'C_{\\mathrm{ox}}', { role: 'lattice', symbolId: 'Cox' })]),
            ],
            interaction: { type: 'boundary', sourceId: 'qdm', label: '代入强反型起始 ψ_s = 2ψ_B' },
            conditionWhisper: '出处：《半导体器件物理》第2版 p. 209 式 (6-4-11)；《半导体物理学》第8版 p. 209 式 (8-15)~(8-22)',
            liveReadout: (sn) => `$V_T = ${(sn.mos?.Vt_threshold ?? 0).toFixed(3)}\\text{ V}$`,
          },
        ],
      },
      {
        id: 'mos-cv',
        label: '高/低频 $C\\text{–}V$',
        steps: [
          {
            id: 'mc-1',
            tokens: [
              s('c', 'C', { role: 'donor', interactive: 'source' }),
              s('eq', '='),
              fr('cf', [s('num', 'C_{\\mathrm{ox}} C_d', { role: 'lattice', symbolId: 'Cd_mos' })], [s('den', 'C_{\\mathrm{ox}} + C_d')]),
              s('sep', ',\\quad'),
              s('cd', 'C_d', { role: 'acceptor', symbolId: 'Cd_mos' }),
              s('eq2', '='),
              fr('cdf', [s('es', '\\varepsilon_s')], [s('wd', 'W_d')]),
            ],
            interaction: { type: 'approx', sourceId: 'c', label: '对比强反型下低频/高频交流信号响应' },
            conditionWhisper: '串联总电容（《半导体物理学》第8版 p. 217 式 8-61~8-66）；理想栅氧不传导直流电',
            liveReadout: (sn) => `$C_{\\mathrm{LF}}/C_{\\mathrm{ox}}=${(sn.mos?.Clf_norm ?? 0).toFixed(2)},\\; C_{\\mathrm{HF}}/C_{\\mathrm{ox}}=${(sn.mos?.Chf_norm ?? 0).toFixed(2)}$`,
          },
          {
            id: 'mc-2',
            tokens: [
              s('lf', 'C_{\\mathrm{LF}} \\to C_{\\mathrm{ox}}', { role: 'donor' }),
              s('sep', '\\quad\\big|\\quad'),
              s('hf', 'C_{\\mathrm{HF}} \\to C_{\\min} = \\frac{C_{\\mathrm{ox}} C_{d,\\min}}{C_{\\mathrm{ox}}+C_{d,\\min}}', { role: 'field' }),
            ],
            conditionWhisper: '孤立 MOS 靠耗尽层热产生提供反型少子：低频跟得上交流变化回升至 $C_{\\mathrm{ox}}$，高频来不及产生复合停在 $C_{\\min}$',
          },
        ],
      },
    ],
  },

  // ⑫ MOSFET（《半导体器件物理》第2版 第6章 §6.5–6.10）
  mosfet: {
    stage: 'mosfet',
    title: '⑫ MOSFET · 工作区、跨导 $g_m$ 与非理想效应',
    dependencies: ['mos', 'drift'],
    tracks: [
      {
        id: 'mosfet-id',
        label: '长沟道积分 $I_D$',
        steps: [
          {
            id: 'mfet-1',
            tokens: [
              s('id', 'I_D', { role: 'electron', symbolId: 'Id_mos' }),
              s('eq', '= W'),
              s('mu', '\\mu_n', { role: 'electron', symbolId: 'mun' }),
              ub('qn', [s('c', 'C_{\\mathrm{ox}}[V_{GS}-V_T-V(x)]', { role: 'electron', symbolId: 'Qn', interactive: 'source' })], '|Q_n(x)|'),
              fr('dv', [s('d1', 'dV')], [s('d2', 'dx')]),
            ],
            interaction: { type: 'convert', sourceId: 'c', label: '分离变量：改以沟道电位 V 为积分变量' },
            conditionWhisper: '因 $V(x)$ 随 $x$ 非线性而 $|Q_n(V)|$ 随 $V$ 严格线性，故改对电位 $V\\in[0,V_{DS}]$ 积分（孟庆巨 p. 214 式 6-5-1~6-5-4）',
            liveReadout: (sn) => `$K_n=${(sn.mosfet?.Kn_mAV2 ?? 0).toFixed(2)}\\text{ mA/V}^2,\\; I_D=${(sn.mosfet?.Id_mA ?? 0).toFixed(2)}\\text{ mA}$`,
          },
          {
            id: 'mfet-2',
            tokens: [
              s('lhs', '\\int_0^L I_D\\,\\mathrm{d}x', { role: 'electron', symbolId: 'Id_mos' }),
              s('eq', '= W\\mu_{\\mathrm{eff}}\\int_0^{V_{DS}}'),
              s('qnv', 'C_{\\mathrm{ox}}(V_{GS}-V_T-V)\\,\\mathrm{d}V', { role: 'donor', symbolId: 'Qn', interactive: 'source' }),
            ],
            interaction: { type: 'integrate', sourceId: 'qnv', label: '计算 |Q_n(V)|-V 梯形面积' },
            conditionWhisper: '将空间沟道轮廓动态映射为 $|Q_n|\\text{–}V$ 直线梯形，积分面积直接等于矩形减三角形',
          },
          {
            id: 'mfet-3',
            tokens: [
              s('id', 'I_D', { role: 'electron', symbolId: 'Id_mos' }),
              s('eq', '='),
              s('k', 'K_n', { role: 'lattice', symbolId: 'Kn_mos' }),
              s('br', '\\Big[(V_{GS}-V_T)V_{DS} - \\tfrac{1}{2}V_{DS}^2\\Big]', { role: 'electron', symbolId: 'Vt_mos' }),
            ],
            conditionWhisper: '线性区（$0\\le V_{DS} < V_{GS}-V_T$）；截止区（$V_{GS}\\le V_T$）理想模型 $I_D=0$（§6.5–6.8）',
          },
        ],
      },
      {
        id: 'mosfet-gm',
        label: '饱和与跨导 $g_m$',
        steps: [
          {
            id: 'mgm-1',
            tokens: [
              s('ids', 'I_{D,\\mathrm{sat}}', { role: 'electron', symbolId: 'Id_mos' }),
              s('eq1', '= \\tfrac{1}{2}'),
              s('k1', 'K_n', { role: 'lattice', symbolId: 'Kn_mos' }),
              s('ov1', '(V_{GS}-V_T)^2'),
              s('sep', ',\\quad'),
              s('gm', 'g_m', { role: 'fermi', symbolId: 'gm_mos' }),
              s('eq2', '= \\tfrac{\\partial I_D}{\\partial V_{GS}} = K_n(V_{GS}-V_T)'),
            ],
            conditionWhisper: '饱和条件 $V_{DS,\\mathrm{sat}} = V_{GS} - V_T$（《半导体器件物理》第2版 p. 216 式 6-5-9、p. 218 式 6-6-4~6-6-6）',
            liveReadout: (sn) => `$g_m = ${(sn.mosfet?.gm_mS ?? 0).toFixed(2)}\\text{ mS}$`,
          },
        ],
      },
      {
        id: 'mosfet-clm',
        label: '沟道长度调制 $\\lambda$',
        steps: [
          {
            id: 'mcl-1',
            tokens: [
              s('id', 'I_D', { role: 'electron', symbolId: 'Id_mos' }),
              s('ap', '\\approx \\tfrac{1}{2}'),
              s('k', 'K_n', { role: 'lattice', symbolId: 'Kn_mos' }),
              s('rest', '(V_{GS}-V_T)^2 (1 + \\lambda V_{DS})'),
            ],
            interaction: { type: 'approx', sourceId: 'rest', label: '纳入饱和区沟道长度调制 ΔL/L' },
            conditionWhisper: '出处：《半导体器件物理》第2版 p. 217 沟道长度调制效应（饱和区输出曲线存在有限斜率）',
          },
        ],
      },
    ],
  },

  // ⑬ 太阳电池（《半导体物理学》第8版 第10章 §10.4；《半导体器件物理》第2版 第8章）
  solar: {
    stage: 'solar',
    title: '⑬ 太阳电池 · 光生伏特、$J_{sc}$ 与 $V_{oc}$',
    dependencies: ['recombination', 'pn'],
    tracks: [
      {
        id: 'pv-eq',
        label: '光伏 $J\\text{–}V$ 方程',
        steps: [
          {
            id: 'sv-1',
            tokens: [
              s('j', 'J', { role: 'electron', symbolId: 'J_solar', interactive: 'source' }),
              s('eq', '='),
              s('js', 'J_s(e^{qV/k_BT}-1)', { role: 'fermi', symbolId: 'Js_sat' }),
              s('mn', '-'),
              s('jl', 'J_L', { role: 'donor', symbolId: 'JL_photo' }),
            ],
            interaction: { type: 'boundary', sourceId: 'j', label: '令开路条件 J = 0 解 V_oc' },
            conditionWhisper: '内建电场反向收集光生电子空穴对：把暗态 PN 结曲线整体下移 $J_L$（刘恩科 p. 291 式 10-55~10-57；孟庆巨 p. 253 式 8-2-1, 8-3-1）',
            liveReadout: (sn) => `$J_{sc}=${(sn.solar?.Jsc_mAcm2 ?? 0).toFixed(1)}\\text{ mA/cm}^2,\\; P_{\\max}=${(sn.solar?.Pmax_mWcm2 ?? 0).toFixed(1)}\\text{ mW/cm}^2$`,
          },
          {
            id: 'sv-2',
            tokens: [
              s('voc', 'V_{oc}', { role: 'electron', symbolId: 'Voc', interactive: 'source' }),
              s('eq', '\\approx'),
              fr('vt', [s('kbt', 'k_B T', { role: 'fermi', symbolId: 'kBT' })], [s('q', 'q', { role: 'fermi', symbolId: 'q_positive' })]),
              s('ln', '\\ln\\!\\left(\\frac{J_L}{J_s} + 1\\right)', { role: 'donor', symbolId: 'Js_sat' }),
            ],
            interaction: { type: 'convert', sourceId: 'voc', label: '对输出功率 P(V) = -J(V)V 求极大值' },
            conditionWhisper: '出处：《半导体物理学》第8版 p. 291–292 式 (10-59)~(10-60)；《半导体器件物理》第2版 p. 254–255 式 (8-3-3), (8-4-5)',
            liveReadout: (sn) => `$V_{oc}=${(sn.solar?.Voc_V ?? 0).toFixed(3)}\\text{ V},\\; FF=${((sn.solar?.FF ?? 0) * 100).toFixed(1)}\\%$`,
          },
          {
            id: 'sv-3',
            tokens: [
              s('pv', 'P(V) = -'),
              s('pvv', 'J', { role: 'donor', symbolId: 'J_solar' }),
              s('pvr', '(V)V'),
              s('sep1', ',\\;'),
              s('mp', '\\left.\\tfrac{\\mathrm{d}P}{\\mathrm{d}V}\\right|_{V_{mp}}=0'),
              s('sep2', ',\\;'),
              s('ff', '\\mathrm{FF} ='),
              fr('fff', [s('ffn', 'V_{mp}|J_{mp}|')], [s('ffv', 'V_{oc}', { role: 'electron', symbolId: 'Voc' }), s('ffj', 'J_{sc}', { role: 'donor', symbolId: 'JL_photo' })]),
            ],
            conditionWhisper: '最大功率点 $(V_{mp}, J_{mp})$ 对应第四象限最大内接矩形面积，填充因子恒满足 $0 < \\mathrm{FF} < 1$（孟庆巨 p. 254–255 式 8-4-1~8-4-5）',
            liveReadout: (sn) => `$V_{mp}=${(sn.solar?.Vmp_V ?? 0).toFixed(3)}\\text{ V},\\; P_{\\max}=${(sn.solar?.Pmax_mWcm2 ?? 0).toFixed(1)}\\text{ mW/cm}^2,\\; \\mathrm{FF}=${((sn.solar?.FF ?? 0) * 100).toFixed(1)}\\%$`,
          },
        ],
      },
    ],
  },
};

// Additional tracks keep the original derivations and deep links intact.
TACTILE_SPECS.lattice.tracks.push({id:'band-gap',label:'禁带宽度',steps:[{
 id:'gap',tokens:[s('eg','E_g',{role:'fermi'}),s('eq','='),s('ec','E_C',{role:'electron'}),s('minus','-'),s('ev','E_V',{role:'hole'})],
 conditionWhisper:'同一位置的导带底与价带顶，使用同一个能量零点。',
 liveReadout:sn=>'硅的禁带宽度 '+sn.eq.Eg.toFixed(3)+' eV'
}]});
TACTILE_SPECS.pn.tracks.push({id:'band-potential',label:'电势与能带',steps:[{
 id:'potential',tokens:[s('ec','\\Delta E_C',{role:'electron'}),s('eq','='),s('ev','\\Delta E_V',{role:'hole'}),s('eq2','='),s('charge','-q'),s('psi','\\Delta\\psi',{role:'field'})],
 conditionWhisper:'均匀材料、恒温、禁带宽度不变。两点按相同顺序相减，q 为正的元电荷。'
}]});
TACTILE_SPECS.recombination.tracks.push({id:'light-off',label:'关灯后的衰减',steps:[{
 id:'relax',tokens:[s('dp','\\Delta p(t)',{role:'hole'}),s('eq','='),s('dp0','\\Delta p(0)',{role:'hole'}),s('exp','e^{-t/\\tau_p}',{role:'fermi'})],
 conditionWhisper:'n 型硅，均匀小注入，关光后无额外产生，空穴寿命恒定。'
}]});
TACTILE_SPECS.solar.tracks.push({id:'split',label:'准费米能级',steps:[{
 id:'quasi',tokens:[s('fn','E_{Fn}',{role:'electron'}),s('minus','-'),s('fp','E_{Fp}',{role:'hole'}),s('eq','='),s('log','k_BT\\ln\\!\\left(np/n_i^2\\right)')],
 conditionWhisper:'非简并、局部准平衡。同一点比较两种载流子的准费米能级。'
}]});

TACTILE_SPECS.drift.tracks.push({id:'guide-drift',label:'速度与迁移率',steps:[{
 id:'guide-drift',tokens:[s('t0','v_{d,n}',{role:'electron'}),s('t1','=',{role:'fermi'}),s('t2','-\\mu_n',{role:'field'}),s('t3','\\mathcal E',{role:'donor'})],
 conditionWhisper:'弱场、均匀材料。迁移率取正值，速度的符号表示方向。'
}]});

TACTILE_SPECS.mesfet.tracks.push({id:'guide-mesfet',label:'完全耗尽',steps:[{
 id:'guide-mesfet',tokens:[s('t0','V_{P0}',{role:'electron'}),s('t1','=',{role:'fermi'}),s('t2','\\frac{qN_D}{2\\varepsilon_s}',{role:'field'}),s('t3','a^2',{role:'donor'})],
 conditionWhisper:'均匀掺杂、单侧耗尽。此处量的是总电势差，包含内建电势。'
}]});

TACTILE_SPECS.mos.tracks.push({id:'guide-mos',label:'强反型起点',steps:[{
 id:'guide-mos',tokens:[s('t0','\\psi_s',{role:'electron'}),s('t1','=',{role:'fermi'}),s('t2','2\\psi_B',{role:'field'})],
 conditionWhisper:'P 型衬底，体费米势取正值。这里的表面势以硅体内为零点。'
}]});

TACTILE_SPECS.mosfet.tracks.push({id:'guide-mosfet',label:'沟道电荷',steps:[{
 id:'guide-mosfet',tokens:[s('t0','\\lvert Q_{\\rm inv}(x)\\rvert',{role:'electron'}),s('t1','=',{role:'fermi'}),s('t2','C_{\\rm ox}',{role:'field'}),s('t3','[V_{GS}-V_T-V(x)]',{role:'donor'})],
 conditionWhisper:'长沟道 N 型 MOSFET，强反型、渐变沟道近似，限夹断点之前。'
}]});

export function getTactileSpec(stage: StageId): TactileStageSpec {
  return TACTILE_SPECS[stage];
}
