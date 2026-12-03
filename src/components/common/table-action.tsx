"use client";

import { Button, Tooltip } from "antd";
import type { ComponentPropsWithRef, ReactNode } from "react";

type TableActionProps = Omit<ComponentPropsWithRef<typeof Button>, "children" | "aria-label" | "title"> & {
  label: string;
  tooltip?: ReactNode;
};

export function TableAction({ label, tooltip, size = "small", ...buttonProps }: TableActionProps) {
  return (
    <Tooltip title={tooltip ?? label} trigger={["hover", "focus"]}>
      <span style={{ display: "inline-flex" }}>
        <Button {...buttonProps} size={size} aria-label={label} />
      </span>
    </Tooltip>
  );
}
