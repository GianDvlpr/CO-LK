# Visor PDF de comprobantes electrónicos (tamaño y diseño)

> **Para agentes:** ejecutado en la sesión del 2026-12-23. Pasos de referencia con `- [x]`.

**Goal:** Desde el listado y el detalle de comprobantes electrónicos, elegir tamaño (a4/a5/ticket-80/ticket-58) y diseño (corporativo/fiscal/comercial o el de la empresa), ver, descargar e imprimir el PDF servido por API-SUNAT, sin re-emitir documentos.

**Architecture:** El cliente `ElectronicBillingClient` envía `formato`/`diseno` a API-SUNAT (`/api/v1/{familia}/{id}/pdf`); `SUNAT_BILLING_API_BASE_URL` ya incluye `/api/v1`. Una ruta autenticada de LKINNOVA valida parámetros, resuelve familia e ID remoto en servidor (`companyId` de sesión) y sirve el PDF con `disposition` interno. Un modal reutilizable (`ElectronicDocumentPdfModal`) reutiliza `PdfViewer` (react-pdf) con object URL revocado, mantiene la misma combinación para vista previa, descarga e impresión y muestra carga/errores con reintento.

**Global constraints:** sin commits; conservar cambios sin confirmar del usuario (`src/modules/ai-chat/**`, `docs/implementation-status.md`); UI en español; X-Api-Key/Secret solo en servidor; `Cache-Control: private, no-store`; `X-Content-Type-Options: nosniff`; permisos `sales.read` (ver/descargar) y `sales.print` (imprimir); sin variables de entorno nuevas.

## Tareas

- [x] **Task 1 — Dominio PDF:** `src/modules/electronic-billing/domain/pdf.ts` (formatos, diseños, etiquetas, `supportsBillingPdf`, `billingPdfFileName`), tipos `BillingPdfDesign`/`RemoteCompany` en `domain/types.ts`, pruebas en `tests/unit/electronic-billing-pdf.test.ts`.
- [x] **Task 2 — Cliente:** `getCompany()` (`GET empresa`) y `downloadArtifact(resource, remoteId, artifact, { formato?, diseno? })` con `formato`/`diseno`; pruebas en `tests/unit/electronic-billing-client.test.ts`.
- [x] **Task 3 — Servicio y proxy:** `downloadElectronicArtifact` extendido (opciones + kind/number); ruta `documents/[id]/[artifact]` valida `formato`, `diseno`, `disposition` y arma `Content-Disposition` con `billingPdfFileName`; pruebas en `tests/unit/electronic-billing-artifact-route.test.ts`.
- [x] **Task 4 — Preferencia de diseño:** `getPdfPreferences` + `GET /api/v1/electronic-billing/pdf-preferences`; pruebas en `tests/unit/electronic-billing-pdf-preferences-route.test.ts`.
- [x] **Task 5 — Modal:** `src/components/electronic-billing/electronic-document-pdf-modal.tsx` (selectores tamaño/diseño, vista previa por blob + object URL revocado, descarga, impresión en pestaña, carga/error/reintento) y estilos `.electronic-output-*` en `src/app/globals.css`.
- [x] **Task 6 — Comprobantes SUNAT:** submenú «Formatos PDF» reemplazado por «Ver comprobante» en `electronic-billing-workspace.tsx`.
- [x] **Task 7 — Ventas:** enlace «PDF SUNAT» reemplazado por «Ver comprobante» en `sales-workspace.tsx`.
- [x] **Task 8 — Detalle:** tarjeta «Representación impresa» con «Ver comprobante» en `electronic-document-detail.tsx`.
- [x] **Task 9 — Verificación:** `npm run typecheck`, `npx eslint` de archivos modificados, `npm run test:sandbox`, `npm run db:validate`, `git diff --check`.

## Verificación manual pendiente (requiere entorno con API-SUNAT)

- Factura `F004-…` y otro tipo (boleta/nota/guía): cambiar los 4 tamaños y los 3 diseños + «Diseño de la empresa»; verificar que vista previa, descarga (`F004-00000123-a5-comercial.pdf`) e impresión usen la selección vigente.
- Red: `GET /api/v1/facturas/{id}/pdf?formato=…&diseno=…` con credenciales solo en servidor.
- Aislamiento: documento de otra empresa → 404; mensaje claro sin ID remoto/error de API.
- Móvil ~375 px: modal sin desbordes, botones a ancho completo.
