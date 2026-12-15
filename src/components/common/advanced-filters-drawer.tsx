"use client";

import { FilterOutlined } from "@ant-design/icons";
import { Button, Drawer, Space, Typography } from "antd";
import type { ReactNode } from "react";

export function AdvancedFiltersDrawer({ activeCount = 0, children, onClear, open, onOpenChange, title = "Filtro avanzado" }: {
  activeCount?: number;
  children: ReactNode;
  onClear: () => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
}) {
  return <div className="advanced-filter-trigger">
    <Button icon={<FilterOutlined />} onClick={() => onOpenChange(true)}>Filtro avanzado{activeCount ? ` (${activeCount})` : ""}</Button>
    <Drawer title={title} placement="right" width="min(400px, 100vw)" open={open} onClose={() => onOpenChange(false)} footer={<Space style={{ width: "100%", justifyContent: "space-between" }}><Button disabled={!activeCount} onClick={onClear}>Limpiar filtros</Button><Button type="primary" onClick={() => onOpenChange(false)}>Ver resultados</Button></Space>}>
      <Space direction="vertical" size="large" style={{ width: "100%" }}>{children}</Space>
    </Drawer>
  </div>;
}

export function AdvancedFilterField({ label, children }: { label: string; children: ReactNode }) {
  return <Space direction="vertical" size={6} style={{ width: "100%" }}><Typography.Text strong>{label}</Typography.Text>{children}</Space>;
}
