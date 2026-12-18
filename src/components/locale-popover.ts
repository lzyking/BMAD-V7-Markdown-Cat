import { SUPPORTED_LOCALES, t, type LocaleId } from "../i18n";

export interface LocalePopoverOptions {
  initialLocale: LocaleId;
  triggers?: HTMLElement[];
  onSelect: (localeId: LocaleId) => void;
}

export interface LocalePopoverController {
  toggle(triggerEl?: HTMLElement): void;
  close(restoreFocus?: boolean): void;
  isOpen(): boolean;
  setSelectedLocale(localeId: LocaleId): void;
  refreshLocale(): void;
  destroy(): void;
}

export function createLocalePopover(
  container: HTMLElement,
  options: LocalePopoverOptions
): LocalePopoverController {
  let selectedLocale: LocaleId = options.initialLocale;
  let activeIndex = Math.max(
    0,
    SUPPORTED_LOCALES.findIndex((preset) => preset.id === selectedLocale)
  );
  let open = false;
  let returnFocusEl: HTMLElement | null = null;

  const popover = document.createElement("div");
  popover.className = "locale-popover";
  popover.id = "localePopover";
  popover.setAttribute("role", "listbox");
  popover.setAttribute("aria-label", t("locale.ariaLabel"));

  const header = document.createElement("div");
  header.className = "locale-popover-header";
  header.textContent = t("locale.header");
  popover.appendChild(header);

  const optionEls: HTMLButtonElement[] = SUPPORTED_LOCALES.map((preset) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "locale-option";
    btn.dataset.localeId = preset.id;
    btn.setAttribute("role", "option");
    btn.innerHTML = `
      <span class="locale-meta">
        <span class="locale-short">${preset.shortLabel}</span>
        <span>${preset.label}</span>
      </span>
      <span class="locale-check"></span>
    `;
    popover.appendChild(btn);
    return btn;
  });

  container.appendChild(popover);

  const syncOptionStates = (focusActive: boolean) => {
    optionEls.forEach((btn, idx) => {
      const id = btn.dataset.localeId as LocaleId;
      const isSelected = id === selectedLocale;
      const isActive = idx === activeIndex;
      btn.classList.toggle("selected", isSelected);
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-selected", isSelected ? "true" : "false");
      btn.tabIndex = isActive ? 0 : -1;
      const checkEl = btn.querySelector(".locale-check");
      if (checkEl) {
        checkEl.textContent = isSelected ? "✓" : "";
      }
      if (focusActive && isActive) {
        btn.focus();
      }
    });
  };

  const refreshLocale = () => {
    popover.setAttribute("aria-label", t("locale.ariaLabel"));
    header.textContent = t("locale.header");
  };

  const selectLocale = (localeId: LocaleId) => {
    close(true);
    options.onSelect(localeId);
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

  const toggle = (triggerEl?: HTMLElement) => {
    if (open) {
      close(true);
      return;
    }

    if (triggerEl) {
      returnFocusEl = triggerEl;
    }
    open = true;
    activeIndex = Math.max(
      0,
      SUPPORTED_LOCALES.findIndex((preset) => preset.id === selectedLocale)
    );
    popover.classList.add("open");
    syncOptionStates(true);
  };

  const handleOptionClicks = optionEls.map((btn, idx) => {
    const handler = () => {
      activeIndex = idx;
      const id = btn.dataset.localeId as LocaleId;
      selectLocale(id);
    };
    btn.addEventListener("click", handler);
    return { btn, handler };
  });

  const handlePopoverKeyDown = (event: KeyboardEvent) => {
    if (!open) return;
    if (event.isComposing || event.keyCode === 229) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      activeIndex = (activeIndex + 1) % SUPPORTED_LOCALES.length;
      syncOptionStates(true);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      activeIndex = (activeIndex - 1 + SUPPORTED_LOCALES.length) % SUPPORTED_LOCALES.length;
      syncOptionStates(true);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const preset = SUPPORTED_LOCALES[activeIndex];
      if (preset) {
        selectLocale(preset.id);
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

  return {
    toggle,
    close,
    isOpen: () => open,
    setSelectedLocale: (localeId: LocaleId) => {
      selectedLocale = localeId;
      activeIndex = Math.max(
        0,
        SUPPORTED_LOCALES.findIndex((preset) => preset.id === selectedLocale)
      );
      syncOptionStates(false);
    },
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
