import { AiChatError } from "@/modules/ai-chat/application/errors";
import { isProductionPdfResult, productionPdfTool } from "@/modules/ai-chat/application/production-pdf";
import type { AiChatMessage, AiChatResult, AiToolDefinition, AiToolExecutor } from "@/modules/ai-chat/domain/types";
import type { AiProviderConfig } from "@/modules/ai-chat/infrastructure/config";

type JsonObject = Record<string, unknown>;
type ProviderHttpResponse = { status: number; body: JsonObject };

function asObject(value: unknown): JsonObject | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonObject : null;
}

async function readProviderResponse(response: Response): Promise<ProviderHttpResponse> {
  const raw = await response.text();
  const payload = raw ? (() => {
    try {
      return JSON.parse(raw) as unknown;
    } catch {
      return null;
    }
  })() : null;
  if (!response.ok) {
    const body = asObject(payload);
    const error = asObject(body?.error);
    const providerMessage = typeof error?.message === "string"
      ? error.message
      : typeof body?.detail === "string" ? body.detail : raw.trim().slice(0, 300) || undefined;
    const message = response.status === 401 || response.status === 403
      ? "La clave configurada no tiene acceso al modelo solicitado. Verifica los permisos de la cuenta del proveedor."
      : response.status === 404
        ? "El modelo no está disponible para esta cuenta o endpoint."
        : response.status === 402
          ? "El proveedor no tiene créditos disponibles para completar la consulta."
          : response.status === 429
            ? "El proveedor alcanzó su límite temporal de solicitudes. Intenta nuevamente en unos minutos."
            : providerMessage
              ? `El proveedor de IA rechazó la solicitud: ${providerMessage}`
              : "El proveedor de IA no pudo procesar la solicitud.";
    throw new AiChatError("AI_PROVIDER_ERROR", message, response.status >= 400 && response.status < 500 ? 422 : 502);
  }
  const parsedBody = asObject(payload);
  const headerRequestId = response.headers.get("nvcf-reqid") ?? response.headers.get("x-request-id");
  const body = parsedBody ?? (response.status === 202 ? {} : null);
  if (!body) throw new AiChatError("AI_PROVIDER_ERROR", "El proveedor de IA devolvió una respuesta no válida.");
  return {
    status: response.status,
    body: response.status === 202 && headerRequestId && !body.requestId ? { ...body, requestId: headerRequestId } : body,
  };
}

async function requestProviderWithStatus(fetcher: typeof fetch, url: string, init: RequestInit) {
  try {
    return await readProviderResponse(await fetcher(url, init));
  } catch (error) {
    if (error instanceof AiChatError) throw error;
    throw new AiChatError("AI_PROVIDER_ERROR", error instanceof DOMException && error.name === "TimeoutError"
      ? "El proveedor de IA excedió el tiempo de espera. Intenta nuevamente."
      : "No se pudo conectar con el proveedor de IA.");
  }
}

async function requestProvider(fetcher: typeof fetch, url: string, init: RequestInit) {
  return (await requestProviderWithStatus(fetcher, url, init)).body;
}

function parseToolArguments(value: unknown) {
  if (typeof value !== "string") return {};
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return {};
  }
}

function openAiText(response: JsonObject) {
  if (typeof response.output_text === "string" && response.output_text.trim()) return response.output_text.trim();
  const output = Array.isArray(response.output) ? response.output : [];
  return output.flatMap((item) => {
    const record = asObject(item);
    if (record?.type !== "message" || !Array.isArray(record.content)) return [];
    return record.content.flatMap((content) => {
      const block = asObject(content);
      return block?.type === "output_text" && typeof block.text === "string" ? [block.text] : [];
    });
  }).join("\n").trim();
}

function preparationToolAnswer(name: string, result: unknown) {
  const operation = asObject(result);
  if (operation?.kind === "inventory_action") {
    if (Array.isArray(operation.issues)) return operation.issues.filter((issue): issue is string => typeof issue === "string").join("\n");
    const draft = asObject(operation.draft);
    if (typeof draft?.number === "string") return `Revisa las cantidades de ${draft.number} y confirma la acción en la tarjeta.`;
  }
  if (name === "prepare_quotation_approval" || name === "prepare_quotation_conversion") {
    const preparation = asObject(result);
    if (preparation?.kind !== "quotation_action") return null;
    if (preparation.ready === false && Array.isArray(preparation.issues)) {
      return preparation.issues.filter((issue): issue is string => typeof issue === "string").join("\n");
    }
    const draft = asObject(preparation.draft);
    if (preparation.ready === true && typeof draft?.number === "string") {
      const button = name === "prepare_quotation_approval" ? "Aprobar cotización" : "Convertir en pedido";
      return `Revisa la cotización ${draft.number} y pulsa «${button}» para aplicar el cambio.`;
    }
    return null;
  }
  if (name === "prepare_order_confirmation") {
    const preparation = asObject(result);
    if (preparation?.kind !== "order_confirmation") return null;
    if (preparation.ready === false && Array.isArray(preparation.issues)) {
      return preparation.issues.filter((issue): issue is string => typeof issue === "string").join("\n");
    }
    const draft = asObject(preparation.draft);
    if (preparation.ready === true && typeof draft?.number === "string") {
      return `Revisa el pedido ${draft.number} y pulsa «Confirmar pedido» para aplicar el cambio.`;
    }
    return null;
  }
  if (name !== "prepare_quotation" && name !== "prepare_order" && name !== "prepare_production" && name !== "prepare_sale" && name !== "prepare_invoice" && name !== "prepare_sender_guide" && name !== "prepare_carrier_guide") return null;
  const isOrder = name === "prepare_order";
  const isProduction = name === "prepare_production";
  const isSale = name === "prepare_sale";
  const isInvoice = name === "prepare_invoice";
  const isGuide = name === "prepare_sender_guide" || name === "prepare_carrier_guide";
  const isSenderGuide = name === "prepare_sender_guide";
  const preparation = asObject(result);
  const expectedKind = isGuide ? "guide_preview" : isInvoice ? "invoice_preview" : isSale ? "sale_preview" : isProduction ? "production_preview" : isOrder ? "order_preview" : "quotation_preview";
  if (preparation?.kind !== expectedKind || typeof preparation.ready !== "boolean") return null;
  if (!preparation.ready) {
    const issues = Array.isArray(preparation.issues)
      ? preparation.issues.filter((issue): issue is string => typeof issue === "string" && Boolean(issue.trim()))
      : [];
    return [
      `No pude preparar la vista previa ${isGuide ? `de la guía ${isSenderGuide ? "remitente" : "transportista"}` : isInvoice ? "de la factura" : isSale ? "de la venta" : isProduction ? "de la orden de producción" : isOrder ? "del pedido" : "de la cotización"}.`,
      ...issues.map((issue) => `- ${issue}`),
      `No se creó ${isGuide ? `ninguna guía ${isSenderGuide ? "remitente" : "transportista"}` : isInvoice ? "ninguna factura" : isSale ? "ninguna venta" : isProduction ? "ninguna orden de producción" : isOrder ? "ningún pedido" : "ninguna cotización"}.`,
    ].join("\n");
  }

  const draft = asObject(preparation.draft);
  if (isGuide) {
    const sale = asObject(draft?.sale);
    const customer = asObject(draft?.customer);
    const series = asObject(draft?.series);
    const items = Array.isArray(draft?.items) ? draft.items.length : 0;
    const saleNumber = typeof sale?.number === "string" ? sale.number : "la venta indicada";
    const customerName = typeof customer?.name === "string" ? customer.name : "el cliente indicado";
    const seriesCode = typeof series?.code === "string" ? series.code : "la serie seleccionada";
    return `Preparé la vista previa de guía ${isSenderGuide ? "remitente" : "transportista"} para ${saleNumber}, ${customerName}, serie ${seriesCode}, con ${items} ${items === 1 ? "bien" : "bienes"}. Todavía no se emitió nada; revisa los datos y usa “Emitir guía ${isSenderGuide ? "remitente" : "transportista"}”.`;
  }
  if (isInvoice) {
    const sale = asObject(draft?.sale);
    const customer = asObject(draft?.customer);
    const series = asObject(draft?.series);
    const totals = asObject(draft?.totals);
    const saleNumber = typeof sale?.number === "string" ? sale.number : "la venta indicada";
    const customerName = typeof customer?.name === "string" ? customer.name : "el cliente indicado";
    const seriesCode = typeof series?.code === "string" ? series.code : "la serie seleccionada";
    const total = typeof totals?.total === "string" ? totals.total : "";
    return `Preparé la vista previa de factura para ${saleNumber}, ${customerName}, serie ${seriesCode}${total ? `, total ${total}` : ""}. Todavía no se emitió nada; revisa los datos y usa “Emitir factura a SUNAT”.`;
  }
  if (isSale) {
    const customer = asObject(draft?.customer);
    const currency = asObject(draft?.currency);
    const totals = asObject(draft?.totals);
    const customerName = typeof customer?.name === "string" ? customer.name : "el cliente indicado";
    const orders = Array.isArray(draft?.salesOrders) ? draft.salesOrders.length : 0;
    const symbol = typeof currency?.symbol === "string" ? currency.symbol : "";
    const total = typeof totals?.total === "string" ? totals.total : "";
    return `Preparé la vista previa de venta para ${customerName}: ${orders} ${orders === 1 ? "pedido despachado" : "pedidos despachados"}${total ? `, total ${symbol} ${total}` : ""}. Todavía no se creó nada; revisa los datos y usa “Confirmar y crear venta”.`;
  }
  if (isProduction) {
    const salesOrder = asObject(draft?.salesOrder);
    const product = asObject(draft?.product);
    const orderNumber = typeof salesOrder?.number === "string" ? salesOrder.number : "el pedido indicado";
    const matrixCode = typeof product?.matrixCode === "string" ? product.matrixCode : "la matriz indicada";
    const totalPairs = typeof draft?.totalPairs === "string" ? draft.totalPairs : "";
    return `Preparé la vista previa de producción para ${orderNumber}, matriz ${matrixCode}${totalPairs ? `, por ${totalPairs} pares` : ""}. Todavía no se creó nada; revisa los datos y usa “Confirmar y crear orden”.`;
  }
  const customer = asObject(draft?.customer);
  const product = asObject(draft?.product);
  const currency = asObject(draft?.currency);
  const totals = asObject(draft?.totals);
  const lineCount = Array.isArray(draft?.lines) ? draft.lines.length : 0;
  const customerName = typeof customer?.name === "string" ? customer.name : "el cliente indicado";
  const matrixCode = typeof product?.matrixCode === "string" ? product.matrixCode : "la matriz indicada";
  const symbol = typeof currency?.symbol === "string" ? currency.symbol : "";
  const total = isOrder
    ? typeof draft?.total === "string" ? draft.total : ""
    : typeof totals?.total === "string" ? totals.total : "";
  return `Preparé la vista previa ${isOrder ? "del pedido" : "de la cotización"} para ${customerName} con la matriz ${matrixCode}: ${lineCount} ${lineCount === 1 ? "talla" : "tallas"}${total ? `, total ${symbol} ${total}` : ""}. Todavía no se creó nada; revisa los datos y usa “Confirmar y crear ${isOrder ? "pedido" : "cotización"}”.`;
}

function terminalToolResponse(executions: Array<{ name: string; result: unknown }>): Pick<AiChatResult, "answer" | "productionPdf"> | null {
  for (const { name, result } of executions) {
    if (name === productionPdfTool.name && isProductionPdfResult(result)) {
      return { answer: result.answer, ...(result.document ? { productionPdf: result.document } : {}) };
    }
    const answer = preparationToolAnswer(name, result);
    if (answer) return { answer };
  }
  return null;
}

export async function chatWithOpenAi(
  config: AiProviderConfig,
  instructions: string,
  messages: AiChatMessage[],
  tools: AiToolDefinition[],
  executeTool: AiToolExecutor,
  fetcher: typeof fetch = fetch,
): Promise<AiChatResult> {
  let input: unknown[] = messages.map((message) => ({ role: message.role, content: message.content }));
  const toolsUsed: string[] = [];

  for (let round = 0; round <= config.maxToolRounds; round += 1) {
    const body = await requestProvider(fetcher, "https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${config.apiKey}` },
      body: JSON.stringify({
        model: config.model,
        store: false,
        max_output_tokens: 1_500,
        instructions,
        input,
        tools: tools.map((tool) => ({ type: "function", name: tool.name, description: tool.description, parameters: tool.inputSchema })),
        tool_choice: "auto",
      }),
      signal: AbortSignal.timeout(config.timeoutMs),
    });
    const output = Array.isArray(body.output) ? body.output : [];
    const calls = output.flatMap((item) => {
      const record = asObject(item);
      return record?.type === "function_call" && typeof record.name === "string" && typeof record.call_id === "string"
        ? [{ callId: record.call_id, name: record.name, arguments: parseToolArguments(record.arguments) }]
        : [];
    });
    if (!calls.length) {
      const answer = openAiText(body);
      if (!answer) throw new AiChatError("AI_EMPTY_RESPONSE", "OpenAI no devolvió una respuesta de texto.");
      return { answer, toolsUsed };
    }
    if (round >= config.maxToolRounds) break;
    const executions = await Promise.all(calls.map(async (call) => {
      toolsUsed.push(call.name);
      const result = await executeTool(call.name, call.arguments);
      return { name: call.name, callId: call.callId, result };
    }));
    const terminalResponse = terminalToolResponse(executions);
    if (terminalResponse) return { ...terminalResponse, toolsUsed };
    const toolOutputs = executions.map(({ callId, result }) => ({ type: "function_call_output", call_id: callId, output: JSON.stringify(result) }));
    input = [...input, ...output, ...toolOutputs];
  }
  throw new AiChatError("AI_TOOL_LIMIT", "La consulta requiere demasiados pasos. Intenta formular una pregunta más concreta.", 422);
}

export async function chatWithAnthropic(
  config: AiProviderConfig,
  instructions: string,
  history: AiChatMessage[],
  tools: AiToolDefinition[],
  executeTool: AiToolExecutor,
  fetcher: typeof fetch = fetch,
): Promise<AiChatResult> {
  const messages: JsonObject[] = history.map((message) => ({ role: message.role, content: message.content }));
  const toolsUsed: string[] = [];

  for (let round = 0; round <= config.maxToolRounds; round += 1) {
    const body = await requestProvider(fetcher, "https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": config.apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: config.model,
        max_tokens: 1_500,
        system: instructions,
        messages,
        tools: tools.map((tool) => ({ name: tool.name, description: tool.description, input_schema: tool.inputSchema })),
        tool_choice: { type: "auto" },
      }),
      signal: AbortSignal.timeout(config.timeoutMs),
    });
    const content = Array.isArray(body.content) ? body.content : [];
    const calls = content.flatMap((item) => {
      const record = asObject(item);
      return record?.type === "tool_use" && typeof record.id === "string" && typeof record.name === "string"
        ? [{ id: record.id, name: record.name, input: record.input ?? {} }]
        : [];
    });
    if (!calls.length) {
      const answer = content.flatMap((item) => {
        const record = asObject(item);
        return record?.type === "text" && typeof record.text === "string" ? [record.text] : [];
      }).join("\n").trim();
      if (!answer) throw new AiChatError("AI_EMPTY_RESPONSE", "Claude no devolvió una respuesta de texto.");
      return { answer, toolsUsed };
    }
    if (round >= config.maxToolRounds) break;
    messages.push({ role: "assistant", content });
    const executions = await Promise.all(calls.map(async (call) => {
      toolsUsed.push(call.name);
      const result = await executeTool(call.name, call.input);
      return { name: call.name, id: call.id, result };
    }));
    const terminalResponse = terminalToolResponse(executions);
    if (terminalResponse) return { ...terminalResponse, toolsUsed };
    const results = executions.map(({ id, result }) => ({ type: "tool_result", tool_use_id: id, content: JSON.stringify(result) }));
    messages.push({ role: "user", content: results });
  }
  throw new AiChatError("AI_TOOL_LIMIT", "La consulta requiere demasiados pasos. Intenta formular una pregunta más concreta.", 422);
}

function compatibleMessageText(message: JsonObject) {
  if (typeof message.content === "string") return message.content.trim();
  if (!Array.isArray(message.content)) return "";
  return message.content.flatMap((item) => {
    const block = asObject(item);
    return typeof block?.text === "string" ? [block.text] : [];
  }).join("\n").trim();
}

function asynchronousRequestId(body: JsonObject) {
  const value = body.requestId ?? body.request_id;
  return typeof value === "string" && value.length <= 36 ? value : null;
}

function normalizeCompatibleBody(body: JsonObject) {
  if (Array.isArray(body.choices)) return body;
  for (const key of ["result", "response", "data"]) {
    const nested = asObject(body[key]);
    if (nested && Array.isArray(nested.choices)) return nested;
  }
  return body;
}

async function waitForPendingResult(
  config: AiProviderConfig,
  initialResponse: ProviderHttpResponse,
  deadline: number,
  fetcher: typeof fetch,
  pollDelayMs: number,
) {
  if (initialResponse.status !== 202) return normalizeCompatibleBody(initialResponse.body);
  if (config.provider !== "nvidia") {
    throw new AiChatError("AI_PROVIDER_ERROR", "El proveedor dejó la respuesta pendiente sin un mecanismo compatible de consulta.");
  }
  const requestId = asynchronousRequestId(initialResponse.body);
  if (!requestId) throw new AiChatError("AI_PROVIDER_ERROR", "NVIDIA dejó la respuesta pendiente pero no devolvió un identificador de seguimiento.");
  if (!config.apiUrl) throw new AiChatError("AI_PROVIDER_ERROR", "El endpoint de NVIDIA no está configurado.");
  const statusUrl = new URL(config.apiUrl);
  statusUrl.pathname = statusUrl.pathname.replace(/\/chat\/completions\/?$/, `/status/${encodeURIComponent(requestId)}`);
  statusUrl.search = "";

  while (Date.now() < deadline) {
    const remaining = deadline - Date.now();
    if (pollDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, Math.min(pollDelayMs, remaining)));
    const response = await requestProviderWithStatus(fetcher, statusUrl.toString(), {
      method: "GET",
      headers: { accept: "application/json", authorization: `Bearer ${config.apiKey}` },
      signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())),
    });
    if (response.status === 200) return normalizeCompatibleBody(response.body);
  }

  throw new AiChatError("AI_PROVIDER_ERROR", "NVIDIA excedió el tiempo de espera mientras procesaba la respuesta.", 504);
}

export async function chatWithOpenAiCompatible(
  config: AiProviderConfig,
  instructions: string,
  history: AiChatMessage[],
  tools: AiToolDefinition[],
  executeTool: AiToolExecutor,
  fetcher: typeof fetch = fetch,
  pollDelayMs = 1_000,
): Promise<AiChatResult> {
  if (!config.apiUrl) throw new AiChatError("AI_PROVIDER_ERROR", "El endpoint del proveedor de IA no está configurado.");
  const messages: JsonObject[] = [
    { role: "system", content: instructions },
    ...history.map((message) => ({ role: message.role, content: message.content })),
  ];
  const toolsUsed: string[] = [];

  for (let round = 0; round <= config.maxToolRounds; round += 1) {
    const deadline = Date.now() + config.timeoutMs;
    const initialResponse = await requestProviderWithStatus(fetcher, config.apiUrl, {
      method: "POST",
      headers: { accept: "application/json", "content-type": "application/json", authorization: `Bearer ${config.apiKey}` },
      body: JSON.stringify({
        model: config.model,
        messages,
        max_tokens: 1_500,
        stream: false,
        tools: tools.map((tool) => ({
          type: "function",
          function: { name: tool.name, description: tool.description, parameters: tool.inputSchema },
        })),
        tool_choice: "auto",
      }),
      signal: AbortSignal.timeout(config.timeoutMs),
    });
    const body = await waitForPendingResult(config, initialResponse, deadline, fetcher, pollDelayMs);
    const choices = Array.isArray(body.choices) ? body.choices : [];
    const choice = asObject(choices[0]);
    const message = asObject(choice?.message);
    if (!message) throw new AiChatError("AI_EMPTY_RESPONSE", "El proveedor no devolvió una respuesta válida.");

    const calls = Array.isArray(message.tool_calls) ? message.tool_calls.flatMap((item) => {
      const call = asObject(item);
      const fn = asObject(call?.function);
      return typeof call?.id === "string" && typeof fn?.name === "string"
        ? [{ id: call.id, name: fn.name, arguments: parseToolArguments(fn.arguments) }]
        : [];
    }) : [];

    if (!calls.length) {
      const answer = compatibleMessageText(message);
      if (!answer) throw new AiChatError("AI_EMPTY_RESPONSE", "El proveedor no devolvió una respuesta de texto.");
      return { answer, toolsUsed };
    }

    if (round >= config.maxToolRounds) break;
    messages.push(message);
    const executions = await Promise.all(calls.map(async (call) => {
      toolsUsed.push(call.name);
      const result = await executeTool(call.name, call.arguments);
      return { name: call.name, id: call.id, result };
    }));
    const terminalResponse = terminalToolResponse(executions);
    if (terminalResponse) return { ...terminalResponse, toolsUsed };
    const results = executions.map(({ name, id, result }) => ({ role: "tool", tool_call_id: id, name, content: JSON.stringify(result) }));
    messages.push(...results);
  }

  throw new AiChatError("AI_TOOL_LIMIT", "La consulta requiere demasiados pasos. Intenta formular una pregunta más concreta.", 422);
}
