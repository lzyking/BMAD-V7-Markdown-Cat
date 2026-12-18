import { t } from "../i18n";
import { THEME_PRESETS, type ThemeId } from "../workspace/theme-manager";

export type ThemePopoverAnchor = "top" | "bottom";

export interface ThemePopoverOptions {
  initialTheme: ThemeId;
  triggers?: HTMLElement[];
  onSelect: (themeId: ThemeId) => void;
}

export interface ThemePopoverController {
  toggle(anchor: ThemePopoverAnchor, triggerEl?: HTMLElement): void;
  close(restoreFocus?: boolean): void;
  isOpen(): boolean;
  setSelectedTheme(themeId: ThemeId): void;
  refreshLocale(): void;
  destroy(): void;
}

export function createThemePopover(
  container: HTMLElement,
  options: ThemePopoverOptions
): ThemePopoverController {
  let selectedTheme: ThemeId = options.initialTheme;
  let activeIndex = Math.max(
    0,
    THEME_PRESETS.findIndex((preset) => preset.id === selectedTheme)
  );
  let open = false;
  let currentAnchor: ThemePopoverAnchor = "bottom";
  let returnFocusEl: HTMLElement | null = null;

  const popover = document.createElement("div");
  popover.className = "theme-popover";
  popover.id = "themePopover";
  popover.setAttribute("role", "listbox");
  popover.setAttribute("aria-label", t("theme.ariaLabel"));

  const header = document.createElement("div");
  header.className = "theme-popover-header";
  header.textContent = t("theme.header");
  popover.appendChild(header);

  const optionEls: HTMLButtonElement[] = THEME_PRESETS.map((preset) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "theme-option";
    btn.dataset.themeId = preset.id;
    btn.setAttribute("role", "option");
    btn.innerHTML = `
      <span class="theme-meta">
        <span class="theme-preview-dots">
          <span style="background:${preset.canvasColor}"></span>
          <span style="background:${preset.accentColor}"></span>
        </span>
        <span>${preset.name}</span>
      </span>
      <span class="theme-check"></span>
    `;
    popover.appendChild(btn);
    return btn;
  });

  container.appendChild(popover);

  const syncOptionStates = (focusActive: boolean) => {
    optionEls.forEach((btn, idx) => {
      const id = btn.dataset.themeId as ThemeId;
      const isSelected = id === selectedTheme;
      const isActive = idx === activeIndex;
      btn.classList.toggle("selected", isSelected);
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-selected", isSelected ? "true" : "false");
      btn.tabIndex = isActive ? 0 : -1;
      const checkEl = btn.querySelector(".theme-check");
      if (checkEl) {
        checkEl.textContent = isSelected ? "✓" : "";
      }
      if (focusActive && isActive) {
        btn.focus();
      }
    });
  };

  const selectTheme = (themeId: ThemeId) => {
    close(true);
    options.onSelect(themeId);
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

  const toggle = (anchor: ThemePopoverAnchor, triggerEl?: HTMLElement) => {
    if (open && currentAnchor === anchor) {
      close(true);
      return;
    }

    currentAnchor = anchor;
    popover.classList.toggle("from-top", anchor === "top");
    if (triggerEl) {
      returnFocusEl = triggerEl;
    }

    if (!open) {
      open = true;
      activeIndex = Math.max(
        0,
        THEME_PRESETS.findIndex((preset) => preset.id === selectedTheme)
      );
      popover.classList.add("open");
    }

    syncOptionStates(true);
  };

  const handleOptionClicks = optionEls.map((btn, idx) => {
    const handler = () => {
      activeIndex = idx;
      const id = btn.dataset.themeId as ThemeId;
      selectTheme(id);
    };
    btn.addEventListener("click", handler);
    return { btn, handler };
  });

  const handlePopoverKeyDown = (event: KeyboardEvent) => {
    if (!open) return;
    if (event.isComposing || event.keyCode === 229) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      activeIndex = (activeIndex + 1) % THEME_PRESETS.length;
      syncOptionStates(true);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      activeIndex = (activeIndex - 1 + THEME_PRESETS.length) % THEME_PRESETS.length;
      syncOptionStates(true);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const preset = THEME_PRESETS[activeIndex];
      if (preset) {
        selectTheme(preset.id);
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
    setSelectedTheme: (themeId: ThemeId) => {
      selectedTheme = themeId;
      activeIndex = Math.max(
        0,
        THEME_PRESETS.findIndex((preset) => preset.id === selectedTheme)
      );
      syncOptionStates(false);
    },
    refreshLocale: () => {
      popover.setAttribute("aria-label", t("theme.ariaLabel"));
      header.textContent = t("theme.header");
    },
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
