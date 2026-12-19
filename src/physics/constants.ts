/**
 * Fundamental physical constants and Silicon / SiO2 parameters in standard
 * CGS-cm semiconductor device physics units (cm, s, V, C, eV, F, K).
 */
export const Q_E = 1.602176634e-19; // Elementary charge (C)
export const K_B_EV = 8.617333262e-5; // Boltzmann constant (eV/K)
export const K_B_J = 1.380649e-23; // Boltzmann constant (J/K)
export const EPS_0 = 8.854187817e-14; // Vacuum permittivity (F/cm)
export const EPS_SI_REL = 11.7;
export const EPS_OX_REL = 3.9;
export const EPS_SI = EPS_0 * EPS_SI_REL; // Silicon permittivity (~1.0359e-12 F/cm)
export const EPS_OX = EPS_0 * EPS_OX_REL; // SiO2 permittivity (~3.4531e-13 F/cm)
export const CHI_SI = 4.05; // Silicon electron affinity (eV)
export const A_SI_ANGSTROM = 5.431; // Silicon diamond lattice constant (Å)
export const A_STAR_N = 110.0; // Effective Richardson constant for electrons in Si (A/(cm^2 K^2))

export function thermalVoltage(T: number): number {
  return K_B_EV * T; // k_B * T / q in Volts
}
