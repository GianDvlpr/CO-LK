"use client";

import { BgColorsOutlined, CheckOutlined, MoonOutlined, SunOutlined } from "@ant-design/icons";
import { Button, Dropdown, Tooltip } from "antd";
import type { MenuProps } from "antd";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  THEME_PALETTE_OPTIONS,
  type ThemeMode,
  type ThemePalette,
  type ThemePreference,
} from "@/modules/users/domain/user-theme";
import { useUiStore } from "@/stores/ui-store";

type ThemeToggleProps = {
  userId?: string;
  initialMode?: ThemeMode;
  initialPalette?: ThemePalette;
};

function PaletteLabel({ color, children, selected }: { color: string; children: React.ReactNode; selected: boolean }) {
  return <span className="theme-palette-label">
    <span className="theme-palette-swatch" style={{ background: color }} aria-hidden="true" />
    <span>{children}</span>
    {selected ? <CheckOutlined aria-hidden="true" /> : null}
  </span>;
}

export function ThemeToggle({ userId, initialMode, initialPalette }: ThemeToggleProps) {
  const mode = useUiStore((state) => state.themeMode);
  const palette = useUiStore((state) => state.themePalette);
  const activateUserTheme = useUiStore((state) => state.activateUserTheme);
  const applyTheme = useUiStore((state) => state.applyTheme);
  const toggle = useUiStore((state) => state.toggleTheme);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (userId && initialMode && initialPalette) activateUserTheme(userId, { mode: initialMode, palette: initialPalette });
  }, [activateUserTheme, initialMode, initialPalette, userId]);

  if (!userId) {
    const next = mode === "dark" ? "claro" : "oscuro";
    return <Tooltip title={`Activar modo ${next}`}>
      <Button type="text" aria-label={`Activar modo ${next}`} icon={mode === "dark" ? <SunOutlined /> : <MoonOutlined />} onClick={() => toggle()} />
    </Tooltip>;
  }

  const savePreference = async (preference: ThemePreference) => {
    if (saving || (preference.mode === mode && preference.palette === palette)) return;
    const previous: ThemePreference = { mode, palette };
    applyTheme(preference, userId);
    setSaving(true);
    try {
      const response = await fetch("/api/v1/auth/preferences", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ themeMode: preference.mode, themePalette: preference.palette }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error?.message ?? "No se pudo guardar el tema.");
      toast.success("Tema personal guardado.");
    } catch (error) {
      applyTheme(previous, userId);
      toast.error(error instanceof Error ? error.message : "No se pudo guardar el tema.");
    } finally {
      setSaving(false);
    }
  };

  const items: MenuProps["items"] = [
    {
      type: "group",
      label: "Apariencia",
      children: [
        { key: "mode:light", icon: mode === "light" ? <CheckOutlined /> : <SunOutlined />, label: "Modo claro" },
        { key: "mode:dark", icon: mode === "dark" ? <CheckOutlined /> : <MoonOutlined />, label: "Modo oscuro" },
      ],
    },
    { type: "divider" },
    {
      type: "group",
      label: "Color principal",
      children: THEME_PALETTE_OPTIONS.map((option) => ({
        key: `palette:${option.value}`,
        label: <PaletteLabel color={option.swatch} selected={palette === option.value}>{option.label}</PaletteLabel>,
      })),
    },
  ];

  const onMenuClick: MenuProps["onClick"] = ({ key }) => {
    const [kind, value] = key.split(":") as ["mode" | "palette", string];
    if (kind === "mode") void savePreference({ mode: value as ThemeMode, palette });
    else void savePreference({ mode, palette: value as ThemePalette });
  };

  return <Dropdown menu={{ items, onClick: onMenuClick }} trigger={["click"]} placement="bottomRight">
    <Tooltip title="Personalizar tema">
      <Button type="text" loading={saving} aria-label="Personalizar tema" icon={<BgColorsOutlined />} />
    </Tooltip>
  </Dropdown>;
}
