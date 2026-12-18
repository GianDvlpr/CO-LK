"use client";

import { Tag as AntTag } from "antd";
import type { ComponentProps } from "react";

type SemanticTone = "success" | "warning" | "danger" | "info" | "accent" | "neutral";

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
  cyan: "info",
  processing: "info",
  accent: "accent",
  purple: "accent",
  violet: "accent",
  pink: "accent",
  neutral: "neutral",
  default: "neutral",
};

type SemanticTagProps = Omit<ComponentProps<typeof AntTag>, "color"> & {
  color?: string;
  tone?: SemanticTone;
};

export function SemanticTag({ color, tone, className, ...props }: SemanticTagProps) {
  const resolved = tone ?? (color ? toneByColor[color.toLowerCase()] : undefined) ?? "neutral";
  return <AntTag {...props} className={["semantic-tag", `semantic-tag-${resolved}`, className].filter(Boolean).join(" ")} />;
}
