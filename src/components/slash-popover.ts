import { t } from "../i18n";
import { getSlashCommands, type SlashCommand } from "../workspace/slash-commands";

export interface SlashAnchorCoords {
  top: number;
  bottom: number;
  left: number;
}

export interface SlashPopoverGeometry {
  viewportWidth: number;
  viewportHeight: number;
  topbarHeight: number;
  statusbarHeight: number;
  popoverWidth: number;
  popoverHeight: number;
  chromeHeight: number;
}

export interface SlashPopoverOptions {
  onSelect: (command: SlashCommand) => void;
  onDismiss?: () => void;
  readGeometry?: (popover: HTMLElement) => SlashPopoverGeometry;
}

export interface SlashPopoverController {
  open(commands: SlashCommand[], anchor: SlashAnchorCoords): void;
  update(commands: SlashCommand[], anchor?: SlashAnchorCoords): void;
  reposition(anchor?: SlashAnchorCoords): void;
  close(): void;
  isOpen(): boolean;
  hasMatches(): boolean;
  moveSelection(delta: 1 | -1): void;
  confirmSelection(): boolean;
  getActiveCommand(): SlashCommand | null;
  refreshLocale(): void;
  destroy(): void;
}

const DEFAULT_POPOVER_WIDTH = 268;
const DEFAULT_POPOVER_HEIGHT = 340;
const DEFAULT_LIST_MAX_HEIGHT = 280;
const DEFAULT_CHROME_HEIGHT = 56;
const VIEWPORT_MARGIN = 8;
const CARET_GAP = 4;

function defaultReadGeometry(popover: HTMLElement): SlashPopoverGeometry {
  const topbar = document.querySelector(".topbar");
  const statusbar = document.querySelector(".statusbar");
  const header = popover.querySelector(".slash-header");
  const footer = popover.querySelector(".slash-footer");
  const topbarHeight = topbar?.getBoundingClientRect().height || 34;
  const statusbarHeight = statusbar?.getBoundingClientRect().height || 24;
  const headerHeight = header?.getBoundingClientRect().height || 22;
  const footerHeight = footer?.getBoundingClientRect().height || 26;

  return {
    viewportWidth: window.innerWidth || 1024,
    viewportHeight: window.innerHeight || 768,
    topbarHeight,
    statusbarHeight,
    popoverWidth: popover.offsetWidth || DEFAULT_POPOVER_WIDTH,
    popoverHeight: popover.offsetHeight || DEFAULT_POPOVER_HEIGHT,
    chromeHeight: Math.max(DEFAULT_CHROME_HEIGHT, headerHeight + footerHeight + 12),
  };
}

/**
 * Single-instance `/` quick-syntax popover anchored to the editor caret with
 * keyboard navigation, empty-match hint, and viewport flip/clamp positioning.
 */
export function createSlashPopover(
  container: HTMLElement,
  options: SlashPopoverOptions
): SlashPopoverController {
  let open = false;
  let commands: SlashCommand[] = [];
  let activeIndex = 0;
  let lastAnchor: SlashAnchorCoords = { top: 0, bottom: 0, left: 0 };

  const popover = document.createElement("div");
  popover.className = "slash-popover";
  popover.id = "slashPopover";
  popover.setAttribute("role", "listbox");
  popover.setAttribute("aria-label", t("slash.ariaLabel"));

  const headerEl = document.createElement("div");
  headerEl.className = "slash-header";
  headerEl.textContent = t("slash.header");

  const listEl = document.createElement("div");
  listEl.className = "slash-list";
  listEl.id = "slashList";

  const footerEl = document.createElement("div");
  footerEl.className = "slash-footer";
  footerEl.id = "slashCloseFooter";
  footerEl.innerHTML = `<span>${t("slash.closeFooter")}</span><span class="slash-hint">esc</span>`;

  popover.appendChild(headerEl);
  popover.appendChild(listEl);
  popover.appendChild(footerEl);
  container.appendChild(popover);

  const readGeometry = options.readGeometry ?? defaultReadGeometry;

  const positionPopover = () => {
    if (!open) return;

    // Reset maxHeight before measuring natural height when space permits
    listEl.style.maxHeight = `${DEFAULT_LIST_MAX_HEIGHT}px`;
    popover.style.maxHeight = "";

    const geo = readGeometry(popover);
    const maxPopoverHeight = Math.max(
      120,
      geo.viewportHeight - geo.topbarHeight - geo.statusbarHeight - VIEWPORT_MARGIN
    );
    popover.style.maxHeight = `${maxPopoverHeight}px`;

    const maxListHeight = Math.min(
      DEFAULT_LIST_MAX_HEIGHT,
      Math.max(48, maxPopoverHeight - geo.chromeHeight)
    );
    listEl.style.maxHeight = `${maxListHeight}px`;

    const effectiveHeight = Math.min(geo.popoverHeight, maxPopoverHeight);
    const minTop = geo.topbarHeight + CARET_GAP;
    const maxBottom = geo.viewportHeight - geo.statusbarHeight - CARET_GAP;

    const belowTop = lastAnchor.bottom + CARET_GAP;
    const aboveTop = lastAnchor.top - effectiveHeight - CARET_GAP;

    const spaceBelow = maxBottom - belowTop;
    const spaceAbove = lastAnchor.top - CARET_GAP - minTop;

    let rawTop: number;
    if (spaceBelow >= effectiveHeight) {
      rawTop = belowTop;
    } else if (spaceAbove >= effectiveHeight) {
      rawTop = aboveTop;
    } else if (spaceAbove > spaceBelow) {
      rawTop = aboveTop;
    } else {
      rawTop = belowTop;
    }

    const maxAllowedTop = Math.max(minTop, maxBottom - effectiveHeight);
    const clampedTop = Math.max(minTop, Math.min(rawTop, maxAllowedTop));

    const minLeft = VIEWPORT_MARGIN;
    const maxAllowedLeft = Math.max(
      minLeft,
      geo.viewportWidth - geo.popoverWidth - VIEWPORT_MARGIN
    );
    const clampedLeft = Math.max(minLeft, Math.min(lastAnchor.left, maxAllowedLeft));

    popover.style.top = `${Math.round(clampedTop)}px`;
    popover.style.left = `${Math.round(clampedLeft)}px`;
  };

  const syncActiveClasses = () => {
    const itemEls = listEl.querySelectorAll<HTMLElement>(".slash-item");
    itemEls.forEach((el, idx) => {
      const isActive = idx === activeIndex;
      el.classList.toggle("active", isActive);
      el.setAttribute("aria-selected", isActive ? "true" : "false");
      if (isActive) {
        el.scrollIntoView?.({ block: "nearest" });
      }
    });
  };

  const renderList = () => {
    listEl.innerHTML = "";
    if (commands.length === 0) {
      const emptyEl = document.createElement("div");
      emptyEl.className = "slash-empty";
      emptyEl.textContent = t("slash.empty");
      listEl.appendChild(emptyEl);
      return;
    }

    commands.forEach((cmd, idx) => {
      const itemEl = document.createElement("button");
      itemEl.type = "button";
      itemEl.className = `slash-item${idx === activeIndex ? " active" : ""}`;
      itemEl.dataset.cmdId = cmd.id;
      itemEl.setAttribute("role", "option");
      itemEl.setAttribute("aria-selected", idx === activeIndex ? "true" : "false");

      const leftEl = document.createElement("span");
      leftEl.className = "slash-item-left";

      const iconEl = document.createElement("span");
      iconEl.className = "slash-icon";
      iconEl.textContent = cmd.icon;

      const labelEl = document.createElement("span");
      labelEl.textContent = cmd.label;

      leftEl.appendChild(iconEl);
      leftEl.appendChild(labelEl);

      const hintEl = document.createElement("span");
      hintEl.className = "slash-hint";
      hintEl.textContent = cmd.hint.trim();

      itemEl.appendChild(leftEl);
      itemEl.appendChild(hintEl);

      itemEl.addEventListener("mousedown", (event) => {
        event.preventDefault();
      });
      itemEl.addEventListener("click", (event) => {
        event.preventDefault();
        activeIndex = idx;
        options.onSelect(cmd);
      });

      listEl.appendChild(itemEl);
    });
  };

  const handlePopoverMouseDown = (event: MouseEvent) => {
    // Keep focus in CodeMirror 6 when clicking inside the popover
    event.preventDefault();
  };

  const handleFooterClick = (event: MouseEvent) => {
    event.preventDefault();
    close();
    options.onDismiss?.();
  };

  const handleDocumentMouseDown = (event: MouseEvent) => {
    if (!open) return;
    const target = event.target;
    if (target instanceof Node && popover.contains(target)) {
      return;
    }
    close();
    options.onDismiss?.();
  };

  const close = () => {
    if (!open) return;
    open = false;
    popover.classList.remove("open");
  };

  popover.addEventListener("mousedown", handlePopoverMouseDown);
  footerEl.addEventListener("click", handleFooterClick);
  document.addEventListener("mousedown", handleDocumentMouseDown);

  return {
    open: (nextCommands: SlashCommand[], anchor: SlashAnchorCoords) => {
      commands = [...nextCommands];
      activeIndex = 0;
      lastAnchor = anchor;
      open = true;
      popover.classList.add("open");
      renderList();
      positionPopover();
    },
    update: (nextCommands: SlashCommand[], anchor?: SlashAnchorCoords) => {
      if (!open) return;
      commands = [...nextCommands];
      activeIndex = 0;
      if (anchor) {
        lastAnchor = anchor;
      }
      renderList();
      positionPopover();
    },
    reposition: (anchor?: SlashAnchorCoords) => {
      if (!open) return;
      if (anchor) {
        lastAnchor = anchor;
      }
      positionPopover();
    },
    close,
    isOpen: () => open,
    hasMatches: () => commands.length > 0,
    moveSelection: (delta: 1 | -1) => {
      if (!open || commands.length === 0) return;
      activeIndex = (activeIndex + delta + commands.length) % commands.length;
      syncActiveClasses();
    },
    confirmSelection: () => {
      if (!open || commands.length === 0) return false;
      const cmd = commands[activeIndex];
      if (!cmd) return false;
      options.onSelect(cmd);
      return true;
    },
    getActiveCommand: () => {
      if (!open || commands.length === 0) return null;
      return commands[activeIndex] ?? null;
    },
    refreshLocale: () => {
      popover.setAttribute("aria-label", t("slash.ariaLabel"));
      headerEl.textContent = t("slash.header");
      footerEl.innerHTML = `<span>${t("slash.closeFooter")}</span><span class="slash-hint">esc</span>`;
      if (open) {
        const freshById = new Map(getSlashCommands().map((cmd) => [cmd.id, cmd]));
        commands = commands.map((cmd) => freshById.get(cmd.id) ?? cmd);
        renderList();
        positionPopover();
      }
    },
    destroy: () => {
      close();
      popover.removeEventListener("mousedown", handlePopoverMouseDown);
      footerEl.removeEventListener("click", handleFooterClick);
      document.removeEventListener("mousedown", handleDocumentMouseDown);
      popover.remove();
    },
  };
}
