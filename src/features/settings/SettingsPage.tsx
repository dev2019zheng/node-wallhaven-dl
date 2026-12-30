import { zodResolver } from "@hookform/resolvers/zod";
import {
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  FolderOpen,
  LoaderCircle,
  RefreshCcw,
  ShieldCheck,
  TestTube2,
} from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { diagnoseWallhavenAccess, loadSettings, saveSettings } from "@/application/settings/settings-service";
import type {
  DownloadDirectorySettings,
  NetworkProxyScheme,
  SettingsPreferences,
} from "@/application/settings/settings.types";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { LoadingSkeleton } from "@/components/loading-skeleton";
import { PageHeading } from "@/components/page-heading";
import { Button } from "@/components/ui/button";
import { useUiShellStore } from "@/features/shell/ui-shell-store";
import { writeClipboardText } from "@/infrastructure/browser/clipboard";
import { chooseDirectory, revealPath } from "@/infrastructure/tauri/native-shell";

const settingsSchema = z.object({
  wallhavenKey: z.string().max(512, "WALLHAVEN_KEY is unexpectedly long."),
  customDownloadDirectoryPath: z.string().max(4096, "Download directory path is unexpectedly long."),
  networkProxyScheme: z.enum(["http", "https", "socks5"]),
  networkProxyAddress: z.string().max(2048, "Proxy address is unexpectedly long."),
  launchAtLogin: z.boolean(),
  confirmBeforeDelete: z.boolean(),
  telemetryEnabled: z.boolean(),
  cacheSizeBytes: z.number(),
});

type SettingsFormValues = z.infer<typeof settingsSchema>;

type SaveFeedback = {
  tone: "success" | "error" | "info";
  message: string;
};

type EffectiveDestinationSummary = {
  effectiveDirectoryPath: string;
  defaultDirectoryPath: string;
  modeLabel: string;
  proxyLabel: string;
  hasWarning: boolean;
};

const proxyOptions: Array<{ value: NetworkProxyScheme; label: string }> = [
  { value: "http", label: "HTTP" },
  { value: "https", label: "HTTPS" },
  { value: "socks5", label: "SOCKS5" },
];

const proxyLabels: Record<NetworkProxyScheme, string> = {
  http: "HTTP",
  https: "HTTPS",
  socks5: "SOCKS5",
};

const defaultPreferences: SettingsPreferences = {
  launchAtLogin: false,
  confirmBeforeDelete: true,
  telemetryEnabled: false,
  cacheSizeBytes: 38_400_000,
};

function getErrorMessage(error: unknown, fallbackMessage: string): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }

  return fallbackMessage;
}

function isAbsolutePath(path: string): boolean {
  const trimmed = path.trim();
  return trimmed.length === 0 || trimmed.startsWith("/") || /^[A-Za-z]:[\\/]/.test(trimmed);
}

function formatBytes(bytes: number): string {
  if (bytes <= 0) {
    return "0 MB";
  }

  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

function Toggle({
  checked,
  disabled,
  label,
  description,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  description: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <p className="font-medium">{label}</p>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      <button
        aria-checked={checked}
        aria-label={label}
        className="wh-switch"
        disabled={disabled}
        onClick={() => onChange(!checked)}
        role="switch"
        type="button"
      >
        <span />
      </button>
    </div>
  );
}

function Spinner() {
  return <LoaderCircle className="wh-skeleton size-4" />;
}

export function SettingsPage({ active = true, appearance }: { active?: boolean; appearance?: ReactNode }) {
  const [retry, setRetry] = useState(0);
  const { formState, handleSubmit, register, reset, setValue, watch } = useForm<SettingsFormValues>({
    resolver: zodResolver(settingsSchema),
    defaultValues: {
      wallhavenKey: "",
      customDownloadDirectoryPath: "",
      networkProxyScheme: "http",
      networkProxyAddress: "",
      ...defaultPreferences,
    },
  });
  const [isLoading, setIsLoading] = useState(true);
  const [downloadDirectory, setDownloadDirectory] = useState<DownloadDirectorySettings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [storageUnavailableReason, setStorageUnavailableReason] = useState<string | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<SaveFeedback | null>(null);
  const [showApiKey, setShowApiKey] = useState(false);
  const [isValidatingKey, setIsValidatingKey] = useState(false);
  const [apiKeyStatus, setApiKeyStatus] = useState<SaveFeedback | null>(null);
  const [proxyStatus, setProxyStatus] = useState<SaveFeedback | null>(null);
  const [isTestingProxy, setIsTestingProxy] = useState(false);
  const [isResettingCacheEstimate, setIsResettingCacheEstimate] = useState(false);
  const [isChoosingDirectory, setIsChoosingDirectory] = useState(false);
  const [isRevealingDirectory, setIsRevealingDirectory] = useState(false);
  const enqueueToast = useUiShellStore((state) => state.enqueueToast);
  const setConfirm = useUiShellStore((state) => state.setConfirm);

  useEffect(() => {
    let isActive = true;

    setIsLoading(true);
    loadSettings()
      .then((snapshot) => {
        if (!isActive) {
          return;
        }

        reset({
          wallhavenKey: snapshot.wallhavenKey,
          customDownloadDirectoryPath: snapshot.downloadDirectory.customDirectoryPath,
          networkProxyScheme: snapshot.networkProxy?.scheme ?? "http",
          networkProxyAddress: snapshot.networkProxy?.address ?? "",
          ...snapshot.preferences,
        });
        setDownloadDirectory(snapshot.downloadDirectory);
        setStorageUnavailableReason(snapshot.storageUnavailableReason ?? null);
        setLoadError(null);
      })
      .catch((error) => {
        if (!isActive) {
          return;
        }

        setLoadError(getErrorMessage(error, "Failed to load settings."));
        setStorageUnavailableReason(null);
      })
      .finally(() => {
        if (isActive) {
          setIsLoading(false);
        }
      });

    return () => {
      isActive = false;
    };
  }, [reset, retry]);

  useEffect(() => {
    if (!active) setShowApiKey(false);
  }, [active]);

  const values = watch();
  const trimmedDirectory = values.customDownloadDirectoryPath.trim();
  const trimmedProxyAddress = values.networkProxyAddress.trim();
  const hasCustomDirectoryOverride = trimmedDirectory.length > 0;
  const canResetCacheEstimate = values.cacheSizeBytes > 0;
  const directoryError = !isAbsolutePath(trimmedDirectory)
    ? "Folder does not exist or is not writable"
    : formState.errors.customDownloadDirectoryPath?.message;
  const proxyAddressError = trimmedProxyAddress.includes("://")
    ? "Proxy address must be host:port without a scheme"
    : formState.errors.networkProxyAddress?.message;
  const isStorageReadOnly = storageUnavailableReason !== null;
  const isEditingDisabled = isLoading || formState.isSubmitting || loadError !== null || isStorageReadOnly;
  const browserManaged = downloadDirectory?.managedByBrowser;
  const directoryDisabled = isEditingDisabled || browserManaged;
  const isSaveDisabled =
    isLoading ||
    formState.isSubmitting ||
    loadError !== null ||
    isStorageReadOnly ||
    !formState.isDirty ||
    Boolean(directoryError) ||
    Boolean(proxyAddressError);

  const effectiveDestination = useMemo<EffectiveDestinationSummary | null>(() => {
    if (!downloadDirectory) {
      return null;
    }

    const isUsingDefaultDirectory = trimmedDirectory.length === 0;

    return {
      effectiveDirectoryPath: isUsingDefaultDirectory
        ? downloadDirectory.defaultDirectoryPath
        : trimmedDirectory,
      defaultDirectoryPath: downloadDirectory.defaultDirectoryPath,
      modeLabel: isUsingDefaultDirectory ? "App default directory" : "Custom directory",
      proxyLabel: trimmedProxyAddress
        ? `${proxyLabels[values.networkProxyScheme]} · ${trimmedProxyAddress}`
        : "Direct connection",
      hasWarning: Boolean(directoryError || proxyAddressError),
    };
  }, [
    directoryError,
    downloadDirectory,
    proxyAddressError,
    trimmedDirectory,
    trimmedProxyAddress,
    values.networkProxyScheme,
  ]);

  const preferences: SettingsPreferences = {
    launchAtLogin: values.launchAtLogin,
    confirmBeforeDelete: values.confirmBeforeDelete,
    telemetryEnabled: values.telemetryEnabled,
    cacheSizeBytes: values.cacheSizeBytes,
  };
  const settingsFooterMessage =
    storageUnavailableReason ??
    (isLoading ? "Loading saved configuration..." : "Settings affect future tasks immediately after save.");
  const securitySummary = browserManaged
    ? "API Key 仅保存在当前浏览器的 localStorage，不会写入代码或桌面文件。"
    : isStorageReadOnly
      ? "Desktop settings storage is unavailable in this web preview; API key persistence is disabled until the app runs inside Tauri."
      : "API key is masked in UI and persisted through the Tauri Store settings file.";

  const clearInlineFeedback = () => {
    setSaveFeedback(null);
    setApiKeyStatus(null);
    setProxyStatus(null);
  };

  const handleChooseDirectory = async () => {
    if (isStorageReadOnly) {
      showSettingsInfo(storageUnavailableReason ?? "Desktop storage is unavailable.");
      return;
    }

    setIsChoosingDirectory(true);

    try {
      const selectedPath = await chooseDirectory(
        trimmedDirectory ||
          effectiveDestination?.effectiveDirectoryPath ||
          downloadDirectory?.effectiveDirectoryPath,
      );

      if (!selectedPath) {
        return;
      }

      setValue("customDownloadDirectoryPath", selectedPath, {
        shouldDirty: true,
        shouldTouch: true,
      });
      clearInlineFeedback();
    } catch (error) {
      const message = getErrorMessage(error, "Unable to open the native directory picker.");
      setSaveFeedback({ tone: "error", message });
      enqueueToast({
        id: `settings-directory-picker-${Date.now()}`,
        title: "Directory picker failed",
        description: message,
        tone: "error",
      });
    } finally {
      setIsChoosingDirectory(false);
    }
  };

  const handleRevealDirectory = async () => {
    if (!effectiveDestination || effectiveDestination.hasWarning || isStorageReadOnly) {
      return;
    }

    setIsRevealingDirectory(true);

    try {
      await revealPath(effectiveDestination.effectiveDirectoryPath);
    } catch (error) {
      const message = getErrorMessage(error, "Unable to reveal the download directory.");
      setSaveFeedback({ tone: "error", message });
      enqueueToast({
        id: `settings-reveal-directory-${Date.now()}`,
        title: "Reveal failed",
        description: message,
        tone: "error",
      });
    } finally {
      setIsRevealingDirectory(false);
    }
  };

  const handleCopyEffectiveDirectory = async () => {
    if (!effectiveDestination) {
      return;
    }

    try {
      await writeClipboardText(effectiveDestination.effectiveDirectoryPath);
      showSettingsInfo("Effective path copied");
    } catch (error) {
      const message = getErrorMessage(error, "Clipboard is unavailable.");
      setSaveFeedback({ tone: "error", message });
      enqueueToast({
        id: `settings-copy-path-${Date.now()}`,
        title: "Copy path failed",
        description: message,
        tone: "error",
      });
    }
  };

  const showSettingsInfo = (message: string) => {
    setSaveFeedback({ tone: "info", message });
    enqueueToast({
      id: `settings-info-${Date.now()}`,
      title: message,
      tone: "info",
    });
  };

  const validateApiKey = async () => {
    if (isStorageReadOnly) {
      const status = { tone: "info" as const, message: storageUnavailableReason };
      setApiKeyStatus(status);
      enqueueToast({
        id: `settings-api-key-${Date.now()}`,
        title: "Desktop storage unavailable",
        description: storageUnavailableReason,
        tone: "info",
      });
      return;
    }

    const trimmedKey = values.wallhavenKey.trim();

    if (proxyAddressError) {
      const status = { tone: "error" as const, message: "Fix proxy settings before validating the API key." };
      setApiKeyStatus(status);
      enqueueToast({
        id: `settings-api-key-${Date.now()}`,
        title: status.message,
        tone: "error",
      });
      return;
    }

    if (trimmedKey.length === 0) {
      const status = { tone: "info" as const, message: "API key will be cleared after saving settings." };
      setApiKeyStatus(status);
      enqueueToast({
        id: `settings-api-key-${Date.now()}`,
        title: status.message,
        tone: "info",
      });
      return;
    }

    setIsValidatingKey(true);
    setApiKeyStatus(null);

    try {
      const diagnostic = await diagnoseWallhavenAccess({
        wallhavenKey: trimmedKey,
        networkProxyScheme: values.networkProxyScheme,
        networkProxyAddress: trimmedProxyAddress,
      });
      const status = {
        tone: "success" as const,
        message: diagnostic.usesProxy
          ? "Wallhaven accepted the request with this API key through the configured proxy."
          : "Wallhaven accepted the request with this API key.",
      };
      setApiKeyStatus(status);
      enqueueToast({
        id: `settings-api-key-${Date.now()}`,
        title: "API key checked",
        description: status.message,
        tone: "success",
      });
    } catch (error) {
      const message = getErrorMessage(error, "Unable to validate the API key against Wallhaven.");
      setApiKeyStatus({ tone: "error", message });
      enqueueToast({
        id: `settings-api-key-${Date.now()}`,
        title: "API key check failed",
        description: message,
        tone: "error",
      });
    } finally {
      setIsValidatingKey(false);
    }
  };

  const testProxy = async () => {
    if (isStorageReadOnly) {
      const status = { tone: "info" as const, message: storageUnavailableReason };
      setProxyStatus(status);
      enqueueToast({
        id: `settings-proxy-${Date.now()}`,
        title: "Desktop storage unavailable",
        description: storageUnavailableReason,
        tone: "info",
      });
      return;
    }

    if (proxyAddressError) {
      const status = { tone: "error" as const, message: "Fix proxy settings before testing connectivity." };
      setProxyStatus(status);
      enqueueToast({
        id: `settings-proxy-${Date.now()}`,
        title: status.message,
        tone: "error",
      });
      return;
    }

    setIsTestingProxy(true);
    setProxyStatus(null);

    try {
      const diagnostic = await diagnoseWallhavenAccess({
        networkProxyScheme: values.networkProxyScheme,
        networkProxyAddress: trimmedProxyAddress,
      });
      const status = {
        tone: "success" as const,
        message: diagnostic.usesProxy
          ? `${proxyLabels[values.networkProxyScheme]} proxy reached Wallhaven.`
          : "Direct Wallhaven connection succeeded.",
      };
      setProxyStatus(status);
      enqueueToast({
        id: `settings-proxy-${Date.now()}`,
        title: "Connectivity checked",
        description: status.message,
        tone: "success",
      });
    } catch (error) {
      const message = getErrorMessage(error, "Unable to reach Wallhaven with the current network settings.");
      setProxyStatus({ tone: "error", message });
      enqueueToast({
        id: `settings-proxy-${Date.now()}`,
        title: "Connectivity check failed",
        description: message,
        tone: "error",
      });
    } finally {
      setIsTestingProxy(false);
    }
  };

  const resetCacheEstimate = () => {
    setConfirm({
      title: "Reset cache estimate?",
      description:
        "No cache deletion command exists yet. This only resets the displayed cache estimate; downloaded wallpaper originals stay in place.",
      confirmLabel: "Reset estimate",
      onConfirm: () => {
        setIsResettingCacheEstimate(true);
        setValue("cacheSizeBytes", 0, { shouldDirty: true, shouldTouch: true });
        setIsResettingCacheEstimate(false);
        enqueueToast({
          id: `settings-cache-${Date.now()}`,
          title: "Cache estimate reset",
          description: "No downloaded wallpaper originals were removed.",
          tone: "success",
        });
      },
    });
  };

  const submit = handleSubmit(async (formValues) => {
    if (loadError || storageUnavailableReason || directoryError || proxyAddressError) {
      return;
    }

    setSaveFeedback(null);

    try {
      const snapshot = await saveSettings({
        wallhavenKey: formValues.wallhavenKey,
        customDownloadDirectoryPath: formValues.customDownloadDirectoryPath,
        networkProxyScheme: formValues.networkProxyScheme,
        networkProxyAddress: formValues.networkProxyAddress,
        preferences: {
          launchAtLogin: formValues.launchAtLogin,
          confirmBeforeDelete: formValues.confirmBeforeDelete,
          telemetryEnabled: formValues.telemetryEnabled,
          cacheSizeBytes: formValues.cacheSizeBytes,
        },
      });

      reset({
        wallhavenKey: snapshot.wallhavenKey,
        customDownloadDirectoryPath: snapshot.downloadDirectory.customDirectoryPath,
        networkProxyScheme: snapshot.networkProxy?.scheme ?? "http",
        networkProxyAddress: snapshot.networkProxy?.address ?? "",
        ...snapshot.preferences,
      });
      useUiShellStore.setState({ confirmFailedTaskRemoval: snapshot.preferences.confirmBeforeDelete });
      setShowApiKey(false);
      setDownloadDirectory(snapshot.downloadDirectory);
      setStorageUnavailableReason(snapshot.storageUnavailableReason ?? null);
      setSaveFeedback({
        tone: "success",
        message: "Settings saved.",
      });
      enqueueToast({
        id: `settings-saved-${Date.now()}`,
        title: "Settings saved",
        description: "Future searches, downloads, and local library reads now use this configuration.",
        tone: "success",
      });
    } catch (error) {
      setSaveFeedback({
        tone: "error",
        message: getErrorMessage(error, "Failed to save settings."),
      });
    }
  });
  const onSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSaveDisabled) return;
    if (formState.defaultValues?.wallhavenKey && !values.wallhavenKey.trim()) {
      setConfirm({
        title: "Clear API key?",
        description: "Saving will remove the stored API key and apply your other changes.",
        confirmLabel: "Clear and save",
        onConfirm: () => {
          void submit();
        },
      });
      return;
    }
    void submit();
  };

  const headingBadge = isLoading
    ? { label: "Loading settings", tone: "info" as const }
    : loadError
      ? { label: "Settings unavailable", tone: "error" as const }
      : isStorageReadOnly
        ? { label: "Settings preview", tone: "warning" as const }
        : formState.isSubmitting
          ? { label: "Saving settings", tone: "info" as const }
          : formState.isDirty
            ? { label: "Unsaved changes", tone: "warning" as const }
            : { label: "Settings loaded", tone: "success" as const };

  return (
    <section className="mx-auto max-w-6xl space-y-4">
      <PageHeading title="Settings" badge={headingBadge.label} badgeTone={headingBadge.tone} />
      {isLoading && <LoadingSkeleton label="Loading settings…" />}
      {loadError && (
        <ErrorState message={loadError} title="Storage unavailable" onRetry={() => setRetry((n) => n + 1)} />
      )}
      {storageUnavailableReason && (
        <div className="app-panel p-4 text-muted-foreground" role="status">
          <p className="font-medium text-warning">Desktop settings preview</p>
          <p>{storageUnavailableReason}</p>
        </div>
      )}
      {!isLoading && (
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
            <div className="wh-settings min-w-0 divide-y">
              <section aria-labelledby="wallhaven-access-heading">
                <h2 id="wallhaven-access-heading">Wallhaven Access</h2>
                <label htmlFor="wallhavenKey">API Key</label>
                <div className="relative">
                  <input
                    autoComplete="off"
                    className="wh-control pr-24"
                    id="wallhavenKey"
                    placeholder="Optional API key"
                    spellCheck={false}
                    type={showApiKey ? "text" : "password"}
                    disabled={isEditingDisabled}
                    {...register("wallhavenKey", { onChange: clearInlineFeedback })}
                  />
                  <div className="absolute right-1 top-1 flex items-center gap-1">
                    <button
                      aria-label={showApiKey ? "Hide API key" : "Show API key"}
                      title={showApiKey ? "Hide API key" : "Show API key"}
                      className="wh-icon-button size-8"
                      disabled={isEditingDisabled}
                      onClick={() => setShowApiKey((current) => !current)}
                      type="button"
                    >
                      {showApiKey ? <EyeOff /> : <Eye />}
                    </button>
                    <button
                      aria-label="Validate key"
                      title="Validate key"
                      className="wh-icon-button size-8"
                      disabled={isValidatingKey || isEditingDisabled}
                      onClick={validateApiKey}
                      type="button"
                    >
                      {isValidatingKey ? <Spinner /> : <ShieldCheck />}
                    </button>
                  </div>
                </div>
                {formState.errors.wallhavenKey && (
                  <p role="alert" className="text-destructive">
                    {formState.errors.wallhavenKey.message}
                  </p>
                )}
                <p aria-live="polite" data-tone={apiKeyStatus?.tone}>
                  {apiKeyStatus?.message ??
                    (values.wallhavenKey
                      ? "Clear the field and save to remove the key."
                      : "Enter a key to access authenticated searches.")}
                </p>
              </section>
              <section aria-labelledby="download-directory-heading">
                <h2 id="download-directory-heading">Download Directory</h2>
                {browserManaged && <p>目录设置仅桌面端可用，文件由浏览器保存。</p>}
                <label htmlFor="customDownloadDirectoryPath">Download path</label>
                <div className="flex flex-wrap gap-2">
                  <input
                    autoComplete="off"
                    className="wh-control flex-[1_1_192px]"
                    aria-invalid={!!directoryError}
                    id="customDownloadDirectoryPath"
                    placeholder={browserManaged ? "浏览器下载目录" : "App default directory"}
                    spellCheck={false}
                    disabled={directoryDisabled}
                    {...register("customDownloadDirectoryPath", { onChange: clearInlineFeedback })}
                  />
                  <Button
                    disabled={directoryDisabled || isChoosingDirectory}
                    onClick={handleChooseDirectory}
                    type="button"
                    variant="outline"
                  >
                    <FolderOpen />
                    {isChoosingDirectory ? "Choosing" : "Choose"}
                  </Button>
                </div>
                {directoryError && (
                  <p className="text-destructive" role="alert">
                    {directoryError}
                  </p>
                )}
                <Button
                  size="sm"
                  disabled={directoryDisabled || !hasCustomDirectoryOverride}
                  onClick={() => {
                    setValue("customDownloadDirectoryPath", "", { shouldDirty: true, shouldTouch: true });
                    clearInlineFeedback();
                  }}
                  type="button"
                  variant="ghost"
                >
                  <RefreshCcw />
                  Use app default directory
                </Button>
              </section>
              <section aria-labelledby="network-heading">
                <h2 id="network-heading">Network Proxy</h2>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="wh-segments" role="group" aria-label="Protocol">
                    {proxyOptions.map((option) => (
                      <button
                        aria-pressed={values.networkProxyScheme === option.value}
                        className="px-2"
                        key={option.value}
                        disabled={directoryDisabled}
                        onClick={() => {
                          setValue("networkProxyScheme", option.value, {
                            shouldDirty: true,
                            shouldTouch: true,
                          });
                          clearInlineFeedback();
                        }}
                        type="button"
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                  <input
                    autoComplete="off"
                    aria-label="Proxy address"
                    aria-invalid={!!proxyAddressError}
                    className="wh-control flex-[1_1_160px]"
                    placeholder="127.0.0.1:7897"
                    spellCheck={false}
                    disabled={directoryDisabled}
                    {...register("networkProxyAddress", { onChange: clearInlineFeedback })}
                  />
                  <Button
                    disabled={isTestingProxy || isEditingDisabled}
                    onClick={testProxy}
                    type="button"
                    variant="outline"
                  >
                    {isTestingProxy ? <Spinner /> : <TestTube2 />}Test
                  </Button>
                </div>
                <p
                  aria-live="polite"
                  data-tone={proxyAddressError ? "error" : proxyStatus?.tone}
                  role={proxyAddressError ? "alert" : undefined}
                >
                  {proxyAddressError ??
                    proxyStatus?.message ??
                    (browserManaged ? "自定义代理仅桌面端可用，可测试当前网络连接。" : "Leave the address empty for a direct connection.")}
                </p>
              </section>
              <section aria-labelledby="advanced-heading">
                <h2 id="advanced-heading">Advanced</h2>
                {appearance}
                <Toggle
                  checked={preferences.confirmBeforeDelete}
                  disabled={isEditingDisabled}
                  label="Ask before deleting"
                  description="Also confirm removal of failed tasks. File deletion always requires confirmation."
                  onChange={(checked) =>
                    setValue("confirmBeforeDelete", checked, { shouldDirty: true, shouldTouch: true })
                  }
                />
                <Button
                  disabled={isResettingCacheEstimate || directoryDisabled || !canResetCacheEstimate}
                  onClick={resetCacheEstimate}
                  type="button"
                  variant="outline"
                >
                  {isResettingCacheEstimate ? <Spinner /> : <RefreshCcw />}Reset cache meter
                </Button>
              </section>
            </div>
            <aside
              aria-label="Effective destination"
              className="app-panel min-w-0 space-y-4 p-4 xl:sticky xl:top-0"
            >
              {browserManaged ? (
                <>
                  <h2 className="text-base font-semibold">浏览器本地设置</h2>
                  <p>API Key 仅保存在此浏览器的 localStorage。搜索和验证时会随请求发给 Wallhaven。</p>
                  <p>无需 API Key 即可搜索 SFW。搜索 NSFW 需要有效的 API Key。</p>
                  <p>下载目录和保存提示由浏览器管理。</p>
                </>
              ) : effectiveDestination ? (
                <>
                  <h2 className="text-base font-semibold">Effective destination</h2>
                  <code className="block wrap-anywhere">{effectiveDestination.effectiveDirectoryPath}</code>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={handleCopyEffectiveDirectory} type="button" variant="outline">
                      <Copy />
                      Copy path
                    </Button>
                    <Button
                      size="sm"
                      disabled={effectiveDestination.hasWarning || isRevealingDirectory || isStorageReadOnly}
                      onClick={handleRevealDirectory}
                      type="button"
                      variant="outline"
                    >
                      <FolderOpen />
                      {isRevealingDirectory ? "Revealing" : "Reveal"}
                    </Button>
                  </div>
                  <dl className="space-y-3 border-t pt-4">
                    {[
                      ["Mode", effectiveDestination.modeLabel],
                      ["Default app directory", effectiveDestination.defaultDirectoryPath],
                      ["Proxy", effectiveDestination.proxyLabel],
                      [
                        "Cache estimate",
                        `${formatBytes(values.cacheSizeBytes)} · meter reset never removes downloaded wallpaper originals.`,
                      ],
                      ["Security", securitySummary],
                    ].map(([label, value]) => (
                      <div key={label}>
                        <dt className="text-xs text-muted-foreground">{label}</dt>
                        <dd className="wrap-anywhere">{value}</dd>
                      </div>
                    ))}
                  </dl>
                </>
              ) : (
                <EmptyState title="Settings failed to load, so storage summary is unavailable." />
              )}
            </aside>
          </div>
          <div className="app-panel wh-sticky">
            <p
              aria-live="polite"
              className="min-w-0 flex-1 wrap-anywhere text-xs text-muted-foreground"
              data-tone={saveFeedback?.tone}
            >
              {saveFeedback?.message ?? (isStorageReadOnly ? "Read-only preview" : settingsFooterMessage)}
            </p>
            <Button disabled={isSaveDisabled} type="submit">
              {formState.isSubmitting ? <Spinner /> : <CheckCircle2 />}Save settings
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
