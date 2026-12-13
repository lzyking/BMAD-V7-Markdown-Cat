import {
  formatErrorMessage,
  type HostIpcClient,
  type StorageConfig,
} from "../ipc/client";

export interface PathModalOptions {
  client: HostIpcClient;
  initialPath: string;
  initialError?: string | null;
  onConfirmed: (config: StorageConfig) => Promise<void> | void;
}

export interface PathModalController {
  open(initialPath: string, initialError?: string | null): void;
  close(): void;
  isOpen(): boolean;
  destroy(): void;
}

export function createPathModal(
  container: HTMLElement,
  options: PathModalOptions
): PathModalController {
  const scrim = document.createElement("div");
  scrim.className = "scrim";
  scrim.id = "pathScrim";
  scrim.setAttribute("role", "dialog");
  scrim.setAttribute("aria-modal", "true");
  scrim.setAttribute("aria-labelledby", "pathModalTitle");

  scrim.innerHTML = `
    <div class="path-modal">
      <div class="pm-title" id="pathModalTitle">请选择文档存储文件夹</div>
      <p class="pm-desc">
        Markdown Cat 需要一个可写的本地文件夹来保存自动命名的 <code>.md</code> 文档，配置仅保存在用户目录 <code>~/.markdown-cat/config.json</code>。
      </p>
      <div class="pm-path-row">
        <div class="pm-path" id="pmPathValue"></div>
        <button type="button" class="btn-sec" id="browsePathBtn">选择文件夹…</button>
      </div>
      <div class="pm-error" id="pmError" role="alert"></div>
      <div class="pm-actions">
        <button type="button" class="btn-pri" id="confirmPathBtn">确认并开始写作</button>
      </div>
    </div>
  `;

  container.appendChild(scrim);

  const pathEl = scrim.querySelector<HTMLElement>("#pmPathValue")!;
  const errorEl = scrim.querySelector<HTMLElement>("#pmError")!;
  const browseBtn = scrim.querySelector<HTMLButtonElement>("#browsePathBtn")!;
  const confirmBtn = scrim.querySelector<HTMLButtonElement>("#confirmPathBtn")!;

  let currentPath = options.initialPath;
  let busy = false;

  const setError = (msg: string | null | undefined) => {
    if (msg && msg.trim().length > 0) {
      errorEl.textContent = msg;
      errorEl.classList.add("visible");
    } else {
      errorEl.textContent = "";
      errorEl.classList.remove("visible");
    }
  };

  const setBusy = (next: boolean) => {
    busy = next;
    browseBtn.disabled = next;
    confirmBtn.disabled = next;
  };

  const open = (initialPath: string, initialError?: string | null) => {
    currentPath = initialPath;
    pathEl.textContent = initialPath;
    pathEl.title = initialPath;
    setError(initialError);
    scrim.classList.add("open");
    confirmBtn.focus();
  };

  const close = () => {
    scrim.classList.remove("open");
    setError(null);
  };

  browseBtn.addEventListener("click", async () => {
    if (busy) return;
    setBusy(true);
    try {
      const picked = await options.client.pickStorageDir();
      if (picked) {
        currentPath = picked;
        pathEl.textContent = picked;
        pathEl.title = picked;
        setError(null);
      }
    } catch (err) {
      setError(formatErrorMessage(err));
    } finally {
      setBusy(false);
    }
  });

  confirmBtn.addEventListener("click", async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const saved = await options.client.validateAndSaveStorageDir(currentPath);
      await options.onConfirmed(saved);
      close();
    } catch (err) {
      setError(formatErrorMessage(err));
    } finally {
      setBusy(false);
    }
  });

  if (options.initialPath) {
    pathEl.textContent = options.initialPath;
    pathEl.title = options.initialPath;
  }
  if (options.initialError) {
    setError(options.initialError);
  }

  return {
    open,
    close,
    isOpen: () => scrim.classList.contains("open"),
    destroy: () => scrim.remove(),
  };
}
