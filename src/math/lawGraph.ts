import type { PhysicsSnapshot } from '../physics/snapshot';
import type { StageId } from '../state/types';
import type { SemanticColorRole } from '../theme/palette';

export interface LawFormulaForm {
  id: string;
  label: string;
  latex: string;
  note: string;
  evalLive?: (snap: PhysicsSnapshot) => string;
}

export interface LawNodeDef {
  id: string;
  title: string;
  role: SemanticColorRole;
  xFrac: number; // 0.16..0.84
  yFrac: number; // 0.18..0.52 (leaves lower-center clear for living miniature 3D crystal!)
  forms: LawFormulaForm[];
}

export interface LawCausalEdge {
  from: string;
  to: string;
  label: string;
  morphTargetFormId?: string;
}

export interface CuriosityThreadDef {
  id: string;
  question: string;
  insight: string;
  focusNodeId: string;
  targetFormId?: string;
  wormhole?: {
    targetStage: StageId;
    label: string;
  };
}

export interface StageLawGraph {
  stage: StageId;
  nodes: LawNodeDef[];
  edges: LawCausalEdge[];
  curiosities: CuriosityThreadDef[];
}

const Q_E = 1.602176634e-19;

export const LAW_GRAPHS: Record<StageId, StageLawGraph> = {
  lattice: {
    stage: 'lattice',
    nodes: [
      {
        id: 'ni',
        title: '本征载流子浓度 nᵢ',
        role: 'fermi',
        xFrac: 0.25,
        yFrac: 0.25,
        forms: [
          {
            id: 'ni-std',
            label: '标准态密度式',
            latex: 'n_i = \\sqrt{N_c N_v}\\,e^{-E_g/(2k_B T)}',
            note: '指数分母有个 2：因为纯硅里电子和空穴成对出现，相乘开根号才除出来的。',
            evalLive: (s) => `nᵢ = ${s.eq.ni.toExponential(2)} cm⁻³`,
          },
          {
            id: 'ni-pair',
            label: '乘积开根号',
            latex: 'n_i = \\sqrt{n_0 p_0} = \\sqrt{N_c N_v e^{-E_g/(k_B T)}}',
            note: '先把电子和空穴两式相乘消去 E_F，再因 n₀ = p₀ = nᵢ 开平方。',
            evalLive: (s) => `n₀·p₀ = ${(s.eq.ni * s.eq.ni).toExponential(2)}`,
          },
          {
            id: 'ni-temp',
            label: '温度显式',
            latex: 'n_i(T) = A_0 T^{3/2} \\exp\\!\\left(-\\frac{E_g(T)}{2k_B T}\\right)',
            note: '前置因子只随 T^(3/2) 慢涨，真正决定暴涨速度的是指数项。',
            evalLive: (s) => `T = ${s.eq.T.toFixed(0)} K · E_g = ${s.eq.Eg.toFixed(3)} eV`,
          },
          {
            id: 'ni-photo',
            label: '开灯准费米式',
            latex: 'n\\,p = n_i^2\\,\\exp\\!\\left(\\frac{E_{Fn}-E_{Fp}}{k_B T}\\right)',
            note: '开灯照射打破热平衡（np > nᵢ²），单一费米能级裂成电子与空穴两条准费米能级 E_Fn、E_Fp！',
            evalLive: (s) => (s.photo.lampOn ? `光生 Δn=${s.photo.deltaN_cm3.toExponential(1)}` : '暗室平衡 E_Fn=E_Fp'),
          },
        ],
      },
      {
        id: 'dos',
        title: '空座位 × 占据概率 = 浓度',
        role: 'donor',
        xFrac: 0.56,
        yFrac: 0.22,
        forms: [
          {
            id: 'dos-int',
            label: '积分定义',
            latex: 'n_0 = \\int_{E_c}^{\\infty} g_c(E)\\,f(E)\\,\\mathrm{d}E',
            note: '算人数永远只需要「每层空座位数 g(E)」×「这层坐人概率 f(E)」。',
            evalLive: (s) => `N_c = ${s.eq.Nc.toExponential(2)} cm⁻³`,
          },
          {
            id: 'dos-nc',
            label: '折算为 N_c',
            latex: 'N_c = 2\\left(\\frac{2\\pi m_n^* k_B T}{h^2}\\right)^{3/2}',
            note: '把导带底以上约 k_BT 薄层里的有效座位全部打包折算到 E_c 这一层。',
            evalLive: (s) => `N_v = ${s.eq.Nv.toExponential(2)} cm⁻³`,
          },
        ],
      },
      {
        id: 'mstar',
        title: '能带曲率与有效质量',
        role: 'electron',
        xFrac: 0.78,
        yFrac: 0.43,
        forms: [
          {
            id: 'mstar-curv',
            label: '曲率定义',
            latex: 'm^* = \\frac{\\hbar^2}{\\mathrm{d}^2 E / \\mathrm{d}k^2}',
            note: '把周期晶格内部势场的推拉打包进等效质量：能带越弯（尖），m* 越轻。',
            evalLive: () => 'Si: m_ce*≈0.26m₀ · m_ch*≈0.39m₀',
          },
          {
            id: 'mstar-hole',
            label: '满带减缺失',
            latex: 'J_{\\text{满带-1}} = 0 - (-q)\\,v_i = (+q)\\,v_i',
            note: '满带对称抵消电流为 0；少 1 个负电子在数学上等价于多 1 个 +q 正电空穴。',
          },
        ],
      },
    ],
    edges: [
      { from: 'dos', to: 'ni', label: '代入 n₀p₀=nᵢ²', morphTargetFormId: 'ni-pair' },
      { from: 'mstar', to: 'dos', label: 'm* 决定态密度', morphTargetFormId: 'dos-nc' },
    ],
    curiosities: [
      {
        id: 'lat-q1',
        question: '为什么 nᵢ 指数分母上偏偏有个 2？',
        insight: '因为纯硅里热断键必然同时生出一个电子和一个空穴（n₀ = p₀），两式相乘消去 E_F 后是 e^(-E_g/k_BT)，开平方就把 2 除到了分母上。',
        focusNodeId: 'ni',
        targetFormId: 'ni-pair',
      },
      {
        id: 'lat-q2',
        question: '公式里带星号的有效质量 m* 到底是什么？',
        insight: '电子在晶格里每走一步都受原子核周期势场推拉，直接用 E-k 曲线弯曲程度折算等效惯性质量 m*，就能把晶格内力全部打包省掉。',
        focusNodeId: 'mstar',
        targetFormId: 'mstar-curv',
        wormhole: { targetStage: 'drift', label: '去「③ 漂移与散射」看 m* 怎么决定迁移率 μₙ' },
      },
      {
        id: 'lat-q3',
        question: '不想硬翻 1.12 eV 高墙，怎么把电子变多？',
        insight: '掺入微量 5 价磷原子，就能在导带底下仅 0.044 eV 处垫一块极矮的浅能级跳板 E_D！',
        focusNodeId: 'ni',
        wormhole: { targetStage: 'doping', label: '去「② 掺杂与浅能级」看 E_D 跳板' },
      },
    ],
  },

  doping: {
    stage: 'doping',
    nodes: [
      {
        id: 'np',
        title: '平衡载流子与质量作用律',
        role: 'electron',
        xFrac: 0.24,
        yFrac: 0.25,
        forms: [
          {
            id: 'np-exp',
            label: '费米能级表达',
            latex: 'n_0 = N_c e^{-(E_c-E_F)/(k_B T)},\\; p_0 = N_v e^{-(E_F-E_v)/(k_B T)}',
            note: 'E_F 离导带 E_c 越近，电子越多；离价带 E_v 越近，空穴越多。',
            evalLive: (s) => `n₀ = ${s.eq.n0.toExponential(1)} · p₀ = ${s.eq.p0.toExponential(1)}`,
          },
          {
            id: 'np-mass',
            label: '乘积守恒',
            latex: 'n_0\\,p_0 = n_i^2',
            note: '只要处于热平衡、未进入重掺杂简并态，无论掺什么杂质，乘积永远锁死为 nᵢ²。',
            evalLive: (s) => `nᵢ² = ${(s.eq.ni * s.eq.ni).toExponential(1)}`,
          },
          {
            id: 'np-ef',
            label: '反解费米位置',
            latex: 'E_F - E_i = k_B T \\ln\\!\\left(\\frac{n_0}{n_i}\\right)',
            note: '掺杂浓度每提高 10 倍，室温下 E_F 向导带靠近约 0.060 eV。',
            evalLive: (s) => `E_F - E_i = ${s.eq.efRelEi >= 0 ? '+' : ''}${s.eq.efRelEi.toFixed(3)} eV`,
          },
        ],
      },
      {
        id: 'neutral',
        title: '电中性方程与浅能级电离',
        role: 'donor',
        xFrac: 0.56,
        yFrac: 0.22,
        forms: [
          {
            id: 'neut-full',
            label: '完整电中性',
            latex: 'n_0 + N_A^- = p_0 + N_D^+',
            note: '整块硅宏观不带电：负电荷（自由电子 + 固定受主 B⁻）= 正电荷（空穴 + 固定施主 P⁺）。',
            evalLive: (s) => `P⁺电离 ${(s.eq.NdIonized / Math.max(1, s.eq.Nd) * 100).toFixed(0)}%`,
          },
          {
            id: 'neut-comp',
            label: '杂质补偿简化',
            latex: 'n_0 \\approx \\frac{(N_D-N_A) + \\sqrt{(N_D-N_A)^2 + 4n_i^2}}{2}',
            note: '磷和硼同时掺时，高处 E_D 电子掉进 E_A 空位相互抵消；N型饱和 n₀≈N_D-N_A，P型饱和 p₀≈N_A-N_D。',
            evalLive: (s) => `|N_D-N_A| = ${Math.abs(s.eq.Nd - s.eq.Na).toExponential(1)}`,
          },
          {
            id: 'neut-freeze',
            label: '低温冻结律',
            latex: 'N_D^+ = \\frac{N_D}{1 + g_D e^{(E_F-E_D)/(k_B T)}}',
            note: '硅中施主 $E_c-E_D=0.044\\text{ eV}$、受主 $E_A-E_v=0.045\\text{ eV}$；低温下 $k_BT$ 变小时电离率显著下降。',
            evalLive: (s) => `温区: ${s.eq.regimePhase}`,
          },
        ],
      },
      {
        id: 'ed',
        title: '类氢浅能级模型',
        role: 'acceptor',
        xFrac: 0.78,
        yFrac: 0.44,
        forms: [
          {
            id: 'ed-bohr',
            label: '硅中介电屏蔽',
            latex: 'E_c - E_D = \\frac{13.6\\text{ eV}}{\\varepsilon_r^2}\\,\\frac{m_n^*}{m_0} \\approx 0.044\\text{ eV}',
            note: '硅的相对介电常数 ε_r≈11.7 把库仑力削弱了上百倍，让束缚能缩到只有 0.044 eV！',
          },
        ],
      },
    ],
    edges: [
      { from: 'ed', to: 'neutral', label: '决定低温冻结', morphTargetFormId: 'neut-freeze' },
      { from: 'neutral', to: 'np', label: '联立求解 E_F', morphTargetFormId: 'np-ef' },
    ],
    curiosities: [
      {
        id: 'dop-q1',
        question: '为什么室温下掺一点磷几乎 100% 都能放出电子？',
        insight: '因为硅晶格把电力屏蔽了十几倍（ε_r² ≈ 137），施主束缚能只有 0.044 eV，和室温热能量 0.026 eV 同一量级！',
        focusNodeId: 'ed',
      },
      {
        id: 'dop-q2',
        question: '为什么芯片怕高温（超过 500K 会失效）？',
        insight: '高温下 nᵢ 呈指数暴涨淹没 |N_D - N_A|，半导体退回本征态，P 型与 N 型之间的区别消失！',
        focusNodeId: 'neutral',
        targetFormId: 'neut-comp',
        wormhole: { targetStage: 'lattice', label: '回「① 纯硅晶格」看 nᵢ 为何指数暴涨' },
      },
      {
        id: 'dop-q3',
        question: '掺杂放出的电子加上电场后会怎么跑？',
        insight: '它们会被电场加速，同时不断撞上声子和你刚掺进去的带电杂质离子！',
        focusNodeId: 'np',
        wormhole: { targetStage: 'drift', label: '去「③ 漂移与散射」看电阻率怎么来的' },
      },
    ],
  },

  drift: {
    stage: 'drift',
    nodes: [
      {
        id: 'ohm',
        title: '微观欧姆定律与电导率',
        role: 'field',
        xFrac: 0.24,
        yFrac: 0.24,
        forms: [
          {
            id: 'ohm-sigma',
            label: '电导率表达',
            latex: 'J_{\\text{漂移}} = \\sigma\\,\\mathcal{E},\\quad \\sigma = q(n\\mu_{\\mathrm{eff},n} + p\\mu_{\\mathrm{eff},p})',
            note: '电流密度 = 电荷量 × 人数 × 场依赖有效迁移率 × 电场推力。',
            evalLive: (s) => `σ = ${s.drift.sigma_Scm.toFixed(2)} S/cm · ρ = ${s.drift.rho_OhmCm.toFixed(2)} Ω·cm`,
          },
          {
            id: 'ohm-vd',
            label: '平均速度形式',
            latex: 'J_n = (-q)\\,n\\,v_n = q\\,n\\,\\mu_{\\mathrm{eff},n}\\,\\mathcal{E}',
            note: '负电荷乘反向速度 (-q)×(-μ_eff,n ℰ) = 正号，电子与空穴电流均顺着电场方向。',
            evalLive: (s) => `J_n = ${s.drift.JnDrift_Acm2.toExponential(2)} · J_p = ${s.drift.JpDrift_Acm2.toExponential(2)} · J = ${s.drift.Jtotal_Acm2.toExponential(2)} A/cm²`,
          },
        ],
      },
      {
        id: 'mu',
        title: '迁移率与马蒂森散射叠加',
        role: 'electron',
        xFrac: 0.56,
        yFrac: 0.21,
        forms: [
          {
            id: 'mu-tau',
            label: '自由时间定义',
            latex: '\\mu_{n0} = \\frac{q\\,\\tau_m}{m_n^*}',
            note: '两次碰撞间的平均自由时间 τ_m 对应低场迁移率 μ_n0（强场下另计有效迁移率 μ_eff,n）。',
            evalLive: (s) => `τ_m = ${s.drift.tauM_ps.toFixed(3)} ps · μ_n0 = ${s.drift.mu0N.toFixed(1)} cm²/(V·s) (当前 μ_eff,n = ${s.drift.muEffN.toFixed(1)})`,
          },
          {
            id: 'mu-matt',
            label: '马蒂森定则',
            latex: '\\frac{1}{\\mu_{n0}} = \\frac{1}{\\mu_L} + \\frac{1}{\\mu_I}',
            note: '总碰撞频率 = 声子碰撞频率(∝T^2.25) + 电离杂质碰撞频率(∝N_I / T^1.5)，谁大谁卡脖子！',
            evalLive: (s) => `声子 ${(s.drift.phononShare * 100).toFixed(0)}% · 杂质 ${(s.drift.impurityShare * 100).toFixed(0)}%`,
          },
          {
            id: 'mu-temp',
            label: '温度标度律',
            latex: '\\mu_L \\propto T^{-3/2},\\qquad \\mu_I \\propto \\frac{T^{3/2}}{N_I}',
            note: '升温时原子抖得更凶使 μ_L 下降，但电子跑得快不容易被离子拐弯使 μ_I 上升。',
          },
        ],
      },
      {
        id: 'vsat',
        title: '强电场速度饱和',
        role: 'hole',
        xFrac: 0.78,
        yFrac: 0.43,
        forms: [
          {
            id: 'vsat-ct',
            label: 'Caughey-Thomas 饱和',
            latex: '|v_n(\\mathcal{E})| = \\frac{\\mu_{n0}|\\mathcal{E}|}{1 + \\mu_{n0}|\\mathcal{E}|/v_{\\text{sat}}} = \\mu_{\\mathrm{eff},n}|\\mathcal{E}|',
            note: '强电场下电子疯狂发射光学声子丢能量，速度封顶在 v_sat ≈ 10⁷ cm/s。',
            evalLive: (s) => `v_n = ${(s.drift.vn_cms / 1e6).toFixed(2)}×10⁶ cm/s (v_sat = ${(s.drift.vsat_cms / 1e6).toFixed(2)}×10⁶)`,
          },
        ],
      },
    ],
    edges: [
      { from: 'mu', to: 'ohm', label: '决定灵活度 μ_n', morphTargetFormId: 'ohm-sigma' },
      { from: 'vsat', to: 'ohm', label: '强场非线性修正', morphTargetFormId: 'ohm-vd' },
    ],
    curiosities: [
      {
        id: 'dr-q1',
        question: '为什么掺杂越重，虽然电子多了，迁移率却变低了？',
        insight: '每放出一颗自由电子，晶格里就多留下一颗带电离子（P⁺ 或 B⁻）用库仑力拌住路过的电子，电离杂质散射抬头拉低 μ_I。',
        focusNodeId: 'mu',
        targetFormId: 'mu-matt',
      },
      {
        id: 'dr-q2',
        question: '不加外电场，光靠左右浓度不均也会有电流吗？',
        insight: '会！这就是扩散电流，而且扩散系数 D_n 和你刚刚看到的迁移率 μ_n 背后是同一个随机碰壁过程！',
        focusNodeId: 'mu',
        wormhole: { targetStage: 'transport', label: '去「④ 扩散与爱因斯坦关系」连上 D_n 与 μ_n' },
      },
    ],
  },

  transport: {
    stage: 'transport',
    nodes: [
      {
        id: 'jdiff',
        title: '扩散通量与扩散电流',
        role: 'electron',
        xFrac: 0.24,
        yFrac: 0.25,
        forms: [
          {
            id: 'jd-sn',
            label: '粒子流 × (-q)',
            latex: 'J_{n,\\text{扩散}} = (-q)\\,S_n,\\quad S_n = -D_n\\frac{\\mathrm{d}n}{\\mathrm{d}x}',
            note: '粒子顺负梯度流向稀处；乘以电子负电荷 (-q) 后双负抵消，电流方向翻转 180°。',
            evalLive: (s) => `J_diff = ${s.probe.JnDiff.toExponential(2)} A/cm²`,
          },
          {
            id: 'jd-grad',
            label: '展开梯度式',
            latex: 'J_{n,\\text{扩散}} = +q\\,D_n\\,\\frac{\\mathrm{d}n}{\\mathrm{d}x}',
            note: '曲线越陡（|dn/dx| 越大），两侧穿过截面的热运动电子数量差越大。',
          },
          {
            id: 'jd-qfermi',
            label: '准费米能级统一式',
            latex: 'J_n = J_{n,\\text{漂移}} + J_{n,\\text{扩散}} = n\\,\\mu_n\\,\\frac{\\mathrm{d}E_{Fn}}{\\mathrm{d}x}',
            note: '终极统一：只要准费米能级 E_Fn 是平的，漂移与扩散就必然严格抵消！',
            evalLive: (s) => `J_drift = ${s.probe.JnDrift.toExponential(2)} A/cm²`,
          },
        ],
      },
      {
        id: 'einstein',
        title: '爱因斯坦关系',
        role: 'donor',
        xFrac: 0.56,
        yFrac: 0.22,
        forms: [
          {
            id: 'ein-std',
            label: '标准关系',
            latex: '\\frac{D_n}{\\mu_n} = \\frac{k_B T}{q} = V_t',
            note: '在非均匀掺杂的热平衡态中令 J_n = 0，漂移与扩散相消直接逼出 D_n 与 μ_n 的黄金比例。',
            evalLive: (s) => `D_n=${s.eq.Dn.toFixed(1)} · V_t=${(s.Vt * 1e3).toFixed(1)} mV`,
          },
          {
            id: 'ein-int',
            label: '微观同源',
            latex: 'D_n = \\frac{1}{3}v_{\\text{th}}^2 \\tau_m = \\frac{k_B T}{m_n^*}\\tau_m = \\frac{k_B T}{q}\\mu_n',
            note: '扩散和漂移根本不是两件事——它们靠的是同一段自由时间 τ_m，只是一个由热速度推动，一个由电场推动。',
          },
        ],
      },
      {
        id: 'mu-link',
        title: '迁移率桥梁',
        role: 'field',
        xFrac: 0.78,
        yFrac: 0.44,
        forms: [
          {
            id: 'mul-std',
            label: '散射决定阻力',
            latex: '\\mu_n = \\frac{q\\,\\tau_m}{m_n^*}',
            note: '拉高温度时热速度变大但声子散射变强，最终决定 D_n 怎么变。',
            evalLive: (s) => `μ_n = ${s.eq.muN.toFixed(0)} cm²/(V·s)`,
          },
        ],
      },
    ],
    edges: [
      { from: 'mu-link', to: 'einstein', label: '同一自由时间 τ_m', morphTargetFormId: 'ein-int' },
      { from: 'einstein', to: 'jdiff', label: '平衡 J_n=0 统一', morphTargetFormId: 'jd-qfermi' },
    ],
    curiosities: [
      {
        id: 'tr-q1',
        question: '为什么 D_n 和 μ_n 看起来完全不相干却严格成正比？',
        insight: '点开「微观同源」变形：它们底层共用同一段平均自由时间 τ_m 和有效质量 m*，区别只是推动力来自热能 k_BT 还是电场力 qℰ！',
        focusNodeId: 'einstein',
        targetFormId: 'ein-int',
        wormhole: { targetStage: 'drift', label: '回「③ 漂移与散射」看 τ_m 怎么被声子和杂质缩短' },
      },
      {
        id: 'tr-q2',
        question: '如果左浓右稀的电子一边扩散一边不断复合呢？',
        insight: '扩散和复合打平手，就会画出一条指数衰减的尾巴，特征长度就是 L_n = √(D_n τ_n)！',
        focusNodeId: 'jdiff',
        wormhole: { targetStage: 'recombination', label: '去「⑤ 产生复合与扩散长度」看 L_n' },
      },
    ],
  },

  recombination: {
    stage: 'recombination',
    nodes: [
      {
        id: 'cont',
        title: '连续性方程（边跑边消失）',
        role: 'electron',
        xFrac: 0.28,
        yFrac: 0.24,
        forms: [
          {
            id: 'cont-pde',
            label: '完整微分形式',
            latex: '\\frac{\\partial \\Delta n}{\\partial t} = D_n\\frac{\\partial^2 \\Delta n}{\\partial x^2} - \\frac{\\Delta n}{\\tau_n} + G_{\\text{opt}}',
            note: '某小段电子增加速率 = 扩散净流入 - 复合损失 + 光照新生成。',
          },
          {
            id: 'cont-ode',
            label: '稳态衰减方程',
            latex: 'D_n\\frac{\\mathrm{d}^2\\Delta n}{\\mathrm{d}x^2} = \\frac{\\Delta n}{\\tau_n} \\Rightarrow \\Delta n(x) = \\Delta n(0)e^{-x/L_n}',
            note: '关掉体内光照后，右侧边界浓度随距离按特征长度 L_n 指数滑落。',
            evalLive: (s) => `L = ${s.recomb.L_um.toFixed(1)} μm`,
          },
        ],
      },
      {
        id: 'ln',
        title: '扩散长度与 SRH 复合寿命',
        role: 'donor',
        xFrac: 0.65,
        yFrac: 0.25,
        forms: [
          {
            id: 'ln-std',
            label: '扩散长度',
            latex: 'L_n = \\sqrt{D_n\\,\\tau_n}',
            note: '扩散越快（D_n↑）、活得越久（τ_n↑），少子平均跑得越远。',
            evalLive: (s) => `τ_eff = ${s.recomb.tauEff_us.toFixed(2)} μs`,
          },
          {
            id: 'ln-srh',
            label: 'SRH 深能级复合',
            latex: 'R_{\\text{SRH}} = \\frac{np - n_i^2}{\\tau_{p0}(n+n_1)+\\tau_{n0}(p+p_1)}',
            note: '硅是间接带隙，电子很难直接跳回价带，往往先落在禁带中央的深能级陷阱 E_t 再与空穴复合。',
          },
        ],
      },
    ],
    edges: [
      { from: 'ln', to: 'cont', label: '代入 L_n=√(D_nτ_n)', morphTargetFormId: 'cont-ode' },
    ],
    curiosities: [
      {
        id: 'rec-q1',
        question: '硅的导带电子为什么不直接发光跳回价带？',
        insight: '因为硅是间接带隙，动量不匹配；所以现实里复合大多借道禁带中央的深能级陷阱 E_t，把能量变成热声子而非光子。',
        focusNodeId: 'ln',
        targetFormId: 'ln-srh',
      },
      {
        id: 'rec-q2',
        question: '把这团扩散尾巴塞进 PN 结里，会发生什么？',
        insight: 'PN 结反向饱和电流 J_s 的分母里，正好站着这个扩散长度 L_n！',
        focusNodeId: 'ln',
        wormhole: { targetStage: 'pn', label: '去「⑥ PN 结」看 L_n 如何决定反向电流 J_s' },
      },
    ],
  },

  pn: {
    stage: 'pn',
    nodes: [
      {
        id: 'js',
        title: '反向饱和电流 J_s（四种等价写法）',
        role: 'hole',
        xFrac: 0.21,
        yFrac: 0.24,
        forms: [
          {
            id: 'js-minority',
            label: '① 少子扩散式',
            latex: 'J_s = \\frac{q D_n n_{p0}}{L_n} + \\frac{q D_p p_{n0}}{L_p}',
            note: '最直白：反向漏电流 = P区少子电子与 N区少子空穴各自顺着梯度扩散到耗尽层边界的通量。',
            evalLive: (s) => `J_s = ${s.pn?.Js_mAcm2.toExponential(2) ?? '—'} mA/cm²`,
          },
          {
            id: 'js-ni',
            label: '② 掺杂与 nᵢ²',
            latex: 'J_s = q n_i^2\\!\\left(\\frac{D_n}{L_n N_A} + \\frac{D_p}{L_p N_D}\\right)',
            note: '代入质量作用定律 n_p0 = nᵢ²/N_A：一眼看穿为什么温度升高一点点漏电流就成倍飙升（nᵢ² 指数暴涨）！',
          },
          {
            id: 'js-tau',
            label: '③ 寿命 τ 显式',
            latex: 'J_s = q n_i^2\\!\\left(\\frac{1}{N_A}\\sqrt{\\frac{D_n}{\\tau_n}} + \\frac{1}{N_D}\\sqrt{\\frac{D_p}{\\tau_p}}\\right)',
            note: '代入 L_n = √(D_n τ_n)：寿命 τ 越短，边界斜坡越陡，漏电与复合越强。',
          },
          {
            id: 'js-short',
            label: '④ 短区几何式',
            latex: 'J_s = q n_i^2\\!\\left(\\frac{D_n}{W_P N_A} + \\frac{D_p}{W_N N_D}\\right)',
            note: '当 P 区做得比扩散长度 L_n 薄得多（W_P ≪ L_n），分母直接变成厚度 W_P——这正是 BJT 三极管放大的前奏！',
          },
        ],
      },
      {
        id: 'jv',
        title: 'PN 结总电流方程（含光照项）',
        role: 'electron',
        xFrac: 0.56,
        yFrac: 0.21,
        forms: [
          {
            id: 'jv-shockley',
            label: '理想整流式',
            latex: 'J = J_s\\!\\left(e^{qV/(k_B T)} - 1\\right)',
            note: '正偏降垒使少子指数注入；反偏抬高势垒，只剩下微小的反向饱和漂移漏电 -J_s。',
            evalLive: (s) => `J = ${s.pn?.J_mAcm2.toFixed(2) ?? '—'} mA/cm²`,
          },
          {
            id: 'jv-photo',
            label: '开灯光伏方程',
            latex: 'J = J_s\\!\\left(e^{qV/(k_B T)} - 1\\right) - J_L',
            note: '点右上角「💡 开灯照射」：光子生出的电子-空穴被内建电场扫向两侧形成反向光电流 -J_L，整条 J-V 曲线向下平移进入太阳能电池发电象限！',
            evalLive: (s) => (s.photo.lampOn ? `已开灯 J_L = ${s.photo.JL_mAcm2.toFixed(1)} mA/cm²` : '暗室 J_L = 0'),
          },
          {
            id: 'jv-rg',
            label: '含势垒区复合',
            latex: 'J = J_s(e^{qV/k_BT}-1) + \\frac{q n_i W}{2\\tau}(e^{qV/(2k_BT)}-1)',
            note: '实际硅二极管小正偏和反偏下，势垒区产生-复合项会主导电流。',
          },
        ],
      },
      {
        id: 'poisson',
        title: '内建势垒与耗尽层宽度',
        role: 'field',
        xFrac: 0.82,
        yFrac: 0.43,
        forms: [
          {
            id: 'po-vd',
            label: '费米齐平势差',
            latex: 'V_D = \\frac{k_B T}{q}\\ln\\!\\left(\\frac{N_A N_D}{n_i^2}\\right)',
            note: '刚好等于 P、N 两块分离时费米能级的高度落差，也等于电场三角形面积。',
            evalLive: (s) => `V_D = ${s.pn?.Vd.toFixed(3) ?? '—'} V`,
          },
          {
            id: 'po-w',
            label: '耗尽层宽度',
            latex: 'W = \\sqrt{\\frac{2\\varepsilon_s(V_D - V)}{q}\\left(\\frac{1}{N_A}+\\frac{1}{N_D}\\right)}',
            note: '哪边掺杂更轻，耗尽层就更深地伸进哪一边（N_A x_p = N_D x_n 电荷守恒）。',
            evalLive: (s) => `W = ${s.pn?.W_um.toFixed(2) ?? '—'} μm`,
          },
        ],
      },
    ],
    edges: [
      { from: 'js', to: 'jv', label: '代入 J_s', morphTargetFormId: 'jv-shockley' },
      { from: 'poisson', to: 'jv', label: '势垒区宽度 W', morphTargetFormId: 'jv-rg' },
    ],
    curiosities: [
      {
        id: 'pn-q1',
        question: '书上反向饱和电流 J_s 有三种写法，它们是一回事吗？',
        insight: '完全同一回事！依次切换「①少子扩散式 ➔ ②掺杂与 nᵢ² ➔ ③寿命 τ 显式 ➔ ④短区几何式」，每一步只是把 n_p0 = nᵢ²/N_A 和 L_n = √(D_nτ_n) 原地替换进去。',
        focusNodeId: 'js',
        targetFormId: 'js-ni',
        wormhole: { targetStage: 'lattice', label: '追问：nᵢ² 为何对温度极其敏感？➔ 回「① 纯硅晶格」' },
      },
      {
        id: 'pn-q2',
        question: '为什么把 P 区做得很薄（W_P ≪ L_n）就能变成三极管？',
        insight: '看 J_s 第④种短区几何式：分母从 L_n 变成极薄的 W_P，扩散坡度骤然变陡！如果在另一边贴上反偏集电区，电子几乎全数冲过去放大！',
        focusNodeId: 'js',
        targetFormId: 'js-short',
        wormhole: { targetStage: 'bjt', label: '演化到「⑦ BJT 三极管」看基区放大' },
      },
      {
        id: 'pn-q3',
        question: '开灯照 PN 结为什么能发电（太阳能电池）？',
        insight: '点右上角「💡 开灯照射」，光子在耗尽层附近生出电子-空穴对，被内建电场立刻拆开送向两端形成反向光电流 -J_L。',
        focusNodeId: 'jv',
        targetFormId: 'jv-photo',
      },
    ],
  },

  bjt: {
    stage: 'bjt',
    nodes: [
      {
        id: 'ic',
        title: '集电极扩散主流 I_C',
        role: 'electron',
        xFrac: 0.25,
        yFrac: 0.24,
        forms: [
          {
            id: 'ic-slope',
            label: '① 基区直线斜坡',
            latex: 'I_C = q A D_n \\frac{\\Delta n_B(0)}{W_{B,\\mathrm{eff}}} = I_S\\,e^{qV_{BE}/(k_B T)}',
            note: '有效中性基区 W_B,eff 越薄，过剩电子浓度直斜坡越陡，集电极主流 I_C 越大！',
            evalLive: (s) => `I_C = ${s.bjt?.Ic_mA.toFixed(2) ?? '—'} mA`,
          },
          {
            id: 'ic-gummel',
            label: '② 掺杂与Gummel数',
            latex: 'I_C = \\frac{q A D_n n_i^2}{N_{AB} W_B}\\!\\left(e^{qV_{BE}/(k_B T)}-1\\right)',
            note: '分母 N_AB·W_B 就是基区总掺杂电荷（Gummel 数），越轻越薄，放大能力越强。',
          },
          {
            id: 'ic-early',
            label: '③ 含厄利效应',
            latex: 'I_C = I_S e^{qV_{BE}/k_BT}\\!\\left(1 + \\frac{V_{CE}}{V_A}\\right)',
            note: 'V_CE 升高拓宽集电结耗尽层，悄悄挤压有效基区宽度 W_B，使曲线略微上翘。',
          },
          {
            id: 'ic-sinh',
            label: '④ 宽基区双曲精确式',
            latex: 'I_C = \\frac{q A D_n n_{B0}}{L_n \\sinh(W_B/L_n)}\\!\\left(e^{qV_{BE}/(k_B T)}-1\\right)',
            note: 'W_B ≪ L_n 时 sinh(W_B/L_n) ≈ W_B/L_n 退回第①式；宽基区则指数衰减失效。',
          },
        ],
      },
      {
        id: 'beta',
        title: '共射放大倍数 β',
        role: 'donor',
        xFrac: 0.62,
        yFrac: 0.24,
        forms: [
          {
            id: 'beta-ratio',
            label: '主流 / 损耗',
            latex: '\\beta = \\frac{I_C}{I_B} \\approx \\frac{2\\,L_n^2}{W_B^2}',
            note: '只要基区 W_B 做得比少子扩散长度 L_n 薄很多，基区复合损耗 I_B 就极小，放大倍数平方级飙升！',
            evalLive: (s) => `β = ${s.bjt?.beta.toFixed(1) ?? '—'} · W_B = ${s.bjt?.Wb_um.toFixed(1) ?? '—'} μm`,
          },
          {
            id: 'beta-alpha',
            label: '与共基 α 换算',
            latex: '\\beta = \\frac{\\alpha}{1 - \\alpha},\\quad \\alpha \\approx 1 - \\frac{W_B^2}{2L_n^2}',
            note: 'α 表示有多少比例的电子活着穿过基区到达集电极，越接近 1，β 就越大。',
          },
          {
            id: 'beta-tau',
            label: '渡越时间比',
            latex: '\\beta \\approx \\frac{\\tau_n}{\\tau_t},\\quad \\tau_t = \\frac{W_B^2}{2 D_n}',
            note: '直观理解：放大倍数 = 电子平均能活多久(τ_n) ÷ 穿过基区要多久(τ_t)！',
          },
        ],
      },
    ],
    edges: [
      { from: 'beta', to: 'ic', label: '控制比例', morphTargetFormId: 'ic-slope' },
    ],
    curiosities: [
      {
        id: 'bjt-q1',
        question: '为什么 BJT 的基区必须做得比 L_n 薄得多？',
        insight: '输运系数 α_T = sech(W_B,eff / L_n) 随宽度连续下降：即使 W_B,eff = L_n，仍有约 64.8% 的电子抵达集电极（不会瞬间归零！）；但只有在 W_B,eff ≪ L_n 且发射效率 γ≈1 时，增益 β = α/(1-α) 才能大幅提高（放大能量来自外部直流电源 V_CE）。',
        focusNodeId: 'beta',
        targetFormId: 'beta-ratio',
        wormhole: { targetStage: 'recombination', label: '回「⑤ 复合与扩散长度」看 L_n 的来历' },
      },
    ],
  },

  ms: {
    stage: 'ms',
    nodes: [
      {
        id: 'phi',
        title: '肖特基势垒高度 φ_Bn',
        role: 'field',
        xFrac: 0.28,
        yFrac: 0.25,
        forms: [
          {
            id: 'phi-sm',
            label: '肖特基-莫特极限',
            latex: '\\phi_{Bn} = \\phi_m - \\chi_{\\text{Si}}',
            note: '金属功函数与硅电子亲和能之差决定电子翻越金半界面的门槛高度。',
            evalLive: (s) => `φ_Bn = ${s.ms?.phiBn.toFixed(2) ?? '—'} eV`,
          },
          {
            id: 'phi-band',
            label: '界面能带定义',
            latex: '\\phi_{Bn} = E_c(0^+) - E_{Fm}',
            note: '高掺杂 N_D 时势垒本身没变矮，只是变薄到电子可以直接穿墙隧穿！',
          },
          {
            id: 'phi-vd',
            label: '内建势差关系',
            latex: 'q V_D = \\phi_{Bn} - (E_c - E_F) = \\phi_m - \\phi_s',
            note: '金属与半导体各自费米能级的高度差，就是需要耗尽层弯出来的内建电势 V_D。',
          },
        ],
      },
      {
        id: 'jms',
        title: '热电子发射 vs 隧穿欧姆',
        role: 'donor',
        xFrac: 0.65,
        yFrac: 0.25,
        forms: [
          {
            id: 'jms-te',
            label: '热发射整流式',
            latex: 'J = A^* T^2 e^{-q\\phi_{Bn}/(k_B T)}\\!\\left(e^{qV/(k_B T)} - 1\\right)',
            note: '靠金属/N硅里的多子直接翻越势垒，没有少子堆积，开关速度远快于普通 PN 结。',
            evalLive: (s) => `当前模式: ${s.ms?.contactType ?? '—'}`,
          },
          {
            id: 'jms-tun',
            label: '重掺杂隧穿判据',
            latex: 'E_{00} = \\frac{q\\hbar}{2}\\sqrt{\\frac{N_D}{\\varepsilon_s m_n^*}} \\gg k_B T',
            note: 'N_D 越高势垒越薄，当特征能量 E₀₀ 压过热能量 k_BT 时，量子隧穿主导变成欧姆电极。',
          },
          {
            id: 'jms-rc',
            label: '欧姆接触电阻率',
            latex: 'R_c \\propto \\exp\\!\\left(\\frac{\\phi_{Bn}}{E_{00}}\\right) \\;\\Rightarrow\\; J \\approx \\frac{V}{R_c}',
            note: '把 N_D 拉高让 E₀₀ 增大，接触电阻呈指数暴跌，形成线性无阻碍的欧姆电极。',
          },
        ],
      },
    ],
    edges: [
      { from: 'phi', to: 'jms', label: '势垒决定 J', morphTargetFormId: 'jms-te' },
    ],
    curiosities: [
      {
        id: 'ms-q1',
        question: '为什么提高 N_D 能把整流肖特基变成欧姆接触？',
        insight: '势垒高度 φ_Bn 几乎没变，但耗尽层厚度 W ∝ 1/√N_D 变得极薄，电子干脆直接量子隧穿「穿墙」过去。',
        focusNodeId: 'jms',
        targetFormId: 'jms-tun',
        wormhole: { targetStage: 'pn', label: '去「⑥ PN 结」对比 W ∝ 1/√N 规律' },
      },
    ],
  },

  jfet: {
    stage: 'jfet',
    nodes: [
      {
        id: 'vp',
        title: '夹断电压 V_P',
        role: 'field',
        xFrac: 0.28,
        yFrac: 0.25,
        forms: [
          {
            id: 'vp-std',
            label: '泊松积分结果',
            latex: 'V_P = \\frac{q N_D a^2}{2\\varepsilon_s}',
            note: '让耗尽层向下扩张刚好触底堵死整个 N 型通道厚度 a 所需的总反偏压降。',
            evalLive: (s) => `V_P = ${s.fet?.Vp.toFixed(2) ?? '—'} V`,
          },
          {
            id: 'vp-ds',
            label: '漏端夹断判据',
            latex: 'V_{DS,\\text{sat}} = V_P - V_{bi} + V_{GS}',
            note: '当右侧漏端总反偏刚好达到 V_P，通道最右端率先碰底夹断进入饱和。',
          },
        ],
      },
      {
        id: 'id-jfet',
        title: '沟道导电与夹断饱和',
        role: 'electron',
        xFrac: 0.65,
        yFrac: 0.25,
        forms: [
          {
            id: 'jf-gch',
            label: '① 渐进沟道积分式',
            latex: 'I_D = G_0\\!\\left[V_{DS} - \\frac{2}{3}\\frac{(V_{bi}-V_{GS}+V_{DS})^{3/2}-(V_{bi}-V_{GS})^{3/2}}{V_P^{1/2}}\\right]',
            note: '对称双栅 JFET（全厚 2a，G₀ = 2qμ_n N_D Z a / L，系数 2）沿楔形沟道积分得到完整 I_D-V_DS 曲线。',
            evalLive: (s) => `I_D = ${s.fet?.Id_mA.toFixed(2) ?? '—'} mA`,
          },
          {
            id: 'jf-sat',
            label: '② 夹断饱和平方律',
            latex: 'I_D \\approx I_{DSS}\\!\\left(1 - \\frac{V_{GS}}{V_{GS,\\text{off}}}\\right)^2',
            note: '右端夹断后电压降被锁死，电流进入平坦饱和平台。',
          },
          {
            id: 'jf-res',
            label: '③ 小漏压压控电阻',
            latex: 'I_D \\approx G_0\\!\\left(1 - \\sqrt{\\frac{V_{bi}-V_{GS}}{V_P}}\\right)V_{DS}',
            note: 'V_DS 很小时耗尽层几乎平直，JFET 表现为由 V_GS 调控的线性压控电阻！',
          },
        ],
      },
    ],
    edges: [{ from: 'vp', to: 'id-jfet', label: '决定夹断阈值', morphTargetFormId: 'jf-sat' }],
    curiosities: [
      {
        id: 'jf-q1',
        question: '为什么在金属栅下面垫一层玻璃 SiO₂ 更好？',
        insight: 'PN 结栅极只能反偏怕漏电；垫上绝缘石英 SiO₂ 彻底隔绝栅极漏电流，就能演变成 MOS 电容与 MOSFET！',
        focusNodeId: 'id-jfet',
        wormhole: { targetStage: 'mos', label: '演化到「⑪ MOS 电容」看绝缘栅场效应' },
      },
    ],
  },

  mesfet: {
    stage: 'mesfet',
    nodes: [
      {
        id: 'vp-m',
        title: '肖特基栅夹断电压',
        role: 'field',
        xFrac: 0.28,
        yFrac: 0.25,
        forms: [
          {
            id: 'vpm-std',
            label: '同一泊松公式',
            latex: 'V_P = \\frac{q N_D a^2}{2\\varepsilon_s},\\quad V_{T} = V_{bi} - V_P',
            note: '只把顶部 P⁺ 结换成了金属肖特基势垒，背后夹断公式与 JFET 完全同一套。',
            evalLive: (s) => `V_P = ${s.fet?.Vp.toFixed(2) ?? '—'} V`,
          },
          {
            id: 'vpm-ds',
            label: '漏端夹断判据',
            latex: 'V_{DS,\\text{sat}} = V_P - V_{bi} + V_{GS}',
            note: '内建电势 V_bi 改由金属功函数 φ_m 与硅亲和能决定，夹断判据完全一致。',
          },
        ],
      },
      {
        id: 'id-m',
        title: '沟道电流',
        role: 'electron',
        xFrac: 0.65,
        yFrac: 0.25,
        forms: [
          {
            id: 'idm-gch',
            label: '① 渐进沟道积分式',
            latex: 'I_D = G_0\\!\\left[V_{DS} - \\frac{2}{3}\\frac{(V_{bi}-V_{GS}+V_{DS})^{3/2}-(V_{bi}-V_{GS})^{3/2}}{V_P^{1/2}}\\right]',
            evalLive: (s) => `I_D = ${s.fet?.Id_mA.toFixed(2) ?? '—'} mA`,
            note: '单顶栅 MESFET（无下栅，G₀ = qμ_n N_D Z a / L，电导系数为双栅 JFET 的一半）。',
          },
          {
            id: 'idm-sat',
            label: '② 饱和平方律',
            latex: 'I_{D,\\text{sat}} \\approx I_{DSS}\\!\\left(1 - \\frac{V_{GS}}{V_T}\\right)^2',
            note: '多子主导没有少子存储效应，高频开关速度很快。',
          },
          {
            id: 'idm-res',
            label: '③ 小漏压压控电阻',
            latex: 'I_D \\approx G_0\\!\\left(1 - \\sqrt{\\frac{V_{bi}-V_{GS}}{V_P}}\\right)V_{DS}',
            note: '小偏压下同样退化为可调线性电阻。',
          },
        ],
      },
    ],
    edges: [{ from: 'vp-m', to: 'id-m', label: '同一套夹断' }],
    curiosities: [
      {
        id: 'mf-q1',
        question: '它和 JFET 的本质区别只有什么？',
        insight: '顶部的闸门从 P⁺N 结换成了金属-半导体肖特基接触，内建电势改由 φ_Bn 决定。',
        focusNodeId: 'vp-m',
        wormhole: { targetStage: 'ms', label: '回「⑧ 金半接触」看 φ_Bn' },
      },
    ],
  },

  mos: {
    stage: 'mos',
    nodes: [
      {
        id: 'vt',
        title: '开启阈值电压 V_T',
        role: 'fermi',
        xFrac: 0.26,
        yFrac: 0.24,
        forms: [
          {
            id: 'vt-std',
            label: '三项物理拆解',
            latex: 'V_T = V_{FB} + 2\\psi_B + \\frac{|Q_d|}{C_{ox}}',
            note: '① 平带校准 V_FB + ② 让表面能带弯下 2ψ_B 达到强反型 + ③ 撑开耗尽电荷所需氧化层压降。',
            evalLive: (s) => `V_T = ${s.mos?.Vt_threshold.toFixed(2) ?? '—'} V`,
          },
          {
            id: 'vt-psib',
            label: '展开 ψ_B',
            latex: '\\psi_B = \\frac{k_B T}{q}\\ln\\!\\left(\\frac{N_A}{n_i}\\right),\\quad C_{ox} = \\frac{\\varepsilon_{ox}}{t_{ox}}',
            note: '氧化层 t_ox 越薄，电容 C_ox 越大，开启阈值越低、栅极控制力越强。',
            evalLive: (s) => `C_ox = ${s.mos?.Cox_nFcm2.toFixed(1) ?? '—'} nF/cm²`,
          },
        ],
      },
      {
        id: 'cv',
        title: '高低频 C-V 分叉',
        role: 'donor',
        xFrac: 0.60,
        yFrac: 0.22,
        forms: [
          {
            id: 'cv-ser',
            label: '① 串联总电容',
            latex: '\\frac{1}{C} = \\frac{1}{C_{ox}} + \\frac{1}{C_s(\\psi_s)}',
            note: '氧化层与硅表面空间电荷层串联：总电容永远小于其中较小的那个。',
            evalLive: (s) => `LF=${((s.mos?.Clf_norm ?? 0) * 100).toFixed(0)}% · HF=${((s.mos?.Chf_norm ?? 0) * 100).toFixed(0)}%`,
          },
          {
            id: 'cv-lf',
            label: '② 低频强反型/积累',
            latex: 'C_{\\text{LF}} \\to C_{ox} = \\frac{\\varepsilon_{ox}}{t_{ox}}',
            note: '信号足够慢时，反型层少子跟得上充放电，硅电容 C_s 极大，总电容回升至 C_ox。',
          },
          {
            id: 'cv-hf',
            label: '③ 高频强反型谷底',
            latex: 'C_{\\text{HF},\\min} = \\frac{C_{ox}\\varepsilon_s}{\\varepsilon_s + (\\varepsilon_{ox}/t_{ox})W_{\\max}},\\; W_{\\max}=\\sqrt{\\frac{4\\varepsilon_s\\psi_B}{qN_A}}',
            note: '高频交流信号太快，反型层少子来不及产生复合，只能靠耗尽层边缘微摆而停在谷底。',
          },
        ],
      },
      {
        id: 'vg-div',
        title: '栅压三段分压方程',
        role: 'field',
        xFrac: 0.78,
        yFrac: 0.44,
        forms: [
          {
            id: 'vg-std',
            label: '电压分配',
            latex: 'V_G = V_{FB} + \\psi_s + V_{ox}',
            note: '栅极电压分两头吃掉：一部分弯折硅表面能带(ψ_s)，另一部分落在玻璃氧化层上(V_ox)。',
            evalLive: (s) => `ψ_s=${s.mos?.psiS.toFixed(2) ?? '—'}V · V_ox=${s.mos?.Vox.toFixed(2) ?? '—'}V`,
          },
          {
            id: 'vg-qs',
            label: '电荷表达',
            latex: 'V_G = V_{FB} + \\psi_s - \\frac{Q_s(\\psi_s)}{C_{ox}}',
            note: '代入高斯定律 V_ox = -Q_s/C_ox，直接把外加栅压和硅表面总电荷密度锁在一起。',
          },
        ],
      },
    ],
    edges: [
      { from: 'vt', to: 'cv', label: '强反型转折点' },
      { from: 'vg-div', to: 'vt', label: '令 ψ_s=2ψ_B', morphTargetFormId: 'vt-std' },
    ],
    curiosities: [
      {
        id: 'mos-q1',
        question: '为什么强反型偏偏要求表面弯曲达到 2ψ_B？',
        insight: '体内 P 型硅里 E_F 在 E_i 下方 ψ_B；表面向下弯 2ψ_B 后，E_F 反过来跑到 E_i 上方同样距离 ψ_B，自由电子浓度恰好追平体内原本的空穴浓度 N_A！',
        focusNodeId: 'vt',
        targetFormId: 'vt-psib',
      },
      {
        id: 'mos-q2',
        question: '表面吸出了自由电子层，怎么把它变成晶体管开关？',
        insight: '只需在左右肩部各掺入一块 N⁺ 源极和漏极，这座反型电子桥立刻成为现代芯片的 MOSFET！',
        focusNodeId: 'vt',
        wormhole: { targetStage: 'mosfet', label: '演化到「⑫ MOSFET」看梯形沟道电流' },
      },
    ],
  },

  mosfet: {
    stage: 'mosfet',
    nodes: [
      {
        id: 'id-mos',
        title: '漏极电流 I_D（四种变形）',
        role: 'electron',
        xFrac: 0.28,
        yFrac: 0.24,
        forms: [
          {
            id: 'mos-drift',
            label: '① 局部漂移',
            latex: 'I_D = W\\,|Q_n(x)|\\,\\mu_n\\,\\mathcal{E}_x',
            note: '任意截面电流 = 沟道宽 W × 当地反型电子面电荷密度 × 横向漂移速度。',
            evalLive: (s) => `I_D = ${s.mosfet?.Id_mA.toFixed(2) ?? '—'} mA`,
          },
          {
            id: 'mos-lin',
            label: '② 梯形积分(线性)',
            latex: 'I_D = \\frac{W\\mu_n C_{ox}}{L}\\left[(V_{GS}-V_T)V_{DS} - \\frac{1}{2}V_{DS}^2\\right]',
            note: '沿沟道积分梯形面积 = 矩形 (V_GS-V_T)V_DS 减去右侧漏端削尖的三角形 ½V_DS²。',
          },
          {
            id: 'mos-sat',
            label: '③ 夹断饱和平方律',
            latex: 'I_{D,\\text{sat}} = \\frac{W\\mu_n C_{ox}}{2L}(V_{GS} - V_T)^2',
            note: '代入 V_DS = V_GS - V_T 漏端恰好夹断为尖，电流锁在优雅的平方律平台！',
          },
          {
            id: 'mos-sub',
            label: '④ 亚阈值指数漏电',
            latex: 'I_{D,\\text{sub}} \\propto \\exp\\!\\left(\\frac{q(V_{GS}-V_T)}{n\\,k_B T}\\right)',
            note: 'V_GS < V_T 时并非严格为零，少量热扩散电子仍越过势垒形成漏电，限制现代芯片功耗！',
          },
        ],
      },
      {
        id: 'qn',
        title: '反型电子桥面电荷',
        role: 'donor',
        xFrac: 0.68,
        yFrac: 0.25,
        forms: [
          {
            id: 'qn-std',
            label: '渐进沟道近似',
            latex: '|Q_n(x)| = C_{ox}\\,[V_{GS} - V_T - V(x)]',
            note: '越靠近漏极电位 V(x) 越高，栅-沟道有效压差越小，所以电子桥从左到右呈梯形收窄。',
            evalLive: (s) => `V_T = ${s.mosfet?.Vt.toFixed(2) ?? '—'} V`,
          },
        ],
      },
    ],
    edges: [
      { from: 'qn', to: 'id-mos', label: '沿沟道积分', morphTargetFormId: 'mos-lin' },
    ],
    curiosities: [
      {
        id: 'mfet-q1',
        question: '为什么 MOSFET 线性区里有个减号「- ½ V_DS²」？',
        insight: '因为漏端电位 V_DS 抵消了一部分栅极吸引力，把反型电子桥右端削成一个三角形（面积正好 ½V_DS²）。',
        focusNodeId: 'id-mos',
        targetFormId: 'mos-lin',
      },
      {
        id: 'mfet-q2',
        question: '既然 V_GS < V_T 算关断，为什么手机待机还是会耗电？',
        insight: '切换第④种「亚阈值指数漏电」：只要温度不为零，电子就遵循玻尔兹曼分布靠扩散漏过门槛。',
        focusNodeId: 'id-mos',
        targetFormId: 'mos-sub',
        wormhole: { targetStage: 'lattice', label: '回到「① 纯硅晶格」形成衔尾蛇闭环' },
      },
    ],
  },
  solar: {
    stage: 'solar',
    nodes: [
      {
        id: 'pv-jv',
        title: '太阳电池光伏方程',
        role: 'electron',
        xFrac: 0.5,
        yFrac: 0.45,
        forms: [
          {
            id: 'pv-std',
            label: '标准光伏方程',
            latex: 'J = J_s(e^{qV/k_BT}-1) - J_L',
            note: '内建电场反向收集光生电子空穴对，将暗态 PN 结曲线下移 J_L。',
            evalLive: (s) => `V_oc = ${s.solar?.Voc_V.toFixed(3) ?? '—'} V`,
          },
        ],
      },
    ],
    edges: [],
    curiosities: [],
  },
};

// Keep helper exported so callers can quickly compute numeric consistency if needed
export { Q_E };
