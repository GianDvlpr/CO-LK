import { PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from "pdf-lib";

export async function pdfText(pdf: Uint8Array) {
  const document = await PDFDocument.load(pdf);
  const chunks: string[] = [];
  for (const [, object] of document.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream)) continue;
    if (object.dict.get(PDFName.of("Subtype")) === PDFName.of("Image")) continue;
    try {
      chunks.push(Buffer.from(decodePDFRawStream(object).decode()).toString("latin1"));
    } catch {
      continue;
    }
  }
  return chunks.join("\n");
}

export function containsText(streamText: string, value: string) {
  const hex = Buffer.from(value, "latin1").toString("hex").toLowerCase();
  return streamText.toLowerCase().includes(hex);
}
