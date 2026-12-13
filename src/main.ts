import "./styles/tokens.css";
import "./styles/workspace.css";

import { createPathModal } from "./components/path-modal";
import {
  formatErrorMessage,
  ipcClient,
  type HostIpcClient,
  type StorageConfig,
} from "./ipc/client";

function clampSplitRatio(ratio: number): number {
  if (!Number.isFinite(ratio)) return 0.5;
  return Math.min(0.75, Math.max(0.25, ratio));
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
          <button type="button" class="menu-btn" id="newBtn" disabled>＋ 新建</button>
          <button type="button" class="menu-btn" id="historyBtn" disabled>打开历史</button>
          <button type="button" class="menu-btn" id="pathBtn" disabled>存储路径</button>
          <span class="save-pill" id="savePill">
            <span class="save-dot blocked" id="saveDot"></span>
            <span id="saveText">等待配置存储路径</span>
          </span>
        </div>
      </header>

      <main class="workspace" id="workspace">
        <section class="pane pane-editor" id="editorPane">
          <div class="pane-placeholder">编辑器已就绪（将在后续版本挂载 CodeMirror 6）</div>
        </section>
        <div class="resizer" id="resizer"></div>
        <section class="pane pane-preview" id="previewPane">
          <div class="pane-placeholder">实时预览已就绪（将在后续版本挂载 markdown-it）</div>
        </section>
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

export async function bootstrapWorkspace(
  root: HTMLElement,
  client: HostIpcClient = ipcClient
): Promise<void> {
  renderShell(root);

  const appShell = root.querySelector<HTMLElement>("#appShell")!;
  const docNameEl = root.querySelector<HTMLElement>("#docName")!;
  const saveDotEl = root.querySelector<HTMLElement>("#saveDot")!;
  const saveTextEl = root.querySelector<HTMLElement>("#saveText")!;
  const editorPaneEl = root.querySelector<HTMLElement>("#editorPane")!;
  const statusStorageDirEl = root.querySelector<HTMLElement>("#statusStorageDir")!;
  const splitRatioEl = root.querySelector<HTMLElement>("#splitRatio")!;

  const applyConfig = (config: StorageConfig) => {
    const ratio = clampSplitRatio(config.split_ratio);
    const leftPct = Math.round(ratio * 100);
    const rightPct = 100 - leftPct;
    editorPaneEl.style.width = `${(ratio * 100).toFixed(1)}%`;
    splitRatioEl.textContent = `${leftPct}% / ${rightPct}%`;
    statusStorageDirEl.textContent = `存储路径: ${config.storage_dir}`;
  };

  const unlockWorkspace = async (config: StorageConfig) => {
    applyConfig(config);
    const target = await client.allocateBlankFilename();
    docNameEl.textContent = target.filename;
    appShell.dataset.blocked = "false";
    saveDotEl.classList.remove("blocked");
    saveTextEl.textContent = "已就绪";
  };

  const modal = createPathModal(appShell, {
    client,
    initialPath: "",
    onConfirmed: async (savedConfig) => {
      await unlockWorkspace(savedConfig);
    },
  });

  try {
    const payload = await client.initWorkspace();
    if (payload.is_dir_valid && payload.config) {
      await unlockWorkspace(payload.config);
    } else {
      const fallbackPath =
        payload.config?.storage_dir && payload.validation_error?.code !== "CONFIG_READ_FAILED"
          ? payload.config.storage_dir
          : payload.default_dir;
      modal.open(fallbackPath, payload.validation_error?.message ?? null);
    }
  } catch (err) {
    modal.open("~/Documents/MarkdownCat", formatErrorMessage(err));
  } finally {
    void client.reportUiReady().catch(() => {
      // Telemetry hook failure must never block startup
    });
  }
}

if (typeof document !== "undefined") {
  const appRoot = document.getElementById("app");
  if (appRoot) {
    void bootstrapWorkspace(appRoot);
  }
}
