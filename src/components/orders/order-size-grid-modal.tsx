"use client";

import { InputNumber, Typography } from "antd";
import { AppModal as Modal } from "@/components/common/app-modal";
import { useRef, useState } from "react";

export type SizeGridRow = {
  variantId: string;
  sku: string;
  sizeCode: string;
  quantity: number;
  unitPrice: number;
};

export function OrderSizeGridModal({ open, title, rows, onCancel, onOk }: {
  open: boolean;
  title: string;
  rows: SizeGridRow[];
  onCancel: () => void;
  onOk: (rows: SizeGridRow[]) => void;
}) {
  const [editing, setEditing] = useState<SizeGridRow[]>([]);
  const [lastOpen, setLastOpen] = useState(open);
  const quantityInputs = useRef<({ focus: () => void } | null)[]>([]);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) setEditing(rows);
  }

  function updateRow(index: number, key: "quantity" | "unitPrice", value: number) {
    setEditing((current) => current.map((row, rowIndex) => (rowIndex === index ? { ...row, [key]: value } : row)));
  }

  return <Modal
    className="compact-form-modal"
    title={title}
    open={open}
    onCancel={onCancel}
    onOk={() => onOk(editing)}
    okText="Agregar al pedido"
    cancelText="Cancelar"
    width={860}
    destroyOnHidden
  >
    <div className="size-grid-modal">
      {editing.map((row, index) => <div key={row.variantId} className="size-grid-cell">
        <strong className="size-grid-size">Talla {row.sizeCode}</strong>
        <Typography.Text type="secondary" ellipsis={{ tooltip: row.sku }} className="size-grid-sku">{row.sku}</Typography.Text>
        <InputNumber min={0} precision={0} value={row.quantity || undefined} onChange={(value) => updateRow(index, "quantity", value ?? 0)} onPressEnter={() => quantityInputs.current[index + 1]?.focus()} ref={(node) => { quantityInputs.current[index] = node; }} placeholder="0" aria-label={`Cantidad talla ${row.sizeCode}`} style={{ width: "100%" }} />
        <InputNumber min={0} precision={5} step={0.00001} prefix="S/" value={row.unitPrice} onChange={(value) => updateRow(index, "unitPrice", value ?? 0)} aria-label={`Precio unitario talla ${row.sizeCode}`} style={{ width: "100%" }} />
      </div>)}
    </div>
  </Modal>;
}
