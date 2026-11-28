import { createHash } from "node:crypto";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const outputPath = path.join(root, "src", "modules", "ai-chat", "generated", "knowledge-index.json");
const sources = [
  { source: "docs/ai/DOMAIN_RULES.md", title: "Reglas vigentes del negocio", priority: 3 },
  { source: "docs/implementation-status.md", title: "Estado de implementación", priority: 3 },
  { source: "docs/ELECTRONIC_BILLING.md", title: "Facturación electrónica SUNAT", priority: 3 },
  { source: "docs/security/authentication-and-rbac.md", title: "Autenticación y RBAC", priority: 2 },
  { source: "docs/excel/campos-importacion-y-reportes.md", title: "Campos de importación y reportes Excel", priority: 2 },
  { source: "docs/integrations/sunat-ruc.md", title: "Integración de consultas SUNAT", priority: 2 },
  { source: "docs/architecture/0001-modular-monolith.md", title: "Arquitectura de monolito modular", priority: 1 },
];

function splitLongText(text, maxLength) {
  if (text.length <= maxLength) return [text];
  const pieces = [];
  let remaining = text;
  while (remaining.length > maxLength) {
    const candidate = remaining.slice(0, maxLength);
    const cut = Math.max(candidate.lastIndexOf(". "), candidate.lastIndexOf("\n"), candidate.lastIndexOf(" "));
    const index = cut > maxLength * 0.55 ? cut + 1 : maxLength;
    pieces.push(remaining.slice(0, index).trim());
    remaining = remaining.slice(index).trim();
  }
  if (remaining) pieces.push(remaining);
  return pieces;
}

function chunksForSection(section, maxLength = 1_800) {
  const paragraphs = section.content.split(/\n{2,}/).map((value) => value.trim()).filter(Boolean)
    .flatMap((value) => splitLongText(value, maxLength));
  const chunks = [];
  let current = "";
  for (const paragraph of paragraphs) {
    const next = current ? `${current}\n\n${paragraph}` : paragraph;
    if (next.length > maxLength && current) {
      chunks.push(current);
      current = paragraph;
    } else {
      current = next;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function markdownSections(markdown) {
  const sections = [];
  const headingPath = [];
  let currentHeading = "Introducción";
  let content = [];
  const flush = () => {
    const value = content.join("\n").trim();
    if (value) sections.push({ heading: currentHeading, content: value });
    content = [];
  };
  for (const line of markdown.replaceAll("\r\n", "\n").split("\n")) {
    const match = /^(#{1,4})\s+(.+?)\s*$/.exec(line);
    if (!match) {
      content.push(line);
      continue;
    }
    flush();
    const level = match[1].length;
    headingPath.splice(level - 1);
    headingPath[level - 1] = match[2].trim();
    currentHeading = headingPath.filter(Boolean).join(" > ");
  }
  flush();
  return sections;
}

const index = [];
for (const source of sources) {
  const markdown = await readFile(path.join(root, source.source), "utf8");
  for (const section of markdownSections(markdown)) {
    for (const [position, content] of chunksForSection(section).entries()) {
      index.push({
        id: createHash("sha256").update(`${source.source}:${section.heading}:${position}:${content}`).digest("hex").slice(0, 20),
        source: source.source,
        title: source.title,
        heading: section.heading,
        content,
        priority: source.priority,
      });
    }
  }
}

await mkdir(path.dirname(outputPath), { recursive: true });
await writeFile(outputPath, `${JSON.stringify(index, null, 2)}\n`, "utf8");
console.log(`Índice funcional generado: ${index.length} fragmentos.`);
