"use client";

import { LeftOutlined, PrinterOutlined, RightOutlined, ZoomInOutlined, ZoomOutOutlined } from "@ant-design/icons";
import { Alert, Button, Spin, Tooltip } from "antd";
import { useEffect, useRef, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";

pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();

const MIN_SCALE = 0.6;
const MAX_SCALE = 2;
const SCALE_STEP = 0.2;

export default function PdfViewer({ url, title }: { url: string; title: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [pageCount, setPageCount] = useState(0);
  const [pageNumber, setPageNumber] = useState(1);
  const [scale, setScale] = useState(1);
  const [baseWidth, setBaseWidth] = useState(720);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const update = () => setBaseWidth(Math.max(240, Math.min(element.clientWidth - 28, 860)));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const changeScale = (delta: number) => setScale((current) => Math.round(Math.min(MAX_SCALE, Math.max(MIN_SCALE, current + delta)) * 10) / 10);

  return <div className="pdf-preview-viewer">
    <div className="pdf-preview-toolbar">
      <div className="pdf-preview-pager">
        <Tooltip title="Página anterior"><Button size="small" icon={<LeftOutlined />} aria-label="Página anterior" disabled={pageNumber <= 1} onClick={() => setPageNumber((page) => Math.max(1, page - 1))} /></Tooltip>
        <span>Página {pageCount ? pageNumber : "—"} de {pageCount || "—"}</span>
        <Tooltip title="Página siguiente"><Button size="small" icon={<RightOutlined />} aria-label="Página siguiente" disabled={!pageCount || pageNumber >= pageCount} onClick={() => setPageNumber((page) => Math.min(pageCount, page + 1))} /></Tooltip>
      </div>
      <div className="pdf-preview-zoom">
        <Tooltip title="Reducir"><Button size="small" icon={<ZoomOutOutlined />} aria-label="Reducir zoom" disabled={scale <= MIN_SCALE} onClick={() => changeScale(-SCALE_STEP)} /></Tooltip>
        <span>{Math.round(scale * 100)}%</span>
        <Tooltip title="Ampliar"><Button size="small" icon={<ZoomInOutlined />} aria-label="Ampliar zoom" disabled={scale >= MAX_SCALE} onClick={() => changeScale(SCALE_STEP)} /></Tooltip>
        <Button size="small" icon={<PrinterOutlined />} href={url} target="_blank" rel="noreferrer">Imprimir</Button>
      </div>
    </div>
    <div ref={containerRef} className="pdf-preview-scroll">
      <Document
        file={url}
        onLoadSuccess={({ numPages }) => { setPageCount(numPages); setPageNumber(1); }}
        onLoadError={() => setPageCount(0)}
        loading={<div className="pdf-preview-loading"><Spin size="small" /> Cargando PDF…</div>}
        error={<div className="pdf-preview-error"><Alert type="error" showIcon message="No se pudo mostrar el PDF." description="Puedes descargarlo directamente con el botón inferior." /></div>}
      >
        <div className="pdf-preview-page">
          <Page pageNumber={pageNumber} width={Math.round(baseWidth * scale)} renderTextLayer={false} renderAnnotationLayer={false} loading="" aria-label={`${title} · página ${pageNumber}`} />
        </div>
      </Document>
    </div>
  </div>;
}
