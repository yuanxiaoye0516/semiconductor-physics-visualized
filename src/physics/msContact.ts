import { A_STAR_N, CHI_SI, EPS_SI, Q_E, thermalVoltage } from './constants';
import { solveEquilibriumCarriers } from './silicon';

export interface MSContactResult {
  phiM: number; // Metal work function (eV)
  phiS: number; // Semiconductor work function (eV)
  phiBnIdeal: number; // Ideal Schottky-Mott barrier phi_m - chi_Si (V / eV)
  phiBn: number; // Pinned N-type Schottky barrier height phi_Bn (V / eV)
  phiBp: number; // P-type Schottky barrier height Eg/q - phi_Bn (exact complementarity!)
  pinningS: number; // Fermi-level pinning factor S = d(phiBn)/d(phiM)
  Vd: number; // Built-in potential phi_Bn - (E_c - E_F)/q (V); <0 => accumulation
  Vbi: number; // Explicit alias for built-in potential V_bi (avoid confusion with drain voltage V_DS)
  Vn: number; // (E_c,bulk - E_F)/q (V / eV)
  bending_V: number; // Actual silicon band-edge drop E_c(0+) - E_c,bulk (V); equals V_bi - V in depletion, 0 at flatband, <0 in accumulation
  chiSi: number; // Silicon electron affinity (eV)
  depletionApproxValid: boolean; // true when Schottky depletion model V_bi > 0 and V_bi - V >= 2*V_t
  zeroBiasEc_eV: number[]; // Zero-bias conduction-band reference curve on the identical spatial grid (eV)
  Nd: number;
  V: number;
  W_um: number;
  Emax_kVcm: number;
  E00_meV: number; // Characteristic tunneling energy E_00 (meV)
  E00OverKT: number; // E_00 / (k_B T) determines TE (<0.5) / TFE (0.5..5) / FE (>5)
  transportMechanism: 'TE' | 'TFE' | 'FE' | 'accumulation';
  tunnelingFactor: number; // 0 (pure thermionic) -> 1 (field-emission tunneling)
  contactType: 'schottky' | 'tunneling-ohmic' | 'accumulation-ohmic';
  J_mAcm2: number;
  u: number[];
  xUm: number[];
  rho_Ccm3: number[];
  Efield_Vcm: number[];
  psi_V: number[];
  ec_eV: number[];
  ev_eV: number[];
  ei_eV: number[];
  efn_eV: number[];
  efp_eV: number[];
  n_cm3: number[];
  p_cm3: number[];
  ivSweep: { V: number; J_mAcm2: number }[];
}

/**
 * Metal - n-type Silicon contact solver.
 * References: Liu Enke 8th Ed. Ch. 7 (§7.1–7.3, p. 189–196); Meng Qingju 2nd Ed. Ch. 4 §4.1 (p. 155).
 *
 * Key invariants:
 *  - Distinguishes ideal Schottky-Mott barrier, Bardeen pinned barrier, and built-in potential V_D
 *  - Exact complementarity: phi_Bn + phi_Bp === E_g / q (no independent 0.05 V floor!)
 *  - Accumulation contact (phi_m < phi_s, V_D < 0): psi(0) > 0, E_c bends DOWNWARD, n(0) > N_D
 *  - Transport regime determined jointly by E_00 / (k_B T) and barrier height phi_Bn
 */
export function solveMSContact(
  phiM: number,
  Nd: number,
  T: number,
  V: number,
  samples = 141,
  pinningS = 1.0
): MSContactResult {
  const eq = solveEquilibriumCarriers(Nd, 0, T);
  const Vt = thermalVoltage(T);
  const Eg = eq.Eg;
  const phiS = CHI_SI + eq.ecRelEf;
  const S = Math.max(0.05, Math.min(1.0, pinningS));
  const phi0 = 0.72; // charge-neutrality pinning level below E_c (V / eV)

  const phiBnIdeal = phiM - CHI_SI;
  // Exact linear Bardeen interpolation; NO independent clamping that breaks complementarity!
  const phiBn = S * phiBnIdeal + (1 - S) * phi0;
  const phiBp = Eg - phiBn; // Guaranteed: phiBn + phiBp === Eg identically
  const Vn = eq.ecRelEf;
  const Vd = phiBn - Vn; // >0 depletion/rectifying, ~0 flatband, <0 accumulation
  const Vbi = Vd;

  // Characteristic tunneling energy E_00 = (q hbar / 2) * sqrt(Nd / (m* eps_s)) ~ 1.85e-11 * sqrt(Nd) eV
  const E00_eV = 1.85e-11 * Math.sqrt(Math.max(1e14, Nd));
  const E00OverKT = E00_eV / Math.max(1e-4, Vt);

  // WKB barrier tunneling transmission depends jointly on BOTH phi_Bn and E_00/kT (Padovani-Stratton)
  const effBarrier = Math.max(0.02, phiBn);
  const tunnelingFactor =
    Vd <= 0.02
      ? 1.0
      : Math.min(1, Math.exp(-effBarrier / Math.max(1e-3, 8.0 * E00_eV)) * Math.min(1.6, E00OverKT / 1.45));

  let transportMechanism: MSContactResult['transportMechanism'];
  let contactType: MSContactResult['contactType'];
  if (Vd <= 1e-4) {
    transportMechanism = 'accumulation';
    contactType = 'accumulation-ohmic';
  } else if (E00OverKT >= 1.8 && tunnelingFactor > 0.35) {
    transportMechanism = 'FE';
    contactType = 'tunneling-ohmic';
  } else if (E00OverKT >= 0.45) {
    transportMechanism = 'TFE';
    contactType = 'schottky';
  } else {
    transportMechanism = 'TE';
    contactType = 'schottky';
  }

  const rawDrop = Vd > 1e-4 ? Vd - V : 0;
  const depletionApproxValid = Vd > 1e-4 && rawDrop >= 2 * Vt;
  const Veff = Vd > 1e-4 ? Math.max(0, rawDrop) : 0;
  const W0_cm = Vd > 1e-4 ? Math.sqrt((2 * EPS_SI * Vd) / (Q_E * Nd)) : 0;
  const W_cm = Veff > 0 ? Math.sqrt((2 * EPS_SI * Veff) / (Q_E * Nd)) : 0;
  const W_um = W_cm * 1e4;
  const Emax_Vcm = W_cm > 0 ? -(Q_E * Nd * W_cm) / EPS_SI : 0;

  // Thermionic emission J_TE + tunneling conductance (only active when barrier is thin!)
  const Jte0 = A_STAR_N * T * T * Math.exp(-Math.max(0.02, phiBn) / Vt); // A/cm^2
  const G_ohmic = 2.5e3 * (Nd / 1e19) * (contactType === 'accumulation-ohmic' ? 2.5 : tunnelingFactor);

  const calcJ_mAcm2 = (vBias: number): number => {
    if (contactType === 'accumulation-ohmic') {
      return vBias * 180 * 1e3;
    }
    const vCap = Math.min(vBias, Math.max(0.25, Vd + 0.08));
    const jTE = Jte0 * Math.expm1(Math.max(-60, Math.min(60, vCap / Vt)));
    const jTunnel = G_ohmic * vBias * (1 + 0.3 * Math.abs(vBias));
    const jTotal =
      contactType === 'tunneling-ohmic'
        ? (1 - 0.85 * tunnelingFactor) * jTE + tunnelingFactor * jTunnel
        : jTE + 0.05 * tunnelingFactor * jTunnel;
    return jTotal * 1e3;
  };

  // Spatial axis: u in [-1, 0) is Metal, u in [0, 1] is n-Si (anchored to max(W, W0) so zero-bias reference aligns!)
  const W0_um = W0_cm * 1e4;
  const xHalfUm = Math.max(0.6, Math.min(5.0, Math.max(W_um, W0_um) * 1.9 + 0.45));
  const xHalfCm = xHalfUm * 1e-4;

  const u: number[] = [];
  const xUm: number[] = [];
  const rho_Ccm3: number[] = [];
  const Efield_Vcm: number[] = [];
  const psi_V: number[] = [];
  const ec_eV: number[] = [];
  const zeroBiasEc_eV: number[] = [];
  const ev_eV: number[] = [];
  const ei_eV: number[] = [];
  const efn_eV: number[] = [];
  const efp_eV: number[] = [];
  const n_cm3: number[] = [];
  const p_cm3: number[] = [];
  let siInterfaceIdx = -1;

  for (let i = 0; i < samples; i++) {
    const ui = -1 + (2 * i) / (samples - 1);
    const xu = ui * xHalfUm;
    const x_cm = ui * xHalfCm;
    u.push(ui);
    xUm.push(xu);

    if (ui < 0) {
      rho_Ccm3.push(0);
      Efield_Vcm.push(0);
      psi_V.push(0);
      ec_eV.push(-0.8);
      zeroBiasEc_eV.push(-0.8);
      ev_eV.push(-2.4);
      ei_eV.push(-1.2);
      efn_eV.push(0);
      efp_eV.push(0);
      n_cm3.push(1e22);
      p_cm3.push(1e2);
    } else {
      if (siInterfaceIdx < 0) siInterfaceIdx = i;
      let rho = 0;
      let E = 0;
      let psi = 0;
      let ec = 0;
      let ec0 = 0;

      if (Vd > 1e-4) {
        // Zero-bias conduction-band reference on the exact same spatial grid
        let psi0 = Vd;
        if (x_cm <= W0_cm) {
          const dx0 = W0_cm - x_cm;
          psi0 = Vd - (Q_E * Nd * dx0 * dx0) / (2 * EPS_SI);
        }
        ec0 = phiBn - psi0;

        if (rawDrop > 1e-6) {
          // Depletion / Schottky contact: E_c(0+) = phi_Bn, bends UP toward interface (psi(0) = 0, psi(inf) = V_bi - V)
          if (x_cm <= W_cm) {
            rho = Q_E * Nd;
            const dx = W_cm - x_cm;
            E = -(Q_E * Nd * dx) / EPS_SI;
            psi = Veff - (Q_E * Nd * dx * dx) / (2 * EPS_SI);
          } else {
            psi = Veff;
          }
          ec = phiBn - psi;
        } else if (Math.abs(rawDrop) <= 1e-6) {
          // Exact flatband condition V === V_bi: bending collapses cleanly to 0
          rho = 0;
          E = 0;
          psi = 0;
          ec = Vn + V;
        } else {
          // Forward bias beyond flatband: mild downward accumulation bending (flagged out of depletion approximation)
          const Lacc = Math.max(2e-7, 0.04e-4);
          const accAmp = Math.min(0.22, -rawDrop);
          const expDecay = Math.exp(-x_cm / Lacc);
          psi = accAmp * expDecay;
          E = psi / Lacc;
          rho = -(EPS_SI * E) / Lacc;
          ec = (Vn + V) - psi;
        }
      } else if (Math.abs(Vd) <= 1e-4) {
        ec0 = Vn;
        ec = Vn + V;
      } else {
        // Accumulation contact (phi_m < phi_s, V_bi < 0):
        const Lacc = Math.max(2e-7, 0.04e-4);
        const accAmp = Math.min(0.22, Math.abs(Vd));
        const expDecay = Math.exp(-x_cm / Lacc);
        const psiAcc = accAmp * expDecay;
        ec0 = Vn - psiAcc;
        psi = psiAcc;
        E = psi / Lacc; // E = -dpsi/dx > 0
        rho = -(EPS_SI * E) / Lacc; // rho = eps * dE/dx < 0 (excess electrons!)
        ec = (Vn + V) - psi;
      }

      rho_Ccm3.push(rho);
      Efield_Vcm.push(E);
      psi_V.push(psi);

      const ev = ec - Eg;
      const ei = ec - Eg / 2 + eq.ei_eV;
      ec_eV.push(ec);
      zeroBiasEc_eV.push(ec0);
      ev_eV.push(ev);
      ei_eV.push(ei);
      efn_eV.push(V);
      efp_eV.push(V);

      const nVal = Math.max(1e2, eq.Nc * Math.exp(Math.max(-60, Math.min(10, (V - ec) / Vt))));
      const pVal = Math.max(1e2, (eq.ni * eq.ni) / nVal);
      n_cm3.push(nVal);
      p_cm3.push(pVal);
    }
  }

  const bending_V = siInterfaceIdx >= 0 ? ec_eV[siInterfaceIdx] - ec_eV[samples - 1] : 0;

  const ivSweep: { V: number; J_mAcm2: number }[] = [];
  for (let i = 0; i <= 80; i++) {
    const vb = -2.0 + (i / 80) * 2.8;
    ivSweep.push({ V: vb, J_mAcm2: calcJ_mAcm2(vb) });
  }

  return {
    phiM,
    phiS,
    phiBnIdeal,
    phiBn,
    phiBp,
    pinningS: S,
    Vd,
    Vbi,
    Vn,
    bending_V,
    chiSi: CHI_SI,
    depletionApproxValid,
    zeroBiasEc_eV,
    Nd,
    V,
    W_um,
    Emax_kVcm: Emax_Vcm / 1e3,
    E00_meV: E00_eV * 1e3,
    E00OverKT,
    transportMechanism,
    tunnelingFactor,
    contactType,
    J_mAcm2: calcJ_mAcm2(V),
    u,
    xUm,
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
    ivSweep,
  };
}
