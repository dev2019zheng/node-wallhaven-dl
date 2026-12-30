import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { ConfirmDialog } from "@/components/confirm-dialog";
import {
  diagnoseWallhavenAccess,
  loadSettings,
  saveSettings,
} from "@/application/settings/settings-service";
import type { SettingsSnapshot } from "@/application/settings/settings.types";
import { useUiShellStore } from "@/features/shell/ui-shell-store";

import { SettingsPage } from "./SettingsPage";

const { chooseDirectory, revealPath, writeClipboardText } = vi.hoisted(() => ({
  chooseDirectory: vi.fn(),
  revealPath: vi.fn(),
  writeClipboardText: vi.fn(),
}));

vi.mock("@/application/settings/settings-service", () => ({
  diagnoseWallhavenAccess: vi.fn(),
  loadSettings: vi.fn(),
  saveSettings: vi.fn(),
}));

vi.mock("@/infrastructure/tauri/native-shell", () => ({
  chooseDirectory,
  revealPath,
}));

vi.mock("@/infrastructure/browser/clipboard", () => ({
  writeClipboardText,
}));

const preferences = {
  launchAtLogin: false,
  confirmBeforeDelete: true,
  telemetryEnabled: false,
  cacheSizeBytes: 38_400_000,
};

const defaultSnapshot: SettingsSnapshot = {
  wallhavenKey: "existing-key",
  downloadDirectory: {
    customDirectoryPath: "/Users/test/Pictures/Wallhaven",
    effectiveDirectoryPath: "/Users/test/Pictures/Wallhaven",
    defaultDirectoryPath:
      "/Users/test/Library/Application Support/cc.zhengyh.wallhaven.desktop/wallpapers",
    isUsingDefaultDirectory: false,
  },
  networkProxy: {
    scheme: "socks5",
    address: "127.0.0.1:7897",
  },
  preferences,
};

function ToastProbe() {
  const toasts = useUiShellStore((state) => state.toasts);

  return (
    <>
      {toasts.map((toast) => (
        <div key={toast.id} role={toast.tone === "error" ? "alert" : "status"}>
          {toast.title}
        </div>
      ))}
    </>
  );
}

describe("SettingsPage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useUiShellStore.setState({ toasts: [], confirm: null });
    vi.mocked(loadSettings).mockResolvedValue(defaultSnapshot);
    vi.mocked(saveSettings).mockResolvedValue(defaultSnapshot);
    vi.mocked(diagnoseWallhavenAccess).mockResolvedValue({
      usesProxy: true,
      authenticated: true,
      total: 128,
    });
    vi.mocked(chooseDirectory).mockResolvedValue(null);
    vi.mocked(revealPath).mockResolvedValue(undefined);
    vi.mocked(writeClipboardText).mockResolvedValue(undefined);
  });

  it("renders the v3 settings sections and effective destination panel", async () => {
    render(<SettingsPage />);

    expect(await screen.findByRole("region", { name: /wallhaven access/i })).toBeInTheDocument();
    expect(screen.getByText("Settings loaded")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: /download directory/i })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: /network proxy/i })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: /advanced/i })).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: /effective destination/i })).toBeInTheDocument();
    expect(screen.getByText("API key is masked in UI and persisted through the Tauri Store settings file.")).toBeInTheDocument();
    expect(screen.queryByText(/secure storage/i)).not.toBeInTheDocument();
  });

  it("shows read-only settings preview instead of the storage error panel when desktop storage is unavailable", async () => {
    const storageUnavailableReason =
      "Desktop settings storage is unavailable in this web preview. Run the app through Tauri to save settings, choose folders, and test Wallhaven connectivity.";
    vi.mocked(loadSettings).mockResolvedValue({
      wallhavenKey: "",
      downloadDirectory: {
        customDirectoryPath: "",
        effectiveDirectoryPath: "Desktop app default directory",
        defaultDirectoryPath: "Desktop app default directory",
        isUsingDefaultDirectory: true,
      },
      networkProxy: null,
      preferences,
      storageUnavailableReason,
    });

    render(<SettingsPage />);

    expect(await screen.findByText("Settings preview")).toBeInTheDocument();
    expect(screen.getByText("Desktop settings preview")).toBeInTheDocument();
    expect(screen.getAllByText(storageUnavailableReason).length).toBeGreaterThan(0);
    expect(screen.queryByText("Storage unavailable")).not.toBeInTheDocument();
    expect(screen.queryByText("Settings failed to load, so storage summary is unavailable.")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Save settings/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Validate key/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^Choose$/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^Test$/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^Reveal$/i })).toBeDisabled();
    expect(screen.getByLabelText(/^API Key$/i, { selector: "input" })).toBeDisabled();
    expect(screen.getByLabelText(/Download path/i)).toBeDisabled();
    expect(screen.getByLabelText(/Proxy address/i)).toBeDisabled();
    expect(screen.getByRole("button", { name: /^HTTP$/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^HTTPS$/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /SOCKS5/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Use app default directory/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Reset cache meter/i })).toBeDisabled();
    expect(screen.getByRole("switch", { name: /Ask before deleting/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^Copy path$/i })).not.toBeDisabled();
    expect(screen.getByText(/API key persistence is disabled until the app runs inside Tauri/i)).toBeInTheDocument();
  });

  it("loads saved key, destination, proxy, and real safety controls", async () => {
    render(<SettingsPage />);

    expect(await screen.findByLabelText(/^API Key$/i, { selector: "input" })).toHaveValue("existing-key");
    expect(screen.getByLabelText(/Download path/i)).toHaveValue("/Users/test/Pictures/Wallhaven");
    expect(screen.getByLabelText(/Proxy address/i)).toHaveValue("127.0.0.1:7897");
    expect(screen.getByRole("button", { name: /^HTTP$/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^HTTPS$/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /SOCKS5/i })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("switch", { name: /Ask before deleting/i })).toHaveAttribute("aria-checked", "true");
    expect(screen.queryByRole("switch", { name: /Launch at login/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: /Telemetry/i })).not.toBeInTheDocument();
  });

  it("disables settings actions that would not change the current configuration", async () => {
    vi.mocked(loadSettings).mockResolvedValue({
      ...defaultSnapshot,
      downloadDirectory: {
        ...defaultSnapshot.downloadDirectory,
        customDirectoryPath: "",
        effectiveDirectoryPath: defaultSnapshot.downloadDirectory.defaultDirectoryPath,
        isUsingDefaultDirectory: true,
      },
      preferences: {
        ...preferences,
        cacheSizeBytes: 0,
      },
    });

    render(<SettingsPage />);

    expect(await screen.findByLabelText(/^API Key$/i, { selector: "input" })).toHaveValue("existing-key");
    expect(screen.getByRole("button", { name: /Save settings/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Use app default directory/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Reset cache meter/i })).toBeDisabled();
  });

  it("saves edited settings with store-backed preferences and success feedback", async () => {
    vi.mocked(saveSettings).mockResolvedValue({
      ...defaultSnapshot,
      wallhavenKey: "updated-key",
      downloadDirectory: {
        ...defaultSnapshot.downloadDirectory,
        customDirectoryPath: "/Users/test/Pictures/Curated",
        effectiveDirectoryPath: "/Users/test/Pictures/Curated",
      },
      networkProxy: {
        scheme: "http",
        address: "127.0.0.1:8899",
      },
      preferences: {
        ...preferences,
        confirmBeforeDelete: false,
      },
    });

    render(
      <>
        <SettingsPage />
        <ToastProbe />
      </>,
    );

    const user = userEvent.setup();
    const wallhavenKeyInput = await screen.findByLabelText(/^API Key$/i, { selector: "input" });
    const customDirectoryInput = screen.getByLabelText(/Download path/i);
    const proxyAddressInput = screen.getByLabelText(/Proxy address/i);

    await user.clear(wallhavenKeyInput);
    await user.type(wallhavenKeyInput, "updated-key");
    await user.clear(customDirectoryInput);
    await user.type(customDirectoryInput, "/Users/test/Pictures/Curated");
    await user.click(screen.getByRole("button", { name: /^HTTP$/i }));
    await user.clear(proxyAddressInput);
    await user.type(proxyAddressInput, "127.0.0.1:8899");
    await user.click(screen.getByRole("switch", { name: /Ask before deleting/i }));
    await user.click(screen.getByRole("button", { name: /Save settings/i }));

    await waitFor(() => {
      expect(saveSettings).toHaveBeenCalledWith({
        wallhavenKey: "updated-key",
        customDownloadDirectoryPath: "/Users/test/Pictures/Curated",
        networkProxyScheme: "http",
        networkProxyAddress: "127.0.0.1:8899",
        preferences: {
          ...preferences,
          confirmBeforeDelete: false,
        },
      });
    });
    expect(await screen.findByRole("status")).toHaveTextContent(/Settings saved/i);
  });

  it("updates the effective destination summary and marks unsaved changes while editing", async () => {
    vi.mocked(loadSettings).mockResolvedValue({
      ...defaultSnapshot,
      downloadDirectory: {
        ...defaultSnapshot.downloadDirectory,
        customDirectoryPath: "",
        effectiveDirectoryPath: defaultSnapshot.downloadDirectory.defaultDirectoryPath,
        isUsingDefaultDirectory: true,
      },
      networkProxy: null,
    });

    render(<SettingsPage />);

    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/Download path/i), "/Users/test/Pictures/Curated");
    await user.type(screen.getByLabelText(/Proxy address/i), "127.0.0.1:7897");

    expect(screen.getAllByText("Unsaved changes").length).toBeGreaterThan(0);
    expect(screen.getByText("/Users/test/Pictures/Curated")).toBeInTheDocument();
    expect(screen.getByText("Custom directory")).toBeInTheDocument();
    expect(screen.getByText("HTTP · 127.0.0.1:7897")).toBeInTheDocument();
  });

  it("uses the native directory picker to populate the download path field", async () => {
    vi.mocked(chooseDirectory).mockResolvedValue("/Users/test/Pictures/Chosen");

    render(<SettingsPage />);

    const user = userEvent.setup();
    await screen.findByLabelText(/^API Key$/i, { selector: "input" });
    await user.click(screen.getByRole("button", { name: /^Choose$/i }));

    expect(chooseDirectory).toHaveBeenCalledWith("/Users/test/Pictures/Wallhaven");
    expect(screen.getByLabelText(/Download path/i)).toHaveValue("/Users/test/Pictures/Chosen");
  });

  it("reveals the effective destination through the native shell bridge", async () => {
    render(<SettingsPage />);

    const user = userEvent.setup();
    await screen.findByLabelText(/^API Key$/i, { selector: "input" });
    await user.click(screen.getByRole("button", { name: /^Reveal$/i }));

    expect(revealPath).toHaveBeenCalledWith("/Users/test/Pictures/Wallhaven");
  });

  it("copies the effective destination through the shared clipboard helper", async () => {
    render(
      <>
        <SettingsPage />
        <ToastProbe />
      </>,
    );

    const user = userEvent.setup();
    await screen.findByLabelText(/^API Key$/i, { selector: "input" });
    await user.click(screen.getByRole("button", { name: /^Copy path$/i }));

    expect(writeClipboardText).toHaveBeenCalledWith("/Users/test/Pictures/Wallhaven");
    expect(await screen.findByRole("status")).toHaveTextContent("Effective path copied");
  });

  it("shows copy feedback when the clipboard helper is unavailable", async () => {
    vi.mocked(writeClipboardText).mockRejectedValue(new Error("Clipboard blocked"));

    render(
      <>
        <SettingsPage />
        <ToastProbe />
      </>,
    );

    const user = userEvent.setup();
    await screen.findByLabelText(/^API Key$/i, { selector: "input" });
    await user.click(screen.getByRole("button", { name: /^Copy path$/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Copy path failed");
  });

  it("validates masked API key input through the Wallhaven diagnostic service", async () => {
    render(
      <>
        <SettingsPage />
        <ToastProbe />
      </>,
    );

    const user = userEvent.setup();
    await screen.findByLabelText(/^API Key$/i, { selector: "input" });
    await user.click(screen.getByRole("button", { name: /Validate key/i }));

    await waitFor(() => {
      expect(diagnoseWallhavenAccess).toHaveBeenCalledWith({
        wallhavenKey: "existing-key",
        networkProxyScheme: "socks5",
        networkProxyAddress: "127.0.0.1:7897",
      });
    });
    expect((await screen.findAllByText(/Wallhaven accepted the request/i)).length).toBeGreaterThan(0);
  });

  it("tests proxy connectivity through the Wallhaven diagnostic service", async () => {
    render(
      <>
        <SettingsPage />
        <ToastProbe />
      </>,
    );

    const user = userEvent.setup();
    await screen.findByLabelText(/^API Key$/i, { selector: "input" });
    await user.click(screen.getByRole("button", { name: /^Test$/i }));

    await waitFor(() => {
      expect(diagnoseWallhavenAccess).toHaveBeenCalledWith({
        networkProxyScheme: "socks5",
        networkProxyAddress: "127.0.0.1:7897",
      });
    });
    expect((await screen.findAllByText(/SOCKS5 proxy reached Wallhaven/i)).length).toBeGreaterThan(0);
  });

  it("blocks saving invalid directory and proxy values near the controls", async () => {
    render(<SettingsPage />);

    const user = userEvent.setup();
    await user.clear(await screen.findByLabelText(/Download path/i));
    await user.type(screen.getByLabelText(/Download path/i), "relative/path");
    await user.clear(screen.getByLabelText(/Proxy address/i));
    await user.type(screen.getByLabelText(/Proxy address/i), "http://127.0.0.1:7897");

    expect(screen.getByText(/Folder does not exist or is not writable/i)).toBeInTheDocument();
    expect(screen.getByText(/Proxy address must be host:port/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Save settings/i })).toBeDisabled();
  });

  it("resets the cache estimate through the confirmation dialog without deleting originals", async () => {
    render(
      <>
        <SettingsPage />
        <ConfirmDialog />
      </>,
    );

    const user = userEvent.setup();
    await screen.findByLabelText(/^API Key$/i, { selector: "input" });
    await user.click(screen.getByRole("button", { name: /Reset cache meter/i }));

    expect(screen.getByRole("dialog", { name: /Reset cache estimate/i })).toBeInTheDocument();
    expect(screen.getByText(/Downloaded wallpaper originals stay in place/i)).toBeInTheDocument();
    await user.click(within(screen.getByRole("dialog", { name: /Reset cache estimate/i })).getByRole("button", { name: /^Reset estimate$/i }));

    expect(await screen.findByText(/0 MB · meter reset never removes downloaded wallpaper originals/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Reset cache meter/i })).toBeDisabled();
  });

  it("shows the shared storage error state and disables saving when settings fail to load", async () => {
    vi.mocked(loadSettings).mockRejectedValue(new Error("Cannot read properties of undefined (reading 'invoke')"));

    render(<SettingsPage />);

    expect(
      await screen.findByText(/Open Wallhaven Desktop/i),
    ).toBeInTheDocument();
    expect(screen.getByText("Storage unavailable")).toBeInTheDocument();
    expect(screen.getByText("Settings unavailable")).toBeInTheDocument();
    expect(screen.getByText("Settings failed to load, so storage summary is unavailable.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Save settings/i })).toBeDisabled();
  });

  it("requires confirmation before saving an empty replacement for the stored key", async () => {
    render(<><SettingsPage /><ConfirmDialog /></>);
    const user = userEvent.setup();
    const input = await screen.findByLabelText("API Key");
    await user.clear(input);
    const save = screen.getByRole("button", { name: "Save settings" });
    await user.click(save);
    expect(await screen.findByRole("dialog", { name: "Clear API key?" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(saveSettings).not.toHaveBeenCalled();
    expect(save).toHaveFocus();
    await user.click(save);
    await user.keyboard("{Enter}");
    await waitFor(() => expect(saveSettings).toHaveBeenCalledWith(expect.objectContaining({ wallhavenKey: "" })));
    expect(saveSettings).toHaveBeenCalledTimes(1);
  });

  it("retries a failed initial load", async () => {
    vi.mocked(loadSettings).mockRejectedValueOnce(new Error("Storage offline"));
    render(<SettingsPage />);
    await userEvent.setup().click(await screen.findByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Settings loaded")).toBeInTheDocument();
    expect(screen.getByLabelText("API Key")).toHaveValue("existing-key");
  });
});
