import type { StageId } from '../state/types';
import type { SpatialSlice } from './snapshot';

export interface ContactTransitionState {
  progress: number; // 0 (separated) .. 1 (full equilibrium contact)
  gapNorm: number; // 0..1 visual separation gap between left and right halves
  leftFermi_eV: number;
  rightFermi_eV: number;
  isQuasiStaticSchematic?: boolean; // true while 0 < progress < 1 (interpolation schematic, not transient Poisson!)
  collectorGapNorm?: number; // BJT PN->BJT N-collector docking gap (0..1)
  oxideGrowP?: number; // MOS SiO2 insulator growth progress (0..1)
  sdImplantP?: number; // MOSFET N+ source/drain implantation progress (0..1)
}

/**
 * Computes continuous physical transition as two separated materials are brought
 * together into contact (contactProgress: 0 -> 1).
 *
 * At progress = 0:
 *  - Left and right halves are electrically neutral (rho = 0, E = 0) with flat bands
 *    referenced to a common vacuum level.
 *  - Their Fermi levels sit at different heights: E_F,right - E_F,left = Vd (eV).
 * As progress -> 1:
 *  - Charge spills across the interface, uncovering fixed ionized dopants (rho grows),
 *    internal electric field builds up, and the two Fermi water levels equalize while
 *    bending the energy bands by Vd.
 */
export function applyContactTransition(
  spatial: SpatialSlice,
  stage: StageId,
  contactProgress: number,
  Vd: number,
  Eg: number,
  ecRelEfRight: number,
  efRelEvLeft: number,
  eiOffset_eV = 0
): { spatial: SpatialSlice; contact: ContactTransitionState } {
  const p = Math.max(0, Math.min(1, contactProgress));
  if ((stage !== 'pn' && stage !== 'ms') || p >= 0.999) {
    const midIdx = Math.floor(spatial.u.length / 2);
    return {
      spatial,
      contact: {
        progress: 1,
        gapNorm: 0,
        leftFermi_eV: spatial.efp_eV[0] ?? 0,
        rightFermi_eV: spatial.efn_eV[spatial.efn_eV.length - 1] ?? (spatial.efn_eV[midIdx] ?? 0),
      },
    };
  }

  // Two-stage physical contact causality:
  //   Stage A (0 <= p < 0.35): mechanical approach across an insulating air gap (gapNorm: 1 -> 0).
  //     While air gap > 0, no carrier exchange occurs: rho = 0, E = 0, bands remain flat, E_Fn - E_Fp = Vd.
  //   Stage B (0.35 <= p <= 1): metallurgical contact established (gapNorm = 0); diffusion builds space charge
  //     width ~ sqrt(eqP) until drift cancels diffusion at E_Fn = E_Fp.
  const CONTACT_TOUCH_P = 0.35;
  const gapNorm = p < CONTACT_TOUCH_P ? 1 - p / CONTACT_TOUCH_P : 0;
  const eqP = p <= CONTACT_TOUCH_P ? 0 : (p - CONTACT_TOUCH_P) / (1 - CONTACT_TOUCH_P);
  const s = Math.sqrt(eqP);
  const N = spatial.u.length;

  // Flat pre-contact reference levels (vacuum-aligned around 0 eV)
  // Left P-Si: E_i = 0, E_c = +Eg/2, E_v = -Eg/2, E_F,L = -Eg/2 + efRelEvLeft
  // Or Left Metal: E_F,L = 0
  const leftFermiPre = stage === 'ms' ? 0 : -Eg / 2 + efRelEvLeft;
  // Right N-Si: E_F,R = leftFermiPre + Vd
  const rightFermiPre = leftFermiPre + Vd;

  const rho_Ccm3: number[] = [];
  const Efield_Vcm: number[] = [];
  const psi_V: number[] = [];
  const ec_eV: number[] = [];
  const ev_eV: number[] = [];
  const ei_eV: number[] = [];
  const efn_eV: number[] = [];
  const efp_eV: number[] = [];
  const n_cm3: number[] = [];
  const p_cm3: number[] = [];

  for (let i = 0; i < N; i++) {
    const ui = spatial.u[i];
    const isRight = ui >= 0;

    // Pre-contact flat bands (vacuum aligned)
    let ecFlat: number;
    let evFlat: number;
    let eiFlat: number;
    let efFlat: number;
    if (stage === 'ms') {
      if (!isRight) {
        ecFlat = -0.8;
        evFlat = -2.4;
        eiFlat = -1.2;
        efFlat = 0;
      } else {
        ecFlat = rightFermiPre + ecRelEfRight;
        evFlat = ecFlat - Eg;
        eiFlat = ecFlat - Eg / 2 + eiOffset_eV;
        efFlat = rightFermiPre;
      }
    } else {
      ecFlat = Eg / 2;
      evFlat = -Eg / 2;
      eiFlat = eiOffset_eV;
      efFlat = isRight ? rightFermiPre : leftFermiPre;
    }

    // Shift full-contact bands so left side stays close to leftFermiPre for continuous visual anchoring
    const fullShift = stage === 'pn' ? leftFermiPre - (spatial.efp_eV[0] ?? 0) : 0;
    const ecFull = spatial.ec_eV[i] + fullShift;
    const evFull = spatial.ev_eV[i] + fullShift;
    const eiFull = spatial.ei_eV[i] + fullShift;
    const efnFull = spatial.efn_eV[i] + fullShift;
    const efpFull = spatial.efp_eV[i] + fullShift;

    // Space charge & field emerge continuously from center outward with s = sqrt(eqP)
    const distFromInterface = Math.abs(ui);
    const activeWindow = eqP > 0 ? Math.max(0.02, s) : 0;
    const rhoScale = distFromInterface <= activeWindow ? s : 0;
    rho_Ccm3.push(spatial.rho_Ccm3[i] * rhoScale);
    Efield_Vcm.push(spatial.Efield_Vcm[i] * s);
    psi_V.push(spatial.psi_V[i] * eqP);

    ec_eV.push(ecFlat * (1 - eqP) + ecFull * eqP);
    ev_eV.push(evFlat * (1 - eqP) + evFull * eqP);
    ei_eV.push(eiFlat * (1 - eqP) + eiFull * eqP);
    efn_eV.push(efFlat * (1 - eqP) + efnFull * eqP);
    efp_eV.push(efFlat * (1 - eqP) + efpFull * eqP);

    // Carrier densities transition smoothly from separated uniform bulk to depleted junction
    const nFlat = isRight ? spatial.n_cm3[N - 1] : spatial.n_cm3[0];
    const pFlat = isRight ? spatial.p_cm3[N - 1] : spatial.p_cm3[0];
    n_cm3.push(Math.pow(Math.max(1e2, nFlat), 1 - eqP) * Math.pow(Math.max(1e2, spatial.n_cm3[i]), eqP));
    p_cm3.push(Math.pow(Math.max(1e2, pFlat), 1 - eqP) * Math.pow(Math.max(1e2, spatial.p_cm3[i]), eqP));
  }

  return {
    spatial: {
      ...spatial,
      rho_Ccm3,
      Efield_Vcm,
      psi_V,
      ec_eV,
      ev_eV,
      ei_eV,
      efn_eV,
      efp_eV,
      n_cm3,
      p_cm3,
    },
    contact: {
      progress: p,
      gapNorm,
      leftFermi_eV: efp_eV[0],
      rightFermi_eV: efn_eV[N - 1],
      isQuasiStaticSchematic: p < 0.999,
    },
  };
}
