import "./styles/tokens.css";
import "./styles/workspace.css";

import { createHistoryModal } from "./components/history-modal";
import { createPathModal } from "./components/path-modal";
import { createMarkdownEditor, type MarkdownEditorController } from "./editor/cm-editor";
import {
  formatErrorMessage,
  ipcClient,
  type HostIpcClient,
  type StorageConfig,
} from "./ipc/client";
import { createMarkdownPreview, type MarkdownPreviewController } from "./preview/markdown-preview";
import { createSaveQueue, type SaveQueueController, type SaveStatusSnapshot } from "./workspace/save-queue";
import { createSplitResizer, type SplitResizerController } from "./workspace/split-resizer";

export interface CloseRequestEvent {
  preventDefault(): void;
}

export interface BootstrapOptions {
  client?: HostIpcClient;
  confirmDiscard?: (errorMessage: string | null) => Promise<boolean> | boolean;
  registerCloseHandler?: (handler: (event: CloseRequestEvent) => Promise<void>) => void;
  closeWindow?: () => Promise<void> | void;
}

export interface WorkspaceRuntime {
  editor: MarkdownEditorController | null;
  preview: MarkdownPreviewController | null;
  resizer: SplitResizerController | null;
  saveQueue: SaveQueueController | null;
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
          <span>分屏: <strong id="splitRatio">50% / 50%</strong></span>
        </div>
        <div class="status-group">
          <span>Obsidian Studio</span>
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

  renderShell(root);

  const appShell = root.querySelector<HTMLElement>("#appShell")!;
  const docNameEl = root.querySelector<HTMLElement>("#docName")!;
  const newBtnEl = root.querySelector<HTMLButtonElement>("#newBtn")!;
  const historyBtnEl = root.querySelector<HTMLButtonElement>("#historyBtn")!;
  const pathBtnEl = root.querySelector<HTMLButtonElement>("#pathBtn")!;
  const savePillEl = root.querySelector<HTMLElement>("#savePill")!;
  const saveDotEl = root.querySelector<HTMLElement>("#saveDot")!;
  const saveTextEl = root.querySelector<HTMLElement>("#saveText")!;
  const workspaceEl = root.querySelector<HTMLElement>("#workspace")!;
  const editorPaneEl = root.querySelector<HTMLElement>("#editorPane")!;
  const resizerEl = root.querySelector<HTMLElement>("#resizer")!;
  const previewPaneEl = root.querySelector<HTMLElement>("#previewPane")!;
  const statusStorageDirEl = root.querySelector<HTMLElement>("#statusStorageDir")!;
  const splitRatioEl = root.querySelector<HTMLElement>("#splitRatio")!;

  let unlocked = false;
  let currentStorageDir = "";
  let lastSaveError: string | null = null;
  let allowCloseWithoutFlush = false;
  let closeInProgress = false;
  let switchInProgress = false;
  let pathModalMode: "initial" | "switch" | "recovery" = "initial";

  let editor: MarkdownEditorController | null = null;
  let preview: MarkdownPreviewController | null = null;
  let resizer: SplitResizerController | null = null;
  let saveQueue: SaveQueueController | null = null;

  const updateSavePill = (snapshot: SaveStatusSnapshot) => {
    docNameEl.textContent = snapshot.filename;
    lastSaveError = snapshot.errorMessage;

    switch (snapshot.state) {
      case "BlankNew":
        savePillEl.classList.remove("failed");
        saveDotEl.className = "save-dot";
        saveTextEl.textContent = "已就绪";
        savePillEl.removeAttribute("role");
        savePillEl.removeAttribute("tabindex");
        savePillEl.title = "";
        break;
      case "Dirty":
      case "Saving":
      case "Flushing":
        savePillEl.classList.remove("failed");
        saveDotEl.className = "save-dot saving";
        saveTextEl.textContent = "保存中…";
        savePillEl.removeAttribute("role");
        savePillEl.removeAttribute("tabindex");
        savePillEl.title = "";
        break;
      case "Saved":
        savePillEl.classList.remove("failed");
        saveDotEl.className = "save-dot";
        saveTextEl.textContent = "已自动保存";
        savePillEl.removeAttribute("role");
        savePillEl.removeAttribute("tabindex");
        savePillEl.title = "";
        break;
      case "SaveFailed":
        savePillEl.classList.add("failed");
        saveDotEl.className = "save-dot failed";
        saveTextEl.textContent = "保存失败：请检查存储路径";
        savePillEl.setAttribute("role", "button");
        savePillEl.setAttribute("tabindex", "0");
        savePillEl.title = snapshot.errorMessage ?? "点击重设存储路径";
        break;
    }
  };

  const applyStorageConfig = (config: StorageConfig) => {
    currentStorageDir = config.storage_dir;
    statusStorageDirEl.textContent = `存储路径: ${config.storage_dir}`;
    resizer?.setRatio(config.split_ratio);
  };

  const unlockWorkspace = async (config: StorageConfig) => {
    const target = await client.allocateBlankFilename();
    unlocked = true;
    currentStorageDir = config.storage_dir;
    statusStorageDirEl.textContent = `存储路径: ${config.storage_dir}`;
    docNameEl.textContent = target.filename;

    preview = createMarkdownPreview(previewPaneEl);
    saveQueue = createSaveQueue({
      client,
      initialFullPath: target.full_path,
      onStatusChange: updateSavePill,
    });
    editor = createMarkdownEditor(editorPaneEl, {
      initialDoc: "",
      onChange: (content) => {
        preview?.scheduleRender(content);
        saveQueue?.onEdit(content);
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
    saveDotEl.className = "save-dot";
    saveTextEl.textContent = "已就绪";
    editor.focus();
  };

  const resetToBlankNew = async (preallocated?: Awaited<ReturnType<HostIpcClient["allocateBlankFilename"]>>) => {
    if (!saveQueue || !editor || !preview) return;
    const target = preallocated ?? (await client.allocateBlankFilename());
    saveQueue.resetDocument(target.full_path);
    editor.resetValue("");
    preview.renderNow("");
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
        saveQueue.loadExistingDocument(doc.full_path, doc.content);
        editor.resetValue(doc.content);
        preview.renderNow(doc.content);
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

  const handleGlobalKeyDown = (event: KeyboardEvent) => {
    if (event.isComposing || event.keyCode === 229) return;
    if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return;
    if (!canRunTopbarAction()) return;

    const key = event.key.toLowerCase();
    if (key === "n") {
      event.preventDefault();
      void handleNewDocument();
    } else if (key === "o") {
      event.preventDefault();
      void handleOpenHistory();
    } else if (key === ",") {
      event.preventDefault();
      void handleOpenPathSwitch();
    }
  };

  if (typeof window !== "undefined") {
    window.addEventListener("keydown", handleGlobalKeyDown);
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
    const payload = await client.initWorkspace();
    if (payload.is_dir_valid && payload.config) {
      await unlockWorkspace(payload.config);
    } else {
      const fallbackPath =
        payload.config?.storage_dir && payload.validation_error?.code !== "CONFIG_READ_FAILED"
          ? payload.config.storage_dir
          : payload.default_dir;
      modal.open(fallbackPath, payload.validation_error?.message ?? null, {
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
    handleCloseRequested,
    destroy: () => {
      if (typeof window !== "undefined") {
        window.removeEventListener("beforeunload", handleBeforeUnload);
        window.removeEventListener("keydown", handleGlobalKeyDown);
      }
      editor?.destroy();
      preview?.destroy();
      resizer?.destroy();
      saveQueue?.destroy();
      historyModal.destroy();
      modal.destroy();
    },
  };
}

if (typeof document !== "undefined") {
  const appRoot = document.getElementById("app");
  if (appRoot) {
    void bootstrapWorkspace(appRoot);
  }
}
