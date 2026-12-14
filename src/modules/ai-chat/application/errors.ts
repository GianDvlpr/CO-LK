export class AiChatError extends Error {
  constructor(
    public readonly code: "AI_PROVIDER_NOT_CONFIGURED" | "AI_PROVIDER_FORBIDDEN" | "AI_PROVIDER_ERROR" | "AI_TOOL_ERROR" | "AI_TOOL_FORBIDDEN" | "AI_EMPTY_RESPONSE" | "AI_TOOL_LIMIT" | "AI_RATE_LIMITED",
    message: string,
    public readonly status = 502,
  ) {
    super(message);
    this.name = "AiChatError";
  }
}
