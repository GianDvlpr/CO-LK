import { AiChatError } from "@/modules/ai-chat/application/errors";
import type { AiChatMessage, AiChatResult, AiToolDefinition, AiToolExecutor } from "@/modules/ai-chat/domain/types";
import type { AiProviderConfig } from "@/modules/ai-chat/infrastructure/config";

type JsonObject = Record<string, unknown>;

function asObject(value: unknown): JsonObject | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonObject : null;
}

async function readProviderResponse(response: Response) {
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const body = asObject(payload);
    const error = asObject(body?.error);
    const message = typeof error?.message === "string"
      ? error.message
      : typeof body?.detail === "string" ? body.detail : undefined;
    throw new AiChatError("AI_PROVIDER_ERROR", message ? `El proveedor de IA rechazó la solicitud: ${message}` : "El proveedor de IA no pudo procesar la solicitud.", response.status >= 400 && response.status < 500 ? 422 : 502);
  }
  const body = asObject(payload);
  if (!body) throw new AiChatError("AI_PROVIDER_ERROR", "El proveedor de IA devolvió una respuesta no válida.");
  return body;
}

async function requestProvider(fetcher: typeof fetch, url: string, init: RequestInit) {
  try {
    return await readProviderResponse(await fetcher(url, init));
  } catch (error) {
    if (error instanceof AiChatError) throw error;
    throw new AiChatError("AI_PROVIDER_ERROR", error instanceof DOMException && error.name === "TimeoutError"
      ? "El proveedor de IA excedió el tiempo de espera. Intenta nuevamente."
      : "No se pudo conectar con el proveedor de IA.");
  }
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

  for (let round = 0; round < config.maxToolRounds; round += 1) {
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
    const toolOutputs = await Promise.all(calls.map(async (call) => {
      toolsUsed.push(call.name);
      const result = await executeTool(call.name, call.arguments);
      return { type: "function_call_output", call_id: call.callId, output: JSON.stringify(result) };
    }));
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

  for (let round = 0; round < config.maxToolRounds; round += 1) {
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
    messages.push({ role: "assistant", content });
    const results = await Promise.all(calls.map(async (call) => {
      toolsUsed.push(call.name);
      const result = await executeTool(call.name, call.input);
      return { type: "tool_result", tool_use_id: call.id, content: JSON.stringify(result) };
    }));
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

export async function chatWithOpenAiCompatible(
  config: AiProviderConfig,
  instructions: string,
  history: AiChatMessage[],
  tools: AiToolDefinition[],
  executeTool: AiToolExecutor,
  fetcher: typeof fetch = fetch,
): Promise<AiChatResult> {
  if (!config.apiUrl) throw new AiChatError("AI_PROVIDER_ERROR", "El endpoint del proveedor de IA no está configurado.");
  const messages: JsonObject[] = [
    { role: "system", content: instructions },
    ...history.map((message) => ({ role: message.role, content: message.content })),
  ];
  const toolsUsed: string[] = [];

  for (let round = 0; round < config.maxToolRounds; round += 1) {
    const body = await requestProvider(fetcher, config.apiUrl, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${config.apiKey}` },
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

    messages.push(message);
    const results = await Promise.all(calls.map(async (call) => {
      toolsUsed.push(call.name);
      const result = await executeTool(call.name, call.arguments);
      return { role: "tool", tool_call_id: call.id, name: call.name, content: JSON.stringify(result) };
    }));
    messages.push(...results);
  }

  throw new AiChatError("AI_TOOL_LIMIT", "La consulta requiere demasiados pasos. Intenta formular una pregunta más concreta.", 422);
}
