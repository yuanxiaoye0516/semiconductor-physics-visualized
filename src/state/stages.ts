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
    evolutionBridge: '先看 $0\\text{ K}$ 满键绝缘与空穴递补，再拉近硅原子裂出价带与导带，用 $g(E)\\times f(E)$ 推出 $n_i$',
    defaultContactProgress: 1,
    defaultZoom: 1.72,
    defaultProbeU: 0,
    nextMutations: [
      { targetStage: 'doping', actionLabel: '+ 掺入磷或硼原子（$0.045\\text{ eV}$ 跳板）', physicsWhy: '用浅能级杂质把室温载流子浓度精准调高十几个数量级' },
    ],
    milestones: [
      { t: 0.12, shortLabel: '0K满键与递补', narrative: '接近 $0\\text{ K}$ 时价电子配死成共价键（绝缘体）；升温震断一根键后，邻近电子反向递补等价于 $+q$ 空穴移动' },
      { t: 0.38, shortLabel: '间距裂出能带', narrative: '拖动「原子间距 $r/r_0$」拉近孤立硅原子：轨道交叠裂出全满价带 $E_v$、禁带 $E_g$ 与全空导带 $E_c$（曲率定义 $m^*$）' },
      { t: 0.66, shortLabel: '座位×概率', narrative: '算人数靠「态密度 $g(E)$ × 占据概率 $f(E)$」：电子挤在导带底薄层，积分折算成有效态密度 $N_c, N_v$' },
      { t: 0.94, shortLabel: '本征规律', narrative: '纯硅里电子空穴成对出现（$n_0 = p_0$），乘积开根号才除出分母上的 2：$n_i = \\sqrt{N_c N_v}\\,e^{-E_g/(2k_B T)}$' },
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
    evolutionBridge: '磷在导带底下方 $0.044\\text{ eV}$ 垫矮跳板 $E_D$，硼在价带顶上方 $0.045\\text{ eV}$ 搭台阶 $E_A$；变温可看遍三大温区',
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
    evolutionBridge: '完美静止晶格零散射！真正制造电阻的是声子振动与电离杂质库仑散射，合起来决定了迁移率 $\\mu_n$',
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
    evolutionBridge: '先看左浓右稀的电子各自乱撞：向右穿过截面天然比向左多 ➔ 数柱子 ➔ 连成曲线 ➔ 斜率导出公式',
    defaultContactProgress: 1,
    defaultZoom: 0.55,
    defaultProbeU: -0.18,
    nextMutations: [
      { targetStage: 'recombination', actionLabel: '☀ 改用光照激发额外电子', physicsWhy: '如果电子一边向前扩散、一边在途中遇上空穴消逝，能跑多远？' },
      { targetStage: 'pn', actionLabel: '⇄ 把 P 块和 N 块推到一起成 PN 结', physicsWhy: '看看扩散与内建电场怎么在同一块硅里打平手' },
    ],
    milestones: [
      { t: 0.14, shortLabel: '看随机碰撞', narrative: '左多右少的电子只是各自瞎跑碰撞，但向右撞过探针截面的数目天然多于向左！' },
      { t: 0.38, shortLabel: '分区数人数', narrative: '把晶体切成 12 段数出每段电子个数，直接在硅块上方升起一排高矮不一的直方柱' },
      { t: 0.62, shortLabel: '画曲线看坡度', narrative: '把柱顶平滑连成浓度曲线 $n(x)$；探针处的切线坡度，就是浓度梯度 $\\mathrm{d}n/\\mathrm{d}x$' },
      { t: 0.92, shortLabel: '长出扩散公式', narrative: '向稀处净流入粒子流 $S_n$，再乘电子负电 $(-q)$ 反转方向，即扩散电流 $J_{n,\\text{扩散}} = (-q)S_n$' },
    ],
    defaults: { T: 300, Nd: 1e16, Eext: 120, gradStrength: 0.8, equilibriumBalance: false },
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
    evolutionBridge: '打开照明打断共价键生出额外载流子，它们边扩散边经深能级 $E_t$ 复合，平均衰减距离就是 $L_n$',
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
    defaults: { T: 300, Nd: 1e16, lightFlux: 0.78, tauN_us: 1.0 },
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
    evolutionBridge: '把 P 块和 N 块推到一起：拉平 $E_F$，自上而下对应空间电荷 $\\rho$、电场 $\\mathcal{E}$、电势 $\\psi$ 与能带山坡',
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
    defaults: { T: 300, Na: 5e15, Nd: 2e16, Vbias: 0, Wp_um: 45, Wn_um: 45 },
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
    evolutionBridge: '在 PN 结右侧贴一块反偏 N 集电区：将 P 基区压得比 $L_n$ 薄，电子来不及复合就被右侧吸走放大',
    defaultContactProgress: 1,
    defaultZoom: 0.5,
    defaultProbeU: 0.0,
    nextMutations: [
      { targetStage: 'pn', actionLabel: '↩ 拿走集电区回 PN 结', physicsWhy: '对比单个 PN 结和背靠背双结的本质区别' },
      { targetStage: 'mosfet', actionLabel: '⇄ 改顶部绝缘电场 ➔ MOSFET', physicsWhy: '不靠中间层，改从表面隔空拉出导电电子层' },
    ],
    milestones: [
      { t: 0.16, shortLabel: '右侧贴合', narrative: '右边多出一个反偏的集电结，就像在薄 P 区旁挖了一道深谷，专门收集过来的电子' },
      { t: 0.42, shortLabel: '基区直线坡', narrative: '当中间基区厚度 $W_B \\ll L_n$，电子来不及和空穴复合，浓度像直斜坡一样顺着送去右边' },
      { t: 0.70, shortLabel: '宽基区失效', narrative: '拖宽 $W_B$ 试试：一旦超过 $L_n$，电子全在半路复合消失，放大作用立刻垮掉' },
      { t: 0.94, shortLabel: '放大倍数 β', narrative: '途中少量损耗叫基极电流 $I_B$，直达右边的洪流叫 $I_C$，二者之比 $\\beta \\approx 2L_n^2 / W_B^2$' },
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
    evolutionBridge: '左侧换成金属：同样拉平 $E_F$、满足泊松方程；当 $N_D$ 足够高，势垒薄到电子可直接穿墙隧穿',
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
      { t: 0.72, shortLabel: '重掺杂直接隧穿', narrative: '把 $N_D$ 拖高超过 $5\\times 10^{18}$：山坡变得极窄极薄，电子直接“穿墙”通过，变成欧姆电极！' },
      { t: 0.94, shortLabel: '势垒高度公式', narrative: '电子翻山门槛 $\\phi_{Bn}$ 由金属功函数和硅的电子亲和能之差 $\\phi_m - \\chi_{\\mathrm{Si}}$ 决定' },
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
    evolutionBridge: '在 N 型硅条上方加反偏 PN 结，靠顶部紫罗兰色耗尽层从上往下把通道捏细夹断',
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
      { t: 0.72, shortLabel: '电流饱和平台', narrative: '一旦在右侧夹断，多加的电压都落在高场区，通道电压降锁死，电流保持平稳' },
      { t: 0.94, shortLabel: '夹断电压公式', narrative: '耗尽层恰好堵死厚度 $a$ 通道所需的总压降：$V_P = q N_D a^2 / (2\\varepsilon_s)$' },
    ],
    defaults: { T: 300, Nd: 2e16, Vgs: -0.8, Vds: 2.2 },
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
    evolutionBridge: '把 JFET 顶部 $\\mathrm{P}^+$ 区原地换成金属：单边肖特基耗尽层做闸门，夹断规律完全同一套',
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
      { t: 0.94, shortLabel: '仅换门槛常数', narrative: '内建势垒换成肖特基高度 $\\phi_{Bn}$ 对应的势差，其余夹断规律全部通用' },
    ],
    defaults: { T: 300, Nd: 2e16, phiM: 4.95, Vgs: -0.6, Vds: 2.4 },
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
    shortTitle: 'MOS 电容（隔空吸出反型电子）',
    group: 'devices',
    evolutionBridge: '金属与 P 硅之间垫一层绝缘 $\\mathrm{SiO_2}$：挡住电荷，只让电场隔空把表面吸出电子反型层',
    defaultContactProgress: 1,
    defaultZoom: 0.52,
    defaultProbeU: -0.16,
    nextMutations: [
      { targetStage: 'mosfet', actionLabel: '+ 植入 $\\mathrm{N}^+$ 源漏 ➔ MOSFET', physicsWhy: '表面已经吸出了自由电子层，只要左右各接一块 N+ 孤岛就能瞬间导通！' },
    ],
    milestones: [
      { t: 0.16, shortLabel: '绝缘层放电场', narrative: '透明石英 $\\mathrm{SiO_2}$ 就像一道绝缘墙：载流子过不去，电场箭头却可以笔直穿透到硅表面' },
      { t: 0.42, shortLabel: '空穴退让下弯', narrative: '给金属栅极加正压 $V_G$，P 硅表面空穴被推走，留下耗尽层，表面能带向下弯 $\\psi_s$' },
      { t: 0.70, shortLabel: '表面反客为主', narrative: '当表面弯曲达到 $2\\psi_B$，表面自由电子比体内空穴还要多——这层薄片就是反型层！' },
      { t: 0.94, shortLabel: '开启电压 $V_T$', narrative: '让表面恰好出现强反型层所需的最小栅压，就叫做阈值电压 $V_T$' },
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
    evolutionBridge: '在 MOS 左右植入高浓 $\\mathrm{N}^+$ 源漏：栅压搭起电子桥，漏压把桥渐变成梯形直至夹断',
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
      { t: 0.94, shortLabel: '梯形算电流', narrative: '整条梯形反型电荷的面积，直接写出：$I_D = \\frac{W\\mu_n C_{\\mathrm{ox}}}{L}\\big[(V_{GS}-V_T)V_{DS}-\\tfrac{1}{2}V_{DS}^2\\big]$' },
    ],
    defaults: { T: 300, Na: 1e16, tox_nm: 12, phiM: 4.65, Vgs: 2.8, Vds: 2.2 },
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
    evolutionBridge: '把光照射到 PN 结上：光生电子空穴对被内建电场拆向两侧，准费米能级张开 $E_{Fn}-E_{Fp}=qV$，把暗电流曲线整体拉入发电象限',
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
