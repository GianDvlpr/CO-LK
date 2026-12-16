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
  orderDraft?: AiOrderDraft;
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
