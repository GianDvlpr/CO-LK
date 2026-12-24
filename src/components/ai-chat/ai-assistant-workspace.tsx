"use client";

import {
  CheckOutlined,
  CloseOutlined,
  DeleteOutlined,
  DownloadOutlined,
  FileTextOutlined,
  ExportOutlined,
  RobotOutlined,
  SendOutlined,
  SettingOutlined,
  UserOutlined,
} from "@ant-design/icons";
import { useQueryClient } from "@tanstack/react-query";
import { Alert, Avatar, Button, Card, Empty, Input, Select, Space, Spin, Tooltip, Typography } from "antd";
import { AppModal as Modal } from "@/components/common/app-modal";
import { SemanticTag as Tag } from "@/components/common/semantic-tag";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ModuleHeadingIntro } from "@/components/common/module-heading-intro";
import { AiModelManager } from "@/components/ai-chat/ai-model-manager";
import { AiModelRating } from "@/components/ai-chat/ai-model-rating";
import { AiPromptTemplateManager } from "@/components/ai-chat/ai-prompt-template-manager";
import { orderListQuery } from "@/modules/orders/domain/order-list-filters";
import type { AiChatMessage, AiChatResult, AiGuideDraft, AiInventoryAction, AiInvoiceDraft, AiModelOption, AiOrderConfirmation, AiOrderDraft, AiProductionDraft, AiQuotationAction, AiQuotationDraft, AiSaleDraft } from "@/modules/ai-chat/domain/types";

type DisplayMessage = AiChatMessage & {
  id: string;
  error?: boolean;
  quotationDraft?: AiQuotationDraft;
  quotationStatus?: "ready" | "creating" | "created";
  quotationNumber?: string;
  quotationAction?: AiQuotationAction;
  quotationActionStatus?: "saving" | "done" | "stale";
  convertedOrderNumber?: string;
  inventoryAction?: AiInventoryAction;
  inventoryActionStatus?: "saving" | "done" | "stale";
  orderDraft?: AiOrderDraft;
  orderStatus?: "ready" | "creating" | "created";
  orderNumber?: string;
  orderConfirmation?: AiOrderConfirmation;
  orderSearch?: AiChatResult["orderSearch"];
  orderConfirmationStatus?: "confirming" | "confirmed" | "stale";
  productionDraft?: AiProductionDraft;
  productionPdf?: AiChatResult["productionPdf"];
  productionStatus?: "ready" | "creating" | "created";
  productionNumber?: string;
  saleDraft?: AiSaleDraft;
  saleStatus?: "ready" | "creating" | "created";
  saleNumber?: string;
  invoiceDraft?: AiInvoiceDraft;
  invoiceStatus?: "ready" | "issuing" | "issued";
  invoiceNumber?: string;
  guideDraft?: AiGuideDraft;
  guideStatus?: "ready" | "issuing" | "issued";
  guideNumber?: string;
};

const suggestedQuestions = [
  "Muéstrame los últimos pedidos.",
  "¿Cuánto vendimos este mes?",
  "¿Cuáles fueron las ventas de hoy?",
  "¿Qué ventas tienen saldo pendiente?",
  "¿Qué facturas están pendientes de pago?",
  "¿Qué guías transportista están pendientes?",
  "¿Qué documentos electrónicos fueron rechazados?",
  "¿Cuáles son las facturas emitidas más recientes?",
  "¿Qué boletas se emitieron esta semana?",
  "¿Cómo se registra una venta en LKINNOVA?",
  "¿Cómo se emite una guía transportista?",
  "¿Qué documentos se han guardado en el servidor?",
  "¿Cómo guardo el XML de una factura en el servidor?",
  "¿Cómo consulto el estado de un comprobante SUNAT?",
  "¿Cuál es el flujo para emitir una factura?",
  "Genera una cotización para Clientes varios de la matriz I0034: D39 20 pares y D40 30 pares.",
  "Prepara un pedido para Jaguar de la matriz 924: J34 y J35 30 pares, J36 y J37 35 pares, para producir.",
  "Prepara una orden de producción para el pedido PED-2026-000123 de la matriz 924.",
  "Prepara una venta a crédito para el pedido despachado PED-2026-000123.",
  "Prepara la factura para la venta VTA-2026-000123.",
  "Prepara una guía remitente para la venta VTA-2026-000123.",
  "Prepara una guía transportista para la venta VTA-2026-000123.",
] as const;

function pickSuggestedQuestions() {
  const shuffled = [...suggestedQuestions];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const target = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[target]] = [shuffled[target], shuffled[index]];
  }
  return shuffled.slice(0, 2 + Math.floor(Math.random() * 2));
}

async function requestAnswer(selection: AiModelOption, messages: AiChatMessage[]) {
  const response = await fetch("/api/v1/ai-chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ provider: selection.provider, model: selection.model, messages }),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(payload?.error?.message ?? "El servicio de IA no devolvió una respuesta válida.");
  if (!payload?.data?.answer) throw new Error("El servicio de IA respondió sin contenido.");
  return payload.data as AiChatResult;
}

async function createQuotation(draft: AiQuotationDraft) {
  const response = await fetch("/api/v1/quotations", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      customerId: draft.customer.id,
      currencyId: draft.currency.id,
      issueDate: draft.issueDate,
      validUntil: draft.validUntil,
      exchangeRate: draft.exchangeRate,
      discountRate: draft.discountRate,
      lines: draft.lines.map((line) => ({
        productVariantId: line.productVariantId,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
      })),
    }),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(payload?.error?.message ?? "No se pudo crear la cotización.");
  return payload.data as { id: string; number: string };
}

async function createOrder(draft: AiOrderDraft) {
  const response = await fetch("/api/v1/orders", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      customerId: draft.customer.id,
      requestedAt: draft.requestedAt,
      promisedAt: draft.promisedAt,
      fulfillment: draft.fulfillment,
      lines: draft.lines.map((line) => ({
        productVariantId: line.productVariantId,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
      })),
    }),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(payload?.error?.message ?? "No se pudo crear el pedido.");
  return payload.data as { id: string; number: string };
}

async function createProduction(draft: AiProductionDraft) {
  const response = await fetch("/api/v1/production", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      warehouseId: draft.warehouse.id,
      salesOrderIds: [draft.salesOrder.id],
      customerBrandId: draft.customerBrand?.id ?? null,
      priority: draft.priority,
      plannedAt: draft.plannedAt,
      sizeProgram: draft.lines.map((line) => ({
        productVariantId: line.productVariantId,
        sku: line.sku,
        size: line.size,
        color: line.color,
        requestedPairs: line.requestedPairs,
      })),
      components: draft.components.map((component) => ({
        itemId: component.itemId,
        componentType: component.componentType,
        quantity: component.quantity,
      })),
      productionTurns: [],
      dailyProduction: [],
    }),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(payload?.error?.message ?? "No se pudo crear la orden de producción.");
  return payload.data as { id: string; number: string };
}

async function createSale(draft: AiSaleDraft) {
  const response = await fetch("/api/v1/sales", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      salesOrderIds: draft.salesOrders.map((order) => order.id),
      currencyId: draft.currency.id,
      documentType: draft.documentType,
      issueDate: draft.issueDate,
      dueDate: draft.dueDate,
      exchangeRate: draft.currency.exchangeRate,
      discountRate: draft.discountRate,
      paymentMethod: draft.paymentMethod,
      lines: draft.lines.map((line) => ({ productVariantId: line.productVariantId, unitPrice: line.unitPrice })),
    }),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(payload?.error?.message ?? "No se pudo crear la venta.");
  return payload.data as { id: string; number: string };
}

async function issueInvoice(draft: AiInvoiceDraft) {
  const response = await fetch(`/api/v1/ai-invoices/${draft.sale.id}/issue`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ series: draft.series.code }),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(payload?.error?.message ?? "No se pudo emitir la factura.");
  return payload.data as { id: string; number?: string; status: string };
}

async function issueGuide(draft: AiGuideDraft) {
  const response = await fetch("/api/v1/ai-guides/issue", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ saleId: draft.sale.id, kind: draft.kind, operationKey: draft.operationKey, payload: draft.payload }),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(payload?.error?.message ?? "No se pudo emitir la guía.");
  return payload.data as { id: string; number?: string; status: string };
}

function useAiConversation(availableModels: AiModelOption[]) {
  const queryClient = useQueryClient();
  const [modelKey, setModelKey] = useState(availableModels[0]?.key ?? "");
  const [messages, setMessages] = useState<DisplayMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const effectiveModelKey = availableModels.some((model) => model.key === modelKey) ? modelKey : availableModels[0]?.key ?? "";
  const selection = availableModels.find((model) => model.key === effectiveModelKey) ?? availableModels[0];
  const configured = Boolean(selection);
  const providerLabel = selection?.label ?? "Asistente IA";
  const apiMessages = useMemo(() => messages.map(({ role, content }) => ({ role, content })), [messages]);

  const reset = () => {
    setMessages([]);
    setDraft("");
  };

  const changeModel = (value: string) => {
    setModelKey(value);
    reset();
  };

  const send = async (suggestedContent?: string) => {
    const content = (suggestedContent ?? draft).trim();
    if (!content || loading || !configured) return;
    const userMessage: DisplayMessage = { id: crypto.randomUUID(), role: "user", content };
    const nextMessages = [...apiMessages, { role: "user" as const, content }].slice(-12);
    setMessages((current) => [...current, userMessage]);
    setDraft("");
    setLoading(true);
    try {
      if (!selection) return;
      const result = await requestAnswer(selection, nextMessages);
      setMessages((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content: result.answer,
          quotationDraft: result.quotationDraft,
          quotationAction: result.quotationAction,
          inventoryAction: result.inventoryAction,
          quotationStatus: result.quotationDraft ? "ready" : undefined,
          orderDraft: result.orderDraft,
          orderConfirmation: result.orderConfirmation,
          orderStatus: result.orderDraft ? "ready" : undefined,
          productionDraft: result.productionDraft,
          productionPdf: result.productionPdf,
          orderSearch: result.orderSearch,
          productionStatus: result.productionDraft ? "ready" : undefined,
          saleDraft: result.saleDraft,
          saleStatus: result.saleDraft ? "ready" : undefined,
          invoiceDraft: result.invoiceDraft,
          invoiceStatus: result.invoiceDraft ? "ready" : undefined,
          guideDraft: result.guideDraft,
          guideStatus: result.guideDraft ? "ready" : undefined,
        },
      ]);
    } catch (error) {
      const message = error instanceof Error ? error.message : "No se pudo consultar al asistente.";
      setMessages((current) => [
        ...current,
        { id: crypto.randomUUID(), role: "assistant", content: `No pude responder: ${message}`, error: true },
      ]);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  const confirmQuotation = (messageId: string, quotationDraft: AiQuotationDraft) => {
    Modal.confirm({
      title: "¿Crear esta cotización?",
      content: `Se registrará como borrador para ${quotationDraft.customer.name} por ${quotationDraft.currency.symbol} ${quotationDraft.totals.total}.`,
      okText: "Crear cotización",
      cancelText: "Seguir revisando",
      onOk: async () => {
        setMessages((current) => current.map((message) => message.id === messageId ? { ...message, quotationStatus: "creating" } : message));
        try {
          const quotation = await createQuotation(quotationDraft);
          setMessages((current) => current.map((message) => message.id === messageId
            ? { ...message, quotationStatus: "created", quotationNumber: quotation.number }
            : message));
          await queryClient.invalidateQueries({ queryKey: ["quotations"] });
          toast.success(`Cotización ${quotation.number} creada como borrador.`);
        } catch (error) {
          setMessages((current) => current.map((message) => message.id === messageId ? { ...message, quotationStatus: "ready" } : message));
          const errorMessage = error instanceof Error ? error.message : "No se pudo crear la cotización.";
          toast.error(errorMessage);
          throw error;
        }
      },
    });
  };

  const applyInventoryAction = async (preview: AiInventoryAction) => {
    const update = (status: DisplayMessage["inventoryActionStatus"]) => setMessages((current) => current.map((message) =>
      message.inventoryAction?.revision === preview.revision ? { ...message, inventoryActionStatus: status } : message,
    ));
    update("saving");
    try {
      const response = await fetch("/api/v1/ai-chat/inventory-action", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: preview.id, reference: preview.number, action: preview.action, revision: preview.revision, completion: preview.completion }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || payload?.data?.action !== preview.action) {
        update("stale");
        toast.error(payload?.error?.message ?? "Consulta el estado antes de volver a intentar la acción.");
        return;
      }
      update("done");
      toast.success(`${preview.number}: ${inventoryActionLabels[preview.action].done.toLowerCase()}.`);
      void Promise.all(["orders", "production", "production-pending-orders", "pick-pack", "pick-pack-options", "inventory", "kardex", "calendar", "sale-options"].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key] })));
    } catch {
      update("stale");
      toast.error("No se pudo verificar el resultado. Consulta el estado antes de reintentar.");
    }
  };

  const applyQuotationAction = async (preview: AiQuotationAction) => {
    const update = (status: DisplayMessage["quotationActionStatus"], convertedOrderNumber?: string) => setMessages((current) => current.map((message) =>
      message.quotationAction?.id === preview.id && message.quotationAction.action === preview.action && message.quotationAction.updatedAt === preview.updatedAt
        ? { ...message, quotationActionStatus: status, convertedOrderNumber } : message,
    ));
    update("saving");
    try {
      const response = await fetch(`/api/v1/quotations/${encodeURIComponent(preview.id)}/${preview.action}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ expectedUpdatedAt: preview.updatedAt }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        const code = payload?.error?.code;
        update(["QUOTATION_CHANGED", "QUOTATION_INVALID_STATE", "QUOTATION_EXPIRED", "QUOTATION_NOT_FOUND", "QUOTATION_INVALID_REFERENCE"].includes(code) ? "stale" : undefined);
        toast.error(payload?.error?.message ?? "No se pudo aplicar la acción.");
        return;
      }
      const number = payload?.data?.salesOrderNumber;
      update("done", number);
      toast.success(preview.action === "approve" ? `Cotización ${preview.number} aprobada.`
        : number ? `Pedido ${number} creado como borrador.` : "Pedido creado como borrador.");
      const keys = preview.action === "convert" ? ["quotations", "orders"] : ["quotations"];
      void Promise.all(keys.map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
    } catch {
      update("stale");
      toast.error("No se pudo verificar el resultado. Consulta el estado de la cotización antes de reintentar.");
    }
  };

  const confirmOrder = (messageId: string, orderDraft: AiOrderDraft) => {
    Modal.confirm({
      title: "¿Crear este pedido?",
      content: `Se registrará como borrador para ${orderDraft.customer.name} por ${orderDraft.currency.symbol} ${orderDraft.total}. No se confirmará ni reservará stock.`,
      okText: "Crear pedido",
      cancelText: "Seguir revisando",
      onOk: async () => {
        setMessages((current) => current.map((message) => message.id === messageId ? { ...message, orderStatus: "creating" } : message));
        try {
          const order = await createOrder(orderDraft);
          setMessages((current) => current.map((message) => message.id === messageId
            ? { ...message, orderStatus: "created", orderNumber: order.number }
            : message));
          await queryClient.invalidateQueries({ queryKey: ["orders"] });
          toast.success(`Pedido ${order.number} creado como borrador.`);
        } catch (error) {
          setMessages((current) => current.map((message) => message.id === messageId ? { ...message, orderStatus: "ready" } : message));
          const errorMessage = error instanceof Error ? error.message : "No se pudo crear el pedido.";
          toast.error(errorMessage);
          throw error;
        }
      },
    });
  };

  const confirmExistingOrder = async (preview: AiOrderConfirmation) => {
    const update = (status: DisplayMessage["orderConfirmationStatus"]) => setMessages((current) => current.map((message) =>
      message.orderConfirmation?.id === preview.id && message.orderConfirmation.updatedAt === preview.updatedAt
        ? { ...message, orderConfirmationStatus: status } : message,
    ));
    update("confirming");
    try {
      const response = await fetch(`/api/v1/orders/${encodeURIComponent(preview.id)}/confirm`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ expectedUpdatedAt: preview.updatedAt }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        const code = payload?.error?.code;
        update(["ORDER_CHANGED", "ORDER_INVALID_STATE", "ORDER_NOT_FOUND"].includes(code) ? "stale" : undefined);
        toast.error(payload?.error?.message ?? "No se pudo confirmar el pedido.");
        return;
      }
      update("confirmed");
      toast.success(`Pedido ${preview.number} confirmado.`);
      void Promise.all(["orders", "production-pending-orders", "pick-pack-options", "inventory", "kardex", "calendar"].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key] })));
    } catch {
      update(undefined);
      toast.error("No se pudo verificar la confirmación. Consulta el estado del pedido antes de reintentar.");
    }
  };

  const confirmProduction = (messageId: string, productionDraft: AiProductionDraft) => {
    Modal.confirm({
      title: "¿Crear esta orden de producción?",
      content: `Se registrará en borrador para el pedido ${productionDraft.salesOrder.number}, por ${productionDraft.totalPairs} pares. No reservará materiales ni iniciará producción.`,
      okText: "Crear orden",
      cancelText: "Seguir revisando",
      onOk: async () => {
        setMessages((current) => current.map((message) => message.id === messageId ? { ...message, productionStatus: "creating" } : message));
        try {
          const production = await createProduction(productionDraft);
          setMessages((current) => current.map((message) => message.id === messageId
            ? { ...message, productionStatus: "created", productionNumber: production.number }
            : message));
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: ["production"] }),
            queryClient.invalidateQueries({ queryKey: ["production-pending-orders"] }),
          ]);
          toast.success(`Orden ${production.number} creada como borrador.`);
        } catch (error) {
          setMessages((current) => current.map((message) => message.id === messageId ? { ...message, productionStatus: "ready" } : message));
          const errorMessage = error instanceof Error ? error.message : "No se pudo crear la orden de producción.";
          toast.error(errorMessage);
          throw error;
        }
      },
    });
  };

  const confirmSale = (messageId: string, saleDraft: AiSaleDraft) => {
    Modal.confirm({
      title: "¿Crear esta venta?",
      content: `Se registrará como borrador para ${saleDraft.customer.name} por ${saleDraft.currency.symbol} ${saleDraft.totals.total}. No se emitirá ni se enviará a SUNAT.`,
      okText: "Crear venta",
      cancelText: "Seguir revisando",
      onOk: async () => {
        setMessages((current) => current.map((message) => message.id === messageId ? { ...message, saleStatus: "creating" } : message));
        try {
          const sale = await createSale(saleDraft);
          setMessages((current) => current.map((message) => message.id === messageId
            ? { ...message, saleStatus: "created", saleNumber: sale.number }
            : message));
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: ["sales"] }),
            queryClient.invalidateQueries({ queryKey: ["sale-options"] }),
          ]);
          toast.success(`Venta ${sale.number} creada como borrador.`);
        } catch (error) {
          setMessages((current) => current.map((message) => message.id === messageId ? { ...message, saleStatus: "ready" } : message));
          const errorMessage = error instanceof Error ? error.message : "No se pudo crear la venta.";
          toast.error(errorMessage);
          throw error;
        }
      },
    });
  };

  const confirmInvoice = (messageId: string, invoiceDraft: AiInvoiceDraft) => {
    Modal.confirm({
      title: "¿Emitir esta factura a SUNAT?",
      content: `La venta ${invoiceDraft.sale.number} se configurará como factura de la serie ${invoiceDraft.series.code} y se enviará a SUNAT por ${invoiceDraft.currency.symbol} ${invoiceDraft.totals.total}. Después de emitirse ya no podrá editarse como borrador.`,
      okText: "Emitir factura a SUNAT",
      okButtonProps: { danger: true },
      cancelText: "Seguir revisando",
      onOk: async () => {
        setMessages((current) => current.map((message) => message.id === messageId ? { ...message, invoiceStatus: "issuing" } : message));
        try {
          const invoice = await issueInvoice(invoiceDraft);
          setMessages((current) => current.map((message) => message.id === messageId
            ? { ...message, invoiceStatus: "issued", invoiceNumber: invoice.number ?? `${invoiceDraft.series.code} · emitida` }
            : message));
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: ["sales"] }),
            queryClient.invalidateQueries({ queryKey: ["sale-options"] }),
            queryClient.invalidateQueries({ queryKey: ["electronic-billing"] }),
          ]);
          toast.success(`Factura ${invoice.number ?? invoiceDraft.series.code} enviada a SUNAT.`);
        } catch (error) {
          setMessages((current) => current.map((message) => message.id === messageId ? { ...message, invoiceStatus: "ready" } : message));
          const errorMessage = error instanceof Error ? error.message : "No se pudo emitir la factura.";
          toast.error(errorMessage);
          throw error;
        }
      },
    });
  };

  const confirmGuide = (messageId: string, guideDraft: AiGuideDraft) => {
    const guideLabel = guideDraft.kind === "SENDER_GUIDE" ? "remitente" : "transportista";
    Modal.confirm({
      title: `¿Emitir esta guía ${guideLabel}?`,
      content: `La guía ${guideLabel} de la serie ${guideDraft.series.code}, asociada a la venta ${guideDraft.sale.number}, se enviará a la plataforma SUNAT. Verifica transporte, peso y direcciones antes de continuar.`,
      okText: `Emitir guía ${guideLabel}`,
      okButtonProps: { danger: true },
      cancelText: "Seguir revisando",
      onOk: async () => {
        setMessages((current) => current.map((message) => message.id === messageId ? { ...message, guideStatus: "issuing" } : message));
        try {
          const guide = await issueGuide(guideDraft);
          setMessages((current) => current.map((message) => message.id === messageId
            ? { ...message, guideStatus: "issued", guideNumber: guide.number ?? `${guideDraft.series.code} · emitida` }
            : message));
          await queryClient.invalidateQueries({ queryKey: ["electronic-billing"] });
          toast.success(`Guía ${guideLabel} ${guide.number ?? guideDraft.series.code} enviada a la plataforma SUNAT.`);
        } catch (error) {
          setMessages((current) => current.map((message) => message.id === messageId ? { ...message, guideStatus: "ready" } : message));
          const errorMessage = error instanceof Error ? error.message : "No se pudo emitir la guía.";
          toast.error(errorMessage);
          throw error;
        }
      },
    });
  };

  return {
    changeModel,
    confirmQuotation,
    applyQuotationAction,
    applyInventoryAction,
    confirmOrder,
    confirmExistingOrder,
    confirmProduction,
    confirmSale,
    confirmInvoice,
    confirmGuide,
    configured,
    draft,
    loading,
    messages,
    providerLabel,
    modelKey: effectiveModelKey,
    reset,
    send,
    setDraft,
  };
}

type Conversation = ReturnType<typeof useAiConversation>;

function ModelSelect({
  availableModels,
  conversation,
  compact = false,
}: {
  availableModels: AiModelOption[];
  conversation: Conversation;
  compact?: boolean;
}) {
  const general = availableModels.filter((model) => model.group === "general");
  const nvidia = availableModels.filter((model) => model.group === "nvidia");
  const options = [
    ...(general.length ? [{ label: "Proveedores configurados", options: general.map((model) => ({ value: model.key, label: <span className="ai-model-select-option"><span>{model.label}</span><AiModelRating rating={model.rating} compact /></span> })) }] : []),
    ...(nvidia.length ? [{ label: "NVIDIA Build · Experimental", options: nvidia.map((model) => ({ value: model.key, label: <span className="ai-model-select-option"><span>{model.label}</span><AiModelRating rating={model.rating} compact /></span> })) }] : []),
  ];

  return <Select<string>
    aria-label="Modelo de inteligencia artificial"
    value={conversation.modelKey || undefined}
    onChange={conversation.changeModel}
    size={compact ? "small" : "middle"}
    popupMatchSelectWidth={compact ? 330 : 360}
    className={compact ? "ai-chat-provider-select" : undefined}
    style={compact ? undefined : { minWidth: 210 }}
    placeholder="Sin modelos configurados"
    options={options}
  />;
}

function ConversationMessages({
  conversation,
  suggestions,
  compact = false,
}: {
  conversation: Conversation;
  suggestions: readonly string[];
  compact?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (container) container.scrollTop = container.scrollHeight;
  }, [conversation.loading, conversation.messages]);

  return <div
    className={`ai-chat-messages${compact ? " ai-chat-messages-compact" : ""}`}
    aria-live="polite"
    ref={containerRef}
  >
    {!conversation.messages.length ? <Empty
      image={Empty.PRESENTED_IMAGE_SIMPLE}
      description={<Space direction="vertical" size={4}>
        <Typography.Text strong>¿Qué deseas consultar?</Typography.Text>
        <Typography.Text type="secondary">Puedes comenzar con una de estas preguntas:</Typography.Text>
        <div className="ai-chat-suggestions">
          {suggestions.map((question) => <button
            type="button"
            key={question}
            disabled={!conversation.configured || conversation.loading}
            onClick={() => void conversation.send(question)}
          >
            {question}
          </button>)}
        </div>
      </Space>}
    /> : null}
    {conversation.messages.map((message) => <div
      className={`ai-chat-message ai-chat-message-${message.role}${message.error ? " ai-chat-message-error" : ""}`}
      key={message.id}
    >
      <Avatar size={compact ? "small" : "default"} icon={message.role === "user" ? <UserOutlined /> : <RobotOutlined />} />
      <div className="ai-chat-bubble">
        <Typography.Text className="ai-chat-message-author" strong>{message.role === "user" ? "Tú" : conversation.providerLabel}</Typography.Text>
        <Typography.Paragraph>{message.content}</Typography.Paragraph>
        {message.orderSearch ? <Button
          href={`/dashboard/orders${orderListQuery(message.orderSearch)}`}
          target="_blank"
          rel="noopener noreferrer"
          icon={<ExportOutlined />}
          aria-label="Ver en Pedidos (abre otra pestaña)"
        >Ver en Pedidos</Button> : null}
        {message.productionPdf ? <Button
          href={`/api/v1/production/${encodeURIComponent(message.productionPdf.id)}/export?format=pdf`}
          icon={<DownloadOutlined />}
          aria-label={`Descargar hoja de producción (PDF) de ${message.productionPdf.number}`}
        >Descargar hoja de producción (PDF)</Button> : null}
        {message.quotationDraft ? <QuotationDraftCard
          draft={message.quotationDraft}
          status={message.quotationStatus ?? "ready"}
          quotationNumber={message.quotationNumber}
          onConfirm={() => conversation.confirmQuotation(message.id, message.quotationDraft!)}
        /> : null}
        {message.quotationAction ? <QuotationActionCard
          preview={message.quotationAction}
          status={message.quotationActionStatus}
          orderNumber={message.convertedOrderNumber}
          onConfirm={() => void conversation.applyQuotationAction(message.quotationAction!)}
        /> : null}
        {message.inventoryAction ? <InventoryActionCard
          preview={message.inventoryAction}
          status={message.inventoryActionStatus}
          onConfirm={() => void conversation.applyInventoryAction(message.inventoryAction!)}
        /> : null}
        {message.orderDraft ? <OrderDraftCard
          draft={message.orderDraft}
          status={message.orderStatus ?? "ready"}
          orderNumber={message.orderNumber}
          onConfirm={() => conversation.confirmOrder(message.id, message.orderDraft!)}
        /> : null}
        {message.orderConfirmation ? <OrderConfirmationCard
          preview={message.orderConfirmation}
          status={message.orderConfirmationStatus}
          onConfirm={() => void conversation.confirmExistingOrder(message.orderConfirmation!)}
        /> : null}
        {message.productionDraft ? <ProductionDraftCard
          draft={message.productionDraft}
          status={message.productionStatus ?? "ready"}
          productionNumber={message.productionNumber}
          onConfirm={() => conversation.confirmProduction(message.id, message.productionDraft!)}
        /> : null}
        {message.saleDraft ? <SaleDraftCard
          draft={message.saleDraft}
          status={message.saleStatus ?? "ready"}
          saleNumber={message.saleNumber}
          onConfirm={() => conversation.confirmSale(message.id, message.saleDraft!)}
        /> : null}
        {message.invoiceDraft ? <InvoiceDraftCard
          draft={message.invoiceDraft}
          status={message.invoiceStatus ?? "ready"}
          invoiceNumber={message.invoiceNumber}
          onConfirm={() => conversation.confirmInvoice(message.id, message.invoiceDraft!)}
        /> : null}
        {message.guideDraft ? <GuideDraftCard
          draft={message.guideDraft}
          status={message.guideStatus ?? "ready"}
          guideNumber={message.guideNumber}
          onConfirm={() => conversation.confirmGuide(message.id, message.guideDraft!)}
        /> : null}
      </div>
    </div>)}
    {conversation.loading ? <div className="ai-chat-message ai-chat-message-assistant">
      <Avatar size={compact ? "small" : "default"} icon={<RobotOutlined />} />
      <div className="ai-chat-bubble">
        <Spin size="small" /> <Typography.Text type="secondary">Consultando información autorizada…</Typography.Text>
      </div>
    </div> : null}
  </div>;
}

function QuotationDraftCard({
  draft,
  status,
  quotationNumber,
  onConfirm,
}: {
  draft: AiQuotationDraft;
  status: "ready" | "creating" | "created";
  quotationNumber?: string;
  onConfirm: () => void;
}) {
  return <div className="ai-chat-quotation-draft">
    <div className="ai-chat-quotation-heading">
      <strong>Vista previa de cotización</strong>
      <Tag color={status === "created" ? "green" : "blue"}>{status === "created" ? quotationNumber ?? "Creada" : "Sin crear"}</Tag>
    </div>
    <dl>
      <div><dt>Cliente</dt><dd>{draft.customer.code} · {draft.customer.name}</dd></div>
      <div><dt>Matriz</dt><dd>{draft.product.matrixCode} · {draft.product.name}</dd></div>
      <div><dt>Vigencia</dt><dd>{draft.issueDate} al {draft.validUntil}</dd></div>
    </dl>
    <div className="ai-chat-quotation-lines">
      {draft.lines.map((line) => <div key={line.productVariantId}>
        <span>{line.sku} · Talla {line.size}</span>
        <strong>{line.quantity} × {draft.currency.symbol} {line.unitPrice}</strong>
      </div>)}
    </div>
    <div className="ai-chat-quotation-total">
      <span>Total con IGV</span>
      <strong>{draft.currency.symbol} {draft.totals.total}</strong>
    </div>
    {status === "created"
      ? <Typography.Text type="success">La cotización fue registrada como borrador.</Typography.Text>
      : <Button type="primary" size="small" icon={<CheckOutlined />} loading={status === "creating"} onClick={onConfirm}>Confirmar y crear cotización</Button>}
  </div>;
}

const inventoryActionLabels = {
  release: { button: "Liberar orden", done: "Liberada", consequence: "Se reservarán los materiales indicados." },
  start: { button: "Iniciar orden", done: "En curso", consequence: "Se registrará el consumo de los materiales indicados." },
  complete: { button: "Finalizar orden", done: "Finalizada", consequence: "Se registrarán la producción obtenida y la merma indicada." },
  dispatch: { button: "Despachar pedido", done: "Despachado", consequence: "Se descontarán del almacén las cantidades empacadas." },
} as const;

function InventoryActionCard({ preview, status, onConfirm }: {
  preview: AiInventoryAction;
  status?: DisplayMessage["inventoryActionStatus"];
  onConfirm: () => void;
}) {
  const labels = inventoryActionLabels[preview.action];
  return <div className="ai-chat-quotation-draft">
    <div className="ai-chat-quotation-heading">
      <strong>{preview.number}</strong>
      <Tag color={status === "done" ? "green" : status === "stale" ? "gold" : "default"}>
        {status === "done" ? labels.done : status === "stale" ? "Vuelve a consultar" : "Por confirmar"}
      </Tag>
    </div>
    <dl><div><dt>Almacén</dt><dd>{preview.warehouse}</dd></div></dl>
    <div className="ai-chat-quotation-lines">
      {preview.lines.map((line) => <div key={line.label}><span>{line.label}</span><strong>{line.detail}</strong></div>)}
    </div>
    {status === "stale" ? <Typography.Text>Consulta el estado y solicita otra vista previa si corresponde.</Typography.Text> : null}
    {status !== "done" && status !== "stale" ? <>
      <Typography.Text type="secondary">{labels.consequence}</Typography.Text>
      <Button type="primary" size="small" icon={<CheckOutlined />} loading={status === "saving"} onClick={onConfirm}>{labels.button}</Button>
    </> : null}
  </div>;
}

function QuotationActionCard({ preview, status, orderNumber, onConfirm }: {
  preview: AiQuotationAction;
  status?: DisplayMessage["quotationActionStatus"];
  orderNumber?: string;
  onConfirm: () => void;
}) {
  const convert = preview.action === "convert";
  const labels = { DRAFT: "Borrador", SENT: "Enviada", APPROVED: "Aprobada" };
  return <div className="ai-chat-quotation-draft">
    <div className="ai-chat-quotation-heading">
      <strong>{preview.number}</strong>
      <Tag color={status === "done" ? "green" : status === "stale" ? "gold" : "default"}>
        {status === "done" ? convert ? "Convertida" : "Aprobada"
          : status === "stale" ? "Vista previa desactualizada" : labels[preview.status]}
      </Tag>
    </div>
    <dl>
      <div><dt>Cliente</dt><dd>{preview.customer.name}</dd></div>
      <div><dt>Vigencia</dt><dd>{preview.validUntil}</dd></div>
    </dl>
    <div className="ai-chat-quotation-lines">
      {preview.lines.map((line) => <div key={line.sku}>
        <span>{line.sku}</span>
        <strong>{line.quantity} × {preview.currencyCode} {line.unitPrice}</strong>
      </div>)}
    </div>
    <div className="ai-chat-quotation-total">
      <span>{convert ? "Total neto del pedido" : "Total con IGV"}</span>
      <strong>{preview.currencyCode} {preview.total}</strong>
    </div>
    {status === "done" && convert && orderNumber ? <Typography.Text type="success">Pedido {orderNumber} creado en borrador.</Typography.Text> : null}
    {status === "stale" ? <Typography.Text>Solicita una nueva vista previa para continuar.</Typography.Text> : null}
    {status !== "done" && status !== "stale" ? <>
      <Typography.Text type="secondary">{convert
        ? "Se creará un pedido en borrador. La reserva de stock ocurre al confirmar el pedido."
        : "La cotización quedará aprobada y disponible para convertirla en pedido."}</Typography.Text>
      <Button type="primary" size="small" icon={<CheckOutlined />} loading={status === "saving"} onClick={onConfirm}>
        {convert ? "Convertir en pedido" : "Aprobar cotización"}
      </Button>
    </> : null}
  </div>;
}

function OrderDraftCard({
  draft,
  status,
  orderNumber,
  onConfirm,
}: {
  draft: AiOrderDraft;
  status: "ready" | "creating" | "created";
  orderNumber?: string;
  onConfirm: () => void;
}) {
  return <div className="ai-chat-quotation-draft ai-chat-order-draft">
    <div className="ai-chat-quotation-heading">
      <strong>Vista previa de pedido</strong>
      <Tag color={status === "created" ? "green" : "geekblue"}>{status === "created" ? orderNumber ?? "Creado" : "Borrador sin crear"}</Tag>
    </div>
    <dl>
      <div><dt>Cliente</dt><dd>{draft.customer.code} · {draft.customer.name}</dd></div>
      <div><dt>Matriz</dt><dd>{draft.product.matrixCode} · {draft.product.name}</dd></div>
      <div><dt>Atención</dt><dd>{draft.fulfillment === "TO_PRODUCE" ? "Para producir" : "Desde stock"}</dd></div>
      <div><dt>Fecha</dt><dd>{draft.requestedAt}{draft.promisedAt ? ` · Entrega ${draft.promisedAt}` : ""}</dd></div>
    </dl>
    <div className="ai-chat-quotation-lines">
      {draft.lines.map((line) => <div key={line.productVariantId}>
        <span>{line.sku} · Talla {line.size}</span>
        <strong>{line.quantity} × {draft.currency.symbol} {line.unitPrice}</strong>
      </div>)}
    </div>
    <div className="ai-chat-quotation-total">
      <span>Total neto</span>
      <strong>{draft.currency.symbol} {draft.total}</strong>
    </div>
    {status === "created"
      ? <Typography.Text type="success">El pedido fue registrado como borrador; aún no reserva stock ni inicia producción.</Typography.Text>
      : <Button type="primary" size="small" icon={<CheckOutlined />} loading={status === "creating"} onClick={onConfirm}>Confirmar y crear pedido</Button>}
  </div>;
}

function OrderConfirmationCard({ preview, status, onConfirm }: {
  preview: AiOrderConfirmation;
  status?: DisplayMessage["orderConfirmationStatus"];
  onConfirm: () => void;
}) {
  const fromStock = preview.fulfillment === "FROM_STOCK";
  return <div className="ai-chat-quotation-draft ai-chat-order-draft">
    <div className="ai-chat-quotation-heading">
      <strong>{preview.number}</strong>
      <Tag color={status === "confirmed" ? "green" : status === "stale" ? "gold" : "default"}>
        {status === "confirmed" ? "Confirmado" : status === "stale" ? "Vista previa desactualizada" : "Borrador"}
      </Tag>
    </div>
    <dl>
      <div><dt>Cliente</dt><dd>{preview.customer.name}</dd></div>
      <div><dt>Atención</dt><dd>{fromStock ? "Desde stock" : "Para producir"}</dd></div>
      <div><dt>Cantidad</dt><dd>{preview.totalPairs} {preview.totalPairs === "1" ? "par" : "pares"}</dd></div>
    </dl>
    {status === "stale" ? <Typography.Text>Solicita una nueva vista previa para ver el estado actual.</Typography.Text> : null}
    {status !== "confirmed" && status !== "stale" ? <>
      <Alert type={fromStock ? "warning" : "info"} showIcon message={fromStock
        ? "Al confirmar, se validará y reservará el stock disponible."
        : "Al confirmar, el pedido quedará disponible para programar producción."} />
      <Button type="primary" size="small" icon={<CheckOutlined />} loading={status === "confirming"} onClick={onConfirm}>Confirmar pedido</Button>
    </> : null}
  </div>;
}

function ProductionDraftCard({
  draft,
  status,
  productionNumber,
  onConfirm,
}: {
  draft: AiProductionDraft;
  status: "ready" | "creating" | "created";
  productionNumber?: string;
  onConfirm: () => void;
}) {
  const priority = draft.priority === 1 ? "Alta" : draft.priority === 3 ? "Baja" : "Normal";
  return <div className="ai-chat-quotation-draft ai-chat-production-draft">
    <div className="ai-chat-quotation-heading">
      <strong>Vista previa de producción</strong>
      <Tag color={status === "created" ? "green" : "orange"}>{status === "created" ? productionNumber ?? "Creada" : "Borrador sin crear"}</Tag>
    </div>
    <dl>
      <div><dt>Pedido</dt><dd>{draft.salesOrder.number} · {draft.salesOrder.customer.name}</dd></div>
      <div><dt>Matriz</dt><dd>{draft.product.matrixCode} · {draft.product.name}</dd></div>
      <div><dt>Almacén</dt><dd>{draft.warehouse.code} · {draft.warehouse.name}</dd></div>
      <div><dt>Planificación</dt><dd>{draft.plannedAt} · Prioridad {priority.toLowerCase()}</dd></div>
      <div><dt>Color</dt><dd>{draft.color}</dd></div>
      {draft.customerBrand ? <div><dt>Marca</dt><dd>{draft.customerBrand.name}</dd></div> : null}
    </dl>
    <div className="ai-chat-quotation-lines">
      {draft.lines.map((line) => <div key={line.productVariantId}>
        <span>{line.sku} · Talla {line.size}</span>
        <strong>{line.requestedPairs} pares</strong>
      </div>)}
    </div>
    {draft.components.length ? <Typography.Paragraph type="secondary" className="ai-chat-production-components">
      Adiciones: {draft.components.map((component) => `${component.name} (${component.quantity})`).join(", ")}
    </Typography.Paragraph> : null}
    <div className="ai-chat-quotation-total">
      <span>Total programado</span>
      <strong>{draft.totalPairs} pares</strong>
    </div>
    {status === "created"
      ? <Typography.Text type="success">La orden quedó en borrador; completa su formulación antes de liberarla.</Typography.Text>
      : <Button type="primary" size="small" icon={<CheckOutlined />} loading={status === "creating"} onClick={onConfirm}>Confirmar y crear orden</Button>}
  </div>;
}

function SaleDraftCard({
  draft,
  status,
  saleNumber,
  onConfirm,
}: {
  draft: AiSaleDraft;
  status: "ready" | "creating" | "created";
  saleNumber?: string;
  onConfirm: () => void;
}) {
  const documentLabels = { INVOICE: "Factura", RECEIPT: "Boleta", SALE_NOTE: "Nota de venta", OTHER: "Otro" } as const;
  const paymentLabels = { CASH: "Efectivo", TRANSFER: "Transferencia", CARD: "Tarjeta", CREDIT: "Crédito", OTHER: "Otro" } as const;
  return <div className="ai-chat-quotation-draft ai-chat-sale-draft">
    <div className="ai-chat-quotation-heading">
      <strong>Vista previa de venta</strong>
      <Tag color={status === "created" ? "green" : "cyan"}>{status === "created" ? saleNumber ?? "Creada" : "Borrador sin crear"}</Tag>
    </div>
    <dl>
      <div><dt>Cliente</dt><dd>{draft.customer.code} · {draft.customer.name}</dd></div>
      <div><dt>Pedidos</dt><dd>{draft.salesOrders.map((order) => order.number).join(", ")}</dd></div>
      <div><dt>Documento</dt><dd>{documentLabels[draft.documentType]}</dd></div>
      <div><dt>Forma de pago</dt><dd>{paymentLabels[draft.paymentMethod]}</dd></div>
      <div><dt>Emisión</dt><dd>{draft.issueDate}{draft.dueDate ? ` · Vence ${draft.dueDate}` : ""}</dd></div>
      <div><dt>Moneda</dt><dd>{draft.currency.code}{draft.currency.code !== "PEN" ? ` · TC ${draft.currency.exchangeRate}` : ""}</dd></div>
    </dl>
    <div className="ai-chat-quotation-lines">
      {draft.lines.map((line) => <div key={line.productVariantId}>
        <span>{line.sku} · Talla {line.size}</span>
        <strong>{line.quantity} × {draft.currency.symbol} {line.unitPrice}</strong>
      </div>)}
    </div>
    <div className="ai-chat-quotation-total">
      <span>Total con IGV</span>
      <strong>{draft.currency.symbol} {draft.totals.total}</strong>
    </div>
    {status === "created"
      ? <Typography.Text type="success">La venta quedó en borrador; aún no fue emitida ni enviada a SUNAT.</Typography.Text>
      : <Button type="primary" size="small" icon={<CheckOutlined />} loading={status === "creating"} onClick={onConfirm}>Confirmar y crear venta</Button>}
  </div>;
}

function InvoiceDraftCard({
  draft,
  status,
  invoiceNumber,
  onConfirm,
}: {
  draft: AiInvoiceDraft;
  status: "ready" | "issuing" | "issued";
  invoiceNumber?: string;
  onConfirm: () => void;
}) {
  return <div className="ai-chat-quotation-draft ai-chat-invoice-draft">
    <div className="ai-chat-quotation-heading">
      <strong>Vista previa de factura</strong>
      <Tag color={status === "issued" ? "green" : "volcano"}>{status === "issued" ? invoiceNumber ?? "Emitida" : "Sin emitir"}</Tag>
    </div>
    <Alert
      type="warning"
      showIcon
      message="La confirmación enviará esta factura a SUNAT."
      className="ai-chat-invoice-warning"
    />
    <dl>
      <div><dt>Venta</dt><dd>{draft.sale.number}</dd></div>
      <div><dt>Cliente</dt><dd>{draft.customer.name} · RUC {draft.customer.taxId}</dd></div>
      <div><dt>Serie</dt><dd>{draft.series.code} · siguiente {draft.series.nextNumber}</dd></div>
      <div><dt>Emisión</dt><dd>{draft.issueDate}{draft.dueDate ? ` · Vence ${draft.dueDate}` : ""}</dd></div>
      <div><dt>Pedidos</dt><dd>{draft.salesOrders.join(", ") || "—"}</dd></div>
      <div><dt>Moneda</dt><dd>{draft.currency.code}</dd></div>
    </dl>
    <div className="ai-chat-quotation-lines">
      {draft.lines.map((line) => <div key={line.sku}>
        <span>{line.sku} · Talla {line.size}</span>
        <strong>{line.quantity} × {draft.currency.symbol} {line.unitPrice}</strong>
      </div>)}
    </div>
    <div className="ai-chat-quotation-total">
      <span>Total con IGV</span>
      <strong>{draft.currency.symbol} {draft.totals.total}</strong>
    </div>
    {status === "issued"
      ? <Typography.Text type="success">La factura fue enviada; revisa su estado SUNAT en Facturación electrónica.</Typography.Text>
      : <Button danger type="primary" size="small" icon={<CheckOutlined />} loading={status === "issuing"} onClick={onConfirm}>Emitir factura a SUNAT</Button>}
  </div>;
}

function GuideDraftCard({
  draft,
  status,
  guideNumber,
  onConfirm,
}: {
  draft: AiGuideDraft;
  status: "ready" | "issuing" | "issued";
  guideNumber?: string;
  onConfirm: () => void;
}) {
  const guideLabel = draft.kind === "SENDER_GUIDE" ? "remitente" : "transportista";
  return <div className="ai-chat-quotation-draft ai-chat-guide-draft">
    <div className="ai-chat-quotation-heading">
      <strong>Vista previa de guía {guideLabel}</strong>
      <Tag color={status === "issued" ? "green" : draft.kind === "SENDER_GUIDE" ? "gold" : "purple"}>{status === "issued" ? guideNumber ?? "Emitida" : "Sin emitir"}</Tag>
    </div>
    <Alert type="warning" showIcon message={`La confirmación enviará una guía ${guideLabel} SUNAT tipo ${draft.kind === "SENDER_GUIDE" ? "09" : "31"}.`} className="ai-chat-invoice-warning" />
    <dl>
      <div><dt>Venta</dt><dd>{draft.sale.number}</dd></div>
      <div><dt>Destinatario</dt><dd>{draft.customer.code} · {draft.customer.name}</dd></div>
      <div><dt>Serie</dt><dd>{draft.series.code} · siguiente {draft.series.nextNumber}</dd></div>
      <div><dt>Traslado</dt><dd>{draft.transferDate} · {draft.transferReason.label}</dd></div>
      <div><dt>Modalidad</dt><dd>{draft.transportMode.label}</dd></div>
      <div><dt>Peso</dt><dd>{draft.weight.amount} kg{draft.packages ? ` · ${draft.packages} bultos` : ""}</dd></div>
      <div><dt>Partida</dt><dd>{draft.departure.ubigeo} · {draft.departure.address}</dd></div>
      <div><dt>Llegada</dt><dd>{draft.arrival.ubigeo} · {draft.arrival.address}</dd></div>
      {draft.relatedDocument ? <div><dt>Guía relacionada</dt><dd>{draft.relatedDocument}</dd></div> : null}
      <div><dt>Transporte</dt><dd>{draft.transportSummary}</dd></div>
    </dl>
    <div className="ai-chat-quotation-lines">
      {draft.items.map((item, index) => <div key={`${item.code}-${index}`}>
        <span>{item.code} · {item.description}</span>
        <strong>{item.quantity} {item.unit}</strong>
      </div>)}
    </div>
    {status === "issued"
      ? <Typography.Text type="success">La guía fue enviada; revisa su estado en Facturación electrónica.</Typography.Text>
      : <Button danger type="primary" size="small" icon={<CheckOutlined />} loading={status === "issuing"} onClick={onConfirm}>Emitir guía {guideLabel}</Button>}
  </div>;
}

function ChatComposer({ conversation, compact = false }: { conversation: Conversation; compact?: boolean }) {
  const [templatesOpen, setTemplatesOpen] = useState(false);
  return <><div className={`ai-chat-composer${compact ? " ai-chat-composer-compact" : ""}`}>
    <Tooltip title="Usar o administrar plantillas">
      <Button icon={<FileTextOutlined />} aria-label="Plantillas del chat" onClick={() => setTemplatesOpen(true)}>{compact ? null : "Plantillas"}</Button>
    </Tooltip>
    <Input.TextArea
      aria-label="Mensaje para el asistente"
      value={conversation.draft}
      onChange={(event) => conversation.setDraft(event.target.value)}
      onPressEnter={(event) => {
        if (!event.shiftKey) {
          event.preventDefault();
          void conversation.send();
        }
      }}
      placeholder="Consulta datos o prepara una cotización, pedido, producción, venta, factura o guía…"
      autoSize={{ minRows: compact ? 1 : 2, maxRows: compact ? 4 : 6 }}
      maxLength={4_000}
      disabled={!conversation.configured || conversation.loading}
    />
    <Button
      type="primary"
      icon={<SendOutlined />}
      aria-label="Enviar mensaje"
      onClick={() => void conversation.send()}
      loading={conversation.loading}
      disabled={!conversation.draft.trim() || !conversation.configured}
    >
      {compact ? null : "Enviar"}
    </Button>
  </div><AiPromptTemplateManager open={templatesOpen} onClose={() => setTemplatesOpen(false)} onUse={conversation.setDraft} /></>;
}

export function AiAssistantWorkspace({ availableModels }: { availableModels: AiModelOption[] }) {
  const conversation = useAiConversation(availableModels);
  const [suggestions, setSuggestions] = useState<readonly string[]>(() => suggestedQuestions.slice(0, 3));

  const resetConversation = () => {
    conversation.reset();
    setSuggestions(pickSuggestedQuestions());
  };

  return <div className="ai-assistant-page">
    <div className="page-heading">
      <ModuleHeadingIntro title="Asistente IA" eyebrow="Operaciones" description="Consulta información y prepara documentos comerciales o de producción para confirmarlos desde el chat." />
      <Space wrap className="module-actions">
        <ModelSelect availableModels={availableModels} conversation={conversation} />
        <Button icon={<DeleteOutlined />} disabled={!conversation.messages.length || conversation.loading} onClick={resetConversation}>
          Nueva conversación
        </Button>
      </Space>
    </div>

    {!conversation.configured ? <Alert type="warning" showIcon message="El asistente todavía no está configurado" description="Agrega una clave de OpenAI, Anthropic, DeepSeek o NVIDIA en las variables privadas del servidor. Las claves nunca se envían al navegador." /> : null}

    <Card className="section-card ai-chat-card" title={<Space><RobotOutlined />Conversación<Tag>{conversation.providerLabel}</Tag></Space>}>
      <ConversationMessages conversation={conversation} suggestions={suggestions} />
      <ChatComposer conversation={conversation} />
    </Card>
  </div>;
}

export function AiAssistantWidget({ availableModels, isSuperadmin = false, canAskOpenQuestions = false }: { availableModels: AiModelOption[]; isSuperadmin?: boolean; canAskOpenQuestions?: boolean }) {
  const [open, setOpen] = useState(false);
  const [managerOpen, setManagerOpen] = useState(false);
  const [modelOptions, setModelOptions] = useState(availableModels);
  const [suggestions, setSuggestions] = useState<readonly string[]>(() => suggestedQuestions.slice(0, 2));
  const conversation = useAiConversation(modelOptions);

  const openChat = () => {
    setSuggestions(pickSuggestedQuestions());
    setOpen(true);
  };

  const resetConversation = () => {
    conversation.reset();
    setSuggestions(pickSuggestedQuestions());
  };

  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [open]);

  if (!open) {
    return <button
      type="button"
      className="ai-chat-launcher"
      aria-label="Abrir asistente IA"
      aria-expanded="false"
      aria-controls="ai-chat-widget"
      onClick={openChat}
    >
      <RobotOutlined aria-hidden />
      <span>Asistente IA</span>
    </button>;
  }

  return <>
  <aside id="ai-chat-widget" className="ai-chat-widget" aria-label="Asistente IA">
    <div className="ai-chat-widget-header">
      <div className="ai-chat-widget-title">
        <span className="ai-chat-widget-logo"><RobotOutlined /></span>
        <span><strong>Asistente IA</strong><small>Consultas y documentos operativos</small></span>
      </div>
      <Space size={2}>
        {isSuperadmin ? <Tooltip title="Administrar modelos">
          <Button type="text" icon={<SettingOutlined />} aria-label="Administrar modelos de IA" onClick={() => setManagerOpen(true)} />
        </Tooltip> : null}
        <Tooltip title="Nueva conversación">
          <Button
            type="text"
            icon={<DeleteOutlined />}
            aria-label="Nueva conversación"
            disabled={!conversation.messages.length || conversation.loading}
            onClick={resetConversation}
          />
        </Tooltip>
        <Tooltip title="Cerrar">
          <Button type="text" icon={<CloseOutlined />} aria-label="Cerrar asistente IA" onClick={() => setOpen(false)} />
        </Tooltip>
      </Space>
    </div>

    <div className="ai-chat-widget-toolbar">
      <span className={`ai-chat-model-caption${conversation.configured ? "" : " ai-chat-model-caption-offline"}`}><small>Modelo activo</small><span><i /> {conversation.configured ? "Disponible" : "Sin configurar"}</span></span>
      <ModelSelect availableModels={modelOptions} conversation={conversation} compact />
    </div>

    {!conversation.configured ? <Alert
      className="ai-chat-widget-alert"
      type="warning"
      showIcon
      message="Configura un proveedor de IA para comenzar."
    /> : null}

    <ConversationMessages conversation={conversation} suggestions={suggestions} compact />
    <ChatComposer conversation={conversation} compact />
    <div className="ai-chat-widget-footnote">{canAskOpenQuestions ? "Los borradores comerciales y de producción se crean solo después de tu confirmación." : "Este asistente responde únicamente consultas sobre LK INNOVACION."}</div>
  </aside>
  <AiModelManager open={managerOpen} onClose={() => setManagerOpen(false)} onModelsChange={setModelOptions} />
  </>;
}
