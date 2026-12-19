"use client";

import { DownloadOutlined } from "@ant-design/icons";
import { Button, Space } from "antd";
import { AppModal } from "@/components/common/app-modal";

export type PdfPreviewTarget = { title: string; downloadUrl: string };

function withInline(url: string) {
  return `${url}${url.includes("?") ? "&" : "?"}inline=1`;
}

export function PdfPreviewModal({ target, onClose }: { target: PdfPreviewTarget | null; onClose: () => void }) {
  return <AppModal
    open={Boolean(target)}
    onCancel={onClose}
    title={target?.title ?? "Vista previa del PDF"}
    className="pdf-preview-modal"
    width={960}
    autoFocus={false}
    destroyOnHidden
    footer={<Space>
      <Button onClick={onClose}>Cerrar</Button>
      <Button type="primary" icon={<DownloadOutlined />} href={target?.downloadUrl} onClick={onClose}>Descargar PDF</Button>
    </Space>}
  >
    {target ? <iframe className="pdf-preview-frame" src={withInline(target.downloadUrl)} title={`Vista previa de ${target.title}`} /> : null}
  </AppModal>;
}
