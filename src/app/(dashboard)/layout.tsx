import { DashboardShell } from "@/components/common/dashboard-shell";
import { getCurrentUser } from "@/modules/auth/application/session-service";
import { AuthError } from "@/modules/auth/application/auth-errors";
import { getManagedAiModelOptions } from "@/modules/ai-chat/infrastructure/config";
import { prisma } from "@/lib/database/prisma";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const user = await getCurrentUser().catch((error: unknown) => {
    if (error instanceof AuthError) return null;
    throw error;
  });
  if (!user) redirect("/login");
  if (user.mustChangePassword) redirect("/change-password");
  const isSuperadmin = user.roles.includes("SUPERADMIN");
  return <DashboardShell
    user={user}
    availableAiModels={await getManagedAiModelOptions(prisma, user.companyId, isSuperadmin)}
  >
    {children}
  </DashboardShell>;
}
