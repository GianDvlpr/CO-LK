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
import type { AiChatMessage, AiProvider } from "@/modules/ai-chat/domain/types";

type DisplayMessage = AiChatMessage & { id: string };
export type ProviderAvailability = Record<AiProvider, boolean>;

async function requestAnswer(provider: AiProvider, messages: AiChatMessage[]) {
  const response = await fetch("/api/v1/ai-chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ provider, messages }),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error?.message ?? "No se pudo consultar al asistente.");
  return payload.data as { answer: string; toolsUsed: string[] };
}

function useAiConversation(availableProviders: ProviderAvailability) {
  const initialProvider: AiProvider = availableProviders.openai ? "openai" : "anthropic";
  const [provider, setProvider] = useState<AiProvider>(initialProvider);
  const [messages, setMessages] = useState<DisplayMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const configured = availableProviders.openai || availableProviders.anthropic;
  const providerLabel = provider === "openai" ? "OpenAI / ChatGPT" : "Anthropic / Claude";
  const apiMessages = useMemo(() => messages.map(({ role, content }) => ({ role, content })), [messages]);

  const reset = () => {
    setMessages([]);
    setDraft("");
  };

  const changeProvider = (value: AiProvider) => {
    setProvider(value);
    reset();
  };

  const send = async () => {
    const content = draft.trim();
    if (!content || loading || !configured) return;
    const userMessage: DisplayMessage = { id: crypto.randomUUID(), role: "user", content };
    const nextMessages = [...apiMessages, { role: "user" as const, content }].slice(-12);
    setMessages((current) => [...current, userMessage]);
    setDraft("");
    setLoading(true);
    try {
      const result = await requestAnswer(provider, nextMessages);
      setMessages((current) => [
        ...current,
        { id: crypto.randomUUID(), role: "assistant", content: result.answer },
      ]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo consultar al asistente.");
    } finally {
      setLoading(false);
    }
  };

  return {
    changeProvider,
    configured,
    draft,
    loading,
    messages,
    provider,
    providerLabel,
    reset,
    send,
    setDraft,
  };
}

type Conversation = ReturnType<typeof useAiConversation>;

function ProviderSelect({
  availableProviders,
  conversation,
  compact = false,
}: {
  availableProviders: ProviderAvailability;
  conversation: Conversation;
  compact?: boolean;
}) {
  return <Select<AiProvider>
    aria-label="Proveedor de inteligencia artificial"
    value={conversation.provider}
    onChange={conversation.changeProvider}
    size={compact ? "small" : "middle"}
    className={compact ? "ai-chat-provider-select" : undefined}
    style={compact ? undefined : { minWidth: 210 }}
    options={[
      { value: "openai", label: "OpenAI / ChatGPT", disabled: !availableProviders.openai },
      { value: "anthropic", label: "Anthropic / Claude", disabled: !availableProviders.anthropic },
    ]}
  />;
}

function ConversationMessages({ conversation, compact = false }: { conversation: Conversation; compact?: boolean }) {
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
        <Typography.Text type="secondary">
          Prueba: “¿Cuánto vendimos este mes?” o “¿Qué guías transportista están pendientes?”
        </Typography.Text>
      </Space>}
    /> : null}
    {conversation.messages.map((message) => <div
      className={`ai-chat-message ai-chat-message-${message.role}`}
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

export function AiAssistantWorkspace({ availableProviders }: { availableProviders: ProviderAvailability }) {
  const conversation = useAiConversation(availableProviders);

  return <div className="ai-assistant-page">
    <div className="page-heading">
      <ModuleHeadingIntro title="Asistente IA" eyebrow="Comercial" description="Consulta ventas, facturas, boletas y guías con acceso de solo lectura." />
      <Space wrap className="module-actions">
        <ProviderSelect availableProviders={availableProviders} conversation={conversation} />
        <Button icon={<DeleteOutlined />} disabled={!conversation.messages.length || conversation.loading} onClick={conversation.reset}>
          Nueva conversación
        </Button>
      </Space>
    </div>

    {!conversation.configured ? <Alert type="warning" showIcon message="El asistente todavía no está configurado" description="Agrega OPENAI_API_KEY o ANTHROPIC_API_KEY en las variables privadas del servidor. Las claves nunca se envían al navegador." /> : null}
    <Alert className="ai-assistant-notice" type="info" showIcon message="Datos y documentación, en modo de solo lectura" description="El asistente consulta registros autorizados y documentación funcional con fuentes. Envía al proveedor seleccionado únicamente el contexto necesario para responder. Verifica los importes y estados críticos antes de tomar una decisión." />

    <Card className="section-card ai-chat-card" title={<Space><RobotOutlined />Conversación<Tag>{conversation.providerLabel}</Tag></Space>}>
      <ConversationMessages conversation={conversation} />
      <ChatComposer conversation={conversation} />
    </Card>
  </div>;
}

export function AiAssistantWidget({ availableProviders }: { availableProviders: ProviderAvailability }) {
  const [open, setOpen] = useState(false);
  const conversation = useAiConversation(availableProviders);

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
      onClick={() => setOpen(true)}
    >
      <RobotOutlined aria-hidden />
      <span>Asistente IA</span>
    </button>;
  }

  return <aside id="ai-chat-widget" className="ai-chat-widget" aria-label="Asistente IA">
    <div className="ai-chat-widget-header">
      <div className="ai-chat-widget-title">
        <span className="ai-chat-widget-logo"><RobotOutlined /></span>
        <span><strong>Asistente IA</strong><small>Consultas en modo lectura</small></span>
      </div>
      <Space size={2}>
        <Tooltip title="Nueva conversación">
          <Button
            type="text"
            icon={<DeleteOutlined />}
            aria-label="Nueva conversación"
            disabled={!conversation.messages.length || conversation.loading}
            onClick={conversation.reset}
          />
        </Tooltip>
        <Tooltip title="Cerrar">
          <Button type="text" icon={<CloseOutlined />} aria-label="Cerrar asistente IA" onClick={() => setOpen(false)} />
        </Tooltip>
      </Space>
    </div>

    <div className="ai-chat-widget-toolbar">
      <ProviderSelect availableProviders={availableProviders} conversation={conversation} compact />
      <Tag color="green">Solo lectura</Tag>
    </div>

    {!conversation.configured ? <Alert
      className="ai-chat-widget-alert"
      type="warning"
      showIcon
      message="Configura OpenAI o Claude para comenzar."
    /> : null}

    <ConversationMessages conversation={conversation} compact />
    <ChatComposer conversation={conversation} compact />
    <div className="ai-chat-widget-footnote">Puede consultar datos autorizados y documentación funcional.</div>
  </aside>;
}
