import type { OrderListFilters } from "@/modules/orders/domain/order-list-filters";

export type AiProvider = "openai" | "anthropic" | "deepseek" | "nvidia";

export type AiModelOption = {
  key: string;
  provider: AiProvider;
  model?: string;
  label: string;
  rating: number;
  group: "general" | "nvidia";
  experimental?: boolean;
};

export type AiChatMessage = {
  role: "user" | "assistant";
  content: string;
};

export type AiToolDefinition = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
};

export type AiToolExecutor = (name: string, input: unknown) => Promise<unknown>;

export type AiChatResult = {
  answer: string;
  toolsUsed: string[];
  quotationDraft?: AiQuotationDraft;
  quotationAction?: AiQuotationAction;
  inventoryAction?: AiInventoryAction;
  orderDraft?: AiOrderDraft;
  orderConfirmation?: AiOrderConfirmation;
  orderSearch?: OrderListFilters;
  productionDraft?: AiProductionDraft;
  productionPdf?: AiProductionPdf;
  saleDraft?: AiSaleDraft;
  invoiceDraft?: AiInvoiceDraft;
  guideDraft?: AiGuideDraft;
};

export type AiProductionPdf = { id: string; number: string };

export type AiInventoryActionKind = "release" | "start" | "complete" | "dispatch";
export type AiInventoryAction = {
  id: string;
  number: string;
  action: AiInventoryActionKind;
  warehouse: string;
  lines: { label: string; detail: string }[];
  completion?: {
    reference: string;
    outputs?: { variant: string; quantity: string }[];
    producedQuantity?: string;
    waste?: { material: string; quantity: string }[];
  };
  revision: string;
};

export type AiQuotationAction = {
  id: string;
  number: string;
  action: "approve" | "convert";
  status: "DRAFT" | "SENT" | "APPROVED";
  customer: { code: string; name: string };
  validUntil: string;
  updatedAt: string;
  currencyCode: string;
  total: string;
  lines: { sku: string; quantity: string; unitPrice: string }[];
};

export type AiOrderConfirmation = {
  id: string;
  number: string;
  customer: { code: string; name: string };
  fulfillment: "TO_PRODUCE" | "FROM_STOCK";
  totalPairs: string;
  updatedAt: string;
};

export type AiGuideDraft = {
  kind: "SENDER_GUIDE" | "CARRIER_GUIDE";
  sale: { id: string; number: string };
  customer: { code: string; name: string; taxId: string };
  series: { code: string; nextNumber: string };
  operationKey: string;
  issueDate: string;
  transferDate: string;
  transferReason: { code: string; label: string };
  transportMode: { code: "01" | "02"; label: string };
  weight: { amount: string; unit: "KGM" };
  packages?: number;
  departure: { ubigeo: string; address: string };
  arrival: { ubigeo: string; address: string };
  relatedDocument?: string;
  transportSummary: string;
  items: Array<{ code: string; description: string; quantity: string; unit: string }>;
  payload: Record<string, unknown>;
};

export type AiInvoiceDraft = {
  sale: { id: string; number: string };
  customer: { id: string; code: string; name: string; taxId: string; fiscalAddress?: string };
  salesOrders: string[];
  series: { code: string; nextNumber: string };
  issueDate: string;
  dueDate?: string;
  paymentMethod: "CASH" | "TRANSFER" | "CARD" | "CREDIT" | "OTHER";
  currency: { code: string; symbol: string };
  lines: Array<{ sku: string; product: string; size: string; colors: string; quantity: string; unitPrice: string }>;
  totals: { subtotal: string; tax: string; total: string };
};

export type AiSaleDraft = {
  salesOrders: Array<{ id: string; number: string }>;
  customer: { id: string; code: string; name: string };
  currency: { id: string; code: string; symbol: string; exchangeRate: string };
  documentType: "INVOICE" | "RECEIPT" | "SALE_NOTE" | "OTHER";
  issueDate: string;
  dueDate?: string;
  discountRate: string;
  taxRate: string;
  paymentMethod: "CASH" | "TRANSFER" | "CARD" | "CREDIT" | "OTHER";
  lines: Array<{
    productVariantId: string;
    sku: string;
    product: string;
    size: string;
    colors: string;
    quantity: string;
    unitPrice: string;
  }>;
  totals: { subtotal: string; tax: string; total: string; totalPen: string };
};

export type AiProductionDraft = {
  salesOrder: { id: string; number: string; customer: { id: string; code: string; name: string } };
  warehouse: { id: string; code: string; name: string };
  product: { code: string; matrixCode: string; name: string };
  plannedAt: string;
  priority: number;
  customerBrand?: { id: string; name: string };
  color: string;
  lines: Array<{
    productVariantId: string;
    sku: string;
    size: string;
    color: string;
    requestedPairs: string;
  }>;
  components: Array<{
    itemId: string;
    code: string;
    name: string;
    componentType: "CERCO_VIRA" | "INSERTO_PUNTA" | "INSERTO_TALON";
    quantity: string;
  }>;
  totalPairs: string;
};

export type AiQuotationDraft = {
  customer: { id: string; code: string; name: string };
  currency: { id: string; code: string; symbol: string };
  product: { code: string; matrixCode: string; name: string };
  issueDate: string;
  validUntil: string;
  exchangeRate: string;
  discountRate: string;
  taxRate: string;
  lines: Array<{
    productVariantId: string;
    sku: string;
    size: string;
    colors: string;
    quantity: string;
    unitPrice: string;
  }>;
  totals: {
    subtotal: string;
    tax: string;
    total: string;
  };
};

export type AiOrderDraft = {
  customer: { id: string; code: string; name: string };
  product: { code: string; matrixCode: string; name: string };
  requestedAt: string;
  promisedAt?: string;
  fulfillment: "FROM_STOCK" | "TO_PRODUCE";
  currency: { code: string; symbol: string };
  lines: AiQuotationDraft["lines"];
  total: string;
};
