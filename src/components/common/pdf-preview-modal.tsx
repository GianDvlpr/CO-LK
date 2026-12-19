"use client";

import { DownloadOutlined } from "@ant-design/icons";
import { Button, Space } from "antd";
import dynamic from "next/dynamic";
import { AppModal } from "@/components/common/app-modal";

const PdfViewer = dynamic(() => import("@/components/common/pdf-viewer"), {
  ssr: false,
  loading: () => <div className="pdf-preview-loading">Cargando visor…</div>,
});

export type PdfPreviewTarget = { title: string; downloadUrl: string };

function withInline(url: string) {
  return `${url}${url.includes("?") ? "&" : "?"}inline=1`;
}

export function PdfPreviewModal({ target, onClose }: { target: PdfPreviewTarget | null; onClose: () => void }) {
  const previewUrl = target ? withInline(target.downloadUrl) : "";
  return <AppModal
    open={Boolean(target)}
    onCancel={onClose}
    title={target?.title ?? "Vista previa del PDF"}
    className="pdf-preview-modal"
    width={980}
    autoFocus={false}
    destroyOnHidden
    footer={<Space>
      <Button onClick={onClose}>Cerrar</Button>
      <Button type="primary" icon={<DownloadOutlined />} href={target?.downloadUrl} onClick={onClose}>Descargar PDF</Button>
    </Space>}
  >
    {target ? <PdfViewer key={previewUrl} url={previewUrl} title={target.title} /> : null}
  </AppModal>;
}
