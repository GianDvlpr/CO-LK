"use client";

import { Tag as AntTag } from "antd";
import type { ComponentProps } from "react";

type SemanticTone = "success" | "warning" | "danger" | "info" | "accent" | "teal" | "neutral";

const toneByColor: Record<string, SemanticTone> = {
  success: "success",
  green: "success",
  warning: "warning",
  gold: "warning",
  orange: "warning",
  danger: "danger",
  error: "danger",
  red: "danger",
  volcano: "danger",
  magenta: "danger",
  info: "info",
  blue: "info",
  geekblue: "info",
  cyan: "teal",
  teal: "teal",
  processing: "info",
  accent: "accent",
  purple: "accent",
  violet: "accent",
  pink: "accent",
  neutral: "neutral",
  default: "neutral",
};

function isDirectColor(value: string) {
  return /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value.trim());
}

type SemanticTagProps = Omit<ComponentProps<typeof AntTag>, "color"> & {
  color?: string;
  tone?: SemanticTone;
};

export function SemanticTag({ color, tone, className, style, ...props }: SemanticTagProps) {
  if (!tone && color && isDirectColor(color)) {
    return <AntTag
      {...props}
      style={{
        ...style,
        color,
        background: `color-mix(in srgb, ${color} 16%, var(--surface))`,
        borderColor: `color-mix(in srgb, ${color} 38%, transparent)`,
      }}
      className={["semantic-tag", "semantic-tag-custom", className].filter(Boolean).join(" ")}
    />;
  }
  const resolved = tone ?? (color ? toneByColor[color.toLowerCase()] : undefined) ?? "neutral";
  return <AntTag {...props} style={style} className={["semantic-tag", `semantic-tag-${resolved}`, className].filter(Boolean).join(" ")} />;
}
