import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requirePermission: vi.fn(), getPdfPreferences: vi.fn() }));

vi.mock("@/lib/database/prisma", () => ({ prisma: {} }));
vi.mock("@/modules/auth/application/session-service", () => ({ requirePermission: mocks.requirePermission }));
vi.mock("@/modules/electronic-billing/application/electronic-document-service", () => ({ getPdfPreferences: mocks.getPdfPreferences }));

import { GET } from "@/app/api/v1/electronic-billing/pdf-preferences/route";
import { AuthError } from "@/modules/auth/application/auth-errors";

describe("GET /electronic-billing/pdf-preferences", () => {
  it("devuelve el diseño predeterminado de la empresa", async () => {
    mocks.requirePermission.mockResolvedValue({ companyId: "company-a" });
    mocks.getPdfPreferences.mockResolvedValue({ defaultDesign: "comercial" });

    const response = await GET();

    expect(response.status).toBe(200);
    expect((await response.json()).data).toEqual({ defaultDesign: "comercial" });
    expect(mocks.getPdfPreferences).toHaveBeenCalledWith({}, "company-a");
  });

  it("exige autenticación", async () => {
    mocks.requirePermission.mockRejectedValue(new AuthError("UNAUTHENTICATED", "Debes iniciar sesión.", 401));

    const response = await GET();

    expect(response.status).toBe(401);
  });
});
