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
          <h1>Del insumo al producto terminado.</h1>
          <p>
            Compras, almacén, recetas, producción y pedidos conectados por un
            kardex confiable y trazable.
          </p>
          <ol className="login-process" aria-label="Flujo de trabajo">
            <li>
              <span className="login-process-node" aria-hidden="true" />
              <div>
                <strong>Insumos</strong>
                <span>Compras y almacén valorizado</span>
              </div>
            </li>
            <li>
              <span className="login-process-node" aria-hidden="true" />
              <div>
                <strong>Kardex trazable</strong>
                <span>Cada movimiento con origen y costo</span>
              </div>
            </li>
            <li>
              <span className="login-process-node" aria-hidden="true" />
              <div>
                <strong>Producto terminado</strong>
                <span>Producción, pedidos y despacho</span>
              </div>
            </li>
          </ol>
        </div>
        <span className="login-footnote">Plataforma interna · Lima, Perú</span>
      </section>
      <section className="login-panel">
        <LoginCard />
      </section>
    </main>
  );
}
