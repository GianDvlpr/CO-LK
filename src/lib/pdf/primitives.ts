import type { PDFFont, PDFPage } from "pdf-lib";
import { sanitizeWinAnsi } from "@/lib/pdf/winansi";
import { A4, hairline, muted, ochre, paper, petrol, type PdfColor } from "@/lib/pdf/theme";

export type Align = "left" | "right" | "center";

export function fit(font: PDFFont, text: string, size: number, width: number) {
  const safe = sanitizeWinAnsi(text);
  if (font.widthOfTextAtSize(safe, size) <= width) return safe;
  let value = safe;
  while (value.length > 1 && font.widthOfTextAtSize(`${value}…`, size) > width) value = value.slice(0, -1);
  return `${value}…`;
}

export function wrapText(font: PDFFont, text: string, size: number, width: number, maxLines: number) {
  const safe = sanitizeWinAnsi(text).replace(/\s+/g, " ").trim();
  if (!safe) return [""];
  const lines: string[] = [];
  let current = "";
  const flush = () => {
    if (current) {
      lines.push(current);
      current = "";
    }
  };
  for (const word of safe.split(" ")) {
    if (font.widthOfTextAtSize(current ? `${current} ${word}` : word, size) <= width) {
      current = current ? `${current} ${word}` : word;
      continue;
    }
    flush();
    if (font.widthOfTextAtSize(word, size) <= width) {
      current = word;
      continue;
    }
    let chunk = "";
    for (const char of word) {
      if (chunk && font.widthOfTextAtSize(`${chunk}${char}`, size) > width) {
        lines.push(chunk);
        chunk = char;
      } else {
        chunk += char;
      }
    }
    current = chunk;
  }
  flush();
  if (lines.length <= maxLines) return lines;
  const visible = lines.slice(0, maxLines);
  let last = visible[maxLines - 1] ?? "";
  while (last.length > 1 && font.widthOfTextAtSize(`${last}…`, size) > width) last = last.slice(0, -1);
  visible[maxLines - 1] = `${last}…`;
  return visible;
}

export function balancedTwoLines(font: PDFFont, text: string, size: number, width: number) {
  const safe = sanitizeWinAnsi(text).replace(/\s+/g, " ").trim();
  const words = safe.split(" ");
  if (words.length >= 3) {
    let best: [string, string] | null = null;
    let bestScore = Number.POSITIVE_INFINITY;
    for (let index = 1; index < words.length; index += 1) {
      const first = words.slice(0, index).join(" ");
      const second = words.slice(index).join(" ");
      const firstWidth = font.widthOfTextAtSize(first, size);
      const secondWidth = font.widthOfTextAtSize(second, size);
      if (firstWidth > width || secondWidth > width) continue;
      const score = Math.max(firstWidth, secondWidth);
      if (score < bestScore) {
        bestScore = score;
        best = [first, second];
      }
    }
    if (best) return best;
  }
  return wrapText(font, safe, size, width, 2);
}

export function drawText(page: PDFPage, font: PDFFont, value: string, options: { x: number; y: number; size: number; color: PdfColor; align?: Align; maxWidth?: number }) {
  const text = options.maxWidth !== undefined ? fit(font, value, options.size, options.maxWidth) : sanitizeWinAnsi(value);
  const textWidth = font.widthOfTextAtSize(text, options.size);
  const x = options.align === "right" ? options.x - textWidth : options.align === "center" ? options.x - textWidth / 2 : options.x;
  page.drawText(text, { x, y: options.y, size: options.size, font, color: options.color });
}

export function drawRule(page: PDFPage, y: number, x1 = 40, x2 = A4[0] - 40, color: PdfColor = hairline, thickness = 0.6) {
  page.drawLine({ start: { x: x1, y }, end: { x: x2, y }, thickness, color });
}

export function drawPageBackground(page: PDFPage, size: [number, number]) {
  page.drawRectangle({ x: 0, y: 0, width: size[0], height: size[1], color: paper });
  page.drawRectangle({ x: 0, y: size[1] - 3, width: size[0], height: 3, color: petrol });
  page.drawRectangle({ x: 0, y: size[1] - 3, width: 64, height: 3, color: ochre });
}

export function drawFooter(page: PDFPage, font: PDFFont, options: { leftText: string; pageNumber: number; totalPages: number; left: number; right: number; ruleY?: number; textY?: number }) {
  const ruleY = options.ruleY ?? 34;
  const textY = options.textY ?? 22;
  drawRule(page, ruleY, options.left, options.right);
  drawText(page, font, options.leftText, { x: options.left, y: textY, size: 7.2, color: muted, maxWidth: options.right - options.left - 90 });
  drawText(page, font, `Página ${options.pageNumber} de ${options.totalPages}`, { x: options.right, y: textY, size: 7.2, color: muted, align: "right" });
}
