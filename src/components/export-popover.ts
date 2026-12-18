import { t, type TranslationKey } from "../i18n";

export type ExportFormat = "html" | "pdf";

export interface ExportPopoverOptions {
  triggers?: HTMLElement[];
  onSelect: (format: ExportFormat) => void;
}

export interface ExportPopoverController {
  toggle(triggerEl?: HTMLElement): void;
  close(restoreFocus?: boolean): void;
  isOpen(): boolean;
  refreshLocale(): void;
  destroy(): void;
}

interface ExportOptionMeta {
  format: ExportFormat;
  labelKey: TranslationKey;
  extLabel: string;
  descKey: TranslationKey;
}

const EXPORT_OPTIONS: ExportOptionMeta[] = [
  {
    format: "html",
    labelKey: "export.htmlLabel",
    extLabel: ".html",
    descKey: "export.htmlDesc",
  },
  {
    format: "pdf",
    labelKey: "export.pdfLabel",
    extLabel: ".pdf",
    descKey: "export.pdfDesc",
  },
];

export function createExportPopover(
  container: HTMLElement,
  options: ExportPopoverOptions
): ExportPopoverController {
  let activeIndex = 0;
  let open = false;
  let returnFocusEl: HTMLElement | null = null;

  const popover = document.createElement("div");
  popover.className = "export-popover";
  popover.id = "exportPopover";
  popover.setAttribute("role", "menu");
  popover.setAttribute("aria-label", t("export.ariaLabel"));

  const header = document.createElement("div");
  header.className = "export-popover-header";
  header.textContent = t("export.header");
  popover.appendChild(header);

  const optionEls: HTMLButtonElement[] = EXPORT_OPTIONS.map((item) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "export-option";
    btn.dataset.exportFormat = item.format;
    btn.setAttribute("role", "menuitem");
    btn.innerHTML = `
      <span class="export-option-main">
        <span class="export-option-title">${t(item.labelKey)}</span>
        <span class="export-option-desc">${t(item.descKey)}</span>
      </span>
      <span class="export-option-ext">${item.extLabel}</span>
    `;
    popover.appendChild(btn);
    return btn;
  });

  container.appendChild(popover);

  const syncOptionStates = (focusActive: boolean) => {
    optionEls.forEach((btn, idx) => {
      const isActive = idx === activeIndex;
      btn.classList.toggle("active", isActive);
      btn.tabIndex = isActive ? 0 : -1;
      if (focusActive && isActive) {
        btn.focus();
      }
    });
  };

  const close = (restoreFocus = true) => {
    if (!open) return;
    open = false;
    popover.classList.remove("open");
    const targetToFocus = returnFocusEl;
    returnFocusEl = null;
    if (restoreFocus && targetToFocus && targetToFocus.isConnected) {
      targetToFocus.focus();
    }
  };

  const selectFormat = (format: ExportFormat) => {
    close(false);
    options.onSelect(format);
  };

  const toggle = (triggerEl?: HTMLElement) => {
    if (open) {
      close(true);
      return;
    }

    if (triggerEl) {
      returnFocusEl = triggerEl;
    }
    open = true;
    activeIndex = 0;
    popover.classList.add("open");
    syncOptionStates(true);
  };

  const handleOptionClicks = optionEls.map((btn, idx) => {
    const handler = () => {
      activeIndex = idx;
      const format = btn.dataset.exportFormat as ExportFormat;
      selectFormat(format);
    };
    btn.addEventListener("click", handler);
    return { btn, handler };
  });

  const handlePopoverKeyDown = (event: KeyboardEvent) => {
    if (!open) return;
    if (event.isComposing || event.keyCode === 229) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      activeIndex = (activeIndex + 1) % EXPORT_OPTIONS.length;
      syncOptionStates(true);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      activeIndex = (activeIndex - 1 + EXPORT_OPTIONS.length) % EXPORT_OPTIONS.length;
      syncOptionStates(true);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const item = EXPORT_OPTIONS[activeIndex];
      if (item) {
        selectFormat(item.format);
      }
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close(true);
    }
  };

  const handleDocumentClick = (event: MouseEvent) => {
    if (!open) return;
    const target = event.target;
    if (!(target instanceof Node)) return;
    if (popover.contains(target)) return;
    if (options.triggers?.some((trigger) => trigger.contains(target))) return;

    const active = document.activeElement;
    const shouldRestoreFocus =
      active === null || active === document.body || popover.contains(active);
    close(shouldRestoreFocus);
  };

  const handleDocumentKeyDown = (event: KeyboardEvent) => {
    if (!open || event.isComposing || event.keyCode === 229) return;
    if (event.key === "Escape" && !popover.contains(event.target as Node | null)) {
      event.preventDefault();
      close(true);
    }
  };

  popover.addEventListener("keydown", handlePopoverKeyDown);
  document.addEventListener("click", handleDocumentClick);
  document.addEventListener("keydown", handleDocumentKeyDown);

  syncOptionStates(false);

  const refreshLocale = () => {
    popover.setAttribute("aria-label", t("export.ariaLabel"));
    header.textContent = t("export.header");
    optionEls.forEach((btn, idx) => {
      const meta = EXPORT_OPTIONS[idx];
      if (!meta) return;
      const titleEl = btn.querySelector(".export-option-title");
      const descEl = btn.querySelector(".export-option-desc");
      if (titleEl) titleEl.textContent = t(meta.labelKey);
      if (descEl) descEl.textContent = t(meta.descKey);
    });
  };

  return {
    toggle,
    close,
    isOpen: () => open,
    refreshLocale,
    destroy: () => {
      popover.removeEventListener("keydown", handlePopoverKeyDown);
      document.removeEventListener("click", handleDocumentClick);
      document.removeEventListener("keydown", handleDocumentKeyDown);
      for (const { btn, handler } of handleOptionClicks) {
        btn.removeEventListener("click", handler);
      }
      popover.remove();
    },
  };
}
