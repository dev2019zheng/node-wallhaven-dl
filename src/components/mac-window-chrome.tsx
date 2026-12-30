import { Download, Keyboard, SlidersHorizontal } from "lucide-react";
import { useEffect, useRef, type Ref } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useUiShellStore } from "@/features/shell/ui-shell-store";
import { navigationItems } from "./sidebar";
import { ThemeToggle } from "./theme-toggle";
import { ViewSwitch } from "./view-switch";

type ToolbarProps = {
  toolbarRef: Ref<HTMLDivElement>;
  filtersOpen: boolean;
  onFilters: () => void;
};

export function MacWindowChrome({ toolbarRef, filtersOpen, onFilters }: ToolbarProps) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const open = useUiShellStore((s) => s.activeShellPanel === "quick-navigation");
  const setPanel = useUiShellStore((s) => s.setActiveShellPanel);
  const count = useUiShellStore((s) => s.downloadSummary.activeCount);

  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLElement>('[aria-current="page"]')?.focus();
    function outside(event: MouseEvent) {
      if (!menu.current?.contains(event.target as Node)) setPanel(null);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setPanel(null);
        trigger.current?.focus();
      }
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const items = Array.from(menu.current!.querySelectorAll<HTMLElement>('[role="menuitem"]'));
        const index = items.indexOf(document.activeElement as HTMLElement);
        items[(index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
      }
    }
    document.addEventListener("mousedown", outside);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", outside);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, setPanel]);

  return (
    <header aria-label="top bar" className="wh-window-chrome">
      <div className="wh-search-slot" ref={toolbarRef} />
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="wh-icon-button"
          title="Search filters"
          aria-label="Search filters"
          aria-controls="search-filters"
          aria-expanded={filtersOpen}
          onClick={onFilters}
        >
          <SlidersHorizontal />
        </button>
        {(pathname === "/gallery" || pathname === "/search") && (
          <ViewSwitch gallery={pathname === "/gallery"} />
        )}
        <Link
          to="/downloads"
          className="wh-icon-button relative"
          title="Download queue"
          aria-label={`Download queue, ${count} active`}
        >
          <Download />
          <span className="wh-count" aria-live="polite">
            {count}
          </span>
        </Link>
        <div
          className="relative"
          ref={menu}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setPanel(null);
          }}
        >
          <button
            ref={trigger}
            aria-haspopup="menu"
            aria-expanded={open}
            aria-label="Quick navigation"
            title="Quick navigation"
            className="wh-icon-button"
            onClick={() => setPanel(open ? null : "quick-navigation")}
          >
            <Keyboard />
          </button>
          {open && (
            <div aria-label="Quick navigation commands" className="wh-menu app-panel" role="menu">
              {navigationItems.map(({ label, to, icon: Icon }, i) => (
                <button
                  key={label}
                  role="menuitem"
                  className="wh-nav"
                  aria-current={pathname === to ? "page" : undefined}
                  onClick={() => {
                    setPanel(null);
                    navigate(to);
                    trigger.current?.focus();
                  }}
                >
                  <Icon />
                  {label}
                  <kbd aria-hidden="true" className="ml-auto text-xs">
                    Ctrl / ⌘ {i + 1}
                  </kbd>
                </button>
              ))}
            </div>
          )}
        </div>
        <ThemeToggle />
      </div>
    </header>
  );
}
