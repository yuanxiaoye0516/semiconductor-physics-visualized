import type { PhysicsSnapshot } from '../physics/snapshot';
import { getRoleColors, getThemeTokens, type SemanticColorRole } from '../theme/palette';
import { setSvgMathText } from '../utils/richText';
import type { SiliconWorld3D } from '../world3d/SiliconWorld3D';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>
): SVGElementTagNameMap[K] {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    n.setAttribute(k, String(v));
  }
  return n;
}

function interpAtU(uArr: number[], valArr: number[], uTarget: number): number {
  if (uArr.length === 0 || valArr.length === 0) return 0;
  if (uTarget <= uArr[0]) return valArr[0];
  const last = uArr.length - 1;
  if (uTarget >= uArr[last]) return valArr[last];
  let lo = 0;
  let hi = last;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (uArr[mid] <= uTarget) lo = mid;
    else hi = mid;
  }
  const frac = (uTarget - uArr[lo]) / Math.max(1e-12, uArr[hi] - uArr[lo]);
  return valArr[lo] * (1 - frac) + valArr[hi] * frac;
}

export interface BandLabelItem {
  id: string;
  curveId: 'ec' | 'ev' | 'ei' | 'ef' | 'efn' | 'efp' | 'efm' | 'ed' | 'ea' | 'evac';
  u: number;
  energy_eV: number;
  text: string;
  symbolId?: string;
  region: 'silicon' | 'metal' | 'oxide' | 'vacuum' | 'contact';
  validCondition: string;
  priority: 1 | 2 | 3;
  colorRole: SemanticColorRole;
}

export interface EnergyRulerSpec {
  id: string;
  label: string;
  valueText: string;
  unit: 'V' | 'eV';
  uFrom: number;
  uTo: number;
  uScale: number;
  eBottom: number;
  eTop: number;
  colorRole: SemanticColorRole;
  reversed?: boolean;
  isZeroTick?: boolean;
  dashedZeroBiasRef?: boolean;
  priority: 1 | 2;
  note?: string;
}

export interface MosVoltagePartition {
  Vg: number;
  Vfb: number;
  Vox: number;
  psiS: number;
  phiF: number;
  sum: number;
  regime: string;
}

export interface BandAnnotationBundle {
  labels: BandLabelItem[];
  rulers: EnergyRulerSpec[];
  referenceZeroLabel: string;
  isEquilibrium: boolean;
  mosPartition: MosVoltagePartition | null;
  edgeNote: string | null;
}

/**
 * Pure, solver-driven generator of band labels & energy rulers.
 * Every energy coordinate is read directly from `snap.spatial` / device solver outputs —
 * zero hardcoded acceptance values, zero fabricated heights.
 */
export function computeBandAnnotations(
  snap: PhysicsSnapshot,
  probeU = snap.probe.u,
  highlightedRulerIds?: Set<string>
): BandAnnotationBundle {
  const labels: BandLabelItem[] = [];
  const rulers: EnergyRulerSpec[] = [];
  const stage = snap.stage;
  const uArr = snap.spatial.u;
  const semiStartU = stage === 'ms' ? 0.01 : stage === 'mos' ? -0.24 : -0.94;
  const bulkU = 0.88;
  const isPriorityBoost = (id: string) => (highlightedRulerIds?.has(id) ? 1 : 2);

  // Determine whether the device is strictly in single-EF thermal equilibrium
  const hasBias =
    (stage === 'pn' && Boolean(snap.pn) && Math.abs(snap.pn!.V) > 1e-3) ||
    (stage === 'ms' && Boolean(snap.ms) && Math.abs(snap.ms!.V) > 1e-3) ||
    (stage === 'bjt') ||
    (stage === 'jfet' && Boolean(snap.fet) && (Math.abs(snap.fet!.Vds) > 1e-3 || Math.abs(snap.fet!.Vgs) > 1e-3)) ||
    (stage === 'mesfet' && Boolean(snap.fet) && (Math.abs(snap.fet!.Vds) > 1e-3 || Math.abs(snap.fet!.Vgs) > 1e-3)) ||
    (stage === 'mosfet' && Boolean(snap.mosfet) && Math.abs(snap.mosfet!.Vds) > 1e-3) ||
    (stage === 'drift' && Math.abs(snap.drift.Efield_Vcm) > 1) ||
    (stage === 'transport' && !snap.transport.selfConsistentEquilibrium);

  const isIlluminated = snap.photo.lampOn || stage === 'recombination' || stage === 'solar';
  const isEquilibrium = !hasBias && !isIlluminated;

  const ecBulk = interpAtU(uArr, snap.spatial.ec_eV, bulkU);
  const evBulk = interpAtU(uArr, snap.spatial.ev_eV, bulkU);
  const eiBulk = interpAtU(uArr, snap.spatial.ei_eV, bulkU);
  const efnBulk = interpAtU(uArr, snap.spatial.efn_eV, bulkU);

  let referenceZeroLabel = '参考零点 E_F = 0 eV';
  let mosPartition: MosVoltagePartition | null = null;
  let edgeNote: string | null = null;

  // Persistent silicon band edges (NEVER drawn inside metal or SiO2!)
  if (stage !== 'ms' || snap.contact.gapNorm <= 0.05) {
    labels.push(
      {
        id: 'lbl-ec',
        curveId: 'ec',
        u: bulkU,
        energy_eV: ecBulk,
        text: 'E_C 导带底',
        symbolId: 'Ec',
        region: 'silicon',
        validCondition: '硅体内有效区域',
        priority: 1,
        colorRole: 'electron',
      },
      {
        id: 'lbl-ev',
        curveId: 'ev',
        u: bulkU,
        energy_eV: evBulk,
        text: 'E_V 价带顶',
        symbolId: 'Ev',
        region: 'silicon',
        validCondition: '硅体内有效区域',
        priority: 1,
        colorRole: 'hole',
      }
    );
  }

  // Fermi / quasi-Fermi labeling adhering to strict compatibility rules
  if (isEquilibrium && (stage !== 'ms' || snap.contact.gapNorm <= 0.05)) {
    labels.push({
      id: 'lbl-ef-eq',
      curveId: 'ef',
      u: stage === 'mos' ? 0.55 : bulkU,
      energy_eV: efnBulk,
      text: 'E_F 平衡费米能级',
      symbolId: 'Ef',
      region: 'silicon',
      validCondition: '热平衡（无偏压、无光照、零净电流）',
      priority: 1,
      colorRole: 'fermi',
    });
  } else if (stage !== 'ms' || snap.contact.gapNorm <= 0.05) {
    // Verify n, p vs E_Fn, E_Fp compatibility at probeU
    const nAtP = interpAtU(uArr, snap.spatial.n_cm3, probeU);
    const eiAtP = interpAtU(uArr, snap.spatial.ei_eV, probeU);
    const efnAtP = interpAtU(uArr, snap.spatial.efn_eV, probeU);
    const efpAtP = interpAtU(uArr, snap.spatial.efp_eV, probeU);
    const Vt = Math.max(1e-4, snap.Vt);
    const expectedEfn = eiAtP + Vt * Math.log(Math.max(1, nAtP) / Math.max(1e-12, snap.eq.ni));
    const compatOk = Math.abs(expectedEfn - efnAtP) < Math.max(0.08, 3 * Vt) || stage === 'solar' || stage === 'pn' || stage === 'bjt' || stage === 'mosfet';

    if (compatOk) {
      if (Math.abs(efnAtP - efpAtP) < 0.003) {
        labels.push({
          id: 'lbl-qef-merged',
          curveId: 'efn',
          u: bulkU,
          energy_eV: efnAtP,
          text: 'E_Fn ≈ E_Fp 准费米能级重合',
          symbolId: 'Ef',
          region: 'silicon',
          validCondition: '非平衡下分裂量 < 3 meV',
          priority: 2,
          colorRole: 'fermi',
        });
      } else {
        labels.push(
          {
            id: 'lbl-efn',
            curveId: 'efn',
            u: Math.max(semiStartU + 0.08, Math.min(0.86, probeU)),
            energy_eV: efnAtP,
            text: 'E_Fn 电子准费米能级',
            symbolId: 'EFn',
            region: 'silicon',
            validCondition: '非平衡稳态/瞬态有效硅区',
            priority: 1,
            colorRole: 'electron',
          },
          {
            id: 'lbl-efp',
            curveId: 'efp',
            u: Math.max(semiStartU + 0.08, Math.min(0.86, probeU)),
            energy_eV: efpAtP,
            text: 'E_Fp 空穴准费米能级',
            symbolId: 'EFp',
            region: 'silicon',
            validCondition: '非平衡稳态/瞬态有效硅区',
            priority: 1,
            colorRole: 'hole',
          }
        );
      }
    } else {
      edgeNote = '当前非平衡区域准费米求解未闭合，已省略准费米线';
    }
  }

  // === STAGE-SPECIFIC PRECISION RULERS (ALL VALUES FROM LIVE SOLVERS) ===
  if (stage === 'lattice') {
    referenceZeroLabel = '参考零点：禁带中线 = 0 eV';
    const ecMid = interpAtU(uArr, snap.spatial.ec_eV, 0.4);
    const evMid = interpAtU(uArr, snap.spatial.ev_eV, 0.4);
    rulers.push({
      id: 'lattice-eg',
      label: '禁带宽度 E_g',
      valueText: `${(ecMid - evMid).toFixed(3)} eV`,
      unit: 'eV',
      uFrom: 0.4,
      uTo: 0.4,
      uScale: 0.65,
      eBottom: evMid,
      eTop: ecMid,
      colorRole: 'lattice',
      priority: 1,
    });
  } else if (stage === 'doping') {
    referenceZeroLabel = '参考零点：平衡费米能级 E_F = 0 eV';
    labels.push({
      id: 'lbl-ei-doping',
      curveId: 'ei',
      u: 0.5,
      energy_eV: eiBulk,
      text: 'E_i 本征费米能级',
      symbolId: 'Ei',
      region: 'silicon',
      validCondition: '非简并硅（含 N_C ≠ N_V 偏移）',
      priority: 2,
      colorRole: 'lattice',
    });
    if (snap.eq.Nd > 0) {
      labels.push({
        id: 'lbl-ed',
        curveId: 'ed',
        u: -0.65,
        energy_eV: snap.eq.ed_eV,
        text: 'E_D 施主能级',
        symbolId: 'Ed',
        region: 'silicon',
        validCondition: '浅施主磷 (E_C − 0.044 eV)',
        priority: 1,
        colorRole: 'donor',
      });
      rulers.push({
        id: 'doping-ed',
        label: 'ΔE_D = E_C−E_D',
        valueText: `${(snap.eq.ec_eV - snap.eq.ed_eV).toFixed(3)} eV`,
        unit: 'eV',
        uFrom: -0.78,
        uTo: -0.78,
        uScale: -0.88,
        eBottom: snap.eq.ed_eV,
        eTop: snap.eq.ec_eV,
        colorRole: 'donor',
        priority: 1,
        note: '局部放大示意',
      });
    }
    if (snap.eq.Na > 0) {
      labels.push({
        id: 'lbl-ea',
        curveId: 'ea',
        u: -0.65,
        energy_eV: snap.eq.ea_eV,
        text: 'E_A 受主能级',
        symbolId: 'Ea',
        region: 'silicon',
        validCondition: '浅受主硼 (E_V + 0.045 eV)',
        priority: 1,
        colorRole: 'acceptor',
      });
      rulers.push({
        id: 'doping-ea',
        label: 'ΔE_A = E_A−E_V',
        valueText: `${(snap.eq.ea_eV - snap.eq.ev_eV).toFixed(3)} eV`,
        unit: 'eV',
        uFrom: -0.78,
        uTo: -0.78,
        uScale: -0.88,
        eBottom: snap.eq.ev_eV,
        eTop: snap.eq.ea_eV,
        colorRole: 'acceptor',
        priority: 1,
        note: '局部放大示意',
      });
    }
  } else if (stage === 'ms' && snap.ms) {
    const ms = snap.ms;
    if (snap.contact.gapNorm > 0.05) {
      referenceZeroLabel = '参考零点：金属费米能级 E_Fm = 0 eV';
      const eVac = ms.phiM;
      const eFm = 0;
      const eFs = interpAtU(uArr, snap.spatial.efn_eV, 0.85);
      const ecPre = interpAtU(uArr, snap.spatial.ec_eV, 0.85);
      labels.push(
        {
          id: 'ms-evac',
          curveId: 'evac',
          u: 0,
          energy_eV: eVac,
          text: 'E_vac 真空能级',
          symbolId: 'Evac',
          region: 'vacuum',
          validCondition: '接触前公共真空参考',
          priority: 1,
          colorRole: 'lattice',
        },
        {
          id: 'ms-efm-pre',
          curveId: 'efm',
          u: -0.62,
          energy_eV: eFm,
          text: 'E_Fm 金属费米能级',
          symbolId: 'EFm',
          region: 'metal',
          validCondition: '接触前金属端',
          priority: 1,
          colorRole: 'fermi',
        },
        {
          id: 'ms-efs-pre',
          curveId: 'ef',
          u: 0.68,
          energy_eV: eFs,
          text: 'E_F 硅费米能级',
          symbolId: 'Ef',
          region: 'silicon',
          validCondition: '接触前 N 型硅',
          priority: 1,
          colorRole: 'fermi',
        },
        {
          id: 'ms-ec-pre',
          curveId: 'ec',
          u: 0.85,
          energy_eV: ecPre,
          text: 'E_C 导带底',
          symbolId: 'Ec',
          region: 'silicon',
          validCondition: '接触前 N 型硅',
          priority: 1,
          colorRole: 'electron',
        }
      );
      rulers.push(
        {
          id: 'ms-phim',
          label: 'qφ_M 金属功函数',
          valueText: `${ms.phiM.toFixed(2)} eV`,
          unit: 'eV',
          uFrom: -0.55,
          uTo: -0.55,
          uScale: -0.78,
          eBottom: eFm,
          eTop: eVac,
          colorRole: 'fermi',
          priority: 1,
        },
        {
          id: 'ms-chi',
          label: 'qχ 电子亲和能',
          valueText: `${ms.chiSi.toFixed(2)} eV`,
          unit: 'eV',
          uFrom: 0.52,
          uTo: 0.52,
          uScale: 0.72,
          eBottom: ecPre,
          eTop: eVac,
          colorRole: 'electron',
          priority: 1,
        }
      );
    } else {
      referenceZeroLabel = '参考零点：金属 E_Fm = 0 eV';
      const eFm = snap.spatial.efn_eV[0] ?? 0;
      const eFsBulk = interpAtU(uArr, snap.spatial.efn_eV, bulkU);
      const siIdx = uArr.findIndex((uv) => uv >= 0);
      const ec0 = siIdx >= 0 ? snap.spatial.ec_eV[siIdx] : interpAtU(uArr, snap.spatial.ec_eV, 0);
      const ecB = interpAtU(uArr, snap.spatial.ec_eV, bulkU);

      labels.push({
        id: 'ms-efm',
        curveId: 'efm',
        u: -0.55,
        energy_eV: eFm,
        text: Math.abs(ms.V) > 1e-3 ? 'E_Fm 金属电化学势' : 'E_Fm = E_F',
        symbolId: 'EFm',
        region: 'metal',
        validCondition: '金属电极端',
        priority: 1,
        colorRole: 'fermi',
      });

      const VnVal = ms.Vn;
      const phiBnVal = ms.phiBn;
      const bendVal = ms.bending_V;
      const isZeroBias = Math.abs(ms.V) <= 1e-3;
      const isFlatband = Math.abs(bendVal) <= 0.002;
      const isAccum = bendVal < -0.002;

      rulers.push(
        {
          id: 'ms-vn',
          label: 'qV_n 体内',
          valueText: `${VnVal.toFixed(3)} V`,
          unit: 'V',
          uFrom: bulkU,
          uTo: bulkU,
          uScale: 0.88,
          eBottom: eFsBulk,
          eTop: ecB,
          colorRole: 'donor',
          priority: isPriorityBoost('ms-vn'),
        },
        {
          id: 'ms-phibn',
          label: ms.pinningS < 0.99 ? `qφ_Bn (S=${ms.pinningS.toFixed(2)})` : 'qφ_Bn 界面势垒',
          valueText: `${phiBnVal.toFixed(3)} V`,
          unit: 'V',
          uFrom: 0.002,
          uTo: 0.002,
          uScale: -0.18,
          eBottom: eFm,
          eTop: ec0,
          colorRole: 'electron',
          priority: 1,
          note: ms.pinningS < 0.99 ? '含界面态钉扎' : '理想无钉扎 S=1',
        },
        {
          id: 'ms-vbi',
          label: isZeroBias
            ? 'qV_bi'
            : isAccum
              ? '积累向下弯曲'
              : ms.depletionApproxValid
                ? 'q(V_bi−V) 硅内弯曲'
                : '硅内弯曲 (近/超平带)',
          valueText: `${bendVal.toFixed(3)} V`,
          unit: 'V',
          uFrom: 0.002,
          uTo: bulkU,
          uScale: 0.42,
          eBottom: Math.min(ecB, ec0),
          eTop: Math.max(ecB, ec0),
          colorRole: isAccum ? 'hole' : 'field',
          reversed: isAccum,
          isZeroTick: isFlatband,
          priority: 1,
          dashedZeroBiasRef: !isZeroBias,
        }
      );
      if (ms.pinningS < 0.99) {
        edgeNote = `钉扎因子 S=${ms.pinningS.toFixed(2)}（非理想界面态）`;
      }
    }
  } else if (stage === 'pn' && snap.pn) {
    const pn = snap.pn;
    referenceZeroLabel = '参考零点：P 侧 E_Fp = 0 eV';
    const ecP = interpAtU(uArr, snap.spatial.ec_eV, -0.88);
    const ecN = interpAtU(uArr, snap.spatial.ec_eV, 0.88);
    const isZeroBias = Math.abs(pn.V) <= 1e-3;
    const barrierV = Math.max(0, ecP - ecN);
    rulers.push({
      id: 'pn-vbi',
      label: isZeroBias ? 'qV_bi' : 'q(V_bi−V_A) 当前势垒',
      valueText: `${barrierV.toFixed(3)} V`,
      unit: 'V',
      uFrom: -0.82,
      uTo: 0.82,
      uScale: 0.05,
      eBottom: Math.min(ecP, ecN),
      eTop: Math.max(ecP, ecN),
      colorRole: 'field',
      dashedZeroBiasRef: !isZeroBias,
      priority: 1,
    });
    if (!pn.depletionApproxValid) {
      edgeNote = pn.highInjection ? '高注入区：耗尽近似与理想指数失效' : '正偏接近 V_bi：耗尽近似受限';
    }
  } else if (stage === 'bjt' && snap.bjt) {
    const bjt = snap.bjt;
    referenceZeroLabel = '发射结正偏 / 集电结反偏双标尺';
    rulers.push(
      {
        id: 'bjt-eb',
        label: '发射结 V_BE',
        valueText: `${bjt.Vbe.toFixed(2)} V`,
        unit: 'V',
        uFrom: -0.42,
        uTo: -0.15,
        uScale: -0.48,
        eBottom: interpAtU(uArr, snap.spatial.ec_eV, -0.42),
        eTop: interpAtU(uArr, snap.spatial.ec_eV, -0.15),
        colorRole: 'electron',
        priority: 1,
      },
      {
        id: 'bjt-cb',
        label: '集电结反偏',
        valueText: `${bjt.Vcb.toFixed(2)} V`,
        unit: 'V',
        uFrom: 0.15,
        uTo: 0.45,
        uScale: 0.56,
        eBottom: interpAtU(uArr, snap.spatial.ec_eV, 0.45),
        eTop: interpAtU(uArr, snap.spatial.ec_eV, 0.15),
        colorRole: 'field',
        priority: 1,
      }
    );
  } else if ((stage === 'jfet' || stage === 'mesfet') && snap.fet) {
    const fet = snap.fet;
    const localV = interpAtU(uArr, fet.channelV, Math.max(-0.9, Math.min(0.9, probeU)));
    const localRevBias = Math.max(0, fet.Vd - fet.Vgs + localV);
    referenceZeroLabel = `探针截面处局部反偏 = ${localRevBias.toFixed(2)} V`;
    rulers.push({
      id: 'fet-local',
      label: 'V_bi−V_GS+V(x)',
      valueText: `${localRevBias.toFixed(2)} V`,
      unit: 'V',
      uFrom: probeU,
      uTo: probeU,
      uScale: Math.min(0.86, probeU + 0.12),
      eBottom: interpAtU(uArr, snap.spatial.ec_eV, probeU),
      eTop: interpAtU(uArr, snap.spatial.ec_eV, -0.88),
      colorRole: 'acceptor',
      priority: 1,
    });
  } else if (stage === 'mos' && snap.mos) {
    const mos = snap.mos;
    referenceZeroLabel = '参考零点：P 衬底体内 E_F = 0 eV';
    const eF = 0;
    const eiB = interpAtU(uArr, snap.spatial.ei_eV, 0.92);
    const eiS = interpAtU(uArr, snap.spatial.ei_eV, -0.245);
    const gateEf = snap.spatial.efn_eV[0] ?? -mos.Vg;
    labels.push(
      {
        id: 'mos-efm',
        curveId: 'efm',
        u: -0.78,
        energy_eV: gateEf,
        text: 'E_Fm 栅极电化学势 (−qV_G)',
        symbolId: 'EFm',
        region: 'metal',
        validCondition: '金属栅极（不延伸至 SiO₂）',
        priority: 1,
        colorRole: 'fermi',
      },
      {
        id: 'mos-ei-bulk',
        curveId: 'ei',
        u: 0.62,
        energy_eV: eiB,
        text: 'E_i,bulk',
        symbolId: 'Ei',
        region: 'silicon',
        validCondition: '远离表面的中性 P 衬底',
        priority: 2,
        colorRole: 'lattice',
      }
    );

    rulers.push(
      {
        id: 'mos-phif',
        label: 'qφ_F',
        valueText: `${mos.phiF.toFixed(4)} V`,
        unit: 'V',
        uFrom: 0.92,
        uTo: 0.92,
        uScale: 0.92,
        eBottom: eF,
        eTop: eiB,
        colorRole: 'fermi',
        priority: 1,
      },
      {
        id: 'mos-psis',
        label:
          mos.psiS >= 2 * mos.phiF - 0.02
            ? 'qψ_s 强反型'
            : mos.psiS >= mos.phiF - 0.02 && mos.psiS <= mos.phiF + 0.02
              ? 'qψ_s≈qφ_F'
              : mos.psiS < -0.02
                ? 'qψ_s 积累'
                : 'qψ_s',
        valueText: `${mos.psiS.toFixed(4)} V`,
        unit: 'V',
        uFrom: -0.245,
        uTo: 0.92,
        uScale: 0.02,
        eBottom: Math.min(eiB, eiS),
        eTop: Math.max(eiB, eiS),
        colorRole: mos.psiS >= 0 ? 'electron' : 'hole',
        reversed: mos.psiS < 0,
        isZeroTick: Math.abs(mos.psiS) < 0.005,
        priority: 1,
      }
    );

    mosPartition = {
      Vg: mos.Vg,
      Vfb: mos.Vfb,
      Vox: mos.Vox,
      psiS: mos.psiS,
      phiF: mos.phiF,
      sum: mos.Vfb + mos.Vox + mos.psiS,
      regime: mos.regime,
    };
    if (mos.nearIntrinsic) {
      edgeNote = '接近本征区：p_p0 趋近 n_i，φ_F 未做 0.05 V 截断';
    }
  } else if (stage === 'mosfet' && snap.mosfet) {
    const mf = snap.mosfet;
    const localV = interpAtU(uArr, mf.channelV, Math.max(-0.9, Math.min(0.9, probeU)));
    const localVov = mf.Vgs - mf.Vt - localV;
    referenceZeroLabel = `探针 x 处 V(x) = ${localV.toFixed(2)} V · V_GS−V_T−V(x) = ${localVov.toFixed(2)} V`;
    if (localVov <= 0.01) {
      edgeNote = '探针处已达漏端夹断或关断（不可套用零漏压 MOS 电容判据）';
    }
  } else if (stage === 'solar' && snap.solar) {
    const sol = snap.solar;
    const modeTag =
      Math.abs(sol.V) < 0.01 ? '短路 J_sc (V=0)' : Math.abs(sol.J_mAcm2) < 0.5 ? '开路 V_oc (J=0)' : `负载 V=${sol.V.toFixed(2)} V`;
    referenceZeroLabel = `端电压参考：${modeTag}（不同于体内局部 ΔE_F）`;
    rulers.push({
      id: 'solar-qef',
      label: '接触端电压 qV',
      valueText: `${sol.V.toFixed(3)} V`,
      unit: 'V',
      uFrom: -0.92,
      uTo: 0.92,
      uScale: 0.0,
      eBottom: Math.min(interpAtU(uArr, snap.spatial.efp_eV, -0.92), interpAtU(uArr, snap.spatial.efn_eV, 0.92)),
      eTop: Math.max(interpAtU(uArr, snap.spatial.efp_eV, -0.92), interpAtU(uArr, snap.spatial.efn_eV, 0.92)),
      colorRole: 'fermi',
      isZeroTick: Math.abs(sol.V) < 0.005,
      priority: 1,
    });
  }

  return { labels, rulers, referenceZeroLabel, isEquilibrium, mosPartition, edgeNote };
}

export class BandRulerOverlay {
  private showAllLabels = false;
  private onLevelClick?: (symbolId: string | undefined, item: BandLabelItem) => void;

  constructor(onLevelClick?: (symbolId: string | undefined, item: BandLabelItem) => void) {
    this.onLevelClick = onLevelClick;
  }

  setShowAllLabels(show: boolean): void {
    this.showAllLabels = show;
  }

  toggleShowAllLabels(): boolean {
    this.showAllLabels = !this.showAllLabels;
    return this.showAllLabels;
  }

  renderIntoSvg(
    svg: SVGSVGElement,
    world: SiliconWorld3D,
    snap: PhysicsSnapshot,
    lampOn: boolean,
    probeU: number,
    emergenceT: number,
    highlightedRulerIds?: Set<string>,
    dimForLawRing = false
  ): void {
    const frame = world.getBandProjectionFrame();
    if (!frame.visible || emergenceT < 0.22) return;
    // Skip duplicate full labels on stages that already render specialized band fork / doping diagrams in WorldOverlayCanvas
    const useFullRulers =
      snap.stage === 'ms' ||
      snap.stage === 'mos' ||
      snap.stage === 'pn' ||
      snap.stage === 'bjt' ||
      snap.stage === 'jfet' ||
      snap.stage === 'mesfet' ||
      snap.stage === 'mosfet' ||
      snap.stage === 'solar';
    if (!useFullRulers) return;

    const dims = world.getDimensions();
    const roles = getRoleColors(lampOn);
    const theme = getThemeTokens(lampOn);
    const bundle = computeBandAnnotations(snap, probeU, highlightedRulerIds);
    const groupAlpha = dimForLawRing ? 0.52 : Math.min(1, (emergenceT - 0.18) / 0.22);

    const g = svgEl('g', { class: 'band-ruler-layer', opacity: groupAlpha.toFixed(2) });
    const haloStroke = lampOn ? 'rgba(237, 232, 223, 0.92)' : 'rgba(18, 19, 22, 0.86)';

    // 1. Upward Energy Axis & Reference Zero tick on the left edge of the silicon band frame
    const axisU = snap.stage === 'ms' && snap.contact.gapNorm <= 0.05 ? 0.0 : -0.98;
    const pAxisBot = world.projectToScreen([frame.shiftX(axisU), frame.bandHeightBase, frame.zBand]);
    const pAxisTop = world.projectToScreen([frame.shiftX(axisU), frame.bandHeightBase + frame.bandSpanY + 0.08, frame.zBand]);
    if (pAxisBot.visible && pAxisTop.visible && !dimForLawRing) {
      g.appendChild(
        svgEl('line', {
          x1: pAxisBot.x - 10,
          y1: pAxisBot.y,
          x2: pAxisTop.x - 10,
          y2: pAxisTop.y,
          stroke: theme.mutedCss,
          'stroke-width': 1.1,
          'marker-end': 'url(#arrow-ivory)',
          opacity: 0.72,
        })
      );
      const axLbl = svgEl('text', {
        x: pAxisTop.x - 12,
        y: pAxisTop.y - 4,
        fill: theme.mutedCss,
        'font-size': 9.2,
        'text-anchor': 'end',
      });
      axLbl.textContent = 'E ↑ (eV)';
      g.appendChild(axLbl);
    }

    // 2. Render exact solver-anchored vertical energy rulers with horizontal dashed projections
    const watching=document.body.classList.contains('screening');
    const focus: Record<string,string>={'ms-3':'ms-vn','ms-4':'ms-phibn','ms-6':'ms-vbi','ms-7':'ms-phibn','mos-2':'mos-phif','mos-3':'mos-psis','mos-4':'mos-psis'};
    const cue=document.body.dataset.cue??'';
    for (const r of bundle.rulers) {
      if(watching && !this.showAllLabels) {
        if(focus[cue] ? r.id!==focus[cue] : !highlightedRulerIds?.has(r.id)) continue;
      }
      if(!watching && !this.showAllLabels && r.id.startsWith('ms-') && r.id!=='ms-vbi' && snap.contact.progress>.9) continue;
      const col = roles[r.colorRole];
      const isHighlighted = !dimForLawRing || highlightedRulerIds?.has(r.id);
      if (dimForLawRing && !isHighlighted) continue;

      const pTopCurve = world.projectToScreen([frame.shiftX(r.uFrom), frame.mapBandY(r.eTop), frame.zBand]);
      const pBotCurve = world.projectToScreen([frame.shiftX(r.uTo), frame.mapBandY(r.eBottom), frame.zBand]);
      const pScaleTop = world.projectToScreen([frame.shiftX(r.uScale), frame.mapBandY(r.eTop), frame.zBand]);
      const pScaleBot = world.projectToScreen([frame.shiftX(r.uScale), frame.mapBandY(r.eBottom), frame.zBand]);
      if (!pScaleTop.visible || !pScaleBot.visible) continue;

      // Dashed horizontal projection lines from actual curve endpoints to the shared vertical ruler
      if (pTopCurve.visible && Math.abs(pTopCurve.x - pScaleTop.x) > 4) {
        g.appendChild(
          svgEl('line', {
            x1: pTopCurve.x,
            y1: pTopCurve.y,
            x2: pScaleTop.x,
            y2: pScaleTop.y,
            stroke: col,
            'stroke-width': 0.9,
            'stroke-dasharray': '3 3',
            opacity: 0.72,
          })
        );
      }
      if (pBotCurve.visible && Math.abs(pBotCurve.x - pScaleBot.x) > 4) {
        g.appendChild(
          svgEl('line', {
            x1: pBotCurve.x,
            y1: pBotCurve.y,
            x2: pScaleBot.x,
            y2: pScaleBot.y,
            stroke: col,
            'stroke-width': 0.9,
            'stroke-dasharray': '3 3',
            opacity: 0.72,
          })
        );
      }

      // Endpoint anchor dots pinned to the exact calculated curves
      if (pTopCurve.visible) {
        g.appendChild(svgEl('circle', { cx: pTopCurve.x, cy: pTopCurve.y, r: 2.8, fill: col }));
      }
      if (pBotCurve.visible) {
        g.appendChild(svgEl('circle', { cx: pBotCurve.x, cy: pBotCurve.y, r: 2.8, fill: col }));
      }

      const ry1 = pScaleTop.y;
      const ry2 = pScaleBot.y;
      const rx = pScaleTop.x;
      if (r.isZeroTick || Math.abs(ry2 - ry1) < 3) {
        g.appendChild(
          svgEl('line', { x1: rx - 7, y1: ry1, x2: rx + 7, y2: ry1, stroke: col, 'stroke-width': 1.8 })
        );
      } else {
        const yMin = Math.min(ry1, ry2);
        const yMax = Math.max(ry1, ry2);
        const markerUrl = `url(#arrow-${r.colorRole === 'field' ? 'field' : r.colorRole === 'donor' ? 'donor' : 'electron'})`;
        const lineAttrs: Record<string, string | number> = {
          x1: rx,
          y1: yMin + 2,
          x2: rx,
          y2: yMax - 2,
          stroke: col,
          'stroke-width': 1.8,
        };
        if (r.reversed) {
          lineAttrs['marker-end'] = markerUrl;
        } else {
          lineAttrs['marker-start'] = markerUrl;
        }
        g.appendChild(svgEl('line', lineAttrs));
        // End ticks
        g.appendChild(svgEl('line', { x1: rx - 4, y1: yMin, x2: rx + 4, y2: yMin, stroke: col, 'stroke-width': 1.1 }));
        g.appendChild(svgEl('line', { x1: rx - 4, y1: yMax, x2: rx + 4, y2: yMax, stroke: col, 'stroke-width': 1.1 }));
      }

      const midY = (ry1 + ry2) * 0.5;
      const textRight = rx < dims.width * 0.62;
      const tx = textRight ? rx + 8 : rx - 8;
      const rulerLbl = svgEl('text', {
        x: Math.max(18, Math.min(dims.width - 18, tx)),
        y: midY - 2,
        fill: col,
        'font-size': 10.2,
        'font-weight': 600,
        'text-anchor': textRight ? 'start' : 'end',
        'paint-order': 'stroke',
        stroke: haloStroke,
        'stroke-width': 3.5,
      });
      setSvgMathText(rulerLbl, `${r.label} ${r.label.includes('q') ? r.valueText.replace(/ V$/, ' eV') : r.valueText}`);
      rulerLbl.setAttribute('data-measure',r.id);
      rulerLbl.dataset.ax=String(rx);
      rulerLbl.dataset.ay=String(midY);
      rulerLbl.dataset.energy=r.label.includes('q') ? r.valueText.replace(/ V$/, ' eV') : r.valueText;
      g.appendChild(rulerLbl);
    }

    // 3. Collision-avoiding energy level labels with click-to-inspect meaning
    if (!dimForLawRing) {
      const visibleLabels = this.showAllLabels
        ? bundle.labels
        : bundle.labels.filter((l) => l.priority === 1);
      const hiddenCount = bundle.labels.length - visibleLabels.length;

      const projected = visibleLabels
        .map((item) => {
          const p = world.projectToScreen([frame.shiftX(item.u), frame.mapBandY(item.energy_eV), frame.zBand]);
          return { item, px: p.x, py: p.y, visible: p.visible, labelY: p.y };
        })
        .filter((it) => it.visible);

      // Vertical collision resolution (preserve true curve anchor dot at (px, py)!)
      const minGap = 20;
      projected.sort((a, b) => a.py - b.py);
      for (let i = 1; i < projected.length; i++) {
        if (Math.abs(projected[i].px - projected[i - 1].px) < 120 && projected[i].labelY - projected[i - 1].labelY < minGap) {
          projected[i].labelY = projected[i - 1].labelY + minGap;
        }
      }

      for (const p of projected) {
        const col = roles[p.item.colorRole];
        g.appendChild(svgEl('circle', { cx: p.px, cy: p.py, r: 2.6, fill: col }));
        const alignRight = p.px > dims.width * 0.56;
        const lx = alignRight ? Math.min(dims.width - 14, p.px + 10) : Math.max(14, p.px - 10);
        if (Math.abs(p.labelY - p.py) > 2) {
          g.appendChild(
            svgEl('line', {
              x1: p.px,
              y1: p.py,
              x2: lx + (alignRight ? -2 : 2),
              y2: p.labelY,
              stroke: col,
              'stroke-width': 0.8,
              opacity: 0.6,
            })
          );
        }
        const tEl = svgEl('text', {
          x: lx,
          y: p.labelY + 3,
          fill: col,
          'font-size': 9.8,
          'font-weight': 500,
          'text-anchor': alignRight ? 'start' : 'end',
          'paint-order': 'stroke',
          stroke: haloStroke,
          'stroke-width': 3.2,
          class: 'band-level-clickable',
          'data-band-symbol': p.item.symbolId ?? p.item.id,
          style: 'pointer-events:auto;cursor:pointer;',
        });
        setSvgMathText(tEl, this.showAllLabels ? p.item.text : p.item.text.split(/[ （(]/)[0]);
        tEl.setAttribute('aria-label',p.item.text);
        tEl.addEventListener('pointerdown', (e) => e.stopPropagation());
        tEl.addEventListener('click', (e) => {
          e.stopPropagation();
          this.onLevelClick?.(p.item.symbolId, p.item);
        });
        g.appendChild(tEl);
      }

      if (!watching && (hiddenCount > 0 || this.showAllLabels || snap.stage==='ms')) {
        const moreBtn = svgEl('text', {
          x: Math.min(dims.width - 24, pAxisTop.x + 120),
          y: Math.max(82, pAxisTop.y - 4),
          fill: roles.fermi,
          'font-size': 9.5,
          'text-anchor': 'start',
          style: 'pointer-events:auto;cursor:pointer;text-decoration:underline;',
        });
        moreBtn.textContent = `显示全部 (+${hiddenCount})`;
        moreBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
        moreBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.toggleShowAllLabels();
        });
        g.appendChild(moreBtn);
      }

      // 4. Signed MOS voltage-partition ruler strip: V_G = V_FB + V_ox + ψ_s (docked cleanly ABOVE psi(x)!)
      if (bundle.mosPartition && (this.showAllLabels || cue==='mos-5' || !watching)) {
        const mp = bundle.mosPartition;
        const barW = Math.min(280, dims.width - 32);
        const barX = Math.max(16, Math.min(dims.width - barW - 16, dims.width * 0.5 - barW * 0.5));
        const barY = Math.max(dims.width < 640 ? 176 : 62, pAxisTop.y - (dims.width < 640 ? 22 : 112));
        const totalMag = Math.max(0.5, Math.abs(mp.Vfb) + Math.abs(mp.Vox) + Math.abs(mp.psiS));
        const seg = (label: string, val: number, color: string, xStart: number) => {
          const sw = Math.max(12, (Math.abs(val) / totalMag) * barW);
          const rect = svgEl('rect', {
            x: xStart,
            y: barY,
            width: sw,
            height: 8,
            rx: 2,
            fill: color,
            opacity: val < 0 ? 0.45 : 0.82,
            stroke: val < 0 ? color : 'none',
            'stroke-dasharray': val < 0 ? '3 2' : 'none',
          });
          g.appendChild(rect);
          const txt = svgEl('text', {
            x: xStart + sw * 0.5,
            y: barY - 4,
            fill: color,
            'font-size': 8.6,
            'text-anchor': 'middle',
            'paint-order': 'stroke',
            stroke: haloStroke,
            'stroke-width': 2.8,
          });
          txt.textContent = `${label} ${val >= 0 ? '' : '−'}${Math.abs(val).toFixed(2)}V`;
          g.appendChild(txt);
          return xStart + sw + 2;
        };
        let cx = barX;
        cx = seg('V_FB', mp.Vfb, roles.acceptor, cx);
        cx = seg('V_ox', mp.Vox, roles.field, cx);
        seg('ψ_s', mp.psiS, roles.electron, cx);
        const sumTxt = svgEl('text', {
          x: barX + barW * 0.5,
          y: barY + 19,
          fill: theme.inkCss,
          'font-size': 8.8,
          'text-anchor': 'middle',
          'paint-order': 'stroke',
          stroke: haloStroke,
          'stroke-width': 3,
        });
        sumTxt.textContent = `V_G = V_FB + V_ox + ψ_s = ${mp.sum.toFixed(3)} V（虚线负段表反向）`;
        g.appendChild(sumTxt);
      }

      // 5. Reference zero / validity scope whisper
      if (this.showAllLabels && (bundle.referenceZeroLabel || bundle.edgeNote)) {
        const refTxt = svgEl('text', {
          x: Math.max(20, pAxisBot.x - 10),
          y: pAxisBot.y + 13,
          fill: bundle.edgeNote ? roles.hole : theme.mutedCss,
          'font-size': 8.7,
          'text-anchor': 'start',
          'paint-order': 'stroke',
          stroke: haloStroke,
          'stroke-width': 2.8,
        });
        setSvgMathText(refTxt, bundle.edgeNote ?? bundle.referenceZeroLabel);
        g.appendChild(refTxt);
      }
    }

    svg.appendChild(g);
  }
}
