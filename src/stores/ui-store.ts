import { create } from "zustand";
import { persist } from "zustand/middleware";
import { DEFAULT_THEME, type ThemeMode, type ThemePalette, type ThemePreference } from "@/modules/users/domain/user-theme";

export type StoredWorkspaceTab = { key: string; href: string };

type UiState = {
  menuCollapsed: boolean;
  themeMode: ThemeMode;
  themePalette: ThemePalette;
  activeThemeUserId?: string;
  themesByUser: Record<string, ThemePreference>;
  workspaceTabsByUser: Record<string, StoredWorkspaceTab[]>;
  setMenuCollapsed: (collapsed: boolean) => void;
  activateUserTheme: (userId: string, preference: ThemePreference) => void;
  applyTheme: (preference: ThemePreference, userId?: string) => void;
  toggleTheme: (userId?: string) => void;
  setWorkspaceTabs: (userId: string, tabs: StoredWorkspaceTab[]) => void;
};

export const useUiStore = create<UiState>()(persist((set) => ({
  menuCollapsed: false,
  themeMode: DEFAULT_THEME.mode,
  themePalette: DEFAULT_THEME.palette,
  activeThemeUserId: undefined,
  themesByUser: {},
  workspaceTabsByUser: {},
  setMenuCollapsed: (menuCollapsed) => set({ menuCollapsed }),
  activateUserTheme: (userId, preference) => set((state) => ({
    activeThemeUserId: userId,
    themeMode: preference.mode,
    themePalette: preference.palette,
    themesByUser: { ...state.themesByUser, [userId]: preference },
  })),
  applyTheme: (preference, userId) => set((state) => ({
    themeMode: preference.mode,
    themePalette: preference.palette,
    themesByUser: userId ? { ...state.themesByUser, [userId]: preference } : state.themesByUser,
  })),
  toggleTheme: (userId) => set((state) => {
    const preference: ThemePreference = { mode: state.themeMode === "light" ? "dark" : "light", palette: state.themePalette };
    return {
      themeMode: preference.mode,
      themesByUser: userId ? { ...state.themesByUser, [userId]: preference } : state.themesByUser,
    };
  }),
  setWorkspaceTabs: (userId, tabs) => set((state) => ({ workspaceTabsByUser: { ...state.workspaceTabsByUser, [userId]: tabs } })),
}), {
  name: "lk-innovacion-ui",
  partialize: (state) => ({
    themeMode: state.themeMode,
    themePalette: state.themePalette,
    activeThemeUserId: state.activeThemeUserId,
    themesByUser: state.themesByUser,
    workspaceTabsByUser: state.workspaceTabsByUser,
  }),
}));
