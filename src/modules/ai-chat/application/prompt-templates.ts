export type AiPromptTemplateItem = {
  id: string;
  name: string;
  content: string;
  system: boolean;
  updatedAt?: string;
};

export const systemPromptTemplates: AiPromptTemplateItem[] = [
  {
    id: "system:quotation",
    name: "Cotización por tallas",
    content: "Necesito una cotización para {{cliente}} sobre la matriz {{matriz}}, en las tallas {{tallas}}, con precio {{tarifa}} y cantidades {{cantidades}}.",
    system: true,
  },
  {
    id: "system:order",
    name: "Pedido por tallas",
    content: "Necesito un pedido para {{cliente}} sobre la matriz {{matriz}}, en las tallas {{tallas}}, con precio {{tarifa}}, cantidades {{cantidades}} y atención {{atencion}}.",
    system: true,
  },
  {
    id: "system:production",
    name: "Orden de producción desde pedido",
    content: "Prepara una orden de producción para el pedido {{pedido}} de la matriz {{matriz}}.",
    system: true,
  },
  {
    id: "system:sale",
    name: "Venta desde pedido despachado",
    content: "Prepara una venta para el pedido despachado {{pedido}}, con documento {{documento}} y forma de pago {{forma_pago}}.",
    system: true,
  },
  {
    id: "system:invoice",
    name: "Factura desde venta",
    content: "Prepara la factura para la venta {{venta}}.",
    system: true,
  },
  {
    id: "system:sender-guide",
    name: "Guía remitente desde venta",
    content: "Prepara una guía remitente para la venta {{venta}}, con traslado el {{fecha_traslado}}, peso total {{peso_kg}} kg y transporte {{modalidad}}. Datos del transportista o del vehículo y conductor: {{transporte}}.",
    system: true,
  },
  {
    id: "system:carrier-guide",
    name: "Guía transportista desde venta",
    content: "Prepara una guía transportista para la venta {{venta}}, relacionada con la guía remitente {{guia_remitente}}, con traslado el {{fecha_traslado}}, peso total {{peso_kg}} kg. Vehículo y conductor: {{vehiculo_conductor}}.",
    system: true,
  },
];

export const promptTemplateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  content: z.string().trim().min(10).max(4_000),
});

export function promptTemplateVariables(content: string) {
  return [...new Set([...content.matchAll(/\{\{\s*([a-zA-Z0-9_áéíóúñÁÉÍÓÚÑ -]+?)\s*\}\}/g)].map((match) => match[1].trim()))];
}

export function fillPromptTemplate(content: string, values: Record<string, string>) {
  return content.replace(/\{\{\s*([a-zA-Z0-9_áéíóúñÁÉÍÓÚÑ -]+?)\s*\}\}/g, (_, variable: string) => values[variable.trim()]?.trim() ?? "");
}
import { z } from "zod";

