"use client";

import { LockOutlined, UserOutlined } from "@ant-design/icons";
import { Alert, Button, Form, Input } from "antd";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ThemeToggle } from "@/components/common/theme-toggle";
import { BrandIdentity } from "@/components/common/brand-identity";
import { useUiStore } from "@/stores/ui-store";

type LoginValues = {
  username: string;
  password: string;
};

export function LoginCard() {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string>();
  const activateUserTheme = useUiStore((state) => state.activateUserTheme);

  async function handleSubmit(values: LoginValues) {
    setSubmitting(true);
    setError(undefined);
    try {
      const response = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(values),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error?.message ?? "No se pudo iniciar sesión.");
      if (payload.data?.id && payload.data?.themeMode && payload.data?.themePalette) {
        activateUserTheme(payload.data.id, { mode: payload.data.themeMode, palette: payload.data.themePalette });
      }
      toast.success("Sesión iniciada.");
      router.replace(payload.data?.mustChangePassword ? "/change-password" : "/dashboard");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo iniciar sesión.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="login-card">
      <div className="login-mobile-brand"><BrandIdentity subtitle="Gestión operativa" priority /></div>
      <div className="login-theme-toggle"><ThemeToggle /></div>
      <span className="login-kicker">Acceso seguro</span>
      <h2>Bienvenido</h2>
      <p>Ingresa tus credenciales para acceder al centro de operaciones.</p>
      {error ? <Alert showIcon type="error" message={error} style={{ marginBottom: 16 }} /> : null}
      <Form<LoginValues>
        layout="vertical"
        onFinish={handleSubmit}
      >
        <Form.Item
          label="Usuario"
          name="username"
          rules={[{ required: true, message: "Ingresa tu usuario" }]}
        >
          <Input size="large" prefix={<UserOutlined />} placeholder="Usuario" autoComplete="username" autoFocus />
        </Form.Item>
        <Form.Item
          label="Contraseña"
          name="password"
          rules={[{ required: true, message: "Ingresa tu contraseña" }]}
        >
          <Input.Password size="large" prefix={<LockOutlined />} placeholder="••••••••••••" autoComplete="current-password" />
        </Form.Item>
        <Button type="primary" htmlType="submit" size="large" block loading={submitting}>
          Ingresar
        </Button>
      </Form>
      <p className="login-session-note">Las sesiones se cierran automáticamente a las 8 horas.</p>
    </div>
  );
}
