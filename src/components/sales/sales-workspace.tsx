"use client";

import { RowActions } from "@/components/common/row-actions";
import { TableAction } from "@/components/common/table-action";
import { SafetyCertificateOutlined, CodeOutlined, CheckOutlined, CloseCircleOutlined, DollarOutlined, EditOutlined, EyeOutlined, FilePdfOutlined, InfoCircleOutlined, PlusOutlined, ReloadOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Card, DatePicker, Descriptions, Empty, Form, Input, InputNumber, Select, Space, Tooltip, Typography } from "antd";
import { AppModal as Modal } from "@/components/common/app-modal";
import { SemanticTag as Tag } from "@/components/common/semantic-tag";
import type { ColumnsType } from "antd/es/table";
import dayjs, { type Dayjs } from "dayjs";
import Decimal from "decimal.js";
import { useState } from "react";
import { toast } from "sonner";
import { ModuleHeadingIntro } from "@/components/common/module-heading-intro";
import { ResponsiveTable as Table } from "@/components/common/responsive-table";
import { TableSearch, matchesSearch } from "@/components/common/table-search";
import { formatPercentage, formatQuantity, UNIT_COST_PRECISION } from "@/lib/format/number";
import { saleVoidOutcome } from "@/modules/electronic-billing/domain/status";
import { paymentSummary, saleTotals } from "@/modules/sales/domain/sale-calculations";
import { AdvancedFilterField, AdvancedFiltersDrawer } from "@/components/common/advanced-filters-drawer";
import { PdfPreviewModal, type PdfPreviewTarget } from "@/components/common/pdf-preview-modal";
import { ElectronicDocumentPdfModal, type ElectronicDocumentPdfTarget } from "@/components/electronic-billing/electronic-document-pdf-modal";

type Variant = { id: string; sku: string; product: { code: string; name: string }; size: { name: string }; color: { name: string }; secondaryColor?: { name: string } | null };
type Currency = { id: string; code: string; name: string; symbol: string; isBase: boolean; exchangeRates: { rate: string; rateDate: string }[] };
type OrderOption = { id: string; number: string; customer: { id: string; code: string; name: string }; saleLinks: { saleId: string }[]; pickPackOrder: { status: string; lines: { packedQuantity: string; salesOrderLine: { unitPrice: string; productVariantId: string; productVariant: Variant } }[] } };
type RemoteSeries = { id: number; tipo: string; tipo_documento: string; serie: string; siguiente_numero: string; activo: boolean; sucursal: { nombre: string } | null };
type Options = { igvRate: string; currencies: Currency[]; orders: OrderOption[]; electronicBilling: { enabled: boolean; series: RemoteSeries[]; seriesError?: string | null } };
type SaleLine = { id: string; quantity: string; unitPrice: string; productVariant: Variant };
type Payment = { id: string; amount: string; paymentDate: string; method: string; reference?: string; notes?: string; createdBy: { name: string; username: string } };
type ElectronicDocument = { id: string; businessKey: string; kind: string; status: string; remoteId?: string; number?: string; remoteStatus?: string; sunatDescription?: string; lastError?: string };
type Sale = { id: string; number: string; status: string; paymentStatus: string; documentType: string; documentSeries?: string; documentNumber?: string; issueDate: string; dueDate?: string; exchangeRate: string; discountRate: string; taxRate: string; paymentMethod: string; notes?: string; customer: { id: string; code: string; name: string }; currency: Omit<Currency, "exchangeRates">; salesOrders: { salesOrder: { id: string; number: string } }[]; lines: SaleLine[]; payments: Payment[]; electronicDocuments: ElectronicDocument[] };
type SaleForm = { salesOrderIds: string[]; currencyId: string; documentType: string; documentSeries?: string; documentNumber?: string; issueDate: Dayjs; dueDate?: Dayjs; exchangeRate: number; discountRate: number; paymentMethod: string; notes?: string; lines: { productVariantId: string; quantity: number; unitPrice: number; baseUnitPrice?: string; label: string }[] };
type PaymentForm = { amount: number; paymentDate: Dayjs; method: string; reference?: string; notes?: string };

async function api<T>(url: string, init?: RequestInit): Promise<T> { const response = await fetch(url, init); const payload = await response.json(); if (!response.ok) throw new Error(payload.error?.message ?? "No se pudo completar la operación."); return payload.data; }

const saleStatuses: Record<string, [string, string]> = { DRAFT: ["Borrador", "blue"], ISSUED: ["Emitida", "green"], VOIDED: ["Anulada", "default"], VOID_PENDING: ["Anulación en trámite", "gold"] };
const paymentStatuses: Record<string, [string, string]> = { PENDING: ["Pendiente", "orange"], PARTIAL: ["Parcial", "gold"], PAID: ["Pagada", "green"] };
const documentLabels: Record<string, string> = { INVOICE: "Factura", RECEIPT: "Boleta", SALE_NOTE: "Nota de venta", OTHER: "Otro" };
const paymentLabels: Record<string, string> = { CASH: "Efectivo", TRANSFER: "Transferencia", CARD: "Tarjeta", CREDIT: "Crédito", OTHER: "Otro" };
const fiscalStatuses: Record<string, [string, string]> = { SUBMITTING: ["Enviando", "processing"], PENDING: ["Pendiente", "gold"], SENT: ["Enviado", "blue"], PROCESSING: ["Procesando", "processing"], ACCEPTED: ["Aceptado", "green"], ACCEPTED_WITH_OBSERVATION: ["Aceptado c/ obs.", "cyan"], REJECTED: ["Rechazado", "red"], ERROR: ["Error", "red"], VOIDED: ["Anulado", "default"] };

function voidRequest(sale: Sale) {
  return sale.electronicDocuments.find((doc) => doc.businessKey === `sale:${sale.id}:void`);
}

function displaySaleStatus(sale: Sale) {
  const request = voidRequest(sale);
  if (!request) return sale.status;
  const outcome = saleVoidOutcome(request.status);
  if (outcome === "accepted") return "VOIDED";
  return outcome === "rejected" ? "ISSUED" : "VOID_PENDING";
}

function summary(sale: Sale) {
  const totals = saleTotals(sale.lines, sale.discountRate, sale.taxRate, sale.exchangeRate);
  return { totals, payments: paymentSummary(totals.total, sale.payments) };
}

export function SalesWorkspace({ permissions }: { permissions: string[] }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Sale>();
  const [paying, setPaying] = useState<Sale>();
  const [search, setSearch] = useState("");
  const [range, setRange] = useState<[Dayjs, Dayjs] | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>();
  const [paymentFilter, setPaymentFilter] = useState<string>();
  const [customerFilter, setCustomerFilter] = useState<string>();
  const [currencyFilter, setCurrencyFilter] = useState<string>();
  const [selectedSales, setSelectedSales] = useState<React.Key[]>([]);
  const [pdfPreview, setPdfPreview] = useState<PdfPreviewTarget | null>(null);
  const [pdfTarget, setPdfTarget] = useState<ElectronicDocumentPdfTarget | null>(null);
  const [form] = Form.useForm<SaleForm>();
  const [paymentForm] = Form.useForm<PaymentForm>();
  const query = range ? `?from=${range[0].format("YYYY-MM-DD")}&to=${range[1].format("YYYY-MM-DD")}` : "";
  const records = useQuery({ queryKey: ["sales", range?.[0]?.format("YYYY-MM-DD"), range?.[1]?.format("YYYY-MM-DD")], queryFn: () => api<{ items: Sale[] }>(`/api/v1/sales${query}`) });
  const options = useQuery({ queryKey: ["sale-options"], queryFn: () => api<Options>("/api/v1/sales/options") });
  const formLines = Form.useWatch("lines", form) ?? [];
  const selectedDocumentType = Form.useWatch("documentType", form);
  const selectedDocumentSeries = Form.useWatch("documentSeries", form);
  const discountRate = Form.useWatch("discountRate", form) ?? 0;
  const currencyId = Form.useWatch("currencyId", form);
  const exchangeRate = Form.useWatch("exchangeRate", form) ?? 1;
  const selectedCurrency = options.data?.currencies.find((currency) => currency.id === currencyId);
  const electronicSeries = (options.data?.electronicBilling.series ?? []).filter((item) => item.activo && item.tipo_documento === (selectedDocumentType === "INVOICE" ? "01" : selectedDocumentType === "RECEIPT" ? "03" : ""));
  const preview = saleTotals(formLines.map((line) => ({ quantity: line.quantity ?? 0, unitPrice: line.unitPrice ?? 0 })), discountRate, options.data?.igvRate ?? 18, exchangeRate);
  const filtered = (records.data?.items ?? []).filter((sale) => matchesSearch(search, sale.number, sale.customer.name, sale.customer.code, sale.documentSeries, sale.documentNumber, ...sale.salesOrders.map((item) => item.salesOrder.number)) && (!statusFilter || displaySaleStatus(sale) === statusFilter) && (!paymentFilter || sale.paymentStatus === paymentFilter) && (!customerFilter || sale.customer.id === customerFilter) && (!currencyFilter || sale.currency.id === currencyFilter));

  const refresh = async () => Promise.all([queryClient.invalidateQueries({ queryKey: ["sales"] }), queryClient.invalidateQueries({ queryKey: ["sale-options"] })]);
  const save = useMutation({ mutationFn: (values: SaleForm) => api(editing ? `/api/v1/sales/${editing.id}` : "/api/v1/sales", { method: editing ? "PATCH" : "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...values, issueDate: values.issueDate.format("YYYY-MM-DD"), dueDate: values.dueDate?.format("YYYY-MM-DD"), lines: values.lines.map(({ productVariantId, unitPrice }) => ({ productVariantId, unitPrice })) }) }), onSuccess: async () => { toast.success(editing ? "Venta actualizada." : "Venta creada como borrador."); setOpen(false); setEditing(undefined); form.resetFields(); await refresh(); }, onError: (error) => toast.error(error.message) });
  const transition = useMutation({ mutationFn: ({ id, action }: { id: string; action: "issue" | "void" }) => api(`/api/v1/sales/${id}/${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }), onSuccess: async (_, variables) => { toast.success(variables.action === "issue" ? "Documento emitido y enviado a la plataforma SUNAT." : "Solicitud de anulación enviada."); await refresh(); }, onError: async (error, variables) => { toast.error(error.message); if (variables.action === "void") await refresh(); } });
  const bulkIssue = useMutation({
    mutationFn: () => api<{ resumen: { creadas: number; errores: number } }>("/api/v1/sales/bulk-issue", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ saleIds: selectedSales }) }),
    onSuccess: async (result) => { toast.success(`${result.resumen.creadas} factura(s) enviadas. ${result.resumen.errores ? `${result.resumen.errores} con error.` : ""}`); setSelectedSales([]); await refresh(); },
    onError: (error) => toast.error(error.message),
  });
  const refreshFiscal = useMutation({ mutationFn: (id: string) => api(`/api/v1/electronic-billing/documents/${id}/refresh`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }), onSuccess: async () => { toast.success("Estado SUNAT actualizado."); await refresh(); }, onError: (error) => toast.error(error.message) });
  const addPayment = useMutation({ mutationFn: (values: PaymentForm) => api(`/api/v1/sales/${paying?.id}/payments`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...values, paymentDate: values.paymentDate.format("YYYY-MM-DD") }) }), onSuccess: async () => { toast.success("Pago registrado."); setPaying(undefined); paymentForm.resetFields(); await refresh(); }, onError: (error) => toast.error(error.message) });

  const availableOrders = (options.data?.orders ?? []).filter((order) => !order.saleLinks.length || order.saleLinks.some((link) => link.saleId === editing?.id));
  const loadOrders = (ids: string[]) => {
    const rate = form.getFieldValue("exchangeRate");
    const selected = availableOrders.filter((order) => ids.includes(order.id));
    const customerIds = new Set(selected.map((order) => order.customer.id));
    if (customerIds.size > 1) {
      const customerId = selected[0]?.customer.id;
      const compatible = selected.filter((order) => order.customer.id === customerId).map((order) => order.id);
      form.setFieldValue("salesOrderIds", compatible);
      toast.warning("Solo se conservaron pedidos del mismo cliente.");
      return loadOrders(compatible);
    }
    const aggregate = new Map<string, { variant: Variant; quantity: Decimal; value: Decimal }>();
    selected.forEach((order) => order.pickPackOrder.lines.forEach((line) => {
      const current = aggregate.get(line.salesOrderLine.productVariantId) ?? { variant: line.salesOrderLine.productVariant, quantity: new Decimal(0), value: new Decimal(0) };
      const quantity = new Decimal(line.packedQuantity);
      current.quantity = current.quantity.add(quantity);
      current.value = current.value.add(quantity.mul(line.salesOrderLine.unitPrice));
      aggregate.set(line.salesOrderLine.productVariantId, current);
    }));
    form.setFieldValue("lines", [...aggregate.entries()].map(([productVariantId, item]) => {
      const baseUnitPrice = item.quantity.isZero() ? new Decimal(0) : item.value.div(item.quantity);
      return {
        productVariantId, quantity: item.quantity.toNumber(), baseUnitPrice: baseUnitPrice.toString(),
        unitPrice: rate > 0 ? baseUnitPrice.div(rate).toDecimalPlaces(5).toNumber() : undefined,
        label: item.variant.sku + " · " + item.variant.product.name + " · Talla " + item.variant.size.name,
      };
    }));
  };
  const repriceLines = (rate: number | null) => {
    const lines: SaleForm["lines"] = form.getFieldValue("lines") ?? [];
    lines.forEach((line, index) => {
      if (line.baseUnitPrice != null) {
        const price = rate && rate > 0 ? new Decimal(line.baseUnitPrice).div(rate).toDecimalPlaces(5).toNumber() : undefined;
        form.setFieldValue(["lines", index, "unitPrice"], price);
      } else if (rate && rate > 0 && line.unitPrice != null) {
        form.setFieldValue(["lines", index, "baseUnitPrice"], new Decimal(line.unitPrice).mul(rate).toString());
      }
    });
  };
  const changeCurrency = (id: string) => {
    const currency = options.data?.currencies.find((item) => item.id === id);
    const rate = currency?.isBase ? 1 : Number(currency?.exchangeRates[0]?.rate ?? 0) || null;
    form.setFieldValue("exchangeRate", rate);
    repriceLines(rate);
  };
  const changeDocumentType = (type: string) => {
    form.setFieldValue("documentNumber", undefined);
    if (type === "INVOICE" || type === "RECEIPT") {
      const code = type === "INVOICE" ? "01" : "03";
      form.setFieldValue("documentSeries", options.data?.electronicBilling.series.find((item) => item.activo && item.tipo_documento === code)?.serie);
    } else {
      form.setFieldValue("documentSeries", undefined);
    }
  };
  const openCreate = () => { const base = options.data?.currencies.find((currency) => currency.isBase) ?? options.data?.currencies[0]; setEditing(undefined); form.resetFields(); form.setFieldsValue({ issueDate: dayjs(), currencyId: base?.id, exchangeRate: base?.isBase ? 1 : Number(base?.exchangeRates[0]?.rate ?? 0) || undefined, discountRate: 0, documentType: "SALE_NOTE", paymentMethod: "CREDIT", salesOrderIds: [], lines: [] }); setOpen(true); };
  const openEdit = (sale: Sale) => { setEditing(sale); form.setFieldsValue({ salesOrderIds: sale.salesOrders.map((item) => item.salesOrder.id), currencyId: sale.currency.id, documentType: sale.documentType, documentSeries: sale.documentSeries, documentNumber: sale.documentNumber, issueDate: dayjs(sale.issueDate), dueDate: sale.dueDate ? dayjs(sale.dueDate) : undefined, exchangeRate: Number(sale.exchangeRate), discountRate: Number(sale.discountRate), paymentMethod: sale.paymentMethod, notes: sale.notes, lines: sale.lines.map((line) => ({ productVariantId: line.productVariant.id, quantity: Number(line.quantity), unitPrice: Number(line.unitPrice), baseUnitPrice: new Decimal(line.unitPrice).mul(sale.exchangeRate).toString(), label: `${line.productVariant.sku} · ${line.productVariant.product.name} · Talla ${line.productVariant.size.name}` })) }); setOpen(true); };
  const openPayment = (sale: Sale) => { setPaying(sale); const pending = summary(sale).payments.balance; paymentForm.setFieldsValue({ amount: Number(pending), paymentDate: dayjs(), method: sale.paymentMethod }); };

  const lineColumns: ColumnsType<SaleLine> = [
    { title: "SKU", width: 140, render: (_, line) => <strong>{line.productVariant.sku}</strong> },
    { title: "Producto", render: (_, line) => `${line.productVariant.product.name} · Talla ${line.productVariant.size.name} · ${[line.productVariant.color.name, line.productVariant.secondaryColor?.name].filter(Boolean).join(" / ")}` },
    { title: "Cantidad", dataIndex: "quantity", width: 100, align: "right", render: (value) => formatQuantity(value) },
    { title: "P. unitario", dataIndex: "unitPrice", width: 125, align: "right", render: (value) => new Decimal(value).toFixed(5) },
    { title: "Importe", width: 125, align: "right", render: (_, line) => new Decimal(line.quantity).mul(line.unitPrice).toFixed(2) },
  ];
  const paymentColumns: ColumnsType<Payment> = [
    { title: "Fecha", dataIndex: "paymentDate", width: 110, render: (value) => dayjs(value).format("DD/MM/YYYY") },
    { title: "Medio", dataIndex: "method", width: 130, render: (value) => paymentLabels[value] ?? value },
    { title: "Referencia", dataIndex: "reference", render: (value) => value || "—" },
    { title: "Importe", dataIndex: "amount", width: 120, align: "right", render: (value) => new Decimal(value).toFixed(2) },
  ];
  const primaryFiscal = (sale: Sale) => sale.electronicDocuments.find((item) => item.kind === "INVOICE" || item.kind === "RECEIPT");
  const columns: ColumnsType<Sale> = [
    { title: "Venta", dataIndex: "number", width: 155, render: (value) => <strong>{value}</strong> },
    { title: "Cliente", width: 220, render: (_, sale) => <><strong>{sale.customer.name}</strong><br /><Typography.Text type="secondary">{sale.customer.code}</Typography.Text></> },
    { title: "Documento", width: 165, render: (_, sale) => `${documentLabels[sale.documentType] ?? sale.documentType}${sale.documentSeries && sale.documentNumber ? ` ${sale.documentSeries}-${sale.documentNumber}` : ""}` },
    { title: "Emisión", dataIndex: "issueDate", width: 105, render: (value) => dayjs(value).format("DD/MM/YYYY") },
    { title: "Total", width: 130, align: "right", render: (_, sale) => `${sale.currency.symbol} ${summary(sale).totals.total.toFixed(2)}` },
    { title: "Saldo", width: 130, align: "right", render: (_, sale) => `${sale.currency.symbol} ${summary(sale).payments.balance.toFixed(2)}` },
    { title: "Venta", dataIndex: "status", width: 155, render: (_, sale) => { const value = displaySaleStatus(sale); const [label, color] = saleStatuses[value] ?? [value, "default"]; return <Tag color={color}>{label}</Tag>; } },
    { title: "Pago", dataIndex: "paymentStatus", width: 105, render: (value) => { const [label, color] = paymentStatuses[value] ?? [value, "default"]; return <Tag color={color}>{label}</Tag>; } },
    { title: "SUNAT", width: 185, render: (_, sale) => {
      const request = voidRequest(sale);
      const fiscal = request ?? primaryFiscal(sale);
      if (!fiscal) return ["INVOICE", "RECEIPT"].includes(sale.documentType) ? <Tag>Pendiente de emitir</Tag> : "—";
      const [label, color] = fiscalStatuses[fiscal.status] ?? [fiscal.status, "default"];
      const detail = fiscal.lastError || fiscal.sunatDescription || fiscal.remoteStatus;
      if (request && ["REJECTED", "ERROR"].includes(request.status)) {
        return <Typography.Text type="danger">{request.status === "REJECTED" ? "Anulación rechazada" : "Error de anulación"} · {detail || "Sin detalle de SUNAT"}</Typography.Text>;
      }
      return <Tooltip title={detail}><Tag color={color}>{request ? `Anulación · ${label}` : label}</Tag></Tooltip>;
    } },
    { title: "Acciones", width: 150, render: (_, sale) => {
      const fiscal = primaryFiscal(sale);
      const request = voidRequest(sale);
      const consult = request?.remoteId ? request : fiscal;
      const electronic = sale.documentType === "INVOICE" || sale.documentType === "RECEIPT";
      return <RowActions>
        {sale.status === "DRAFT" && permissions.includes("sales.update") ? <TableAction label="Editar" icon={<EditOutlined />} onClick={() => openEdit(sale)} /> : null}
        {permissions.includes("sales.print") ? <TableAction label="Vista previa" icon={<FilePdfOutlined />} onClick={() => setPdfPreview({ title: `Venta ${sale.number}`, downloadUrl: `/api/v1/sales/${sale.id}/print` })} /> : null}
        {sale.status === "DRAFT" && permissions.includes("sales.issue") ? <TableAction label="Emitir" type="primary" icon={<CheckOutlined />} onClick={() => Modal.confirm({ title: `¿Emitir ${sale.number}?`, content: electronic ? "Se enviará directamente a la plataforma de facturación SUNAT y la venta quedará cerrada para edición." : "La venta quedará cerrada para edición. Esto no generará otro movimiento de stock.", okText: electronic ? "Emitir y enviar" : "Emitir", onOk: () => transition.mutateAsync({ id: sale.id, action: "issue" }) })} /> : null}
        {consult?.remoteId ? <TableAction label={request?.remoteId ? "Consultar anulación" : "SUNAT"} icon={<ReloadOutlined />} loading={refreshFiscal.isPending && refreshFiscal.variables === consult.id} onClick={() => refreshFiscal.mutate(consult.id)} /> : null}
        {fiscal?.remoteId ? <TableAction label="Ver comprobante" icon={<EyeOutlined />} onClick={() => setPdfTarget({ documentId: fiscal.id, documentNumber: fiscal.number ?? (sale.documentNumber ? `${sale.documentSeries}-${sale.documentNumber}` : undefined), documentKind: fiscal.kind })} /> : null}
        {fiscal?.remoteId ? <TableAction label="XML" icon={<CodeOutlined />} href={`/api/v1/electronic-billing/documents/${fiscal.id}/xml`} /> : null}
        {fiscal?.remoteId ? <TableAction label="CDR" icon={<SafetyCertificateOutlined />} href={`/api/v1/electronic-billing/documents/${fiscal.id}/cdr`} /> : null}
        {sale.status === "ISSUED" && displaySaleStatus(sale) === "ISSUED" && sale.paymentStatus !== "PAID" && permissions.includes("sales.payment") ? <TableAction label="Registrar pago" icon={<DollarOutlined />} onClick={() => openPayment(sale)} /> : null}
        {sale.status === "ISSUED" && !request?.remoteId && sale.paymentStatus === "PENDING" && permissions.includes("sales.void") ? <TableAction label="Anular" danger icon={<CloseCircleOutlined />} onClick={() => Modal.confirm({ title: `¿Anular ${sale.number}?`, content: electronic ? "Se enviará una comunicación de baja (factura) o un resumen de anulación (boleta). SUNAT debe haber aceptado primero el comprobante." : "La anulación no altera el despacho ni el kardex.", okText: electronic ? "Solicitar anulación" : "Anular", okButtonProps: { danger: true }, onOk: () => transition.mutateAsync({ id: sale.id, action: "void" }) })} /> : null}
      </RowActions>;
    } },
  ];

  return <>
    <div className="page-heading"><ModuleHeadingIntro title="Ventas" eyebrow="Comercial" description="Documenta pedidos despachados y controla pagos sin volver a descontar existencias." /><Space wrap className="module-actions"><TableSearch value={search} onChange={setSearch} placeholder="Buscar venta, documento, cliente o pedido" /><AdvancedFiltersDrawer open={filtersOpen} onOpenChange={setFiltersOpen} activeCount={[range, statusFilter, paymentFilter, customerFilter, currencyFilter].filter(Boolean).length} onClear={() => { setRange(null); setStatusFilter(undefined); setPaymentFilter(undefined); setCustomerFilter(undefined); setCurrencyFilter(undefined); }}><AdvancedFilterField label="Período"><DatePicker.RangePicker value={range} onChange={(value) => setRange(value ? [value[0]!, value[1]!] : null)} format="DD/MM/YYYY" style={{ width: "100%" }} /></AdvancedFilterField><AdvancedFilterField label="Estado de venta"><Select allowClear placeholder="Todos los estados" value={statusFilter} onChange={setStatusFilter} options={Object.entries(saleStatuses).map(([value, [label]]) => ({ value, label }))} style={{ width: "100%" }} /></AdvancedFilterField><AdvancedFilterField label="Estado de pago"><Select allowClear placeholder="Todos los estados" value={paymentFilter} onChange={setPaymentFilter} options={Object.entries(paymentStatuses).map(([value, [label]]) => ({ value, label }))} style={{ width: "100%" }} /></AdvancedFilterField><AdvancedFilterField label="Cliente"><Select allowClear showSearch optionFilterProp="label" placeholder="Todos los clientes" value={customerFilter} onChange={setCustomerFilter} options={Array.from(new Map((records.data?.items ?? []).map((sale) => [sale.customer.id, { value: sale.customer.id, label: `${sale.customer.code} · ${sale.customer.name}` }])).values())} style={{ width: "100%" }} /></AdvancedFilterField><AdvancedFilterField label="Moneda"><Select allowClear placeholder="Todas las monedas" value={currencyFilter} onChange={setCurrencyFilter} options={options.data?.currencies.map((currency) => ({ value: currency.id, label: `${currency.code} · ${currency.name}` }))} style={{ width: "100%" }} /></AdvancedFilterField></AdvancedFiltersDrawer><Tooltip title="Actualizar"><Button icon={<ReloadOutlined />} aria-label="Actualizar" onClick={() => records.refetch()} /></Tooltip></Space></div>
    <Card className="section-card" title="Registro de ventas" extra={<Space>{permissions.includes("sales.issue") ? <Button icon={<CheckOutlined />} disabled={!selectedSales.length} loading={bulkIssue.isPending} onClick={() => Modal.confirm({ title: `¿Emitir ${selectedSales.length} factura(s)?`, content: "Las facturas se crearán en una sola operación masiva y se enviarán directamente a la plataforma SUNAT.", okText: "Emitir facturas", cancelText: "Cancelar", onOk: () => bulkIssue.mutateAsync() })}>Emisión masiva</Button> : null}{permissions.includes("sales.create") ? <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>Nueva venta</Button> : null}</Space>}>
      {records.error ? <Alert type="error" showIcon message={records.error.message} style={{ marginBottom: 16 }} /> : null}
      <Table rowKey="id" size="middle" loading={records.isLoading} columns={columns} dataSource={filtered} rowSelection={permissions.includes("sales.issue") ? { selectedRowKeys: selectedSales, onChange: setSelectedSales, getCheckboxProps: (sale) => ({ disabled: sale.status !== "DRAFT" || sale.documentType !== "INVOICE", title: sale.documentType !== "INVOICE" ? "Solo se admite emisión masiva de facturas." : undefined }) } : undefined} expandable={{ expandedRowRender: (sale) => <Space direction="vertical" style={{ width: "100%" }}><Typography.Text strong>Pedidos: {sale.salesOrders.map((item) => item.salesOrder.number).join(", ")}</Typography.Text>{sale.electronicDocuments.length ? <Alert type="info" showIcon message="Trazabilidad fiscal" description={sale.electronicDocuments.map((item) => `${documentLabels[item.kind] ?? item.kind}: ${item.number ?? "sin número"} · ${fiscalStatuses[item.status]?.[0] ?? item.status}`).join(" | ")} /> : null}<Table rowKey="id" size="small" sticky={false} pagination={false} columns={lineColumns.map((column) => ["P. unitario", "Importe"].includes(String(column.title)) ? { ...column, render: column.title === "P. unitario" ? (value: string) => `${sale.currency.symbol} ${new Decimal(value).toFixed(5)}` : (_: unknown, line: SaleLine) => `${sale.currency.symbol} ${new Decimal(line.quantity).mul(line.unitPrice).toFixed(2)}` } : column)} dataSource={sale.lines} />{sale.payments.length ? <><Typography.Text strong>Pagos</Typography.Text><Table rowKey="id" size="small" sticky={false} pagination={false} columns={paymentColumns.map((column) => column.title === "Importe" ? { ...column, render: (value: string) => `${sale.currency.symbol} ${new Decimal(value).toFixed(2)}` } : column)} dataSource={sale.payments} /></> : null}</Space> }} scroll={{ x: 1850 }} pagination={{ pageSize: 8, pageSizeOptions: [8, 16, 32], showTotal: (total) => `${total} registros` }} locale={{ emptyText: <Empty description="Aún no hay ventas registradas" /> }} />
    </Card>
    <Modal className="compact-form-modal" title={editing ? `Editar ${editing.number}` : "Nueva venta"} open={open} onCancel={() => { setOpen(false); setEditing(undefined); }} onOk={() => form.submit()} okText={editing ? "Guardar cambios" : "Crear borrador"} confirmLoading={save.isPending} width={1000} destroyOnHidden>
      <Form form={form} layout="vertical" onFinish={(values) => save.mutate(values)}>
        <Form.Item name="salesOrderIds" label="Pedidos despachados" rules={[{ required: true }]} tooltip="Puedes consolidar varios pedidos si pertenecen al mismo cliente."><Select mode="multiple" maxTagCount="responsive" showSearch optionFilterProp="label" onChange={(ids) => loadOrders(ids)} options={availableOrders.map((order) => ({ value: order.id, label: `${order.number} · ${order.customer.name}` }))} /></Form.Item>
        {(selectedDocumentType === "INVOICE" || selectedDocumentType === "RECEIPT") && !options.data?.electronicBilling.enabled ? <Alert type="warning" showIcon message="La facturación electrónica todavía no está configurada en el servidor." style={{ marginBottom: 16 }} /> : null}
        {(selectedDocumentType === "INVOICE" || selectedDocumentType === "RECEIPT") && options.data?.electronicBilling.seriesError ? <Alert type="warning" showIcon message="No se pudieron sincronizar las series con la plataforma SUNAT." description={options.data.electronicBilling.seriesError} style={{ marginBottom: 16 }} action={<Button size="small" onClick={() => options.refetch()}>Reintentar</Button>} /> : null}
        {(selectedDocumentType === "INVOICE" || selectedDocumentType === "RECEIPT") && options.data?.electronicBilling.enabled && !electronicSeries.length && !options.data.electronicBilling.seriesError ? <Alert type="warning" showIcon message={`No hay una serie activa para ${selectedDocumentType === "INVOICE" ? "facturas" : "boletas"}.`} description="Créala o actívala en la plataforma SUNAT y actualiza esta vista." style={{ marginBottom: 16 }} /> : null}
        <div className="sale-form-grid">
          {editing ? <Form.Item label="Código"><Input disabled value={editing.number} /></Form.Item> : null}
          <Form.Item name="documentType" label={<Space size={4}>Tipo de documento{(selectedDocumentType === "INVOICE" || selectedDocumentType === "RECEIPT") && selectedDocumentSeries ? <Tooltip title={`La numeración se asignará automáticamente al emitir (${selectedDocumentSeries}).`}><InfoCircleOutlined /></Tooltip> : null}</Space>} rules={[{ required: true }]}><Select onChange={changeDocumentType} options={Object.entries(documentLabels).map(([value, label]) => ({ value, label }))} /></Form.Item>
          {selectedDocumentType === "INVOICE" || selectedDocumentType === "RECEIPT" ? <Form.Item name="documentSeries" label="Serie SUNAT" rules={[{ required: true, message: "Selecciona una serie activa." }]}><Select placeholder="Selecciona una serie" options={electronicSeries.map((item) => ({ value: item.serie, label: `${item.serie} · siguiente ${item.siguiente_numero}${item.sucursal ? ` · ${item.sucursal.nombre}` : ""}` }))} /></Form.Item> : <Form.Item name="documentSeries" label="Serie"><Input placeholder="Ej. NV01" /></Form.Item>}
          {selectedDocumentType !== "INVOICE" && selectedDocumentType !== "RECEIPT" ? <Form.Item name="documentNumber" label="Número"><Input placeholder="Ej. 000001" /></Form.Item> : null}
          <Form.Item name="issueDate" label="Fecha de emisión" rules={[{ required: true }]}><DatePicker style={{ width: "100%" }} /></Form.Item>
          <Form.Item name="dueDate" label="Fecha de vencimiento"><DatePicker style={{ width: "100%" }} /></Form.Item>
          <Form.Item name="currencyId" label="Moneda" rules={[{ required: true }]}><Select onChange={changeCurrency} options={options.data?.currencies.map((currency) => ({ value: currency.id, label: `${currency.code} · ${currency.name}` }))} /></Form.Item>
          <Form.Item name="exchangeRate" label="Tipo de cambio" rules={[{ required: true }]}><InputNumber onChange={repriceLines} min={0.001} precision={UNIT_COST_PRECISION} disabled={selectedCurrency?.isBase} style={{ width: "100%" }} /></Form.Item>
          <Form.Item name="discountRate" label="Descuento (%)" rules={[{ required: true }]}><InputNumber min={0} max={100} precision={2} style={{ width: "100%" }} /></Form.Item>
          <Form.Item name="paymentMethod" label="Forma de pago" rules={[{ required: true }]}><Select options={Object.entries(paymentLabels).map(([value, label]) => ({ value, label }))} /></Form.Item>
        </div>
        <Form.Item name="notes" label="Observaciones"><Input.TextArea rows={2} /></Form.Item>
        <Form.List name="lines">{(fields) => <Space direction="vertical" style={{ width: "100%" }}><Typography.Title level={5}>Productos realmente despachados</Typography.Title>{fields.length ? fields.map((field) => <Card size="small" key={field.key}><div className="sale-form-grid"><Form.Item name={[field.name, "label"]} label="Producto"><Input disabled /></Form.Item><Form.Item name={[field.name, "quantity"]} label="Cantidad despachada"><InputNumber disabled precision={3} style={{ width: "100%" }} /></Form.Item><Form.Item name={[field.name, "unitPrice"]} label={`Precio unitario ${selectedCurrency?.code ?? ""}`} rules={[{ required: true }]}><InputNumber onChange={(value) => { const rate = form.getFieldValue("exchangeRate"); form.setFieldValue(["lines", field.name, "baseUnitPrice"], value != null && rate > 0 ? new Decimal(value).mul(rate).toString() : undefined); }} min={0} precision={5} step={0.00001} style={{ width: "100%" }} /></Form.Item><Form.Item name={[field.name, "productVariantId"]} hidden><Input /></Form.Item></div></Card>) : <Alert type="info" showIcon message="Selecciona uno o más pedidos despachados para cargar sus productos." />}</Space>}</Form.List>
        <Descriptions bordered size="small" column={{ xs: 1, sm: 2, md: 3 }} style={{ marginTop: 18 }} items={[{ key: "subtotal", label: "Subtotal", children: `${selectedCurrency?.symbol ?? ""} ${preview.subtotal.toFixed(2)}` }, { key: "igv", label: `IGV (${formatPercentage(options.data?.igvRate ?? 18)} %)`, children: `${selectedCurrency?.symbol ?? ""} ${preview.tax.toFixed(2)}` }, { key: "total", label: "Total", children: <strong>{selectedCurrency?.symbol ?? ""} {preview.total.toFixed(2)}</strong> }]} />
      </Form>
    </Modal>
    <Modal className="compact-form-modal" width={760} title={paying ? `Registrar pago de ${paying.number}` : "Registrar pago"} open={Boolean(paying)} onCancel={() => { setPaying(undefined); paymentForm.resetFields(); }} onOk={() => paymentForm.submit()} okText="Registrar pago" confirmLoading={addPayment.isPending} destroyOnHidden>
      {paying ? <Alert type="info" showIcon message={`Saldo pendiente: ${paying.currency.symbol} ${summary(paying).payments.balance.toFixed(2)}`} style={{ marginBottom: 16 }} /> : null}
      <Form form={paymentForm} layout="vertical" onFinish={(values) => addPayment.mutate(values)}><div className="sale-form-grid"><Form.Item name="amount" label="Importe" rules={[{ required: true }]}><InputNumber min={0.01} precision={2} max={paying ? Number(summary(paying).payments.balance) : undefined} style={{ width: "100%" }} /></Form.Item><Form.Item name="paymentDate" label="Fecha" rules={[{ required: true }]}><DatePicker style={{ width: "100%" }} /></Form.Item><Form.Item name="method" label="Medio de pago" rules={[{ required: true }]}><Select options={Object.entries(paymentLabels).map(([value, label]) => ({ value, label }))} /></Form.Item><Form.Item name="reference" label="Referencia"><Input /></Form.Item></div><Form.Item name="notes" label="Observaciones"><Input.TextArea rows={2} /></Form.Item></Form>
    </Modal>
    <PdfPreviewModal target={pdfPreview} onClose={() => setPdfPreview(null)} />
    <ElectronicDocumentPdfModal {...(pdfTarget ?? { documentId: "" })} open={Boolean(pdfTarget)} onClose={() => setPdfTarget(null)} permissions={permissions} />
  </>;
}
