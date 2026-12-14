import "./styles/tokens.css";
import "./styles/workspace.css";

import { MapMode } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { createHistoryModal } from "./components/history-modal";
import { createPathModal } from "./components/path-modal";
import { createSlashPopover, type SlashAnchorCoords } from "./components/slash-popover";
import { createThemePopover } from "./components/theme-popover";
import { createToastContainer } from "./components/toast";
import { createMarkdownEditor, type MarkdownEditorController } from "./editor/cm-editor";
import {
  formatErrorMessage,
  ipcClient,
  type HostIpcClient,
  type ImportImageResult,
  type StorageConfig,
  type WorkspaceInitPayload,
} from "./ipc/client";
import { createMarkdownPreview, type MarkdownPreviewController } from "./preview/markdown-preview";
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
          <button type="button" class="menu-btn" id="newBtn" title="Cmd/Ctrl+N" disabled>＋ 新建</button>
          <button type="button" class="menu-btn" id="historyBtn" title="Cmd/Ctrl+O" disabled>打开历史</button>
          <button type="button" class="menu-btn" id="pathBtn" title="Cmd/Ctrl+," disabled>存储路径</button>
          <button type="button" class="menu-btn theme-trigger" id="topThemeBtn" title="切换主题" aria-haspopup="listbox" disabled>
            <span class="theme-swatch"></span>
            <span>主题</span>
          </button>
          <span class="save-pill" id="savePill">
            <span class="save-dot blocked" id="saveDot"></span>
            <span id="saveText">等待配置存储路径</span>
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
          <span class="status-path" id="statusStorageDir">存储路径: 未配置</span>
          <span class="status-sep"></span>
          <span>分屏: <strong id="splitRatio">50% / 50%</strong></span>
        </div>
        <div class="status-group status-group-controls">
          <span class="status-word-count" id="wordCountLabel">0 字 · 0 字符</span>
          <span class="status-sep"></span>
          <button type="button" class="status-btn active" id="syncScrollBtn" aria-pressed="true" disabled>
            <span id="syncLabel">同步滚动: 开</span>
          </button>
          <span class="status-sep"></span>
          <button type="button" class="status-btn" id="themeBtn" aria-haspopup="listbox" disabled>
            <span class="theme-swatch"></span>
            <span id="themeNameLabel">Obsidian Studio</span>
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

    const detail = errorMessage ? `（${errorMessage}）` : "";
    scrim.innerHTML = `
      <div class="path-modal">
        <div class="pm-title">自动保存失败</div>
        <p class="pm-desc">
          当前文档仍有未保存的更改，关闭前自动落盘失败${detail}。您可以返回编辑器重设存储路径，或放弃未保存的更改并关闭窗口。
        </p>
        <div class="pm-actions">
          <button type="button" class="btn-sec" id="discardCancelBtn">返回编辑器</button>
          <button type="button" class="btn-pri" id="discardConfirmBtn">放弃更改并关闭</button>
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

  renderShell(root);

  const appShell = root.querySelector<HTMLElement>("#appShell")!;
  const docNameEl = root.querySelector<HTMLElement>("#docName")!;
  const newBtnEl = root.querySelector<HTMLButtonElement>("#newBtn")!;
  const historyBtnEl = root.querySelector<HTMLButtonElement>("#historyBtn")!;
  const pathBtnEl = root.querySelector<HTMLButtonElement>("#pathBtn")!;
  const topThemeBtnEl = root.querySelector<HTMLButtonElement>("#topThemeBtn")!;
  const savePillEl = root.querySelector<HTMLElement>("#savePill")!;
  const saveDotEl = root.querySelector<HTMLElement>("#saveDot")!;
  const saveTextEl = root.querySelector<HTMLElement>("#saveText")!;
  const workspaceEl = root.querySelector<HTMLElement>("#workspace")!;
  const editorPaneEl = root.querySelector<HTMLElement>("#editorPane")!;
  const resizerEl = root.querySelector<HTMLElement>("#resizer")!;
  const previewPaneEl = root.querySelector<HTMLElement>("#previewPane")!;
  const statusStorageDirEl = root.querySelector<HTMLElement>("#statusStorageDir")!;
  const splitRatioEl = root.querySelector<HTMLElement>("#splitRatio")!;
  const wordCountLabelEl = root.querySelector<HTMLElement>("#wordCountLabel")!;
  const syncScrollBtnEl = root.querySelector<HTMLButtonElement>("#syncScrollBtn")!;
  const syncLabelEl = root.querySelector<HTMLElement>("#syncLabel")!;
  const themeBtnEl = root.querySelector<HTMLButtonElement>("#themeBtn")!;
  const themeNameLabelEl = root.querySelector<HTMLElement>("#themeNameLabel")!;

  let unlocked = false;
  let destroyed = false;
  let unlistenDragDrop: (() => void) | null = null;
  let currentStorageDir = "";
  let assetCacheEpoch = 0;
  let lastSaveError: string | null = null;
  let allowCloseWithoutFlush = false;
  let closeInProgress = false;
  let switchInProgress = false;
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

  let editor: MarkdownEditorController | null = null;
  let preview: MarkdownPreviewController | null = null;
  let resizer: SplitResizerController | null = null;
  let saveQueue: SaveQueueController | null = null;
  let syncScroll: SyncScrollController | null = null;

  const updateWordCount = (content: string) => {
    wordCountLabelEl.textContent = formatWordCount(countWordsAndChars(content));
  };

  const renderSavePill = () => {
    if (!unlocked) return;

    if (docSaveSnapshot.state === "SaveFailed") {
      savePillEl.classList.add("failed");
      saveDotEl.className = "save-dot failed";
      saveTextEl.textContent = "保存失败：请检查存储路径";
      savePillEl.setAttribute("role", "button");
      savePillEl.setAttribute("tabindex", "0");
      savePillEl.title = docSaveSnapshot.errorMessage ?? "点击重设存储路径";
      return;
    }

    if (themeSaveFailed) {
      savePillEl.classList.add("failed");
      saveDotEl.className = "save-dot failed";
      saveTextEl.textContent = "保存失败：主题配置未落盘";
      savePillEl.removeAttribute("role");
      savePillEl.removeAttribute("tabindex");
      savePillEl.title = themeSaveError ?? "主题配置写入失败";
      return;
    }

    savePillEl.classList.remove("failed");
    savePillEl.removeAttribute("role");
    savePillEl.removeAttribute("tabindex");
    savePillEl.title = "";

    switch (docSaveSnapshot.state) {
      case "BlankNew":
        saveDotEl.className = "save-dot";
        saveTextEl.textContent = "已就绪";
        break;
      case "Dirty":
      case "Saving":
      case "Flushing":
        saveDotEl.className = "save-dot saving";
        saveTextEl.textContent = "保存中…";
        break;
      case "Saved":
        saveDotEl.className = "save-dot";
        saveTextEl.textContent = "已自动保存";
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
          themeSaveError = formatErrorMessage(err);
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
        parts.push(`已插入 ${insertedCount} 张图片`);
      }
      if (failures.length > 0) {
        parts.push(`${failures.length} 张失败（${failures[0]}）`);
      }
      if (skippedCount > 0) {
        parts.push(`单次最多处理 ${MAX_DROP_BATCH} 张，已忽略 ${skippedCount} 张`);
      }
      toast.show(parts.join("，"), insertedCount > 0 ? "warn" : "error");
    } else if (renamed.length === 1) {
      toast.show(`存在同名图片，已自动重命名为 ${renamed[0]}`, "info");
    } else if (renamed.length > 1) {
      toast.show(`存在同名图片，已自动重命名 ${renamed.length} 张图片`, "info");
    }
  };

  const importImagePaths = async (paths: string[]) => {
    if (!unlocked || !currentStorageDir || !editor) {
      toast.show("请先配置存储路径并打开文档", "warn");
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
        failures.push(formatErrorMessage(err));
      }
    }

    insertImportedImages(inserted);
    showBatchImportSummary(inserted.length, renamed, failures, skippedCount);
  };

  const importImageFileList = async (rawFiles: File[], fromClipboard: boolean) => {
    if (!unlocked || !currentStorageDir || !editor) {
      toast.show("请先配置存储路径并打开文档", "warn");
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
            failures.push("图片体积超过 10 MB 上限");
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
        failures.push(formatErrorMessage(err));
      }
    }

    insertImportedImages(inserted);
    showBatchImportSummary(inserted.length, renamed, failures, skippedCount);
  };

  const handlePickImageCommand = async () => {
    if (!unlocked || !currentStorageDir || !editor) {
      toast.show("请先配置存储路径并打开文档", "warn");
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
        toast.show(`存在同名图片，已自动重命名为 ${res.filename}`, "info");
      }
    } catch (err) {
      toast.show(formatErrorMessage(err), "error");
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
    statusStorageDirEl.textContent = `存储路径: ${config.storage_dir}`;
    resizer?.setRatio(config.split_ratio);
  };

  const unlockWorkspace = async (config: StorageConfig) => {
    const target = await client.allocateBlankFilename();
    unlocked = true;
    currentStorageDir = config.storage_dir;
    assetCacheEpoch += 1;
    statusStorageDirEl.textContent = `存储路径: ${config.storage_dir}`;
    docNameEl.textContent = target.filename;

    preview = createMarkdownPreview(previewPaneEl, {
      getStorageDir: () => currentStorageDir,
      getCacheEpoch: () => assetCacheEpoch,
      resolveAssetSrc: options.resolveAssetSrc,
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
        syncLabelEl.textContent = `同步滚动: ${enabled ? "开" : "关"}`;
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
    syncScrollBtnEl.disabled = false;
    themeBtnEl.disabled = false;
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
        return;
      }
      if (pathModalMode === "recovery") {
        applyStorageConfig(savedConfig);
        if (editor) preview?.renderNow(editor.getValue());
        if (saveQueue) {
          const ok = await saveQueue.retryWithStorageDir(savedConfig.storage_dir);
          if (!ok) {
            throw new Error(lastSaveError ?? "重新保存文档失败");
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
          throw new Error(lastSaveError ?? "当前文档保存失败，无法切换");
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
      confirmLabel: "确认并重新保存",
      onCancel: () => {
        editor?.focus();
      },
    });
  };

  const canRunTopbarAction = () =>
    unlocked &&
    !closeInProgress &&
    !switchInProgress &&
    !modal.isOpen() &&
    !historyModal.isOpen();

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
      confirmLabel: "确认切换路径",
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
    themePopover.toggle("top", topThemeBtnEl);
  });
  themeBtnEl.addEventListener("click", () => {
    if (!canRunTopbarAction()) return;
    closeSlashPopover();
    themePopover.toggle("bottom", themeBtnEl);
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

  try {
    if (initError) {
      throw initError;
    }
    if (initPayload?.is_dir_valid && initPayload.config) {
      await unlockWorkspace(initPayload.config);
    } else {
      const fallbackPath =
        initPayload?.config?.storage_dir &&
        initPayload.validation_error?.code !== "CONFIG_READ_FAILED"
          ? initPayload.config.storage_dir
          : initPayload?.default_dir ?? "~/Documents/MarkdownCat";
      modal.open(fallbackPath, initPayload?.validation_error?.message ?? null, {
        cancellable: false,
      });
    }
  } catch (err) {
    modal.open("~/Documents/MarkdownCat", formatErrorMessage(err), {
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
      themePopover.destroy();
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
