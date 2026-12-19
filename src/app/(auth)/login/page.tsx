import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginCard } from "@/components/auth/login-card";
import { AuthError } from "@/modules/auth/application/auth-errors";
import { getCurrentUser } from "@/modules/auth/application/session-service";
import { BrandIdentity } from "@/components/common/brand-identity";

export const metadata: Metadata = { title: "Iniciar sesión" };
export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const user = await getCurrentUser().catch((error: unknown) => {
    if (error instanceof AuthError) return null;
    throw error;
  });
  if (user) redirect(user.mustChangePassword ? "/change-password" : "/dashboard");

  return (
    <main className="login-page">
      <section className="login-visual">
        <BrandIdentity subtitle="Gestión operativa" priority />
        <div className="login-message">
          <h1>Suelas que sostienen tu producción.</h1>
          <p>
            Compuestos PVC, TR, PU, EVA y caucho controlados por un kardex
            confiable y trazable, desde la compra del insumo hasta la suela
            terminada.
          </p>
        </div>
        <span className="login-footnote">Plataforma interna · Lima, Perú</span>
      </section>
      <section className="login-panel">
        <LoginCard />
      </section>
    </main>
  );
}
