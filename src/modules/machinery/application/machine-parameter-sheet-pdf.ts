import { PDFDocument, StandardFonts, type PDFPage } from "pdf-lib";
import { balancedTwoLines, drawFooter, drawPageBackground, drawRule, drawText, wrapText } from "@/lib/pdf/primitives";
import { A4, hairline, ink, muted, ochre, ochreSoft, petrol, surface, white } from "@/lib/pdf/theme";

const margin = 32;
const contentBottom = 52;

const configurationLabels: Record<string, string> = {
  STATIC_INJECTOR: "Inyectora estática",
  ROTARY_INJECTOR: "Inyectora rotativa",
  CUSTOM: "Configuración personalizada",
};
const scopeLabels: Record<string, string> = { GENERAL: "General", STATION: "Estación", INJECTOR: "Inyector / canal", TEMPERATURE: "Temperatura" };
const date = new Intl.DateTimeFormat("es-PE", { dateStyle: "short", timeStyle: "short" });

export type MachineParameterSheetDocumentData = {
  revision: number;
  name: string;
  configurationType: string;
  application: string | null;
  material: string | null;
  notes: string | null;
  createdAt: Date;
  machine: { code: string; name: string; company: { name: string } };
  createdBy: { name: string; username: string };
  parameters: { scope: string; station: string | null; channel: string | null; groupName: string; parameter: string; value: string; unit: string | null; notes: string | null }[];
};

const columns = [210, 80, 50, 157.28, 34];

export async function buildMachineParameterSheetPdf(sheet: MachineParameterSheetDocumentData) {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const width = A4[0] - margin * 2;
  const right = margin + width;
  const revision = `REV. ${String(sheet.revision).padStart(2, "0")}`;
  const pages: PDFPage[] = [];
  let page!: PDFPage;
  let top = 0;

  const drawRevisionBadge = (y: number) => {
    const size = 8;
    const badgeWidth = bold.widthOfTextAtSize(revision, size) + 16;
    page.drawRectangle({ x: right - badgeWidth, y, width: badgeWidth, height: 16, color: ochreSoft, borderColor: ochre, borderWidth: 0.7 });
    drawText(page, bold, revision, { x: right - badgeWidth + 8, y: y + 5.5, size, color: petrol });
  };

  const drawHeader = (continuation = false) => {
    const headerTop = A4[1] - 26;
    if (continuation) {
      drawText(page, bold, "Ficha de configuración de máquina · Continuación", { x: margin, y: headerTop - 13, size: 8.5, color: petrol, maxWidth: width - 90 });
      drawRevisionBadge(headerTop - 22);
      drawRule(page, headerTop - 28, margin, right, hairline, 0.8);
      top = headerTop - 38;
      return;
    }
    const brandWidth = width - 120;
    const companyLines = balancedTwoLines(bold, sheet.machine.company.name, 12.5, brandWidth);
    const nameStart = headerTop - 15;
    companyLines.forEach((line, index) => drawText(page, bold, line, { x: margin, y: nameStart - index * 13.5, size: 12.5, color: petrol }));
    const subtitleY = nameStart - companyLines.length * 13.5;
    drawText(page, font, "Ficha de configuración de máquina", { x: margin, y: subtitleY, size: 8.5, color: muted });
    drawRevisionBadge(headerTop - 33);
    const ruleY = subtitleY - 10;
    drawRule(page, ruleY, margin, right, hairline, 0.8);
    top = ruleY - 14;
  };

  const newPage = (continuation: boolean) => {
    page = document.addPage(A4);
    drawPageBackground(page, A4);
    pages.push(page);
    if (continuation) drawHeader(true);
  };

  const ensureSpace = (needed: number) => {
    if (top - needed < contentBottom) {
      newPage(true);
      return true;
    }
    return false;
  };

  newPage(false);
  drawHeader(false);

  const half = width / 2;
  const labelWidth = 100;
  const info: [string, string, string, string][] = [
    ["Máquina", `${sheet.machine.code} · ${sheet.machine.name}`, "Tipo de configuración", configurationLabels[sheet.configurationType] ?? sheet.configurationType],
    ["Ficha", sheet.name, "Aplicación / producto", sheet.application ?? "—"],
    ["Material", sheet.material ?? "—", "Fecha y responsable", `${date.format(sheet.createdAt)} · ${sheet.createdBy.name || sheet.createdBy.username}`],
  ];
  info.forEach(([leftLabel, leftValue, rightLabel, rightValue]) => {
    drawText(page, bold, leftLabel, { x: margin, y: top - 11, size: 7, color: muted, maxWidth: labelWidth - 6 });
    drawText(page, font, leftValue, { x: margin + labelWidth, y: top - 11, size: 8.5, color: ink, maxWidth: half - labelWidth - 10 });
    drawText(page, bold, rightLabel, { x: margin + half, y: top - 11, size: 7, color: muted, maxWidth: labelWidth - 6 });
    drawText(page, font, rightValue, { x: margin + half + labelWidth, y: top - 11, size: 8.5, color: ink, maxWidth: half - labelWidth });
    top -= 17;
  });
  top -= 5;
  drawRule(page, top, margin, right, hairline, 0.6);
  top -= 14;

  const groups = new Map<string, MachineParameterSheetDocumentData["parameters"]>();
  for (const parameter of sheet.parameters) {
    const key = [parameter.scope, parameter.station ?? "", parameter.channel ?? "", parameter.groupName].join("|");
    groups.set(key, [...(groups.get(key) ?? []), parameter]);
  }

  const drawTableHeader = () => {
    page.drawRectangle({ x: margin, y: top - 16, width, height: 16, color: surface });
    ["Parámetro", "Valor", "Unidad", "Observación", "Verificado"].forEach((label, index) => {
      const x = margin + columns.slice(0, index).reduce((sum, value) => sum + value, 0);
      const baseline = top - 11;
      if (index === 4) drawText(page, bold, label, { x: x + columns[index] / 2, y: baseline, size: 6.8, color: petrol, align: "center" });
      else drawText(page, bold, label, { x: x + 6, y: baseline, size: 6.8, color: petrol, maxWidth: columns[index] - 12 });
    });
    drawRule(page, top - 16, margin, right, hairline, 0.6);
    top -= 16;
  };

  const drawGroupBar = (context: string) => {
    page.drawRectangle({ x: margin, y: top - 18, width, height: 18, color: petrol });
    drawText(page, bold, context, { x: margin + 8, y: top - 12.5, size: 8, color: white, maxWidth: width - 16 });
    top -= 18;
  };

  const drawGroup = (context: string, parameters: MachineParameterSheetDocumentData["parameters"], first: boolean) => {
    if (!first && top - 18 - 16 - 16 < contentBottom) newPage(true);
    drawGroupBar(context);
    drawTableHeader();
    for (const parameter of parameters) {
      if (top - 16 < contentBottom) {
        newPage(true);
        drawGroupBar(context);
        drawTableHeader();
      }
      const values = [parameter.parameter, parameter.value, parameter.unit ?? "—", parameter.notes ?? ""];
      const baseline = top - 11.5;
      values.forEach((value, index) => {
        const x = margin + columns.slice(0, index).reduce((sum, current) => sum + current, 0);
        if (index === 1) drawText(page, bold, value, { x: x + 6, y: baseline, size: 7.6, color: petrol, maxWidth: columns[index] - 12 });
        else drawText(page, font, value, { x: x + 6, y: baseline, size: index === 3 ? 7 : 7.2, color: index === 3 ? muted : ink, maxWidth: columns[index] - 12 });
      });
      const verifyX = margin + columns.slice(0, 4).reduce((sum, current) => sum + current, 0);
      page.drawRectangle({ x: verifyX + (columns[4] - 8) / 2, y: top - 12, width: 8, height: 8, color: white, borderColor: hairline, borderWidth: 0.6 });
      drawRule(page, top - 16, margin, right, hairline, 0.5);
      top -= 16;
    }
    top -= 10;
  };

  Array.from(groups.entries()).forEach(([, parameters], index) => {
    const firstParameter = parameters[0];
    const context = [scopeLabels[firstParameter.scope] ?? firstParameter.scope, firstParameter.station, firstParameter.channel, firstParameter.groupName].filter(Boolean).join(" · ");
    drawGroup(context, parameters, index === 0);
  });

  const noteLines = wrapText(font, sheet.notes || "Sin observaciones.", 8, width - 16, 3);
  const warning = "Verificar la identificación de la máquina, estación, material, molde y condiciones de seguridad antes de aplicar estos valores. Esta ficha reproduce parámetros registrados por la empresa; no reemplaza el manual del fabricante ni la capacitación autorizada.";
  const warningLines = wrapText(font, warning, 7, width, 6);
  const notesHeight = 46;
  ensureSpace(notesHeight + 12 + warningLines.length * 9);

  page.drawRectangle({ x: margin, y: top - notesHeight, width, height: notesHeight, color: white, borderColor: hairline, borderWidth: 0.6 });
  drawText(page, bold, "Observaciones generales", { x: margin + 8, y: top - 13, size: 7, color: muted });
  noteLines.forEach((line, index) => drawText(page, font, line, { x: margin + 8, y: top - 26 - index * 10, size: 8, color: ink }));
  top -= notesHeight + 12;
  warningLines.forEach((line, index) => drawText(page, font, line, { x: margin, y: top - index * 9, size: 7, color: muted }));

  pages.forEach((current, index) => {
    drawFooter(current, font, {
      leftText: `Ficha ${sheet.machine.code} · ${sheet.name}`,
      pageNumber: index + 1,
      totalPages: pages.length,
      left: margin,
      right,
    });
  });

  document.setTitle(`Ficha de parámetros ${sheet.machine.code} · ${revision}`);
  document.setAuthor("LK INNOVACION");
  return document.save();
}
