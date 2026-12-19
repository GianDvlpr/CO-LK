"use client";

import { DeleteOutlined, PlusOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Empty, Select, Space } from "antd";
import { AppModal as Modal } from "@/components/common/app-modal";
import type { ColumnsType } from "antd/es/table";
import { useState } from "react";
import { toast } from "sonner";
import { apiJson } from "@/components/common/quick-create/api";
import { ResponsiveTable as Table } from "@/components/common/responsive-table";
import { TableAction } from "@/components/common/table-action";
import { matchesSearch } from "@/components/common/table-search";
import type { ProductColor, ProductOptions, ProductSize } from "@/components/products/product-variant-fields";
import { sizeGroupLabel, sizeGroupOptions, type FootwearSizeGroup } from "@/modules/products/domain/size-groups";
import { ProductOptionCreateModal, type ProductOptionType } from "./product-option-create-modal";

export function ProductOptionsCatalog({ type, canManage, search }: { type: ProductOptionType; canManage: boolean; search: string }) {
  const [open, setOpen] = useState(false);
  const [group, setGroup] = useState<FootwearSizeGroup>("MEN");
  const queryClient = useQueryClient();
  const options = useQuery({
    queryKey: ["product-options", "catalog"],
    queryFn: () => apiJson<Pick<ProductOptions, "sizes" | "colors" | "plantTypes">>("/api/v1/catalogs/product-options"),
  });
  const deleteSize = useMutation({
    mutationFn: (id: string) => apiJson(`/api/v1/catalogs/product-options/sizes/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["product-options"] });
      toast.success("Talla eliminada.");
    },
    onError: (error) => toast.error(error.message),
  });
  const sizes = options.data?.sizes.filter((size) => size.group === group && matchesSearch(search, size.code, size.name)) ?? [];
  const colors = options.data?.colors.filter((color) => matchesSearch(search, color.code, color.name, color.hex)) ?? [];
  const plantTypes = options.data?.plantTypes?.filter(({ name }) => matchesSearch(search, name)) ?? [];

  const sizeColumns: ColumnsType<ProductSize> = [
    { title: "Código", dataIndex: "code", width: 140, render: (code: string) => <strong>{code}</strong> },
    { title: "Talla", dataIndex: "name", width: 100 },
    { title: "Grupo", render: (_, row) => sizeGroupLabel(row.group) },
    ...(canManage ? [{
      title: "Acciones", width: 100, render: (_: unknown, size: ProductSize) => {
        const used = (size._count?.variants ?? 0) > 0;
        return <TableAction label={`Eliminar talla ${size.code}`} tooltip={used ? "La talla ya se usa en una variante" : `Eliminar talla ${size.code}`}
          disabled={used} loading={deleteSize.isPending && deleteSize.variables === size.id} danger icon={<DeleteOutlined />}
          onClick={() => Modal.confirm({
            title: `¿Eliminar la talla ${size.code}?`, okText: "Eliminar", cancelText: "Cancelar", okButtonProps: { danger: true },
            onOk: () => deleteSize.mutateAsync(size.id),
          })} />;
      },
    }] : []),
  ];
  const colorColumns: ColumnsType<ProductColor> = [
    { title: "Código", dataIndex: "code", width: 140, render: (code: string) => <strong>{code}</strong> },
    { title: "Nombre", dataIndex: "name" },
    { title: "Hexadecimal", width: 160, render: (_, color) => color.hex ? <Space>
      <span aria-hidden="true" style={{ width: 14, height: 14, borderRadius: "50%", background: color.hex, border: "1px solid #bbb" }} />
      {color.hex}
    </Space> : "—" },
  ];

  return <>
    <Space wrap style={{ marginBottom: 12 }}>
      {type === "SIZE" ? <Select aria-label="Grupo de tallas" value={group} onChange={setGroup} options={sizeGroupOptions} style={{ width: 180 }} /> : null}
      {canManage ? <Button type="primary" icon={<PlusOutlined />} onClick={() => setOpen(true)}>{type === "SIZE" ? "Nueva talla" : type === "COLOR" ? "Nuevo color" : "Nuevo tipo de planta"}</Button> : null}
    </Space>
    {options.error ? <Alert type="error" showIcon message={options.error.message} style={{ marginBottom: 12 }} /> : null}
    {type === "SIZE" ? <Table rowKey="id" columns={sizeColumns} dataSource={sizes} loading={options.isLoading} scroll={{ x: 530 }}
      pagination={{ pageSize: 12 }} locale={{ emptyText: <Empty description="No hay tallas para este grupo" /> }} />
      : type === "COLOR" ? <Table rowKey="id" columns={colorColumns} dataSource={colors} loading={options.isLoading} scroll={{ x: 470 }}
        pagination={{ pageSize: 12 }} locale={{ emptyText: <Empty description="No hay colores para mostrar" /> }} />
      : <Table rowKey="id" columns={[{ title: "Nombre", dataIndex: "name" }]} dataSource={plantTypes} loading={options.isLoading}
        pagination={{ pageSize: 12 }} locale={{ emptyText: <Empty description="No hay tipos de planta para mostrar" /> }} />}
    {open ? <ProductOptionCreateModal type={type} group={type === "SIZE" ? group : undefined} source="catalogs" onClose={() => setOpen(false)} /> : null}
  </>;
}
