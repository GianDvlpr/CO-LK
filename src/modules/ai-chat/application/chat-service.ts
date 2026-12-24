import { createHash } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { ZodError } from "zod";
import { AiChatError } from "@/modules/ai-chat/application/errors";
import { aiToolDefinitions, executeAiTool } from "@/modules/ai-chat/application/tools";
import { isReadyQuotationPreparation } from "@/modules/ai-chat/application/quotation-draft";
import { isReadyOrderPreparation } from "@/modules/ai-chat/application/order-draft";
import { isReadyOrderConfirmation } from "@/modules/ai-chat/application/order-confirmation";
import { isReadyQuotationAction, quotationActionForTool } from "@/modules/ai-chat/application/quotation-action";
import { inventoryToolPermissions, isInventoryPreview } from "@/modules/ai-chat/application/inventory-actions";
import { isReadyProductionPreparation } from "@/modules/ai-chat/application/production-draft";
import { productionPdfTool } from "@/modules/ai-chat/application/production-pdf";
import { isReadySalePreparation } from "@/modules/ai-chat/application/sale-draft";
import { isReadyInvoicePreparation } from "@/modules/ai-chat/application/invoice-draft";
import { isReadyGuidePreparation } from "@/modules/ai-chat/application/guide-draft";
import type { AiChatRequest } from "@/modules/ai-chat/application/schemas";
import type { AiChatResult } from "@/modules/ai-chat/domain/types";
import { readManagedAiProviderConfig } from "@/modules/ai-chat/infrastructure/config";
import { chatWithAnthropic, chatWithOpenAi, chatWithOpenAiCompatible } from "@/modules/ai-chat/infrastructure/provider-client";
import { systemInstructions } from "@/modules/ai-chat/application/system-instructions";
import { isOperationalTool, operationalReadPermissions } from "@/modules/ai-chat/application/operational-search";
import { orderListFiltersSchema, orderListQuery, type OrderListFilters } from "@/modules/orders/domain/order-list-filters";

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_REQUESTS = 20;

async function consumeAiChatQuota(database: PrismaClient, companyId: string, userId: string) {
  const key = createHash("sha256").update(`ai-chat:${companyId}:${userId}`).digest("hex");
  const now = new Date();
  const bucket = await database.rateLimitBucket.findUnique({ where: { key } });
  const expired = !bucket || now.getTime() - bucket.windowStart.getTime() >= RATE_LIMIT_WINDOW_MS;
  if (!expired && bucket.attempts >= RATE_LIMIT_REQUESTS) {
    throw new AiChatError("AI_RATE_LIMITED", "Alcanzaste el límite de consultas por minuto. Espera un momento e intenta nuevamente.", 429);
  }
  await database.rateLimitBucket.upsert({
    where: { key },
    create: { key, attempts: 1, windowStart: now },
    update: expired ? { attempts: 1, windowStart: now, blockedUntil: null } : { attempts: { increment: 1 } },
  });
}

export async function answerAiChat(
  database: PrismaClient,
  actor: { companyId: string; userId: string; permissions: readonly string[]; isSuperadmin: boolean; canCreateQuotation: boolean; canCreateOrder: boolean; canCreateProduction: boolean; canCreateSale: boolean; canIssueSale: boolean; canIssueGuide: boolean; canAskOpenQuestions: boolean },
  request: AiChatRequest,
): Promise<AiChatResult> {
  if (request.provider === "nvidia" && !actor.isSuperadmin) {
    throw new AiChatError("AI_PROVIDER_FORBIDDEN", "Los modelos experimentales de NVIDIA están disponibles únicamente para SUPERADMIN.", 403);
  }
  const config = await readManagedAiProviderConfig(database, actor.companyId, request.provider, request.model, actor.isSuperadmin);
  if (!config) {
    const providerName = request.provider === "openai"
      ? "OpenAI"
      : request.provider === "anthropic" ? "Claude" : request.provider === "deepseek" ? "DeepSeek" : "NVIDIA Build";
    throw new AiChatError("AI_PROVIDER_NOT_CONFIGURED", `${providerName} no está configurado o el modelo solicitado no está habilitado.`, 503);
  }
  await consumeAiChatQuota(database, actor.companyId, actor.userId);

  let quotationDraft: AiChatResult["quotationDraft"];
  let quotationAction: AiChatResult["quotationAction"];
  let inventoryAction: AiChatResult["inventoryAction"];
  let orderDraft: AiChatResult["orderDraft"];
  let orderConfirmation: AiChatResult["orderConfirmation"];
  let productionDraft: AiChatResult["productionDraft"];
  let saleDraft: AiChatResult["saleDraft"];
  let invoiceDraft: AiChatResult["invoiceDraft"];
  let guideDraft: AiChatResult["guideDraft"];
  const orderSearches = new Map<string, OrderListFilters>();
  const canReadOperations = (name: string) => {
    if (name === productionPdfTool.name) return actor.permissions.includes("production.read");
    return !isOperationalTool(name) || actor.permissions.includes(operationalReadPermissions[name]);
  };
  const canUseInventoryTool = (name: string) => inventoryToolPermissions(name).every((permission) => actor.permissions.includes(permission));
  const canActOnQuotation = (name: string) => {
    const action = quotationActionForTool(name);
    return !action || actor.permissions.includes(`quotations.${action}`);
  };
  const tools = aiToolDefinitions.filter((tool) =>
    canReadOperations(tool.name)
    && canUseInventoryTool(tool.name)
    && canActOnQuotation(tool.name)
    && (tool.name !== "prepare_quotation" || actor.canCreateQuotation)
    && (tool.name !== "prepare_order" || actor.canCreateOrder)
    && (tool.name !== "prepare_order_confirmation" || actor.permissions.includes("orders.confirm"))
    && (tool.name !== "prepare_production" || actor.canCreateProduction)
    && (tool.name !== "prepare_sale" || actor.canCreateSale)
    && (tool.name !== "prepare_invoice" || actor.canIssueSale)
    && ((tool.name !== "prepare_sender_guide" && tool.name !== "prepare_carrier_guide") || actor.canIssueGuide));
  const latestUserMessage = request.messages.findLast((message) => message.role === "user")?.content ?? "";
  const execute = async (name: string, input: unknown) => {
    try {
      if (!canReadOperations(name)) {
        throw new AiChatError("AI_TOOL_FORBIDDEN", "No tienes permiso para consultar ese módulo.", 403);
      }
      if (!canUseInventoryTool(name)) throw new AiChatError("AI_TOOL_FORBIDDEN", "No tienes permiso para esta consulta o acción.", 403);
      if (!canActOnQuotation(name)) {
        throw new AiChatError("AI_TOOL_FORBIDDEN", "No tienes permiso para aplicar esa acción en Cotizaciones.", 403);
      }
      if (name === "prepare_order_confirmation" && !actor.permissions.includes("orders.confirm")) {
        throw new AiChatError("AI_TOOL_FORBIDDEN", "No tienes permiso para confirmar pedidos.", 403);
      }
      if (name === "prepare_quotation" && !actor.canCreateQuotation) {
        throw new AiChatError("AI_TOOL_FORBIDDEN", "No tienes permiso para crear cotizaciones.", 403);
      }
      if (name === "prepare_order" && !actor.canCreateOrder) {
        throw new AiChatError("AI_TOOL_FORBIDDEN", "No tienes permiso para crear pedidos.", 403);
      }
      if (name === "prepare_production" && !actor.canCreateProduction) {
        throw new AiChatError("AI_TOOL_FORBIDDEN", "No tienes permiso para crear órdenes de producción.", 403);
      }
      if (name === "prepare_sale" && !actor.canCreateSale) {
        throw new AiChatError("AI_TOOL_FORBIDDEN", "No tienes permiso para crear ventas.", 403);
      }
      if (name === "prepare_invoice" && !actor.canIssueSale) {
        throw new AiChatError("AI_TOOL_FORBIDDEN", "No tienes permiso para emitir facturas.", 403);
      }
      if ((name === "prepare_sender_guide" || name === "prepare_carrier_guide") && !actor.canIssueGuide) {
        throw new AiChatError("AI_TOOL_FORBIDDEN", "No tienes permiso para emitir guías electrónicas.", 403);
      }
      const result = await executeAiTool(database, actor.companyId, name, input, latestUserMessage);
      if (name === "search_orders" && result && typeof result === "object" && "orderSearch" in result) {
        const { orderSearch, ...toolResult } = result;
        const parsed = orderListFiltersSchema.safeParse(orderSearch);
        if (parsed.success) orderSearches.set(orderListQuery(parsed.data), parsed.data);
        return toolResult;
      }
      if (isReadyQuotationPreparation(result)) quotationDraft = result.draft;
      if (isReadyQuotationAction(result)) quotationAction = result.draft;
      if (isInventoryPreview(result)) inventoryAction = result.draft;
      if (isReadyOrderPreparation(result)) orderDraft = result.draft;
      if (isReadyOrderConfirmation(result)) orderConfirmation = result.draft;
      if (isReadyProductionPreparation(result)) productionDraft = result.draft;
      if (isReadySalePreparation(result)) saleDraft = result.draft;
      if (isReadyInvoicePreparation(result)) invoiceDraft = result.draft;
      if (isReadyGuidePreparation(result)) guideDraft = result.draft;
      return result;
    } catch (error) {
      if (error instanceof ZodError) {
        const fields = [...new Set(error.issues.map((issue) => issue.path.join(".") || "solicitud"))].slice(0, 5);
        if (name === "prepare_quotation" || name === "prepare_order" || name === "prepare_production" || name === "prepare_sale" || name === "prepare_invoice" || name === "prepare_sender_guide" || name === "prepare_carrier_guide") {
          const order = name === "prepare_order";
          const production = name === "prepare_production";
          const sale = name === "prepare_sale";
          const invoice = name === "prepare_invoice";
          const guide = name === "prepare_sender_guide" || name === "prepare_carrier_guide";
          return {
            kind: guide ? "guide_preview" : invoice ? "invoice_preview" : sale ? "sale_preview" : production ? "production_preview" : order ? "order_preview" : "quotation_preview",
            ...(guide ? { guideKind: name === "prepare_sender_guide" ? "SENDER_GUIDE" : "CARRIER_GUIDE" } : {}),
            ready: false,
            issues: [`El modelo envió argumentos inválidos en: ${fields.join(", ")}. Intenta nuevamente o indica esos datos de forma explícita.`],
            instruction: `Explica el campo inválido sin afirmar que se creó ${guide ? "una guía" : invoice ? "una factura" : sale ? "una venta" : production ? "una orden de producción" : order ? "un pedido" : "una cotización"}.`,
          };
        }
        return { error: `Los filtros solicitados no son válidos en: ${fields.join(", ")}.` };
      }
      if (error instanceof Error && error.message.startsWith("Herramienta no permitida")) throw new AiChatError("AI_TOOL_ERROR", "El proveedor intentó usar una herramienta no autorizada.", 502);
      throw error;
    }
  };

  const instructions = systemInstructions(actor.canAskOpenQuestions);
  const result = request.provider === "openai"
    ? await chatWithOpenAi(config, instructions, request.messages, tools, execute)
    : request.provider === "anthropic"
      ? await chatWithAnthropic(config, instructions, request.messages, tools, execute)
      : await chatWithOpenAiCompatible(config, instructions, request.messages, tools, execute);
  const orderSearch = orderSearches.size === 1 ? orderSearches.values().next().value : undefined;
  return { ...result, ...(quotationDraft ? { quotationDraft } : {}), ...(quotationAction ? { quotationAction } : {}), ...(inventoryAction ? { inventoryAction } : {}), ...(orderDraft ? { orderDraft } : {}), ...(orderConfirmation ? { orderConfirmation } : {}), ...(orderSearch ? { orderSearch } : {}), ...(productionDraft ? { productionDraft } : {}), ...(saleDraft ? { saleDraft } : {}), ...(invoiceDraft ? { invoiceDraft } : {}), ...(guideDraft ? { guideDraft } : {}) };
}
