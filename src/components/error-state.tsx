import { Button } from "./ui/button";

type ErrorStateProps = { message: string; title?: string; onRetry?: () => void };

export function ErrorState({ message, title, onRetry }: ErrorStateProps) {
  const desktopOnly = /__TAURI_INTERNALS__|reading 'invoke'|reading 'transformCallback'/.test(message);
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3"
      role="alert"
    >
      <div className="min-w-0 wrap-anywhere">
        {title && <p className="font-medium text-destructive">{title}</p>}
        <p>{desktopOnly ? "Open Wallhaven Desktop to use this feature." : message}</p>
      </div>
      {onRetry && (
        <Button variant="outline" type="button" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}
