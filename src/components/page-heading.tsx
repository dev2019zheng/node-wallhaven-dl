import type { ReactNode } from "react";

type PageHeadingProps = {
  title: string;
  badge?: string;
  badgeTone?: "success" | "info" | "warning" | "error";
  children?: ReactNode;
};

export function PageHeading({ title, badge, badgeTone, children }: PageHeadingProps) {
  return (
    <div className="flex min-h-10 flex-wrap items-center gap-x-4 gap-y-2">
      <h1 className="text-lg font-semibold">{title}</h1>
      {badge && (
        <span aria-live="polite" data-tone={badgeTone} className="text-xs text-muted-foreground">
          {badge}
        </span>
      )}
      {children && <div className="ml-auto flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}
