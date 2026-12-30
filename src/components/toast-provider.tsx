import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { useUiShellStore, type ShellToast } from "@/features/shell/ui-shell-store";

function Toast({ toast }: { toast: ShellToast }) {
  const dismiss = useUiShellStore((s) => s.dismissToast);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused) return;
    const timer = window.setTimeout(() => dismiss(toast.id), toast.tone === "error" ? 8000 : 4000);
    return () => window.clearTimeout(timer);
  }, [dismiss, toast, paused]);

  return (
    <div
      className="app-panel pointer-events-auto flex items-center justify-between gap-3 px-4 py-3"
      role={toast.tone === "error" ? "alert" : "status"}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="min-w-0 wrap-anywhere">
        <p className="font-medium" data-tone={toast.tone}>
          {toast.title}
        </p>
        {toast.description && <p className="text-xs text-muted-foreground">{toast.description}</p>}
      </div>
      <button
        aria-label={`Dismiss ${toast.title}`}
        title="Dismiss"
        className="wh-icon-button size-8"
        onClick={() => dismiss(toast.id)}
      >
        <X />
      </button>
    </div>
  );
}

export function ToastProvider() {
  const toasts = useUiShellStore((s) => s.toasts);
  return (
    <div className="pointer-events-none fixed right-4 bottom-24 z-50 grid w-[min(22rem,calc(100vw-2rem))] gap-2">
      {toasts.map((toast) => (
        <Toast key={toast.id} toast={toast} />
      ))}
    </div>
  );
}
