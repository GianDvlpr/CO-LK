"use client";

import {
  CloseOutlined,
  DeleteOutlined,
  RobotOutlined,
  SendOutlined,
  UserOutlined,
} from "@ant-design/icons";
import { Alert, Avatar, Button, Card, Empty, Input, Select, Space, Spin, Tag, Tooltip, Typography } from "antd";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ModuleHeadingIntro } from "@/components/common/module-heading-intro";
import type { AiChatMessage, AiModelOption } from "@/modules/ai-chat/domain/types";

type DisplayMessage = AiChatMessage & { id: string; error?: boolean };

const suggestedQuestions = [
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
  return payload.data as { answer: string; toolsUsed: string[] };
}

function useAiConversation(availableModels: AiModelOption[]) {
  const [modelKey, setModelKey] = useState(availableModels[0]?.key ?? "");
  const [messages, setMessages] = useState<DisplayMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const selection = availableModels.find((model) => model.key === modelKey) ?? availableModels[0];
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
        { id: crypto.randomUUID(), role: "assistant", content: result.answer },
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

  return {
    changeModel,
    configured,
    draft,
    loading,
    messages,
    providerLabel,
    modelKey,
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
    ...(general.length ? [{ label: "Proveedores configurados", options: general.map((model) => ({ value: model.key, label: model.label })) }] : []),
    ...(nvidia.length ? [{ label: "NVIDIA Build · Experimental", options: nvidia.map((model) => ({ value: model.key, label: model.label })) }] : []),
  ];

  return <Select<string>
    aria-label="Modelo de inteligencia artificial"
    value={conversation.modelKey || undefined}
    onChange={conversation.changeModel}
    size={compact ? "small" : "middle"}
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
        <Typography.Text strong>{message.role === "user" ? "Tú" : conversation.providerLabel}</Typography.Text>
        <Typography.Paragraph>{message.content}</Typography.Paragraph>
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

function ChatComposer({ conversation, compact = false }: { conversation: Conversation; compact?: boolean }) {
  return <div className={`ai-chat-composer${compact ? " ai-chat-composer-compact" : ""}`}>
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
      placeholder="Pregunta por ventas, facturas, boletas, notas o guías…"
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
  </div>;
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
      <ModuleHeadingIntro title="Asistente IA" eyebrow="Comercial" description="Consulta ventas, facturas, boletas, documentos y guías." />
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

export function AiAssistantWidget({ availableModels }: { availableModels: AiModelOption[] }) {
  const [open, setOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<readonly string[]>(() => suggestedQuestions.slice(0, 2));
  const conversation = useAiConversation(availableModels);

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

  return <aside id="ai-chat-widget" className="ai-chat-widget" aria-label="Asistente IA">
    <div className="ai-chat-widget-header">
      <div className="ai-chat-widget-title">
        <span className="ai-chat-widget-logo"><RobotOutlined /></span>
        <span><strong>Asistente IA</strong><small>Ventas, documentos y guías</small></span>
      </div>
      <Space size={2}>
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
      <ModelSelect availableModels={availableModels} conversation={conversation} compact />
    </div>

    {!conversation.configured ? <Alert
      className="ai-chat-widget-alert"
      type="warning"
      showIcon
      message="Configura un proveedor de IA para comenzar."
    /> : null}

    <ConversationMessages conversation={conversation} suggestions={suggestions} compact />
    <ChatComposer conversation={conversation} compact />
    <div className="ai-chat-widget-footnote">Puede consultar datos autorizados y documentación funcional.</div>
  </aside>;
}
