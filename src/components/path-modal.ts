import { formatLocalizedError, getLocale, setLocale, t, type LocaleId } from "../i18n";
import {
  type HostIpcClient,
  type StorageConfig,
} from "../ipc/client";

export interface PathModalOptions {
  client: HostIpcClient;
  initialPath: string;
  initialError?: string | null;
  cancellable?: boolean;
  onConfirmed: (config: StorageConfig) => Promise<void> | void;
  onCancel?: () => void;
}

export interface PathModalOpenOptions {
  cancellable?: boolean;
  confirmLabel?: string;
  confirmMode?: "default" | "switch" | "recovery";
  onCancel?: () => void;
}

export interface PathModalController {
  open(initialPath: string, initialError?: string | null, openOptions?: PathModalOpenOptions): void;
  close(): void;
  isOpen(): boolean;
  refreshLocale(): void;
  destroy(): void;
}

function getDefaultConfigPathHint(): string {
  const isWindows =
    typeof navigator !== "undefined" &&
    /Win/i.test(navigator.platform || navigator.userAgent || "");
  return isWindows
    ? "%USERPROFILE%\\.markdown-cat\\config.json"
    : "~/.markdown-cat/config.json";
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

  const configPathHint = getDefaultConfigPathHint();

  scrim.innerHTML = `
    <div class="path-modal">
      <div class="pm-header">
        <div class="pm-title" id="pathModalTitle">${t("pathModal.title")}</div>
        <div class="pm-lang-toggle" role="group" aria-label="${t("status.languageAria")}">
          <button type="button" class="pm-lang-btn" id="pmLangZhBtn" data-locale-toggle="zh-CN">中</button>
          <button type="button" class="pm-lang-btn" id="pmLangEnBtn" data-locale-toggle="en-US">EN</button>
        </div>
      </div>
      <p class="pm-desc" id="pathModalDesc">
        ${t("pathModal.desc", { configPath: configPathHint })}
      </p>
      <div class="pm-path-row">
        <div class="pm-path" id="pmPathValue"></div>
        <button type="button" class="btn-sec" id="browsePathBtn">${t("pathModal.browse")}</button>
      </div>
      <div class="pm-error" id="pmError" role="alert"></div>
      <div class="pm-actions">
        <button type="button" class="btn-sec" id="cancelPathBtn" hidden>${t("pathModal.cancel")}</button>
        <button type="button" class="btn-pri" id="confirmPathBtn">${t("pathModal.confirmDefault")}</button>
      </div>
    </div>
  `;

  container.appendChild(scrim);

  const titleEl = scrim.querySelector<HTMLElement>("#pathModalTitle")!;
  const descEl = scrim.querySelector<HTMLElement>("#pathModalDesc")!;
  const langToggleEl = scrim.querySelector<HTMLElement>(".pm-lang-toggle")!;
  const langZhBtn = scrim.querySelector<HTMLButtonElement>("#pmLangZhBtn")!;
  const langEnBtn = scrim.querySelector<HTMLButtonElement>("#pmLangEnBtn")!;
  const pathEl = scrim.querySelector<HTMLElement>("#pmPathValue")!;
  const errorEl = scrim.querySelector<HTMLElement>("#pmError")!;
  const browseBtn = scrim.querySelector<HTMLButtonElement>("#browsePathBtn")!;
  const cancelBtn = scrim.querySelector<HTMLButtonElement>("#cancelPathBtn")!;
  const confirmBtn = scrim.querySelector<HTMLButtonElement>("#confirmPathBtn")!;

  let currentPath = options.initialPath;
  let busy = false;
  let isCancellable = Boolean(options.cancellable);
  let activeOnCancel = options.onCancel;
  let activeConfirmMode: "default" | "switch" | "recovery" = "default";
  let customConfirmLabel: string | undefined;

  const getConfirmLabel = (): string => {
    if (customConfirmLabel) return customConfirmLabel;
    if (activeConfirmMode === "switch") return t("pathModal.confirmSwitch");
    if (activeConfirmMode === "recovery") return t("pathModal.confirmRecovery");
    return t("pathModal.confirmDefault");
  };

  const syncLangButtons = (locale: LocaleId = getLocale()) => {
    langZhBtn.classList.toggle("active", locale === "zh-CN");
    langZhBtn.setAttribute("aria-pressed", String(locale === "zh-CN"));
    langEnBtn.classList.toggle("active", locale === "en-US");
    langEnBtn.setAttribute("aria-pressed", String(locale === "en-US"));
  };

  const refreshLocale = () => {
    titleEl.textContent = t("pathModal.title");
    descEl.innerHTML = t("pathModal.desc", { configPath: configPathHint });
    langToggleEl.setAttribute("aria-label", t("status.languageAria"));
    browseBtn.textContent = t("pathModal.browse");
    cancelBtn.textContent = t("pathModal.cancel");
    confirmBtn.textContent = getConfirmLabel();
    syncLangButtons();
  };

  syncLangButtons();

  langZhBtn.addEventListener("click", () => {
    setLocale("zh-CN");
  });
  langEnBtn.addEventListener("click", () => {
    setLocale("en-US");
  });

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
    cancelBtn.disabled = next;
    confirmBtn.disabled = next;
  };

  const open = (
    initialPath: string,
    initialError?: string | null,
    openOptions?: PathModalOpenOptions
  ) => {
    currentPath = initialPath;
    pathEl.textContent = initialPath;
    pathEl.title = initialPath;
    isCancellable = openOptions?.cancellable ?? Boolean(options.cancellable);
    activeOnCancel = openOptions?.onCancel ?? options.onCancel;
    activeConfirmMode = openOptions?.confirmMode ?? "default";
    customConfirmLabel = openOptions?.confirmLabel;
    cancelBtn.hidden = !isCancellable;
    confirmBtn.textContent = getConfirmLabel();
    setError(initialError);
    scrim.classList.add("open");
    confirmBtn.focus();
  };

  const close = () => {
    scrim.classList.remove("open");
    setError(null);
  };

  const handleCancel = () => {
    if (busy || !isCancellable) return;
    close();
    activeOnCancel?.();
  };

  cancelBtn.addEventListener("click", handleCancel);

  scrim.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && isCancellable && !busy) {
      event.preventDefault();
      handleCancel();
    }
  });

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
      setError(formatLocalizedError(err));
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
      setError(formatLocalizedError(err));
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
    refreshLocale,
    destroy: () => scrim.remove(),
  };
}
