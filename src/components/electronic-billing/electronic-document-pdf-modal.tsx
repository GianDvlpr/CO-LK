"use client";

import { DownloadOutlined, EyeOutlined, PrinterOutlined } from "@ant-design/icons";
import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Modal, Select, Space, Spin, Typography } from "antd";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { BILLING_PDF_DESIGNS, BILLING_PDF_DESIGN_LABELS, BILLING_PDF_FORMATS, BILLING_PDF_FORMAT_LABELS, ELECTRONIC_KIND_LABELS, supportsBillingPdf } from "@/modules/electronic-billing/domain/pdf";
import type { BillingPdfDesign, BillingPdfFormat } from "@/modules/electronic-billing/domain/types";

const PdfViewer = dynamic(() => import("@/components/common/pdf-viewer"), {
  ssr: false,
  loading: () => <div className="pdf-preview-loading">Cargando visor…</div>,
});

export type ElectronicDocumentPdfTarget = {
  documentId: string;
  documentNumber?: string | null;
  documentKind?: string;
};

type PdfPreferences = { defaultDesign: BillingPdfDesign | null };

async function api<T>(url: string): Promise<T> {
  const response = await fetch(url);
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error?.message ?? "No se pudo completar la operación.");
  return payload.data;
}

function PdfModalContent({ documentId, documentNumber, documentKind, permissions, onClose }: ElectronicDocumentPdfTarget & { permissions: string[]; onClose: () => void }) {
  const [formato, setFormato] = useState<BillingPdfFormat>("a4");
  const [designOverride, setDesignOverride] = useState<BillingPdfDesign | "default" | null>(null);

  const preferences = useQuery({
    queryKey: ["electronic-pdf-preferences"],
    queryFn: () => api<PdfPreferences>("/api/v1/electronic-billing/pdf-preferences"),
    retry: false,
  });

  const diseno: BillingPdfDesign | "default" = designOverride ?? preferences.data?.defaultDesign ?? "default";
  const selectedDiseno = diseno === "default" ? null : diseno;
  const params = `formato=${formato}${selectedDiseno ? `&diseno=${selectedDiseno}` : ""}`;
  const baseUrl = `/api/v1/electronic-billing/documents/${documentId}/pdf?${params}`;
  const previewUrl = `${baseUrl}&disposition=inline`;
  const downloadUrl = `${baseUrl}&disposition=attachment`;

  const preview = useQuery({
    queryKey: ["electronic-pdf-blob", documentId, formato, selectedDiseno],
    queryFn: async () => {
      let response: Response;
      try {
        response = await fetch(previewUrl);
      } catch {
        throw new Error("No se pudo conectar con la plataforma de facturación.");
      }
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new Error(payload?.error?.message ?? "No se pudo obtener el PDF.");
      }
      return URL.createObjectURL(await response.blob());
    },
    enabled: Boolean(documentId) && !preferences.isLoading,
    retry: false,
  });

  useEffect(() => () => { if (preview.data) URL.revokeObjectURL(preview.data); }, [preview.data]);

  const kind = documentKind ?? "";
  const number = documentNumber ?? "sin número";
  const supported = supportsBillingPdf(kind);

  const print = () => {
    const tab = window.open(previewUrl, "_blank", "noopener,noreferrer");
    if (!tab) toast.error("El navegador bloqueó la apertura del PDF. Usa Descargar para obtener el archivo.");
  };

  const loading = !preview.data && !preview.error;

  return <>
    <div className="electronic-output-header">
      <Typography.Text strong>{`${ELECTRONIC_KIND_LABELS[kind] ?? "Comprobante"} electrónica ${number}`}</Typography.Text>
      <Space wrap size={8}>
        <Select<BillingPdfFormat>
          size="small"
          value={formato}
          onChange={setFormato}
          aria-label="Tamaño del PDF"
          popupMatchSelectWidth={false}
          options={BILLING_PDF_FORMATS.map((value) => ({ value, label: BILLING_PDF_FORMAT_LABELS[value] }))}
        />
        <Select<BillingPdfDesign | "default">
          size="small"
          value={diseno}
          onChange={setDesignOverride}
          aria-label="Diseño del PDF"
          popupMatchSelectWidth={false}
          options={[
            ...BILLING_PDF_DESIGNS.map((value) => ({ value: value as BillingPdfDesign | "default", label: BILLING_PDF_DESIGN_LABELS[value] })),
            { value: "default" as const, label: "Diseño de la empresa" },
          ]}
        />
      </Space>
    </div>
    {!supported ? <Alert type="warning" showIcon message="Este tipo de documento no ofrece representación en PDF." />
      : preview.error ? <Alert
        type="error"
        showIcon
        message="No se pudo cargar el PDF."
        description={preview.error.message}
        action={<Space direction="vertical">
          <Button size="small" onClick={() => preview.refetch()}>Reintentar</Button>
          <Button size="small" icon={<EyeOutlined />} href={previewUrl} target="_blank" rel="noreferrer">Abrir PDF</Button>
        </Space>}
      />
      : loading ? <div className="electronic-output-processing"><Spin /><Typography.Text type="secondary">Cargando el PDF…</Typography.Text></div>
      : <PdfViewer url={preview.data} title={`${ELECTRONIC_KIND_LABELS[kind] ?? "Comprobante"} ${number}`} />}
    <div className="electronic-output-actions">
      <Button icon={<DownloadOutlined />} href={downloadUrl} disabled={!supported}>Descargar</Button>
      {permissions.includes("sales.print") ? <Button icon={<PrinterOutlined />} onClick={print} disabled={!supported}>Imprimir</Button> : null}
      <Button onClick={onClose}>Cerrar</Button>
    </div>
  </>;
}

export function ElectronicDocumentPdfModal(props: ElectronicDocumentPdfTarget & { open: boolean; onClose: () => void; permissions: string[] }) {
  const { open, onClose, permissions, ...target } = props;
  return <Modal
    className="electronic-output-modal"
    title="Representación impresa"
    open={open}
    onCancel={onClose}
    footer={null}
    destroyOnHidden
    width={980}
  >
    <PdfModalContent {...target} permissions={permissions} onClose={onClose} />
  </Modal>;
}
