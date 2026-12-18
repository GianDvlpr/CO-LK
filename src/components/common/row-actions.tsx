"use client";

import { MoreOutlined } from "@ant-design/icons";
import { Dropdown, Space, type MenuProps } from "antd";
import { Children, Fragment, isValidElement, type ReactElement, type ReactNode } from "react";
import { TableAction } from "@/components/common/table-action";

type ActionProps = {
  label?: ReactNode;
  icon?: ReactNode;
  type?: string;
  danger?: boolean;
  disabled?: boolean;
  loading?: boolean;
  href?: string;
  onClick?: (...args: never[]) => unknown;
};

type ActionElement = ReactElement<ActionProps>;

function flattenActions(children: ReactNode): ActionElement[] {
  const actions: ActionElement[] = [];
  for (const child of Children.toArray(children)) {
    if (!isValidElement(child)) continue;
    if (child.type === Fragment) {
      actions.push(...flattenActions((child.props as { children?: ReactNode }).children));
      continue;
    }
    actions.push(child as ActionElement);
  }
  return actions;
}

export function RowActions({ children, max = 3 }: { children: ReactNode; max?: number }) {
  const actions = flattenActions(children);
  if (actions.length <= max) return <Space size={2}>{actions}</Space>;

  const selected = new Set<number>();
  actions.forEach((action, index) => {
    if (selected.size < max && action.props.type === "primary") selected.add(index);
  });
  actions.forEach((_, index) => {
    if (selected.size < max && !selected.has(index)) selected.add(index);
  });

  const visible = actions.filter((_, index) => selected.has(index));
  const overflow = actions.filter((_, index) => !selected.has(index));
  const items: MenuProps["items"] = overflow.map((action, index) => {
    const { label, icon, danger, disabled, loading, href, onClick } = action.props;
    return {
      key: `${typeof label === "string" ? label : "action"}-${index}`,
      icon,
      danger,
      disabled: disabled || loading,
      label: href ? <a href={href}>{label}</a> : label,
      onClick: href ? undefined : () => {
        if (!disabled && !loading) (onClick as (() => void) | undefined)?.();
      },
    };
  });

  return <Space size={2}>
    {visible}
    {overflow.length ? <Dropdown trigger={["click"]} menu={{ items }}>
      <span style={{ display: "inline-flex" }}><TableAction label="Más acciones" tooltip="Más acciones" icon={<MoreOutlined />} /></span>
    </Dropdown> : null}
  </Space>;
}
