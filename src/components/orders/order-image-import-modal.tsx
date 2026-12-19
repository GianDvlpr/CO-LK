"use client";

import { CameraOutlined, CheckOutlined, SearchOutlined } from "@ant-design/icons";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, DatePicker, Form, Image, Input, InputNumber, Select, Space, Typography, Upload } from "antd";
import { AppModal as Modal } from "@/components/common/app-modal";
import type { ColumnsType } from "antd/es/table";
import dayjs, { type Dayjs } from "dayjs";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ResponsiveTable as Table } from "@/components/common/responsive-table";
import { sizeGroupLabel, type ProductSizeGroup } from "@/modules/products/domain/size-groups";

import { suggestedPrice, type ProductPrices, type CustomerTier } from "@/modules/products/domain/customer-pricing";

type Provider = "openai" | "anthropic";
type Option = { value: Provider; label: string };
type Customer = { priceTier?: CustomerTier | null; id: string; code: string; name: string; brands: { id: string; name: string; active: boolean }[] };
type Currency = { id: string; code: string; name: string; symbol: string; isBase: boolean; exchangeRates: { rate: string; rateDate: string }[] };
type Variant = { id: string; sku: string; product: ProductPrices & { name: string }; size: { name: string; group: ProductSizeGroup }; color: { name: string }; secondaryColor?: { name: string } | null };
type ComponentItem = { id: string; code: string; name: string; componentMaterial?: "PVC" | "TR" | "PU" | "EVA" | null; unit: { symbol: string } };
type ReviewLine = {
  key: string;
  rowIndex: number;
  productCode: string | null;
  internalProductCode: string | null;
  material: string | null;
  hasFence: boolean | null;
  fenceItemId: string | null;
  toeInsertItemId: string | null;
  heelInsertItemId: string | null;
  colorMode: "UNICOLOR" | "BICOLOR" | null;
  primaryColor: string | null;
  secondaryColor: string | null;
  size: string;
  quantity: number;
  productVariantId: string | null;
  unitPrice: number | undefined;
  matchStatus: "MATCHED" | "AMBIGUOUS" | "NOT_FOUND";
};
type Analysis = {
  extracted: { date: string | null; customerName: string | null; productionReference: string | null; rows: unknown[]; warnings: string[] };
  lines: Omit<ReviewLine, "unitPrice">[];
  variantOptions: { id: string; label: string }[];
  suggestedCustomerId: string | null;
  customerMatch: {
    status: "MATCHED" | "AMBIGUOUS" | "NOT_FOUND";
    suggestedCustomerId: string | null;
    candidates: Array<Customer & { score: number }>;
  };
  referenceUsed: boolean;
  referenceWarning: string | null;
};
type FormValue = { provider: Provider; customerId: string; customerBrandId?: string; requestedAt: Dayjs; currencyId: string; exchangeRate: number; documentType: "INVOICE" | "RECEIPT"; paymentMethod: string };

function currencyExchangeRate(currency?: Currency) {
  if (!currency || currency.isBase) return 1;
  return currency.exchangeRates[0] ? Number(currency.exchangeRates[0].rate) : undefined;
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error?.message ?? "No se pudo completar la operación.");
  return payload.data;
}

export function OrderImageImportModal({
  open,
  onCancel,
  customers,
  currencies,
  componentItems,
  providers,
  variants,
}: {
  open: boolean;
  onCancel: () => void;
  customers: Customer[];
  currencies: Currency[];
  componentItems: ComponentItem[];
  providers: Option[];
  variants: Variant[];
}) {
  const queryClient = useQueryClient();
  const [form] = Form.useForm<FormValue>();
  const selectedCurrencyId = Form.useWatch("currencyId", form);
  const selectedCustomerId = Form.useWatch("customerId", form);
  const [file, setFile] = useState<File>();
  const [previewUrl, setPreviewUrl] = useState<string>();
  const [analysis, setAnalysis] = useState<Analysis>();
  const [lines, setLines] = useState<ReviewLine[]>([]);

  const reset = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(undefined);
    setPreviewUrl(undefined);
    setAnalysis(undefined);
    setLines([]);
    form.resetFields();
  };
  useEffect(() => {
    if (!open) return;
    const defaultCurrency = currencies.find((item) => item.isBase) ?? currencies[0];
    form.setFieldsValue({
      provider: providers[0]?.value,
      requestedAt: dayjs(),
      currencyId: defaultCurrency?.id,
      exchangeRate: currencyExchangeRate(defaultCurrency),
      documentType: "INVOICE",
      paymentMethod: "CREDIT",
    });
  }, [open, providers, currencies, form]);
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  const chooseFile = (selected: File) => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(selected);
    setPreviewUrl(URL.createObjectURL(selected));
    setAnalysis(undefined);
    setLines([]);
  };

  const priceFor = (variantId: string | null, customerId = form.getFieldValue("customerId"), rate: number | null | undefined = form.getFieldValue("exchangeRate")) =>
    suggestedPrice(customers.find((customer) => customer.id === customerId)?.priceTier,
      variants.find((variant) => variant.id === variantId)?.product, rate);
  const reprice = (customerId: string, rate: number | null | undefined) => {
    setLines((current) => current.map((line) => ({ ...line, unitPrice: priceFor(line.productVariantId, customerId, rate) })));
  };
  const analyze = useMutation({
    mutationFn: async () => {
      const provider = form.getFieldValue("provider");
      if (!file) throw new Error("Selecciona una foto antes de analizar.");
      if (!provider) throw new Error("Selecciona ChatGPT o Claude.");
      const body = new FormData();
      body.append("file", file);
      body.append("provider", provider);
      return api<Analysis>("/api/v1/orders/image-import/preview", { method: "POST", body });
    },
    onSuccess: (value) => {
      setAnalysis(value);
      setLines(value.lines.map((line) => ({ ...line, fenceItemId: null, toeInsertItemId: null, heelInsertItemId: null, unitPrice: priceFor(line.productVariantId, value.suggestedCustomerId ?? "") })));
      if (value.extracted.date) form.setFieldValue("requestedAt", dayjs(value.extracted.date));
      form.setFieldValue("customerId", value.suggestedCustomerId ?? undefined);
      form.setFieldValue("customerBrandId", undefined);
      toast.success("Lectura terminada. Revisa cada talla antes de confirmar.");
    },
    onError: (error) => toast.error(error.message),
  });

  const confirm = useMutation({
    mutationFn: async () => {
      const values = await form.validateFields();
      if (!file || !analysis) throw new Error("Analiza la foto antes de confirmar.");
      if (lines.some((line) => !line.productVariantId || line.quantity <= 0 || line.unitPrice == null || line.unitPrice < 0)) throw new Error("Confirma variante, cantidad y precio en todas las tallas.");
      const body = new FormData();
      const currency = currencies.find((item) => item.id === values.currencyId);
      body.append("file", file);
      body.append("payload", JSON.stringify({
        ...values,
        exchangeRate: currency?.isBase ? 1 : values.exchangeRate,
        requestedAt: values.requestedAt.format("YYYY-MM-DD"),
        extractedData: analysis.extracted,
        lines: lines.map((line) => ({ productVariantId: line.productVariantId, fenceItemId: line.fenceItemId, toeInsertItemId: line.toeInsertItemId, heelInsertItemId: line.heelInsertItemId, quantity: line.quantity, unitPrice: line.unitPrice, sourceRowIndex: line.rowIndex, material: line.material, hasFence: line.hasFence, colorMode: line.colorMode })),
      }));
      return api<{ order: { number: string }; sale: { number: string } }>("/api/v1/orders/image-import/confirm", { method: "POST", body });
    },
    onSuccess: async (value) => {
      toast.success(`Se crearon ${value.order.number} y ${value.sale.number} en borrador.`);
      reset();
      onCancel();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["orders"] }),
        queryClient.invalidateQueries({ queryKey: ["sales"] }),
        queryClient.invalidateQueries({ queryKey: ["sale-options"] }),
        queryClient.invalidateQueries({ queryKey: ["pick-pack"] }),
      ]);
    },
    onError: (error) => toast.error(error.message),
  });

  const variantOptions = useMemo(() => analysis?.variantOptions ?? variants.map((variant) => ({
    id: variant.id,
    label: `${variant.sku} · ${variant.product.name} · ${sizeGroupLabel(variant.size.group)} ${variant.size.name} · ${variant.color.name}${variant.secondaryColor ? ` / ${variant.secondaryColor.name}` : ""}`,
  })), [analysis, variants]);
  const selectedCurrency = currencies.find((currency) => currency.id === selectedCurrencyId);
  const customerBrands = customers.find((customer) => customer.id === selectedCustomerId)?.brands ?? [];
  const customerMatchPresentation = useMemo(() => {
    if (!analysis) return null;
    const readName = analysis.extracted.customerName ?? "no identificado";
    const candidates = analysis.customerMatch.candidates.map((candidate) => `${candidate.code} · ${candidate.name}`).join("; ");
    const bestCandidate = analysis.customerMatch.candidates[0];
    if (analysis.customerMatch.status === "MATCHED") {
      return {
        type: "success" as const,
        message: `Cliente registrado coincidente: ${bestCandidate ? `${bestCandidate.code} · ${bestCandidate.name}` : "seleccionado"}`,
        description: `Nombre leído en la foto: ${readName}. Confirma que el cliente seleccionado sea correcto antes de crear la venta.`,
      };
    }
    if (analysis.customerMatch.status === "AMBIGUOUS") {
      return {
        type: "warning" as const,
        message: "El nombre coincide con más de un cliente registrado",
        description: `Nombre leído: ${readName}. Coincidencias posibles: ${candidates}. Selecciona manualmente el cliente correcto.`,
      };
    }
    return {
      type: "warning" as const,
      message: "El nombre leído no coincide con un cliente registrado",
      description: `Nombre leído: ${readName}. Selecciona manualmente un cliente activo antes de confirmar.`,
    };
  }, [analysis]);
  const updateLine = (key: string, value: Partial<ReviewLine>) => setLines((current) => current.map((line) => line.key === key ? { ...line, ...value } : line));
  const updateRowMetadata = (rowIndex: number, value: Pick<Partial<ReviewLine>, "material" | "hasFence" | "colorMode" | "fenceItemId" | "toeInsertItemId" | "heelInsertItemId">) => setLines((current) => current.map((line) => line.rowIndex === rowIndex ? { ...line, ...value } : line));
  const columns: ColumnsType<ReviewLine> = [
    { title: "Datos leídos", width: 220, render: (_, line) => <Space direction="vertical" size={6} style={{ width: "100%" }}><Typography.Text strong>{line.internalProductCode ?? line.productCode ?? "Sin código"} · talla {line.size}</Typography.Text><Select allowClear aria-label="Tipo de color" value={line.colorMode ?? undefined} placeholder="Color no indicado" onChange={(value) => updateRowMetadata(line.rowIndex, { colorMode: value ?? null })} options={[{ value: "UNICOLOR", label: "Unicolor" }, { value: "BICOLOR", label: "Bicolor" }]} style={{ width: "100%" }} /><Select allowClear aria-label="Uso de cerco" value={line.hasFence === null ? undefined : line.hasFence} placeholder="Cerco no indicado" onChange={(value) => updateRowMetadata(line.rowIndex, { hasFence: value ?? null, ...(value === false ? { fenceItemId: null } : {}) })} options={[{ value: true, label: "Con cerco" }, { value: false, label: "Sin cerco" }]} style={{ width: "100%" }} /></Space> },
    { title: "Material", width: 220, render: (_, line) => <Input value={line.material ?? ""} placeholder="Ej. caucho negro" onChange={(event) => updateRowMetadata(line.rowIndex, { material: event.target.value || null })} /> },
    { title: "Variante confirmada", width: 360, render: (_, line) => <Select status={!line.productVariantId ? "error" : undefined} showSearch optionFilterProp="label" value={line.productVariantId ?? undefined} placeholder="Selecciona la variante correcta" onChange={(value) => updateLine(line.key, { productVariantId: value, unitPrice: priceFor(value), matchStatus: "MATCHED" })} options={variantOptions.map((item) => ({ value: item.id, label: item.label }))} style={{ width: "100%" }} /> },
    { title: "Adiciones del pedido", width: 280, render: (_, line) => <Space direction="vertical" size={6} style={{ width: "100%" }}><Select allowClear disabled={line.hasFence === false} value={line.fenceItemId ?? undefined} placeholder={line.hasFence === false ? "Sin cerco / vira" : "Selecciona cerco / vira"} onChange={(value) => updateRowMetadata(line.rowIndex, { fenceItemId: value ?? null, ...(value ? { hasFence: true } : {}) })} options={componentItems.map((item) => ({ value: item.id, label: `${item.code} · ${item.name}${item.componentMaterial ? ` · ${item.componentMaterial}` : ""} · ${item.unit.symbol}` }))} /><Select allowClear value={line.toeInsertItemId ?? undefined} placeholder="Sin inserto de punta" onChange={(value) => updateRowMetadata(line.rowIndex, { toeInsertItemId: value ?? null })} options={componentItems.map((item) => ({ value: item.id, label: `${item.code} · ${item.name}${item.componentMaterial ? ` · ${item.componentMaterial}` : ""} · ${item.unit.symbol}` }))} /><Select allowClear value={line.heelInsertItemId ?? undefined} placeholder="Sin inserto de talón" onChange={(value) => updateRowMetadata(line.rowIndex, { heelInsertItemId: value ?? null })} options={componentItems.map((item) => ({ value: item.id, label: `${item.code} · ${item.name}${item.componentMaterial ? ` · ${item.componentMaterial}` : ""} · ${item.unit.symbol}` }))} /></Space> },
    { title: "Cantidad", width: 120, render: (_, line) => <InputNumber min={0.001} precision={3} value={line.quantity} onChange={(value) => updateLine(line.key, { quantity: Number(value ?? 0) })} style={{ width: "100%" }} /> },
    { title: "Precio unit.", width: 140, render: (_, line) => <InputNumber min={0} precision={5} step={0.00001} value={line.unitPrice} onChange={(value) => updateLine(line.key, { unitPrice: value ?? undefined })} style={{ width: "100%" }} /> },
  ];

  const close = () => { if (!analyze.isPending && !confirm.isPending) { reset(); onCancel(); } };
  return <Modal
    className="compact-form-modal"
    title={<Space><CameraOutlined />Registrar producción ya fabricada desde foto</Space>}
    open={open}
    onCancel={close}
    width={1100}
    destroyOnHidden
    footer={<Space wrap>
      <Button onClick={close}>Cancelar</Button>
      <Button icon={<SearchOutlined />} loading={analyze.isPending} disabled={!file || confirm.isPending} onClick={() => analyze.mutate()}>Analizar foto</Button>
      <Button type="primary" icon={<CheckOutlined />} loading={confirm.isPending} disabled={!analysis || analyze.isPending} onClick={() => confirm.mutate()}>Crear pedido y venta</Button>
    </Space>}
  >
    <Alert type="warning" showIcon message="La foto representa producción terminada" description="Al confirmar se creará un despacho administrativo sin reservar ni descontar stock. La venta quedará en borrador y la factura se emitirá manualmente desde Ventas." style={{ marginBottom: 16 }} />
    <Form form={form} layout="vertical">
      <div className="purchase-form-grid">
        <Form.Item name="provider" label="IA para leer la foto" rules={[{ required: true }]}><Select options={providers} placeholder="Selecciona un proveedor" /></Form.Item>
        <Form.Item name="customerId" label="Cliente" rules={[{ required: true }]}><Select showSearch optionFilterProp="label" onChange={(id) => { form.setFieldValue("customerBrandId", undefined); reprice(id, form.getFieldValue("exchangeRate")); }} options={customers.map((item) => ({ value: item.id, label: `${item.code} · ${item.name}` }))} /></Form.Item>
        <Form.Item name="customerBrandId" label="Marca del cliente"><Select allowClear disabled={!selectedCustomerId} showSearch optionFilterProp="label" placeholder={selectedCustomerId ? "Sin marca" : "Selecciona primero el cliente"} options={customerBrands.map((brand) => ({ value: brand.id, label: brand.name }))} /></Form.Item>
        <Form.Item name="requestedAt" label="Fecha" rules={[{ required: true }]}><DatePicker style={{ width: "100%" }} /></Form.Item>
        <Form.Item name="currencyId" label="Moneda" rules={[{ required: true }]}><Select onChange={(currencyId) => { const currency = currencies.find((item) => item.id === currencyId); form.setFieldValue("exchangeRate", currencyExchangeRate(currency)); reprice(form.getFieldValue("customerId"), currencyExchangeRate(currency)); }} options={currencies.map((item) => ({ value: item.id, label: `${item.code} · ${item.name}` }))} /></Form.Item>
        {selectedCurrency && !selectedCurrency.isBase ? <Form.Item name="exchangeRate" label="Tipo de cambio" rules={[{ required: true, message: "Ingresa el tipo de cambio." }, { type: "number", min: 0.000001, message: "El tipo de cambio debe ser mayor que cero." }]}><InputNumber onChange={(rate) => reprice(form.getFieldValue("customerId"), rate)} min={0.000001} precision={6} style={{ width: "100%" }} /></Form.Item> : null}
        <Form.Item name="documentType" label="Comprobante previsto" rules={[{ required: true }]}><Select options={[{ value: "INVOICE", label: "Factura" }, { value: "RECEIPT", label: "Boleta" }]} /></Form.Item>
        <Form.Item name="paymentMethod" label="Forma de pago" rules={[{ required: true }]}><Select options={[{ value: "CASH", label: "Efectivo" }, { value: "TRANSFER", label: "Transferencia" }, { value: "CARD", label: "Tarjeta" }, { value: "CREDIT", label: "Crédito" }, { value: "OTHER", label: "Otro" }]} /></Form.Item>
      </div>
    </Form>
    <Space align="start" wrap style={{ width: "100%", marginBottom: 16 }}>
      <Upload.Dragger accept="image/jpeg,image/png,image/webp" maxCount={1} showUploadList={false} beforeUpload={(selected) => { chooseFile(selected as File); return false; }} style={{ width: 420 }}>
        <p className="ant-upload-drag-icon"><CameraOutlined /></p>
        <p>Arrastra o selecciona la foto del formato</p>
        <Typography.Text type="secondary">JPEG, PNG o WebP · máximo 5 MB</Typography.Text>
      </Upload.Dragger>
      {previewUrl ? <Image src={previewUrl} alt="Foto del formato de producción" width={180} height={150} style={{ objectFit: "contain", borderRadius: 8 }} /> : null}
    </Space>
    {customerMatchPresentation ? <Alert type={customerMatchPresentation.type} showIcon message={customerMatchPresentation.message} description={customerMatchPresentation.description} style={{ marginBottom: 16 }} /> : null}
    {analysis ? <Alert type="info" showIcon message={`Fecha: ${analysis.extracted.date ? dayjs(analysis.extracted.date).format("DD/MM/YYYY") : "por revisar"}`} description={`${analysis.extracted.productionReference ? `Referencia: ${analysis.extracted.productionReference} · ` : ""}${analysis.referenceUsed ? "Referencia visual privada aplicada" : "Sin referencia visual"}`} style={{ marginBottom: 16 }} /> : null}
    {analysis?.referenceWarning ? <Alert type="warning" showIcon message="No se aplicó la referencia visual" description={analysis.referenceWarning} style={{ marginBottom: 16 }} /> : null}
    {analysis?.extracted.warnings.length ? <Alert type="warning" showIcon message="Dudas de la lectura" description={analysis.extracted.warnings.join(" · ")} style={{ marginBottom: 16 }} /> : null}
    {analysis ? <Table rowKey="key" size="small" sticky={false} pagination={false} columns={columns} dataSource={lines} scroll={{ x: 1400 }} /> : <Alert type="info" showIcon message="La IA no creará documentos hasta que analices, revises y confirmes la lectura." />}
  </Modal>;
}
