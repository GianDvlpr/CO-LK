"use client";

import { DeleteOutlined, RobotOutlined, SendOutlined, UserOutlined } from "@ant-design/icons";
import { Alert, Avatar, Button, Card, Empty, Input, Select, Space, Spin, Tag, Typography } from "antd";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ModuleHeadingIntro } from "@/components/common/module-heading-intro";
import type { AiChatMessage, AiProvider } from "@/modules/ai-chat/domain/types";

type DisplayMessage = AiChatMessage & { id: string };
type ProviderAvailability = Record<AiProvider, boolean>;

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

export function AiAssistantWorkspace({ availableProviders }: { availableProviders: ProviderAvailability }) {
  const initialProvider: AiProvider = availableProviders.openai ? "openai" : "anthropic";
  const [provider, setProvider] = useState<AiProvider>(initialProvider);
  const [messages, setMessages] = useState<DisplayMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const configured = availableProviders.openai || availableProviders.anthropic;
  const providerLabel = provider === "openai" ? "OpenAI / ChatGPT" : "Anthropic / Claude";
  const apiMessages = useMemo(() => messages.map(({ role, content }) => ({ role, content })), [messages]);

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
      setMessages((current) => [...current, { id: crypto.randomUUID(), role: "assistant", content: result.answer }]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo consultar al asistente.");
    } finally {
      setLoading(false);
    }
  };

  return <div className="ai-assistant-page">
    <div className="page-heading">
      <ModuleHeadingIntro title="Asistente IA" eyebrow="Comercial" description="Consulta ventas, facturas, boletas y guías con acceso de solo lectura." />
      <Space wrap className="module-actions">
        <Select<AiProvider>
          aria-label="Proveedor de inteligencia artificial"
          value={provider}
          onChange={(value) => { setProvider(value); setMessages([]); }}
          style={{ minWidth: 210 }}
          options={[
            { value: "openai", label: "OpenAI / ChatGPT", disabled: !availableProviders.openai },
            { value: "anthropic", label: "Anthropic / Claude", disabled: !availableProviders.anthropic },
          ]}
        />
        <Button icon={<DeleteOutlined />} disabled={!messages.length || loading} onClick={() => setMessages([])}>Nueva conversación</Button>
      </Space>
    </div>

    {!configured ? <Alert type="warning" showIcon message="El asistente todavía no está configurado" description="Agrega OPENAI_API_KEY o ANTHROPIC_API_KEY en las variables privadas del servidor. Las claves nunca se envían al navegador." /> : null}
    <Alert className="ai-assistant-notice" type="info" showIcon message="Datos y documentación, en modo de solo lectura" description="El asistente consulta registros autorizados y documentación funcional con fuentes. Envía al proveedor seleccionado únicamente el contexto necesario para responder. Verifica los importes y estados críticos antes de tomar una decisión." />

    <Card className="section-card ai-chat-card" title={<Space><RobotOutlined />Conversación<Tag>{providerLabel}</Tag></Space>}>
      <div className="ai-chat-messages" aria-live="polite">
        {!messages.length ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={<Space direction="vertical" size={4}><Typography.Text strong>¿Qué deseas consultar?</Typography.Text><Typography.Text type="secondary">Prueba: “¿Cuánto vendimos este mes?”, “¿Cómo se registra una venta?” o “¿Qué guías transportista están pendientes?”</Typography.Text></Space>} /> : null}
        {messages.map((message) => <div className={`ai-chat-message ai-chat-message-${message.role}`} key={message.id}>
          <Avatar icon={message.role === "user" ? <UserOutlined /> : <RobotOutlined />} />
          <div className="ai-chat-bubble">
            <Typography.Text strong>{message.role === "user" ? "Tú" : providerLabel}</Typography.Text>
            <Typography.Paragraph>{message.content}</Typography.Paragraph>
          </div>
        </div>)}
        {loading ? <div className="ai-chat-message ai-chat-message-assistant"><Avatar icon={<RobotOutlined />} /><div className="ai-chat-bubble"><Spin size="small" /> <Typography.Text type="secondary">Consultando información autorizada…</Typography.Text></div></div> : null}
      </div>
      <div className="ai-chat-composer">
        <Input.TextArea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onPressEnter={(event) => {
            if (!event.shiftKey) {
              event.preventDefault();
              void send();
            }
          }}
          placeholder="Pregunta por ventas, facturas, boletas, notas o guías…"
          autoSize={{ minRows: 2, maxRows: 6 }}
          maxLength={4_000}
          disabled={!configured || loading}
        />
        <Button type="primary" icon={<SendOutlined />} onClick={() => void send()} loading={loading} disabled={!draft.trim() || !configured}>Enviar</Button>
      </div>
    </Card>
  </div>;
}
