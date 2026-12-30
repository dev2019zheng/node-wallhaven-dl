import { useModal } from "./use-modal";
import { useEffect } from "react";

import { Button } from "@/components/ui/button";
import { useUiShellStore } from "@/features/shell/ui-shell-store";

export function ConfirmDialog() {
  const confirm = useUiShellStore((state) => state.confirm);
  const setConfirm = useUiShellStore((state) => state.setConfirm);

  const dialog = useModal(!!confirm);
  const closeDialog = () => {
    setConfirm(null);
  };

  const handleCancel = () => {
    confirm?.onCancel?.();
    closeDialog();
  };

  const handleConfirm = () => {
    confirm?.onConfirm?.();
    closeDialog();
  };

  useEffect(() => {
    if (!confirm) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === "Enter" &&
        !event.isComposing &&
        !event.repeat &&
        !(event.target instanceof HTMLButtonElement)
      ) {
        event.preventDefault();
        confirm.onConfirm?.();
        setConfirm(null);
      }
      if (event.key === "Escape") {
        event.preventDefault();
        confirm.onCancel?.();
        setConfirm(null);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [confirm, setConfirm]);

  if (!confirm) {
    return null;
  }

  return (
    <dialog
      ref={dialog}
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      aria-describedby="confirm-description"
      className="wh-dialog"
      data-testid="confirm-dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          handleCancel();
        }
      }}
    >
      <section className="app-panel w-full max-w-md wrap-anywhere p-6">
        <div className="space-y-3">
          <h2 className="text-lg font-semibold text-foreground" id="confirm-dialog-title">
            {confirm.title}
          </h2>
          <p id="confirm-description" className="text-sm leading-6 text-muted-foreground">
            {confirm.description}
          </p>
        </div>

        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <Button onClick={handleCancel} type="button" variant="outline">
            {confirm.cancelLabel ?? "Cancel"}
          </Button>
          <Button data-initial-focus variant="danger" onClick={handleConfirm} type="button">
            {confirm.confirmLabel ?? "Confirm"}
          </Button>
        </div>
      </section>
    </dialog>
  );
}
