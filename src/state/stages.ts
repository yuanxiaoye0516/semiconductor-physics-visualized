import type { AppParams, StageId } from './types';

export interface MutationAction {
  targetStage: StageId;
  actionLabel: string;
  physicsWhy: string;
}

export interface EmergenceMilestone {
  t: number;
  shortLabel: string;
  narrative: string;
}

export interface WaferMorphTarget {
  leftKind: 'intrinsic' | 'p' | 'n' | 'n+' | 'metal';
  midKind: 'intrinsic' | 'p' | 'n' | 'none';
  rightKind: 'intrinsic' | 'p' | 'n' | 'n+';
  midStartU: number;
  midEndU: number;
  hasTopOxide: boolean;
  oxideHeight: number;
  topGateKind: 'none' | 'p+-gate' | 'schottky-gate' | 'mos-gate';
  hasSourceDrain: boolean;
}

export interface StageConfig {
  id: StageId;
  num: string;
  shortTitle: string;
  group: 'foundations' | 'devices';
  evolutionBridge: string;
  tryGoal: string;
  whyNote: string;
  defaultContactProgress: number;
  defaultZoom: number;
  defaultProbeU: number;
  nextMutations: MutationAction[];
  milestones: EmergenceMilestone[];
  defaults: Partial<AppParams>;
  morph: WaferMorphTarget;
}

export const STAGES: StageConfig[] = [
  {
    id: 'lattice',
    num: '①',
    shortTitle: '纯硅晶格·共价键与能带起源',
    group: 'foundations',
    evolutionBridge: '硅原子靠近时，原来相同的电子能级会分裂。许多能级密集排列，就形成了能带。',
    tryGoal: '逐格看一次价带电子补位与空穴移动；或拖动原子间距看能级分裂与合并。',
    whyNote: '空穴描述近满价带中的缺电子状态；原子间距变化为能带形成概念示意，能量轴不代表空间高度。出处：《半导体物理学》第8版 §1.2–1.3、§3.1–3.3。',
    defaultContactProgress: 1,
    defaultZoom: 1.72,
    defaultProbeU: 0,
    nextMutations: [
      { targetStage: 'doping', actionLabel: '+ 掺入磷或硼原子（浅杂质能级）', physicsWhy: '用浅能级杂质把室温载流子浓度精准调高十几个数量级' },
    ],
    milestones: [
      { t: 0.12, shortLabel: '0K满键与递补', narrative: '为什么纯硅低温几乎不导电？满价带里所有电子速度成对抵消（$\\sum v(k)=0$）；局部共价键断裂留空位后，邻近电子递补等价于 $+q$ 空穴运动' },
      { t: 0.38, shortLabel: '间距裂出能带', narrative: '概念示意：拖动「原子间距 $r/r_0$」拉近孤立硅原子，轨道交叠裂出价带 $E_v$、禁带 $E_g$ 与导带 $E_c$（硅为间接带隙，光跃迁需声子满足动量守恒）' },
      { t: 0.66, shortLabel: '座位×概率', narrative: '先画态密度 $g_c(E)$ 与费米占据 $f(E)$ 的乘积 $g_c(E)f(E)$，再按玻尔兹曼尾部积分折算出导带底等效态密度 $N_c$ 与价带顶 $N_v$（区别于 $n_0, p_0$ 本身）' },
      { t: 0.94, shortLabel: '本征规律', narrative: '纯硅里电子空穴成对激发（$n_0 = p_0 = n_i$），把 $n_0 p_0 = N_c N_v e^{-E_g/k_BT}$ 开根号才出现分母上的 2：$n_i = \\sqrt{N_c N_v}\\,e^{-E_g/(2k_BT)}$' },
    ],
    defaults: { T: 300, atomSpacing: 1.0, Nd: 0, Na: 0, dopingType: 'intrinsic' },
    morph: {
      leftKind: 'intrinsic',
      midKind: 'intrinsic',
      rightKind: 'intrinsic',
      midStartU: -0.35,
      midEndU: 0.35,
      hasTopOxide: false,
      oxideHeight: 0,
      topGateKind: 'none',
      hasSourceDrain: false,
    },
  },
  {
    id: 'doping',
    num: '②',
    shortTitle: '杂质浅能级·补偿与三大温区',
    group: 'foundations',
    evolutionBridge: '同样是掺杂，为什么磷让自由电子增多，硼却让空穴增多？',
    tryGoal: '固定温度，添加受主硼补偿施主磷，观察多数载流子变化。',
    whyNote: '先联立求解电中性与占据统计；只有充分电离且远离本征激发区时，多数载流子才约等于净掺杂浓度。出处：《半导体物理学》第8版 §3.4–3.5。',
    defaultContactProgress: 1,
    defaultZoom: 0.55,
    defaultProbeU: 0,
    nextMutations: [
      { targetStage: 'drift', actionLabel: '➔ 加外电场看漂移与散射', physicsWhy: '理解电子怎么在晶格中加速-碰壁并决定电阻率与迁移率 μ_n' },
      { targetStage: 'pn', actionLabel: '⇄ 拿来 P 块和 N 块贴合', physicsWhy: '当两种掺杂硅相遇，会发生什么？' },
    ],
    milestones: [
      { t: 0.15, shortLabel: '浅能级电离', narrative: '磷施主 $E_D = E_c - 0.044\\text{ eV}$、硼受主 $E_A = E_v + 0.045\\text{ eV}$：施主释放电子留固定 $\\mathrm{P}^+$，受主俘获价带电子留固定 $\\mathrm{B}^-$ 与空穴' },
      { t: 0.42, shortLabel: '电中性与补偿', narrative: '热平衡电中性条件 $p_0 + N_D^+ = n_0 + N_A^-$：磷与硼共存时净浓度平滑穿过 P 型、完全补偿与 N 型' },
      { t: 0.70, shortLabel: '质量作用定律', narrative: '非简并热平衡下恒有 $n_0 p_0 = n_i^2(T)$（与 $E_F$ 无关）；费米能级 $E_F$ 分别决定 $n_0$ 与 $p_0$ 的大小' },
      { t: 0.94, shortLabel: '三大温区', narrative: '温区随电离率与 $n_i/|N_D-N_A|$ 连续演变：弱电离冻结区 ➔ 杂质电离饱和区（N型 $n_0\\approx N_D-N_A$，P型 $p_0\\approx N_A-N_D$）➔ 本征主导区' },
    ],
    defaults: { T: 300, Nd: 1e16, Na: 1e16, dopingType: 'n' },
    morph: {
      leftKind: 'n',
      midKind: 'n',
      rightKind: 'n',
      midStartU: -0.35,
      midEndU: 0.35,
      hasTopOxide: false,
      oxideHeight: 0,
      topGateKind: 'none',
      hasSourceDrain: false,
    },
  },
  {
    id: 'drift',
    num: '③',
    shortTitle: '漂移导电·两大散射与速度饱和',
    group: 'foundations',
    evolutionBridge: '接通电场后，电子仍在四处运动。观察一群电子的平均位置，它向哪边移动？',
    tryGoal: '固定电场升高温度，比较散射率与平均漂移速率的变化。',
    whyNote: '晶格振动与电离杂质散射率近似相加（马蒂森定则）；强场速度饱和采用经验模型，图中箭头表示群体平均值。出处：《半导体物理学》第8版 §4.1–4.3、§4.6。',
    defaultContactProgress: 1,
    defaultZoom: 0.55,
    defaultProbeU: 0,
    nextMutations: [
      { targetStage: 'transport', actionLabel: '➔ 撤掉外场改看扩散', physicsWhy: '没有电场时，纯粹靠随机热碰撞怎么推出扩散系数 D_n = (k_BT/q)μ_n？' },
      { targetStage: 'pn', actionLabel: '⇄ 拿来 P 块与 N 块贴合', physicsWhy: '看看漂移与扩散在同一块硅里如何达到平衡' },
    ],
    milestones: [
      { t: 0.14, shortLabel: '加速与碰壁', narrative: '加上外电场后电子像弹珠落球：被电场加速一小段 ➔ 撞散丢掉定向速度 ➔ 再加速，平均漂移速度 $v_d = -\\mu_n\\mathcal{E}$' },
      { t: 0.40, shortLabel: '两大散射机制', narrative: '升温时声子散射飙升（$\\mu_L \\propto T^{-2.25}$）；重掺杂时电离杂质库仑散射抬头（$\\mu_I \\propto T^{1.5}/N_I$）' },
      { t: 0.68, shortLabel: '速度饱和', narrative: '外场超过 $10\\text{ kV/cm}$ 时电子狂发声子丢能量，速度封顶在 $v_{\\mathrm{sat}} \\approx 10^7\\text{ cm/s}$，不再线性增长' },
      { t: 0.94, shortLabel: '微观欧姆律', narrative: '弱场下把自由度 $\\mu_n = q\\tau_m/m_n^*$ 乘上人数与电场，即得 $J_{\\text{漂移}} = q(n\\mu_n + p\\mu_p)\\mathcal{E} = \\sigma\\mathcal{E}$' },
    ],
    defaults: { T: 300, Nd: 1e16, Eext: 1200 },
    morph: {
      leftKind: 'n',
      midKind: 'n',
      rightKind: 'n',
      midStartU: -0.35,
      midEndU: 0.35,
      hasTopOxide: false,
      oxideHeight: 0,
      topGateKind: 'none',
      hasSourceDrain: false,
    },
  },
  {
    id: 'transport',
    num: '④',
    shortTitle: '随机碰撞如何变成扩散',
    group: 'foundations',
    evolutionBridge: '电子向两边都能走。为什么经过同一个截面，两个方向的数量会有差别？',
    tryGoal: '把电场调到电子不再净流过截面，再继续增大电场看总电流变号。',
    whyNote: '等温非简并热平衡下 n∝exp(qψ/k_BT)，dn/dx = −qnE/(k_BT)，代入 J_n = 0 得爱因斯坦关系 D_n/μ_n = k_BT/q；单个截面瞬时净计数为零不保证全局平衡。出处：《半导体物理学》第8版 §5.6–5.7。',
    defaultContactProgress: 1,
    defaultZoom: 0.55,
    defaultProbeU: -0.18,
    nextMutations: [
      { targetStage: 'recombination', actionLabel: '☀ 改用光照激发额外电子', physicsWhy: '如果电子一边向前扩散、一边在途中遇上空穴消逝，能跑多远？' },
      { targetStage: 'pn', actionLabel: '⇄ 把 P 块和 N 块推到一起成 PN 结', physicsWhy: '看看扩散与内建电场怎么在同一块硅里打平手' },
    ],
    milestones: [
      { t: 0.14, shortLabel: '看随机碰撞', narrative: '先撤掉外场（$\\mathcal{E}=0$）：左多右少的电子只是各自做随机热游走，但真实统计穿过探针截面的数目，左边天然多于右边' },
      { t: 0.38, shortLabel: '分区数人数', narrative: '对真实游走电子按 12 个等宽空间区间实时分箱计数，直接升起高矮不一的直方柱（随时间显现真实涨落）' },
      { t: 0.62, shortLabel: '画曲线看坡度', narrative: '把分箱柱平滑逼近浓度曲线 $n(x)$；探针处局部斜率就是浓度梯度 $\\mathrm{d}n/\\mathrm{d}x$' },
      { t: 0.92, shortLabel: '长出扩散公式', narrative: '一维随机游走导出菲克定律 $S_n=-D_n\\frac{\\mathrm{d}n}{\\mathrm{d}x}$，再乘电子负电 $(-q)$ 得 $J_{n,\\text{扩散}}=+qD_n\\frac{\\mathrm{d}n}{\\mathrm{d}x}$（正号系数不代表实际电流总向右）' },
    ],
    defaults: { T: 300, Nd: 1e16, Eext: 0, gradStrength: 0.8, equilibriumBalance: false, transportMode: 'pure-diffusion' },
    morph: {
      leftKind: 'n',
      midKind: 'n',
      rightKind: 'n',
      midStartU: -0.35,
      midEndU: 0.35,
      hasTopOxide: false,
      oxideHeight: 0,
      topGateKind: 'none',
      hasSourceDrain: false,
    },
  },
  {
    id: 'recombination',
    num: '⑤',
    shortTitle: '产生·深能级复合与扩散长度',
    group: 'foundations',
    evolutionBridge: '光照让硅中多出电子和空穴。关灯后，这些多出来的载流子还能存在多久？',
    tryGoal: '固定扩散系数把少子寿命增至四倍，观察扩散长度是否加倍。',
    whyNote: '稳态空间指数解要求厚样品边界条件与恒定有效寿命；非平衡下按相容模型标注 E_Fn、E_Fp，随过剩量消退而合并。出处：《半导体物理学》第8版 §5.2、§5.4.2、§5.8。',
    defaultContactProgress: 1,
    defaultZoom: 0.55,
    defaultProbeU: -0.3,
    nextMutations: [
      { targetStage: 'pn', actionLabel: '⇄ 改用电注入：成 PN 结', physicsWhy: '从光注入自然过渡到用电压向结区注入载流子' },
      { targetStage: 'solar', actionLabel: '☀ 加 PN 结收光电流 ➔ 太阳电池', physicsWhy: '让内建电场把光生电子与空穴反向拉开，向外供电' },
    ],
    milestones: [
      { t: 0.14, shortLabel: '非平衡注入', narrative: '开启照明（背景转为明亮白光）：$n = n_0 + \\Delta n,\\; p = p_0 + \\Delta p$，局部电中性下 $\\Delta n = \\Delta p$' },
      { t: 0.38, shortLabel: '弛豫与复合', narrative: '恒定有效寿命小注入下 $\\frac{\\mathrm{d}\\Delta p}{\\mathrm{d}t} = g - \\frac{\\Delta p}{\\tau_p}$；关灯后按 $e^{-t/\\tau_p}$ 指数衰减' },
      { t: 0.64, shortLabel: '准费米分裂', narrative: '非平衡下拆出 $E_{Fn}$ 与 $E_{Fp}$，满足 $np = n_i^2 e^{(E_{Fn}-E_{Fp})/k_BT}$；直接/SRH/俄歇共同决定复合' },
      { t: 0.94, shortLabel: '连续性与 $L_n$', narrative: '稳态无漂移且内部无额外产生时，连续性方程退化为 $D_n\\frac{\\mathrm{d}^2\\Delta n}{\\mathrm{d}x^2}=\\frac{\\Delta n}{\\tau_n}$，厚样品得 $L_n = \\sqrt{D_n\\tau_n}$' },
    ],
    defaults: { T: 300, Nd: 1e16, lightFlux: 0.78, tauN_us: 1.0, recombMode: 'transient', recombMaterial: 'n', recombModel: 'constant-tau', recombTime_us: 1.2 },
    morph: {
      leftKind: 'n',
      midKind: 'n',
      rightKind: 'n',
      midStartU: -0.35,
      midEndU: 0.35,
      hasTopOxide: false,
      oxideHeight: 0,
      topGateKind: 'none',
      hasSourceDrain: false,
    },
  },
  {
    id: 'pn',
    num: '⑥',
    shortTitle: 'PN 结（推拢贴合与泊松积分）',
    group: 'devices',
    evolutionBridge: '电子和空穴向另一侧扩散后，结附近留下了哪些固定电荷？',
    tryGoal: '固定一侧掺杂改变另一侧掺杂，观察耗尽区在轻掺杂侧更宽。',
    whyNote: '突变同质结耗尽近似满足 N_A x_p = N_D x_n；非简并完全电离时 V_bi = (k_BT/q)ln(N_A N_D/n_i²)；有外加偏压时取消单一全局 E_F。出处：《半导体物理学》第8版 §6.1–6.3；《半导体器件物理》第2版 §2.1–2.3。',
    defaultContactProgress: 0.0,
    defaultZoom: 0.5,
    defaultProbeU: 0.0,
    nextMutations: [
      { targetStage: 'bjt', actionLabel: '+ 右侧贴 N 区压薄 P 区 ➔ BJT', physicsWhy: '如果把中间 P 区压得比扩散长度 L_n 还薄，电子就能直接冲过去被放大' },
      { targetStage: 'solar', actionLabel: '☀ 照光发电 ➔ 太阳电池', physicsWhy: '内建电场把光生电子与空穴拆向两侧电极，把暗电流曲线整体下移 J_L' },
      { targetStage: 'ms', actionLabel: '⇄ 左半换金属 ➔ 金半接触', physicsWhy: '同样的费米能级对齐规律，遇到金属会变成单向门槛还是畅通电极？' },
      { targetStage: 'mos', actionLabel: '▤ 垫绝缘玻璃 $\\mathrm{SiO_2}$ ➔ MOS', physicsWhy: '挡住所有电流，只让电场隔空把硅表面吸出电子层' },
    ],
    milestones: [
      { t: 0.14, shortLabel: '① 露离子 ρ', narrative: '先推拢闭合气隙：多子越界中和后，界面留下动不了的正负固定离子，形成空间电荷密度 $\\rho(x)$' },
      { t: 0.40, shortLabel: '② 积出电场 ℰ', narrative: '顶层沿 $\\rho(x)$ 累加面积，长出三角形内建电场 $\\mathcal{E}(x)$，把其余多子拉住' },
      { t: 0.64, shortLabel: '③ 积出电势 ψ', narrative: '中层沿电场再做逆向积分，画出平滑上升的静电势曲线 $\\psi(x)$' },
      { t: 0.88, shortLabel: '④ 翻成能带山坡', narrative: '电子带负电，把 $\\psi(x)$ 乘 $(-q)$ 上下翻转，正是底层导带 $E_c$ 与价带 $E_v$ 弯曲的势垒！' },
    ],
    defaults: { T: 300, Na: 5e15, Nd: 2e16, Vbias: 0, Wp_um: 45, Wn_um: 45, pnIncludeRG: false },
    morph: {
      leftKind: 'p',
      midKind: 'none',
      rightKind: 'n',
      midStartU: 0,
      midEndU: 0,
      hasTopOxide: false,
      oxideHeight: 0,
      topGateKind: 'none',
      hasSourceDrain: false,
    },
  },
  {
    id: 'bjt',
    num: '⑦',
    shortTitle: 'BJT 三极管（由 PN 结长成）',
    group: 'devices',
    evolutionBridge: '从发射区进入基区的电子，有多少能到达集电区？',
    tryGoal: '固定偏压比较厚基区与薄基区两种宽度下的集电极收集比例。',
    whyNote: '实际增益 β 同时取决于发射效率 γ 与基区输运系数 α_T；基极电流不只来源于基区复合，放大能量由外部直流电源提供。出处：《半导体器件物理》第2版 §3.2–3.4。',
    defaultContactProgress: 1,
    defaultZoom: 0.5,
    defaultProbeU: 0.0,
    nextMutations: [
      { targetStage: 'pn', actionLabel: '↩ 拿走集电区回 PN 结', physicsWhy: '对比单个 PN 结和背靠背双结的本质区别' },
      { targetStage: 'mosfet', actionLabel: '⇄ 改顶部绝缘电场 ➔ MOSFET', physicsWhy: '不靠中间层，改从表面隔空拉出导电电子层' },
    ],
    milestones: [
      { t: 0.16, shortLabel: '先 N⁺|P 再接 N', narrative: '先形成不对称 $\\mathrm{N}^+|\\mathrm{P}$ 发射结，再在右侧接上反偏 N 集电区成 $\\mathrm{N}^+|\\mathrm{P}|\\mathrm{N}$；集电结像深谷一样接收穿过基区的电子' },
      { t: 0.42, shortLabel: '有效基区坡度', narrative: '扣除两侧耗尽层后的有效中性基区宽度为 $W_{B,\\text{eff}}$；当 $W_{B,\\text{eff}} \\ll L_n$ 时少子分布接近直线坡，电子输运效率 $\\alpha_T = \\operatorname{sech}(W_{B,\\text{eff}}/L_n) \\approx 1$' },
      { t: 0.70, shortLabel: '连续衰减而非归零', narrative: '拖宽 $W_B$ 试试：基区输运是连续下降的，即使 $W_{B,\\text{eff}} = L_n$ 仍有 $\\operatorname{sech}(1) \\approx 64.8\\%$ 的电子抵达集电区' },
      { t: 0.94, shortLabel: '增益与能量来源', narrative: '基极小电流 $I_B$ 控制大电流 $I_C$（$I_E=I_C+I_B,\\;\\beta=\\alpha/(1-\\alpha)$）；记住放大所需能量来自外部直流电源 $V_{CE}$，而非晶体管凭空产生' },
    ],
    defaults: { T: 300, Na: 1e17, Nd: 2e16, Vbe: 0.68, Vce: 2.5, Wb_um: 0.9 },
    morph: {
      leftKind: 'n+',
      midKind: 'p',
      rightKind: 'n',
      midStartU: -0.22,
      midEndU: 0.22,
      hasTopOxide: false,
      oxideHeight: 0,
      topGateKind: 'none',
      hasSourceDrain: false,
    },
  },
  {
    id: 'ms',
    num: '⑧',
    shortTitle: '金属-半导体接触',
    group: 'devices',
    evolutionBridge: '金属接触硅后，电子从硅内部到达界面，需要跨过多高的能量差？',
    tryGoal: '偏压归零后改变金属功函数，对比理想无钉扎与开启钉扎后的势垒变化。',
    whyNote: '严格区分界面势垒 qφ_Bn、体内导带到费米能级 qV_n 与硅内部的能带弯曲 qV_bi（偏压下为 q(V_bi−V)）；满足 φ_Bn = V_bi + V_n 与 qφ_Bn + qφ_Bp = E_g。出处：《半导体物理学》第8版 第7章；《半导体器件物理》第2版 第4章。',
    defaultContactProgress: 0.15,
    defaultZoom: 0.5,
    defaultProbeU: 0.12,
    nextMutations: [
      { targetStage: 'jfet', actionLabel: '➔ 做欧姆电极 + 顶栅 ➔ JFET', physicsWhy: '用畅通无阻的欧姆电极接通电流，再用顶部的耗尽层来捏细通道' },
      { targetStage: 'mos', actionLabel: '▤ 金属与硅间垫 $\\mathrm{SiO_2}$ ➔ MOS', physicsWhy: '把金属稍稍推远，中间用绝缘体隔开，纯用电场控制' },
    ],
    milestones: [
      { t: 0.16, shortLabel: '对齐前高低不同', narrative: '推拢前，金属功函数 $\\phi_m$ 决定了金属和右边 N 硅各自的费米能级有多大落差' },
      { t: 0.44, shortLabel: '长出单边势垒', narrative: '贴合对齐 $E_F$ 后，仅硅一侧退让出耗尽层，形成肖特基门槛 $\\phi_{Bn}$' },
      { t: 0.72, shortLabel: '隧穿与欧姆判据', narrative: '高掺杂使势垒变薄、隧穿特征能 $E_{00}/(k_BT)$ 升高；需结合势垒高度 $\\phi_{Bn}$ 与 $E_{00}/(k_BT)$ 共同判别是否进入场发射欧姆区（而非单看 $N_D$ 阈值）' },
      { t: 0.94, shortLabel: '势垒互补与钉扎', narrative: '统一电势/能量单位下满足 $q\\phi_{Bn}+q\\phi_{Bp}=E_g$；调整钉扎系数 $S$ 可观察界面态如何让势垒不再敏感于 $\\phi_m$' },
    ],
    defaults: { T: 300, phiM: 4.85, pinningS: 1.0, Nd: 1e16, Vbias: 0 },
    morph: {
      leftKind: 'metal',
      midKind: 'none',
      rightKind: 'n',
      midStartU: 0,
      midEndU: 0,
      hasTopOxide: false,
      oxideHeight: 0,
      topGateKind: 'none',
      hasSourceDrain: false,
    },
  },
  {
    id: 'jfet',
    num: '⑨',
    shortTitle: 'JFET 结型场效应管',
    group: 'devices',
    evolutionBridge: '增大栅结反向偏压，耗尽区会占去多少导电空间？',
    tryGoal: '分别拖动栅压和漏压，区分漏端刚夹断与全沟道接近截止两种电流变化。',
    whyNote: '对称双栅结构有效半厚度为 a（总厚度 2a），电流系数为 2；内夹断电势 V_P0、外加截止栅压 V_GS,off 与漏端饱和电压 V_DS,sat 严格区分。出处：《半导体器件物理》第2版 §5.1–5.6。',
    defaultContactProgress: 1,
    defaultZoom: 0.5,
    defaultProbeU: 0.35,
    nextMutations: [
      { targetStage: 'mesfet', actionLabel: '⇄ 顶栅换成金属 ➔ MESFET', physicsWhy: '用肖特基接触取代 PN 结做闸门，开关速度更快' },
      { targetStage: 'mos', actionLabel: '▤ 栅下垫 $\\mathrm{SiO_2}$ ➔ MOS', physicsWhy: '彻底绝缘栅极，再也不怕正偏漏电' },
    ],
    milestones: [
      { t: 0.16, shortLabel: '耗尽层挤压通道', narrative: '给顶部的 $\\mathrm{P}^+$ 栅加负电压，耗尽层向下扩张，下方电子通道随之变窄' },
      { t: 0.44, shortLabel: '漏极一端先夹断', narrative: '拖高漏压 $V_{DS}$：右侧反偏最严重，耗尽层斜压成楔形并在右端率先碰底夹断' },
      { t: 0.72, shortLabel: '夹断≠截止', narrative: '漏端夹断（$V_{DS} \\ge V_{DS,\\text{sat}}$）时高场区仍把电子高速扫进漏极，电流维持饱和；只有 $V_{GS} \\le V_{GS(\\text{off})}$ 整个沟道关闭才叫截止' },
      { t: 0.94, shortLabel: '双栅系数与三电压', narrative: '对称双栅 JFET（全厚 $2a$，电导系数 $2$）内夹断电势 $V_{P0}=qN_Da^2/(2\\varepsilon_s)$，截止栅压 $V_{GS(\\text{off})}=V_D-V_{P0}$，饱和漏压 $V_{DS,\\text{sat}}=V_{GS}-V_{GS(\\text{off})}$' },
    ],
    defaults: { T: 300, Nd: 2e16, fetA_um: 0.5, Vgs: -0.8, Vds: 2.2 },
    morph: {
      leftKind: 'n',
      midKind: 'n',
      rightKind: 'n',
      midStartU: -0.5,
      midEndU: 0.5,
      hasTopOxide: false,
      oxideHeight: 0,
      topGateKind: 'p+-gate',
      hasSourceDrain: false,
    },
  },
  {
    id: 'mesfet',
    num: '⑩',
    shortTitle: 'MESFET 金属栅场效应管',
    group: 'devices',
    evolutionBridge: '把 PN 结栅换成金属栅，控制沟道的势垒从哪里来？',
    tryGoal: '固定掺杂改变沟道有效厚度 a，观察内夹断电势 V_P0 的平方关系。',
    whyNote: '单顶栅结构采用肖特基栅势垒；公式中统一用 V_bi 表示零偏内建电势以免与漏压 V_DS 混淆，栅正偏时注意栅极漏电流。出处：《半导体器件物理》第2版 §5.7–5.9。',
    defaultContactProgress: 1,
    defaultZoom: 0.5,
    defaultProbeU: 0.35,
    nextMutations: [
      { targetStage: 'jfet', actionLabel: '⇄ 换回 $\\mathrm{P}^+$ 结 ➔ JFET', physicsWhy: '左右对比 PN 结闸门和金属闸门的势垒区别' },
      { targetStage: 'mos', actionLabel: '▤ 金属下垫 $\\mathrm{SiO_2}$ ➔ MOS', physicsWhy: '加进绝缘玻璃层，进入现代数字芯片的结构' },
    ],
    milestones: [
      { t: 0.18, shortLabel: '金属压出耗尽层', narrative: '金属闸门和 N 沟道一接触就产生单边耗尽层，电子多子主导，没有慢腾腾的少子堆叠' },
      { t: 0.48, shortLabel: '同一套楔形夹断', narrative: '调节金属功函数 $\\phi_m$ 或漏压 $V_{DS}$，耗尽楔形规律与 JFET 如出一辙' },
      { t: 0.78, shortLabel: '达到饱和平台', narrative: '夹断点电位被锁住后，流向漏极的电流趋于平稳' },
      { t: 0.94, shortLabel: '单栅减半与常开/常关', narrative: '单顶栅 MESFET（无下栅，电流系数为 JFET 一半）：调节 $\\phi_m$、$N_D$ 或沟道厚度 $a$ 可直接切换常开耗尽型（$V_{P0}>V_D$）与常关增强型（$V_{P0}<V_D$）' },
    ],
    defaults: { T: 300, Nd: 2e16, fetA_um: 0.5, phiM: 4.95, Vgs: -0.6, Vds: 2.4 },
    morph: {
      leftKind: 'n',
      midKind: 'n',
      rightKind: 'n',
      midStartU: -0.5,
      midEndU: 0.5,
      hasTopOxide: false,
      oxideHeight: 0,
      topGateKind: 'schottky-gate',
      hasSourceDrain: false,
    },
  },
  {
    id: 'mos',
    num: '⑪',
    shortTitle: 'MOS 电容（电场感应反型层）',
    group: 'devices',
    evolutionBridge: '栅极和硅之间隔着绝缘层，为什么改变栅压仍能改变表面的载流子分布？',
    tryGoal: '锁定衬底掺杂拖动栅压，依次对比平带、表面本征与强反型三种状态。',
    whyNote: 'P 衬底取体费米势 φ_F ≡ ψ_B = (E_i,bulk − E_F)/q > 0；沿 V_G = V_FB + V_ox + ψ_s 分配电压，强反型后 ψ_s 仍可缓慢增长，不锁死在 2φ_F。出处：《半导体物理学》第8版 第8章；《半导体器件物理》第2版 §6.1–6.4。',
    defaultContactProgress: 1,
    defaultZoom: 0.52,
    defaultProbeU: -0.16,
    nextMutations: [
      { targetStage: 'mosfet', actionLabel: '+ 植入 $\\mathrm{N}^+$ 源漏 ➔ MOSFET', physicsWhy: '表面已经吸出了自由电子层，只要左右各接一块 N+ 孤岛就能瞬间导通！' },
    ],
    milestones: [
      { t: 0.16, shortLabel: '绝缘层放电场', narrative: '透明石英 $\\mathrm{SiO_2}$ 就像一道绝缘墙：载流子过不去，电场箭头却可以笔直穿透到硅表面' },
      { t: 0.42, shortLabel: '空穴退让下弯', narrative: '给金属栅极加正压 $V_G$，P 硅表面空穴被推走，留下耗尽层，表面能带向下弯 $\\psi_s$' },
      { t: 0.70, shortLabel: '表面反客为主', narrative: '当表面电势升至 $\\psi_s = 2\\psi_B$ 时表面电子恰好等于体内空穴（$n_s = p_0$）；孤立 MOS 靠耗尽层热产生提供少子，故高频 C-V 无法跟随而保持在 $C_{\\min}$' },
      { t: 0.94, shortLabel: '开启电压 $V_T$', narrative: '理想 $\\mathrm{SiO_2}$ 不传导直流电；让表面达到强反型起点的栅压定义为阈值电压 $V_T$（注意区分热电压 $V_{\\mathrm{th}}$）' },
    ],
    defaults: { T: 300, Na: 1e16, tox_nm: 12, phiM: 4.65, Qox_1e10: 5, Vg: 2.2 },
    morph: {
      leftKind: 'p',
      midKind: 'p',
      rightKind: 'p',
      midStartU: -0.5,
      midEndU: 0.5,
      hasTopOxide: true,
      oxideHeight: 0.24,
      topGateKind: 'mos-gate',
      hasSourceDrain: false,
    },
  },
  {
    id: 'mosfet',
    num: '⑫',
    shortTitle: 'MOSFET（反型电子桥与梯形夹断）',
    group: 'devices',
    evolutionBridge: '栅压形成沟道后，为什么漏极附近的沟道更薄？',
    tryGoal: '改变栅压后再拖动漏压，找出漏电流曲线开始趋于平缓的夹断位置。',
    whyNote: '采用长沟道、渐变沟道、恒阈值近似与连续 softplus 模型；有漏压时沿沟道各点电位 V(x) 不同，不能把零漏压 MOS 电容判据套用于整条沟道。出处：《半导体器件物理》第2版 §6.5–6.10。',
    defaultContactProgress: 1,
    defaultZoom: 0.48,
    defaultProbeU: 0.15,
    nextMutations: [
      { targetStage: 'mos', actionLabel: '↩ 拿掉源漏回 MOS 电容', physicsWhy: '专门隔离观察竖直方向的电场是如何把 P 型表面翻成电子层的' },
      { targetStage: 'solar', actionLabel: '☀ 切换光生伏特 ➔ 太阳电池', physicsWhy: '用 PN 结内建电场和准费米分裂把光能变成电能' },
      { targetStage: 'lattice', actionLabel: '◎ 回到硅原子晶格（闭环）', physicsWhy: '从芯片最核心的晶体管表面，重新回到一切规律的源头——几颗手拉手的硅原子' },
    ],
    milestones: [
      { t: 0.16, shortLabel: '关闭阻断', narrative: '当 $V_{GS} < V_T$，左右两块 $\\mathrm{N}^+$ 中间隔着一堵 P 型势垒，电子无法流过' },
      { t: 0.42, shortLabel: '搭起电子桥', narrative: '只要 $V_{GS} > V_T$，$\\mathrm{SiO_2}$ 下方被吸出一整片琥珀色自由电子反型层，接通源漏！' },
      { t: 0.70, shortLabel: '梯形变窄', narrative: '拖高漏压 $V_{DS}$，右端电位高削弱栅压吸引，反型层呈梯形向右变尖直至夹断' },
      { t: 0.94, shortLabel: '按电位 V 做积分', narrative: '沟道电位 $V(x)$ 随 $x$ 非线性变化，但 $|Q_n(V)|$ 随 $V$ 严格线性！改对 $V$ 积分即得梯形面积：$I_D=\\frac{W\\mu_{\\mathrm{eff}}C_{\\mathrm{ox}}}{L}\\big[(V_{GS}-V_T)V_{DS}-\\frac{1}{2}V_{DS}^2\\big]$' },
    ],
    defaults: { T: 300, Na: 1e16, tox_nm: 12, phiM: 4.65, Qox_1e10: 5, Vgs: 2.8, Vds: 2.2 },
    morph: {
      leftKind: 'n+',
      midKind: 'p',
      rightKind: 'n+',
      midStartU: -0.62,
      midEndU: 0.62,
      hasTopOxide: true,
      oxideHeight: 0.24,
      topGateKind: 'mos-gate',
      hasSourceDrain: true,
    },
  },
  {
    id: 'solar',
    num: '⑬',
    shortTitle: '太阳电池（光生伏特与准费米分裂）',
    group: 'devices',
    evolutionBridge: '同一束光照在太阳电池上，开路时能测到电压，短路时又能测到电流。两种情况下，载流子去了哪里？',
    tryGoal: '固定负载改变光照强度，观察开路电压、短路电流与最大功率矩形的变化。',
    whyNote: '严格区分局部准费米能级分裂与选择性接触端电压 qV；输出功率 P_out/A = V·J_out（J_out = −J）。切换接法呈现稳态工作点，不模拟充放电瞬态。出处：《半导体器件物理》第2版 第8章。',
    defaultContactProgress: 1,
    defaultZoom: 0.5,
    defaultProbeU: 0.0,
    nextMutations: [
      { targetStage: 'pn', actionLabel: '↩ 关灯回到暗态 PN 结', physicsWhy: '对比暗态整流曲线与照光后整体下移 J_L 的发电曲线' },
      { targetStage: 'lattice', actionLabel: '◎ 回到硅原子晶格（闭环）', physicsWhy: '从光伏发电闭环回到光吸收的起点——禁带宽度 E_g' },
    ],
    milestones: [
      { t: 0.14, shortLabel: '光照生对', narrative: '光子能量 $h\\nu \\ge E_g$ 激发出额外电子-空穴对，破坏热平衡并拉开准费米能级 $E_{Fn} - E_{Fp}$' },
      { t: 0.40, shortLabel: '电场反向扫流', narrative: '内建电场把电子推向 N 区、空穴推向 P 区，形成反向光生电流 $-J_L$' },
      { t: 0.68, shortLabel: '第四象限发电', narrative: '负载电压 $V > 0$ 且总电流 $J < 0$：曲线整体下移 $J_L$，在 $(V_{mp}, J_{mp})$ 达到最大输出功率' },
      { t: 0.94, shortLabel: '开路电压 $V_{oc}$', narrative: '当净电流归零得 $V_{oc} \\approx \\frac{k_BT}{q}\\ln\\!\\left(\\frac{J_L}{J_s}+1\\right)$；升温使 $J_s$ 暴涨，反而压低 $V_{oc}$' },
    ],
    defaults: { T: 300, Na: 5e15, Nd: 2e16, Vbias: 0.42, lightFlux: 0.85 },
    morph: {
      leftKind: 'p',
      midKind: 'none',
      rightKind: 'n',
      midStartU: 0,
      midEndU: 0,
      hasTopOxide: false,
      oxideHeight: 0,
      topGateKind: 'none',
      hasSourceDrain: false,
    },
  },
];

export function getStageConfig(id: StageId): StageConfig {
  return STAGES.find((s) => s.id === id) ?? STAGES[0];
}
