import { useEffect, useId, useRef } from "react";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Delete",
  cancelLabel = "Cancel",
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  function handleClose() {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    const result = dialog.returnValue;
    dialog.returnValue = "";

    if (result === "confirm") {
      onConfirm();
    } else {
      onCancel();
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descId}
      onClose={handleClose}
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl border p-6 shadow-2xl"
      style={{
        backgroundColor: "var(--surface-card)",
        borderColor: "var(--surface-border)",
        color: "var(--text-primary)",
      }}
    >
      <h1 id={titleId} className="text-lg font-bold">
        {title}
      </h1>
      <p id={descId} className="mt-2 text-sm leading-relaxed" style={{ color: "var(--text-muted)" }}>
        {description}
      </p>

      <form method="dialog" className="mt-6 flex items-center justify-end gap-3">
        <button
          type="submit"
          value="cancel"
          autoFocus
          className="cursor-pointer rounded-lg border px-4 py-2 text-sm font-medium transition hover:opacity-85"
          style={{ borderColor: "var(--surface-border)" }}
        >
          {cancelLabel}
        </button>
        <button
          type="submit"
          value="confirm"
          className="cursor-pointer rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-rose-500"
        >
          {confirmLabel}
        </button>
      </form>
    </dialog>
  );
}
