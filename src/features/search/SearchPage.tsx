import { zodResolver } from "@hookform/resolvers/zod";
import { Copy, Download, Search as SearchIcon, X, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { createPortal } from "react-dom";
import { useEnqueueDownload } from "@/features/downloads/download-provider";
import { setGalleryFavorite } from "@/application/gallery/gallery-service";
import { LoadingSkeleton } from "@/components/loading-skeleton";
import { SearchFilters } from "./components/SearchFilters";
import { searchWallpapers as searchWallpapersInService } from "@/application/search/search-service";
import type { SearchWallpaper, SearchWallpapersResponse } from "@/application/search/search.types";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { PageHeading } from "@/components/page-heading";
import { Button } from "@/components/ui/button";
import { useUiShellStore } from "@/features/shell/ui-shell-store";
import { writeClipboardText } from "@/infrastructure/browser/clipboard";
import {
  VALID_TOPLIST_RANGES,
  SEARCH_SORTINGS,
  type WallhavenPurityFilter,
  type SearchQuery,
} from "@/domain/wallhaven/models";

import { searchOptions } from "@/infrastructure/repositories";
import { WallpaperGrid } from "./components/WallpaperGrid";
import {
  getSearchPageSessionSnapshot,
  saveSearchPageSessionSnapshot,
  type SearchPageFormValues,
} from "./search-page-session";

const BULK_DOWNLOAD_CONCURRENCY = 4;

const searchSchema = z.object({
  category: z.enum(["all", "general", "anime", "people", "ga", "gp"]),
  purityPreset: z.enum(["sfw", "sketchy", "nsfw", "ws", "wn", "sn", "all"]),
  sorting: z.enum(SEARCH_SORTINGS),
  colors: z.string().optional(),
  topRange: z.enum(VALID_TOPLIST_RANGES),
  resolution: z.enum(["all", "1920x1080", "2560x1440", "3840x2160"]),
  aspectRatio: z.enum(["all", "16x9", "16x10", "21x9", "4x3", "portrait"]),
  q: z.string().max(200, "Query is unexpectedly long."),
  page: z
    .number({ error: "Enter a start page." })
    .int("Enter a whole page number.")
    .min(1, "Page must be at least 1."),
  pagesToDownload: z
    .number({ error: "Enter the number of pages to download." })
    .int("Enter a whole number of pages.")
    .min(1, "Pages to download must be at least 1."),
});

type DownloadFeedback = {
  tone: "success" | "error" | "info";
  message: string;
};

type DownloadActivityCounts = Record<string, number>;

function getErrorMessage(error: unknown, fallbackMessage: string): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }

  return fallbackMessage;
}

function buildPurityFilter(purityPreset: SearchPageFormValues["purityPreset"]): WallhavenPurityFilter {
  switch (purityPreset) {
    case "sfw":
      return { sfw: true, sketchy: false, nsfw: false };
    case "sketchy":
      return { sfw: false, sketchy: true, nsfw: false };
    case "nsfw":
      return { sfw: false, sketchy: false, nsfw: true };
    case "ws":
      return { sfw: true, sketchy: true, nsfw: false };
    case "wn":
      return { sfw: true, sketchy: false, nsfw: true };
    case "sn":
      return { sfw: false, sketchy: true, nsfw: true };
    case "all":
      return { sfw: true, sketchy: true, nsfw: true };
  }
}

function buildSearchFilters(values: SearchPageFormValues): SearchQuery {
  const baseFilters = {
    categories: values.category,
    purity: buildPurityFilter(values.purityPreset),
    q: values.q.trim(),
    page: values.page,
    ...(values.colors && { colors: values.colors }),
    ...(values.resolution === "all" ? {} : { atLeast: values.resolution }),
    ...(values.aspectRatio === "all" ? {} : { ratios: values.aspectRatio }),
  };

  if (values.sorting === "toplist") {
    return {
      ...baseFilters,
      sorting: "toplist",
      topRange: values.topRange,
    };
  }

  return {
    ...baseFilters,
    sorting: values.sorting,
  };
}

function buildFiltersForPage(filters: SearchQuery, page: number): SearchQuery {
  return {
    ...filters,
    page,
  } as SearchQuery;
}

function areFormValuesEqual(left: SearchPageFormValues | null, right: SearchPageFormValues | null): boolean {
  if (!left || !right) {
    return left === right;
  }

  return (
    left.category === right.category &&
    left.purityPreset === right.purityPreset &&
    left.sorting === right.sorting &&
    left.colors === right.colors &&
    left.topRange === right.topRange &&
    left.resolution === right.resolution &&
    left.aspectRatio === right.aspectRatio &&
    left.q === right.q &&
    left.page === right.page &&
    left.pagesToDownload === right.pagesToDownload
  );
}

function areStringArraysEqual(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function getRestoredSearchState(snapshot: ReturnType<typeof getSearchPageSessionSnapshot>) {
  if (!snapshot) {
    return {
      activeFilters: null,
      result: null,
      searchError: null,
    };
  }

  if (!areFormValuesEqual(snapshot.formValues, snapshot.submittedFormValues)) {
    return {
      activeFilters: null,
      result: null,
      searchError: null,
    };
  }

  return {
    activeFilters: snapshot.activeFilters,
    result: snapshot.result,
    searchError: snapshot.searchError,
  };
}

function getFallbackFileExtension(fileType: string): string {
  switch (fileType) {
    case "image/jpeg":
      return "jpg";
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    default:
      return "img";
  }
}

function buildDownloadFileName(wallpaper: SearchWallpaper): string {
  try {
    const pathSegments = new URL(wallpaper.path).pathname.split("/").filter(Boolean);
    const fileName = pathSegments[pathSegments.length - 1]?.trim();

    if (fileName) {
      return fileName;
    }
  } catch {
    // Fall back to a deterministic name below when the upstream URL is malformed.
  }

  return `wallhaven-${wallpaper.id}.${getFallbackFileExtension(wallpaper.fileType)}`;
}

function buildWallpaperDownloadRequest(wallpaper: SearchWallpaper) {
  return {
    wallpaperId: wallpaper.id,
    ...(wallpaper.metadata && { metadata: wallpaper.metadata }),
    imageUrl: wallpaper.path,
    fileName: buildDownloadFileName(wallpaper),
    purity: wallpaper.purity,
    category: wallpaper.category,
  };
}

function chunkWallpapers(wallpapers: SearchWallpaper[], chunkSize: number): SearchWallpaper[][] {
  const chunks: SearchWallpaper[][] = [];

  for (let index = 0; index < wallpapers.length; index += chunkSize) {
    chunks.push(wallpapers.slice(index, index + chunkSize));
  }

  return chunks;
}

function formatWallpaperCount(count: number): string {
  return `${count} wallpaper${count === 1 ? "" : "s"}`;
}

function formatSearchFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function filterOutDownloadingWallpapers(
  wallpapers: SearchWallpaper[],
  downloadingWallpaperIds: ReadonlySet<string>,
): SearchWallpaper[] {
  return wallpapers.filter((wallpaper) => !downloadingWallpaperIds.has(wallpaper.id));
}

function incrementDownloadActivity(
  currentCounts: DownloadActivityCounts,
  wallpaperIds: Iterable<string>,
): DownloadActivityCounts {
  const nextCounts = { ...currentCounts };

  for (const wallpaperId of wallpaperIds) {
    nextCounts[wallpaperId] = (nextCounts[wallpaperId] ?? 0) + 1;
  }

  return nextCounts;
}

function decrementDownloadActivity(
  currentCounts: DownloadActivityCounts,
  wallpaperIds: Iterable<string>,
): DownloadActivityCounts {
  const nextCounts = { ...currentCounts };

  for (const wallpaperId of wallpaperIds) {
    const nextCount = (nextCounts[wallpaperId] ?? 0) - 1;

    if (nextCount > 0) {
      nextCounts[wallpaperId] = nextCount;
    } else {
      delete nextCounts[wallpaperId];
    }
  }

  return nextCounts;
}

const defaults: SearchPageFormValues = {
  category: "all",
  colors: "",
  purityPreset: "sfw",
  sorting: "date_added",
  topRange: "1M",
  resolution: "all",
  aspectRatio: "16x9",
  q: "",
  page: 1,
  pagesToDownload: 1,
};

type SearchProps = {
  toolbar?: HTMLElement | null;
  filtersOpen?: boolean;
  showFilters?: () => void;
  onSearch?: () => void;
};

export function SearchPage({ toolbar, filtersOpen = true, showFilters, onSearch }: SearchProps) {
  const enqueueDownload = useEnqueueDownload();
  const enqueueToast = useUiShellStore((s) => s.enqueueToast);
  const page = useRef<HTMLElement>(null);
  const initialSessionSnapshot = getSearchPageSessionSnapshot();
  const restoredSearchState = getRestoredSearchState(initialSessionSnapshot);
  const { formState, handleSubmit, register, reset, setValue, watch } = useForm<SearchPageFormValues>({
    resolver: zodResolver(searchSchema),
    defaultValues: initialSessionSnapshot?.formValues ?? defaults,
  });
  const [submittedFormValues, setSubmittedFormValues] = useState<SearchPageFormValues | null>(
    initialSessionSnapshot?.submittedFormValues ?? null,
  );
  const [result, setResult] = useState<SearchWallpapersResponse | null>(restoredSearchState.result);
  const [searchError, setSearchError] = useState<string | null>(restoredSearchState.searchError);
  const setDownloadFeedback = (feedback: DownloadFeedback) =>
    enqueueToast({
      id: "search-action",
      title: feedback.message,
      tone: feedback.tone,
    });
  const [downloadActivityCounts, setDownloadActivityCounts] = useState<DownloadActivityCounts>({});
  const [activeFilters, setActiveFilters] = useState<SearchQuery | null>(
    restoredSearchState.activeFilters,
  );
  const [isBulkDownloading, setIsBulkDownloading] = useState(false);
  const [isSelectedDownloading, setIsSelectedDownloading] = useState(false);
  const selectedSearchIds = useUiShellStore((state) => state.selectedSearchIds);
  const setSelectedSearchIds = useUiShellStore((state) => state.setSelectedSearchIds);
  const clearSelectedSearchIds = useUiShellStore((state) => state.clearSelectedSearchIds);
  const isActiveRef = useRef(true);

  useEffect(() => {
    isActiveRef.current = true;
    return () => {
      isActiveRef.current = false;
    };
  }, []);

  const formValues = watch();

  useEffect(() => {
    saveSearchPageSessionSnapshot({
      formValues,
      submittedFormValues,
      result,
      searchError,
      activeFilters,
    });
  }, [activeFilters, formValues, result, searchError, submittedFormValues]);

  const pagesToDownload = formValues.pagesToDownload ?? 1;
  const downloadingWallpaperIdSet = useMemo(
    () => new Set(Object.keys(downloadActivityCounts)),
    [downloadActivityCounts],
  );
  const selectedWallpaperSet = useMemo(() => new Set(selectedSearchIds), [selectedSearchIds]);
  const selectedWallpapers = useMemo(
    () => result?.data.filter((wallpaper) => selectedWallpaperSet.has(wallpaper.id)) ?? [],
    [result, selectedWallpaperSet],
  );
  const selectedWallpapersToDownload = useMemo(
    () => filterOutDownloadingWallpapers(selectedWallpapers, downloadingWallpaperIdSet),
    [downloadingWallpaperIdSet, selectedWallpapers],
  );
  const canDownloadSelected =
    selectedWallpapersToDownload.length > 0 && !isSelectedDownloading && !isBulkDownloading;
  const selectedDownloadButtonLabel = isSelectedDownloading
    ? "Downloading selection…"
    : selectedWallpapers.length > 0 && selectedWallpapersToDownload.length === 0
      ? "Already downloading"
      : "Download selected";

  useEffect(() => {
    if (selectedSearchIds.length === 0) {
      return;
    }

    if (!result) {
      clearSelectedSearchIds();
      return;
    }

    const resultWallpaperIds = new Set(result.data.map((wallpaper) => wallpaper.id));
    const visibleSelectedIds = selectedSearchIds.filter((wallpaperId) => resultWallpaperIds.has(wallpaperId));

    if (!areStringArraysEqual(selectedSearchIds, visibleSelectedIds)) {
      setSelectedSearchIds(visibleSelectedIds);
    }
  }, [clearSelectedSearchIds, result, selectedSearchIds, setSelectedSearchIds]);

  const isResultAlignedWithForm = useMemo(
    () => Boolean(result && submittedFormValues && areFormValuesEqual(formValues, submittedFormValues)),
    [formValues, result, submittedFormValues],
  );
  const bulkDownloadLabel = useMemo(() => {
    if (isBulkDownloading) {
      return "Downloading pages…";
    }

    if (result && !isResultAlignedWithForm) {
      return "Search again to download";
    }

    if (pagesToDownload > 1) {
      return `Download ${pagesToDownload} pages`;
    }

    return "Download page";
  }, [isBulkDownloading, isResultAlignedWithForm, pagesToDownload, result]);
  const resultSummaryLabel = useMemo(() => {
    if (!result) {
      return null;
    }

    if (!result.data.length) return "0 results";
    return `${result.meta.total.toLocaleString()} results · Page ${result.meta.currentPage} of ${result.meta.lastPage}`;
  }, [result]);
  const inspectorWallpaper = selectedWallpapers[0] ?? null;

  const copySelectedLinks = async () => {
    if (selectedWallpapers.length === 0) {
      return;
    }

    try {
      await writeClipboardText(selectedWallpapers.map((wallpaper) => wallpaper.shortUrl).join("\n"));
      setDownloadFeedback({
        tone: "success",
        message: `Copied ${selectedWallpapers.length} Wallhaven links.`,
      });
    } catch (error) {
      setDownloadFeedback({
        tone: "error",
        message: getErrorMessage(error, "Clipboard is unavailable."),
      });
    }
  };

  const pageSeed = useRef<string | undefined>(undefined);
  const submit = handleSubmit(
    async (values) => {
      const container = page.current?.closest("main");
      if (container) container.scrollTop = 0;
      setSearchError(null);
      setResult(null);
      setSubmittedFormValues(values);
      clearSelectedSearchIds();

      try {
        const filters = buildSearchFilters(values);
        if (filters.sorting === "random" && pageSeed.current) filters.seed = pageSeed.current;
        pageSeed.current = undefined;
        const nextResult = await searchWallpapersInService(filters);
        if (filters.sorting === "random" && nextResult.meta.seed) filters.seed = nextResult.meta.seed;
        setResult(nextResult);
        setActiveFilters(filters);
      } catch (error) {
        setSearchError(getErrorMessage(error, "Search failed."));
        setActiveFilters(null);
      }
    },
    () => {
      showFilters?.();
      const container = page.current?.closest("main");
      if (container) container.scrollTop = 0;
    },
  );

  const runSearch = () => {
    if (formState.isSubmitting || isBulkDownloading) return;
    onSearch?.();
    void submit();
  };

  const onToggleSelection = (wallpaperId: string, checked: boolean) => {
    if (isSelectedDownloading) {
      return;
    }

    if (checked) {
      if (!selectedSearchIds.includes(wallpaperId)) {
        setSelectedSearchIds([...selectedSearchIds, wallpaperId]);
      }

      return;
    }

    setSelectedSearchIds(selectedSearchIds.filter((selectedId) => selectedId !== wallpaperId));
  };

  const onFavorite = async (wallpaper: SearchWallpaper) => {
    try {
      await setGalleryFavorite({
        wallpaperId: wallpaper.id,
        isFavorite: true,
        wallpaper: buildWallpaperDownloadRequest(wallpaper),
      });
      useUiShellStore.getState().invalidateArchive();
      setDownloadFeedback({ tone: "success", message: "Added to Gallery favorites." });
    } catch (error) {
      setDownloadFeedback({ tone: "error", message: getErrorMessage(error, "收藏失败，请重试。") });
    }
  };

  const onDownload = async (wallpaper: SearchWallpaper, favorite: boolean) => {
    if (downloadingWallpaperIdSet.has(wallpaper.id)) {
      return;
    }

    const downloadRequest = buildWallpaperDownloadRequest(wallpaper);

    setDownloadActivityCounts((currentCounts) => incrementDownloadActivity(currentCounts, [wallpaper.id]));
    setDownloadFeedback({
      tone: "info",
      message: `Queued ${downloadRequest.fileName}.`,
    });

    try {
      const task = await enqueueDownload(downloadRequest);
      if (task.status !== "succeeded" && task.status !== "skipped_existing") {
        if (task.status === "failed") throw new Error(task.failureReason ?? "Download failed.");
        return;
      }
      if (favorite) {
        try {
          await setGalleryFavorite({ wallpaperId: wallpaper.id, isFavorite: true });
        } catch (error) {
          throw new Error(
            "Saved, but could not add to favorites. " + getErrorMessage(error, "Retry in Gallery."),
          );
        }
        useUiShellStore.getState().invalidateArchive();
      }

      if (!isActiveRef.current) {
        return;
      }

      setDownloadFeedback({
        tone: "success",
        message: favorite
          ? "Added to Gallery favorites."
          : task.status === "skipped_existing"
            ? "Already saved."
            : `Downloaded ${downloadRequest.fileName}.`,
      });
    } catch (error) {
      if (!isActiveRef.current) {
        return;
      }

      setDownloadFeedback({
        tone: "error",
        message: getErrorMessage(error, "Download failed."),
      });
    } finally {
      if (isActiveRef.current) {
        setDownloadActivityCounts((currentCounts) =>
          decrementDownloadActivity(currentCounts, [wallpaper.id]),
        );
      }
    }
  };

  const onDownloadSelected = async () => {
    if (!canDownloadSelected) {
      return;
    }

    const selectedWallpaperIds = selectedWallpapersToDownload.map((wallpaper) => wallpaper.id);
    let processedWallpapers = 0;
    let successfulDownloads = 0;
    let failedDownloads = 0;

    setIsSelectedDownloading(true);
    setDownloadActivityCounts((currentCounts) =>
      incrementDownloadActivity(currentCounts, selectedWallpaperIds),
    );
    setDownloadFeedback({
      tone: "success",
      message: `Starting selected download for ${formatWallpaperCount(selectedWallpapersToDownload.length)}.`,
    });

    try {
      for (const chunk of chunkWallpapers(selectedWallpapersToDownload, BULK_DOWNLOAD_CONCURRENCY)) {
        const settledDownloads = await Promise.allSettled(
          chunk.map(async (wallpaper) => {
            await enqueueDownload(buildWallpaperDownloadRequest(wallpaper));
          }),
        );

        processedWallpapers += settledDownloads.length;
        successfulDownloads += settledDownloads.filter((download) => download.status === "fulfilled").length;
        failedDownloads += settledDownloads.filter((download) => download.status === "rejected").length;

        if (isActiveRef.current) {
          setDownloadFeedback({
            tone: failedDownloads > 0 ? "error" : "success",
            message: `Selected download progress: ${processedWallpapers} finished, ${failedDownloads} failed.`,
          });
        }
      }

      if (isActiveRef.current) {
        const summary =
          failedDownloads === 0
            ? `Finished downloading ${formatWallpaperCount(successfulDownloads)} from the current selection.`
            : `Finished downloading ${formatWallpaperCount(successfulDownloads)} from the current selection; ${failedDownloads} failed.`;

        setDownloadFeedback({
          tone: failedDownloads > 0 ? "error" : "success",
          message: summary,
        });
      }
    } catch (error) {
      if (isActiveRef.current) {
        setDownloadFeedback({
          tone: "error",
          message: getErrorMessage(error, "Selected download failed."),
        });
      }
    } finally {
      if (isActiveRef.current) {
        setIsSelectedDownloading(false);
        setDownloadActivityCounts((currentCounts) =>
          decrementDownloadActivity(currentCounts, selectedWallpaperIds),
        );
      }
    }
  };

  const onBulkDownload = async () => {
    if (!result || !activeFilters || !isResultAlignedWithForm || isBulkDownloading) {
      return;
    }

    const visibleWallpapersToDownload = filterOutDownloadingWallpapers(
      result.data,
      downloadingWallpaperIdSet,
    );
    const visibleWallpaperIds = visibleWallpapersToDownload.map((wallpaper) => wallpaper.id);

    setIsBulkDownloading(true);
    setDownloadActivityCounts((currentCounts) =>
      incrementDownloadActivity(currentCounts, visibleWallpaperIds),
    );
    setDownloadFeedback({
      tone: "success",
      message: `Starting bulk download from page ${activeFilters.page} for ${pagesToDownload} page${pagesToDownload === 1 ? "" : "s"}.`,
    });

    const firstPage = activeFilters.page ?? 1;
    const lastPage = Math.max(firstPage, result.meta.lastPage || firstPage);
    const finalPage = Math.min(firstPage + pagesToDownload - 1, lastPage);
    let processedWallpapers = 0;
    let successfulDownloads = 0;
    let failedDownloads = 0;

    try {
      for (let page = firstPage; page <= finalPage; page += 1) {
        const pageResult =
          page === firstPage
            ? result
            : await searchWallpapersInService(buildFiltersForPage(activeFilters, page));
        const pageWallpapersToDownload = filterOutDownloadingWallpapers(
          pageResult.data,
          downloadingWallpaperIdSet,
        );

        for (const chunk of chunkWallpapers(pageWallpapersToDownload, BULK_DOWNLOAD_CONCURRENCY)) {
          const settledDownloads = await Promise.allSettled(
            chunk.map(async (wallpaper) => {
              await enqueueDownload(buildWallpaperDownloadRequest(wallpaper));
            }),
          );

          processedWallpapers += settledDownloads.length;
          successfulDownloads += settledDownloads.filter(
            (download) => download.status === "fulfilled",
          ).length;
          failedDownloads += settledDownloads.filter((download) => download.status === "rejected").length;

          if (isActiveRef.current) {
            setDownloadFeedback({
              tone: failedDownloads > 0 ? "error" : "success",
              message: `Bulk download progress: ${processedWallpapers} finished, ${failedDownloads} failed.`,
            });
          }
        }
      }

      if (isActiveRef.current) {
        const summary =
          failedDownloads === 0
            ? `Finished downloading ${formatWallpaperCount(successfulDownloads)}.`
            : `Finished downloading ${formatWallpaperCount(successfulDownloads)}; ${failedDownloads} failed.`;

        setDownloadFeedback({
          tone: failedDownloads > 0 ? "error" : "success",
          message: summary,
        });
      }
    } catch (error) {
      if (isActiveRef.current) {
        setDownloadFeedback({
          tone: "error",
          message: getErrorMessage(error, "Bulk download failed."),
        });
      }
    } finally {
      if (isActiveRef.current) {
        setIsBulkDownloading(false);
        setDownloadActivityCounts((currentCounts) =>
          decrementDownloadActivity(currentCounts, visibleWallpaperIds),
        );
      }
    }
  };
  const searchStatus = formState.isSubmitting
    ? "Searching"
    : searchError
      ? "Search error"
      : (resultSummaryLabel ?? "Ready to search");

  const searchBox = (
    <form
      id="wallpaper-search"
      role="search"
      noValidate
      className="flex min-w-0 gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        runSearch();
      }}
    >
      <div className="relative min-w-0 flex-1">
        <SearchIcon className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground" />
        <input
          id="search-query"
          type="search"
          className="wh-control pl-10 pr-8"
          placeholder="Search wallpapers"
          aria-label="Search wallpapers"
          aria-keyshortcuts="/"
          aria-invalid={!!formState.errors.q}
          {...register("q")}
        />
        <kbd
          aria-hidden="true"
          className="pointer-events-none absolute right-3 top-3 text-xs text-muted-foreground"
        >
          /
        </kbd>
      </div>
      <Button type="submit" disabled={formState.isSubmitting || isBulkDownloading}>
        Search
      </Button>
    </form>
  );

  const resetFilters = () => reset({ ...defaults, q: formValues.q });
  const goToPage = (next: number) => {
    pageSeed.current = activeFilters?.seed;
    setValue("page", next);
    runSearch();
  };

  return (
    <section className="space-y-4" ref={page}>
      {toolbar ? createPortal(searchBox, toolbar) : searchBox}
      <SearchFilters
        register={register}
        open={filtersOpen}
        toplist={formValues.sorting === "toplist"}
        onToplist={() => setValue("sorting", "toplist")}
        onReset={resetFilters}
      />
      {Object.entries(formState.errors).map(([name, error]) => (
        <ErrorState key={name} message={error.message ?? "Check the search filters."} />
      ))}
      <section aria-label="Search results" className="space-y-4">
        <PageHeading title="Search" badge={searchStatus} badgeTone={searchError ? "error" : "info"}>
          {result && result.data.length > 0 && (
            <>
              <button
                aria-label="Previous page"
                title="Previous page"
                className="wh-icon-button"
                disabled={isBulkDownloading || !isResultAlignedWithForm || result.meta.currentPage <= 1}
                onClick={() => goToPage(result.meta.currentPage - 1)}
              >
                <ChevronLeft />
              </button>
              <button
                aria-label="Next page"
                title="Next page"
                className="wh-icon-button"
                disabled={
                  isBulkDownloading ||
                  !isResultAlignedWithForm ||
                  result.meta.currentPage >= result.meta.lastPage
                }
                onClick={() => goToPage(result.meta.currentPage + 1)}
              >
                <ChevronRight />
              </button>
              <Button
                disabled={formState.isSubmitting || isBulkDownloading || !isResultAlignedWithForm}
                variant="outline"
                onClick={onBulkDownload}
              >
                <Download />
                {bulkDownloadLabel}
              </Button>
            </>
          )}
        </PageHeading>
        {searchError && <ErrorState message={searchError} onRetry={runSearch} />}
        {formState.isSubmitting && <LoadingSkeleton grid label="Loading wallpapers…" />}
        {!formState.isSubmitting && !searchError && !result && (
          <EmptyState
            title="Start with a query"
            description="Enter a keyword or search with just the filters."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                {["Mountains", "City lights", "Ocean", "Space"].map((term) => (
                  <Button
                    key={term}
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setValue("q", term);
                      goToPage(1);
                    }}
                  >
                    {term}
                  </Button>
                ))}
              </div>
            }
          />
        )}
        {result && !result.data.length && (
          <EmptyState
            title="No wallpapers matched the current filters."
            action={
              <Button
                onClick={() => {
                  resetFilters();
                  runSearch();
                }}
              >
                Reset and search again
              </Button>
            }
          />
        )}
        {result && result.data.length > 0 && (
          <WallpaperGrid
            downloadingWallpaperIds={downloadingWallpaperIdSet}
            onDownload={onDownload}
            onFavorite={searchOptions.canFavoriteDirectly ? onFavorite : undefined}
            onToggleSelection={onToggleSelection}
            selectedWallpaperIds={selectedWallpaperSet}
            selectionDisabled={isSelectedDownloading}
            wallpapers={result.data}
          />
        )}
        {inspectorWallpaper && (
          <aside aria-label="Selection" className="app-panel wh-sticky border-primary">
            <details>
              <summary className="font-medium text-primary">{selectedWallpapers.length} selected</summary>
              <div className="mt-2 space-y-1 text-xs">
                <p>
                  {inspectorWallpaper.id} · {inspectorWallpaper.resolution} · {inspectorWallpaper.purity}
                </p>
                <p>
                  {formatSearchFileSize(inspectorWallpaper.fileSize)} · {inspectorWallpaper.fileType}
                </p>
                <p>
                  {inspectorWallpaper.views.toLocaleString()} views ·{" "}
                  {inspectorWallpaper.favorites.toLocaleString()} favorites
                </p>
                <div className="flex flex-wrap gap-2">
                  {inspectorWallpaper.colors.map((color) => (
                    <span key={color} className="inline-flex items-center gap-1">
                      <span className="size-3 rounded-full border" style={{ backgroundColor: color }} />
                      {color}
                    </span>
                  ))}
                </div>
              </div>
            </details>
            <div className="wh-selection-actions flex flex-wrap gap-2">
              <Button disabled={!canDownloadSelected} onClick={onDownloadSelected}>
                <Download />
                {selectedDownloadButtonLabel}
              </Button>
              <Button
                variant="outline"
                title="Copy links"
                aria-label="Copy links"
                onClick={copySelectedLinks}
              >
                <Copy />
                <span>Copy links</span>
              </Button>
              <button
                aria-label="Clear selection"
                title="Clear selection"
                className="wh-icon-button"
                disabled={isSelectedDownloading}
                onClick={clearSelectedSearchIds}
              >
                <X />
              </button>
            </div>
          </aside>
        )}
      </section>
    </section>
  );
}
