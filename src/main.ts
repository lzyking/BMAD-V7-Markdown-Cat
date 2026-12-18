import "./styles/tokens.css";
import "./styles/workspace.css";

import { convertFileSrc } from "@tauri-apps/api/core";
import { MapMode } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { createExportPopover } from "./components/export-popover";
import { createHistoryModal } from "./components/history-modal";
import { createLocalePopover } from "./components/locale-popover";
import { createPathModal } from "./components/path-modal";
import { createSlashPopover, type SlashAnchorCoords } from "./components/slash-popover";
import { createThemePopover } from "./components/theme-popover";
import { createToastContainer } from "./components/toast";
import { createMarkdownEditor, type MarkdownEditorController } from "./editor/cm-editor";
import {
  detectDefaultLocale,
  formatLocalizedError,
  getLocale,
  getLocalePreset,
  normalizeLocaleId,
  onLocaleChange,
  readCachedLocale,
  setLocale,
  t,
  type LocaleId,
} from "./i18n";
import {
  ipcClient,
  type HostIpcClient,
  type ImportImageResult,
  type StorageConfig,
  type WorkspaceInitPayload,
} from "./ipc/client";
import {
  createMarkdownPreview,
  extractImageReferences,
  renderMarkdownForExport,
  renderMarkdownForPdf,
  type MarkdownPreviewController,
} from "./preview/markdown-preview";
import { createSaveQueue, type SaveQueueController, type SaveStatusSnapshot } from "./workspace/save-queue";
import { createSplitResizer, type SplitResizerController } from "./workspace/split-resizer";
import { createSyncScrollController, type SyncScrollController } from "./workspace/sync-scroll";
import { filterSlashCommands, matchSlashTrigger } from "./workspace/slash-commands";
import {
  applyThemeToDocument,
  getThemePreset,
  normalizeThemeId,
  type ThemeId,
} from "./workspace/theme-manager";
import { countWordsAndChars, formatWordCount } from "./workspace/word-count";

export interface CloseRequestEvent {
  preventDefault(): void;
}

export interface DragDropEventLike {
  payload: {
    type: string;
    paths?: string[];
  };
}

export interface BootstrapOptions {
  client?: HostIpcClient;
  confirmDiscard?: (errorMessage: string | null) => Promise<boolean> | boolean;
  registerCloseHandler?: (handler: (event: CloseRequestEvent) => Promise<void>) => void;
  registerDragDropHandler?: (
    handler: (event: DragDropEventLike) => void
  ) => Promise<() => void> | (() => void) | void;
  closeWindow?: () => Promise<void> | void;
  resolveAssetSrc?: (fullPath: string) => string;
}

const MAX_DROP_BATCH = 10;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

function mimeToImageExt(mimeType: string): string {
  switch (mimeType.toLowerCase()) {
    case "image/jpeg":
      return "jpg";
    case "image/webp":
      return "webp";
    case "image/gif":
      return "gif";
    case "image/svg+xml":
      return "svg";
    case "image/png":
    default:
      return "png";
  }
}

function formatPastedImageFilename(mimeType: string, now = new Date()): string {
  const pad2 = (n: number) => String(n).padStart(2, "0");
  const pad3 = (n: number) => String(n).padStart(3, "0");
  const datePart = `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}`;
  const timePart = `${pad2(now.getHours())}${pad2(now.getMinutes())}${pad2(now.getSeconds())}`;
  const msPart = pad3(now.getMilliseconds());
  return `pasted-${datePart}-${timePart}-${msPart}.${mimeToImageExt(mimeType)}`;
}

function buildImageMarkdown(result: ImportImageResult): string {
  const alt = result.filename.replace(/\.[^.]+$/, "") || "image";
  return `![${alt}](${result.relative_path})`;
}

const PRINT_IMAGE_DECODE_TIMEOUT_MS = 3000;

function formatMissingAssetsWarning(missing: string[]): string {
  const preview = missing
    .slice(0, 3)
    .map((item) => {
      const cleaned = item.trim();
      const parts = cleaned.split(/[\\/]/);
      return parts[parts.length - 1] || cleaned;
    })
    .join(t("image.listSep"));
  const suffix = missing.length > 3 ? t("image.missingMore", { count: missing.length }) : "";
  return t("image.missingAssetsWarning", { preview, suffix });
}

function createPrintImageFallback(alt: string, rawSrc: string): HTMLElement {
  const span = document.createElement("span");
  span.className = "print-img-fallback";
  const label = alt.trim() || rawSrc.trim() || "image";
  span.textContent = t("image.unavailableFallback", { label });
  return span;
}

async function waitForPrintImages(container: HTMLElement, timeoutMs: number): Promise<void> {
  const imgs = Array.from(container.querySelectorAll("img"));
  if (imgs.length === 0) return;

  await Promise.all(
    imgs.map(
      (img) =>
        new Promise<void>((resolve) => {
          let settled = false;
          const alt = img.getAttribute("alt") ?? "";
          const rawSrc = img.dataset.rawSrc ?? img.getAttribute("src") ?? "";

          const finish = (ok: boolean) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            img.removeEventListener("load", onLoad);
            img.removeEventListener("error", onError);
            if (!ok) {
              img.replaceWith(createPrintImageFallback(alt, rawSrc));
            }
            resolve();
          };

          const verifyDecoded = () => {
            if (typeof img.decode === "function") {
              img
                .decode()
                .then(() => {
                  finish(img.complete && img.naturalWidth > 0);
                })
                .catch(() => finish(false));
            } else {
              finish(img.complete && img.naturalWidth > 0);
            }
          };

          const onLoad = () => verifyDecoded();
          const onError = () => finish(false);

          const timer = setTimeout(() => finish(false), timeoutMs);

          if (img.complete) {
            if (img.naturalWidth > 0) {
              verifyDecoded();
            } else {
              finish(false);
            }
            return;
          }

          img.addEventListener("load", onLoad, { once: true });
          img.addEventListener("error", onError, { once: true });
        })
    )
  );
}

export interface WorkspaceRuntime {
  editor: MarkdownEditorController | null;
  preview: MarkdownPreviewController | null;
  resizer: SplitResizerController | null;
  saveQueue: SaveQueueController | null;
  syncScroll: SyncScrollController | null;
  handleCloseRequested: (event: CloseRequestEvent) => Promise<void>;
  destroy(): void;
}

function isHostIpcClient(value: unknown): value is HostIpcClient {
  return typeof value === "object" && value !== null && "initWorkspace" in value;
}

function renderShell(root: HTMLElement): void {
  root.innerHTML = `
    <div class="app-shell" id="appShell" data-blocked="true">
      <header class="topbar">
        <div class="topbar-left">
          <span class="brand">Markdown Cat</span>
          <span class="doc-pill" id="docName">--</span>
        </div>
        <div class="topbar-actions">
          <button type="button" class="menu-btn" id="newBtn" title="${t("topbar.newTitle")}" disabled>${t("topbar.new")}</button>
          <button type="button" class="menu-btn" id="historyBtn" title="${t("topbar.historyTitle")}" disabled>${t("topbar.history")}</button>
          <button type="button" class="menu-btn" id="pathBtn" title="${t("topbar.pathTitle")}" disabled>${t("topbar.path")}</button>
          <button type="button" class="menu-btn theme-trigger" id="topThemeBtn" title="${t("topbar.themeTitle")}" aria-haspopup="listbox" disabled>
            <span class="theme-swatch"></span>
            <span id="topThemeLabel">${t("topbar.theme")}</span>
          </button>
          <button type="button" class="menu-btn" id="exportBtn" title="${t("topbar.exportTitle")}" aria-haspopup="menu" disabled>${t("topbar.export")}</button>
          <button type="button" class="menu-btn" id="printBtn" title="${t("topbar.printTitle")}" disabled>${t("topbar.print")}</button>
          <span class="save-pill" id="savePill">
            <span class="save-dot blocked" id="saveDot"></span>
            <span id="saveText">${t("save.waitingConfig")}</span>
          </span>
        </div>
      </header>

      <main class="workspace" id="workspace">
        <section class="pane pane-editor" id="editorPane"></section>
        <div class="resizer" id="resizer"></div>
        <section class="pane pane-preview" id="previewPane"></section>
      </main>

      <footer class="statusbar">
        <div class="status-group">
          <span class="status-path" id="statusStorageDir">${t("status.storageDirUnset")}</span>
          <span class="status-sep"></span>
          <span class="status-split"><span id="statusSplitLabel">${t("status.splitLabel")}</span> <strong id="splitRatio">50% / 50%</strong></span>
        </div>
        <div class="status-group status-group-controls">
          <span class="status-word-count" id="wordCountLabel">${formatWordCount({ words: 0, chars: 0 })}</span>
          <span class="status-sep"></span>
          <button type="button" class="status-btn active" id="syncScrollBtn" aria-pressed="true" disabled>
            <span id="syncLabel">${t("status.syncScrollOn")}</span>
          </button>
          <span class="status-sep"></span>
          <button type="button" class="status-btn" id="themeBtn" aria-haspopup="listbox" disabled>
            <span class="theme-swatch"></span>
            <span id="themeNameLabel">Obsidian Studio</span>
            <span>▾</span>
          </button>
          <span class="status-sep"></span>
          <button type="button" class="status-btn" id="localeBtn" aria-haspopup="listbox" aria-label="${t("status.languageAria")}" disabled>
            <span id="localeLabel">${getLocalePreset().label}</span>
            <span>▾</span>
          </button>
        </div>
      </footer>
    </div>
  `;
}

function showDiscardConfirmDialog(
  container: HTMLElement,
  errorMessage: string | null
): Promise<boolean> {
  return new Promise((resolve) => {
    const scrim = document.createElement("div");
    scrim.className = "scrim open";
    scrim.id = "discardScrim";
    scrim.setAttribute("role", "alertdialog");
    scrim.setAttribute("aria-modal", "true");

    const detail = errorMessage
      ? getLocale() === "zh-CN"
        ? `（${errorMessage}）`
        : ` (${errorMessage})`
      : "";
    scrim.innerHTML = `
      <div class="path-modal">
        <div class="pm-title">${t("discard.title")}</div>
        <p class="pm-desc">
          ${t("discard.desc", { detail })}
        </p>
        <div class="pm-actions">
          <button type="button" class="btn-sec" id="discardCancelBtn">${t("discard.cancel")}</button>
          <button type="button" class="btn-pri" id="discardConfirmBtn">${t("discard.confirm")}</button>
        </div>
      </div>
    `;

    container.appendChild(scrim);
    const cancelBtn = scrim.querySelector<HTMLButtonElement>("#discardCancelBtn")!;
    const confirmBtn = scrim.querySelector<HTMLButtonElement>("#discardConfirmBtn")!;

    const cleanup = (result: boolean) => {
      scrim.remove();
      resolve(result);
    };

    cancelBtn.addEventListener("click", () => cleanup(false));
    confirmBtn.addEventListener("click", () => cleanup(true));
    cancelBtn.focus();
  });
}

export async function bootstrapWorkspace(
  root: HTMLElement,
  clientOrOptions: HostIpcClient | BootstrapOptions = ipcClient
): Promise<WorkspaceRuntime> {
  const options: BootstrapOptions = isHostIpcClient(clientOrOptions)
    ? { client: clientOrOptions }
    : clientOrOptions;
  const client = options.client ?? ipcClient;

  let initPayload: WorkspaceInitPayload | null = null;
  let initError: unknown = null;
  try {
    initPayload = await client.initWorkspace();
  } catch (err) {
    initError = err;
  }

  const initialTheme = normalizeThemeId(initPayload?.config?.theme);
  applyThemeToDocument(initialTheme);

  const configLocale = normalizeLocaleId(initPayload?.config?.locale);
  const cachedLocale = readCachedLocale();
  const initialLocale = configLocale ?? cachedLocale ?? detectDefaultLocale();
  setLocale(initialLocale, {
    persistCache: Boolean(configLocale || cachedLocale),
    notify: false,
  });

  renderShell(root);

  const appShell = root.querySelector<HTMLElement>("#appShell")!;
  const docNameEl = root.querySelector<HTMLElement>("#docName")!;
  const newBtnEl = root.querySelector<HTMLButtonElement>("#newBtn")!;
  const historyBtnEl = root.querySelector<HTMLButtonElement>("#historyBtn")!;
  const pathBtnEl = root.querySelector<HTMLButtonElement>("#pathBtn")!;
  const topThemeBtnEl = root.querySelector<HTMLButtonElement>("#topThemeBtn")!;
  const topThemeLabelEl = root.querySelector<HTMLElement>("#topThemeLabel")!;
  const exportBtnEl = root.querySelector<HTMLButtonElement>("#exportBtn")!;
  const printBtnEl = root.querySelector<HTMLButtonElement>("#printBtn")!;
  const savePillEl = root.querySelector<HTMLElement>("#savePill")!;
  const saveDotEl = root.querySelector<HTMLElement>("#saveDot")!;
  const saveTextEl = root.querySelector<HTMLElement>("#saveText")!;
  const workspaceEl = root.querySelector<HTMLElement>("#workspace")!;
  const editorPaneEl = root.querySelector<HTMLElement>("#editorPane")!;
  const resizerEl = root.querySelector<HTMLElement>("#resizer")!;
  const previewPaneEl = root.querySelector<HTMLElement>("#previewPane")!;
  const statusStorageDirEl = root.querySelector<HTMLElement>("#statusStorageDir")!;
  const statusSplitLabelEl = root.querySelector<HTMLElement>("#statusSplitLabel")!;
  const splitRatioEl = root.querySelector<HTMLElement>("#splitRatio")!;
  const wordCountLabelEl = root.querySelector<HTMLElement>("#wordCountLabel")!;
  const syncScrollBtnEl = root.querySelector<HTMLButtonElement>("#syncScrollBtn")!;
  const syncLabelEl = root.querySelector<HTMLElement>("#syncLabel")!;
  const themeBtnEl = root.querySelector<HTMLButtonElement>("#themeBtn")!;
  const themeNameLabelEl = root.querySelector<HTMLElement>("#themeNameLabel")!;
  const localeBtnEl = root.querySelector<HTMLButtonElement>("#localeBtn")!;
  const localeLabelEl = root.querySelector<HTMLElement>("#localeLabel")!;

  let unlocked = false;
  let destroyed = false;
  let unlistenDragDrop: (() => void) | null = null;
  let currentStorageDir = "";
  let assetCacheEpoch = 0;
  let lastSaveError: string | null = null;
  let allowCloseWithoutFlush = false;
  let closeInProgress = false;
  let switchInProgress = false;
  let exportInProgress = false;
  let pathModalMode: "initial" | "switch" | "recovery" = "initial";
  let activeTheme: ThemeId = initialTheme;
  let docSaveSnapshot: SaveStatusSnapshot = {
    state: "BlankNew",
    filename: "--",
    fullPath: "",
    errorMessage: null,
  };
  let themeSaveFailed = false;
  let themeSaveError: string | null = null;
  let themeWriteEpoch = 0;
  let themeWriteChain: Promise<void> = Promise.resolve();
  let localeSaveFailed = false;
  let localeSaveError: string | null = null;
  let localeWriteEpoch = 0;
  let localeWriteChain: Promise<void> = Promise.resolve();

  let editor: MarkdownEditorController | null = null;
  let preview: MarkdownPreviewController | null = null;
  let resizer: SplitResizerController | null = null;
  let saveQueue: SaveQueueController | null = null;
  let syncScroll: SyncScrollController | null = null;

  const updateWordCount = (content: string) => {
    wordCountLabelEl.textContent = formatWordCount(countWordsAndChars(content));
  };

  const renderSavePill = () => {
    if (!unlocked) {
      saveTextEl.textContent = t("save.waitingConfig");
      return;
    }

    if (docSaveSnapshot.state === "SaveFailed") {
      savePillEl.classList.add("failed");
      saveDotEl.className = "save-dot failed";
      saveTextEl.textContent = t("save.failed");
      savePillEl.setAttribute("role", "button");
      savePillEl.setAttribute("tabindex", "0");
      savePillEl.title = docSaveSnapshot.errorMessage ?? t("save.failedTooltip");
      return;
    }

    if (themeSaveFailed) {
      savePillEl.classList.add("failed");
      saveDotEl.className = "save-dot failed";
      saveTextEl.textContent = t("save.themeFailed");
      savePillEl.removeAttribute("role");
      savePillEl.removeAttribute("tabindex");
      savePillEl.title = themeSaveError ?? t("save.themeFailedTooltip");
      return;
    }

    if (localeSaveFailed) {
      savePillEl.classList.add("failed");
      saveDotEl.className = "save-dot failed";
      saveTextEl.textContent = t("save.localeFailed");
      savePillEl.removeAttribute("role");
      savePillEl.removeAttribute("tabindex");
      savePillEl.title = localeSaveError ?? t("save.localeFailedTooltip");
      return;
    }

    savePillEl.classList.remove("failed");
    savePillEl.removeAttribute("role");
    savePillEl.removeAttribute("tabindex");
    savePillEl.title = "";

    switch (docSaveSnapshot.state) {
      case "BlankNew":
        saveDotEl.className = "save-dot";
        saveTextEl.textContent = t("save.ready");
        break;
      case "Dirty":
      case "Saving":
      case "Flushing":
        saveDotEl.className = "save-dot saving";
        saveTextEl.textContent = t("save.saving");
        break;
      case "Saved":
        saveDotEl.className = "save-dot";
        saveTextEl.textContent = t("save.saved");
        break;
    }
  };

  const updateSavePill = (snapshot: SaveStatusSnapshot) => {
    docNameEl.textContent = snapshot.filename;
    lastSaveError = snapshot.errorMessage;
    docSaveSnapshot = snapshot;
    renderSavePill();
  };

  const persistTheme = (themeId: ThemeId) => {
    themeWriteEpoch += 1;
    const myEpoch = themeWriteEpoch;
    themeWriteChain = themeWriteChain
      .then(async () => {
        if (myEpoch !== themeWriteEpoch) return;
        await client.updateTheme(themeId);
        if (myEpoch === themeWriteEpoch) {
          themeSaveFailed = false;
          themeSaveError = null;
          renderSavePill();
        }
      })
      .catch((err) => {
        if (myEpoch === themeWriteEpoch) {
          themeSaveFailed = true;
          themeSaveError = formatLocalizedError(err);
          renderSavePill();
        }
      });
  };

  const persistLocale = (localeId: LocaleId) => {
    if (!client.updateLocale) return;
    localeWriteEpoch += 1;
    const myEpoch = localeWriteEpoch;
    localeWriteChain = localeWriteChain
      .then(async () => {
        if (myEpoch !== localeWriteEpoch) return;
        await client.updateLocale!(localeId);
        if (myEpoch === localeWriteEpoch) {
          localeSaveFailed = false;
          localeSaveError = null;
          renderSavePill();
        }
      })
      .catch((err) => {
        if (myEpoch === localeWriteEpoch) {
          localeSaveFailed = true;
          localeSaveError = formatLocalizedError(err);
          renderSavePill();
        }
      });
  };

  const toast = createToastContainer(appShell);

  const insertImportedImages = (results: ImportImageResult[]) => {
    if (!editor || results.length === 0) return;
    const markdown = results.map(buildImageMarkdown).join("\n");
    const sel = editor.view.state.selection.main;
    editor.replaceRange(sel.from, sel.to, markdown);
    editor.focus();
  };

  const showBatchImportSummary = (
    insertedCount: number,
    renamed: string[],
    failures: string[],
    skippedCount: number
  ) => {
    if (failures.length > 0 || skippedCount > 0) {
      const parts: string[] = [];
      if (insertedCount > 0) {
        parts.push(t("image.insertedCount", { count: insertedCount }));
      }
      if (failures.length > 0) {
        parts.push(t("image.failedCount", { count: failures.length, reason: failures[0] }));
      }
      if (skippedCount > 0) {
        parts.push(t("image.skippedBatch", { max: MAX_DROP_BATCH, count: skippedCount }));
      }
      toast.show(parts.join(t("image.summarySep")), insertedCount > 0 ? "warn" : "error");
    } else if (renamed.length === 1) {
      toast.show(t("image.renamedSingle", { filename: renamed[0] }), "info");
    } else if (renamed.length > 1) {
      toast.show(t("image.renamedMulti", { count: renamed.length }), "info");
    }
  };

  const importImagePaths = async (paths: string[]) => {
    if (!unlocked || !currentStorageDir || !editor) {
      toast.show(t("image.needStorage"), "warn");
      return;
    }

    const batch = paths.slice(0, MAX_DROP_BATCH);
    const skippedCount = Math.max(0, paths.length - MAX_DROP_BATCH);
    const inserted: ImportImageResult[] = [];
    const renamed: string[] = [];
    const failures: string[] = [];

    for (const filePath of batch) {
      try {
        const res = await client.importImageFromPath(filePath);
        inserted.push(res);
        if (res.renamed_on_conflict) {
          renamed.push(res.filename);
        }
      } catch (err) {
        failures.push(formatLocalizedError(err));
      }
    }

    insertImportedImages(inserted);
    showBatchImportSummary(inserted.length, renamed, failures, skippedCount);
  };

  const importImageFileList = async (rawFiles: File[], fromClipboard: boolean) => {
    if (!unlocked || !currentStorageDir || !editor) {
      toast.show(t("image.needStorage"), "warn");
      return;
    }

    const batch = rawFiles.slice(0, MAX_DROP_BATCH);
    const skippedCount = Math.max(0, rawFiles.length - MAX_DROP_BATCH);
    const inserted: ImportImageResult[] = [];
    const renamed: string[] = [];
    const failures: string[] = [];

    for (const file of batch) {
      try {
        const localPath = (file as File & { path?: string }).path;
        let res: ImportImageResult;
        if (typeof localPath === "string" && localPath.trim().length > 0 && !fromClipboard) {
          res = await client.importImageFromPath(localPath);
        } else {
          if (file.size > MAX_IMAGE_BYTES) {
            failures.push(t("image.tooLarge"));
            continue;
          }
          const hint =
            (fromClipboard && (!file.name || /^image\.(png|jpe?g|webp|gif|svg)$/i.test(file.name))) ||
            !file.name
              ? formatPastedImageFilename(file.type || "image/png")
              : file.name;
          const buf = await file.arrayBuffer();
          res = await client.importImageFromBytes(hint, Array.from(new Uint8Array(buf)));
        }
        inserted.push(res);
        if (res.renamed_on_conflict) {
          renamed.push(res.filename);
        }
      } catch (err) {
        failures.push(formatLocalizedError(err));
      }
    }

    insertImportedImages(inserted);
    showBatchImportSummary(inserted.length, renamed, failures, skippedCount);
  };

  const handlePickImageCommand = async () => {
    if (!unlocked || !currentStorageDir || !editor) {
      toast.show(t("image.needStorage"), "warn");
      return;
    }
    try {
      const pickedPath = await client.pickImageFile();
      if (!pickedPath) {
        editor.focus();
        return;
      }
      const res = await client.importImageFromPath(pickedPath);
      insertImportedImages([res]);
      if (res.renamed_on_conflict) {
        toast.show(t("image.renamedSingle", { filename: res.filename }), "info");
      }
    } catch (err) {
      toast.show(formatLocalizedError(err), "error");
    }
  };

  const themePopover = createThemePopover(appShell, {
    initialTheme: activeTheme,
    triggers: [topThemeBtnEl, themeBtnEl],
    onSelect: (nextTheme) => {
      if (nextTheme === activeTheme) {
        return;
      }
      applyThemeUi(nextTheme);
      persistTheme(nextTheme);
    },
  });

  const exportPopover = createExportPopover(appShell, {
    triggers: [exportBtnEl],
    onSelect: (format) => {
      if (format === "html") {
        void handleExportHtml();
      } else {
        void handleExportPdf();
      }
    },
  });

  const localePopover = createLocalePopover(appShell, {
    initialLocale,
    triggers: [localeBtnEl],
    onSelect: (nextLocale) => {
      if (nextLocale === getLocale()) {
        return;
      }
      setLocale(nextLocale);
      if (unlocked) {
        persistLocale(nextLocale);
      }
    },
  });

  let slashMatchRange: { from: number; to: number } | null = null;
  let dismissedFrom: number | null = null;
  let lastEmptyQuery: string | null = null;
  let editorScrollHandler: (() => void) | null = null;

  const getCaretAnchor = (view: EditorView, pos: number): SlashAnchorCoords => {
    let coords: ReturnType<EditorView["coordsAtPos"]> = null;
    try {
      coords = view.coordsAtPos(pos);
    } catch {
      coords = null;
    }
    if (coords) {
      return { top: coords.top, bottom: coords.bottom, left: coords.left };
    }
    const rect = view.dom.getBoundingClientRect();
    return {
      top: rect.top + 20,
      bottom: rect.top + 40,
      left: rect.left + 20,
    };
  };

  const slashPopover = createSlashPopover(appShell, {
    onSelect: (cmd) => {
      if (!editor || !slashMatchRange) return;
      const { from, to } = slashMatchRange;
      if (cmd.id === "image") {
        closeSlashPopover({ resetState: true });
        editor.replaceRange(from, to, "");
        void handlePickImageCommand();
        return;
      }
      const anchor = from + cmd.selection.anchorOffset;
      const head =
        cmd.selection.headOffset !== undefined ? from + cmd.selection.headOffset : anchor;
      closeSlashPopover({ resetState: true });
      editor.replaceRange(from, to, cmd.insert, { anchor, head });
      editor.focus();
    },
    onDismiss: () => {
      if (slashMatchRange) {
        dismissedFrom = slashMatchRange.from;
      }
      slashMatchRange = null;
      lastEmptyQuery = null;
    },
  });

  function closeSlashPopover(opts?: { lockDismissed?: boolean; resetState?: boolean }) {
    if (opts?.lockDismissed && slashMatchRange) {
      dismissedFrom = slashMatchRange.from;
    }
    if (opts?.resetState) {
      dismissedFrom = null;
      lastEmptyQuery = null;
    }
    slashMatchRange = null;
    slashPopover.close();
  }

  function applyThemeUi(themeId: ThemeId) {
    activeTheme = themeId;
    applyThemeToDocument(themeId);
    themeNameLabelEl.textContent = getThemePreset(themeId).name;
    themePopover.setSelectedTheme(themeId);
  }

  applyThemeUi(initialTheme);

  const applyStorageConfig = (config: StorageConfig) => {
    currentStorageDir = config.storage_dir;
    assetCacheEpoch += 1;
    statusStorageDirEl.textContent = t("status.storageDir", { dir: config.storage_dir });
    resizer?.setRatio(config.split_ratio);
  };

  const unlockWorkspace = async (config: StorageConfig) => {
    const target = await client.allocateBlankFilename();
    unlocked = true;
    currentStorageDir = config.storage_dir;
    assetCacheEpoch += 1;
    statusStorageDirEl.textContent = t("status.storageDir", { dir: config.storage_dir });
    docNameEl.textContent = target.filename;

    preview = createMarkdownPreview(previewPaneEl, {
      getStorageDir: () => currentStorageDir,
      getCacheEpoch: () => assetCacheEpoch,
      resolveAssetSrc: options.resolveAssetSrc,
      onOpenExternalUrl: (url) => {
        if (!client.openExternalUrl) return;
        void client.openExternalUrl(url).catch((err) => {
          toast.show(t("link.openFailed", { error: formatLocalizedError(err) }), "error");
        });
      },
    });
    saveQueue = createSaveQueue({
      client,
      initialFullPath: target.full_path,
      onStatusChange: updateSavePill,
    });
    editor = createMarkdownEditor(editorPaneEl, {
      initialDoc: "",
      onChange: (content) => {
        preview?.scheduleRender(content);
        updateWordCount(content);
        saveQueue?.onEdit(content);
      },
      onDropFiles: (files) => {
        const fileArray = Array.from(files);
        if (fileArray.length === 0) return false;
        void importImageFileList(fileArray, false);
        return true;
      },
      onPasteImage: (clipboardData) => {
        const imageFiles: File[] = [];
        if (clipboardData.items) {
          for (const item of Array.from(clipboardData.items)) {
            if (item.kind === "file" && item.type.startsWith("image/")) {
              const file = item.getAsFile();
              if (file) imageFiles.push(file);
            }
          }
        }
        if (imageFiles.length === 0 && clipboardData.files) {
          for (const file of Array.from(clipboardData.files)) {
            if (file.type.startsWith("image/")) {
              imageFiles.push(file);
            }
          }
        }
        if (imageFiles.length === 0) {
          return false;
        }
        void importImageFileList(imageFiles, true);
        return true;
      },
      onSlashKey: (key) => {
        if (!slashPopover.isOpen()) {
          return false;
        }
        if (key === "ArrowDown") {
          if (slashPopover.hasMatches()) {
            slashPopover.moveSelection(1);
          }
          return true;
        }
        if (key === "ArrowUp") {
          if (slashPopover.hasMatches()) {
            slashPopover.moveSelection(-1);
          }
          return true;
        }
        if (key === "Enter") {
          if (slashPopover.hasMatches()) {
            return slashPopover.confirmSelection();
          }
          closeSlashPopover({ lockDismissed: true });
          return false;
        }
        if (key === "Escape") {
          closeSlashPopover({ lockDismissed: true });
          return true;
        }
        return false;
      },
      onUpdate: (update) => {
        if (update.view.composing) return;

        if (update.docChanged && dismissedFrom !== null) {
          const mapped = update.changes.mapPos(dismissedFrom, 1, MapMode.TrackDel);
          if (
            mapped === null ||
            mapped >= update.state.doc.length ||
            update.state.doc.sliceString(mapped, mapped + 1) !== "/"
          ) {
            dismissedFrom = null;
          } else {
            dismissedFrom = mapped;
          }
        }

        const isProgrammaticOrHistory = update.transactions.some(
          (tr) =>
            tr.isUserEvent("undo") ||
            tr.isUserEvent("redo") ||
            tr.isUserEvent("setValue")
        );
        if (isProgrammaticOrHistory) {
          closeSlashPopover();
          lastEmptyQuery = null;
          return;
        }

        const sel = update.state.selection.main;
        if (!sel.empty) {
          if (slashPopover.isOpen()) {
            closeSlashPopover();
          }
          lastEmptyQuery = null;
          return;
        }

        const head = sel.head;
        const line = update.state.doc.lineAt(head);
        const cursorInLine = head - line.from;
        const match = matchSlashTrigger(line.text, cursorInLine);

        if (!match) {
          if (slashPopover.isOpen()) {
            closeSlashPopover();
          }
          lastEmptyQuery = null;
          return;
        }

        const matchFrom = line.from + match.matchStartInLine;
        const matchTo = head;

        if (dismissedFrom !== null) {
          if (matchFrom === dismissedFrom) {
            if (slashPopover.isOpen()) {
              closeSlashPopover();
            }
            return;
          }
          dismissedFrom = null;
        }

        if (!update.docChanged) {
          if (!slashPopover.isOpen()) {
            return;
          }
          slashMatchRange = { from: matchFrom, to: matchTo };
          const matches = filterSlashCommands(match.query);
          const anchor = getCaretAnchor(update.view, head);
          if (matches.length > 0) {
            lastEmptyQuery = null;
            slashPopover.update(matches, anchor);
          } else {
            slashPopover.reposition(anchor);
          }
          return;
        }

        const matches = filterSlashCommands(match.query);
        const anchor = getCaretAnchor(update.view, head);
        slashMatchRange = { from: matchFrom, to: matchTo };

        if (matches.length > 0) {
          lastEmptyQuery = null;
          if (slashPopover.isOpen()) {
            slashPopover.update(matches, anchor);
          } else {
            slashPopover.open(matches, anchor);
          }
          return;
        }

        if (slashPopover.isOpen()) {
          if (lastEmptyQuery === null) {
            lastEmptyQuery = match.query;
            slashPopover.update([], anchor);
          } else if (match.query !== lastEmptyQuery) {
            lastEmptyQuery = match.query;
            closeSlashPopover();
          }
        } else {
          lastEmptyQuery = match.query;
        }
      },
    });
    editorScrollHandler = () => {
      if (!slashPopover.isOpen() || !editor) return;
      const head = editor.view.state.selection.main.head;
      let coords: ReturnType<EditorView["coordsAtPos"]> = null;
      try {
        coords = editor.view.coordsAtPos(head);
      } catch {
        coords = null;
      }
      if (coords) {
        const scrollerRect = editor.view.scrollDOM.getBoundingClientRect();
        if (
          scrollerRect.height > 0 &&
          (coords.bottom < scrollerRect.top || coords.top > scrollerRect.bottom)
        ) {
          closeSlashPopover();
          return;
        }
      }
      slashPopover.reposition(getCaretAnchor(editor.view, head));
    };
    editor.view.scrollDOM.addEventListener("scroll", editorScrollHandler);
    syncScroll = createSyncScrollController({
      editorScroller: editor.view.scrollDOM,
      previewScroller: previewPaneEl,
      initialEnabled: true,
      onEnabledChange: (enabled) => {
        syncScrollBtnEl.classList.toggle("active", enabled);
        syncScrollBtnEl.setAttribute("aria-pressed", String(enabled));
        syncLabelEl.textContent = t(enabled ? "status.syncScrollOn" : "status.syncScrollOff");
      },
    });
    resizer = createSplitResizer({
      resizerEl,
      workspaceEl,
      editorPaneEl,
      splitRatioEl,
      initialRatio: config.split_ratio,
      onPersistRatio: (ratio) => client.updateSplitRatio(ratio),
    });

    appShell.dataset.blocked = "false";
    newBtnEl.disabled = false;
    historyBtnEl.disabled = false;
    pathBtnEl.disabled = false;
    topThemeBtnEl.disabled = false;
    exportBtnEl.disabled = false;
    printBtnEl.disabled = false;
    syncScrollBtnEl.disabled = false;
    themeBtnEl.disabled = false;
    localeBtnEl.disabled = false;
    updateWordCount("");
    docSaveSnapshot = {
      state: "BlankNew",
      filename: target.filename,
      fullPath: target.full_path,
      errorMessage: null,
    };
    renderSavePill();
    editor.focus();
  };

  function closeFloatingPopovers(slashOpts?: { lockDismissed?: boolean; resetState?: boolean }) {
    closeSlashPopover(slashOpts);
    themePopover.close(false);
    exportPopover.close(false);
    localePopover.close(false);
  }

  const resetToBlankNew = async (preallocated?: Awaited<ReturnType<HostIpcClient["allocateBlankFilename"]>>) => {
    if (!saveQueue || !editor || !preview) return;
    closeFloatingPopovers({ resetState: true });
    const target = preallocated ?? (await client.allocateBlankFilename());
    saveQueue.resetDocument(target.full_path);
    editor.resetValue("");
    preview.renderNow("");
    updateWordCount("");
    syncScroll?.reset();
    editor.focus();
  };

  const modal = createPathModal(appShell, {
    client,
    initialPath: "",
    onConfirmed: async (savedConfig) => {
      if (!unlocked || pathModalMode === "initial") {
        await unlockWorkspace(savedConfig);
        const pendingLocale = readCachedLocale();
        if (pendingLocale && normalizeLocaleId(savedConfig.locale) !== pendingLocale) {
          persistLocale(pendingLocale);
        }
        return;
      }
      if (pathModalMode === "recovery") {
        applyStorageConfig(savedConfig);
        if (editor) preview?.renderNow(editor.getValue());
        if (saveQueue) {
          const ok = await saveQueue.retryWithStorageDir(savedConfig.storage_dir);
          if (!ok) {
            throw new Error(lastSaveError ?? t("recovery.saveFailed"));
          }
        }
        editor?.focus();
        return;
      }
      switchInProgress = true;
      try {
        const target = await client.allocateBlankFilename();
        applyStorageConfig(savedConfig);
        await resetToBlankNew(target);
      } finally {
        switchInProgress = false;
      }
    },
  });

  const historyModal = createHistoryModal(appShell, {
    client,
    onSelect: async (item) => {
      if (!saveQueue || !editor || !preview) return;
      if (
        item.full_path === saveQueue.getFullPath() &&
        saveQueue.getState() === "Saved"
      ) {
        return;
      }
      if (switchInProgress) return;
      switchInProgress = true;
      try {
        const flushed = await saveQueue.flush();
        if (!flushed) {
          throw new Error(lastSaveError ?? t("history.flushFailed"));
        }
        const doc = await client.readDocument(item.full_path);
        closeFloatingPopovers({ resetState: true });
        saveQueue.loadExistingDocument(doc.full_path, doc.content);
        editor.resetValue(doc.content);
        preview.renderNow(doc.content);
        updateWordCount(doc.content);
        syncScroll?.reset();
      } finally {
        switchInProgress = false;
      }
    },
    onClose: () => {
      editor?.focus();
    },
  });

  const openRecoveryModal = () => {
    if (!unlocked || saveQueue?.getState() !== "SaveFailed") return;
    closeFloatingPopovers();
    pathModalMode = "recovery";
    modal.open(currentStorageDir, lastSaveError, {
      cancellable: true,
      confirmMode: "recovery",
      onCancel: () => {
        editor?.focus();
      },
    });
  };

  const canRunTopbarAction = () =>
    unlocked &&
    !closeInProgress &&
    !switchInProgress &&
    !exportInProgress &&
    !modal.isOpen() &&
    !historyModal.isOpen();

  const resolveLocalAssetForPrint = (filename: string): string | null => {
    if (!filename || !currentStorageDir) return null;
    const cleanDir = currentStorageDir.replace(/[\\/]+$/, "");
    const fullPath = `${cleanDir}/assets/${filename}`;
    const baseUrl = options.resolveAssetSrc
      ? options.resolveAssetSrc(fullPath)
      : convertFileSrc(fullPath);
    return assetCacheEpoch > 0 ? `${baseUrl}?v=${assetCacheEpoch}` : baseUrl;
  };

  const getActiveDocumentStem = (): string => {
    const rawName = docSaveSnapshot.filename;
    if (rawName && rawName !== "--") {
      return rawName.replace(/\.md$/i, "") || "untitled";
    }
    return "untitled";
  };

  async function handleExportHtml(): Promise<void> {
    if (!canRunTopbarAction() || !editor) return;
    exportInProgress = true;
    try {
      const markdown = editor.getValue();
      const stem = getActiveDocumentStem();
      const defaultFilename = `${stem}.html`;
      const renderedBodyHtml = renderMarkdownForExport(markdown);
      const assetRefs = extractImageReferences(markdown);

      const res = await client.exportHtml(defaultFilename, renderedBodyHtml, stem, assetRefs);
      if (res.saved_path === null) {
        return;
      }
      if (res.missing_assets.length > 0) {
        toast.show(formatMissingAssetsWarning(res.missing_assets), "warn");
      } else {
        toast.show(t("export.htmlSuccess"), "info");
      }
    } catch (err) {
      toast.show(t("export.htmlFailed", { error: formatLocalizedError(err) }), "error");
    } finally {
      exportInProgress = false;
    }
  }

  async function runSystemPrintFlow(actionLabel: string): Promise<void> {
    if (!canRunTopbarAction() || !editor) return;
    exportInProgress = true;
    const prevPreviewScrollTop = previewPaneEl.scrollTop;
    const prevEditorScrollTop = editor.view.scrollDOM.scrollTop;
    const prevTitle = typeof document !== "undefined" ? document.title : "Markdown Cat";
    for (const stale of Array.from(document.body.querySelectorAll(".print-document"))) {
      stale.remove();
    }
    let printContainer: HTMLElement | null = null;
    let afterPrintHandler: (() => void) | null = null;
    let focusCleanupHandler: (() => void) | null = null;
    const isTauriRuntime = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

    try {
      const markdown = editor.getValue();
      const assetRefs = extractImageReferences(markdown);
      const issues = await client.checkAssetsForExport(assetRefs);
      const issueSet = new Set(issues.map((s) => s.trim()));

      if (issues.length > 0) {
        toast.show(formatMissingAssetsWarning(issues), "warn");
      }

      const safePdfHtml = renderMarkdownForPdf(markdown, {
        resolveLocalAsset: resolveLocalAssetForPrint,
        isIssueAsset: (rawSrc) => issueSet.has(rawSrc),
      });
      const article = document.createElement("article");
      article.className = "markdown-preview";
      article.innerHTML = safePdfHtml;

      printContainer = document.createElement("div");
      printContainer.className = "print-document";
      printContainer.appendChild(article);
      document.body.appendChild(printContainer);

      await waitForPrintImages(printContainer, PRINT_IMAGE_DECODE_TIMEOUT_MS);

      const cleanupPrintDom = () => {
        if (afterPrintHandler && typeof window !== "undefined") {
          window.removeEventListener("afterprint", afterPrintHandler);
          afterPrintHandler = null;
        }
        if (focusCleanupHandler && typeof window !== "undefined") {
          window.removeEventListener("focus", focusCleanupHandler);
          focusCleanupHandler = null;
        }
        if (printContainer) {
          printContainer.remove();
          printContainer = null;
        }
        if (typeof document !== "undefined") {
          document.title = prevTitle;
        }
        previewPaneEl.scrollTop = prevPreviewScrollTop;
        if (editor) {
          editor.view.scrollDOM.scrollTop = prevEditorScrollTop;
        }
      };

      afterPrintHandler = () => {
        cleanupPrintDom();
      };
      if (typeof document !== "undefined") {
        document.title = getActiveDocumentStem();
      }
      if (typeof window !== "undefined") {
        window.addEventListener("afterprint", afterPrintHandler, { once: true });
        if (isTauriRuntime) {
          focusCleanupHandler = () => {
            setTimeout(cleanupPrintDom, 300);
          };
          window.addEventListener("focus", focusCleanupHandler, { once: true });
        }
        window.print();
      }
      if (!isTauriRuntime) {
        cleanupPrintDom();
      }
    } catch (err) {
      toast.show(t("print.failed", { action: actionLabel, error: formatLocalizedError(err) }), "error");
      if (typeof document !== "undefined") {
        document.title = prevTitle;
      }
      if (printContainer) {
        printContainer.remove();
        printContainer = null;
      }
    } finally {
      if (!isTauriRuntime) {
        if (afterPrintHandler && typeof window !== "undefined") {
          window.removeEventListener("afterprint", afterPrintHandler);
        }
        if (typeof document !== "undefined") {
          document.title = prevTitle;
        }
        if (printContainer) {
          printContainer.remove();
        }
      }
      previewPaneEl.scrollTop = prevPreviewScrollTop;
      if (editor) {
        editor.view.scrollDOM.scrollTop = prevEditorScrollTop;
      }
      exportInProgress = false;
    }
  }

  async function handleExportPdf(): Promise<void> {
    if (!canRunTopbarAction() || !editor) return;
    exportInProgress = true;
    const prevPreviewScrollTop = previewPaneEl.scrollTop;
    const prevEditorScrollTop = editor.view.scrollDOM.scrollTop;
    const prevTitle = typeof document !== "undefined" ? document.title : "Markdown Cat";
    for (const stale of Array.from(document.body.querySelectorAll(".print-document"))) {
      stale.remove();
    }
    let printContainer: HTMLElement | null = null;

    try {
      const markdown = editor.getValue();
      const stem = getActiveDocumentStem();
      const assetRefs = extractImageReferences(markdown);
      const issues = await client.checkAssetsForExport(assetRefs);
      const issueSet = new Set(issues.map((s) => s.trim()));

      if (issues.length > 0) {
        toast.show(formatMissingAssetsWarning(issues), "warn");
      }

      const safePdfHtml = renderMarkdownForPdf(markdown, {
        resolveLocalAsset: resolveLocalAssetForPrint,
        isIssueAsset: (rawSrc) => issueSet.has(rawSrc),
      });
      const article = document.createElement("article");
      article.className = "markdown-preview";
      article.innerHTML = safePdfHtml;

      printContainer = document.createElement("div");
      printContainer.className = "print-document";
      printContainer.appendChild(article);
      document.body.appendChild(printContainer);

      await waitForPrintImages(printContainer, PRINT_IMAGE_DECODE_TIMEOUT_MS);

      if (typeof document !== "undefined") {
        document.title = stem;
      }
      const savedPath = await client.exportPdf(`${stem}.pdf`);
      if (savedPath === null) {
        return;
      }
      if (issues.length === 0) {
        toast.show(t("export.pdfSuccess"), "info");
      }
    } catch (err) {
      toast.show(t("export.pdfFailed", { error: formatLocalizedError(err) }), "error");
    } finally {
      if (typeof document !== "undefined") {
        document.title = prevTitle;
      }
      if (printContainer) {
        printContainer.remove();
        printContainer = null;
      }
      previewPaneEl.scrollTop = prevPreviewScrollTop;
      if (editor) {
        editor.view.scrollDOM.scrollTop = prevEditorScrollTop;
      }
      exportInProgress = false;
    }
  }

  async function handlePrint(): Promise<void> {
    await runSystemPrintFlow(t("print.actionLabel"));
  }

  const handleNewDocument = async () => {
    if (!canRunTopbarAction() || !saveQueue) return;
    switchInProgress = true;
    let flushed = false;
    try {
      flushed = await saveQueue.flush();
      if (!flushed) {
        return;
      }
      await resetToBlankNew();
    } finally {
      switchInProgress = false;
      if (!flushed) {
        openRecoveryModal();
      }
    }
  };

  const handleOpenHistory = async () => {
    if (!canRunTopbarAction()) return;
    closeFloatingPopovers();
    await historyModal.open();
  };

  const handleOpenPathSwitch = async () => {
    if (!canRunTopbarAction() || !saveQueue) return;
    if (saveQueue.getState() === "SaveFailed") {
      openRecoveryModal();
      return;
    }

    switchInProgress = true;
    let flushed = false;
    try {
      flushed = await saveQueue.flush();
    } finally {
      switchInProgress = false;
    }

    if (!flushed) {
      openRecoveryModal();
      return;
    }

    closeFloatingPopovers();
    pathModalMode = "switch";
    modal.open(currentStorageDir, null, {
      cancellable: true,
      confirmMode: "switch",
      onCancel: () => {
        editor?.focus();
      },
    });
  };

  newBtnEl.addEventListener("click", () => {
    void handleNewDocument();
  });
  historyBtnEl.addEventListener("click", () => {
    void handleOpenHistory();
  });
  pathBtnEl.addEventListener("click", () => {
    void handleOpenPathSwitch();
  });
  topThemeBtnEl.addEventListener("click", () => {
    if (!canRunTopbarAction()) return;
    closeSlashPopover();
    exportPopover.close(false);
    localePopover.close(false);
    themePopover.toggle("top", topThemeBtnEl);
  });
  exportBtnEl.addEventListener("click", () => {
    if (!canRunTopbarAction()) return;
    closeSlashPopover();
    themePopover.close(false);
    localePopover.close(false);
    exportPopover.toggle(exportBtnEl);
  });
  printBtnEl.addEventListener("click", () => {
    if (!canRunTopbarAction()) return;
    closeSlashPopover();
    themePopover.close(false);
    exportPopover.close(false);
    localePopover.close(false);
    void handlePrint();
  });
  themeBtnEl.addEventListener("click", () => {
    if (!canRunTopbarAction()) return;
    closeSlashPopover();
    exportPopover.close(false);
    localePopover.close(false);
    themePopover.toggle("bottom", themeBtnEl);
  });
  localeBtnEl.addEventListener("click", () => {
    if (!canRunTopbarAction()) return;
    closeSlashPopover();
    exportPopover.close(false);
    themePopover.close(false);
    localePopover.toggle(localeBtnEl);
  });
  syncScrollBtnEl.addEventListener("click", () => {
    if (!unlocked) return;
    syncScroll?.toggle();
  });

  const handleGlobalKeyDown = (event: KeyboardEvent) => {
    if (
      event.isComposing ||
      event.keyCode === 229 ||
      event.defaultPrevented ||
      slashPopover.isOpen()
    ) {
      return;
    }
    if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return;
    if (!canRunTopbarAction()) return;

    const key = event.key.toLowerCase();
    if (key === "n") {
      event.preventDefault();
      themePopover.close(false);
      void handleNewDocument();
    } else if (key === "o") {
      event.preventDefault();
      void handleOpenHistory();
    } else if (key === ",") {
      event.preventDefault();
      void handleOpenPathSwitch();
    }
  };

  const handleWindowResize = () => {
    if (!slashPopover.isOpen() || !editor) return;
    const head = editor.view.state.selection.main.head;
    slashPopover.reposition(getCaretAnchor(editor.view, head));
  };

  if (typeof window !== "undefined") {
    window.addEventListener("keydown", handleGlobalKeyDown);
    window.addEventListener("resize", handleWindowResize);
  }

  savePillEl.addEventListener("click", openRecoveryModal);
  savePillEl.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openRecoveryModal();
    }
  });

  const performWindowClose = async () => {
    if (options.closeWindow) {
      await options.closeWindow();
      return;
    }
    if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      await getCurrentWindow().destroy();
    }
  };

  const handleCloseRequested = async (event: CloseRequestEvent) => {
    if (allowCloseWithoutFlush || !saveQueue || !saveQueue.needsFlush()) {
      return;
    }

    event.preventDefault();
    if (closeInProgress) {
      return;
    }

    closeInProgress = true;
    try {
      const flushed = await saveQueue.flush();
      if (flushed) {
        allowCloseWithoutFlush = true;
        await performWindowClose();
        return;
      }

      const confirmDiscard =
        options.confirmDiscard ??
        ((errMsg: string | null) => showDiscardConfirmDialog(appShell, errMsg));
      const shouldDiscard = await confirmDiscard(lastSaveError);
      if (shouldDiscard) {
        allowCloseWithoutFlush = true;
        await performWindowClose();
      }
    } finally {
      if (!allowCloseWithoutFlush) {
        closeInProgress = false;
      }
    }
  };

  if (options.registerCloseHandler) {
    options.registerCloseHandler(handleCloseRequested);
  } else if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
    void import("@tauri-apps/api/window").then(({ getCurrentWindow }) => {
      void getCurrentWindow().onCloseRequested(handleCloseRequested);
    });
  }

  const onDragDrop = (event: DragDropEventLike) => {
    if (event.payload.type !== "drop" || !event.payload.paths?.length) {
      return;
    }
    void importImagePaths(event.payload.paths);
  };

  if (options.registerDragDropHandler) {
    const maybeUnlisten = options.registerDragDropHandler(onDragDrop);
    void Promise.resolve(maybeUnlisten).then((unlisten) => {
      if (typeof unlisten === "function") {
        if (destroyed) {
          unlisten();
        } else {
          unlistenDragDrop = unlisten;
        }
      }
    });
  } else if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
    void import("@tauri-apps/api/webviewWindow")
      .then(({ getCurrentWebviewWindow }) => getCurrentWebviewWindow().onDragDropEvent(onDragDrop))
      .then((unlisten) => {
        if (destroyed) {
          unlisten();
        } else {
          unlistenDragDrop = unlisten;
        }
      });
  }

  const handleBeforeUnload = (event: BeforeUnloadEvent) => {
    if (allowCloseWithoutFlush || !saveQueue || !saveQueue.needsFlush()) {
      return;
    }
    void saveQueue.flush();
    event.preventDefault();
  };
  if (typeof window !== "undefined") {
    window.addEventListener("beforeunload", handleBeforeUnload);
  }

  const refreshLocaleUi = (nextLocale: LocaleId) => {
    newBtnEl.textContent = t("topbar.new");
    newBtnEl.title = t("topbar.newTitle");
    historyBtnEl.textContent = t("topbar.history");
    historyBtnEl.title = t("topbar.historyTitle");
    pathBtnEl.textContent = t("topbar.path");
    pathBtnEl.title = t("topbar.pathTitle");
    topThemeBtnEl.title = t("topbar.themeTitle");
    topThemeLabelEl.textContent = t("topbar.theme");
    exportBtnEl.textContent = t("topbar.export");
    exportBtnEl.title = t("topbar.exportTitle");
    printBtnEl.textContent = t("topbar.print");
    printBtnEl.title = t("topbar.printTitle");

    statusStorageDirEl.textContent = currentStorageDir
      ? t("status.storageDir", { dir: currentStorageDir })
      : t("status.storageDirUnset");
    statusSplitLabelEl.textContent = t("status.splitLabel");
    updateWordCount(editor?.getValue() ?? "");
    const syncEnabled = syncScroll?.isEnabled() ?? true;
    syncLabelEl.textContent = t(syncEnabled ? "status.syncScrollOn" : "status.syncScrollOff");
    localeBtnEl.setAttribute("aria-label", t("status.languageAria"));
    localeLabelEl.textContent = getLocalePreset(nextLocale).label;

    localePopover.setSelectedLocale(nextLocale);
    localePopover.refreshLocale();
    themePopover.refreshLocale();
    exportPopover.refreshLocale();
    slashPopover.refreshLocale();
    modal.refreshLocale();
    historyModal.refreshLocale();
    editor?.setPlaceholder(t("editor.placeholder"));
    renderSavePill();
  };

  const unsubscribeLocale = onLocaleChange(refreshLocaleUi);

  try {
    if (initError) {
      throw initError;
    }
    if (initPayload?.is_dir_valid && initPayload.config) {
      await unlockWorkspace(initPayload.config);
      if (!configLocale && cachedLocale) {
        persistLocale(cachedLocale);
      }
    } else {
      const fallbackPath =
        initPayload?.config?.storage_dir &&
        initPayload.validation_error?.code !== "CONFIG_READ_FAILED"
          ? initPayload.config.storage_dir
          : initPayload?.default_dir ?? "~/Documents/MarkdownCat";
      const initialErr = initPayload?.validation_error
        ? formatLocalizedError(initPayload.validation_error)
        : null;
      modal.open(fallbackPath, initialErr, {
        cancellable: false,
      });
    }
  } catch (err) {
    modal.open("~/Documents/MarkdownCat", formatLocalizedError(err), {
      cancellable: false,
    });
  } finally {
    void client.reportUiReady().catch(() => {
      // Telemetry hook failure must never block startup
    });
  }

  return {
    editor,
    preview,
    resizer,
    saveQueue,
    syncScroll,
    handleCloseRequested,
    destroy: () => {
      destroyed = true;
      if (unlistenDragDrop) {
        unlistenDragDrop();
        unlistenDragDrop = null;
      }
      if (typeof window !== "undefined") {
        window.removeEventListener("beforeunload", handleBeforeUnload);
        window.removeEventListener("keydown", handleGlobalKeyDown);
        window.removeEventListener("resize", handleWindowResize);
      }
      if (editor && editorScrollHandler) {
        editor.view.scrollDOM.removeEventListener("scroll", editorScrollHandler);
      }
      slashPopover.destroy();
      syncScroll?.destroy();
      localePopover.destroy();
      themePopover.destroy();
      exportPopover.destroy();
      unsubscribeLocale();
      editor?.destroy();
      preview?.destroy();
      resizer?.destroy();
      saveQueue?.destroy();
      historyModal.destroy();
      modal.destroy();
      toast.destroy();
    },
  };
}

if (typeof document !== "undefined") {
  const appRoot = document.getElementById("app");
  if (appRoot) {
    void bootstrapWorkspace(appRoot);
  }
}
