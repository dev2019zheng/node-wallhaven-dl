import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { DownloadsPage } from "@/features/downloads/DownloadsPage";
import { DownloadProvider } from "@/features/downloads/download-provider";
import { LoadingSkeleton } from "./loading-skeleton";
import { SearchPage } from "@/features/search/SearchPage";
import { useUiShellStore } from "@/features/shell/ui-shell-store";
import { MacWindowChrome } from "./mac-window-chrome";
import { AccentPicker } from "./theme-toggle";
import { Sidebar, navigationItems } from "./sidebar";

const GalleryPage = lazy(() =>
  import("@/features/gallery/GalleryPage").then(({ GalleryPage }) => ({ default: GalleryPage })),
);
const SettingsPage = lazy(() =>
  import("@/features/settings/SettingsPage").then(({ SettingsPage }) => ({ default: SettingsPage })),
);

// Each visited workspace owns its scroll container, form drafts and in-flight work.
function Workspace({ active, children }: { active: boolean; children: ReactNode }) {
  const [visited, setVisited] = useState(active);
  useEffect(() => {
    if (active) setVisited(true);
  }, [active]);
  return active || visited ? (
    <main hidden={!active} className="app-shell-main">
      <Suspense fallback={<LoadingSkeleton label="Loading workspace…" />}>{children}</Suspense>
    </main>
  ) : null;
}

export function AppShell() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [toolbar, setToolbar] = useState<HTMLDivElement | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(() => !window.matchMedia("(max-width: 640px)").matches);
  const search = pathname === "/search";
  const gallery = pathname === "/gallery";

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.altKey ||
        useUiShellStore.getState().confirm ||
        document.querySelector('dialog[open], [aria-modal="true"], .yarl__portal')
      )
        return;
      if (event.ctrlKey || event.metaKey) {
        if (!event.shiftKey && /^[1-4]$/.test(event.key)) {
          event.preventDefault();
          useUiShellStore.getState().setActiveShellPanel(null);
          navigate(navigationItems[Number(event.key) - 1].to);
        }
      } else if (
        event.key === "/" &&
        !(
          event.target instanceof HTMLElement &&
          (event.target.isContentEditable || event.target.closest("input, textarea, select, [role=textbox]"))
        )
      ) {
        event.preventDefault();
        useUiShellStore.getState().setActiveShellPanel(null);
        const input = document.querySelector<HTMLInputElement>("#search-query");
        input?.focus();
        input?.select();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate]);

  if (!navigationItems.some((item) => item.to === pathname)) return <Navigate replace to="/search" />;

  return (
    <DownloadProvider>
      <div className="wh-workspace">
        <Sidebar />
        <div className="flex min-w-0 min-h-0 flex-col">
          <MacWindowChrome
            toolbarRef={setToolbar}
            filtersOpen={search && filtersOpen}
            onFilters={() => {
              if (!search || !filtersOpen) {
                document.getElementById("search-filters")?.closest("main")?.scrollTo?.(0, 0);
              }
              setFiltersOpen(!search || !filtersOpen);
              if (!search) navigate("/search");
            }}
          />
          <main className="app-shell-main" hidden={!search}>
            <SearchPage
              toolbar={toolbar}
              filtersOpen={filtersOpen}
              showFilters={() => setFiltersOpen(true)}
              onSearch={() => {
                if (!search) navigate("/search");
              }}
            />
          </main>
          <Workspace active={pathname === "/downloads"}>
            <DownloadsPage />
          </Workspace>
          <Workspace active={gallery}>
            <GalleryPage active={gallery} />
          </Workspace>
          <Workspace active={pathname === "/settings"}>
            <SettingsPage appearance={<AccentPicker />} active={pathname === "/settings"} />
          </Workspace>
        </div>
      </div>
    </DownloadProvider>
  );
}
