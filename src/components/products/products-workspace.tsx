"use client";

import { RowActions } from "@/components/common/row-actions";
import { TableAction } from "@/components/common/table-action";
import { apiJson as api } from "@/components/common/quick-create/api";
import { materialLabel, normalizeMaterialCode, productMaterialOptions, type ProductMaterial } from "@/modules/products/domain/product-material";
import { DeleteOutlined, EditOutlined, PictureOutlined, PlusOutlined, PoweroffOutlined, ReloadOutlined, UploadOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Avatar, Button, Card, Checkbox, Empty, Form, Image, Input, Popconfirm, Select, Space, Tooltip, Typography, Upload } from "antd";
import { AppModal as Modal } from "@/components/common/app-modal";
import { SemanticTag as Tag } from "@/components/common/semantic-tag";
import type { ColumnsType } from "antd/es/table";
import Decimal from "decimal.js";
import { ModuleImportButton } from "@/components/imports/module-import-button";
import { ModuleHeadingIntro } from "@/components/common/module-heading-intro";
import { ResponsiveTable as Table } from "@/components/common/responsive-table";
import { TableSearch, matchesSearch } from "@/components/common/table-search";
import { useState } from "react";
import { toast } from "sonner";
import { AdvancedFilterField, AdvancedFiltersDrawer } from "@/components/common/advanced-filters-drawer";
import { ProductPriceFields } from "./product-price-fields";
import { ProductCreateModal } from "@/components/common/quick-create/product-create-modal";
import { PlantTypeField, type ProductColor, type ProductOptions, type ProductSize } from "./product-variant-fields";
import type { ProductPrices } from "@/modules/products/domain/customer-pricing";
import type { PlantTypeOption } from "@/modules/products/domain/plant-types";
import { sizeGroupLabel, sizeGroupOptions, type ProductSizeGroup } from "@/modules/products/domain/size-groups";
import { productSizeGroups } from "@/modules/products/domain/variant-combinations";

type Variant = { id: string; sku: string; active: boolean; insertCode?: string | null; heelPolished?: boolean; presentationCode?: string | null; displayName?: string | null; size: ProductSize; color: ProductColor; secondaryColor?: ProductColor | null; inventoryItem: { type: string; unitId: string; minimumStock: string; unit: { symbol: string }; balances: { onHandQuantity: string }[] } };
type ProductImage = { id: string; secureUrl: string; fileName: string; mimeType: string; sizeBytes: number; sortOrder: number };
type Product = ProductPrices & { id: string; code: string; matrixCode: string; name: string; description?: string; material?: ProductMaterial | "PVC" | null; sizeGroup: ProductSizeGroup; active: boolean; variants: Variant[]; images: ProductImage[]; plantTypes: PlantTypeOption[] };
type EditProductForm = ProductPrices & { matrixCode: string; name: string; description?: string; material?: ProductMaterial | null; sizeGroup?: ProductSizeGroup; plantTypeIds?: string[]; active: boolean };
type DeleteResult = { id: string; outcome: "DELETED" };

export function ProductsWorkspace({ permissions, canCreate, canManageImages, cloudinaryConfigured }: { permissions: string[]; canCreate: boolean; canManageImages: boolean; cloudinaryConfigured: boolean }) {
  const queryClient = useQueryClient();
  const canUpdate = permissions.includes("products.update");
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [activeFilter, setActiveFilter] = useState<"ACTIVE" | "INACTIVE" | "ALL">("ACTIVE");
  const [sizeGroupFilter, setSizeGroupFilter] = useState<ProductSizeGroup>();
  const [sizeFilter, setSizeFilter] = useState<string>();
  const [colorFilter, setColorFilter] = useState<string>();
  const [plantTypeFilter, setPlantTypeFilter] = useState<string>();
  const [imageProductId, setImageProductId] = useState<string>();
  const [editingProduct, setEditingProduct] = useState<Product>();
  const [addingProductId, setAddingProductId] = useState<string>();
  const [editForm] = Form.useForm<EditProductForm>();
  const products = useQuery({ queryKey: ["products"], queryFn: () => api<{ items: Product[] }>("/api/v1/products") });
  const filteredProducts = (products.data?.items ?? []).filter((product) =>
    matchesSearch(search, product.code, product.matrixCode, product.name)
    && (activeFilter === "ALL" || product.active === (activeFilter === "ACTIVE"))
    && (!sizeGroupFilter || product.variants.some((variant) => variant.size.group === sizeGroupFilter))
    && (!sizeFilter || product.variants.some((variant) => variant.size.id === sizeFilter))
    && (!colorFilter || product.variants.some((variant) => variant.color.id === colorFilter || variant.secondaryColor?.id === colorFilter))
    && (!plantTypeFilter || product.plantTypes?.some(({ id }) => id === plantTypeFilter)));
  const options = useQuery({ queryKey: ["product-options"], queryFn: () => api<ProductOptions>("/api/v1/products/options") });
  const uploadImage = useMutation({ mutationFn: async (file: File) => { const body = new FormData(); body.append("file", file); return api(`/api/v1/products/${imageProductId}/images`, { method: "POST", body }); }, onSuccess: async () => { toast.success("Imagen cargada en Cloudinary."); await queryClient.invalidateQueries({ queryKey: ["products"] }); }, onError: (error) => toast.error(error.message) });
  const deleteImage = useMutation({ mutationFn: (imageId: string) => api(`/api/v1/products/${imageProductId}/images/${imageId}`, { method: "DELETE" }), onSuccess: async () => { toast.success("Imagen eliminada."); await queryClient.invalidateQueries({ queryKey: ["products"] }); }, onError: (error) => toast.error(error.message) });
  const updateProduct = useMutation({ mutationFn: (values: EditProductForm) => api(`/api/v1/products/${editingProduct?.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(values) }), onSuccess: async () => { toast.success("Producto actualizado."); setEditingProduct(undefined); editForm.resetFields(); await Promise.all([queryClient.invalidateQueries({ queryKey: ["order-options"] }), queryClient.invalidateQueries({ queryKey: ["quotation-options"] }), queryClient.invalidateQueries({ queryKey: ["products"] }), queryClient.invalidateQueries({ queryKey: ["inventory"] })]); }, onError: (error) => toast.error(error.message) });
  const deleteProduct = useMutation({ mutationFn: (productId: string) => api<DeleteResult>(`/api/v1/products/${productId}`, { method: "DELETE" }), onSuccess: async () => { toast.success("Producto eliminado definitivamente."); await Promise.all([queryClient.invalidateQueries({ queryKey: ["order-options"] }), queryClient.invalidateQueries({ queryKey: ["quotation-options"] }), queryClient.invalidateQueries({ queryKey: ["products"] }), queryClient.invalidateQueries({ queryKey: ["inventory"] }), queryClient.invalidateQueries({ queryKey: ["inventory-options"] }), queryClient.invalidateQueries({ queryKey: ["product-options"] })]); }, onError: (error) => toast.error(error.message) });
  const toggleVariant = useMutation({ mutationFn: ({ productId, variantId, active }: { productId: string; variantId: string; active: boolean }) => api(`/api/v1/products/${productId}/variants/${variantId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ active }) }), onSuccess: async (_, variables) => { toast.success(variables.active ? "Variante activada." : "Variante inactivada."); await Promise.all([queryClient.invalidateQueries({ queryKey: ["order-options"] }), queryClient.invalidateQueries({ queryKey: ["quotation-options"] }), queryClient.invalidateQueries({ queryKey: ["products"] }), queryClient.invalidateQueries({ queryKey: ["inventory"] }), queryClient.invalidateQueries({ queryKey: ["inventory-options"] })]); }, onError: (error) => toast.error(error.message) });
  const deleteVariant = useMutation({ mutationFn: ({ productId, variantId }: { productId: string; variantId: string }) => api<DeleteResult>(`/api/v1/products/${productId}/variants/${variantId}`, { method: "DELETE" }), onSuccess: async () => { toast.success("Variante eliminada definitivamente."); await Promise.all([queryClient.invalidateQueries({ queryKey: ["order-options"] }), queryClient.invalidateQueries({ queryKey: ["quotation-options"] }), queryClient.invalidateQueries({ queryKey: ["products"] }), queryClient.invalidateQueries({ queryKey: ["inventory"] }), queryClient.invalidateQueries({ queryKey: ["inventory-options"] }), queryClient.invalidateQueries({ queryKey: ["product-options"] })]); }, onError: (error) => toast.error(error.message) });
  const imageProduct = products.data?.items.find((product) => product.id === imageProductId);
  const addingProduct = products.data?.items.find((product) => product.id === addingProductId);
  const defaultStockItem = (addingProduct?.variants.find((variant) => variant.active) ?? addingProduct?.variants[0])?.inventoryItem;
  const editGroups = editingProduct ? productSizeGroups(editingProduct.variants.map(({ size }) => size), editingProduct.sizeGroup) : [];
  const availableSizeGroups = [
    ...sizeGroupOptions.filter(({ value }) => options.data?.sizes.some((size) => size.group === value)),
    ...(options.data?.sizes.some((size) => size.group === "STANDARD") ? [{ value: "STANDARD" as const, label: sizeGroupLabel("STANDARD") }] : []),
  ];
  const filteredSizeOptions = options.data?.sizes.filter((size) => size.group === sizeGroupFilter) ?? [];

  function editProduct(row: Product) {
    const groups = productSizeGroups(row.variants.map(({ size }) => size), row.sizeGroup);
    setEditingProduct(row);
    editForm.setFieldsValue({
      wholesalePrice: row.wholesalePrice, semiWholesalePrice: row.semiWholesalePrice, retailPrice: row.retailPrice,
      matrixCode: row.matrixCode, name: row.name, description: row.description, material: row.material ? normalizeMaterialCode(row.material) : row.material,
      plantTypeIds: row.plantTypes?.map(({ id }) => id) ?? [],
      sizeGroup: groups.length === 1 ? groups[0] : undefined, active: row.active,
    });
  }

  const variantColumns = (product: Product): ColumnsType<Variant> => [
    { title: "SKU", dataIndex: "sku", width: 220, render: (value) => <Tooltip title={value} trigger={["hover", "focus"]}>
      <strong tabIndex={0} style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{value}</strong>
    </Tooltip> },
    { title: "Talla", width: 148, render: (_, row) => `${row.size.code} · ${sizeGroupLabel(row.size.group)}` },
    { title: "Color", render: (_, row) => <Space direction="vertical" size={2}>
      <Space><span style={{ width: 14, height: 14, borderRadius: "50%", background: row.color.hex ?? "var(--line)", border: "1px solid var(--line)" }} />{row.color.name}{row.secondaryColor ? ` / ${row.secondaryColor.name}` : ""}{row.insertCode ? ` · Inserto ${row.insertCode}` : ""}</Space>
      {row.displayName ? <Typography.Text type="secondary">{row.displayName}</Typography.Text> : null}
    </Space> },
    { title: "Stock", width: 105, align: "right", render: (_, row) => `${row.inventoryItem.balances.reduce((sum, balance) => sum.add(balance.onHandQuantity), new Decimal(0)).toFixed(0)} ${row.inventoryItem.unit.symbol}` },
    { title: "Estado", width: 98, render: (_, row) => row.active ? <Tag color="green">Activo</Tag> : <Tag>Inactivo</Tag> },
    ...(canUpdate ? [{
      title: "Acciones",
      width: 96,
      render: (_: unknown, variant: Variant) => <Space>
        <TableAction label={variant.active ? "Inactivar" : "Activar"} icon={<PoweroffOutlined />} loading={toggleVariant.isPending && toggleVariant.variables?.variantId === variant.id} onClick={() => toggleVariant.mutate({ productId: product.id, variantId: variant.id, active: !variant.active })} />
        <TableAction label="Eliminar" tooltip={product.variants.length <= 1 ? "Es la única variante; elimina el producto completo." : "Eliminar variante"} danger icon={<DeleteOutlined />} disabled={product.variants.length <= 1} loading={deleteVariant.isPending && deleteVariant.variables?.variantId === variant.id} onClick={() => Modal.confirm({ title: `¿Eliminar ${variant.sku}?`, content: "Solo se eliminará si nunca tuvo stock, movimientos, pedidos, ventas ni producción.", okText: "Eliminar", cancelText: "Cancelar", okButtonProps: { danger: true }, onOk: () => deleteVariant.mutateAsync({ productId: product.id, variantId: variant.id }) })} />
      </Space>,
    }] : []),
  ];
  const columns: ColumnsType<Product> = [
    { title: "", width: 70, render: (_, row) => row.images[0] ? <Avatar shape="square" size={44} src={row.images[0].secureUrl} /> : <Avatar shape="square" size={44}>{row.code.slice(0, 2)}</Avatar> },
    { title: "Código", dataIndex: "code", width: 130, render: (value) => <strong>{value}</strong> },
    { title: "Matriz", dataIndex: "matrixCode", width: 120, render: (value) => <strong>{value}</strong> },
    { title: "Producto", width: 300, render: (_, row) => <>
      <strong>{row.name}</strong>
      {row.description ? <><br /><Typography.Text type="secondary">{row.description}</Typography.Text></> : null}
      {row.plantTypes?.length ? <div><Space size={[0, 4]} wrap>
        {row.plantTypes.map(({ id, name }) => <Tag key={id}>{name}</Tag>)}
      </Space></div> : null}
    </> },
    { title: "Material", dataIndex: "material", width: 110, render: (value) => value ? <Tag color="cyan">{materialLabel(value)}</Tag> : "—" },
    { title: "Grupos de tallas", width: 140, render: (_, row) => <Space size={[0, 4]} wrap>
      {productSizeGroups(row.variants.map(({ size }) => size), row.sizeGroup).map((group) =>
        <Tag key={group} color={group === "STANDARD" ? "orange" : "blue"}>{group === "STANDARD" ? "Estándar" : sizeGroupLabel(group)}</Tag>)}
    </Space> },
    { title: "Variantes", width: 110, align: "center", render: (_, row) => row.variants.length },
    { title: "Stock total", width: 130, align: "right", render: (_, row) => row.variants.reduce((sum, variant) => sum.add(variant.inventoryItem.balances.reduce((subtotal, balance) => subtotal.add(balance.onHandQuantity), new Decimal(0))), new Decimal(0)).toFixed(0) },
    { title: "Estado", width: 100, render: (_, row) => row.active ? <Tag color="green">Activo</Tag> : <Tag>Inactivo</Tag> },
    ...(canUpdate || canManageImages ? [{
      title: "Acciones", width: 120, render: (_: unknown, row: Product) => <RowActions>
        {canUpdate ? <TableAction label="Editar" icon={<EditOutlined />} onClick={() => editProduct(row)} /> : null}
        {canUpdate && row.variants.every(({ inventoryItem }) => inventoryItem.type === "FINISHED_PRODUCT")
          ? <TableAction label="Agregar variantes" icon={<PlusOutlined />} onClick={() => setAddingProductId(row.id)} /> : null}
        {canManageImages ? <TableAction label="Imágenes" icon={<PictureOutlined />} onClick={() => setImageProductId(row.id)} /> : null}
        {canUpdate ? <TableAction label="Eliminar" danger icon={<DeleteOutlined />}
          loading={deleteProduct.isPending && deleteProduct.variables === row.id}
          onClick={() => Modal.confirm({
            title: `¿Eliminar ${row.code}?`,
            content: "Solo se eliminará definitivamente si nunca tuvo recetas, stock, movimientos, pedidos, ventas ni producción. Si ya tiene historial, debes inactivarlo desde Editar.",
            okText: "Eliminar", cancelText: "Cancelar", okButtonProps: { danger: true },
            onOk: () => deleteProduct.mutateAsync(row.id),
          })} /> : null}
      </RowActions>,
    }] : []),
  ];

  return <>
    <div className="page-heading"><ModuleHeadingIntro title="Productos" eyebrow="Operativo" description={`Gestiona modelos de calzado y variantes por grupo, talla, color y SKU vinculadas al inventario.${cloudinaryConfigured ? "" : " Las imágenes estarán disponibles cuando Cloudinary esté configurado."}`} /><Space wrap className="module-actions"><TableSearch value={search} onChange={setSearch} placeholder="Buscar código, matriz o nombre" /><AdvancedFiltersDrawer open={filtersOpen} onOpenChange={setFiltersOpen} activeCount={1 + [sizeGroupFilter, sizeFilter, colorFilter, plantTypeFilter].filter(Boolean).length} onClear={() => { setActiveFilter("ACTIVE"); setSizeGroupFilter(undefined); setSizeFilter(undefined); setColorFilter(undefined); setPlantTypeFilter(undefined); }}><AdvancedFilterField label="Grupo de tallas"><Select allowClear placeholder="Todos los grupos" value={sizeGroupFilter} onChange={(value) => { setSizeGroupFilter(value); setSizeFilter(undefined); }} options={availableSizeGroups} style={{ width: "100%" }} /></AdvancedFilterField><AdvancedFilterField label="Talla"><Select allowClear disabled={!sizeGroupFilter} showSearch optionFilterProp="label" placeholder={sizeGroupFilter ? "Todas las tallas del grupo" : "Selecciona primero el grupo"} value={sizeFilter} onChange={setSizeFilter} options={filteredSizeOptions.map((size) => ({ value: size.id, label: `${size.code} · ${size.name}` }))} style={{ width: "100%" }} /></AdvancedFilterField><AdvancedFilterField label="Estado del registro"><Select value={activeFilter} onChange={setActiveFilter} options={[{ value: "ACTIVE", label: "Activos" }, { value: "INACTIVE", label: "Inactivos" }, { value: "ALL", label: "Todos" }]} style={{ width: "100%" }} /></AdvancedFilterField><AdvancedFilterField label="Color"><Select allowClear showSearch optionFilterProp="label" placeholder="Todos los colores" value={colorFilter} onChange={setColorFilter} options={options.data?.colors.map((color) => ({ value: color.id, label: `${color.code} · ${color.name}` }))} style={{ width: "100%" }} /></AdvancedFilterField><AdvancedFilterField label="Tipo de planta"><Select aria-label="Tipo de planta" allowClear showSearch optionFilterProp="label" placeholder="Todos los tipos" value={plantTypeFilter} onChange={setPlantTypeFilter} options={options.data?.plantTypes?.map(({ id, name }) => ({ value: id, label: name }))} style={{ width: "100%" }} /></AdvancedFilterField></AdvancedFiltersDrawer><Tooltip title="Actualizar"><Button icon={<ReloadOutlined />} aria-label="Actualizar" onClick={() => products.refetch()} /></Tooltip><ModuleImportButton module="products" permissions={permissions} /></Space></div>
    <Card className="section-card" title="Productos y variantes" extra={canCreate ? <Button type="primary" icon={<PlusOutlined />} onClick={() => setOpen(true)}>Nuevo producto</Button> : null}>{products.error ? <Alert type="error" showIcon message={products.error.message} style={{ marginBottom: 16 }} /> : null}<Table rowKey="id" size="middle" loading={products.isLoading} columns={columns} dataSource={filteredProducts} expandable={{ expandedRowRender: (row) => <Table rowKey="id" size="small" sticky={false} pagination={false} columns={variantColumns(row)} dataSource={row.variants} tableLayout="fixed" scroll={{ x: 800 }} /> }} scroll={{ x: 1280 }} pagination={{ pageSize: 8, pageSizeOptions: [8, 16, 32], showTotal: (total) => `${total} registros` }} locale={{ emptyText: <Empty description="Aún no hay productos registrados" /> }} /></Card>
    <ProductCreateModal open={open} onCancel={() => setOpen(false)} onCreated={() => setOpen(false)} />
    {addingProduct ? <ProductCreateModal
      key={addingProduct.id}
      open
      onCancel={() => setAddingProductId(undefined)}
      canCreateOptions={canCreate}
      product={{
        id: addingProduct.id,
        name: addingProduct.name,
        unitId: defaultStockItem?.unitId,
        minimumStock: defaultStockItem?.minimumStock,
        combinations: addingProduct.variants.map(({ size, color, secondaryColor, insertCode, heelPolished, presentationCode }) => ({ sizeId: size.id, colorId: color.id, secondaryColorId: secondaryColor?.id, insertCode, heelPolished, presentationCode })),
      }}
    /> : null}
    <Modal className="compact-form-modal" title={`Editar ${editingProduct?.code ?? "producto"}`} open={Boolean(editingProduct)} onCancel={() => setEditingProduct(undefined)} onOk={() => editForm.submit()} okText="Guardar cambios" confirmLoading={updateProduct.isPending} width={720} destroyOnHidden>
      <Form form={editForm} layout="vertical" onFinish={(values) => updateProduct.mutate(values)}><div className="modal-form-grid modal-form-grid-2"><Form.Item name="matrixCode" label="Código de matriz" rules={[{ required: true }]} extra="Al cambiarlo se regenerarán los SKU de todas las variantes."><Input /></Form.Item><Form.Item name="name" label="Nombre" rules={[{ required: true }]}><Input /></Form.Item><ProductPriceFields /><PlantTypeField types={options.data?.plantTypes} /><Form.Item name="material" label="Material" tooltip="Opcional. El cambio se aplicará a todas las variantes."><Select allowClear placeholder="Sin especificar" options={productMaterialOptions} /></Form.Item>{editGroups.length === 1 ? <Form.Item name="sizeGroup" label="Reclasificar grupo de tallas" extra="Cambia el grupo de las tallas actuales y actualiza sus SKU."><Select options={[...(editGroups[0] === "STANDARD" ? [{ value: "STANDARD", label: sizeGroupLabel("STANDARD") }] : []), ...sizeGroupOptions]} /></Form.Item> : null}<Form.Item className="form-span-all" name="description" label="Descripción"><Input.TextArea rows={2} /></Form.Item><Form.Item name="active" valuePropName="checked"><Checkbox>Producto activo</Checkbox></Form.Item></div></Form>
    </Modal>
    <Modal title={`Imágenes · ${imageProduct?.name ?? "Producto"}`} open={Boolean(imageProductId)} onCancel={() => setImageProductId(undefined)} footer={null} width={760} destroyOnHidden>
      {!cloudinaryConfigured ? <Alert type="warning" showIcon message="Cloudinary no está configurado en el servidor." /> : <>
        <Space direction="vertical" size="middle" style={{ width: "100%" }}>
          <Typography.Text type="secondary">JPEG, PNG o WebP · máximo 5 MB · hasta 8 imágenes. La primera imagen es la portada del catálogo.</Typography.Text>
          <Upload accept="image/jpeg,image/png,image/webp" showUploadList={false} disabled={uploadImage.isPending || (imageProduct?.images.length ?? 0) >= 8} beforeUpload={(file) => { uploadImage.mutate(file as File); return Upload.LIST_IGNORE; }}>
            <Button type="primary" icon={<UploadOutlined />} loading={uploadImage.isPending} disabled={(imageProduct?.images.length ?? 0) >= 8}>Subir imagen</Button>
          </Upload>
          {imageProduct?.images.length ? <div className="product-image-grid">{imageProduct.images.map((item, index) => <Card key={item.id} size="small" cover={<Image src={item.secureUrl} alt={item.fileName} height={180} style={{ objectFit: "cover" }} />} actions={[<Popconfirm key="delete" title="¿Eliminar esta imagen?" description="También se eliminará de Cloudinary." okText="Eliminar" cancelText="Cancelar" okButtonProps={{ danger: true, loading: deleteImage.isPending }} onConfirm={() => deleteImage.mutate(item.id)}><DeleteOutlined /></Popconfirm>]}><Card.Meta title={index === 0 ? <Space><span>{item.fileName}</span><Tag color="blue">Portada</Tag></Space> : item.fileName} description={`${(item.sizeBytes / 1024).toFixed(0)} KB`} /></Card>)}</div> : <Empty description="Este producto todavía no tiene imágenes" />}
        </Space>
      </>}
    </Modal>
  </>;
}
