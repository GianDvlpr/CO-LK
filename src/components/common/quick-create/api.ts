export async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(payload?.error?.message ?? "No se pudo completar la operación.");
  if (!payload || typeof payload !== "object" || !("data" in payload)) {
    throw new Error("El servidor devolvió una respuesta inválida.");
  }
  return payload.data;
}
