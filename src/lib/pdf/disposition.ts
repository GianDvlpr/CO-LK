export function pdfContentDisposition(request: Request, filename: string) {
  const inline = new URL(request.url).searchParams.get("inline") === "1";
  return `${inline ? "inline" : "attachment"}; filename="${filename}"`;
}
