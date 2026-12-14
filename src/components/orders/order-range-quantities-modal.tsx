"use client";

import { InputNumber, Modal, Space, Typography } from "antd";
import { useState } from "react";

export type RangeQuantityRow = {
  variantId: string;
  sku: string;
  sizeCode: string;
  quantity: number;
  unitPrice: number;
  disabled: boolean;
};

export function OrderRangeQuantitiesModal({ open, rows, onCancel, onOk }: {
  open: boolean;
  rows: RangeQuantityRow[];
  onCancel: () => void;
  onOk: (rows: RangeQuantityRow[]) => void;
}) {
  const [editing, setEditing] = useState<RangeQuantityRow[]>([]);
  const [lastOpen, setLastOpen] = useState(open);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) setEditing(rows);
  }

  function updateRow(index: number, key: "quantity" | "unitPrice", value: number) {
    setEditing((current) => current.map((row, rowIndex) => (rowIndex === index ? { ...row, [key]: value } : row)));
  }

  return <Modal
    className="compact-form-modal"
    title="Cantidades por talla"
    open={open}
    onCancel={onCancel}
    onOk={() => onOk(editing)}
    okText="Agregar al pedido"
    cancelText="Cancelar"
    width={560}
    destroyOnHidden
  >
    <Space direction="vertical" size="small" style={{ width: "100%" }}>
      {editing.map((row, index) => <div key={row.variantId} className="range-quantity-row">
        <div className="range-quantity-size">
          <strong>Talla {row.sizeCode}</strong>
          <Typography.Text type="secondary">{row.sku}</Typography.Text>
        </div>
        <InputNumber disabled={row.disabled} min={0} precision={3} value={row.quantity} onChange={(value) => updateRow(index, "quantity", value ?? 0)} placeholder="0" aria-label={`Cantidad talla ${row.sizeCode}`} style={{ width: 110 }} />
        <InputNumber disabled={row.disabled} min={0} precision={5} step={0.00001} prefix="S/" value={row.unitPrice} onChange={(value) => updateRow(index, "unitPrice", value ?? 0)} aria-label={`Precio unitario talla ${row.sizeCode}`} style={{ width: 150 }} />
      </div>)}
    </Space>
  </Modal>;
}
