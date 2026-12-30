import { create } from "zustand";

export type ImageView = "grid" | "list";
export type GalleryView = ImageView;
export type GalleryCollectionShortcut = "Favorites" | "4K Ultra" | "Nature" | "Anime" | "Space";
export type ShellPanel = "quick-navigation";

export type DownloadSummary = {
  activeCount: number;
  completedCount: number;
  failedCount: number;
};
export type ToastTone = "info" | "success" | "error";

export type ShellToast = {
  id: string;
  title: string;
  description?: string;
  tone: ToastTone;
};

export type ConfirmState = {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm?: () => void;
  onCancel?: () => void;
};

export type GalleryCollectionRequest = {
  label: GalleryCollectionShortcut;
  requestId: number;
};

export const MAX_VISIBLE_TOASTS = 4;

type UiShellState = {
  confirmFailedTaskRemoval?: boolean;
  selectedSearchIds: string[];
  searchView: ImageView;
  setSearchView: (view: ImageView) => void;
  archiveRevision: number;
  invalidateArchive: () => void;
  galleryView: GalleryView;
  galleryCollectionRequest: GalleryCollectionRequest | null;
  activeGalleryCollectionShortcut: GalleryCollectionShortcut | null;
  downloadSummary: DownloadSummary;
  toasts: ShellToast[];
  confirm: ConfirmState | null;
  activeShellPanel: ShellPanel | null;
  setSelectedSearchIds: (ids: string[]) => void;
  clearSelectedSearchIds: () => void;
  setGalleryView: (view: GalleryView) => void;
  requestGalleryCollection: (label: GalleryCollectionShortcut) => void;
  setActiveGalleryCollectionShortcut: (label: GalleryCollectionShortcut | null) => void;
  setDownloadSummary: (summary: DownloadSummary) => void;
  enqueueToast: (toast: ShellToast) => void;
  dismissToast: (id: string) => void;
  setConfirm: (confirm: ConfirmState | null) => void;
  setActiveShellPanel: (panel: ShellPanel | null) => void;
};

export const defaultDownloadSummary: DownloadSummary = {
  activeCount: 0,
  completedCount: 0,
  failedCount: 0,
};

export const useUiShellStore = create<UiShellState>((set) => ({
  selectedSearchIds: [],
  searchView: "grid",
  setSearchView: (searchView) => set({ searchView }),
  archiveRevision: 0,
  invalidateArchive: () => set(s => ({ archiveRevision: s.archiveRevision + 1 })),
  galleryView: "grid",
  galleryCollectionRequest: null,
  activeGalleryCollectionShortcut: null,
  downloadSummary: { ...defaultDownloadSummary },
  toasts: [],
  confirm: null,
  activeShellPanel: null,
  setSelectedSearchIds: (ids) => {
    set({ selectedSearchIds: ids });
  },
  clearSelectedSearchIds: () => {
    set({ selectedSearchIds: [] });
  },
  setGalleryView: (view) => {
    set({ galleryView: view });
  },
  requestGalleryCollection: (label) => {
    set((state) => ({
      galleryCollectionRequest: {
        label,
        requestId: (state.galleryCollectionRequest?.requestId ?? 0) + 1,
      },
      activeGalleryCollectionShortcut: label,
    }));
  },
  setActiveGalleryCollectionShortcut: (label) => {
    set({ activeGalleryCollectionShortcut: label });
  },
  setDownloadSummary: (summary) => {
    set({ downloadSummary: { ...summary } });
  },
  enqueueToast: (toast) => {
    set((state) => ({
      toasts: [...state.toasts.filter((currentToast) => currentToast.id !== toast.id), toast].slice(
        -MAX_VISIBLE_TOASTS,
      ),
    }));
  },
  dismissToast: (id) => {
    set((state) => ({
      toasts: state.toasts.filter((toast) => toast.id !== id),
    }));
  },
  setConfirm: (confirm) => {
    set({ confirm });
  },
  setActiveShellPanel: (panel) => {
    set({ activeShellPanel: panel });
  },
}));
