import { z } from "zod";

export const guideDriverDocumentTypes = [
  { value: "1", label: "DNI" },
  { value: "4", label: "Carné de extranjería" },
  { value: "7", label: "Pasaporte" },
  { value: "6", label: "RUC" },
];

const requiredText = (max: number, label: string) => z.string().trim().min(1, `Ingresa ${label}.`).max(max);
const optionalText = (max: number) => z.string().trim().max(max).nullish().transform((value) => value || null);

export const guideTransportSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("vehicle"),
    id: z.uuid().optional(),
    active: z.boolean(),
    plate: z.string().trim().max(25).transform((value) => value.toUpperCase().replace(/[\s-]/g, ""))
      .pipe(z.string().regex(/^[A-Z0-9]{4,12}$/, "Ingresa una placa válida.")),
    description: optionalText(120),
    circulationCertificate: optionalText(30),
  }),
  z.object({
    kind: z.literal("driver"),
    id: z.uuid().optional(),
    active: z.boolean(),
    documentType: z.enum(["1", "4", "7", "6"], { error: "Selecciona un tipo de documento válido." }),
    documentNumber: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{1,20}$/, "Ingresa un número de documento válido."),
    names: requiredText(100, "los nombres"),
    surnames: requiredText(100, "los apellidos"),
    license: requiredText(30, "la licencia").toUpperCase(),
  }).superRefine(({ documentType, documentNumber }, context) => {
    if ((documentType === "1" && !/^\d{8}$/.test(documentNumber)) || (documentType === "6" && !/^\d{11}$/.test(documentNumber))) {
      context.addIssue({ code: "custom", path: ["documentNumber"], message: "El número de documento no corresponde al tipo seleccionado." });
    }
  }),
]);

export type GuideVehicleOption = { id: string; plate: string; description: string | null; circulationCertificate: string | null; active: boolean };
export type GuideDriverOption = { id: string; documentType: string; documentNumber: string; names: string; surnames: string; license: string; active: boolean };
export type GuideTransportCatalog = { vehicles: GuideVehicleOption[]; drivers: GuideDriverOption[] };
