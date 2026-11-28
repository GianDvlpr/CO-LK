export type AiProvider = "openai" | "anthropic";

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
};
