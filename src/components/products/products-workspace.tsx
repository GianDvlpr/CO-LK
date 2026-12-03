"use client";

import { TableAction } from "@/components/common/table-action";
import { apiJson as api } from "@/components/common/quick-create/api";
import { productMaterialOptions, type ProductMaterial } from "@/modules/products/domain/product-material";
import { DeleteOutlined, EditOutlined, PictureOutlined, PlusOutlined, PoweroffOutlined, ReloadOutlined, SettingOutlined, UploadOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Avatar, Button, Card, Checkbox, Empty, Form, Image, Input, InputNumber, Modal, Popconfirm, Select, Space, Tag, Tooltip, Typography, Upload } from "antd";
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
import { customerTiers, priceFields, tierLabels, type ProductPrices } from "@/modules/products/domain/customer-pricing";
import { sizeGroupDefinitions, sizeGroupLabel, sizeGroupOptions, type FootwearSizeGroup, type ProductSizeGroup } from "@/modules/products/domain/size-groups";

type Size = { id: string; code: string; name: string; group: ProductSizeGroup; numericValue?: number; sortOrder: number };
type Color = { id: string; code: string; name: string; hex?: string };
type Unit = { id: string; code: string; name: string; symbol: string };
type Variant = { id: string; sku: string; active: boolean; size: Size; color: Color; secondaryColor?: Color; inventoryItem: { componentMaterial?: ProductMaterial | null; unit: { symbol: string }; balances: { onHandQuantity: string }[] } };
type ProductImage = { id: string; secureUrl: string; fileName: string; mimeType: string; sizeBytes: number; sortOrder: number };
type Product = ProductPrices & { id: string; code: string; matrixCode: string; name: string; description?: string; material?: ProductMaterial | null; sizeGroup: ProductSizeGroup; active: boolean; variants: Variant[]; images: ProductImage[]; _count: { recipes: number } };
type Options = { sizes: Size[]; colors: Color[]; units: Unit[] };
type ProductForm = ProductPrices & { matrixCode: string; name: string; description?: string; material?: ProductMaterial; sizeGroup: FootwearSizeGroup; unitId: string; minimumStock: number; sizeIds: string[]; colorIds: string[]; secondaryColorId?: string };
type ProductPayload = Omit<ProductForm, "sizeIds" | "colorIds" | "secondaryColorId"> & { variants: { sizeId: string; colorId: string; secondaryColorId?: string }[] };
type OptionForm = { group?: FootwearSizeGroup; numericValue?: number; code?: string; name?: string; hex?: string };
type EditProductForm = ProductPrices & { matrixCode: string; name: string; description?: string; material?: ProductMaterial | null; sizeGroup: ProductSizeGroup; active: boolean };
type DeleteResult = { id: string; outcome: "DELETED" };

export function ProductsWorkspace({ permissions, canCreate, canManageImages, cloudinaryConfigured }: { permissions: string[]; canCreate: boolean; canManageImages: boolean; cloudinaryConfigured: boolean }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [activeFilter, setActiveFilter] = useState<"ACTIVE" | "INACTIVE" | "ALL">("ACTIVE");
  const [sizeFilter, setSizeFilter] = useState<string>();
  const [colorFilter, setColorFilter] = useState<string>();
  const [optionType, setOptionType] = useState<"SIZE" | "COLOR">();
  const [imageProductId, setImageProductId] = useState<string>();
  const [editingProduct, setEditingProduct] = useState<Product>();
  const [form] = Form.useForm<ProductForm>();
  const [optionForm] = Form.useForm<OptionForm>();
  const [editForm] = Form.useForm<EditProductForm>();
  const selectedSizeGroup = Form.useWatch("sizeGroup", form);
  const optionGroup = Form.useWatch("group", optionForm);
  const optionSizeRange = optionGroup ? sizeGroupDefinitions[optionGroup] : undefined;
  const selectedSizeIds = Form.useWatch("sizeIds", form) ?? [];
  const selectedColorIds = Form.useWatch("colorIds", form) ?? [];
  const selectedSecondaryColorId = Form.useWatch("secondaryColorId", form);
  const products = useQuery({ queryKey: ["products"], queryFn: () => api<{ items: Product[] }>("/api/v1/products") });
  const filteredProducts = (products.data?.items ?? []).filter((product) => matchesSearch(search, product.code, product.matrixCode, product.name) && (activeFilter === "ALL" || product.active === (activeFilter === "ACTIVE")) && (!sizeFilter || product.variants.some((variant) => variant.size.id === sizeFilter)) && (!colorFilter || product.variants.some((variant) => variant.color.id === colorFilter || variant.secondaryColor?.id === colorFilter)));
  const options = useQuery({ queryKey: ["product-options"], queryFn: () => api<Options>("/api/v1/products/options") });
  const create = useMutation({ mutationFn: (values: ProductForm) => {
    const { sizeIds, colorIds, secondaryColorId, ...product } = values;
    const payload: ProductPayload = {
      ...product,
      variants: sizeIds.flatMap((sizeId) => colorIds.map((colorId) => ({ sizeId, colorId, secondaryColorId }))),
    };
    return api("/api/v1/products", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
  }, onSuccess: async () => { toast.success("Producto y variantes creados."); setOpen(false); form.resetFields(); await Promise.all([queryClient.invalidateQueries({ queryKey: ["order-options"] }), queryClient.invalidateQueries({ queryKey: ["quotation-options"] }), queryClient.invalidateQueries({ queryKey: ["products"] }), queryClient.invalidateQueries({ queryKey: ["inventory"] }), queryClient.invalidateQueries({ queryKey: ["inventory-options"] })]); }, onError: (error) => toast.error(error.message) });
  const createOption = useMutation({ mutationFn: (values: OptionForm) => api("/api/v1/products/options", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ type: optionType, ...values }) }), onSuccess: async () => { toast.success(optionType === "SIZE" ? "Talla creada." : "Color creado."); setOptionType(undefined); optionForm.resetFields(); await queryClient.invalidateQueries({ queryKey: ["product-options"] }); }, onError: (error) => toast.error(error.message) });
  const uploadImage = useMutation({ mutationFn: async (file: File) => { const body = new FormData(); body.append("file", file); return api(`/api/v1/products/${imageProductId}/images`, { method: "POST", body }); }, onSuccess: async () => { toast.success("Imagen cargada en Cloudinary."); await queryClient.invalidateQueries({ queryKey: ["products"] }); }, onError: (error) => toast.error(error.message) });
  const deleteImage = useMutation({ mutationFn: (imageId: string) => api(`/api/v1/products/${imageProductId}/images/${imageId}`, { method: "DELETE" }), onSuccess: async () => { toast.success("Imagen eliminada."); await queryClient.invalidateQueries({ queryKey: ["products"] }); }, onError: (error) => toast.error(error.message) });
  const updateProduct = useMutation({ mutationFn: (values: EditProductForm) => api(`/api/v1/products/${editingProduct?.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(values) }), onSuccess: async () => { toast.success("Producto actualizado."); setEditingProduct(undefined); editForm.resetFields(); await Promise.all([queryClient.invalidateQueries({ queryKey: ["order-options"] }), queryClient.invalidateQueries({ queryKey: ["quotation-options"] }), queryClient.invalidateQueries({ queryKey: ["products"] }), queryClient.invalidateQueries({ queryKey: ["inventory"] })]); }, onError: (error) => toast.error(error.message) });
  const deleteProduct = useMutation({ mutationFn: (productId: string) => api<DeleteResult>(`/api/v1/products/${productId}`, { method: "DELETE" }), onSuccess: async () => { toast.success("Producto eliminado definitivamente."); await Promise.all([queryClient.invalidateQueries({ queryKey: ["order-options"] }), queryClient.invalidateQueries({ queryKey: ["quotation-options"] }), queryClient.invalidateQueries({ queryKey: ["products"] }), queryClient.invalidateQueries({ queryKey: ["inventory"] }), queryClient.invalidateQueries({ queryKey: ["inventory-options"] })]); }, onError: (error) => toast.error(error.message) });
  const toggleVariant = useMutation({ mutationFn: ({ productId, variantId, active }: { productId: string; variantId: string; active: boolean }) => api(`/api/v1/products/${productId}/variants/${variantId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ active }) }), onSuccess: async (_, variables) => { toast.success(variables.active ? "Variante activada." : "Variante inactivada."); await Promise.all([queryClient.invalidateQueries({ queryKey: ["order-options"] }), queryClient.invalidateQueries({ queryKey: ["quotation-options"] }), queryClient.invalidateQueries({ queryKey: ["products"] }), queryClient.invalidateQueries({ queryKey: ["inventory"] }), queryClient.invalidateQueries({ queryKey: ["inventory-options"] })]); }, onError: (error) => toast.error(error.message) });
  const deleteVariant = useMutation({ mutationFn: ({ productId, variantId }: { productId: string; variantId: string }) => api<DeleteResult>(`/api/v1/products/${productId}/variants/${variantId}`, { method: "DELETE" }), onSuccess: async () => { toast.success("Variante eliminada definitivamente."); await Promise.all([queryClient.invalidateQueries({ queryKey: ["order-options"] }), queryClient.invalidateQueries({ queryKey: ["quotation-options"] }), queryClient.invalidateQueries({ queryKey: ["products"] }), queryClient.invalidateQueries({ queryKey: ["inventory"] }), queryClient.invalidateQueries({ queryKey: ["inventory-options"] })]); }, onError: (error) => toast.error(error.message) });
  const imageProduct = products.data?.items.find((product) => product.id === imageProductId);
  const availableSizes = options.data?.sizes.filter((size) => size.group === selectedSizeGroup) ?? [];

  const variantColumns = (product: Product): ColumnsType<Variant> => [
    { title: "SKU", dataIndex: "sku", render: (value) => <strong>{value}</strong> },
    { title: "Talla", render: (_, row) => `${row.size.code} · ${row.size.name}` },
    { title: "Color", render: (_, row) => <Space><span style={{ width: 14, height: 14, borderRadius: "50%", background: row.color.hex ?? "#d7d7d2", border: "1px solid #bbb" }} />{row.color.name}{row.secondaryColor ? ` / ${row.secondaryColor.name}` : ""}</Space> },
    { title: "Stock", align: "right", render: (_, row) => `${row.inventoryItem.balances.reduce((sum, balance) => sum.add(balance.onHandQuantity), new Decimal(0)).toFixed(0)} ${row.inventoryItem.unit.symbol}` },
    { title: "Estado", render: (_, row) => row.active ? <Tag color="green">Activo</Tag> : <Tag>Inactivo</Tag> },
    ...(permissions.includes("products.update") ? [{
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
    { title: "Producto", width: 300, render: (_, row) => <><strong>{row.name}</strong>{row.description ? <><br /><Typography.Text type="secondary">{row.description}</Typography.Text></> : null}</> },
    { title: "Tarifas netas (S/)", width: 185, render: (_, product) => <div>{customerTiers.map((tier) => {
      const price = product[priceFields[tier]];
      return price == null ? null : <div key={tier}>{tierLabels[tier]} · {price}</div>;
    })}{customerTiers.every((tier) => product[priceFields[tier]] == null) ? "Sin tarifas" : null}</div> },
    { title: "Material", dataIndex: "material", width: 110, render: (value) => value ? <Tag color="cyan">{value}</Tag> : "—" },
    { title: "Grupo", width: 140, render: (_, row) => <Tag color={row.sizeGroup === "STANDARD" ? "orange" : "blue"}>{sizeGroupLabel(row.sizeGroup)}</Tag> },
    { title: "Variantes", width: 110, align: "center", render: (_, row) => row.variants.length },
    { title: "Stock total", width: 130, align: "right", render: (_, row) => row.variants.reduce((sum, variant) => sum.add(variant.inventoryItem.balances.reduce((subtotal, balance) => subtotal.add(balance.onHandQuantity), new Decimal(0))), new Decimal(0)).toFixed(0) },
    { title: "Recetas", width: 100, align: "center", render: (_, row) => row._count.recipes },
    { title: "Estado", width: 100, render: (_, row) => row.active ? <Tag color="green">Activo</Tag> : <Tag>Inactivo</Tag> },
    ...((permissions.includes("products.update") || canManageImages) ? [{ title: "Acciones", width: 120, render: (_: unknown, row: Product) => <Space>{permissions.includes("products.update") ? <TableAction label="Editar" icon={<EditOutlined />} onClick={() => { setEditingProduct(row); editForm.setFieldsValue({ wholesalePrice: row.wholesalePrice, semiWholesalePrice: row.semiWholesalePrice, retailPrice: row.retailPrice, matrixCode: row.matrixCode, name: row.name, description: row.description, material: row.material, sizeGroup: row.sizeGroup, active: row.active }); }} /> : null}{canManageImages ? <TableAction label="Imágenes" icon={<PictureOutlined />} onClick={() => setImageProductId(row.id)} /> : null}{permissions.includes("products.update") ? <TableAction label="Eliminar" danger icon={<DeleteOutlined />} loading={deleteProduct.isPending && deleteProduct.variables === row.id} onClick={() => Modal.confirm({ title: `¿Eliminar ${row.code}?`, content: "Solo se eliminará definitivamente si nunca tuvo recetas, stock, movimientos, pedidos, ventas ni producción. Si ya tiene historial, debes inactivarlo desde Editar.", okText: "Eliminar", cancelText: "Cancelar", okButtonProps: { danger: true }, onOk: () => deleteProduct.mutateAsync(row.id) })} /> : null}</Space> }] : []),
  ];

  return <>
    <div className="page-heading"><ModuleHeadingIntro title="Productos" eyebrow="Operativo" description={`Gestiona modelos de calzado y variantes por grupo, talla, color y SKU vinculadas al inventario.${cloudinaryConfigured ? "" : " Las imágenes estarán disponibles cuando Cloudinary esté configurado."}`} /><Space wrap className="module-actions"><TableSearch value={search} onChange={setSearch} placeholder="Buscar código, matriz o nombre" /><AdvancedFiltersDrawer open={filtersOpen} onOpenChange={setFiltersOpen} activeCount={1 + [sizeFilter, colorFilter].filter(Boolean).length} onClear={() => { setActiveFilter("ACTIVE"); setSizeFilter(undefined); setColorFilter(undefined); }}><AdvancedFilterField label="Estado del registro"><Select value={activeFilter} onChange={setActiveFilter} options={[{ value: "ACTIVE", label: "Activos" }, { value: "INACTIVE", label: "Inactivos" }, { value: "ALL", label: "Todos" }]} style={{ width: "100%" }} /></AdvancedFilterField><AdvancedFilterField label="Talla"><Select allowClear showSearch optionFilterProp="label" placeholder="Todas las tallas" value={sizeFilter} onChange={setSizeFilter} options={options.data?.sizes.map((size) => ({ value: size.id, label: `${size.code} · ${size.name} · ${sizeGroupLabel(size.group)}` }))} style={{ width: "100%" }} /></AdvancedFilterField><AdvancedFilterField label="Color"><Select allowClear showSearch optionFilterProp="label" placeholder="Todos los colores" value={colorFilter} onChange={setColorFilter} options={options.data?.colors.map((color) => ({ value: color.id, label: `${color.code} · ${color.name}` }))} style={{ width: "100%" }} /></AdvancedFilterField></AdvancedFiltersDrawer><Tooltip title="Actualizar"><Button icon={<ReloadOutlined />} aria-label="Actualizar" onClick={() => products.refetch()} /></Tooltip><ModuleImportButton module="products" permissions={permissions} /></Space></div>
    <Card className="section-card" title="Productos y variantes" extra={canCreate ? <Space wrap><Button icon={<SettingOutlined />} onClick={() => setOptionType("SIZE")}>Nueva talla</Button><Button icon={<SettingOutlined />} onClick={() => setOptionType("COLOR")}>Nuevo color</Button><Button type="primary" icon={<PlusOutlined />} onClick={() => setOpen(true)}>Nuevo producto</Button></Space> : null}>{products.error ? <Alert type="error" showIcon message={products.error.message} style={{ marginBottom: 16 }} /> : null}<Table rowKey="id" loading={products.isLoading} columns={columns} dataSource={filteredProducts} expandable={{ expandedRowRender: (row) => <Table rowKey="id" size="small" sticky={false} pagination={false} columns={variantColumns(row)} dataSource={row.variants} scroll={{ x: 760 }} /> }} scroll={{ x: 1280 }} pagination={{ pageSize: 8, pageSizeOptions: [8, 16, 32] }} locale={{ emptyText: <Empty description="Aún no hay productos registrados" /> }} /></Card>
    <Modal className="compact-form-modal" title="Nuevo producto" open={open} onCancel={() => setOpen(false)} onOk={() => form.submit()} okText="Crear producto" confirmLoading={create.isPending} width={900} destroyOnHidden>
      {(!options.data?.sizes.length || !options.data?.colors.length) ? <Alert type="warning" showIcon message="Crea al menos una talla y un color antes de registrar variantes." style={{ marginBottom: 16 }} /> : null}
      <Form form={form} layout="vertical" onFinish={(values) => create.mutate(values)} initialValues={{ minimumStock: 0, sizeIds: [], colorIds: [] }}>
        <div className="modal-form-grid modal-form-grid-3"><Form.Item name="matrixCode" label="Código de matriz" tooltip="El código del producto y los SKU se generan automáticamente. Ejemplo de SKU: I0034-NEG-ROJ-D39." rules={[{ required: true }]}><Input placeholder="I0034" /></Form.Item><Form.Item name="name" label="Nombre" rules={[{ required: true }]}><Input /></Form.Item><ProductPriceFields /><Form.Item name="material" label="Material" tooltip="Opcional. Se aplicará a todas las variantes del producto terminado."><Select allowClear placeholder="Sin especificar" options={productMaterialOptions} /></Form.Item><Form.Item name="sizeGroup" label="Grupo" tooltip="El grupo diferencia tallas con el mismo número, por ejemplo D39 y C39." rules={[{ required: true }]}><Select placeholder="Selecciona un grupo" options={sizeGroupOptions} onChange={() => form.setFieldValue("sizeIds", [])} /></Form.Item><Form.Item name="unitId" label="Unidad de stock" rules={[{ required: true }]}><Select showSearch optionFilterProp="label" options={options.data?.units.map((unit) => ({ value: unit.id, label: `${unit.code} · ${unit.name}` }))} /></Form.Item><Form.Item name="minimumStock" label="Stock mínimo" tooltip="Stock mínimo aplicado a cada variante del producto." rules={[{ required: true }]}><InputNumber min={0} precision={0} style={{ width: "100%" }} /></Form.Item></div>
        <Form.Item name="description" label="Descripción"><Input.TextArea rows={2} /></Form.Item>
        <Card size="small" title="Variantes" style={{ marginTop: 8 }}>
          <div className="modal-form-grid modal-form-grid-2">
            <Form.Item name="sizeIds" label="Tallas" rules={[{ required: true, type: "array", min: 1, message: "Selecciona al menos una talla." }]}><Select mode="multiple" disabled={!selectedSizeGroup} showSearch optionFilterProp="label" maxTagCount="responsive" placeholder={selectedSizeGroup ? "Selecciona una o más tallas" : "Selecciona primero el grupo"} options={availableSizes.map((size) => ({ value: size.id, label: `${size.code} · ${size.name}` }))} /></Form.Item>
            <Form.Item name="colorIds" label="Colores" tooltip="Se creará una variante por cada combinación de talla y color." rules={[{ required: true, type: "array", min: 1, message: "Selecciona al menos un color." }]}><Select mode="multiple" showSearch optionFilterProp="label" maxTagCount="responsive" placeholder="Selecciona uno o más colores" options={options.data?.colors.map((color) => ({ value: color.id, label: `${color.code} · ${color.name}` }))} onChange={(colorIds: string[]) => { if (selectedSecondaryColorId && colorIds.includes(selectedSecondaryColorId)) form.setFieldValue("secondaryColorId", undefined); }} /></Form.Item>
            <Form.Item className="form-span-all" name="secondaryColorId" label="Color C2 opcional" tooltip="Úsalo si todas las variantes seleccionadas son bicolor y comparten el mismo segundo color."><Select allowClear showSearch optionFilterProp="label" placeholder="Sin segundo color" options={options.data?.colors.map((color) => ({ value: color.id, label: `${color.code} · ${color.name}`, disabled: selectedColorIds.includes(color.id) }))} /></Form.Item>
          </div>
          <Typography.Text type="secondary">Se crearán {selectedSizeIds.length * selectedColorIds.length} variante(s): {selectedSizeIds.length} talla(s) × {selectedColorIds.length} color(es).</Typography.Text>
        </Card>
      </Form>
    </Modal>
    <Modal title={optionType === "SIZE" ? "Nueva talla" : "Nuevo color"} open={Boolean(optionType)} onCancel={() => setOptionType(undefined)} onOk={() => optionForm.submit()} okText="Crear" confirmLoading={createOption.isPending} width={640} destroyOnHidden>
      <Form form={optionForm} layout="vertical" onFinish={(values) => createOption.mutate(values)}><div className="modal-form-grid modal-form-grid-2">{optionType === "SIZE" ? <><Form.Item name="group" label="Grupo" rules={[{ required: true }]}><Select options={sizeGroupOptions} onChange={() => optionForm.setFieldValue("numericValue", undefined)} /></Form.Item><Form.Item name="numericValue" label="Número de talla" rules={[{ required: true }]} extra="El código se genera automáticamente, por ejemplo D39 o C40."><InputNumber min={optionSizeRange?.minimum} max={optionSizeRange?.maximum} disabled={!optionSizeRange} precision={0} style={{ width: "100%" }} /></Form.Item></> : <><Form.Item name="code" label="Código" rules={[{ required: true }]}><Input placeholder="NEG" /></Form.Item><Form.Item name="name" label="Nombre" rules={[{ required: true }]}><Input placeholder="Negro" /></Form.Item><Form.Item name="hex" label="Hexadecimal (opcional)" rules={[{ pattern: /^#[0-9A-Fa-f]{6}$/, message: "Usa el formato #RRGGBB" }]}><Input placeholder="#000000" /></Form.Item></>}</div></Form>
    </Modal>
    <Modal className="compact-form-modal" title={`Editar ${editingProduct?.code ?? "producto"}`} open={Boolean(editingProduct)} onCancel={() => setEditingProduct(undefined)} onOk={() => editForm.submit()} okText="Guardar cambios" confirmLoading={updateProduct.isPending} width={720} destroyOnHidden>
      <Form form={editForm} layout="vertical" onFinish={(values) => updateProduct.mutate(values)}><div className="modal-form-grid modal-form-grid-2"><Form.Item name="matrixCode" label="Código de matriz" rules={[{ required: true }]} extra="Al cambiarlo se regenerarán los SKU de todas las variantes."><Input /></Form.Item><Form.Item name="name" label="Nombre" rules={[{ required: true }]}><Input /></Form.Item><ProductPriceFields /><Form.Item name="material" label="Material" tooltip="Opcional. El cambio se aplicará a todas las variantes."><Select allowClear placeholder="Sin especificar" options={productMaterialOptions} /></Form.Item><Form.Item name="sizeGroup" label="Grupo de tallas" rules={[{ required: true }]} extra="Al reclasificar, las variantes conservarán su número y pasarán a códigos como D39 o C40."><Select options={[...(editingProduct?.sizeGroup === "STANDARD" ? [{ value: "STANDARD", label: "Estándar / pendiente de clasificar" }] : []), ...sizeGroupOptions]} /></Form.Item><Form.Item className="form-span-all" name="description" label="Descripción"><Input.TextArea rows={2} /></Form.Item><Form.Item name="active" valuePropName="checked"><Checkbox>Producto activo</Checkbox></Form.Item></div></Form>
    </Modal>
    <Modal title={`Imágenes · ${imageProduct?.name ?? "Producto"}`} open={Boolean(imageProductId)} onCancel={() => setImageProductId(undefined)} footer={null} width={760} destroyOnHidden>
      {!cloudinaryConfigured ? <Alert type="warning" showIcon message="Cloudinary no está configurado en el servidor." /> : <>
        <Space direction="vertical" size="middle" style={{ width: "100%" }}>
          <Typography.Text type="secondary">JPEG, PNG o WebP · máximo 5 MB · hasta 8 imágenes. La primera imagen es la portada del catálogo.</Typography.Text>
          <Upload accept="image/jpeg,image/png,image/webp" showUploadList={false} disabled={uploadImage.isPending || (imageProduct?.images.length ?? 0) >= 8} beforeUpload={(file) => { uploadImage.mutate(file as File); return Upload.LIST_IGNORE; }}>
            <Button type="primary" icon={<UploadOutlined />} loading={uploadImage.isPending} disabled={(imageProduct?.images.length ?? 0) >= 8}>Subir imagen</Button>
          </Upload>
          {imageProduct?.images.length ? <div className="product-image-grid">{imageProduct.images.map((item, index) => <Card key={item.id} size="small" cover={<Image src={item.secureUrl} alt={item.fileName} height={180} style={{ objectFit: "cover" }} />} actions={[<Popconfirm key="delete" title="¿Eliminar esta imagen?" description="También se eliminará de Cloudinary." okText="Eliminar" cancelText="Cancelar" okButtonProps={{ danger: true, loading: deleteImage.isPending }} onConfirm={() => deleteImage.mutate(item.id)}><DeleteOutlined /></Popconfirm>]}><Card.Meta title={index === 0 ? <Space><span>{item.fileName}</span><Tag color="blue">Portada</Tag></Space> : item.fileName} description={`${(item.sizeBytes / 1024).toFixed(0)} KB`} /></Card>)}</div> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Este producto todavía no tiene imágenes" />}
        </Space>
      </>}
    </Modal>
  </>;
}
