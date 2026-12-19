"use client";

import { Modal, type FormInstance, type ModalProps } from "antd";
import { useCallback, useEffect, useRef, type KeyboardEvent, type MouseEvent } from "react";

type CancelEvent = MouseEvent<HTMLButtonElement> | KeyboardEvent<HTMLElement>;

type AppModalProps = Omit<ModalProps, "onCancel"> & {
  form?: FormInstance;
  loading?: boolean;
  autoFocus?: boolean;
  onCancel?: (event: CancelEvent) => void;
};

function AppModalBase({
  form,
  loading = false,
  autoFocus = true,
  open,
  onCancel,
  cancelText = "Cancelar",
  destroyOnHidden = true,
  afterOpenChange,
  ...props
}: AppModalProps) {
  const domDirtyRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    domDirtyRef.current = false;
    const mark = () => { domDirtyRef.current = true; };
    document.addEventListener("input", mark, true);
    document.addEventListener("change", mark, true);
    return () => {
      document.removeEventListener("input", mark, true);
      document.removeEventListener("change", mark, true);
    };
  }, [open]);

  const handleCancel = useCallback((event: CancelEvent) => {
    if (loading) return;
    const dirty = Boolean(form?.isFieldsTouched() || domDirtyRef.current);
    if (!dirty) {
      onCancel?.(event);
      return;
    }
    Modal.confirm({
      title: "¿Descartar cambios?",
      content: "Hay cambios sin guardar. Si cierras ahora se perderán.",
      okText: "Descartar",
      cancelText: "Seguir editando",
      okButtonProps: { danger: true },
      onOk: () => { onCancel?.(event); },
    });
  }, [form, loading, onCancel]);

  return <Modal
    {...props}
    open={open}
    cancelText={cancelText}
    destroyOnHidden={destroyOnHidden}
    onCancel={handleCancel}
    afterOpenChange={(nextOpen) => {
      if (nextOpen && autoFocus) {
        window.setTimeout(() => {
          const wraps = Array.from(document.querySelectorAll<HTMLElement>(".ant-modal-wrap")).filter((element) => element.style.display !== "none");
          const wrap = wraps[wraps.length - 1];
          const field = wrap?.querySelector<HTMLElement>('input:not([type="hidden"]):not([disabled]):not([readonly]), textarea:not([disabled]), .ant-select-selector');
          field?.focus({ preventScroll: true });
        }, 120);
      }
      afterOpenChange?.(nextOpen);
    }}
  />;
}

export const AppModal = Object.assign(AppModalBase, {
  confirm: (config: Parameters<typeof Modal.confirm>[0]) => Modal.confirm({ cancelText: "Cancelar", ...config }),
  info: Modal.info,
  success: Modal.success,
  error: Modal.error,
  warning: Modal.warning,
  useModal: Modal.useModal,
});
