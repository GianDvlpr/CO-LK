import { describe, expect, it } from "vitest";
import {
  DEFAULT_THEME,
  THEME_PALETTE_OPTIONS,
  THEME_TOKENS,
  normalizeThemePreference,
} from "@/modules/users/domain/user-theme";

describe("preferencias visuales por usuario", () => {
  it("conserva una combinación admitida", () => {
    expect(normalizeThemePreference("light", "pink")).toEqual({ mode: "light", palette: "pink" });
  });

  it("usa el tema predeterminado ante valores heredados o inválidos", () => {
    expect(normalizeThemePreference("contrast", "blue")).toEqual(DEFAULT_THEME);
    expect(normalizeThemePreference(null, undefined)).toEqual(DEFAULT_THEME);
  });

  it("define tokens para todas las paletas en ambos modos", () => {
    for (const option of THEME_PALETTE_OPTIONS) {
      expect(THEME_TOKENS[option.value].light.primary).toMatch(/^#/);
      expect(THEME_TOKENS[option.value].dark.primary).toMatch(/^#/);
    }
  });
});
