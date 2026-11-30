export type AiProvider = "openai" | "anthropic" | "deepseek" | "nvidia";

export type AiModelOption = {
  key: string;
  provider: AiProvider;
  model?: string;
  label: string;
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
};
