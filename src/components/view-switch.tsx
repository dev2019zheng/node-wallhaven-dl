import { LayoutGrid, List } from "lucide-react";
import { useUiShellStore } from "@/features/shell/ui-shell-store";

export function ViewSwitch({ gallery = false }: { gallery?: boolean }) {
  const view = useUiShellStore((s) => (gallery ? s.galleryView : s.searchView));
  const setView = useUiShellStore((s) => (gallery ? s.setGalleryView : s.setSearchView));
  return (
    <div className="wh-segments" role="group" aria-label={gallery ? "Gallery view" : "Search view"}>
      {(["grid", "list"] as const).map((mode) => {
        const label = mode === "grid" ? "Grid" : "List view";
        return (
          <button
            key={mode}
            type="button"
            aria-label={label}
            title={label}
            aria-pressed={view === mode}
            onClick={() => setView(mode)}
          >
            {mode === "grid" ? <LayoutGrid /> : <List />}
          </button>
        );
      })}
    </div>
  );
}
