import {
  Download,
  GalleryVerticalEnd,
  Heart,
  Images,
  Leaf,
  Monitor,
  Orbit,
  Search,
  Settings,
  Sparkles,
} from "lucide-react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { useUiShellStore } from "@/features/shell/ui-shell-store";

export const navigationItems = [
  { to: "/search", label: "Search", icon: Search },
  { to: "/downloads", label: "Downloads", icon: Download },
  { to: "/gallery", label: "Gallery", icon: Images },
  { to: "/settings", label: "Settings", icon: Settings },
];

const collections = [
  ["Favorites", Heart],
  ["4K Ultra", Monitor],
  ["Nature", Leaf],
  ["Anime", Sparkles],
  ["Space", Orbit],
] as const;

export function Sidebar() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const active = useUiShellStore((s) => s.activeGalleryCollectionShortcut);
  const request = useUiShellStore((s) => s.requestGalleryCollection);
  const { activeCount, completedCount, failedCount } = useUiShellStore((s) => s.downloadSummary);

  return (
    <aside aria-label="sidebar" className="app-shell-sidebar">
      <div className="wh-brand">
        <GalleryVerticalEnd className="size-6 text-primary" />
        <span>Wallhaven</span>
      </div>
      <nav aria-label="Primary" className="space-y-1">
        {navigationItems.map(({ to, label, icon: Icon }, i) => (
          <NavLink
            key={to}
            aria-label={label}
            className="wh-nav"
            to={to}
            title={label + " (Ctrl / ⌘ " + (i + 1) + ")"}
          >
            <Icon />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>
      <section className="wh-collections">
        <h2 className="mb-2 px-3 text-xs font-semibold text-muted-foreground">Collections</h2>
        {collections.map(([label, Icon]) => (
          <button
            key={label}
            title={label}
            aria-label={label}
            className="wh-nav"
            aria-pressed={pathname === "/gallery" && active === label}
            onClick={() => {
              request(label);
              navigate("/gallery");
            }}
          >
            <Icon />
            <span>{label}</span>
          </button>
        ))}
      </section>
      <button className="wh-queue-summary" onClick={() => navigate("/downloads")}>
        <span className="flex items-center justify-between font-medium">
          Download queue <Download className="size-4" />
        </span>
        <span className="text-xs text-muted-foreground">
          {activeCount} active · {completedCount} done · {failedCount} failed
        </span>
      </button>
    </aside>
  );
}
