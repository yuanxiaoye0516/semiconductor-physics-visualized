export type SemanticColorRole =
  | 'electron' // Muted Ochre Gold
  | 'hole' // Muted Terracotta Clay
  | 'donor' // Muted Sage Celadon
  | 'acceptor' // Muted Dusty Plum
  | 'field' // Muted Slate Mist
  | 'fermi' // Muted Warm Parchment
  | 'lattice'; // Muted Stone Grey

export const DARK_ROLE_COLORS: Record<SemanticColorRole, string> = {
  electron: '#C89B54',
  hole: '#B86B58',
  donor: '#689886',
  acceptor: '#88769E',
  field: '#6E8E99',
  fermi: '#C2B295',
  lattice: '#706B63',
};

export const DARK_ROLE_HEX: Record<SemanticColorRole, number> = {
  electron: 0xc89b54,
  hole: 0xb86b58,
  donor: 0x689886,
  acceptor: 0x88769e,
  field: 0x6e8e99,
  fermi: 0xc2b295,
  lattice: 0x706b63,
};

export const LIGHT_ROLE_COLORS: Record<SemanticColorRole, string> = {
  electron: '#9E6E24',
  hole: '#9B4A38',
  donor: '#3E7360',
  acceptor: '#66547D',
  field: '#456975',
  fermi: '#6E5A3A',
  lattice: '#7A746A',
};

export const LIGHT_ROLE_HEX: Record<SemanticColorRole, number> = {
  electron: 0x9e6e24,
  hole: 0x9b4a38,
  donor: 0x3e7360,
  acceptor: 0x66547d,
  field: 0x456975,
  fermi: 0x6e5a3a,
  lattice: 0x7a746a,
};

// Default exports keep backward compatibility for non-theme-aware callers
export const ROLE_COLORS: Record<SemanticColorRole, string> = DARK_ROLE_COLORS;
export const ROLE_HEX: Record<SemanticColorRole, number> = DARK_ROLE_HEX;

export function getRoleColors(lampOn: boolean): Record<SemanticColorRole, string> {
  return lampOn ? LIGHT_ROLE_COLORS : DARK_ROLE_COLORS;
}

export function getRoleHex(lampOn: boolean): Record<SemanticColorRole, number> {
  return lampOn ? LIGHT_ROLE_HEX : DARK_ROLE_HEX;
}

export interface ThemeVisualTokens {
  lampOn: boolean;
  bgHex: number;
  bgCss: string;
  gridCenterHex: number;
  gridLineHex: number;
  inkCss: string;
  mutedCss: string;
  structHex: number;
  waferOpacity: number;
  emissiveScale: number;
}

export function getThemeTokens(lampOn: boolean): ThemeVisualTokens {
  return lampOn
    ? {
        lampOn: true,
        bgHex: 0xede8df,
        bgCss: '#EDE8DF',
        gridCenterHex: 0xcbc3b5,
        gridLineHex: 0xe0dad0,
        inkCss: '#262522',
        mutedCss: '#706B62',
        structHex: 0x4a463f,
        waferOpacity: 0.24,
        emissiveScale: 0.16,
      }
    : {
        lampOn: false,
        bgHex: 0x121316,
        bgCss: '#121316',
        gridCenterHex: 0x25272d,
        gridLineHex: 0x1a1c20,
        inkCss: '#DDD7CC',
        mutedCss: '#8A857B',
        structHex: 0xcfc8bc,
        waferOpacity: 0.34,
        emissiveScale: 0.42,
      };
}
