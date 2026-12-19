import { A_STAR_N, CHI_SI, EPS_SI, Q_E, thermalVoltage } from './constants';
import { solveEquilibriumCarriers } from './silicon';

export interface MSContactResult {
  phiM: number; // Metal work function (eV)
  phiS: number; // Semiconductor work function (eV)
  phiBn: number; // N-type Schottky barrier height q*phi_Bn (eV)
  phiBp: number; // P-type Schottky barrier height Eg - phi_Bn (eV)
  pinningS: number; // Fermi-level pinning factor S = d(phiBn)/d(phiM)
  Vd: number; // Built-in potential (V)
  Nd: number;
  V: number;
  W_um: number;
  Emax_kVcm: number;
  tunnelingFactor: number; // 0 (pure thermionic) -> 1 (ohmic field-emission tunneling)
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
 * Smoothly connects Schottky thermionic emission, heavy-doping tunneling ohmic contact,
 * and low-work-function accumulation ohmic contact.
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
  // Bardeen model interpolating Schottky-Mott (S=1) to strongly pinned interface (S->0, phi_0 = 0.72 eV)
  const phi0 = 0.72;
  const phiBn = Math.max(0.05, S * (phiM - CHI_SI) + (1 - S) * phi0);
  const phiBp = Math.max(0.05, Eg - phiBn);
  const Vd = phiBn - eq.ecRelEf; // >0 for rectifying Schottky, <=0 for accumulation ohmic

  // Characteristic tunneling energy E00 ~ (q*hbar/2)*sqrt(Nd/(m* eps_s)) ~ 1.85e-11 * sqrt(Nd) eV
  const E00 = 1.85e-11 * Math.sqrt(Math.max(1e14, Nd));
  // WKB barrier tunneling transmission scales as exp(-phiBn / (4 * E00)) when Nd rises above 1e18 cm^-3
  const tunnelingFactor = Math.min(
    1,
    Math.exp(-Math.max(0.1, phiBn) / Math.max(1e-3, 6.0 * E00)) * 2.2
  );

  let contactType: MSContactResult['contactType'] = 'schottky';
  if (Vd <= 0.03) {
    contactType = 'accumulation-ohmic';
  } else if (tunnelingFactor > 0.35 || Nd >= 5e18) {
    contactType = 'tunneling-ohmic';
  }

  const Veff = Vd > 0.03 ? Math.max(2 * Vt, Vd - V) : 0;
  const W_cm = Veff > 0 ? Math.sqrt((2 * EPS_SI * Veff) / (Q_E * Nd)) : 0;
  const W_um = W_cm * 1e4;
  const Emax_Vcm = W_cm > 0 ? -(Q_E * Nd * W_cm) / EPS_SI : 0;

  // Thermionic emission J_TE + field-emission ohmic conductance blend
  const Jte0 = A_STAR_N * T * T * Math.exp(-Math.max(0.05, phiBn) / Vt); // A/cm^2
  const G_ohmic = 2.5e3 * (Nd / 1e19) * (contactType === 'accumulation-ohmic' ? 2.5 : tunnelingFactor);

  const calcJ_mAcm2 = (vBias: number): number => {
    if (contactType === 'accumulation-ohmic') {
      // Pure linear ohmic I-V
      return vBias * 180 * 1e3;
    }
    const vCap = Math.min(vBias, Math.max(0.25, Vd + 0.08));
    const jTE = Jte0 * (Math.exp(Math.max(-35, Math.min(28, vCap / Vt))) - 1);
    const jTunnel = G_ohmic * vBias * (1 + 0.4 * Math.abs(vBias));
    const jTotal = (1 - 0.85 * tunnelingFactor) * jTE + tunnelingFactor * jTunnel;
    return jTotal * 1e3;
  };

  // Spatial axis: u in [-1, 0) is Metal, u in [0, 1] is n-Si
  const xHalfUm = Math.max(0.6, Math.min(5.0, W_um * 1.9 + 0.45));
  const xHalfCm = xHalfUm * 1e-4;

  const u: number[] = [];
  const xUm: number[] = [];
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

  // Reference: Metal Fermi level at 0 eV; under forward bias V (metal +, Si -), Si Fermi rises by +qV
  for (let i = 0; i < samples; i++) {
    const ui = -1 + (2 * i) / (samples - 1);
    const xu = ui * xHalfUm;
    const x_cm = ui * xHalfCm;
    u.push(ui);
    xUm.push(xu);

    if (ui < 0) {
      // Metal electron sea
      rho_Ccm3.push(0);
      Efield_Vcm.push(0);
      psi_V.push(0);
      ec_eV.push(-0.8);
      ev_eV.push(-2.4);
      ei_eV.push(-1.2);
      efn_eV.push(0);
      efp_eV.push(0);
      n_cm3.push(1e22);
      p_cm3.push(1e2);
    } else {
      let rho = 0;
      let E = 0;
      let psi = 0;
      if (Veff > 0 && x_cm <= W_cm) {
        rho = Q_E * Nd;
        const dx = W_cm - x_cm;
        E = -(Q_E * Nd * dx) / EPS_SI;
        psi = Veff - (Q_E * Nd * dx * dx) / (2 * EPS_SI);
      } else if (Veff > 0) {
        psi = Veff;
      } else {
        // Accumulation ohmic: slight downward band bending at interface
        const accDrop = Math.min(0.18, Math.abs(Vd)) * Math.exp(-x_cm / 0.04e-4);
        psi = -accDrop;
      }

      rho_Ccm3.push(rho);
      Efield_Vcm.push(E);
      psi_V.push(psi);

      // At interface x=0: Ec(0) = +phiBn (above E_Fm = 0)
      const ec0 = Vd > 0.03 ? phiBn : Math.max(0.02, eq.ecRelEf + Vd);
      const ec = ec0 - psi;
      const ev = ec - Eg;
      const ei = ec - Eg / 2 + (eq.efRelEi - (eq.Eg / 2 - eq.ecRelEf));

      ec_eV.push(ec);
      ev_eV.push(ev);
      ei_eV.push(ei);
      efn_eV.push(V); // Si quasi-Fermi shifts with bias V
      efp_eV.push(V);

      const nVal = Math.max(1e2, eq.Nc * Math.exp(Math.max(-35, Math.min(10, (V - ec) / Vt))));
      const pVal = Math.max(1e2, (eq.ni * eq.ni) / nVal);
      n_cm3.push(nVal);
      p_cm3.push(pVal);
    }
  }

  const ivSweep: { V: number; J_mAcm2: number }[] = [];
  for (let i = 0; i <= 80; i++) {
    const vb = -2.0 + (i / 80) * 2.8;
    ivSweep.push({ V: vb, J_mAcm2: calcJ_mAcm2(vb) });
  }

  return {
    phiM,
    phiS,
    phiBn,
    phiBp,
    pinningS: S,
    Vd,
    Nd,
    V,
    W_um,
    Emax_kVcm: Emax_Vcm / 1e3,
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
