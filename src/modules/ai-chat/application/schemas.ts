import { z } from "zod";

export const aiChatMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(4_000),
});

export const aiChatRequestSchema = z.object({
  provider: z.enum(["openai", "anthropic", "deepseek", "nvidia"]),
  model: z.string().trim().min(1).max(120).optional(),
  messages: z.array(aiChatMessageSchema).min(1).max(12),
}).refine((value) => value.provider !== "nvidia" || Boolean(value.model), {
  message: "Debes seleccionar un modelo de NVIDIA.",
  path: ["model"],
}).refine((value) => value.messages.at(-1)?.role === "user", {
  message: "El último mensaje debe corresponder al usuario.",
  path: ["messages"],
}).refine((value) => value.messages.reduce((total, message) => total + message.content.length, 0) <= 16_000, {
  message: "La conversación excede el tamaño permitido.",
  path: ["messages"],
});

export type AiChatRequest = z.infer<typeof aiChatRequestSchema>;
