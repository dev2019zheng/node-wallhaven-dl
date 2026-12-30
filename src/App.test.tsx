import { searchWallpapers } from "@/application/search/search-service";
vi.mock("@/application/search/search-service", () => ({ searchWallpapers: vi.fn() }));
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { ThemeAccentProvider } from "./components/theme-accent-provider";
import { ThemeProvider } from "./components/theme-provider";
import { useUiShellStore } from "./features/shell/ui-shell-store";
import App from "./App";

describe("App routing", () => {
  beforeEach(() => {
    window.history.replaceState({}, "", "/");
    window.location.hash = "";
    useUiShellStore.setState({
      activeGalleryCollectionShortcut: null,
      activeShellPanel: null,
    });
  });

  it("boots into the search page through the new desktop shell", async () => {
    render(
      <ThemeProvider>
        <ThemeAccentProvider>
          <App />
        </ThemeAccentProvider>
      </ThemeProvider>,
    );

    await waitFor(() => {
      expect(window.location.pathname).toBe("/");
      expect(window.location.hash).toBe("#/search");
    });

    const sidebar = await screen.findByRole("complementary", { name: "sidebar" });
    const topBar = screen.getByRole("banner", { name: "top bar" });
    const searchLink = within(sidebar).getByRole("link", { name: "Search" });

    expect(topBar).toBeInTheDocument();
    expect(searchLink).toHaveAttribute("aria-current", "page");
    expect(await screen.findByRole("heading", { name: "Search" })).toBeInTheDocument();
    expect(screen.queryByText("Enterprise v3.0")).not.toBeInTheDocument();
    expect(screen.queryByText("zhengy")).not.toBeInTheDocument();
    expect(screen.queryByText("Pro")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Help" })).not.toBeInTheDocument();
    expect(within(sidebar).getByRole("button", { name: /Download queue/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /switch to light theme/i })).toBeInTheDocument();
  });

  it("keeps the top chrome menu scoped to real navigation commands", async () => {
    render(
      <ThemeProvider>
        <ThemeAccentProvider>
          <App />
        </ThemeAccentProvider>
      </ThemeProvider>,
    );

    const user = userEvent.setup();
    expect(await screen.findByRole("heading", { name: "Search" })).toBeInTheDocument();

    await user.click(await screen.findByRole("button", { name: "Quick navigation" }));

    const menu = screen.getByRole("menu", { name: "Quick navigation commands" });
    expect(within(menu).getByRole("menuitem", { name: "Search" })).toHaveAttribute("aria-current", "page");
    const downloadsCommand = within(menu).getByRole("menuitem", { name: "Downloads" });
    expect(downloadsCommand).toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: "Gallery" })).toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: "Settings" })).toBeInTheDocument();
    expect(screen.queryByRole("menu", { name: /Help commands/i })).not.toBeInTheDocument();

    await user.click(downloadsCommand);

    expect(await screen.findByRole("heading", { name: "Downloads" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Quick navigation" }));

    const downloadsMenu = screen.getByRole("menu", { name: "Quick navigation commands" });
    expect(within(downloadsMenu).getByRole("menuitem", { name: "Downloads" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("closes the top chrome menu from escape and outside clicks", async () => {
    render(
      <ThemeProvider>
        <ThemeAccentProvider>
          <App />
        </ThemeAccentProvider>
      </ThemeProvider>,
    );

    const user = userEvent.setup();
    const quickNavigationButton = await screen.findByRole("button", { name: "Quick navigation" });
    await user.click(quickNavigationButton);

    expect(screen.getByRole("menu", { name: "Quick navigation commands" })).toBeInTheDocument();

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("menu", { name: "Quick navigation commands" })).not.toBeInTheDocument();

    await user.click(quickNavigationButton);
    expect(screen.getByRole("menu", { name: "Quick navigation commands" })).toBeInTheDocument();

    await user.click(await screen.findByRole("heading", { name: "Search" }));

    expect(screen.queryByRole("menu", { name: "Quick navigation commands" })).not.toBeInTheDocument();
  });

  it("opens Downloads from the real queue summary in the sidebar", async () => {
    render(
      <ThemeProvider>
        <ThemeAccentProvider>
          <App />
        </ThemeAccentProvider>
      </ThemeProvider>,
    );

    const user = userEvent.setup();
    const sidebar = await screen.findByRole("complementary", { name: "sidebar" });
    await user.click(within(sidebar).getByRole("button", { name: /Download queue/i }));

    expect(await screen.findByRole("heading", { name: "Downloads" })).toBeInTheDocument();
    expect(window.location.hash).toBe("#/downloads");
  });

  it("keeps filters, view and scroll while routing and submits the global search from Settings", async () => {
    vi.mocked(searchWallpapers).mockResolvedValue({
      data: [], meta: { currentPage: 1, lastPage: 0, perPage: "24", total: 0, query: "lake", seed: null },
    });
    render(<ThemeProvider><ThemeAccentProvider><App /></ThemeAccentProvider></ThemeProvider>);
    const user = userEvent.setup();
    const toolbar = await screen.findByRole("banner");
    const input = within(toolbar).getByRole("searchbox");
    await user.selectOptions(screen.getByLabelText(/Category/), "anime");
    await user.click(within(toolbar).getByRole("button", { name: "List view" }));
    const search = screen.getByRole("main");
    search.scrollTop = 320;
    await user.keyboard("{Control>}2{/Control}");
    expect(await screen.findByRole("heading", { name: "Downloads" })).toBeInTheDocument();
    await user.keyboard("{Meta>}3{/Meta}");
    expect(await screen.findByRole("heading", { name: "Gallery" })).toBeInTheDocument();
    await user.keyboard("{Control>}1{/Control}");
    expect(await screen.findByRole("heading", { name: "Search" })).toBeInTheDocument();
    expect(screen.getByRole("main").scrollTop).toBe(320);
    expect(screen.getByLabelText(/Category/)).toHaveValue("anime");
    expect(within(toolbar).getByRole("button", { name: "List view" })).toHaveAttribute("aria-pressed", "true");
    await user.keyboard("{Control>}4{/Control}");
    expect(await screen.findByRole("heading", { name: "Settings" })).toBeInTheDocument();
    await user.keyboard("/");
    expect(input).toHaveFocus();
    await user.keyboard("lake{Enter}");
    expect(await screen.findByText(/No wallpapers matched/)).toBeInTheDocument();
    expect(window.location.hash).toBe("#/search");
    expect(searchWallpapers).toHaveBeenCalledWith(expect.objectContaining({ q: "lake", categories: "anime" }));
    expect(search.scrollTop).toBe(0);
    await user.click(within(toolbar).getByRole("button", { name: "Search filters" }));
    expect(screen.queryByRole("region", { name: "Search filters" })).not.toBeInTheDocument();
    await user.keyboard("/");
    await user.keyboard("a/b");
    expect(input).toHaveValue("a/b");
  });
});
