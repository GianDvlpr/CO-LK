export const THEME_MODES = ["light", "dark"] as const;
export const THEME_PALETTES = ["green", "purple", "pink", "violet"] as const;

export type ThemeMode = (typeof THEME_MODES)[number];
export type ThemePalette = (typeof THEME_PALETTES)[number];
export type ThemePreference = { mode: ThemeMode; palette: ThemePalette };

export const DEFAULT_THEME: ThemePreference = { mode: "dark", palette: "green" };

export const THEME_PALETTE_OPTIONS: ReadonlyArray<{ value: ThemePalette; label: string; swatch: string }> = [
  { value: "green", label: "Verde y negro", swatch: "#55b58d" },
  { value: "purple", label: "Morado y negro", swatch: "#c084fc" },
  { value: "pink", label: "Rosado y negro", swatch: "#f472b6" },
  { value: "violet", label: "Violeta y negro", swatch: "#9f8cff" },
];

export const THEME_TOKENS: Record<ThemePalette, Record<ThemeMode, { primary: string; layout: string; container: string; border: string }>> = {
  green: {
    light: { primary: "#1d6f55", layout: "#f3f6f4", container: "#ffffff", border: "#dce6e1" },
    dark: { primary: "#55b58d", layout: "#0b100d", container: "#151d19", border: "#2b3b33" },
  },
  purple: {
    light: { primary: "#7e22ce", layout: "#f8f5fb", container: "#ffffff", border: "#e7dcef" },
    dark: { primary: "#c084fc", layout: "#0d0911", container: "#19121f", border: "#3d2b48" },
  },
  pink: {
    light: { primary: "#be185d", layout: "#fcf5f8", container: "#ffffff", border: "#efdce5" },
    dark: { primary: "#f472b6", layout: "#11090d", container: "#1d1218", border: "#472737" },
  },
  violet: {
    light: { primary: "#5b4bdb", layout: "#f6f5fc", container: "#ffffff", border: "#e0def1" },
    dark: { primary: "#9f8cff", layout: "#0b0a13", container: "#161522", border: "#35324d" },
  },
};

export function isThemeMode(value: unknown): value is ThemeMode {
  return typeof value === "string" && THEME_MODES.includes(value as ThemeMode);
}

export function isThemePalette(value: unknown): value is ThemePalette {
  return typeof value === "string" && THEME_PALETTES.includes(value as ThemePalette);
}

export function normalizeThemePreference(mode: unknown, palette: unknown): ThemePreference {
  return {
    mode: isThemeMode(mode) ? mode : DEFAULT_THEME.mode,
    palette: isThemePalette(palette) ? palette : DEFAULT_THEME.palette,
  };
}
